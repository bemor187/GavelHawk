// M10.1 new-match alerts and M10.2 pickup gas in true cost.
module.exports = ({ test, assert, loadScripts }) => {
  const { GH } = loadScripts(["src/shared/cost.js"]);
  const { GHAlerts } = loadScripts(["src/core/alerts.js"]);

  test("gas is off until a gas price is set", () => {
    const s = GH.cleanSettings({ salesTaxPct: 6.5 });
    assert.equal(s.gasPrice, 0);
    assert.equal(GH.gasCost(40, s), null);
    const c = GH.trueCost(100, s, 40);
    assert.equal("gas" in c, false);
    assert.ok(Math.abs(c.total - 117.15) < 1e-9);
  });

  test("gas = round-trip miles / mpg * price, added to the total", () => {
    const s = GH.cleanSettings({ gasPrice: 3, gasMpg: 20, salesTaxPct: 6.5 });
    const c = GH.trueCost(100, s, 50);
    assert.equal(c.tripMiles, 100);
    assert.ok(Math.abs(c.gas - 15) < 1e-9);
    assert.ok(Math.abs(c.total - 132.15) < 1e-9);
    assert.equal(GH.gasCost(50, { ...s, gasRoundTrip: false }).tripMiles, 50);
  });

  test("gas is left out when miles are unknown or mpg is bad", () => {
    const s = GH.cleanSettings({ gasPrice: 3, gasMpg: 20 });
    assert.equal("gas" in GH.trueCost(100, s, null), false);
    assert.equal("gas" in GH.trueCost(100, s), false);
    assert.equal(GH.gasCost(10, { ...s, gasMpg: 0 }), null);
  });

  test("costLine names premium, tax and gas", () => {
    const s = GH.cleanSettings({ gasPrice: 3, gasMpg: 20, buyerPremiumPct: 10, salesTaxPct: 0 });
    const line = GH.costLine(GH.trueCost(100, s, 50));
    assert.match(line, /\$100 bid really costs \$125/);
    assert.match(line, /gas \$15 \(100 mi\)/);
    assert.equal(GH.costLine(GH.trueCost(0, s)), "");
  });

  test("alerts: remember keeps newest first, no repeats, capped", () => {
    let srch = { id: "s1", name: "Trucks", newCount: 0 };
    srch = GHAlerts.remember(srch, [{ url: "u1", title: "A" }, { url: "u2", title: "B" }], 1);
    srch = GHAlerts.remember(srch, [{ url: "u3", title: "C" }, { url: "u1", title: "A again" }], 2);
    assert.equal(srch.newItems.map((x) => x.url).join(","), "u3,u1,u2");
    assert.equal(srch.newCount, 4);
    const many = Array.from({ length: 40 }, (_, i) => ({ url: "m" + i }));
    assert.equal(GHAlerts.remember(srch, many).newItems.length, GHAlerts.KEEP);
    assert.equal(GHAlerts.remember(srch, []), srch);
  });

  test("alerts: muted search or setting off sends no notification", () => {
    const fresh = [{ url: "u1", title: "Ford F-150", price: 4000 }, { url: "u2", title: "Chevy" }];
    const m = GHAlerts.message({ name: "Trucks" }, fresh, { notifyNewMatches: true }, (n) => "$" + n);
    assert.equal(m.title, "2 new: Trucks");
    assert.match(m.body, /Ford F-150 — \$4000/);
    assert.match(m.body, /\+1 more/);
    assert.equal(GHAlerts.message({ name: "T", alert: false }, fresh, {}), null);
    assert.equal(GHAlerts.message({ name: "T" }, fresh, { notifyNewMatches: false }), null);
    assert.equal(GHAlerts.message({ name: "T" }, [], {}), null);
  });
};
