// Site registry and parsing helpers shared by every site adapter.
// Plain script (no import/export): loaded as a content script, imported for
// side effects by the background module, and script-tagged in extension pages.
// See src/sites/adapter-contract.md.
(function () {
  if (globalThis.GHSites) return;
  const sites = new Map();

  const REQUIRED = ["id", "name", "matches", "isListingUrl", "listingKey"];
  function register(a) {
    for (const k of REQUIRED) if (a[k] == null) throw new Error(`GavelHawk adapter missing "${k}"`);
    if (!/^[a-z0-9-]+$/.test(a.id)) throw new Error(`GavelHawk adapter id "${a.id}" must be lowercase letters/digits`);
    sites.set(a.id, { capabilities: {}, ...a });
  }
  const all = () => [...sites.values()];
  const byId = (id) => sites.get(id) || null;
  const forUrl = (url) => { try { return all().find((s) => s.matches(String(url))) || null; } catch { return null; } };
  // "<site>:<key>", the id of an auction record.
  function recordId(url) {
    const s = forUrl(url);
    const k = s && s.listingKey(url);
    return s && k ? `${s.id}:${k}` : null;
  }
  const isListingUrl = (url) => !!forUrl(url)?.isListingUrl(url);
  // Capability of the site behind a URL: "bid", "snipe", "alerts", "track"...
  // Off unless the adapter turns it on.
  const can = (url, cap) => !!forUrl(url)?.capabilities?.[cap];
  // Bidding from GavelHawk (M9). kind: "now" (one bid, placed right away),
  // "at" (at a set time) or "snipe" (N seconds before close).
  // capabilities.bid: true = flow checked live; "unverified" = built from the
  //   site's logged-out page and fake pages only, so it stays off until the
  //   owner ticks the site under Settings > Bidding (settings.bidSites).
  // capabilities.at: set-time bids (defaults to on for a checked site).
  // capabilities.snipe: seconds-before-close bids.
  // Each site's terms decide which kinds it gets (see its adapter's bidTerms).
  const BID_KINDS = ["now", "at", "snipe"];
  function canBid(siteOrUrl, kind = "now", settings = null) {
    const s = typeof siteOrUrl === "object" && siteOrUrl ? siteOrUrl : (byId(siteOrUrl) || forUrl(siteOrUrl));
    const c = (s && s.capabilities) || {};
    if (!c.bid || !BID_KINDS.includes(kind)) return false;
    if (c.bid !== true && !((settings && settings.bidSites) || []).includes(s.id)) return false;
    if (kind === "snipe") return !!c.snipe;
    if (kind === "at") return c.at != null ? !!c.at : c.bid === true;
    return true;
  }
  // Which bid kinds a site offers at all, ignoring the owner's switch.
  const bidKinds = (siteOrId) => {
    const s = typeof siteOrId === "object" && siteOrId ? siteOrId : byId(siteOrId);
    return s ? BID_KINDS.filter((k) => canBid(s, k, { bidSites: [s.id] })) : [];
  };
  // Cross-site search (adapter.search = { url: "...{q}...", mode }).
  //   mode "fetch":   the page's own HTML holds the results; the background
  //                   fetches it (no tab) and parses it in the offscreen page.
  //   mode "tab":     a JavaScript app; read in a hidden tab that closes after.
  //   mode "visible": the site's terms bar automated reading; open a tab the
  //                   user can see, only when they press Search, and leave it open.
  // No search (or no url) means the dashboard links to the site's own search.
  const SEARCH_MODES = ["fetch", "tab", "visible"];
  function searchUrl(idOrSite, q) {
    const s = typeof idOrSite === "string" ? byId(idOrSite) : idOrSite;
    if (!s || !s.search || !s.search.url) return null;
    return s.search.url.replace(/\{q\}/g, encodeURIComponent(String(q || "").trim()));
  }
  const searchMode = (idOrSite) => {
    const s = typeof idOrSite === "string" ? byId(idOrSite) : idOrSite;
    const m = s && s.search && s.search.url && s.search.mode;
    return SEARCH_MODES.includes(m) ? m : null;
  };

  // ---------- parsing helpers for adapters ----------
  const text = (el) => (el ? el.innerText || el.textContent || "" : "").trim();
  const num = (s) => { const m = String(s).replace(/,/g, "").match(/\$?\s*(\d+(\.\d+)?)/); return m ? +m[1] : null; };
  const zipIn = (s) => (String(s).match(/\b(\d{5})(?:-\d{4})?\b/) || [])[1] || null;
  const isVisible = (el) => !!(el && (el.offsetParent || el.getClientRects().length));

  // The text that sits next to a label like "Current Bid".
  function byLabel(patterns, root = document) {
    const els = root.querySelectorAll("dt, th, label, span, div, p, strong, b, h3, h4, h5, li");
    for (const pat of patterns) {           // patterns are in priority order
      for (const el of els) {
        const t = text(el);
        if (t.length > 60 || !pat.test(t)) continue;
        // Use the innermost element holding the label, not its wrappers.
        if ([...el.children].some((c) => pat.test(text(c)))) continue;
        const after = t.replace(new RegExp("^.*?" + pat.source + "\\s*:?", "i"), "").trim();
        if (after) return after;
        const sib = el.nextElementSibling;
        if (sib && text(sib)) return text(sib);
        const parentText = text(el.parentElement);
        if (parentText.length < 200) {
          const rest = parentText.replace(t, "").trim();
          if (rest) return rest;
        }
      }
    }
    return null;
  }
  function pageHas(patterns) {
    const body = document.body ? document.body.innerText : "";
    return patterns.some((p) => p.test(body));
  }

  globalThis.GHSites = { register, all, byId, forUrl, recordId, isListingUrl, can, canBid, bidKinds, BID_KINDS, searchUrl, searchMode, SEARCH_MODES };
  globalThis.GHParseUtil = { text, num, zipIn, isVisible, byLabel, pageHas };
})();
