// Site registry (src/sites/registry.js): registration rules and URL lookup.
module.exports = ({ test, assert, loadScripts }) => {
  const fake = (id, host) => ({
    id, name: id, matches: (u) => new URL(u).host === host,
    isListingUrl: (u) => /\/item\/\d+/.test(u), listingKey: (u) => (u.match(/\/item\/(\d+)/) || [])[1] || null
  });

  test("register + forUrl + recordId", () => {
    const { GHSites } = loadScripts(["src/sites/registry.js"]);
    GHSites.register(fake("alpha", "a.example"));
    GHSites.register(fake("beta", "b.example"));
    assert.equal(GHSites.forUrl("https://b.example/item/7").id, "beta");
    assert.equal(GHSites.forUrl("https://c.example/item/7"), null);
    assert.equal(GHSites.forUrl("not a url"), null);
    assert.equal(GHSites.recordId("https://a.example/item/42"), "alpha:42");
    assert.equal(GHSites.recordId("https://a.example/search"), null);
    assert.equal(GHSites.isListingUrl("https://a.example/item/42"), true);
    assert.equal(GHSites.all().length, 2);
  });

  test("register rejects incomplete adapters and bad ids", () => {
    const { GHSites } = loadScripts(["src/sites/registry.js"]);
    assert.throws(() => GHSites.register({ id: "x", name: "X" }), /missing/);
    assert.throws(() => GHSites.register({ ...fake("Bad Id", "z"), id: "Bad Id" }), /lowercase/);
  });

  test("parse helpers: num and zipIn", () => {
    const { GHParseUtil } = loadScripts(["src/sites/registry.js"]);
    assert.equal(GHParseUtil.num("$1,236.00 USD (10 Bids)"), 1236);
    assert.equal(GHParseUtil.num("none"), null);
    assert.equal(GHParseUtil.zipIn("Winona, MN 55987-1234"), "55987");
    assert.equal(GHParseUtil.zipIn("Lot 2591"), null);
  });
};
