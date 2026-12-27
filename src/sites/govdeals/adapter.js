// GovDeals site adapter. Everything that depends on GovDeals' page layout or
// URLs lives in this folder, so a site redesign means editing one place.
// Contract: src/sites/adapter-contract.md.
//
// Each selector can be set to an exact CSS selector (right-click the element
// on GovDeals -> Inspect -> copy its id/class). Left as null, GavelHawk falls
// back to reading the page text by its labels ("Current Bid", "Location"...).
(function () {
  const { text, num, zipIn, isVisible, byLabel, pageHas } = GHParseUtil;
  // Verified against live govdeals.com on 2026-11-20 (logged out).
  const SEL = {
    // listing page (/en/asset/<account>/<asset>)
    title: "h1.product-title",
    price: "#currentBid",                         // "$36.00 USD (10 Bids)"
    endsAt: ".product-details app-ux-timer",      // "21h50m(Nov 21, 2026 12:22 PM EST)"
    location: "#lnkAssetDetailLocation",          // "Winona, Minnesota, USA" (no ZIP)
    address: "#seller_information a[href*='maps.google']", // street address with ZIP
    premium: "#lblBuyerPremium",                  // data-value="12.5"
    // bid controls: verified signed in, 2026-11-20 (web session)
    bidInput: "#bid-box-input-bid-amount",        // "Enter Bid Amount"
    bidButton: "#btnPostBid",                     // "Bid Now": an <a>, not a <button>
    confirmButton: "#btnAcceptbid",               // "Accept Bid", hidden until Bid Now is clicked
    autoBid: "#isAutoBid",                        // GovDeals proxy bidding, checked by default
    // search results (grid view)
    resultCard: ".card-search",
    resultExclude: ".swiper",                     // featured carousels reuse the card markup
    resultTitle: "a.link-click",                  // title attr holds the untruncated title
    resultPrice: "[name=pAssetCurrentBid], p.card-amount",  // title="275", "USD 275.00"; "Free" has no name attr
    resultLocation: "[name=pAssetLocation], p.card-grey",   // "Nashville , Tennessee, USA" (no ZIP)
    resultEndsAt: "app-ux-timer"
  };

  const LABELS = {
    price: [/current\s*bid/i, /high\s*bid/i, /starting\s*bid/i],
    endsAt: [/auction\s*clos\w*/i, /closing\s*date/i, /end\s*date/i, /\bends\b/i],
    location: [/(item\s*|pickup\s*)?location/i],
    highBidder: [/you\s*are\s*(the\s*)?(current\s*)?high(est)?\s*bidder/i, /you('|’)re\s*winning/i],
    pickupOnly: [/pick\s*-?\s*up\s*only/i, /no\s*shipping/i, /shipping\s+is\s+not\s+available/i],
    // Account pages (My Bids / Won / Lost). UNVERIFIED: GovDeals' signed-in
    // account pages haven't been seen by an agent yet; these are best guesses.
    acctWinning: [/\bwinning\b/i, /high(est)?\s*bidder/i],
    acctOutbid: [/\boutbid\b/i, /not\s+(the\s+)?high(est)?\s*bidder/i],
    myBid: [/my\s*(max(imum)?\s*)?bid/i, /your\s*(max(imum)?\s*)?bid/i]
  };

  // GovDeals shows "21h50m(Nov 21, 2026 12:22 PM EST)": take the part in
  // parentheses and turn the zone name into an offset, so the time is right
  // whatever zone the user's computer is in.
  const TZ = { EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500", MST: "-0700", MDT: "-0600",
    PST: "-0800", PDT: "-0700", AKST: "-0900", AKDT: "-0800", HST: "-1000",
    ET: "-0500", CT: "-0600", MT: "-0700", PT: "-0800" };
  function parseWhen(s) {
    if (!s) return null;
    let t = (String(s).match(/\(([^)]*\d{4}[^)]*)\)/) || [, s])[1].trim();
    const m = t.match(/^(.*?)\s+([A-Z]{2,4})$/);
    if (m && TZ[m[2]]) t = m[1] + " GMT" + TZ[m[2]];
    const ms = Date.parse(t);
    return isNaN(ms) ? null : ms;
  }


  function parseListing() {
    const q = (s) => (s ? document.querySelector(s) : null);
    const title = text(q(SEL.title)) || text(document.querySelector("h1")) || document.title;
    const priceText = text(q(SEL.price)) || byLabel(LABELS.price);
    const endText = text(q(SEL.endsAt)) || byLabel(LABELS.endsAt);
    const locText = text(q(SEL.location)) || byLabel(LABELS.location);
    const addrText = text(q(SEL.address)) || byLabel([/item\s*location/i]) || "";
    const prem = q(SEL.premium);
    const premiumPct = prem ? parseFloat(prem.getAttribute("data-value") || text(prem)) : NaN;
    return {
      url: location.href.split("#")[0],
      title: title.slice(0, 140),
      price: num(priceText),
      currency: /\bCAD\b|CA\s?\$|C\$/.test(priceText || "") ? "CAD" : "USD",
      endsAt: parseWhen(endText),
      location: locText ? locText.split("\n")[0].slice(0, 80) : null,
      zip: zipIn(addrText) || zipIn(locText || ""),
      premiumPct: isNaN(premiumPct) ? null : premiumPct,
      highBidder: pageHas(LABELS.highBidder),
      pickupOnly: pageHas(LABELS.pickupOnly),
      // Removal deadline by its label (M10.5; not yet checked on a live page).
      pickupBy: globalThis.GHGeneric ? GHGeneric.pickupByOnPage(parseWhen(endText)) : null
    };
  }

  // Search results: every link to an asset page, grouped into its card.
  function parseResults() {
    const out = new Map();
    const links = document.querySelectorAll('a[href*="/asset/"]');
    for (const a of links) {
      if (SEL.resultExclude && a.closest(SEL.resultExclude)) continue;
      // With resultCard set, links outside a card (recommendation widgets,
      // nav) are skipped instead of guessed at.
      const card = SEL.resultCard ? a.closest(SEL.resultCard) : climbToCard(a);
      if (!card || out.has(card)) continue;
      const t = text(card);
      const q = (s) => (s ? card.querySelector(s) : null);
      const titleEl = q(SEL.resultTitle), priceEl = q(SEL.resultPrice), locEl = q(SEL.resultLocation);
      const loc = locEl ? (locEl.getAttribute("title") || text(locEl)).replace(/\s+,/g, ",").trim() : null;
      out.set(card, {
        card,
        url: a.href.split("#")[0],
        title: ((titleEl && (titleEl.getAttribute("title") || text(titleEl))) ||
          text(card.querySelector("h2,h3,h4,h5")) || text(a)).slice(0, 140),
        price: priceEl ? (/^\s*free\s*$/i.test(text(priceEl)) ? 0 : num(priceEl.getAttribute("title") || text(priceEl)))
          : num((t.match(/(\$|USD|CAD)\s*[\d,]+(\.\d+)?/) || [])[0]?.replace(/^(USD|CAD)/, "") || ""),
        currency: /CAD/.test(text(priceEl)) ? "CAD" : "USD",
        endsAt: parseWhen(text(q(SEL.resultEndsAt))),
        location: loc,
        // Cards carry no ZIP. Read one only from the location line, never the
        // whole card: lot numbers like "25917-1" look like ZIPs.
        // Never fall back to the whole card text: lot numbers look like ZIPs.
        zip: loc ? zipIn(loc) : null,
        pickupOnly: LABELS.pickupOnly.some((p) => p.test(t))
      });
    }
    return [...out.values()];
  }

  // Walk up from a link until the next level up would include a different
  // listing; that last single-listing box is the card.
  const assetIds = (n) => new Set([...n.querySelectorAll('a[href*="/asset/"]')]
    .map((a) => (a.href.match(/asset\/\d+\/\d+/i) || [a.href])[0]));
  function climbToCard(el) {
    let n = el;
    for (let i = 0; i < 10 && n.parentElement && n.parentElement !== document.body; i++) {
      if (assetIds(n.parentElement).size > 1) break;
      n = n.parentElement;
    }
    return /(\$|USD)\s*\d/.test(text(n)) ? n : null;
  }

  function findBidControls() {
    const input = (SEL.bidInput && document.querySelector(SEL.bidInput)) ||
      [...document.querySelectorAll("input")].find((i) =>
        /bid/i.test([i.id, i.name, i.placeholder, i.getAttribute("aria-label")].join(" ")) && i.type !== "hidden");
    const button = (SEL.bidButton && document.querySelector(SEL.bidButton)) ||
      [...document.querySelectorAll("button, a, input[type=submit]")].find((b) => /^(place\s*bid|bid\s*now|submit\s*bid)$/i.test(text(b) || b.value));
    return { input, button };
  }


  // Only returns the confirm button once it is on screen: #btnAcceptbid sits
  // hidden in the bid box until Bid Now is clicked.
  function findConfirm() {
    const exact = SEL.confirmButton && document.querySelector(SEL.confirmButton);
    if (exact) return isVisible(exact) ? exact : null;
    return [...document.querySelectorAll("[role=dialog] button, .modal button, mat-dialog-container button")]
        .find((b) => /confirm|yes|place\s*bid|submit/i.test(text(b)));
  }

  // Responses forwarded by pagehook.js from GovDeals' own API calls:
  //   bids/bidbox/...         {"assetAuctionEndDateUTC":"2026-11-21T17:22:00Z", "autoExtensionCount":0, ...}
  //   buyers/servertimestamp  {"serverUtcDateTime":"2026-11-20T21:04:29.1067312Z"}
  // Returns { endsAt, key } or { serverNow } (ms), or null. key matches
  // GH.listingKey ("<account>-<asset>"); the bid-box URL is .../bidbox/GD/<account>/<asset>/...
  function readApi(url, body) {
    let j; try { j = JSON.parse(body); } catch { return null; }
    if (/bidbox/i.test(url) && j && j.assetAuctionEndDateUTC) {
      const ms = Date.parse(j.assetAuctionEndDateUTC);
      const m = String(url).match(/bidbox\/[^/]+\/(\d+)\/(\d+)/i);
      return isNaN(ms) ? null : { endsAt: ms, key: m ? `${m[1]}-${m[2]}` : null, extensions: j.autoExtensionCount ?? null };
    }
    if (/servertimestamp/i.test(url) && j && j.serverUtcDateTime) {
      const ms = Date.parse(j.serverUtcDateTime);
      return isNaN(ms) ? null : { serverNow: ms };
    }
    return null;
  }

  // ---------- bids placed by hand (M3.2) ----------
  // True when a click lands on the final "Accept Bid" button.
  const isBidConfirm = (el) => !!(el && el.closest && SEL.confirmButton && el.closest(SEL.confirmButton));
  const bidAmount = () => { const i = SEL.bidInput && document.querySelector(SEL.bidInput); return i ? num(i.value) : null; };

  // ---------- account pages, read only (M3.3) ----------
  // kind: "bids" (open bids), "won" or "lost": the user says which page this is.
  // UNVERIFIED layout: reads every asset link grouped into its card, like results.
  function readAccountPages(kind = "bids") {
    const out = [], seen = new Set();
    for (const a of document.querySelectorAll('a[href*="/asset/"]')) {
      if (SEL.resultExclude && a.closest(SEL.resultExclude)) continue;
      const url = a.href.split("#")[0], key = listingKey(url);
      if (!key || seen.has(key)) continue;
      const card = (SEL.resultCard && a.closest(SEL.resultCard)) || climbToCard(a);
      if (!card) continue;
      seen.add(key);
      const t = text(card);
      const amounts = (t.match(/(\$|USD)\s?[\d,]+(\.\d+)?/g) || []).map((x) => num(x.replace(/USD/, "")));
      const status = kind === "won" ? "won" : kind === "lost" ? "lost"
        : LABELS.acctOutbid.some((p) => p.test(t)) ? "outbid"
        : LABELS.acctWinning.some((p) => p.test(t)) ? "winning" : "bidding";
      const mine = byLabel(LABELS.myBid, card);
      out.push({
        url, key,
        title: ((a.getAttribute("title") || text(a)) || text(card.querySelector("h2,h3,h4,h5"))).slice(0, 140),
        status,
        myBid: mine ? num(mine) : null,
        finalPrice: kind === "bids" ? null : (amounts[0] ?? null),
        endsAt: parseWhen(text(card.querySelector(SEL.resultEndsAt)))
      });
    }
    return out;
  }

  const autoBidOn = () => { const a = SEL.autoBid && document.querySelector(SEL.autoBid); return a ? a.checked : null; };

  // ---------- URLs ----------
  const HOST = /^https:\/\/(www\.)?govdeals\.com\//i;
  const matches = (url) => HOST.test(String(url || ""));
  // Asset pages end in /asset/<account>/<asset>
  const isListingUrl = (url) => matches(url) && /\/asset\/\d+\/\d+/i.test(String(url));
  function listingKey(url) {
    const m = String(url).match(/asset\/(\d+)\/(\d+)/i);
    return m ? `${m[1]}-${m[2]}` : null;
  }

  GHSites.register({
    id: "govdeals", name: "GovDeals",
    // Store build (2026-12-27): the Liquidity Services User Agreement
    // (effective April 1, 2021) covers GovDeals and bans "spiders, crawlers,
    // robots or any other similar means to access our Site" (section 2) and
    // recording or storing listing data (Appendix D, section 3). So: no
    // bidding, timed bids or account-page import from GavelHawk, no
    // background checks, no hidden-tab search, and the site starts off. The
    // pre-compliance build is kept on branch backup/pre-compliance-2026-12-27.
    capabilities: { track: true, alerts: false, bid: false, at: false, snipe: false, account: false },
    bidTerms: "Bid on the site. The Liquidity Services User Agreement (section 2) bans robots or similar means to access GovDeals.",
    termsNote: "Off until you turn it on: its user agreement bans robots and storing its listing data. When on, GavelHawk only helps on pages you open.",
    // Search: only in a tab you can see, when you press Search.
    search: { url: "https://www.govdeals.com/en/search?kWord={q}", mode: "visible" },
    matches, isListingUrl, listingKey,
    parseListing, parseResults, findBidControls, findConfirm, autoBidOn, readApi,
    isBidConfirm, bidAmount, readAccountPages,
    parseWhen, SEL   // GovDeals-only extras, used by tests
  });
})();
