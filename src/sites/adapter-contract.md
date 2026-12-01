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
5. Record ids are `<id>:<listingKey>`. Changing `listingKey` for an existing
   site needs a migration.

## Core API the adapter can use

- `GHSites.register(adapter)`, `GHSites.forUrl(url)`, `GHSites.byId(id)`, `GHSites.all()`
- `GHSites.recordId(url)` -> `"<site>:<key>"` or null
- `GHParseUtil` helpers: `text(el)`, `num(s)`, `zipIn(s)`, `byLabel(patterns, root)`, `pageHas(patterns)`, `isVisible(el)`
