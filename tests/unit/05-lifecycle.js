// Auction lifecycle rules (src/core/lifecycle.js).
module.exports = ({ test, assert, loadScripts }) => {
  const { GHLifecycle: L } = loadScripts(["src/core/lifecycle.js"]);
  const NOW = 1_000_000_000_000;
  const rec = (o) => ({ status: "watching", myBids: [], myMaxBid: null, history: [], watched: true, ...o });

  test("open auction statuses", () => {
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6 }), NOW).status, "watching");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6, myMaxBid: 100, price: 50 }), NOW).status, "bidding");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6, myMaxBid: 100, price: 150 }), NOW).status, "outbid");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6, myMaxBid: 100, price: 150, highBidder: true }), NOW).status, "winning");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6, myBids: [{ amount: 40 }], price: 45 }), NOW).status, "outbid");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW + 1e6, myBids: [{ amount: 40 }], price: 40 }), NOW).status, "bidding");
  });

  test("closed auction statuses", () => {
    assert.equal(L.deriveStatus(rec({ endsAt: NOW - 1 }), NOW).status, "ended");
    assert.equal(L.deriveStatus(rec({ endsAt: NOW - 1, myMaxBid: 10, highBidder: true }), NOW).status, "won");
    // Not high bidder but not checked since close: undecided (keeps status).
    assert.equal(L.deriveStatus(rec({ status: "outbid", endsAt: NOW - 10, myMaxBid: 10, lastChecked: NOW - 20 }), NOW).status, "outbid");
    assert.equal(L.deriveStatus(rec({ status: "outbid", endsAt: NOW - 10, myMaxBid: 10, lastChecked: NOW - 5 }), NOW).status, "lost");
  });

  test("won/lost are final", () => {
    assert.equal(L.deriveStatus(rec({ status: "won", endsAt: NOW + 1e6 }), NOW).status, "won");
    assert.equal(L.deriveStatus(rec({ status: "lost", highBidder: true, endsAt: NOW - 1 }), NOW).status, "lost");
  });

  test("settle appends history and sets finalPrice", () => {
    const r = L.settle(rec({ status: "winning", endsAt: NOW - 1, myMaxBid: 10, highBidder: true, price: 9 }), NOW);
    assert.equal(r.status, "won");
    assert.equal(r.finalPrice, 9);
    assert.equal(r.history.length, 1);
    assert.equal(r.history[0].from, "winning");
    assert.equal(r.history[0].to, "won");
    const same = rec({ status: "watching", endsAt: NOW + 1e6 });
    assert.equal(L.settle(same, NOW), same, "no change returns the same object");
  });

  test("needsRefresh", () => {
    assert.equal(L.needsRefresh(rec({ endsAt: NOW + 1e6 }), NOW), true);
    assert.equal(L.needsRefresh(rec({ endsAt: NOW + 1e6, watched: false }), NOW), false);
    assert.equal(L.needsRefresh(rec({ endsAt: NOW + 1e6, watched: false, myMaxBid: 5 }), NOW), true);
    assert.equal(L.needsRefresh(rec({ status: "won", endsAt: NOW + 1e6 }), NOW), false);
    assert.equal(L.needsRefresh(rec({ endsAt: NOW - 1000, myMaxBid: 5, lastChecked: NOW - 5000 }), NOW), true, "one look after close");
    assert.equal(L.needsRefresh(rec({ endsAt: NOW - 1000, myMaxBid: 5, lastChecked: NOW - 10 }), NOW), false);
    assert.equal(L.needsRefresh(rec({ endsAt: NOW - 2 * 86400000, myMaxBid: 5 }), NOW), false, "give up after a day");
    assert.equal(L.needsRefresh(rec({ endsAt: NOW - 1000, lastChecked: NOW - 5000 }), NOW), true, "watched lot: one look after close");
    assert.equal(L.needsRefresh(rec({ endsAt: NOW - 1000, watched: false, lastChecked: NOW - 5000 }), NOW), false);
  });
};
