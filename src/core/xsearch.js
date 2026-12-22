// Cross-site search (M8): which sites to search and how, plus the filters,
// hide list and "what's new" logic shared by the background worker and the
// dashboard. Pure functions, no chrome.* calls, so the unit tests can run
// them. Plain script: loaded by the dashboard and imported by the background.
(function () {
  if (globalThis.GHXSearch) return;

  // One plan step per site: { id, name, mode, url, why }.
  //   mode "fetch" | "tab" | "visible" (see GHSites.searchUrl) or null with
  //   why = "disabled" | "manual" (no keyword link: open the site's search)
  //   | "not-background" (scheduled check on a site whose terms bar it).
  // opts.background: a saved-search check nobody is watching. Only sites that
  // allow background reads (capability alerts) and aren't "visible" take part.
  function plan(sites, q, enabledIds, opts = {}) {
    const enabled = new Set(enabledIds || []);
    const only = opts.siteIds && opts.siteIds.length ? new Set(opts.siteIds) : null;
    const out = [];
    for (const s of sites) {
      if (!enabled.has(s.id) || (only && !only.has(s.id))) continue;
      const mode = GHSites.searchMode(s);
      const url = mode ? GHSites.searchUrl(s, q) : null;
      const home = (s.search && s.search.home) || null;
      let why = null;
      if (!mode) why = "manual";
      else if (opts.background && (mode === "visible" || !s.capabilities?.alerts)) why = "not-background";
      out.push({ id: s.id, name: s.name, mode: why ? null : mode, url: why === "manual" ? home : url, why });
    }
    return out;
  }

  // Words in the query that a result title must hold (all of them), so a
  // site that pads its results with loosely related lots doesn't flood the list.
  const words = (q) => String(q || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);

  // Filters: { sites: [ids] | null, minPrice, maxPrice, endsWithinH, maxMiles,
  //   hideUnknownMiles (with maxMiles: also drop lots whose distance is unknown),
  //   hidePickupOnly, strict (every query word in the title), showHidden }
  // hidden: { recordId: {...} } from chrome.storage.local.searchHidden.
  function filter(results, f = {}, hidden = {}, q = "", now = Date.now()) {
    const ws = f.strict ? words(q) : [];
    const sites = f.sites && f.sites.length ? new Set(f.sites) : null;
    const num = (v) => (v === "" || v == null || isNaN(+v) ? null : +v);
    const min = num(f.minPrice), max = num(f.maxPrice), within = num(f.endsWithinH), miles = num(f.maxMiles);
    return results.filter((r) => {
      if (!f.showHidden && ((r.id && hidden[r.id]) || r.hidden)) return false;
      if (sites && !sites.has(r.site)) return false;
      if (min != null && (r.price == null || r.price < min)) return false;
      if (max != null && (r.price == null || r.price > max)) return false;
      if (within != null && (r.endsAt == null || r.endsAt < now || r.endsAt > now + within * 36e5)) return false;
      if (miles != null && (r.miles == null ? !!f.hideUnknownMiles : r.miles > miles)) return false;  // unknown stays unless asked
      if (f.hidePickupOnly && r.pickupOnly) return false;
      if (ws.length) { const t = String(r.title || "").toLowerCase(); if (!ws.every((w) => t.includes(w))) return false; }
      return true;
    });
  }

  const SORTS = {
    ending: (a, b) => (a.endsAt ?? Infinity) - (b.endsAt ?? Infinity),
    priceLow: (a, b) => (a.price ?? Infinity) - (b.price ?? Infinity),
    priceHigh: (a, b) => (b.price ?? -Infinity) - (a.price ?? -Infinity),
    nearest: (a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity),
    site: (a, b) => String(a.site).localeCompare(String(b.site)) || SORTS.ending(a, b)
  };
  function sort(results, key = "ending") {
    return [...results].sort(SORTS[key] || SORTS.ending);
  }

  // Results from every site into one list: one row per auction (record id),
  // ended auctions dropped.
  function merge(lists, now = Date.now()) {
    const seen = new Map();
    for (const r of lists.flat()) {
      if (!r || !r.id || seen.has(r.id)) continue;
      if (r.endsAt != null && r.endsAt < now - 60000) continue;
      seen.set(r.id, r);
    }
    return [...seen.values()];
  }

  // Saved-search alerts: results not seen before. Returns { fresh, seen }.
  // The first check of a search only records what's there (no alert flood).
  function fresh(results, seenIds = [], firstRun = false) {
    const seen = new Set(seenIds);
    const out = [];
    for (const r of results) {
      if (!r.id || seen.has(r.id)) continue;
      seen.add(r.id);
      if (!firstRun) out.push(r);
    }
    return { fresh: out, seen: [...seen].slice(-2000) };
  }

  globalThis.GHXSearch = { plan, filter, sort, merge, fresh, words, SORTS: Object.keys(SORTS) };
})();
