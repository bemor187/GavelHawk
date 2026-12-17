// Shared helpers. Plain script (no import/export) so it works both as a
// content script and as a side-effect import in module pages.
(function () {
  const DEFAULT_SETTINGS = {
    homeZip: "34951",        // where you pick up from
    maxMiles: 80,            // furthest you'll drive for pickup
    buyerPremiumPct: 10,     // varies by seller, check each listing
    salesTaxPct: 6.5,        // set to your local rate, 0 if exempt
    pollMinutes: 30,         // how often to check watchlist and searches
    hideTooFar: true,        // filter: hide listings past maxMiles
    hideOverMax: false,      // filter: hide listings past a search's max price
    hidePickupOnly: false,   // filter: hide "pickup only" listings
    notifyOutbid: true,      // notifications, each one can be turned off (M3.5)
    notifyEnding: true,
    notifyWon: true,
    notifyLost: true,
    // Auction sites you use (Dashboard -> Settings). Only these get the panel,
    // background checks and cross-site search. New installs start with GovDeals;
    // an update also turns on every site you already have auctions from.
    enabledSites: ["govdeals"]
  };

  // Defaults filled in, and only known keys kept: settings saved by an older
  // version may carry keys that were removed later (e.g. the per-mile cost
  // settings dropped in M1.2). Those are ignored and vanish on the next save.
  function cleanSettings(saved) {
    const s = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS)) if (saved && saved[k] !== undefined) s[k] = saved[k];
    s.enabledSites = Array.isArray(s.enabledSites) ? [...new Set(s.enabledSites.map(String))] : [...DEFAULT_SETTINGS.enabledSites];
    return s;
  }

  async function getSettings() {
    const { settings } = await chrome.storage.local.get("settings");
    return cleanSettings(settings);
  }

  // True cost = bid + buyer's premium + sales tax (on bid + premium).
  function trueCost(price, s) {
    const premium = price * (s.buyerPremiumPct / 100);
    const tax = (price + premium) * (s.salesTaxPct / 100);
    return { price, premium, tax, total: price + premium + tax };
  }

  const money = (n) =>
    n == null || isNaN(n) ? "—" : "$" + n.toLocaleString(undefined, { maximumFractionDigits: 0 });

  function timeLeft(endsAt) {
    if (!endsAt) return "—";
    const ms = endsAt - Date.now();
    if (ms <= 0) return "Ended";
    const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
  }

  // Storage key of a listing: the site adapter's key (GovDeals: "<account>-<asset>"),
  // else the URL without its query. Needs src/sites/registry.js + adapters loaded.
  function listingKey(url) {
    const s = globalThis.GHSites && GHSites.forUrl(url);
    return (s && s.listingKey(url)) || String(url).split("?")[0];
  }

  const STATES = { alabama: "al", alaska: "ak", arizona: "az", arkansas: "ar", california: "ca", colorado: "co",
    connecticut: "ct", delaware: "de", "district of columbia": "dc", florida: "fl", georgia: "ga", hawaii: "hi",
    idaho: "id", illinois: "il", indiana: "in", iowa: "ia", kansas: "ks", kentucky: "ky", louisiana: "la",
    maine: "me", maryland: "md", massachusetts: "ma", michigan: "mi", minnesota: "mn", mississippi: "ms",
    missouri: "mo", montana: "mt", nebraska: "ne", nevada: "nv", "new hampshire": "nh", "new jersey": "nj",
    "new mexico": "nm", "new york": "ny", "north carolina": "nc", "north dakota": "nd", ohio: "oh", oklahoma: "ok",
    oregon: "or", pennsylvania: "pa", "rhode island": "ri", "south carolina": "sc", "south dakota": "sd",
    tennessee: "tn", texas: "tx", utah: "ut", vermont: "vt", virginia: "va", washington: "wa",
    "west virginia": "wv", wisconsin: "wi", wyoming: "wy", "puerto rico": "pr" };

  // A ZIP ("34951") or "City, State[, USA]" -> zippopotam.us lookup path.
  function placePath(place) {
    const p = String(place || "").trim();
    if (/^\d{5}$/.test(p)) return p;
    const [city, state] = p.split(",").map((x) => x.trim().toLowerCase());
    const st = state && (STATES[state] || (/^[a-z]{2}$/.test(state) ? state : null));
    return city && st ? `${st}/${encodeURIComponent(city)}` : null;
  }

  // Place -> lat/lon with a local cache, then straight-line miles.
  async function placeLatLon(place) {
    const path = placePath(place);
    if (!path) return null;
    const { zipCache = {} } = await chrome.storage.local.get("zipCache");
    if (zipCache[path]) return zipCache[path];
    // "Port St. Lucie" only resolves as "Port Saint Lucie", so try a spelled-out form too.
    const long = { st: "saint", ft: "fort", mt: "mount" };
    const spelled = path.replace(/(\/|%20)(st|ft|mt)(\.|%2E)?(?=%20)/gi, (_, pre, w) => pre + long[w.toLowerCase()]);
    for (const tryPath of [...new Set([path, spelled])]) {
      try {
        const r = await fetch(`https://api.zippopotam.us/us/${tryPath}`);
        if (!r.ok) continue;
        const p = (await r.json()).places[0];
        zipCache[path] = { lat: +p.latitude, lon: +p.longitude };
        await chrome.storage.local.set({ zipCache });
        return zipCache[path];
      } catch {}
    }
    return null;
  }

  // Each argument is a ZIP or a "City, State" string.
  async function milesBetween(placeA, placeB) {
    const [a, b] = await Promise.all([placeLatLon(placeA), placeLatLon(placeB)]);
    if (!a || !b) return null;
    const R = 3958.8, rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    // Roads are longer than a straight line; 1.2 is a common rule of thumb.
    return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 1.2);
  }

  // Is this site turned on in Settings? (site id, settings from getSettings)
  const siteEnabled = (id, s) => !!id && (s?.enabledSites || DEFAULT_SETTINGS.enabledSites).includes(id);

  globalThis.GH = { siteEnabled, DEFAULT_SETTINGS, cleanSettings, getSettings, trueCost, money, timeLeft, listingKey, milesBetween };
})();
