// GovDeals parsers against the fixtures in tests/fixtures/govdeals/.
module.exports = ({ test, assert, loadPage: load, FIX }) => {
  // The adapter registered by src/sites/govdeals/adapter.js, as GHParse.
  const loadPage = (f, u) => { const c = load(f, u); return { ...c, GHParse: c.GHSites.byId("govdeals") }; };
  const fs = require("fs"), path = require("path");
  const LISTING = "https://www.govdeals.com/en/asset/4321/1001";

  test("parseWhen: zone names become offsets", () => {
    const { GHParse } = loadPage("govdeals/listing.html", LISTING);
    assert.equal(GHParse.parseWhen("21h50m(Nov 21, 2026 12:22 PM EST)"), Date.UTC(2026, 10, 21, 17, 22));
    assert.equal(GHParse.parseWhen("3d 4h(Dec 03, 2026 6:05 PM CDT)"), Date.UTC(2026, 11, 3, 23, 5));
    assert.equal(GHParse.parseWhen(""), null);
    assert.equal(GHParse.parseWhen("soon"), null);
  });

  test("parseListing: signed-in listing", () => {
    const { GHParse } = loadPage("govdeals/listing.html", LISTING);
    const d = GHParse.parseListing();
    assert.equal(d.url, LISTING);
    assert.equal(d.title, "2009 Ford F-150 Pickup Truck & Topper");
    assert.equal(d.price, 1236);
    assert.equal(d.endsAt, Date.UTC(2026, 10, 21, 17, 22));
    assert.equal(d.location, "Winona, Minnesota, USA");
    assert.equal(d.zip, "55987");
    assert.equal(d.premiumPct, 12.5);
    assert.equal(d.pickupOnly, true);
    assert.equal(d.highBidder, false);
  });

  test("parseListing: signed-out listing, no ZIP on page", () => {
    const { GHParse } = loadPage("govdeals/listing-signed-out.html", "https://www.govdeals.com/en/asset/4321/1002");
    const d = GHParse.parseListing();
    assert.equal(d.title, "Office Chairs (Lot of 12)");
    assert.equal(d.price, 36);
    assert.equal(d.endsAt, Date.UTC(2026, 11, 3, 23, 5));
    assert.equal(d.location, "Austin, Texas, USA");
    assert.equal(d.zip, null);
    assert.equal(d.premiumPct, null);
    assert.equal(d.pickupOnly, false);
  });

  test("parseResults: cards only, carousel and stray links skipped", () => {
    const { GHParse } = loadPage("govdeals/results.html", "https://www.govdeals.com/en/search?kWord=truck");
    const r = GHParse.parseResults();
    assert.deepEqual(Array.from(r, (x) => x.url), [
      "https://www.govdeals.com/en/asset/4321/1001",
      "https://www.govdeals.com/en/asset/4321/1002",
      "https://www.govdeals.com/en/asset/7777/2003"]);
    const [a, b, c] = r;
    assert.equal(a.title, "2015 Ford F-250 Super Duty 4x4 Crew Cab Long Bed");  // untruncated title attr
    assert.equal(a.price, 275);
    assert.equal(a.currency, "USD");
    assert.equal(a.location, "Nashville, Tennessee, USA");
    assert.equal(a.zip, null, "lot number 25917-1 must not be read as a ZIP");
    assert.equal(a.endsAt, Date.UTC(2026, 11, 2, 20, 0));
    assert.equal(a.pickupOnly, false);
    assert.equal(b.price, 0, '"Free" is $0');
    assert.equal(b.pickupOnly, true);
    assert.equal(c.price, 1450);
    assert.equal(c.currency, "CAD");
  });

  test("findBidControls / findConfirm: Accept Bid only once visible", () => {
    const { GHParse, document } = loadPage("govdeals/listing.html", LISTING);
    const { input, button } = GHParse.findBidControls();
    assert.equal(input && input.id, "bid-box-input-bid-amount");
    assert.equal(button && button.id, "btnPostBid");
    assert.equal(GHParse.findConfirm(), null, "hidden Accept Bid must not be returned");
    document.getElementById("acceptStep").setAttribute("style", "display: block");
    assert.equal(GHParse.findConfirm()?.id, "btnAcceptbid");
  });

  test("findBidControls: nothing on a signed-out page", () => {
    const { GHParse } = loadPage("govdeals/listing-signed-out.html", "https://www.govdeals.com/en/asset/4321/1002");
    const { input, button } = GHParse.findBidControls();
    assert.ok(!input && !button);
  });

  test("adapter URLs: matches, isListingUrl, listingKey, recordId", () => {
    const { GHSites } = loadPage("govdeals/listing.html", LISTING);
    const gd = GHSites.byId("govdeals");
    assert.equal(gd.matches("https://www.govdeals.com/en/search?kWord=x"), true);
    assert.equal(gd.matches("https://www.allsurplus.com/en/asset/1/2"), false);
    assert.equal(gd.isListingUrl(LISTING), true);
    assert.equal(gd.isListingUrl("https://www.govdeals.com/en/search"), false);
    assert.equal(gd.listingKey(LISTING + "?ref=x"), "4321-1001");
    assert.equal(GHSites.recordId(LISTING), "govdeals:4321-1001");
  });

  test("readApi: bid box and server clock", () => {
    const { GHParse } = loadPage("govdeals/listing.html", LISTING);
    const box = fs.readFileSync(path.join(FIX, "govdeals/bidbox.json"), "utf8");
    const clock = fs.readFileSync(path.join(FIX, "govdeals/servertimestamp.json"), "utf8");
    const r = GHParse.readApi("https://maestro.lqdt1.com/bids/bidbox/GD/4321/1001/x", box);
    assert.equal(r.endsAt, Date.UTC(2026, 10, 21, 17, 22, 37));
    assert.equal(r.key, "4321-1001");
    assert.equal(r.extensions, 0);
    const c = GHParse.readApi("https://maestro.lqdt1.com/buyers/servertimestamp", clock);
    assert.equal(c.serverNow, Date.parse("2026-11-20T21:04:29.106Z"));
    assert.equal(GHParse.readApi("https://maestro.lqdt1.com/other", box), null);
    assert.equal(GHParse.readApi("https://maestro.lqdt1.com/bids/bidbox/GD/1/2", "not json"), null);
  });
  test("readAccountPages: My Bids page (synthetic, unverified layout)", () => {
    const { GHParse } = loadPage("govdeals/account-bids.html", "https://www.govdeals.com/en/account/bids");
    const items = Array.from(GHParse.readAccountPages("bids"), (x) => ({ ...x }));
    assert.deepEqual(items.map((i) => [i.key, i.status, i.myBid]), [
      ["4321-1001", "winning", 2500], ["4321-1003", "outbid", 250], ["7777-2004", "bidding", 400]]);
    assert.equal(items[0].title, "2015 Ford F-250 Super Duty");
    assert.equal(items[0].finalPrice, null);
    assert.equal(items[0].endsAt, Date.UTC(2026, 11, 2, 20, 0));
    const won = Array.from(GHParse.readAccountPages("won"), (x) => ({ ...x }));
    assert.ok(won.every((i) => i.status === "won"));
    assert.equal(won[0].finalPrice, 2100);
  });

  test("isBidConfirm / bidAmount: manual bid detection", () => {
    const { GHParse, document } = loadPage("govdeals/listing.html", LISTING);
    assert.equal(GHParse.isBidConfirm(document.getElementById("btnAcceptbid")), true);
    assert.equal(GHParse.isBidConfirm(document.getElementById("btnPostBid")), false);
    document.getElementById("bid-box-input-bid-amount").value = "1,300";
    assert.equal(GHParse.bidAmount(), 1300);
  });
};