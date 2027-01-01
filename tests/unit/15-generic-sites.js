// Saved-page parser tests for the three kit-only sites that had no fixtures:
// eBay, Proxibid and AllSurplus (src/sites/generic.js).
module.exports = ({ test, assert, loadPage }) => {
  const fs = require("fs"), path = require("path");
  const SITES = path.join(__dirname, "..", "..", "src", "sites");
  const ids = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js", ...ids.map((d) => `src/sites/${d}/adapter.js`)];
  const page = (fixture, url, id) => { const c = loadPage(fixture, url, ALL); return { ...c, A: c.GHSites.byId(id) }; };

  // Real listing URLs (see 07-sites.js).
  const EBAY = "https://www.ebay.com/itm/310184281654";
  const PROXIBID = "https://www.proxibid.com/lotinformation/100372062/crafting-lot";
  const ALLSURPLUS = "https://www.allsurplus.com/asset/26141/782";

  test("eBay listing: title, current bid, countdown and location", () => {
    const { A } = page("ebay/listing.html", EBAY, "ebay");
    const before = Date.now();
    const d = A.parseListing();
    assert.equal(d.url, EBAY);
    assert.equal(d.title, "2020 Ford F-150 Pickup");
    assert.equal(d.price, 12500);
    assert.equal(d.currency, "USD");
    assert.ok(d.endsAt >= before + (3 * 24 + 4) * 3600e3 && d.endsAt < before + (3 * 24 + 4) * 3600e3 + 60e3);
    assert.equal(d.location, "Austin, Texas");
  });

  test("eBay listing: missing fields are empty, not an error", () => {
    const { A } = page("ebay/missing-fields.html", EBAY, "ebay");
    const d = A.parseListing();
    assert.equal(d.title, "Assorted Hand Tools Lot");
    assert.equal(d.price, null);
    assert.equal(d.endsAt, null);
    assert.equal(d.location, null);
  });

  test("Proxibid listing: title, current bid, close time and location", () => {
    const { A } = page("proxibid/listing.html", PROXIBID, "proxibid");
    const d = A.parseListing();
    assert.equal(d.url, PROXIBID);
    assert.equal(d.title, "1965 Silver Quarter Lot");
    assert.equal(d.price, 45);
    assert.equal(d.currency, "USD");
    assert.equal(d.endsAt, Date.UTC(2026, 11, 20, 15)); // Dec 20, 2026 10:00 AM ET
    assert.equal(d.location, "Des Moines, Iowa");
  });

  test("Proxibid listing: missing fields are empty, not an error", () => {
    const { A } = page("proxibid/missing-fields.html", PROXIBID, "proxibid");
    const d = A.parseListing();
    assert.equal(d.title, "Box of Vintage Postcards");
    assert.equal(d.price, null);
    assert.equal(d.endsAt, null);
    assert.equal(d.location, null);
  });

  test("AllSurplus listing: title, current bid, end time, location, ZIP and premium", () => {
    const { A } = page("allsurplus/listing.html", ALLSURPLUS, "allsurplus");
    const d = A.parseListing();
    assert.equal(d.url, ALLSURPLUS);
    assert.equal(d.title, "Pallet of Assorted Tools");
    assert.equal(d.price, 125);
    assert.equal(d.currency, "USD");
    assert.equal(d.endsAt, Date.UTC(2026, 11, 20, 18));
    assert.equal(d.location, "Atlanta, Georgia, USA");
    assert.equal(d.zip, "30301");
    assert.equal(d.premiumPct, 10);
    assert.equal(d.pickupOnly, true);
  });

  test("AllSurplus listing: missing fields are empty, not an error", () => {
    const { A } = page("allsurplus/missing-fields.html", ALLSURPLUS, "allsurplus");
    const d = A.parseListing();
    assert.equal(d.title, "Unlisted Equipment Lot");
    assert.equal(d.price, null);
    assert.equal(d.endsAt, null);
    assert.equal(d.location, null);
    assert.equal(d.zip, null);
    assert.equal(d.premiumPct, null);
  });
};
