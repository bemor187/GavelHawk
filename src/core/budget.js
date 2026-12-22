// Budget cap (M10.3): how much you have riding on open auctions across every
// site, and whether a new bid would take you past the limit you set.
// Pure helpers, no I/O; plain script like the other core files.
//
// "Riding" = for each auction still open where you're bidding or winning, your
// max bid (or your highest bid), plus every scheduled bid that hasn't fired
// (practice runs left out). One auction counts once, at its highest amount.
// Outbid lots are left out: you're not on the hook unless you bid again.
(function () {
  if (globalThis.GHBudget) return;
  const OPEN = new Set(["bidding", "winning"]);

  function amountOf(r) {
    const bids = (r.myBids || []).map((b) => +b.amount || 0);
    return Math.max(+r.myMaxBid || 0, ...bids, 0);
  }

  // records: store records; bids: chrome.storage.local "bids"; idOf(url): record id.
  function committed(records, bids, idOf, now = Date.now()) {
    const by = new Map();
    const put = (id, it) => { const cur = by.get(id); if (!cur || it.amount > cur.amount) by.set(id, it); };
    for (const r of records || []) {
      if (!OPEN.has(r.status) || (r.endsAt != null && r.endsAt <= now)) continue;
      const amount = amountOf(r);
      if (amount > 0) put(r.id, { id: r.id, title: r.title || "", url: r.url || "", amount, source: r.status });
    }
    for (const b of Object.values(bids || {})) {
      if (b.dryRun || !(+b.amount > 0)) continue;
      if (b.endsAt != null && b.endsAt <= now) continue;
      const id = idOf(b.url) || b.url;
      put(id, { id, title: b.title || "", url: b.url, amount: +b.amount, source: "scheduled" });
    }
    const items = [...by.values()].sort((a, b) => b.amount - a.amount);
    return { total: items.reduce((a, x) => a + x.amount, 0), items };
  }

  // Would bidding `amount` on auction `id` go past `cap`? cap 0/empty = no cap.
  function check(c, id, amount, cap) {
    const mine = (c.items.find((x) => x.id === id) || {}).amount || 0;
    const after = c.total - mine + Math.max(mine, +amount || 0);
    const on = +cap > 0;
    return { on, cap: on ? +cap : null, before: c.total, after, over: on && after > +cap, left: on ? +cap - c.total : null };
  }

  // One line for a warning, or "" when there's nothing to say.
  function warning(chk, money = (n) => "$" + n) {
    if (!chk || !chk.on) return "";
    if (chk.over) return `Over your ${money(chk.cap)} budget: this would put ${money(chk.after)} on open bids (${money(chk.after - chk.cap)} over).`;
    return "";
  }

  globalThis.GHBudget = { committed, check, warning, amountOf };
})();
