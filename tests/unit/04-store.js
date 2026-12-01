// Record shape, keywords, status history (src/core/store.js) and the
// v0.2 -> records migration (src/core/migrate.js). IndexedDB itself is
// exercised in the browser by tests/load.py.
module.exports = ({ test, assert, loadScripts }) => {
  const S = ["src/sites/registry.js", "src/sites/govdeals/adapter.js", "src/core/store.js", "src/core/migrate.js"];
  const { GHStore, GHMigrate } = loadScripts(S);

  test("makeRecord fills every field", () => {
    const r = GHStore.makeRecord({ id: "govdeals:1-2", site: "govdeals", key: "1-2", title: "Ford F-150 Pickup Truck" });
    for (const k of ["url", "price", "currency", "endsAt", "status", "myMaxBid", "myBids", "finalPrice", "notes",
      "tags", "keywords", "hidden", "watched", "firstSeen", "lastChecked", "history", "category", "location"])
      assert.ok(k in r, "missing " + k);
    assert.equal(r.status, "watching");
    assert.equal(r.watched, true);
    assert.equal(r.currency, "USD");
    assert.equal(r.hidden, false);
  });

  test("keywordsFor: lowercase words from title, category, location, tags; no stop words", () => {
    const k = GHStore.keywordsFor({ title: "2009 Ford F-150 & the Topper", category: "Trucks", location: "Winona, MN", tags: ["Project"] });
    assert.deepEqual([...k].sort(), ["150", "2009", "ford", "mn", "project", "topper", "trucks", "winona"]);
  });

  test("withStatus appends to history only on a real change", () => {
    const r0 = GHStore.makeRecord({ id: "a:1", site: "a", key: "1" });
    const r1 = GHStore.withStatus(r0, "outbid", "price passed my bid", 1000);
    assert.equal(r1.status, "outbid");
    assert.equal(r1.history.length, 1);
    assert.deepEqual({ ...r1.history[0] }, { at: 1000, from: "watching", to: "outbid", why: "price passed my bid" });
    assert.equal(GHStore.withStatus(r1, "outbid").history.length, 1);
    assert.equal(GHStore.withStatus(r1, "bogus").status, "outbid");
  });

  test("migration: watchlist + notes become records keyed govdeals:<key>", () => {
    const future = Date.now() + 86400000;
    const recs = GHMigrate.fromLegacy({
      watchlist: {
        "4321-1001": { key: "4321-1001", url: "https://www.govdeals.com/en/asset/4321/1001", title: "Truck", price: 1500,
          myBid: 1000, endsAt: future, miles: 40, added: 5, lastChecked: 6, alertedOutbidAt: 1500 },
        "4321-1002": { key: "4321-1002", url: "https://www.govdeals.com/en/asset/4321/1002", title: "Chairs", price: 10,
          endsAt: Date.now() - 1000, highBidder: true }
      },
      notes: {
        "4321-1001": { text: "rust on frame", title: "Truck", url: "https://www.govdeals.com/en/asset/4321/1001", updated: 7 },
        "9999-1": { text: "note only", title: "Boat", url: "https://www.govdeals.com/en/asset/9999/1", updated: 8 }
      }
    });
    const by = Object.fromEntries(recs.map((r) => [r.id, GHStore.makeRecord(r)]));
    assert.deepEqual(Object.keys(by).sort(), ["govdeals:4321-1001", "govdeals:4321-1002", "govdeals:9999-1"]);
    const t = by["govdeals:4321-1001"];
    assert.equal(t.myMaxBid, 1000);
    assert.equal(t.status, "outbid");
    assert.equal(t.notes, "rust on frame");
    assert.equal(t.watched, true);
    assert.equal(t.miles, 40);
    assert.equal(t.firstSeen, 5);
    assert.equal(t.alerts.outbidAt, 1500);
    assert.equal(by["govdeals:4321-1002"].status, "ended");
    assert.equal(by["govdeals:9999-1"].watched, false, "a note alone doesn't make it watched");
    assert.equal(by["govdeals:9999-1"].notes, "note only");
  });

  test("migration of empty/missing data is a no-op", () => {
    assert.equal(GHMigrate.fromLegacy({}).length, 0);
    assert.equal(GHMigrate.fromLegacy(undefined).length, 0);
    assert.equal(GHMigrate.fromLegacy({ watchlist: null, notes: null }).length, 0);
  });
};
