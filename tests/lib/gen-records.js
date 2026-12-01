// Deterministic synthetic auction records for dashboard tests (M4: 5,000 records).
// Works in Node (module.exports) and in the browser (globalThis.GHGenRecords).
(function () {
  function rng(seed) {   // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const MAKES = ["Ford", "Chevy", "Dodge", "Toyota", "John Deere", "Kubota", "Caterpillar", "Dell", "HP", "Steelcase", "Honda", "Polaris"];
  const THINGS = ["Pickup Truck", "Dump Truck", "Tractor", "Mower", "Generator", "Laptop", "Server", "Office Chairs", "Desk", "Boat", "ATV", "Forklift", "Trailer", "Van"];
  const CATS = ["Trucks", "Heavy Equipment", "Lawn", "Computers", "Furniture", "Boats", "Vehicles", "Tools"];
  const CITIES = ["Winona, Minnesota, USA", "Austin, Texas, USA", "Nashville, Tennessee, USA", "Port St. Lucie, Florida, USA", "Boise, Idaho, USA", "Albany, New York, USA"];
  const STATUSES = ["watching", "bidding", "winning", "outbid", "won", "lost", "ended"];
  const TAGS = ["project", "resale", "parts", "farm", "office", "urgent"];
  const SITES = ["govdeals", "govdeals", "govdeals", "allsurplus", "publicsurplus"];   // other sites: test data only

  function generate(n = 5000, seed = 42, now = 1796000000000) {
    const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
    const out = [];
    for (let i = 0; i < n; i++) {
      const site = pick(SITES), status = pick(STATUSES), year = 1995 + Math.floor(r() * 30);
      const title = `${year} ${pick(MAKES)} ${pick(THINGS)}`;
      const price = Math.round(r() * 20000);
      const closed = ["won", "lost", "ended"].includes(status);
      const endsAt = closed ? now - Math.floor(r() * 90 * 86400000) : now + Math.floor(r() * 14 * 86400000);
      const bid = status !== "watching" && status !== "ended";
      const tags = r() < 0.3 ? [pick(TAGS)] : [];
      out.push({
        id: `${site}:${100000 + i}`, site, key: String(100000 + i), url: `https://example.invalid/${site}/${100000 + i}`,
        title, category: pick(CATS), location: pick(CITIES), price, currency: "USD", endsAt, status,
        watched: r() < 0.6, hidden: r() < 0.05, myMaxBid: bid ? Math.round(price * (0.8 + r() * 0.5)) : null,
        myBids: bid ? [{ amount: Math.round(price * 0.9), at: endsAt - 3600000, source: "manual" }] : [],
        finalPrice: closed ? price : null, notes: r() < 0.1 ? `check ${pick(["rust", "tires", "battery", "hours", "title"])}` : "",
        tags, miles: Math.floor(r() * 400), firstSeen: endsAt - 7 * 86400000, lastChecked: now - 3600000, history: []
      });
    }
    return out;
  }
  if (typeof module !== "undefined") module.exports = { generate };
  globalThis.GHGenRecords = { generate };
})();
