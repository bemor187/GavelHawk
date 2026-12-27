// DEMO PAGE for store screenshots: the real GavelHawk dashboard code with a
// stand-in for Chrome's extension APIs and made-up sample lots. Not the extension.
(function () {
  const H = 36e5, D = 24 * H, now = Date.now();
  const listeners = [];
  const area = (name, data) => ({
    async get(k) {
      if (k == null) return { ...data };
      const keys = Array.isArray(k) ? k : typeof k === "string" ? [k] : Object.keys(k);
      const out = {}; for (const x of keys) if (x in data) out[x] = data[x];
      if (k && typeof k === "object" && !Array.isArray(k)) for (const [x, v] of Object.entries(k)) if (!(x in out)) out[x] = v;
      return out;
    },
    async set(o) { const ch = {}; for (const [x, v] of Object.entries(o)) { ch[x] = { oldValue: data[x], newValue: v }; data[x] = v; } listeners.forEach((f) => f(ch, name)); },
    async remove(k) { for (const x of [].concat(k)) delete data[x]; }
  });
  const res = (site, i, title, price, h, loc, miles, extra = {}) => ({ id: site + ":" + (2000 + i), site, url: "https://example.com/r/" + (2000 + i),
    title, price, endsAt: now + h * H, location: loc, miles, ...extra });
  const results = [
    res("govdeals", 1, "2016 Ford F-350 dump truck", 14200, 30, "Orlando, FL", 38),
    res("gsaauctions", 2, "2018 Ford F-150 XL pickup truck", 9100, 52, "Jacksonville, FL", 118),
    res("hibid", 3, "1999 Chevrolet C6500 box truck", 3900, 20, "Lakeland, FL", 58),
    res("publicsurplus", 4, "2011 International 4300 bucket truck", 7600, 75, "Tampa, FL", 74),
    res("bidspotter", 5, "Truck bed toolbox, aluminum", 140, 9, "Ocala, FL", 88),
    res("allsurplus", 6, "2015 Freightliner M2 flatbed truck", 21500, 96, "Sarasota, FL", 112),
    res("govdeals", 7, "2013 Dodge Ram 2500 utility truck", 8300, 44, "Melbourne, FL", 22, { pickupOnly: true }),
    res("proxibid", 8, "Isuzu NPR landscape truck", 6800, 140, "Fort Myers, FL", 160)
  ];
  const sites = {};
  for (const r of results) sites[r.site] = { name: r.site, status: "done", mode: "fetch", count: results.filter((x) => x.site === r.site).length };
  const local = area("local", {
    settings: { homeZip: "32801", maxMiles: 150, buyerPremiumPct: 10, salesTaxPct: 6, pollMinutes: 30, hideTooFar: true,
      enabledSites: ["govdeals", "gsaauctions", "hibid", "publicsurplus", "bidspotter", "allsurplus", "proxibid", "municibid"],
      bidSites: ["gsaauctions"], budgetCap: 20000 },
    tipsDismissed: true, searches: {}, bids: {}
  });
  const session = area("session", { xsearch: { q: "truck", done: true, at: now - 5 * 60000, sites, results } });
  const wins = async () => (await GHStore.all()).filter((r) => r.status === "won" && !r.pickedUp);
  window.chrome = {
    storage: { local, session, onChanged: { addListener: (f) => listeners.push(f) } },
    runtime: {
      getURL: (p) => p, id: "demo",
      async sendMessage(m) {
        switch (m.type) {
          case "budgetItems": {
            const items = (await GHStore.all()).filter((r) => ["bidding", "winning", "outbid"].includes(r.status) && r.endsAt > Date.now() && r.myMaxBid > 0)
              .map((r) => ({ id: r.id, title: r.title, url: r.url, amount: r.myMaxBid, source: r.status })).sort((a, b) => b.amount - a.amount);
            return { total: items.reduce((a, x) => a + x.amount, 0), items };
          }
          case "pickupPlan": {
            const w = await wins();
            return w.length ? [{ where: "Melbourne, FL", milesFromHome: 64, deadline: Math.min(...w.map((r) => r.pickupBy || Infinity)), items: w }] : [];
          }
          case "compsAll": return [];
          default: return null;
        }
      },
      onMessage: { addListener() {} }
    },
    tabs: { create() {}, query: async () => [] },
    alarms: { create() {}, clear: async () => true }
  };
})();
