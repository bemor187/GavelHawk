// Shared parsing kit for site adapters (M5/M6). Plain script, loaded after
// registry.js and before any adapter. A "kit" adapter only has to give its
// URL rules and, where known, exact selectors; reading falls back through
// exact selectors -> schema.org JSON-LD -> label text ("Current Bid: $40")
// -> page meta tags. A missing field stays null: never guess.
// Contract: src/sites/adapter-contract.md ("Kit adapters").
(function () {
  if (globalThis.GHGeneric) return;
  const { text, num, zipIn, pageHas } = GHParseUtil;

  // ---------- dates ----------
  const TZ = { EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500", MST: "-0700", MDT: "-0600",
    PST: "-0800", PDT: "-0700", AKST: "-0900", AKDT: "-0800", HST: "-1000",
    UTC: "+0000", GMT: "+0000", BST: "+0100", CET: "+0100", CEST: "+0200",
    AEST: "+1000", AEDT: "+1100" };
  // "ET", "Central", "Pacific Time" name no season, so their offset depends
  // on the date: standard offset in hours, then US daylight time is applied.
  const US_ZONE = { ET: -5, EASTERN: -5, CT: -6, CENTRAL: -6, MT: -7, MOUNTAIN: -7, PT: -8, PACIFIC: -8 };
  const UNIT = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };
  const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i;

  // US daylight time: second Sunday of March 2 AM to first Sunday of November 2 AM, local.
  function usDst(localMs) {
    const d = new Date(localMs), y = d.getUTCFullYear();
    const sunday = (m, nth) => { const first = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + 7 * (nth - 1); };
    const start = Date.UTC(y, 2, sunday(2, 2), 2), end = Date.UTC(y, 10, sunday(10, 1), 2);
    return localMs >= start && localMs < end;
  }
  function absolute(t) {
    const m = t.match(/^(.*\S)\s+([A-Za-z]{1,9})(?:\s+time)?\.?$/i);
    const zone = m && m[2].toUpperCase();
    if (zone && US_ZONE[zone] != null) {
      const local = Date.parse(m[1] + " GMT+0000");   // wall-clock time read as UTC
      if (isNaN(local)) return null;
      const off = US_ZONE[zone] + (usDst(local) ? 1 : 0);
      return local - off * 36e5;
    }
    if (zone && TZ[zone]) t = m[1] + " GMT" + TZ[zone];
    const ms = Date.parse(t);
    return isNaN(ms) ? null : ms;
  }

  // Absolute times ("Wednesday, January 24, 2024 10:17 AM ET",
  // "21h50m(Nov 21, 2026 12:22 PM EST)", "Saturday, December 19 | 8:00 AM Eastern",
  // ISO) or, with no date at all, a countdown ("2d 3h 15m", "1 day 4 hours")
  // counted from now. Countdowns are only good to the smallest unit shown.
  // A date with no year is taken as the next such date (sites show this year's).
  function parseWhen(s, now = Date.now()) {
    if (s == null || s === "") return null;
    if (typeof s === "number") return s > 1e12 ? s : s * 1000;
    let t = String(s).replace(/\s+/g, " ").trim();
    const par = t.match(/\(([^)]*\d{4}[^)]*)\)/);
    if (par) t = par[1].trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const ms = Date.parse(t); return isNaN(ms) ? null : ms; }
    const hasYear = /\b\d{4}\b/.test(t);
    if (hasYear || MONTH.test(t)) {
      const mi = t.search(MONTH);
      if (mi > 0) t = t.slice(mi);            // drop "Ends:", "Saturday," and the like before the month
      t = t.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "")
        .replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/\s+at\s+/i, " ").replace(/[()|]/g, " ")
        .replace(/\s+/g, " ").trim();
      if (hasYear) return absolute(t);
      // no year: put this year in after "Dec 16", and roll to next year if that is long past
      const y = new Date(now).getUTCFullYear();
      const withYear = (yr) => t.replace(MONTH, (md) => md.replace(/\.$/, "") + ", " + yr);
      let ms = absolute(withYear(y));
      if (ms != null && ms < now - 180 * 864e5) ms = absolute(withYear(y + 1));
      return ms;
    }
    let ms = 0, hit = false;
    for (const [, n, u] of t.matchAll(/(\d+)\s*(d|days?|h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)\b/gi)) {
      hit = true; ms += +n * UNIT[u[0].toLowerCase()];
    }
    // "03:14:22" style countdowns
    if (!hit) { const c = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/); if (c) { hit = true; ms = ((+c[1] || 0) * 3600 + +c[2] * 60 + +c[3]) * 1000; } }
    return hit ? now + ms : null;
  }

  // ---------- schema.org JSON-LD and meta tags ----------
  function ldNodes(root = document) {
    const out = [];
    const walk = (n) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      out.push(n);
      if (n["@graph"]) walk(n["@graph"]);
    };
    for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
      try { walk(JSON.parse(s.textContent)); } catch { /* bad JSON on the page: skip */ }
    }
    return out;
  }
  const typeIs = (n, re) => [].concat(n["@type"] || []).some((t) => re.test(String(t)));
  function fromLd(root) {
    const nodes = ldNodes(root);
    const p = nodes.find((n) => typeIs(n, /^(Product|IndividualProduct|Vehicle|Car|SaleEvent|Event)$/)) ||
      nodes.find((n) => typeIs(n, /Offer$/));
    if (!p) return {};
    const offer = [].concat(p.offers || (typeIs(p, /Offer$/) ? p : []))[0] || {};
    const spec = [].concat(offer.priceSpecification || [])[0] || {};
    const price = offer.price ?? offer.lowPrice ?? spec.price;
    const place = offer.availableAtOrFrom || p.location || null;
    const addr = place && (place.address || place);
    let location = null, zip = null;
    if (addr && typeof addr === "object") {
      location = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(", ") || null;
      zip = zipIn(addr.postalCode || "");
    } else if (typeof addr === "string") { location = addr; zip = zipIn(addr); }
    return {
      title: p.name ? String(p.name) : null,
      price: price != null ? num(String(price)) : null,
      currency: offer.priceCurrency || spec.priceCurrency || null,
      // availabilityEnds / endDate are close times; priceValidUntil is not.
      endsAt: parseWhen(offer.availabilityEnds || p.endDate || null),
      location, zip
    };
  }
  const meta = (name) => {
    const m = document.querySelector(`meta[property="${name}"]`) || document.querySelector(`meta[name="${name}"]`);
    return m ? (m.getAttribute("content") || "").trim() || null : null;
  };

  // ---------- labels shared by most auction sites ----------
  const LABELS = {
    price: [/current\s*(high\s*)?bid/i, /high\s*bid/i, /winning\s*bid/i, /current\s*price/i, /final\s*(bid|price)/i,
      /starting\s*bid/i, /opening\s*bid/i, /min(imum)?\s*bid/i],
    endsAt: [/(auction\s*)?(closes?|closing)\s*(date|time|on|at)/i, /end(s|ing)?\s*(date|time|on|at)/i,
      /auction\s*ends?/i, /\bends\s*in\b/i, /\bends\b/i, /time\s*(left|remaining)/i],
    location: [/(item|pickup|property|lot|asset)\s*location/i, /located\s*in/i, /\blocation\b/i],
    premium: [/buyer('|’)?s?\s*(premium|fee)/i],
    highBidder: [/you\s*are\s*(the\s*)?(current\s*)?high(est)?\s*bidder/i, /you('|’)re\s*(the\s*)?(high(est)?\s*bidder|winning)/i],
    pickupOnly: [/pick\s*-?\s*up\s*only/i, /no\s*shipping/i, /shipping\s+is\s+not\s+available/i, /local\s*pick\s*-?\s*up\s*only/i],
    pickupBy: [/(removal|pick\s*-?\s*up)\s*(deadline|by|date|dates|period|window)/i, /must\s*be\s*(removed|picked\s*up)\s*(by|within)?/i,
      /\bremoval\b/i]
  };
  // Last day to pick up (M10.5), from label text such as "Dec 28, 2026 - Dec 30,
  // 2026 9 AM - 3 PM", "by January 5, 2027" or "within 5 business days" (counted
  // from the close). Returns ms, or null when nothing reads as a date. A date
  // before the close is no deadline.
  function pickupDeadline(v, endsAt, now = Date.now()) {
    const t = String(v || "").replace(/\s+/g, " ").trim();
    if (!t) return null;
    const within = t.match(/(\d{1,2})\s*(business|working)?\s*days?/i);
    if (within && endsAt && !MONTH.test(t)) {
      let n = +within[1], d = new Date(endsAt);
      if (within[2]) { while (n > 0) { d = new Date(d.getTime() + 864e5); if (d.getDay() % 6) n--; } }
      else d = new Date(d.getTime() + n * 864e5);
      return d.getTime();
    }
    if (!MONTH.test(t) && !/\d{1,2}\/\d{1,2}\/\d{2,4}/.test(t)) return null;
    const parts = t.split(/\s+(?:-|–|—|to|through|thru|until)\s+/i);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      let ms = /\d{1,2}\/\d{1,2}\/\d{2,4}/.test(p) && !MONTH.test(p) ? Date.parse(p.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/)[0]) : parseWhen(p, now);
      // "Dec 30, 2026 9 AM" may not parse whole: the date alone is enough.
      if ((ms == null || isNaN(ms)) && MONTH.test(p)) {
        const dm = p.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(st|nd|rd|th)?(,?\s+\d{4})?/i);
        if (dm) ms = parseWhen(dm[0], now);
      }
      if (ms != null && !isNaN(ms) && (!endsAt || ms >= endsAt - 864e5)) return ms;
    }
    return null;
  }
  // The page's pickup deadline, by its labels (any site's page).
  const pickupByOnPage = (endsAt, root = document) => label(LABELS.pickupBy, root, (v) => pickupDeadline(v, endsAt));
  // "$40", "USD 40.00", "CA $40" and "310 USD" (BidSpotter puts the code after).
  const MONEY = /(US\s?\$|CA\s?\$|C\$|A\$|\$|USD|CAD|£|€)\s*[\d,]+(\.\d+)?|[\d,]+(\.\d+)?\s*(USD|CAD|GBP|EUR|AUD)\b/;
  const currencyOf = (s) => /CAD|CA\s?\$|C\$/.test(s) ? "CAD" : /£|GBP/.test(s) ? "GBP" : /€|EUR/.test(s) ? "EUR" :
    /A\$|AUD/.test(s) ? "AUD" : null;
  const priceOf = (s) => {
    if (s == null || s === "") return null;
    if (/^\s*free\s*$/i.test(s)) return 0;
    const m = String(s).match(MONEY);
    return m ? num(m[0].replace(/^[^\d$]*\$?|USD|CAD|GBP|EUR|AUD/g, "")) : num(s);
  };
  // Only a figure marked as money: "1 BID" or a lot number is no price.
  const moneyIn = (s) => { const m = String(s || "").match(MONEY); return m ? priceOf(m[0]) : null; };
  // Every value a label could point at, best first: text after the label in
  // the same element ("Current Bid: $40"), the next element, the rest of the
  // parent, then up to three wrappers out ("<div><strong>Current bid</strong>
  // </div><div>310 USD</div>"), then table cells, which hold label and value
  // apart. Same reading as GHParseUtil.byLabel, plus the wrapper walk.
  function* candidates(pat, root) {
    const strip = (t) => t.replace(new RegExp("^.*?" + pat.source + "\\s*:?", "i"), "").trim();
    // a neighbour that is only the label again ("Ends in" twice) holds no value
    const valueIn = (t) => !!t && !!t.replace(new RegExp(pat.source, "gi"), "").replace(/[\s:]/g, "");
    const els = [...root.querySelectorAll("dt, th, label, span, div, p, strong, b, h3, h4, h5, h6, li")];
    const hits = els.filter((el) => { const t = text(el); return t.length <= 60 && pat.test(t) && ![...el.children].some((c) => pat.test(text(c))); });
    for (const el of hits) {
      const t = text(el), after = strip(t);
      if (after) yield after;
      let n = el;
      for (let i = 0; i < 4 && n && n !== root; i++) {
        const sib = n.nextElementSibling;
        if (sib && valueIn(text(sib))) yield text(sib);
        const p = n.parentElement;
        if (!p || p === root) break;
        const pt = text(p);
        if (pt.length > 200) break;
        const rest = pt.replace(t, "").trim();
        if (valueIn(rest)) yield rest;
        n = p;
      }
    }
    for (const el of root.querySelectorAll("td, dd, th, dt")) {
      const t = text(el);
      if (t.length > 120 || !pat.test(t)) continue;
      const after = strip(t);
      if (after) yield after;
      const sib = el.nextElementSibling;
      if (sib && text(sib)) yield text(sib);
    }
  }
  // First value, by pattern order, that read() accepts (read returns null to
  // pass): a "Current bid" label beside "1 BID" is skipped for the next one.
  function label(patterns, root = document, read = (v) => v) {
    for (const pat of patterns) {
      for (const v of candidates(pat, root)) { const r = read(v); if (r != null && r !== "") return r; }
    }
    return null;
  }
  const pctOf = (s) => { const m = String(s || "").match(/(\d+(\.\d+)?)\s*%/); return m ? +m[1] : null; };
  // "Buyer's Premium of 10.5% will be added" in a terms paragraph.
  const premiumInText = () => {
    const m = (document.body ? document.body.innerText : "").match(/buyer('|’)?s?\s*(premium|fee)[^%\n]{0,40}?(\d+(\.\d+)?)\s*%/i);
    return m ? +m[3] : null;
  };
  const isMoneyOnly = (s) => !!s && MONEY.test(s) && !String(s).replace(MONEY, "").replace(/[^A-Za-z]/g, "");
  // "1 Day Left", "Ends in 2h 31m", "Time remaining: 5 hrs" anywhere in a card.
  const LEFT = /(?:ends\s*in|time\s*(?:left|remaining)\s*:?)?\s*((?:\d+\s*(?:days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b[\s,]*)+)(?:left|remaining)?/i;
  const leftIn = (s) => { const m = String(s || "").match(LEFT); return m && /left|remaining|ends\s*in/i.test(m[0]) ? m[1] : null; };
  // An element's machine-readable time if it has one, else its text.
  // A date-only datetime ("2026-12-17") would read as midnight UTC, so the
  // element's own text wins when it has more (LiveAuctioneers).
  const timeOf = (el) => {
    if (!el) return null;
    const dt = el.getAttribute("datetime");
    const t = text(el);
    if (dt && /^\d{4}-\d{2}-\d{2}$/.test(dt.trim()) && /\d:\d\d/.test(t)) return t;
    return dt || el.getAttribute("data-end") || el.getAttribute("data-end-time") ||
      el.getAttribute("data-countdown") || t;
  };

  // ---------- build an adapter from a small site description ----------
  // cfg: { id, name, host: RegExp (hostname), listing: RegExp (full URL; capture
  //   groups form the key), sel: {title, price, endsAt, location, address,
  //   premium, card, resultTitle, resultPrice, resultEndsAt, resultLocation},
  //   labels: {...extra label patterns, tried before the shared ones},
  //   capabilities, verified: "live" | "url-only", notes }
  function site(cfg) {
    const sel = cfg.sel || {};
    const L = {};
    for (const k of Object.keys(LABELS)) L[k] = [...((cfg.labels || {})[k] || []), ...LABELS[k]];

    const matches = (url) => { try { return cfg.host.test(new URL(String(url)).hostname); } catch { return false; } };
    const keyOf = (url) => {
      const m = String(url).match(cfg.listing);
      if (!m) return null;
      const parts = m.slice(1).filter((x) => x != null);
      return parts.length ? parts.join("-").toLowerCase() : null;
    };
    const isListingUrl = (url) => matches(url) && !!keyOf(url);
    const listingKey = (url) => (matches(url) ? keyOf(url) : null);
    const q = (s, root = document) => (s ? root.querySelector(s) : null);
    // "Lot title | Live and Online Auctions on HiBid.com" -> "Lot title"
    const siteWord = cfg.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const stripSite = (s) => {
      if (!s) return s;
      const parts = String(s).split(/\s+[|–—-]\s+/);
      while (parts.length > 1 && parts[parts.length - 1].toLowerCase().replace(/[^a-z0-9]/g, "").includes(siteWord)) parts.pop();
      return parts.join(" | ");
    };

    function parseListing() {
      const ld = fromLd();
      const priceEl = q(sel.price);
      const priceText = text(priceEl) || label(L.price);
      const endsEl = q(sel.endsAt);
      const locText = text(q(sel.location)) || ld.location || label(L.location);
      const addrText = text(q(sel.address)) || "";
      const premEl = q(sel.premium);
      const premium = premEl ? (parseFloat(premEl.getAttribute("data-value")) || pctOf(text(premEl)))
        : (label(L.premium, document, pctOf) ?? premiumInText());
      // The page's own item first (selector, then JSON-LD), labels last: a
      // "Current bid" label may belong to a similar-items strip lower down.
      let price = priceEl ? priceOf(priceEl.getAttribute("title") || text(priceEl)) : null;
      if (price == null) price = ld.price ?? label(L.price, document, moneyIn) ?? priceOf(meta("product:price:amount"));
      const title = text(q(sel.title)) || ld.title || stripSite(meta("og:title")) || text(document.querySelector("h1")) || stripSite(document.title);
      const endsAt = parseWhen(timeOf(endsEl)) ?? ld.endsAt ?? label(L.endsAt, document, (v) => parseWhen(v));
      return {
        url: location.href.split("#")[0],
        title: String(title).trim().slice(0, 140),
        price,
        currency: ld.currency || currencyOf(priceText || "") || meta("product:price:currency") || "USD",
        endsAt,
        location: locText ? String(locText).split("\n")[0].trim().slice(0, 80) : null,
        // ZIPs only from address/location lines: lot numbers look like ZIPs.
        zip: zipIn(addrText) || ld.zip || zipIn(locText || ""),
        premiumPct: premium ?? null,
        highBidder: pageHas(L.highBidder),
        pickupOnly: pageHas(L.pickupOnly),
        pickupBy: label(L.pickupBy, document, (v) => pickupDeadline(v, endsAt))
      };
    }


    // Walk up from a listing link until the next level would hold another
    // listing; that last single-listing box is the card.
    function climbToCard(a, doc = document) {
      const k = keyOf(a.href);
      let n = a;
      for (let i = 0; i < 10 && n.parentElement && n.parentElement !== doc.body; i++) {
        const other = [...n.parentElement.querySelectorAll("a[href]")].some((x) => { const xk = keyOf(x.href); return xk && xk !== k; });
        if (other) break;
        n = n.parentElement;
      }
      return n;
    }

    // doc: the open page, or a page the background fetched and parsed in the
    // offscreen document (with a <base> so relative links resolve to the site).
    function parseResults(doc = document) {
      const out = new Map(), seen = new Set();
      for (const a of doc.querySelectorAll("a[href]")) {
        if (!isListingUrl(a.href)) continue;
        const k = keyOf(a.href);
        if (seen.has(k)) continue;     // image + title links to the same lot
        const card = sel.card ? a.closest(sel.card) : climbToCard(a, doc);
        if (!card || out.has(card)) continue;
        seen.add(k);
        const t = text(card);
        const titleEl = q(sel.resultTitle, card);
        const locEl = q(sel.resultLocation, card);
        const priceEl = q(sel.resultPrice, card);
        const loc = locEl ? text(locEl) : label(L.location, card);
        // The lot's longest link text: cards often link the photo first.
        const linkText = [...card.querySelectorAll("a[href]")].filter((x) => keyOf(x.href) === k)
          .map((x) => x.getAttribute("title") || text(x)).sort((p, n) => n.length - p.length)[0] || "";
        out.set(card, {
          card,
          url: a.href.split("#")[0],
          title: [titleEl && (titleEl.getAttribute("title") || text(titleEl)),
            text(card.querySelector("h2,h3,h4,h5")), linkText, ...t.split("\n")]
            .map((x) => String(x || "").trim()).find((x) => x && !isMoneyOnly(x))?.slice(0, 140) || "",
          price: priceEl ? priceOf(priceEl.getAttribute("title") || text(priceEl)) : moneyIn(t),
          currency: currencyOf(t) || "USD",
          endsAt: parseWhen(timeOf(q(sel.resultEndsAt, card))) ?? label(L.endsAt, card, (v) => parseWhen(v)) ??
            parseWhen(leftIn(t)),
          location: loc ? loc.split("\n")[0].trim().slice(0, 80) : null,
          zip: loc ? zipIn(loc) : null,
          pickupOnly: L.pickupOnly.some((p) => p.test(t))
        });
      }
      return [...out.values()];
    }

    const bid = bidKit(cfg.bid);
    GHSites.register({
      id: cfg.id, name: cfg.name,
      // Track only until a site's bid flow passes a dry run and an
      // owner-approved live bid (ROADMAP site adapter loop). A kit site with a
      // bid flow ships as bid: "unverified": off until the owner turns it on.
      // Background checks (alerts) are off unless the adapter turns them on:
      // only a site whose terms allow automated reading gets them (store build).
      capabilities: { track: true, alerts: false, bid: cfg.bid ? "unverified" : false, at: false, snipe: false, account: false,
        ...(cfg.capabilities || {}) },
      verified: cfg.verified || "url-only",
      notes: cfg.notes || "",
      // What the site's own terms say about bidding tools, shown in Settings.
      bidTerms: cfg.bidTerms || null,
      // What GavelHawk does on the site and why, in one line for Settings.
      termsNote: cfg.termsNote || null,
      search: cfg.search || null,       // { url: "...{q}...", mode: "fetch" | "tab" | "visible" }, see registry.js
      matches, isListingUrl, listingKey,
      parseListing, parseResults,
      ...bid
    });
  }

  // ---------- bid flow (M9) ----------
  // cfg.bid: {
  //   input, button: exact selectors of the amount box and the bid button
  //   opener:   optional button that reveals the bid box (GSA's "Place Bid"),
  //             openerText: RegExp its label must match
  //   confirm:  selector of the site's own confirm button, if it has one
  //   confirmRequired: true when the site always asks to confirm (a modal):
  //             then GavelHawk can type and press bid early and keep the
  //             confirm click for the exact moment (snipe staging)
  //   flow:     "page" (confirm on the same page, default) or "nextpage" (the
  //             bid button loads a review page that holds the confirm button)
  //   verifyPage: RegExp for that review page's URL (flow "nextpage")
  //   placed / failed: extra RegExps for the text a page shows after a bid
  // }
  // Never matched as a confirm: buy-now, purchase, cancel or close buttons.
  const NOT_CONFIRM = /buy\s*(it\s*)?now|purchase|cancel|close|no\b|back|edit|increase|watch/i;
  const CONFIRM_TEXT = /^\s*(confirm(\s*bid)?|place\s*(my\s*)?bid|submit\s*bid|yes,?\s*(place|submit)?\s*(my\s*)?bid|bid)\s*$/i;
  const PLACED = [/bid\s*(has\s*been\s*|was\s*)?(placed|accepted|received|submitted)/i, /you\s*are\s*(the\s*)?(current\s*)?high(est)?\s*bidder/i,
    /you('|’)re\s*(the\s*)?(high(est)?\s*bidder|winning)/i, /thank\s*you\s*for\s*(your\s*)?bid/i];
  const FAILED = [/outbid/i, /bid\s*(was\s*)?(not|rejected|declined|too\s*low)/i, /must\s*be\s*(at\s*least|greater|higher)/i,
    /(log|sign)\s*in\s*to\s*bid/i, /please\s*(log|sign)\s*in/i, /not\s*(approved|registered)\s*to\s*bid/i, /auction\s*(has\s*)?(closed|ended)/i];

  function bidKit(b) {
    const none = { findBidControls: () => ({ input: null, button: null }), findConfirm: () => null };
    if (!b) return none;
    const { isVisible } = GHParseUtil;
    const q = (s) => (s ? document.querySelector(s) : null);
    const seen = (el) => !!el && isVisible(el);
    function findBidControls() {
      const input = q(b.input), button = q(b.button);
      return { input: seen(input) ? input : null, button: seen(button) ? button : null };
    }
    // The control that shows the bid box, when the box is hidden until asked for.
    const openBidBox = () => {
      if (findBidControls().input || !b.opener) return null;
      return [...document.querySelectorAll(b.opener)].find((o) => seen(o) && (!b.openerText || b.openerText.test(text(o)))) || null;
    };
    function findConfirm(root = document) {
      const exact = b.confirm && root.querySelector(b.confirm);
      if (exact) return isVisible(exact) ? exact : null;
      // Only buttons inside a dialog, whose whole label is a confirm word.
      // Never the bid button itself: pressing it twice would bid twice.
      const bidBtn = (x) => !!(b.button && x.closest(b.button)) || !!(b.opener && x.matches(b.opener));
      return [...root.querySelectorAll("[role=dialog] button, [role=alertdialog] button, .modal button, .ui.modal .button, dialog button")]
        .find((x) => isVisible(x) && !bidBtn(x) && CONFIRM_TEXT.test(text(x)) && !NOT_CONFIRM.test(text(x))) || null;
    }
    const isBidConfirm = (el) => !!(el && el.closest && ((b.confirm && el.closest(b.confirm)) ||
      (b.flow !== "nextpage" && !b.confirm && b.button && el.closest(b.button))));
    const bidAmount = () => { const i = q(b.input); return i ? num(i.value) : null; };
    // After a bid: "placed", "failed: <text>" or null (can't tell from the page).
    // before: the page text from just before the bid click. Only words that
    // weren't already on the page count ("Get an email if you're outbid").
    function bidOutcome(before = "") {
      const body = document.body ? document.body.innerText : "";
      const fresh = (p) => { const m = body.match(p); return m && !(before && p.test(before)) ? m : null; };
      const fail = [...(b.failed || []), ...FAILED].map(fresh).find(Boolean);
      if (fail) return "failed: " + fail[0];
      if ([...(b.placed || []), ...PLACED].some(fresh)) return "placed";
      return null;
    }
    // flow "nextpage": the review page the bid button loads.
    const isVerifyPage = (url) => !!(b.verifyPage && b.verifyPage.test(String(url)));
    // Amounts the review page shows, so the confirm is only pressed when the
    // page is about the amount GavelHawk typed.
    const amountsShown = () => [...(document.body ? document.body.innerText : "").matchAll(/\$\s*([\d,]+(?:\.\d+)?)/g)]
      .map((m) => +m[1].replace(/,/g, ""));
    function findVerifyConfirm() {
      const exact = b.verifyConfirm && document.querySelector(b.verifyConfirm);
      if (exact) return isVisible(exact) ? exact : null;
      return [...document.querySelectorAll("button, input[type=submit], input[type=button], a.button, a.btn")]
        .find((x) => isVisible(x) && CONFIRM_TEXT.test(text(x) || x.value || "") && !NOT_CONFIRM.test(text(x) || x.value || "")) || null;
    }
    return { findBidControls, findConfirm, openBidBox, isBidConfirm, bidAmount, bidOutcome,
      bidFlow: b.flow || "page", confirmRequired: !!b.confirmRequired,
      isVerifyPage, amountsShown, findVerifyConfirm, bidSel: b };
  }

  globalThis.GHGeneric = { site, bidKit, parseWhen, pickupDeadline, pickupByOnPage, fromLd, ldNodes, meta, priceOf, pctOf, moneyIn, LABELS };
})();
