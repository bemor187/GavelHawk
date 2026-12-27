# Site adapter contract

GavelHawk's core (background worker, content script, popup, dashboard) knows
nothing about any auction site's page layout. Everything site-specific lives in
one folder per site, `src/sites/<id>/`, behind the contract below.

## Files per site

| File | Required | What |
|---|---|---|
| `src/sites/<id>/site.json` | yes | Static facts the manifest generator needs: `id`, `name`, `matches` (content-script match patterns), `hosts` (extra host permissions, e.g. the site's API host), `pagehook` (true if the site has a `pagehook.js`). |
| `src/sites/<id>/adapter.js` | yes | Plain script (no import/export). Calls `GHSites.register({...})` with the object described below. Must be safe to load in the service worker, popup and dashboard: touch `document` only inside functions. |
| `src/sites/<id>/pagehook.js` | no | Runs in the page's own JS world at `document_start`. May only forward responses the site's app already fetches (`window.postMessage({__gavelhawk:1, url, body, sentAt, recvAt})`). Never makes requests, never reads cookies or keys. |
| `tests/fixtures/<id>/` | yes | Saved pages (personal info stripped) used by `tests/unit/*-<id>-*.js`. |
| `docs/sites/<id>.md` | from M5 | Recon notes: page types, login, terms on automation. |

After adding or changing a `site.json`, run `node tools/gen-manifest.js` (the
standing checks fail if `manifest.json` is out of date).

## The adapter object

```js
GHSites.register({
  id: "govdeals",                 // short, lowercase, stable: part of every record id
  name: "GovDeals",               // shown in the UI
  capabilities: { track: true, alerts: true, bid: true, snipe: true, account: false },

  // ---- URLs (pure functions, usable anywhere) ----
  matches(url),                   // true if this adapter handles the URL at all
  isListingUrl(url),              // true for a single-auction page
  listingKey(url),                // site-local key, e.g. "4321-1001"; null if not a listing

  // ---- page reading (content script only; read the current document) ----
  parseListing(),                 // -> Listing (below)
  parseResults(),                 // -> [{ card: Element, ...Listing }]  (search/results pages)
  readAccountPages(kind),         // optional: kind in "bids" | "won" | "lost" -> [AccountItem]
  accountUrls,                    // optional: { bids, won, lost } page URLs readAccountPages understands

  // ---- bidding (content script only) ----
  findBidControls(),              // -> { input, button } (elements or null)
  findConfirm(),                  // -> visible confirm element or null
  autoBidOn(),                    // optional: true/false/null (site proxy-bid box state)

  // ---- exact close time (optional) ----
  readApi(url, body),             // body of a response forwarded by pagehook.js ->
                                  //   { endsAt, key, extensions } | { serverNow } | null
});
```

### Listing

```js
{ url, title, price, currency, endsAt /* ms, server clock */, location, zip,
  premiumPct /* null if not shown */, highBidder /* bool */, pickupOnly /* bool */, category /* optional */ }
```

`price` is a number (0 for "Free"), or null if not found. Never guess: a missing
field is `null`, and the core copes.

### AccountItem

```js
{ url, key, title, status /* "bidding" | "winning" | "outbid" | "won" | "lost" */,
  myBid, finalPrice, endsAt }
```

## Rules

1. Selectors and label patterns live only in the adapter (standing check 4).
2. Adapters never click anything except from `findBidControls`/`findConfirm`
   results handed to the core's bid code, which only acts on owner-approved bids.
3. Parse defensively: prefer exact selectors, fall back to label text, return null rather than a wrong value.
4. A site ships "track only" (`bid: false, snipe: false`) until its bid flow
   passes a dry run and an owner-approved live bid (ROADMAP site adapter loop).
   A flow built without a signed-in check ships as `bid: "unverified"`: off
   until the owner turns it on (M9). A site whose terms ban bots stays track only.
5. Record ids are `<id>:<listingKey>`. Changing `listingKey` for an existing
   site needs a migration.

## Kit adapters (`src/sites/generic.js`)

Most sites don't need a hand-written adapter. `GHGeneric.site({...})` builds a
full track-only adapter from URL rules and optional selectors:

```js
GHGeneric.site({
  id: "hibid", name: "HiBid",
  host: /(^|\.)hibid\.com$/i,          // hostname test
  listing: /\/lot\/(\d+)/i,             // full-URL test; capture groups join with "-" into the key
  sel: { price: "...", endsAt: "...", card: "..." },   // optional exact selectors
  labels: { endsAt: [/close\s*date/i] },               // optional extra labels, tried first
  capabilities: { alerts: false },                      // optional: e.g. sites whose terms bar background reads
  search: { url: "https://hibid.com/lots?q={q}", mode: "fetch" }, // optional: Search all sites (M8)
    // mode "fetch": results are in the page HTML; background fetch, no cookies, read in src/offscreen/
    // mode "tab": results built by JavaScript; read in a hidden tab that closes itself
    // mode "visible": terms bar automated reading; open a normal tab on the user's click, read nothing
    // no url (give home: "<search page>"): the dashboard links to the site's own search page
  verified: "url-only" | "labels" | "live", notes: "..."
});
```

Each field is read from, in order: the exact selector, schema.org JSON-LD,
label text (also in table cells), then page meta tags. Times understand zone
names ("10:17 AM ET"), ISO strings and countdowns ("2d 3h", approximate).
Kit adapters are track only (`bid: false, snipe: false`) and their
`findBidControls`/`findConfirm` return nothing. The core checks
`GHSites.can(url, "bid")` before scheduling or clicking anything, and
`GHSites.can(url, "alerts")` before opening a page in the background.

### Agent access (M11)

`capabilities.agent: true` lets AI agents and scripts use GavelHawk's *live* agent
tools on the site (refresh a lot, check now, practice runs, bid requests the owner
confirms; see `src/core/agent.js` and docs/AGENTS.md). The core also needs
`capabilities.alerts`. Set it only where the site's terms allow bots and automated
access: an agent driving a site is a bot. Every other site gets agent tools on
GavelHawk's own saved data only. Today only GSA Auctions sets it
(tests/unit/14-agent.js checks this).

### Bid flows in kit adapters (M9)

A kit adapter can carry a bid flow (`bid:` in its config). It then registers as
`capabilities.bid: "unverified"`: the core bids there only when the owner has
ticked the site in Settings > Bidding (`settings.bidSites`). Which kinds of bid
a site gets come from its terms: `capabilities.at` (set time) and
`capabilities.snipe` (seconds before close); "Bid now" comes with any bid flow.
Write what the terms say in `bidTerms` (shown in Settings).

```js
bid: {
  input: "#amount", button: "#placeBid",       // exact selectors
  opener: "button.x", openerText: /^place bid$/i, // optional: reveals the box
  confirm: "#confirmBid", confirmRequired: true,  // site always confirms in a modal
  flow: "page" | "nextpage",                      // nextpage: button loads a review page
  verifyPage: /\/bid\/verify/, verifyConfirm: "#go", // nextpage only
  placed: [/.../], failed: [/.../]                // extra result words
}
```

The core asks `GHSites.canBid(site, kind, settings)` before any bid click.
Snipe staging presses the bid button early only when `confirmRequired` is
true; otherwise it only types the amount. The confirm finder never returns
buy-now, purchase, cancel or close buttons, or the bid button itself. A
review-page confirm is pressed only for a bid GavelHawk handed over in the
last 90 seconds and only when the page shows that amount.

`node tools/gen-manifest.js` also writes the adapter script tags in the popup
and dashboard (between `<!-- gh:sites -->` markers).

## Core API the adapter can use

- `GHSites.register(adapter)`, `GHSites.forUrl(url)`, `GHSites.byId(id)`, `GHSites.all()`
- `GHSites.recordId(url)` -> `"<site>:<key>"` or null
- `GHSites.can(url, cap)` -> true if the URL's site has that capability
- `GHParseUtil` helpers: `text(el)`, `num(s)`, `zipIn(s)`, `byLabel(patterns, root)`, `pageHas(patterns)`, `isVisible(el)`
