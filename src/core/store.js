// Auction record store (M2.3). One record per auction, across all sites,
// in IndexedDB (chrome.storage.local caps at 10 MB).
//
// Plain script (no import/export): imported for side effects by the background
// module and script-tagged in extension pages. Content scripts can't use it
// (their IndexedDB belongs to the web page), so they go through background
// messages instead.
//
// Every write bumps chrome.storage.local.storeRev, so pages that already
// listen to chrome.storage.onChanged can re-render on record changes.
(function () {
  if (globalThis.GHStore) return;
  const DB = "gavelhawk", VER = 1, OS = "auctions";

  // ---------- record shape ----------
  const STATUSES = ["watching", "bidding", "winning", "outbid", "won", "lost", "ended"];
  const STOP = new Set(("a an and the of for to in on at by with from or as is it this that be are was " +
    "lot lots item items each per new used qty misc").split(" "));

  // Words for the keyword index: lowercase, letters/digits, no stop words, 2+ chars.
  function keywordsFor(r) {
    const src = [r.title, r.category, r.location, ...(r.tags || [])].filter(Boolean).join(" ").toLowerCase();
    const out = new Set();
    for (const w of src.split(/[^a-z0-9]+/)) if (w.length >= 2 && !STOP.has(w)) out.add(w);
    return [...out];
  }

  // Fill in every field with a default, so code can rely on the shape.
  function makeRecord(p) {
    const now = Date.now();
    const r = {
      id: p.id, site: p.site, key: p.key, url: p.url || "",
      title: p.title || "", category: p.category || "", location: p.location || "", zip: p.zip || null,
      price: p.price ?? null, currency: p.currency || "USD", endsAt: p.endsAt ?? null,
      premiumPct: p.premiumPct ?? null, miles: p.miles ?? null,
      highBidder: !!p.highBidder, pickupOnly: !!p.pickupOnly,
      status: STATUSES.includes(p.status) ? p.status : "watching",
      watched: p.watched === undefined ? true : !!p.watched,
      myMaxBid: p.myMaxBid ?? null, myBids: p.myBids || [], finalPrice: p.finalPrice ?? null,
      notes: p.notes || "", notesUpdated: p.notesUpdated ?? null,
      tags: p.tags || [], hidden: !!p.hidden,
      // Pickup planner (M10.5): last day to collect a win, where it came from
      // ("page" or "you"), and whether you've collected it.
      pickupBy: p.pickupBy ?? null, pickupBySource: p.pickupBySource || null, pickedUp: p.pickedUp ?? null,
      firstSeen: p.firstSeen ?? now, lastChecked: p.lastChecked ?? null,
      history: p.history || [], alerts: p.alerts || {}
    };
    r.keywords = keywordsFor(r);
    return r;
  }

  // ---------- IndexedDB plumbing ----------
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(OS)) {
          const os = d.createObjectStore(OS, { keyPath: "id" });
          os.createIndex("site", "site");
          os.createIndex("status", "status");
          os.createIndex("endsAt", "endsAt");
          os.createIndex("keywords", "keywords", { multiEntry: true });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  const done = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  const txDone = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error); });
  async function store(mode) { return (await db()).transaction(OS, mode).objectStore(OS); }
  const bump = () => chrome.storage.local.set({ storeRev: Date.now() + Math.random() }).catch(() => {});

  async function get(id) { return (await done((await store("readonly")).get(id))) || null; }
  async function all() { return done((await store("readonly")).getAll()); }
  async function count() { return done((await store("readonly")).count()); }
  async function bySite(site) { return done((await store("readonly")).index("site").getAll(site)); }
  async function byKeyword(word) { return done((await store("readonly")).index("keywords").getAll(word)); }

  async function put(rec) {
    const r = makeRecord(rec);
    const os = await store("readwrite");
    await done(os.put(r));
    bump();
    return r;
  }
  async function putMany(recs) {
    const d = await db();
    const tx = d.transaction(OS, "readwrite");
    const os = tx.objectStore(OS);
    for (const rec of recs) os.put(makeRecord(rec));
    await txDone(tx);
    bump();
  }
  // Read-modify-write in one transaction. fn(record or null) returns the new
  // record, or null to delete, or undefined to leave it unchanged.
  async function update(id, fn) {
    const d = await db();
    const tx = d.transaction(OS, "readwrite");
    const os = tx.objectStore(OS);
    const cur = (await done(os.get(id))) || null;
    const next = fn(cur ? { ...cur } : null);
    let out = cur;
    if (next === null) { if (cur) os.delete(id); out = null; }
    else if (next !== undefined) { out = makeRecord({ ...next, id }); os.put(out); }
    await txDone(tx);
    if (next !== undefined) bump();
    return out;
  }
  async function remove(id) { await done((await store("readwrite")).delete(id)); bump(); }
  async function clear() { await done((await store("readwrite")).clear()); bump(); }

  // Change status, appending to history (M3.1).
  function withStatus(r, status, why, at = Date.now()) {
    if (!STATUSES.includes(status) || r.status === status) return r;
    return { ...r, status, history: [...(r.history || []), { at, from: r.status, to: status, why: why || "" }] };
  }

  globalThis.GHStore = { STATUSES, keywordsFor, makeRecord, withStatus, get, all, count, bySite, byKeyword,
    put, putMany, update, remove, clear, _db: db };
})();
