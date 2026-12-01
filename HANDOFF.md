# GavelHawk Handoff

**Standing rule for every agent:** After each work session, add detailed updates (what changed, what works, what's next, honest limits) to `promotion.md` for the promotion team. Then re-add this exact note to the top of this handoff file whenever you rewrite it.

**You need nothing but this file to start.** Read it top to bottom, then follow "How to work" below.
`ROADMAP.md` holds the full plan, the loops and every milestone's checks; this file says where we are now.

Last updated: 2026-11-30 by Claude (web session). Current version: **v0.1.3**. Current milestone: **M1: Stabilize GovDeals**.

---

## What this is

GavelHawk is a Chrome MV3 extension (plain JS, no build step, no dependencies). Today it works on
GovDeals only: watchlist dashboard, saved-search alerts, true cost, outbid / ending-soon alerts,
distance and pickup-only filters, private notes, and timed bids ("N seconds before close").

**Where it's going (owner, 2026-11-30):** one place for all of your auction needs. Multiple auction
sites, one detailed dashboard that tracks every auction watched, bid on, won and lost, all searchable
and indexed with keywords, with filters to hide or show each one. Plan: `ROADMAP.md` M2–M7.

Repo: https://github.com/bemor187/GavelHawk · Owner: Brian (bemor187)

## How to work (the session loop)

1. `git pull --rebase origin main`
2. Pick the first task in **Task queue** below that is unclaimed (or claimed more than 24 h ago) and not blocked.
3. Fill in its `Claimed:` line with your agent name and date, commit, push. Then start.
4. Do the work. One task per commit. Follow **Rules**.
5. Run that task's checks (in `ROADMAP.md`) and the standing checks (also in `ROADMAP.md`).
6. Update this file: move the task to **Done** with a one-line result, update **Blockers**,
   make sure the next task has a clear starting point. Tick it in `ROADMAP.md`. Add a dated entry to `promotion.md`.
7. `git pull --rebase origin main`, then push. Never force-push `main`.

If you get stuck, don't leave silent half-work: write a blocker here with exact reproduce steps, commit, push.

## Rules

- **Never place a real bid the owner hasn't approved** (item and amount). Dry runs are fine.
- Owner gates (ask first): real bids, adding a site that needs his login, anything that publishes
  (Web Store, public posts, promo), removing or renaming a feature he asked for.
- All page-layout knowledge lives in `src/content/selectors.js` (moves to `src/sites/<site>/` in M2).
- Home ZIP, radius, tax and premium are defaults in `src/shared/cost.js` and must stay user-editable
  in Dashboard → Settings, because the extension will be distributed. Owner's defaults: ZIP 34951, 80 mi.
- GovDeals has built-in proxy bidding, and its terms may restrict automated bidding. The README says so; keep that warning.
- `pagehook.js` only reads responses the site already fetches. Don't copy site API keys or make our own API calls.
- No personal data in commits, fixtures or public docs (`promotion.md` "Never claim" list applies).
- Commits end with the Co-Authored-By / session lines the owner's tooling adds.

---

## Task queue (M1, in order)

### M1.1 Fix the "seconds before close" lead timer  ← START HERE
Claimed: Claude (overnight run), 2026-11-30 (fixture dry runs only)
Owner says it doesn't work (2026-11-30). Exact symptom not recorded yet.
1. Reproduce first. Load the extension, open a GovDeals listing closing within ~10 min, open the popup,
   pick "5 s before close", and schedule a **dry run**. Dry run isn't in the UI; from the dashboard tab's
   DevTools console run:
   `chrome.runtime.sendMessage({type:"scheduleBid", url:"<listing url>", amount:1, title:"test", endsAt:<ms>, leadSec:5, dryRun:true})`
   (get `endsAt` from the popup's "Closes" line, or `chrome.tabs.sendMessage(<tabId>, {type:"getEnd"})`).
   Watch the service worker console (`chrome://extensions` → GavelHawk → "service worker") for the whole run.
2. Then do the same from the popup UI, which is what the owner uses. Note where it breaks.
3. If you can't reproduce it, ask the owner what he saw (no notification? wrong time? never armed?) and record it here.

Suspects, from reading the code (unconfirmed):
- Popup can't load the close time (`getEnd` returns `endsAt: null`), so the lead options can't be used.
  When the listing isn't open, `getEnd` goes through `readPage` in a hidden worker tab; check that path.
- The "Too close to the end" guard in `popup.js` refuses anything less than 15 s plus the lead from now.
- Service worker idles out: `stage`/`fire` are `setTimeout`s in `background.js`. The content script's
  2 s port reports should keep the worker alive; verify in the SW console that the timers survive.
- Stage happens 6 s early (`STAGE_MS`): if GovDeals' Accept Bid step closes or times out before fire,
  the fallback re-runs the full sequence, which may be too slow at 2 s.
- The armed tab is reloaded or navigated (SPA) and the `snipe` port disconnects, so it reports "tab closed".
Done when: dry runs at 5 s and 2 s fire within ±0.5 s from the popup UI on a live lot.

### M1.2 Remove the travel cost estimator: DONE 2026-11-30 (see Done)

### M1.3 Verify background checks
Claimed: —
Watch an item with a "My bid" below its current price, click **Check now** in the dashboard, expect an
"Outbid" notification. Save a search and confirm a second check alerts only on new listings.

### M1.4 Commit a test harness: DONE 2026-11-30 (see Done and "Test harness" below)

### M1.5 Autobid decision (owner)
Claimed: —
GovDeals' `#isAutoBid` box is checked by default, so a scheduled bid becomes a proxy **maximum**.
Ask the owner: leave it, or untick it so GavelHawk bids the exact amount? Implement his answer and show the mode in the popup.

### M1.6 First real bid (owner)
Claimed: —
Owner picks a cheap item and amount. Schedule "5 s before close" from the popup; watch Bid Now → Accept Bid;
check the notification. Needs M1.1 done first.

**After M1:** tag v0.2.0, then start M2 (multi-site core) from `ROADMAP.md`.

---

## Blockers

1. **Lead timer broken (M1.1)**: symptom not yet reproduced or recorded.
2. **No real bid placed yet**: needs owner approval (M1.6).
3. **Autobid decision pending** (M1.5).
4. Background alerts untested on live data (M1.3).
5. Only GovDeals grid view is verified. If there's a list view, check `.card-search` still matches.

---

## Done

| Version | Date | What |
|---|---|---|
| v0.1.0 | 2026-11-20 | All six features written; loads cleanly; mock-page parser tests; README, MIT license |
| v0.1.1 | 2026-11-20 | Parser verified on live GovDeals (logged out); real selectors; ET close times; city-based distance |
| v0.1.2 | 2026-11-20 | Bid controls verified signed in; "Free" card prices; no lot-number ZIPs; safer confirm |
| v0.1.3 | 2026-11-20 | Bid N seconds before close, exact close time from the site's own API responses; notifications fixed. Live dry runs fired 2.993 s (3 s lead) and 1.999 s (2 s lead) before close, but the owner reports it doesn't work for him (M1.1) |
| docs | 2026-11-29 | `promotion.md`, support/funding section in README |
| M0 | 2026-11-30 | `ROADMAP.md` (milestones, checks, loops) and this self-contained handoff |
| M1.4 | 2026-11-30 | `bash tests/check.sh` runs every standing check. `tests/run.js` (Node, no install, tiny DOM in `tests/lib/minidom.js`) runs parser tests on `tests/fixtures/govdeals/`; `tests/load.py` loads the extension in Playwright Chromium. Fixtures are **synthetic** (live capture blocked by GovDeals bot protection) |
| M1.2 | 2026-11-30 | Travel cost removed: true cost = bid + premium + tax. Panel shows a Distance row instead. `cleanSettings()` keeps only known keys, so old settings with `costPerMile`/`roundTrip` load and are dropped on next save (verified by `tests/load.py`). Distance display and filter kept |

---

## Reference

### Files

| File | What lives there |
|---|---|
| `manifest.json` | MV3 manifest. Content scripts: `pagehook.js` (MAIN world, document_start), then `cost.js` + `selectors.js` + `content.js` |
| `src/content/selectors.js` | **Only file that knows GovDeals' layout.** `SEL`, `LABELS`, `parseWhen`, `parseListing`, `parseResults`, `findBidControls`, `findConfirm`, `readApi` |
| `src/content/pagehook.js` | Forwards GovDeals' own bid-box and server-clock responses via `postMessage` (makes no requests) |
| `src/content/content.js` | Listing panel (`renderPanel`), results badges/filters (`decorateResults`, `ensureToolbar`), `stageBid`/`placeBid`, `closeServer`/`closeLocal`/`getEnd`, `armSnipe`, SPA routing |
| `src/background.js` | `readPage` (hidden tab read), `refreshWatchlist`, `checkSearches`, `fireBid`, `armSnipe` + `snipe` port timing (`ARM_MS` 75 s, `STAGE_MS` 6 s), messages, `poll` alarm, notifications |
| `src/popup/popup.js` | Schedule bids: loads close time (`getEnd`), lead dropdown (10–2 s or set time), `lastLead` |
| `src/shared/cost.js` | `DEFAULT_SETTINGS`, `trueCost`, `milesBetween` (ZIP or "City, State" via zippopotam.us, cached, ×1.2 road factor), `listingKey` |
| `src/dashboard/*` | Watchlist, saved searches, scheduled bids, notes, settings, export/import |
| `ROADMAP.md` | Milestones M0–M7, loops, standing checks, decisions log |
| `promotion.md` | Status for the promotion team, including "Never claim" list. Update every session |

### Verified GovDeals selectors (live, 2026-11-20)

Listing: `h1.product-title`, `#currentBid` ("$36.00 USD"), `.product-details app-ux-timer`
("21h50m(Nov 21, 2026 12:22 PM EST)"), `#lnkAssetDetailLocation` (no ZIP), `#seller_information a[href*='maps.google']`
(street address with ZIP; link also carries lat/lon), `#lblBuyerPremium` (`data-value="12.5"`).
Bid box (signed in only): `#bid-box-input-bid-amount`, `#btnPostBid` (an `<a>`), `#btnAcceptbid`
(hidden in `#onlineAuctionBidBox` until Bid Now), `#isAutoBid` (checked by default).
Results: `.card-search` (skip `.swiper` carousels), `a.link-click` (title attr = full title),
`[name=pAssetCurrentBid], p.card-amount` ("USD 275.00"; "Free" = $0), `[name=pAssetLocation], p.card-grey`
("City, State, USA", no ZIP; never read ZIPs from the whole card, lot numbers look like ZIPs), `app-ux-timer`.
Site API seen in traffic (read only): `maestro.lqdt1.com/bids/bidbox/GD/<account>/<asset>/...`
(`assetAuctionEndDateUTC` to the second, `autoExtensionCount`), `maestro.lqdt1.com/buyers/servertimestamp`.
Auctions auto-extend near close; the timer code follows extensions.

### Storage (`chrome.storage.local`)

`settings`, `watchlist{key}`, `searches{id}`, `notes{key}`, `bids{bid-*}` (snipes add `leadSec`, `endsAt`,
`armed`, optional `dryRun`), `lastBidResult`, `lastLead`, `zipCache` (keyed by ZIP or `st/city`).
`listingKey` = `<account>-<asset>` from `/asset/<account>/<asset>`. Worker tab ids: `chrome.storage.session.workerTabs`
(content.js skips its UI there). M2 moves records into IndexedDB with a one-time migration.

### Test harness (M1.4)

- `bash tests/check.sh`: all standing checks (syntax, unit tests, load test, no selectors outside site code). Run before every push.
- `node tests/run.js`: unit tests. Each `tests/unit/*.js` exports `({test, assert, loadPage, loadScripts}) => {}`.
  `loadPage(fixture, url)` parses a fixture with `tests/lib/minidom.js` and runs the page scripts in a `vm` context.
  Arrays from the vm context have a different prototype: compare with `Array.from(...)` in `deepEqual`.
- `python tests/load.py`: loads the extension in Playwright's bundled Chromium (`channel="chromium"`; the headless
  shell has no extensions), opens dashboard and popup, fails on console errors; also checks old settings migrate.
- **Fixtures are synthetic.** GovDeals' bot protection ("Access Denied", Akamai) blocks automated browsers, and getting
  around that was deliberately not attempted. The fixtures copy the selectors verified live on 2026-11-20. Owner: to add a
  real one, open a listing, Ctrl+S "Webpage, HTML only" won't include rendered content, so use DevTools → Elements →
  right-click `<html>` → Copy outerHTML, strip your name/account, save to `tests/fixtures/govdeals/`.

### Loading and testing by hand

`chrome://extensions` → Developer mode → **Load unpacked** → repo root. After any change: reload the
extension card, then refresh GovDeals tabs. Service worker logs: the "service worker" link on the card.
