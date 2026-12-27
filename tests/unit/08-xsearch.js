// Cross-site search (M8): search links, the per-site plan, filters, hide,
// "what's new", site toggles, and parsing a page that isn't the open one
// (the background's fetched pages, read in the offscreen parser).
module.exports = ({ test, assert, loadPage, loadScripts, FIX }) => {
  const fs = require("fs"), path = require("path");
  const { parseHTML } = require("../lib/minidom");
  const SITES = path.join(__dirname, "..", "..", "src", "sites");
  const siteIds = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js",
    ...siteIds.map((d) => `src/sites/${d}/adapter.js`), "src/core/xsearch.js"];
  const { GH, GHSites, GHXSearch } = loadScripts(ALL);
  const NOW = Date.UTC(2026, 11, 16, 17);

  test("search links: query is URL-encoded into each site's search page", () => {
    assert.equal(GHSites.searchUrl("hibid", "ford f-150 & trailer"), "https://hibid.com/lots?q=ford%20f-150%20%26%20trailer");
    assert.equal(GHSites.searchUrl("govdeals", " truck "), "https://www.govdeals.com/en/search?kWord=truck");
    assert.equal(GHSites.searchUrl("gsaauctions", "truck"), null);           // no keyword link
    assert.equal(GHSites.searchUrl("nosuchsite", "truck"), null);
  });

  test("every site has a search mode, and sites whose terms bar automation are never read", () => {
    const modes = Object.fromEntries(GHSites.all().map((s) => [s.id, GHSites.searchMode(s)]));
    // Store build (2026-12-27): every site with a keyword link opens it in a tab you look at.
    assert.deepEqual(modes, { allsurplus: "visible", bidspotter: "visible", ebay: "visible", govdeals: "visible", gsaauctions: null,
      hibid: "visible", liveauctioneers: "visible", municibid: "visible", proxibid: "visible", publicsurplus: "visible" });
    for (const s of GHSites.all()) assert.equal(s.capabilities.alerts, s.id === "gsaauctions", s.id);
  });

  test("plan: only sites you turned on, visible/terms sites skipped in background checks", () => {
    const on = ["govdeals", "hibid", "ebay", "gsaauctions"];
    const p = GHXSearch.plan(GHSites.all(), "truck", on);
    assert.deepEqual(JSON.parse(JSON.stringify(p.map((x) => [x.id, x.mode, x.why]))), [["ebay", "visible", null], ["govdeals", "visible", null],
      ["gsaauctions", null, "manual"], ["hibid", "visible", null]]);
    assert.equal(p.find((x) => x.id === "gsaauctions").url, "https://www.gsaauctions.gov/auctions/search");
    const bg = GHXSearch.plan(GHSites.all(), "truck", on, { background: true });
    assert.equal(bg.find((x) => x.id === "ebay").why, "not-background");
    assert.equal(bg.find((x) => x.id === "ebay").mode, null);
    assert.equal(bg.find((x) => x.id === "hibid").why, "not-background");
    assert.equal(bg.find((x) => x.id === "govdeals").why, "not-background");
    const one = GHXSearch.plan(GHSites.all(), "truck", on, { siteIds: ["hibid"] });
    assert.deepEqual([...one].map((x) => x.id), ["hibid"]);
  });

  const R = [
    { id: "hibid:1", site: "hibid", title: "Ford F-150 pickup truck", price: 4000, endsAt: NOW + 3 * 36e5, miles: 20 },
    { id: "govdeals:2-2", site: "govdeals", title: "Chevy truck", price: 900, endsAt: NOW + 30 * 36e5, miles: 150, pickupOnly: true },
    { id: "publicsurplus:3", site: "publicsurplus", title: "Truck tires", price: null, endsAt: null, miles: null },
    { id: "bidspotter:4", site: "bidspotter", title: "Ford Ranger pickup", price: 2500, endsAt: NOW + 5 * 36e5, miles: 60, hidden: true }
  ];
  const ids = (rows) => [...rows].map((r) => r.id);

  test("filters: price, ends within, miles, pickup-only, site, title words", () => {
    assert.deepEqual(ids(GHXSearch.filter(R, { maxPrice: 3000 }, {}, "", NOW)), ["govdeals:2-2"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { minPrice: 1000 }, {}, "", NOW)), ["hibid:1"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { endsWithinH: 6 }, {}, "", NOW)), ["hibid:1"]);
    // unknown distance stays in; too far goes
    assert.deepEqual(ids(GHXSearch.filter(R, { maxMiles: 100 }, {}, "", NOW)), ["hibid:1", "publicsurplus:3"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { hidePickupOnly: true }, {}, "", NOW)), ["hibid:1", "publicsurplus:3"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { sites: ["govdeals"] }, {}, "", NOW)), ["govdeals:2-2"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { strict: true }, {}, "ford pickup", NOW)), ["hibid:1"]);
    assert.deepEqual(ids(GHXSearch.filter(R, { strict: true, showHidden: true }, {}, "ford pickup", NOW)), ["hibid:1", "bidspotter:4"]);
  });

  test("hide: hidden items drop out of searches until shown", () => {
    const hidden = { "hibid:1": { at: NOW } };
    assert.deepEqual(ids(GHXSearch.filter(R, {}, hidden, "", NOW)), ["govdeals:2-2", "publicsurplus:3"]);
    assert.equal(GHXSearch.filter(R, { showHidden: true }, hidden, "", NOW).length, 4);
  });

  test("sort and merge: ending soonest, cheapest, nearest; one row per lot, ended lots dropped", () => {
    assert.deepEqual(ids(GHXSearch.sort(R, "ending")), ["hibid:1", "bidspotter:4", "govdeals:2-2", "publicsurplus:3"]);
    assert.deepEqual(ids(GHXSearch.sort(R, "priceLow")), ["govdeals:2-2", "bidspotter:4", "hibid:1", "publicsurplus:3"]);
    assert.deepEqual(ids(GHXSearch.sort(R, "nearest")).slice(0, 2), ["hibid:1", "bidspotter:4"]);
    const m = GHXSearch.merge([[R[0], { ...R[0], price: 1 }], [{ id: "x:1", endsAt: NOW - 36e5 }], [R[2]]], NOW);
    assert.deepEqual(ids(m), ["hibid:1", "publicsurplus:3"]);
    assert.equal(m[0].price, 4000);
  });

  test("saved-search alerts: first check only records, later checks report new lots once", () => {
    const first = GHXSearch.fresh(R.slice(0, 2), [], true);
    assert.equal(first.fresh.length, 0);
    const next = GHXSearch.fresh(R, first.seen, false);
    assert.deepEqual(ids(next.fresh), ["publicsurplus:3", "bidspotter:4"]);
    assert.equal(GHXSearch.fresh(R, next.seen, false).fresh.length, 0);
  });

  test("site toggles: the three bidding sites on by default, GovDeals off, list kept through cleanSettings", () => {
    const d = GH.cleanSettings(undefined);
    const DEF = ["gsaauctions", "publicsurplus", "bidspotter"];
    assert.deepEqual([...d.enabledSites], DEF);
    assert.ok(GH.siteEnabled("gsaauctions", d));
    assert.ok(!GH.siteEnabled("govdeals", d), "GovDeals starts off (terms)");
    assert.ok(!GH.siteEnabled("hibid", d));
    const s = GH.cleanSettings({ enabledSites: ["hibid", "hibid", "ebay"] });
    assert.deepEqual([...s.enabledSites], ["hibid", "ebay"]);
    assert.deepEqual([...GH.cleanSettings({ enabledSites: "junk" }).enabledSites], DEF);
    assert.deepEqual([...GH.cleanSettings({ enabledSites: ["govdeals"] }).enabledSites], ["govdeals"], "an update keeps your sites");
  });

  test("parseResults reads a fetched page that isn't the open one", () => {
    // The open page is a blank extension page; the results come from a separate document.
    const ctx = loadPage("publicsurplus/results.html", "https://example.com/blank", ALL);
    const html = fs.readFileSync(path.join(FIX, "publicsurplus/results.html"), "utf8");
    const { document: doc } = parseHTML(html, "https://www.publicsurplus.com/sms/browse/search?posting=y&keyWord=ford");
    const r = ctx.GHSites.byId("publicsurplus").parseResults(doc).map(({ card, ...x }) => x);
    assert.equal(r.length, 2);
    assert.equal(r[0].url, "https://www.publicsurplus.com/sms/all,az/auction/view?auc=4101192");
    assert.equal(r[0].title, "2015 Ford Explorer");
    assert.equal(r[0].price, 2450);
  });

  test("distance: location text as sites write it turns into a lookup place", () => {
    const P = GH.placePath;
    assert.equal(P("34951"), "34951");
    assert.equal(P("Fort Pierce, FL 34950"), "34950");
    assert.equal(P("Fort Pierce, FL"), "fl/fort%20pierce");
    assert.equal(P("Location: Orlando, Florida, USA"), "fl/orlando");
    assert.equal(P("123 Main St, Tampa, FL"), "fl/tampa");
    assert.equal(P("TAMPA, FL (Hillsborough County)"), "fl/tampa");
    assert.equal(P("Tampa FL"), "fl/tampa");
    assert.equal(P("Port St. Lucie Florida"), "fl/port%20st%20lucie");
    assert.equal(P("Las Cruces New Mexico"), "nm/las%20cruces");
    assert.equal(P("Fort Wayne, IN"), "in/fort%20wayne");
    assert.equal(P("Online only"), null);
    assert.equal(P(""), null);
  });

  test("distance filter: far lots drop; unknown stays unless Hide unknown distance is ticked", () => {
    const rows = [{ id: "a", miles: 10 }, { id: "b", miles: 200 }, { id: "c", miles: null }];
    const ids = (f) => GHXSearch.filter(rows, f).map((r) => r.id).join(",");
    assert.equal(ids({ maxMiles: 80 }), "a,c");
    assert.equal(ids({ maxMiles: 80, hideUnknownMiles: true }), "a");
    assert.equal(ids({ maxMiles: "" , hideUnknownMiles: true }), "a,b,c");   // no max set: tick does nothing
  });
};
