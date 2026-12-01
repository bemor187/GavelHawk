// One-time migration (M2.4): the v0.1/v0.2 chrome.storage.local keys
// `watchlist` and `notes` become auction records in the IndexedDB store.
// Also used to import a v0.2 backup file into v0.3+.
// Plain script; needs GHSites (src/sites/registry.js) and a registered adapter.
(function () {
  if (globalThis.GHMigrate) return;
  const LEGACY_SITE = "govdeals";   // every pre-M2 record came from GovDeals

  // Old watchlist item / note -> record id.
  function idFor(key, url) {
    const fromUrl = url && globalThis.GHSites ? GHSites.recordId(url) : null;
    return fromUrl || `${LEGACY_SITE}:${key}`;
  }

  // { watchlist, notes } (old shapes) -> [partial record]
  function fromLegacy({ watchlist = {}, notes = {} } = {}) {
    const out = new Map();
    for (const [key, w] of Object.entries(watchlist || {})) {
      if (!w) continue;
      const id = idFor(w.key || key, w.url);
      const ended = w.endsAt && w.endsAt < Date.now();
      out.set(id, {
        id, site: id.split(":")[0], key: id.slice(id.indexOf(":") + 1), url: w.url,
        title: w.title, location: w.location, zip: w.zip, price: w.price, currency: w.currency,
        endsAt: w.endsAt, premiumPct: w.premiumPct, miles: w.miles,
        highBidder: w.highBidder, pickupOnly: w.pickupOnly,
        watched: true,
        status: ended ? "ended" : w.highBidder ? "winning" : (w.myBid && w.price > w.myBid) ? "outbid" : "watching",
        myMaxBid: w.myBid ?? null,
        firstSeen: w.added, lastChecked: w.lastChecked,
        alerts: { outbidAt: w.alertedOutbidAt, ending: !!w.alertedEnding },
        history: [{ at: Date.now(), from: null, to: "watching", why: "migrated from v0.2 watchlist" }]
      });
    }
    for (const [key, n] of Object.entries(notes || {})) {
      if (!n || !n.text) continue;
      const id = idFor(key, n.url);
      const r = out.get(id) || {
        id, site: id.split(":")[0], key: id.slice(id.indexOf(":") + 1), url: n.url, title: n.title,
        watched: false, status: "watching", history: [{ at: Date.now(), from: null, to: "watching", why: "migrated from v0.2 notes" }]
      };
      r.notes = n.text;
      r.notesUpdated = n.updated ?? null;
      out.set(id, r);
    }
    return [...out.values()];
  }

  // Run once: copy legacy keys into the store, keep the originals under
  // `legacyV02` (removed in a later version), set storeVersion = 1.
  async function run() {
    const s = await chrome.storage.local.get(["storeVersion", "watchlist", "notes"]);
    if ((s.storeVersion || 0) >= 1) return { migrated: 0, skipped: true };
    const recs = fromLegacy(s);
    // Merge with anything already in the store (never overwrite newer data).
    const merged = [];
    for (const r of recs) {
      const cur = await GHStore.get(r.id);
      merged.push(cur ? { ...r, ...cur, notes: cur.notes || r.notes, myMaxBid: cur.myMaxBid ?? r.myMaxBid } : r);
    }
    if (merged.length) await GHStore.putMany(merged);
    await chrome.storage.local.set({ storeVersion: 1, legacyV02: { watchlist: s.watchlist || {}, notes: s.notes || {}, at: Date.now() } });
    await chrome.storage.local.remove(["watchlist", "notes"]);
    return { migrated: merged.length };
  }

  globalThis.GHMigrate = { fromLegacy, run, LEGACY_SITE };
})();
