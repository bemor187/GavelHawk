// M10.3 budget cap and M10.4 sold-price comps.
module.exports = ({ test, assert, loadScripts }) => {
  const { GHBudget } = loadScripts(["src/core/budget.js"]);
  const { GHComps } = loadScripts(["src/core/comps.js"]);
  const now = 1_800_000_000_000, later = now + 86400000;
  const idOf = (u) => (u.startsWith("https://x/") ? "x:" + u.slice(10) : null);

  test("budget counts open bidding/winning lots once, at their highest amount", () => {
    const recs = [
      { id: "x:1", status: "winning", endsAt: later, myMaxBid: 300, myBids: [{ amount: 250 }] },
      { id: "x:2", status: "bidding", endsAt: later, myMaxBid: null, myBids: [{ amount: 120 }] },
      { id: "x:3", status: "outbid", endsAt: later, myMaxBid: 900 },      // not on the hook
      { id: "x:4", status: "won", endsAt: now - 1, myMaxBid: 500 },       // closed
      { id: "x:5", status: "bidding", endsAt: now - 1, myMaxBid: 70 }     // closed, not settled
    ];
    const bids = { b1: { url: "https://x/1", amount: 350, endsAt: later }, b2: { url: "https://x/9", amount: 40, when: later },
      b3: { url: "https://x/8", amount: 999, dryRun: true } };
    const c = GHBudget.committed(recs, bids, idOf, now);
    assert.equal(c.total, 350 + 120 + 40);
    assert.equal(c.items.length, 3);
    assert.equal(c.items[0].id, "x:1");
  });

  test("budget check: replaces this lot's amount, warns only past the cap", () => {
    const c = { total: 500, items: [{ id: "x:1", amount: 300 }, { id: "x:2", amount: 200 }] };
    const raise = GHBudget.check(c, "x:1", 400, 550);
    assert.equal(raise.after, 600);
    assert.equal(raise.over, true);
    assert.match(GHBudget.warning(raise), /\$50 over/);
    const lower = GHBudget.check(c, "x:1", 100, 550);   // a lower amount doesn't free up your existing max
    assert.equal(lower.after, 500);
    assert.equal(lower.over, false);
    assert.equal(GHBudget.warning(lower), "");
    const newLot = GHBudget.check(c, "x:7", 60, 0);    // no cap set
    assert.equal(newLot.on, false);
    assert.equal(newLot.over, false);
    assert.equal(newLot.after, 560);
  });

  test("comps: fromRecord needs a title and a final price", () => {
    assert.equal(GHComps.fromRecord({ id: "a", title: "Truck", finalPrice: null }), null);
    assert.equal(GHComps.fromRecord({ id: "a", title: "", finalPrice: 10 }), null);
    const e = GHComps.fromRecord({ id: "a", title: "Truck", finalPrice: 10, endsAt: 5, site: "govdeals" });
    assert.equal(e.price, 10); assert.equal(e.endedAt, 5); assert.equal(e.site, "govdeals");
  });

  test("comps: add replaces by id, newest first, capped", () => {
    let list = GHComps.add([], { id: "a", title: "A", price: 1, endedAt: 1 });
    list = GHComps.add(list, { id: "b", title: "B", price: 2, endedAt: 3 });
    list = GHComps.add(list, { id: "a", title: "A", price: 5, endedAt: 2 });
    assert.equal(list.map((x) => x.id).join(","), "b,a");
    assert.equal(list[1].price, 5);
    let big = [];
    for (let i = 0; i < GHComps.MAX + 10; i++) big.push({ id: "i" + i, title: "t", price: 1, endedAt: i });
    assert.equal(GHComps.add(big.slice(0, GHComps.MAX), { id: "z", title: "z", price: 1, endedAt: 1e9 }).length, GHComps.MAX);
  });

  test("comps: similar finds titles sharing words, with median and range", () => {
    const list = [
      { id: "1", title: "2012 Ford F-150 4x4 Pickup Truck", price: 6000, endedAt: 3 },
      { id: "2", title: "2014 Ford F150 XL pickup", price: 8000, endedAt: 2 },
      { id: "3", title: "Ford F-150 Truck, runs", price: 7000, endedAt: 1 },
      { id: "4", title: "Office chairs (12)", price: 90, endedAt: 4 },
      { id: "5", title: "Ford Explorer", price: 3000, endedAt: 5 }
    ];
    const r = GHComps.similar(list, "2013 Ford F-150 pickup truck 4x4", { excludeId: "9" });
    const ids = r.matches.map((m) => m.id);
    assert.ok(ids.includes("1") && ids.includes("3"));
    assert.ok(!ids.includes("4"));
    assert.ok(!ids.includes("5"));            // only "ford" in common
    assert.equal(r.median, GHComps.median(r.matches.map((m) => m.price)));
    assert.ok(r.low <= r.median && r.median <= r.high);
    assert.equal(GHComps.similar(list, "", {}).n, 0);
    assert.equal(GHComps.similar(list, "2012 Ford F-150 4x4 Pickup Truck", { excludeId: "1" }).matches.some((m) => m.id === "1"), false);
  });

  test("comps: median of even and odd lists", () => {
    assert.equal(GHComps.median([3, 1, 2]), 2);
    assert.equal(GHComps.median([4, 1, 3, 2]), 2.5);
    assert.equal(GHComps.median([]), null);
  });
};
