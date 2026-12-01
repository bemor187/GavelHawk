// Dashboard queries (M4): keyword index, search, show/hide filters, sorting,
// stats and CSV. Pure functions over plain record objects (src/core/store.js
// shape), no I/O, so they run the same in the dashboard and in Node tests.
//
//   const ix = GHQuery.buildIndex(records);           // once per data change
//   const { rows, total, ms } = GHQuery.run(ix, q);   // per keystroke
//
// q = {
//   text: "ford truck",                 // AND of word prefixes over title, notes, tags, location, category, site
//   filters: {                          // each optional; mode "show" keeps matches, "hide" drops them
//     site:     { mode: "show", values: ["govdeals"] },
//     status:   { mode: "hide", values: ["lost", "ended"] },
//     category: { mode: "show", values: ["Trucks"] },
//     tag:      { mode: "show", values: ["project"] },
//     price:    { mode: "show", min: 100, max: 5000 },     // price, or final price once settled
//     ends:     { mode: "show", from: <ms>, to: <ms> },    // endsAt
//     miles:    { mode: "show", max: 80 }
//   },
//   watchedOnly: false, showHidden: false,
//   sort: { key: "endsAt", dir: "asc" }
// }
(function () {
  if (globalThis.GHQuery) return;

  const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 1);
  function recordWords(r) {
    return new Set([...(r.keywords || []), ...words(r.title), ...words(r.notes), ...words(r.location),
      ...words(r.category), ...(r.tags || []).flatMap(words), ...words(r.site)]);
  }

  // Inverted index: word -> Set of record ids, plus the sorted word list for prefix lookups.
  function buildIndex(records) {
    const byId = new Map(), map = new Map();
    for (const r of records) {
      byId.set(r.id, r);
      for (const w of recordWords(r)) {
        let set = map.get(w);
        if (!set) map.set(w, (set = new Set()));
        set.add(r.id);
      }
    }
    return { byId, map, sorted: [...map.keys()].sort(), records };
  }

  // Ids whose words start with prefix p (binary search over the sorted list).
  function idsForPrefix(ix, p) {
    const out = new Set();
    let lo = 0, hi = ix.sorted.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ix.sorted[mid] < p) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < ix.sorted.length && ix.sorted[i].startsWith(p); i++) for (const id of ix.map.get(ix.sorted[i])) out.add(id);
    return out;
  }

  function textMatch(ix, text) {
    const toks = words(text);
    if (!toks.length) return null;            // null = no text filter
    let acc = null;
    for (const t of toks.sort((a, b) => b.length - a.length)) {   // most selective first
      const ids = idsForPrefix(ix, t);
      acc = acc ? new Set([...acc].filter((id) => ids.has(id))) : ids;
      if (!acc.size) break;
    }
    return acc;
  }

  const lc = (s) => String(s ?? "").toLowerCase();
  const effPrice = (r) => (r.finalPrice != null ? r.finalPrice : r.price);
  // Does record r match one filter's condition (ignoring show/hide)?
  const MATCH = {
    site: (r, f) => f.values.includes(r.site),
    status: (r, f) => f.values.includes(r.status),
    category: (r, f) => f.values.map(lc).includes(lc(r.category)),
    tag: (r, f) => (r.tags || []).some((t) => f.values.map(lc).includes(lc(t))),
    price: (r, f) => { const p = effPrice(r); return p != null && (f.min == null || p >= f.min) && (f.max == null || p <= f.max); },
    ends: (r, f) => r.endsAt != null && (f.from == null || r.endsAt >= f.from) && (f.to == null || r.endsAt <= f.to),
    miles: (r, f) => r.miles != null && (f.max == null || r.miles <= f.max)
  };
  const FILTER_KEYS = Object.keys(MATCH);
  // A filter with nothing to test (no values / no bounds) is ignored.
  function active(key, f) {
    if (!f) return false;
    if (["site", "status", "category", "tag"].includes(key)) return Array.isArray(f.values) && f.values.length > 0;
    if (key === "price") return f.min != null || f.max != null;
    if (key === "ends") return f.from != null || f.to != null;
    if (key === "miles") return f.max != null;
    return false;
  }

  const SORTS = {
    endsAt: (r) => r.endsAt ?? Infinity, price: (r) => effPrice(r) ?? -Infinity, title: (r) => lc(r.title),
    status: (r) => r.status, site: (r) => r.site, myMaxBid: (r) => r.myMaxBid ?? -Infinity,
    finalPrice: (r) => r.finalPrice ?? -Infinity, miles: (r) => r.miles ?? Infinity, firstSeen: (r) => r.firstSeen ?? 0,
    location: (r) => lc(r.location)
  };

  function run(ix, q = {}) {
    const t0 = (globalThis.performance || Date).now();
    const hits = textMatch(ix, q.text);
    const fs = Object.entries(q.filters || {}).filter(([k, f]) => MATCH[k] && active(k, f));
    let rows = [];
    const src = hits ? [...hits].map((id) => ix.byId.get(id)) : ix.records;
    for (const r of src) {
      if (!q.showHidden && r.hidden) continue;
      if (q.watchedOnly && !r.watched) continue;
      let ok = true;
      for (const [k, f] of fs) { const m = MATCH[k](r, f); if (f.mode === "hide" ? m : !m) { ok = false; break; } }
      if (ok) rows.push(r);
    }
    const s = q.sort || { key: "endsAt", dir: "asc" };
    const key = SORTS[s.key] || SORTS.endsAt, dir = s.dir === "desc" ? -1 : 1;
    rows.sort((a, b) => { const x = key(a), y = key(b); return x < y ? -dir : x > y ? dir : 0; });
    return { rows, total: ix.records.length, ms: (globalThis.performance || Date).now() - t0 };
  }

  // Values (with counts) for building filter pickers.
  function facets(records) {
    const f = { site: new Map(), status: new Map(), category: new Map(), tag: new Map() };
    const inc = (m, k) => k && m.set(k, (m.get(k) || 0) + 1);
    for (const r of records) { inc(f.site, r.site); inc(f.status, r.status); inc(f.category, r.category); (r.tags || []).forEach((t) => inc(f.tag, t)); }
    return Object.fromEntries(Object.entries(f).map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1]).map(([value, count]) => ({ value, count }))]));
  }

  // Stats strip (M4.6). Win rate counts settled auctions you bid on (won / (won + lost)).
  function stats(records) {
    const byStatus = { watching: 0, bidding: 0, winning: 0, outbid: 0, won: 0, lost: 0, ended: 0 };
    let wonSpend = 0;
    for (const r of records) {
      if (r.status in byStatus) byStatus[r.status]++;
      if (r.status === "won") wonSpend += effPrice(r) || 0;
    }
    const settled = byStatus.won + byStatus.lost;
    return { total: records.length, byStatus, wonSpend, settled, winRate: settled ? byStatus.won / settled : null,
      active: byStatus.bidding + byStatus.winning + byStatus.outbid };
  }

  // ---------- CSV (M4.7) ----------
  const CSV_COLS = ["id", "site", "key", "url", "title", "status", "watched", "hidden", "price", "currency", "myMaxBid",
    "finalPrice", "endsAt", "location", "zip", "miles", "category", "tags", "notes", "firstSeen", "lastChecked"];
  const iso = (ms) => (ms == null ? "" : new Date(ms).toISOString());
  function cell(v) {
    const s = v == null ? "" : String(v);
    return /[",\r\n]/.test(s) || /^[=+\-@]/.test(s) ? '"' + (/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(records) {
    const lines = [CSV_COLS.join(",")];
    for (const r of records) {
      lines.push(CSV_COLS.map((c) => cell(
        c === "endsAt" || c === "firstSeen" || c === "lastChecked" ? iso(r[c])
          : c === "tags" ? (r.tags || []).join("; ") : r[c])).join(","));
    }
    return lines.join("\r\n") + "\r\n";
  }
  function parseCSV(text) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(f); rows.push(row); row = []; f = ""; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter((r) => r.length > 1 || r[0]);
  }
  // CSV text -> partial records (only rows with an id like "site:key").
  function fromCSV(text) {
    const [head, ...rows] = parseCSV(String(text).replace(/^﻿/, ""));
    if (!head) return [];
    const idx = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
    const num = (v) => (v === "" || v == null ? null : isNaN(+v) ? null : +v);
    const ms = (v) => { if (!v) return null; const t = Date.parse(v); return isNaN(t) ? null : t; };
    const unq = (v) => (v && v[0] === "'" && /^'[=+\-@]/.test(v) ? v.slice(1) : v);
    const out = [];
    for (const r of rows) {
      const g = (k) => (idx[k] == null ? undefined : unq(r[idx[k]]));
      const id = g("id");
      if (!id || !id.includes(":")) continue;
      const [site, ...rest] = id.split(":");
      out.push({
        // Only web links: an imported file must not smuggle in javascript: URLs.
        id, site: g("site") || site, key: g("key") || rest.join(":"), url: /^https?:\/\//i.test(g("url") || "") ? g("url") : "", title: g("title") || "",
        status: g("status") || "watching", watched: g("watched") === "true", hidden: g("hidden") === "true",
        price: num(g("price")), currency: g("currency") || "USD", myMaxBid: num(g("myMaxBid")), finalPrice: num(g("finalPrice")),
        endsAt: ms(g("endsAt")), location: g("location") || "", zip: g("zip") || null, miles: num(g("miles")),
        category: g("category") || "", tags: (g("tags") || "").split(";").map((t) => t.trim()).filter(Boolean),
        notes: g("notes") || "", firstSeen: ms(g("firstSeen")) ?? undefined, lastChecked: ms(g("lastChecked"))
      });
    }
    return out;
  }

  globalThis.GHQuery = { buildIndex, run, facets, stats, toCSV, fromCSV, parseCSV, FILTER_KEYS, SORT_KEYS: Object.keys(SORTS), words };
})();
