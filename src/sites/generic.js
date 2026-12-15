// Shared parsing kit for site adapters (M5/M6). Plain script, loaded after
// registry.js and before any adapter. A "kit" adapter only has to give its
// URL rules and, where known, exact selectors; reading falls back through
// exact selectors -> schema.org JSON-LD -> label text ("Current Bid: $40")
// -> page meta tags. A missing field stays null: never guess.
// Contract: src/sites/adapter-contract.md ("Kit adapters").
(function () {
  if (globalThis.GHGeneric) return;
  const { text, num, zipIn, byLabel, pageHas } = GHParseUtil;

  // ---------- dates ----------
  const TZ = { EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500", MST: "-0700", MDT: "-0600",
    PST: "-0800", PDT: "-0700", AKST: "-0900", AKDT: "-0800", HST: "-1000",
    ET: "-0500", CT: "-0600", MT: "-0700", PT: "-0800",
    UTC: "+0000", GMT: "+0000", BST: "+0100", CET: "+0100", CEST: "+0200",
    AEST: "+1000", AEDT: "+1100" };
  const UNIT = { d: 864e5, h: 36e5, m: 6e4, s: 1e3 };

  // Absolute times ("Wednesday, January 24, 2024 10:17 AM ET",
  // "21h50m(Nov 21, 2026 12:22 PM EST)", ISO) or, when there is no year in the
  // text, a countdown ("2d 3h 15m", "1 day 4 hours") counted from now.
  // Countdowns are only good to the smallest unit shown.
  function parseWhen(s, now = Date.now()) {
    if (s == null || s === "") return null;
    if (typeof s === "number") return s > 1e12 ? s : s * 1000;
    let t = String(s).replace(/\s+/g, " ").trim();
    const par = t.match(/\(([^)]*\d{4}[^)]*)\)/);
    if (par) t = par[1].trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(t)) { const ms = Date.parse(t); return isNaN(ms) ? null : ms; }
    if (/\b\d{4}\b/.test(t)) {
      t = t.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "")
        .replace(/(\d)(st|nd|rd|th)\b/gi, "$1").replace(/\s+at\s+/i, " ").replace(/[()]/g, "").trim();
      const m = t.match(/^(.*\S)\s+([A-Za-z]{1,5})\.?$/);
      if (m && TZ[m[2].toUpperCase()]) t = m[1] + " GMT" + TZ[m[2].toUpperCase()];
      const ms = Date.parse(t);
      return isNaN(ms) ? null : ms;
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
    pickupOnly: [/pick\s*-?\s*up\s*only/i, /no\s*shipping/i, /shipping\s+is\s+not\s+available/i, /local\s*pick\s*-?\s*up\s*only/i]
  };
  const MONEY = /(US\s?\$|CA\s?\$|C\$|A\$|\$|USD|CAD|£|€)\s*[\d,]+(\.\d+)?/;
  const currencyOf = (s) => /CAD|CA\s?\$|C\$/.test(s) ? "CAD" : /£|GBP/.test(s) ? "GBP" : /€|EUR/.test(s) ? "EUR" :
    /A\$|AUD/.test(s) ? "AUD" : null;
  const priceOf = (s) => {
    if (s == null || s === "") return null;
    if (/^\s*free\s*$/i.test(s)) return 0;
    const m = String(s).match(MONEY);
    return m ? num(m[0].replace(/^[^\d$]*\$?|USD|CAD/g, "")) : num(s);
  };
  // byLabel, then table cells ("<td>Location: Tucson, AZ</td>"), which byLabel doesn't scan.
  function label(patterns, root = document) {
    const v = byLabel(patterns, root);
    if (v) return v;
    const cells = root.querySelectorAll("td, dd, th, dt");
    for (const pat of patterns) {
      for (const el of cells) {
        const t = text(el);
        if (t.length > 120 || !pat.test(t)) continue;
        const after = t.replace(new RegExp("^.*?" + pat.source + "\\s*:?", "i"), "").trim();
        if (after) return after;
        const sib = el.nextElementSibling;
        if (sib && text(sib)) return text(sib);
      }
    }
    return null;
  }
  const pctOf = (s) => { const m = String(s || "").match(/(\d+(\.\d+)?)\s*%/); return m ? +m[1] : null; };
  // An element's machine-readable time if it has one, else its text.
  const timeOf = (el) => el ? (el.getAttribute("datetime") || el.getAttribute("data-end") ||
    el.getAttribute("data-end-time") || el.getAttribute("data-countdown") || text(el)) : null;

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

    function parseListing() {
      const ld = fromLd();
      const priceText = text(q(sel.price)) || label(L.price);
      const priceEl = q(sel.price);
      const endsEl = q(sel.endsAt);
      const locText = text(q(sel.location)) || ld.location || label(L.location);
      const addrText = text(q(sel.address)) || "";
      const premEl = q(sel.premium);
      const premium = premEl ? (parseFloat(premEl.getAttribute("data-value")) || pctOf(text(premEl))) : pctOf(label(L.premium));
      let price = priceOf(priceEl && (priceEl.getAttribute("title") || "") || priceText);
      if (price == null) price = ld.price ?? priceOf(meta("product:price:amount"));
      const title = text(q(sel.title)) || ld.title || meta("og:title") || text(document.querySelector("h1")) || document.title;
      return {
        url: location.href.split("#")[0],
        title: String(title).trim().slice(0, 140),
        price,
        currency: ld.currency || currencyOf(priceText || "") || meta("product:price:currency") || "USD",
        endsAt: parseWhen(timeOf(endsEl)) ?? ld.endsAt ?? parseWhen(label(L.endsAt)),
        location: locText ? String(locText).split("\n")[0].trim().slice(0, 80) : null,
        // ZIPs only from address/location lines: lot numbers look like ZIPs.
        zip: zipIn(addrText) || ld.zip || zipIn(locText || ""),
        premiumPct: premium ?? null,
        highBidder: pageHas(L.highBidder),
        pickupOnly: pageHas(L.pickupOnly)
      };
    }

    // Walk up from a listing link until the next level would hold another
    // listing; that last single-listing box is the card.
    function climbToCard(a) {
      const k = keyOf(a.href);
      let n = a;
      for (let i = 0; i < 10 && n.parentElement && n.parentElement !== document.body; i++) {
        const other = [...n.parentElement.querySelectorAll("a[href]")].some((x) => { const xk = keyOf(x.href); return xk && xk !== k; });
        if (other) break;
        n = n.parentElement;
      }
      return n;
    }

    function parseResults() {
      const out = new Map(), seen = new Set();
      for (const a of document.querySelectorAll("a[href]")) {
        if (!isListingUrl(a.href)) continue;
        const k = keyOf(a.href);
        if (seen.has(k)) continue;     // image + title links to the same lot
        const card = sel.card ? a.closest(sel.card) : climbToCard(a);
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
          title: ((titleEl && (titleEl.getAttribute("title") || text(titleEl))) ||
            text(card.querySelector("h2,h3,h4,h5")) || linkText).trim().slice(0, 140),
          price: priceEl ? priceOf(priceEl.getAttribute("title") || text(priceEl)) : priceOf((t.match(MONEY) || [])[0]),
          currency: currencyOf(t) || "USD",
          endsAt: parseWhen(timeOf(q(sel.resultEndsAt, card))) ?? parseWhen(label(L.endsAt, card)),
          location: loc ? loc.split("\n")[0].trim().slice(0, 80) : null,
          zip: loc ? zipIn(loc) : null,
          pickupOnly: L.pickupOnly.some((p) => p.test(t))
        });
      }
      return [...out.values()];
    }

    const none = () => ({ input: null, button: null });
    GHSites.register({
      id: cfg.id, name: cfg.name,
      // Track only until a site's bid flow passes a dry run and an
      // owner-approved live bid (ROADMAP site adapter loop).
      capabilities: { track: true, alerts: true, bid: false, snipe: false, account: false, ...(cfg.capabilities || {}) },
      verified: cfg.verified || "url-only",
      notes: cfg.notes || "",
      matches, isListingUrl, listingKey,
      parseListing, parseResults,
      findBidControls: none, findConfirm: () => null
    });
  }

  globalThis.GHGeneric = { site, parseWhen, fromLd, ldNodes, meta, priceOf, pctOf, LABELS };
})();
