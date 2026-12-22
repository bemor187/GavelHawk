// Sold-price comps (M10.4): closing prices of lots GavelHawk has followed to
// the end, and the closest past matches for a title. Pure helpers, no I/O.
// The list lives in chrome.storage.local "comps"; the background adds to it.
(function () {
  if (globalThis.GHComps) return;
  const MAX = 2000;
  const STOP = new Set(("a an and the of for to in on at by with from or as is it this that be are was " +
    "lot lots item items each per new used qty misc w wo approx sold as-is asis condition unit units").split(" "));

  function tokens(title) {
    const out = new Set();
    for (const w of String(title || "").toLowerCase().split(/[^a-z0-9]+/))
      if (w.length >= 2 && !STOP.has(w) && !/^0+$/.test(w)) out.add(w);
    return [...out];
  }

  // A closed auction -> comp entry, or null when there's no usable price.
  function fromRecord(r) {
    const price = r.finalPrice ?? null;
    if (price == null || !(price > 0) || !r.title) return null;
    return { id: r.id, url: r.url || "", site: r.site || null, title: r.title, price: +price,
      endedAt: r.endsAt ?? null, location: r.location || "", at: Date.now() };
  }

  // Add or replace by id; newest kept when over MAX.
  function add(list, entry) {
    if (!entry) return list || [];
    const rest = (list || []).filter((x) => x.id !== entry.id);
    rest.push(entry);
    rest.sort((a, b) => (b.endedAt || b.at || 0) - (a.endedAt || a.at || 0));
    return rest.slice(0, MAX);
  }

  const median = (xs) => {
    if (!xs.length) return null;
    const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // Past closes like `title`: Dice score on title words; at least two shared
  // words (one when either title has a single word).
  function similar(list, title, { excludeId, minScore = 0.3, limit = 8 } = {}) {
    const a = tokens(title);
    if (!a.length) return { matches: [], n: 0, median: null, low: null, high: null };
    const A = new Set(a);
    const scored = [];
    for (const c of list || []) {
      if (excludeId && c.id === excludeId) continue;
      const b = tokens(c.title);
      if (!b.length) continue;
      const shared = b.filter((w) => A.has(w)).length;
      const need = Math.min(2, a.length, b.length);
      const score = (2 * shared) / (a.length + b.length);
      if (shared >= need && score >= minScore) scored.push({ ...c, score });
    }
    scored.sort((x, y) => y.score - x.score || (y.endedAt || 0) - (x.endedAt || 0));
    const matches = scored.slice(0, limit), prices = matches.map((m) => m.price);
    return { matches, n: matches.length, median: median(prices),
      low: prices.length ? Math.min(...prices) : null, high: prices.length ? Math.max(...prices) : null };
  }

  globalThis.GHComps = { MAX, tokens, fromRecord, add, similar, median };
})();
