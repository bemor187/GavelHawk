// Auction lifecycle (M3.1): which status a record should have, from what we
// know about it. Pure functions, no I/O; plain script like the other core files.
//
//   watching -> bidding -> winning / outbid -> won / lost
//   watching -> ended                      (watched, never bid)
//
// "won"/"lost" are final: only an account page (M3.3) can change them.
(function () {
  if (globalThis.GHLifecycle) return;
  const FINAL = new Set(["won", "lost"]);

  const hasBid = (r) => (r.myBids && r.myBids.length > 0) || r.myMaxBid != null;

  // -> { status, why } for record r at time now. Returns r's own status when
  // nothing calls for a change.
  function deriveStatus(r, now = Date.now()) {
    if (FINAL.has(r.status)) return { status: r.status, why: "" };
    const closed = r.endsAt != null && r.endsAt <= now;
    if (closed) {
      if (!hasBid(r)) return { status: "ended", why: "closed, no bid" };
      // Without an account page we only know who was high bidder at the last
      // check. The site may still refuse (reserve not met): the account page
      // overrides this later.
      if (r.highBidder) return { status: "won", why: "high bidder at close" };
      // Only call it lost once we've looked after the close.
      if (r.lastChecked && r.lastChecked >= r.endsAt) return { status: "lost", why: "not high bidder at close" };
      return { status: r.status, why: "" };
    }
    if (!hasBid(r)) return { status: "watching", why: "" };
    if (r.highBidder) return { status: "winning", why: "high bidder" };
    if (r.myMaxBid != null && r.price != null && r.price > r.myMaxBid) return { status: "outbid", why: "price passed my max bid" };
    if (r.myBids && r.myBids.length && r.price != null && r.price > Math.max(...r.myBids.map((b) => b.amount || 0)))
      return { status: "outbid", why: "price passed my last bid" };
    return { status: "bidding", why: "" };
  }

  // Apply deriveStatus with history (GHStore.withStatus semantics, inlined so
  // this file has no dependencies). Sets finalPrice when an auction settles.
  function settle(r, now = Date.now()) {
    const { status, why } = deriveStatus(r, now);
    if (status === r.status) return r;
    const next = { ...r, status, history: [...(r.history || []), { at: now, from: r.status, to: status, why }] };
    if ((status === "won" || status === "lost" || status === "ended") && next.finalPrice == null && r.price != null)
      next.finalPrice = r.price;
    return next;
  }

  // Records the background should keep refreshing.
  function needsRefresh(r, now = Date.now()) {
    if (FINAL.has(r.status) || r.status === "ended") return false;
    if (r.endsAt == null) return r.watched;
    if (r.endsAt > now) return r.watched || hasBid(r);
    // Closed but not settled: one look after the close, for up to a day. Watched
    // lots get it too, so their closing price can feed past closes (M10.4).
    return (hasBid(r) || r.watched) && now - r.endsAt < 86400000 && !(r.lastChecked && r.lastChecked >= r.endsAt);
  }

  globalThis.GHLifecycle = { deriveStatus, settle, needsRefresh, hasBid, FINAL };
})();
