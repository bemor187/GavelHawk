// Demo only: keep records in memory instead of IndexedDB.
(function () {
  const S = globalThis.GHStore, m = new Map();
  const bump = () => chrome.storage.local.set({ storeRev: Date.now() + Math.random() });
  S.get = async (id) => m.get(id) || null;
  S.all = async () => [...m.values()];
  S.count = async () => m.size;
  S.put = async (r) => { const x = S.makeRecord(r); m.set(x.id, x); bump(); return x; };
  S.putMany = async (rs) => { for (const r of rs) { const x = S.makeRecord(r); m.set(x.id, x); } bump(); };
  S.update = async (id, fn) => { const c = m.get(id) || null; const n = fn(c ? { ...c } : null); if (n === null) { m.delete(id); return null; } if (n === undefined) return c; const x = S.makeRecord({ ...n, id }); m.set(id, x); bump(); return x; };
  S.remove = async (id) => { m.delete(id); bump(); };
  S.clear = async () => { m.clear(); bump(); };
  const H = 36e5, D = 24 * H, now = Date.now();
  const lots = [
    ["govdeals", "2014 Ford F-250 Super Duty 4x4", 7400, 2 * D + 3 * H, "Orlando, FL 32801", "winning", 8000, 31],
    ["govdeals", "John Deere 5065E utility tractor", 11200, 5 * D, "Tampa, FL 33602", "watching", null, 74],
    ["gsaauctions", "2017 Chevrolet Express 3500 cargo van", 6150, 1 * D + 6 * H, "Jacksonville, FL 32202", "bidding", 7000, 118],
    ["publicsurplus", "Lot of 12 Dell OptiPlex desktops", 260, 9 * H, "Gainesville, FL 32601", "outbid", 240, 96],
    ["hibid", "Lincoln Electric 225 welder", 410, 3 * D, "Lakeland, FL 33801", "watching", null, 58],
    ["bidspotter", "Pallet of commercial shelving", 180, 4 * D, "Ocala, FL 34470", "watching", null, 88],
    ["allsurplus", "Toro Groundsmaster 4000-D mower", 9800, 6 * D, "Sarasota, FL 34236", "watching", null, 112],
    ["govdeals", "2012 Toyota Tacoma regular cab", 5300, -2 * D, "Melbourne, FL 32901", "won", 5300, 22],
    ["municibid", "Generac 20kW standby generator", 1250, -3 * D, "Daytona Beach, FL 32114", "won", 1300, 64],
    ["gsaauctions", "Office chairs, lot of 30", 95, -1 * D, "Miami, FL 33130", "lost", 150, 132]
  ];
  lots.forEach(([site, title, price, dt, loc, status, my, miles], i) => {
    const r = S.makeRecord({ id: site + ":" + (1000 + i), site, key: String(1000 + i), url: "https://example.com/lot/" + (1000 + i),
      title, price, endsAt: now + dt, location: loc, zip: loc.slice(-5), status, myMaxBid: my, miles,
      watched: true, finalPrice: status === "won" || status === "lost" ? price : null,
      pickupBy: status === "won" ? now + (i === 7 ? 4 : 6) * D : null, pickupBySource: status === "won" ? "page" : null,
      notes: i === 0 ? "Check rust on frame" : "", lastChecked: now - 12 * 60000 });
    m.set(r.id, r);
  });
})();
