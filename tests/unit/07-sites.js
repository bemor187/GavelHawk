// Multi-site kit (src/sites/generic.js) and the kit adapters (M5/M6).
module.exports = ({ test, assert, loadPage, loadScripts }) => {
  const fs = require("fs"), path = require("path");
  const SITES = path.join(__dirname, "..", "..", "src", "sites");
  const ids = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js", ...ids.map((d) => `src/sites/${d}/adapter.js`)];
  const page = (fixture, url, id) => { const c = loadPage(fixture, url, ALL); return { ...c, A: c.GHSites.byId(id) }; };

  // Real URLs from live search results, 2026-12-15 (site, url, key).
  const LISTINGS = [
    ["govdeals", "https://www.govdeals.com/en/asset/4321/1001", "4321-1001"],
    ["allsurplus", "https://www.allsurplus.com/asset/26141/782", "26141-782"],
    ["allsurplus", "https://www.allsurplus.com/en/asset/28091/27503?wid=2", "28091-27503"],
    ["publicsurplus", "https://www.publicsurplus.com/sms/all,az/auction/view?auc=4101192", "4101192"],
    ["publicsurplus", "https://m.publicsurplus.com/sms/auction/view?auc=4083309", "4083309"],
    ["gsaauctions", "https://www.gsaauctions.gov/auctions/preview/383003", "383003"],
    ["gsaauctions", "https://gsaauctions.gov/auctions/preview/338307", "338307"],
    ["municibid", "https://municibid.com/Listing/Details/61767380/ford-truck", "61767380"],
    ["municibid", "https://municibid.com/listing/68572055/pennsylvania-united_states", "68572055"],
    ["hibid", "https://hibid.com/lot/288264275/lot-of-tools", "288264275"],
    ["proxibid", "https://www.proxibid.com/lotinformation/100372062/crafting-lot", "100372062"],
    ["proxibid", "https://proxibid.com/Box-lot/lotInformation/10011064", "10011064"],
    ["proxibid", "https://www.proxibid.com/asp/LotDetail.asp?ahid=4306&aid=90568&lid=23487569", "23487569"],
    ["bidspotter", "https://www.bidspotter.com/en-us/auction-catalogues/bscgr/catalogue-id-bscgr10063/lot-4e5d47ac-6aa7-41ef-8f39-b2d80163dd6e", "4e5d47ac-6aa7-41ef-8f39-b2d80163dd6e"],
    ["liveauctioneers", "https://www.liveauctioneers.com/item/156015415_lot-of-world-stamps/", "156015415"],
    ["ebay", "https://www.ebay.com/itm/310184281654", "310184281654"],
    ["ebay", "https://www.ebay.com/itm/250-AUCTION-BID-CARDS-PRE-NUMBERED-PERSONALIZED-/310184275177", "310184275177"]
  ];
  // Pages on supported sites that are not single listings.
  const NOT_LISTINGS = [
    "https://municibid.com/browse/c160883-c169052/automotive-trucks",
    "https://hibid.com/lots", "https://hibid.com/catalog/788927/wholesale-and-bulk-lots-auction",
    "https://www.bidspotter.com/en-us/auction-catalogues/bscequi/catalogue-id-bscequi10086",
    "https://m.publicsurplus.com/sms/list/current?orgid=1239",
    "https://www.liveauctioneers.com/price-result/lot-of-toys/",
    "https://www.ebay.com/help/buying/bidding/bidding?id=4003"
  ];

  test("every site folder registers an adapter", () => {
    const c = loadScripts(ALL);
    assert.deepEqual(Array.from(c.GHSites.all(), (s) => s.id).sort(), [...ids].sort());
    assert.ok(ids.length >= 10, "at least 10 sites");
  });

  test("listing URLs: right site, right key", () => {
    const { GHSites } = loadScripts(ALL);
    for (const [id, url, key] of LISTINGS) {
      assert.equal(GHSites.forUrl(url)?.id, id, url);
      assert.equal(GHSites.isListingUrl(url), true, url);
      assert.equal(GHSites.recordId(url), `${id}:${key}`, url);
    }
  });

  test("non-listing pages are not listings; other hosts match nothing", () => {
    const { GHSites } = loadScripts(ALL);
    for (const url of NOT_LISTINGS) {
      assert.ok(GHSites.forUrl(url), "site found for " + url);
      assert.equal(GHSites.isListingUrl(url), false, url);
    }
    for (const url of ["https://example.com/item/123", "https://notebay.com/itm/310184281654",
      "https://evilhibid.com/lot/1", "https://hibid.com.evil.net/lot/1"]) assert.equal(GHSites.forUrl(url), null, url);
  });

  test("only GSA Auctions, BidSpotter and Public Surplus bid (see 09-bidding); only GSA Auctions gets background checks", () => {
    const { GHSites } = loadScripts(ALL);
    // M9: these three have bid flows, off until the owner turns them on.
    const BID_FLOW = ["gsaauctions", "bidspotter", "publicsurplus"];
    for (const s of GHSites.all()) {
      if (BID_FLOW.includes(s.id)) continue;
      assert.equal(s.capabilities.bid, false, s.id);
      assert.equal(s.capabilities.snipe, false, s.id);
      // GovDeals keeps its page readers (to notice a bid you place by hand); it just never bids.
      if (s.id === "govdeals") continue;
      assert.equal(s.findBidControls().input, null, s.id);
      assert.equal(s.findConfirm(), null, s.id);
    }
    assert.equal(GHSites.can("https://www.govdeals.com/en/asset/4321/1001", "bid"), false, "store build: no GovDeals bidding");
    for (const id of BID_FLOW) assert.equal(GHSites.byId(id).capabilities.bid, "unverified", id);
    assert.equal(GHSites.can("https://hibid.com/lot/288264275/x", "bid"), false);
    assert.equal(GHSites.can("https://www.ebay.com/itm/310184281654", "alerts"), false);
    assert.equal(GHSites.can("https://hibid.com/lot/288264275/x", "alerts"), false);
    assert.equal(GHSites.can("https://www.gsaauctions.gov/auctions/preview/383003", "alerts"), true);
    assert.equal(GHSites.byId("shopgoodwill"), null, "ShopGoodwill bans unauthorized browser extensions");
    assert.equal(GHSites.can("https://example.com/", "track"), false);
  });

  test("parseWhen: dates, zones, countdowns", () => {
    const { GHGeneric: G } = loadScripts(ALL);
    assert.equal(G.parseWhen("Wednesday, January 24, 2024 10:17 AM ET"), Date.UTC(2024, 0, 24, 15, 17));
    assert.equal(G.parseWhen("21h50m(Nov 21, 2026 12:22 PM EST)"), Date.UTC(2026, 10, 21, 17, 22));
    assert.equal(G.parseWhen("Dec 3rd, 2026 at 6:05 PM CDT"), Date.UTC(2026, 11, 3, 23, 5));
    assert.equal(G.parseWhen("2026-12-20T23:00:00Z"), Date.UTC(2026, 11, 20, 23));
    const now = Date.UTC(2026, 11, 15);
    assert.equal(G.parseWhen("2d 3h", now), now + (2 * 24 + 3) * 3600e3);
    assert.equal(G.parseWhen("1 day 4 hours 5 minutes", now), now + (28 * 60 + 5) * 60e3);
    assert.equal(G.parseWhen("03:14:22", now), now + (3 * 3600 + 14 * 60 + 22) * 1000);
    // seen live 2026-12-16: no year, "|" between date and time, zone words, US daylight time
    const dec = Date.UTC(2026, 11, 16, 12, 30);
    assert.equal(G.parseWhen("Saturday, December 19 | 8:00 AM Eastern", dec), Date.UTC(2026, 11, 19, 13));
    assert.equal(G.parseWhen("Dec 16 12:00 PM CT", dec), Date.UTC(2026, 11, 16, 18));
    assert.equal(G.parseWhen("Jan 3 9:00 AM PT", dec), Date.UTC(2027, 0, 3, 17));     // next year, not last January
    assert.equal(G.parseWhen("July 4, 2026 1:00 PM ET"), Date.UTC(2026, 6, 4, 17));   // EDT in summer
    assert.equal(G.parseWhen("Time Left: 12 days 5 hours", dec), dec + (12 * 24 + 5) * 3600e3);
    assert.equal(G.parseWhen("soon"), null);
    assert.equal(G.parseWhen(""), null);
  });

  test("label reading: Municibid listing", () => {
    const { A } = page("municibid/listing.html", "https://municibid.com/Listing/Details/61767380/ford-truck", "municibid");
    const d = A.parseListing();
    assert.equal(d.title, "FORD TRUCK");
    assert.equal(d.price, 3800);
    assert.equal(d.endsAt, Date.UTC(2024, 0, 24, 15, 17));
    assert.equal(d.premiumPct, 9);
    assert.equal(d.zip, null);           // the page shows no ZIP: don't invent one
    assert.equal(d.pickupOnly, true);
  });

  test("JSON-LD reading: HiBid-style lot", () => {
    const { A } = page("hibid/lot.html", "https://hibid.com/lot/288264275/lot-of-tools", "hibid");
    const d = A.parseListing();
    assert.equal(d.title, "Lot of Tools");
    assert.equal(d.price, 45);
    assert.equal(d.currency, "USD");
    assert.equal(d.endsAt, Date.UTC(2026, 11, 20, 23));
    assert.equal(d.location, "Ocala, FL");
    assert.equal(d.zip, "34471");
    assert.equal(d.premiumPct, null);
    assert.equal(d.pickupOnly, false);
  });

  test("results cards: one per lot, ZIP only from the location line", () => {
    const { A } = page("publicsurplus/results.html", "https://www.publicsurplus.com/sms/browse/home", "publicsurplus");
    const r = A.parseResults().map(({ card, ...x }) => x);
    assert.equal(r.length, 2);
    assert.equal(r[0].url, "https://www.publicsurplus.com/sms/all,az/auction/view?auc=4101192");
    assert.equal(r[0].title, "2015 Ford Explorer");
    assert.equal(r[0].price, 2450);
    assert.equal(r[0].zip, "85701");
    assert.ok(r[0].endsAt > Date.now() + 50 * 3600e3 && r[0].endsAt < Date.now() + 52 * 3600e3);
    assert.equal(r[1].price, 35);
    assert.equal(r[1].zip, null);
    assert.equal(r[1].pickupOnly, true);
  });
  test("labels beside a wrapper, price codes after the number, premium in prose (BidSpotter-style)", () => {
    const { A } = page("bidspotter/lot.html",
      "https://www.bidspotter.com/en-us/auction-catalogues/x/catalogue-id-x1/lot-4e5d47ac-6aa7-41ef-8f39-b2d80163dd6e", "bidspotter");
    const before = Date.now();
    const d = A.parseListing();
    assert.equal(d.price, 310);                     // not the $3,000 of a similar lot, not "1 BID"
    assert.equal(d.premiumPct, 18.5);
    assert.equal(d.location, "Muskegon, Michigan");
    assert.ok(d.endsAt >= before + (2 * 60 + 31) * 60e3 && d.endsAt < before + (2 * 60 + 32) * 60e3);
  });

  test("results: a price-only heading is no title; time left read from the card", () => {
    const { A } = page("liveauctioneers/results.html", "https://www.liveauctioneers.com/c/lighting/", "liveauctioneers");
    const before = Date.now();
    const r = A.parseResults();
    assert.deepEqual(Array.from(r, (x) => x.title), ["Brass Lamp", "Oak Chair"]);
    assert.deepEqual(Array.from(r, (x) => x.price), [75, 40]);
    assert.ok(r[0].endsAt >= before + 864e5 && r[0].endsAt < before + 864e5 + 60e3);
    assert.ok(r[1].endsAt >= before + 190 * 60e3 && r[1].endsAt < before + 191 * 60e3);
  });

  test("a date-only datetime gives way to the element's text (LiveAuctioneers)", () => {
    const { A } = page("liveauctioneers/item.html", "https://www.liveauctioneers.com/item/249000001_brass-lamp", "liveauctioneers");
    const d = A.parseListing();
    assert.equal(new Date(d.endsAt).toISOString(), "2026-12-17T20:00:00.000Z");
    assert.equal(d.price, 75);
  });
};
