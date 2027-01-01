// Shared helpers. Plain script (no import/export) so it works both as a
// content script and as a side-effect import in module pages.
(function () {
  const DEFAULT_SETTINGS = {
    homeZip: "",             // where you pick up from; blank until you set it (no miles until then)
    maxMiles: 80,            // furthest you'll drive for pickup
    buyerPremiumPct: 10,     // varies by seller, check each listing
    salesTaxPct: 0,          // set to your local rate in Settings (0 until you do)
    pollMinutes: 30,         // how often to check watchlist and searches
    hideTooFar: true,        // filter: hide listings past maxMiles
    hideOverMax: false,      // filter: hide listings past a search's max price
    hidePickupOnly: false,   // filter: hide "pickup only" listings
    notifyOutbid: true,      // notifications, each one can be turned off (M3.5)
    notifyEnding: true,
    notifyWon: true,
    notifyLost: true,
    notifyNewMatches: true,  // saved searches: notify on new lots (each search can also be muted)
    // Pickup gas in true cost. Off until you set a gas price (0 = off).
    gasPrice: 0,             // $ per gallon
    gasMpg: 25,              // your vehicle's miles per gallon (with the trailer, if you tow)
    gasRoundTrip: true,      // count the drive home too
    budgetCap: 0,            // $ limit on all open bids across sites (0 = no limit)
    pickupGroupMiles: 25,    // pickup planner: wins this close together make one trip
    // uShip shipping quotes (M10.6): your uShip tracking link from its affiliate
    // program. Empty = no button. Must be an https link on uship.com.
    ushipLink: "",
    showShipQuote: true,     // show the "Get a shipping quote" button when a link is set
    // Auction sites you use (Dashboard -> Settings). Only these get the panel,
    // background checks and cross-site search. New installs start with the
    // three sites whose terms allow GavelHawk's bidding (store build,
    // 2026-12-27); GovDeals and AllSurplus start off because their user
    // agreement bans robots and storing listing data. An update keeps the
    // sites you already had on.
    enabledSites: ["gsaauctions", "publicsurplus", "bidspotter"],
    // Sites whose bid flow hasn't been checked on a live signed-in page yet
    // (GSA Auctions, BidSpotter, Public Surplus). GavelHawk only bids there
    // once you tick the site under Dashboard -> Settings -> Bidding (M9).
    bidSites: []
  };

  // Numeric settings: finite and non-negative, or the default.
  const NUMERIC_SETTINGS = ["maxMiles", "buyerPremiumPct", "salesTaxPct", "pollMinutes", "gasPrice", "gasMpg", "budgetCap", "pickupGroupMiles"];

  // Defaults filled in, and only known keys kept: settings saved by an older
  // version may carry keys that were removed later (e.g. the per-mile cost
  // settings dropped in M1.2). Those are ignored and vanish on the next save.
  function cleanSettings(saved) {
    const s = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS)) if (saved && saved[k] !== undefined) s[k] = saved[k];
    for (const k of NUMERIC_SETTINGS) {
      const v = s[k];
      const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
      s[k] = Number.isFinite(n) && n >= 0 ? n : DEFAULT_SETTINGS[k];
    }
    s.enabledSites = Array.isArray(s.enabledSites) ? [...new Set(s.enabledSites.map(String))] : [...DEFAULT_SETTINGS.enabledSites];
    s.bidSites = Array.isArray(s.bidSites) ? [...new Set(s.bidSites.map(String))] : [];
    s.ushipLink = ushipOk(s.ushipLink) ? String(s.ushipLink).trim() : "";
    return s;
  }

  // Only an https link on uship.com (or a subdomain), with nothing odd in it.
  function ushipOk(link) {
    try {
      const u = new URL(String(link || "").trim());
      return u.protocol === "https:" && /(^|\.)uship\.com$/i.test(u.hostname) && !u.username && !u.password && !u.port;
    } catch { return false; }
  }
  // Sites whose terms bar sending their users elsewhere or commercial reuse of
  // their pages: no shipping-quote button on their listings (see the ads doc).
  const NO_AFFILIATE = new Set(["municibid", "liveauctioneers"]);
  // The shipping-quote link to show, or null. siteId: the page's site, if any.
  function shipQuoteLink(s, siteId) {
    if (!s || s.showShipQuote === false || !ushipOk(s.ushipLink)) return null;
    if (siteId && NO_AFFILIATE.has(siteId)) return null;
    return String(s.ushipLink).trim();
  }

  async function getSettings() {
    const { settings } = await chrome.storage.local.get("settings");
    return cleanSettings(settings);
  }

  // Gas to drive to the pickup: miles (one way) -> { gas, tripMiles } or null when
  // gas is off (no gas price set), the distance is unknown or mpg is missing.
  function gasCost(miles, s) {
    const price = +s?.gasPrice, mpg = +s?.gasMpg;
    if (miles == null || isNaN(+miles) || !(price > 0) || !(mpg > 0)) return null;
    const tripMiles = +miles * (s.gasRoundTrip === false ? 1 : 2);
    return { gas: (tripMiles / mpg) * price, tripMiles };
  }

  // True cost = bid + buyer's premium + sales tax (on bid + premium), plus pickup
  // gas when you pass the listing's miles and have set a gas price.
  function trueCost(price, s, miles) {
    const premium = price * (s.buyerPremiumPct / 100);
    const tax = (price + premium) * (s.salesTaxPct / 100);
    const out = { price, premium, tax, total: price + premium + tax };
    const g = miles === undefined ? null : gasCost(miles, s);
    if (g) { out.gas = g.gas; out.tripMiles = g.tripMiles; out.total += g.gas; }
    return out;
  }

  // cur: the listing's currency code. US dollars show as "$"; anything else
  // shows its code ("CAD 5,500"), so a Canadian lot never reads as US dollars.
  const money = (n, cur) =>
    n == null || isNaN(n) ? "—"
      : (!cur || cur === "USD" ? "$" : cur + " ") + n.toLocaleString(undefined, { maximumFractionDigits: 0 });

  // One line for "what this bid really costs", e.g. under a bid box.
  // c is trueCost() output (+ premiumPct/salesTaxPct when known).
  function costLine(c, cur) {
    if (!c || !(c.price > 0)) return "";
    const parts = [`premium ${money(c.premium, cur)}`, `tax ${money(c.tax, cur)}`];
    if (c.gas != null) parts.push(`gas ${money(c.gas)} (${Math.round(c.tripMiles)} mi)`);
    return `A ${money(c.price, cur)} bid really costs ${money(c.total, cur)}: ${parts.join(", ")}.`;
  }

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

  // Location text as sites write it -> zippopotam.us lookup path ("34951" or "fl/fort%20pierce").
  // Handles "Fort Pierce, FL", "Fort Pierce, FL 34950", "Location: Orlando, Florida, USA",
  // "123 Main St, Tampa, FL", "Tampa FL", "TAMPA, FL (Hillsborough County)". A ZIP wins when present.
  function placePath(place) {
    let p = String(place || "").replace(/\s+/g, " ").trim();
    if (!p) return null;
    const zip = p.match(/\b(\d{5})(?:-\d{4})?\b/);
    if (zip) return zip[1];
    p = p.replace(/\([^)]*\)/g, " ").replace(/^[^:]{0,30}:\s*/, "")      // "(County)", "Location:" labels
      .replace(/,?\s*(usa|us|united states( of america)?)\.?\s*$/i, "").trim();
    const stateOf = (w) => { const x = String(w || "").toLowerCase().replace(/\./g, "").trim(); return STATES[x] || (/^[a-z]{2}$/.test(x) && Object.values(STATES).includes(x) ? x : null); };
    const parts = p.split(",").map((x) => x.trim()).filter(Boolean);
    // Right to left: the first part that is a state; the city is the part before it.
    // A state part may trail extra words: "FL - Duval County", "New York 10001".
    const stateLead = (part) => { const w = part.split(/[\s\-–]+/).filter(Boolean); return stateOf(part) || stateOf(w.slice(0, 2).join(" ")) || stateOf(w[0]); };
    for (let i = parts.length - 1; i >= 1; i--) {
      const st = stateLead(parts[i]);
      if (st) return cityPath(st, parts[i - 1]);
    }
    // No comma before the state: "Tampa FL", "Port St. Lucie Florida", "Fort Pierce, St. Lucie County FL".
    const last = parts[parts.length - 1] || "";
    for (const name of Object.keys(STATES).filter((n) => n.includes(" "))) {
      if (last.toLowerCase().endsWith(" " + name)) return cityPath(STATES[name], last.slice(0, -name.length - 1));
    }
    const m = last.match(/^(.*\S)\s+([A-Za-z.]+)$/);
    if (m && stateOf(m[2])) return cityPath(stateOf(m[2]), m[1]);
    return null;
  }
  function cityPath(st, city) {
    const c = String(city || "").replace(/\b(county|parish)\b.*$/i, "").replace(/\./g, "").replace(/[^A-Za-z '-]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    return c && /[a-z]/.test(c) ? `${st}/${encodeURIComponent(c)}` : null;
  }

  // Place -> lat/lon with a local cache, then straight-line miles.
  const latLonMemo = new Map();   // path -> Promise, so parallel lookups share one request
  function placeLatLon(place) {
    const path = placePath(place);
    if (!path) return Promise.resolve(null);
    if (!latLonMemo.has(path)) latLonMemo.set(path, lookupLatLon(path));
    return latLonMemo.get(path);
  }
  async function lookupLatLon(path) {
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
        const ll = { lat: +p.latitude, lon: +p.longitude };
        const { zipCache: cur = {} } = await chrome.storage.local.get("zipCache");   // re-read: others may have written
        cur[path] = ll;
        await chrome.storage.local.set({ zipCache: cur });
        return ll;
      } catch {}
    }
    latLonMemo.delete(path);   // not found or offline: allow a later retry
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

  globalThis.GH = { placePath, gasCost, placeLatLon, ushipOk, shipQuoteLink, NO_AFFILIATE, siteEnabled, DEFAULT_SETTINGS, cleanSettings, getSettings, trueCost, costLine, money, timeLeft, listingKey, milesBetween };
})();
