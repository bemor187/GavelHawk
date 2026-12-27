// Shared helpers: true cost, settings cleanup, listing keys.
module.exports = ({ test, assert, loadScripts }) => {
  const { GH } = loadScripts(["src/shared/cost.js", "src/sites/registry.js", "src/sites/govdeals/adapter.js"]);

  test("trueCost = bid + premium + tax, no travel", () => {
    const c = GH.trueCost(100, { buyerPremiumPct: 10, salesTaxPct: 6.5 });
    assert.equal(c.premium, 10);
    assert.ok(Math.abs(c.tax - 7.15) < 1e-9);
    assert.ok(Math.abs(c.total - 117.15) < 1e-9);
    assert.equal("travel" in c, false);
  });

  test("cleanSettings keeps known keys and drops retired ones", () => {
    const s = GH.cleanSettings({ homeZip: "12345", maxMiles: 50, costPerMile: 0.7, roundTrip: true });
    assert.equal(s.homeZip, "12345");
    assert.equal(s.maxMiles, 50);
    assert.equal(s.salesTaxPct, GH.DEFAULT_SETTINGS.salesTaxPct);
    assert.equal("costPerMile" in s, false);
    assert.equal("roundTrip" in s, false);
  });

  test("cleanSettings(undefined) returns the defaults", () => {
    assert.deepEqual({ ...GH.cleanSettings(undefined) }, { ...GH.DEFAULT_SETTINGS });
  });

  test("listingKey reads /asset/<account>/<asset>", () => {
    assert.equal(GH.listingKey("https://www.govdeals.com/en/asset/4321/1001?x=1"), "4321-1001");
    assert.equal(GH.listingKey("https://example.com/item?id=9"), "https://example.com/item");
  });

  test("getSettings reads storage through cleanSettings", async () => {
    const ctx = loadScripts(["src/shared/cost.js"], { store: { settings: { homeZip: "99999", roundTrip: false } } });
    const s = await ctx.GH.getSettings();
    assert.equal(s.homeZip, "99999");
    assert.equal("roundTrip" in s, false);
  });

  test("store defaults: no home ZIP or tax rate shipped to new users", () => {
    assert.equal(GH.DEFAULT_SETTINGS.homeZip, "");
    assert.equal(GH.DEFAULT_SETTINGS.salesTaxPct, 0);
    assert.equal(GH.placePath(GH.cleanSettings({}).homeZip), null);
    assert.equal(GH.cleanSettings({ homeZip: "34951" }).homeZip, "34951");
  });

  test("money: US dollars as $, other currencies by code (a CAD lot never reads as USD)", () => {
    assert.equal(GH.money(5500), "$5,500");
    assert.equal(GH.money(5500, "USD"), "$5,500");
    assert.equal(GH.money(5500, "CAD"), "CAD 5,500");
    const line = GH.costLine(GH.trueCost(5000, { buyerPremiumPct: 10, salesTaxPct: 0 }), "CAD");
    assert.equal(line, "A CAD 5,000 bid really costs CAD 5,500: premium CAD 500, tax CAD 0.");
  });
};
