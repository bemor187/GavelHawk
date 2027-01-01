# GavelHawk Handoff

**Claim rule (owner, 2026-12-30):** before changing any file, check open issues and PRs for an active `CLAIM` comment on it and post your own `CLAIM` comment first. The first claim on a file wins; if it is taken, pick another task. Rules: `AGENT_CLAIMS.md`. Shared logs (`HANDOFF.md`, `promotion.md`) are never claimed: add only your own entry.

**Standing rule for every agent:** After each work session, add detailed updates (what changed, what works, what's next, honest limits) to `promotion.md` for the promotion team. Then re-add this exact note to the top of this handoff file whenever you rewrite it.

## Agent API 2026-12-27 (Claude, branch `feat/agent-api`, PR open, not merged)
Owner: "Make this agent ready and compatible with any cloud model buy building cli or API for agents to use".
Built on main 647169e (PR 15 merged). Channel decision kept: agents get no more on a site than a person, and no
live access where terms ban bots; no rule-ignoring build.
- `src/core/agent.js`: 22 tools, `authorize`/`dispatch` (the rule), `tools(format)`, `normalizeCall`. GSA adapter
  `capabilities.agent: true`. Live tools: refresh_lot, check_now, practice_bid, propose_bid.
- Background: `agentImpl`, `agentCall`, `self.gavelHawkAgent`, bridge WebSocket client (`agent-bridge` alarm),
  `agentRequests` + `agentConfirm`/`agentDecline` (own pages only). scheduleBid/pickupPlan/setPickup/cancelBid/costAt
  moved into functions, same behaviour.
- Dashboard: Settings > Agents (three switches, bridge address + token, status), Scheduled bids > Bids an agent asked for.
- `bridge/`: gavelhawk-bridge.mjs (HTTP+WS, ~/.gavelhawk/token), gavelhawk.mjs (CLI), mcp.mjs, lib.mjs. Not in pack.sh ZIP.
- Verified: 115 unit tests (16 new, incl. real worker in Node via tests/lib/bg-harness.js, over a real WebSocket to
  the real bridge, CLI and MCP on top). Not verified: Chrome, headless Chromium, a Pi, a live model; load.py (no Playwright).
- Store listing doc and privacy tab need a line on agents before submitting (docs/privacy.md updated).

## Store compliance 2026-12-27 (Claude, branch `feat/store-compliance`, PR open, not merged)
Owner asked for a release build for the Chrome Web Store that follows each auction site's terms. Terms re-read 2026-12-27
(docs/bidding-terms.md, top table). Backup of main e190b5b: branch `backup/pre-compliance-2026-12-27` (tag push refused here).
- **GSA Auctions** keeps everything (background checks, alerts, now/at/snipe bids, off until ticked).
- **BidSpotter, Public Surplus**: Bid now only (off until ticked); background checks off; search opens a visible tab.
- **GovDeals, AllSurplus**: no bidding, snipes, account import or MAIN-world page hook (pagehook.js deleted); background
  checks off; visible search; start off for new installs (Liquidity Services agreement sec 2 + Appendix D Listing Data).
- **HiBid, Proxibid**: background checks off, visible search. eBay/LiveAuctioneers/Municibid unchanged (already page-only).
- **ShopGoodwill** removed (terms name unauthorized browser extensions).
- Kit default `alerts` is now false; `termsNote` per site shows in Settings. Manifest 0.3.0, `offscreen` permission dropped,
  description 123 chars. New installs start with gsaauctions, publicsurplus, bidspotter; updates keep the owner's sites.
- fireBid re-checks canBid when a bid fires, so an old GovDeals snipe is cancelled with a notice instead of running.
- Saving a cross-site search is refused when none of its sites allow background checks.
- Verified: 98 unit tests (tests/unit/13-store-policy.js new), gen-manifest check, pack.sh (39 files). Not verified: load.py
  (Playwright not installed), the build loaded in Chrome.

## Practice report 2026-12-22 (Claude, branch `feat/bid-practice-report`, PR open, not merged)
PR #2 and PR #3 were merged on the owner's word ("Merge PR 2 and 3"): main 35ac5d7, 70 local tests (GitHub Actions off until Jan 1).
Owner then said "Continue with bidding". Added M9.8: practice runs name the bid parts found or list the page's bid-like
parts; Bids tab "Last bid or practice run" + Copy report; practice snipes fail without a bid box; per-site checklist in
docs/bidding-terms.md. 73 unit tests (3 new). Still nothing run signed in, no bids. Skipped sites' terms re-checked
2026-12-21: each bans robots/automated means outright, with no carve-out for a bid the user confirms, so they stay track only.

## Buyer tools 2026-12-22 (Claude, M10, three stacked PRs, not merged)
Owner said "take care of all of this" for five feature ideas and a uShip button. No sign-ins, no bids, no store publishing.
- **PR A `feat/alerts-true-cost`:** M10.1 new-match lists + per-search mute (`src/core/alerts.js`, `searches[id].newItems`,
  `alert`), M10.2 opt-in pickup gas (`gasPrice` 0 = off, `gasMpg` 25, `gasRoundTrip`), `GH.costLine`, `costAt` message.
- **PR B `feat/budget-comps` (on PR A):** M10.3 `src/core/budget.js` + `budget`/`budgetItems` messages, `budgetCap`
  setting; M10.4 `src/core/comps.js`, `comps` in storage.local (backfilled once from closed records, `compsBackfilled`),
  Past closes tab, panel line. `GHLifecycle.needsRefresh` now gives watched lots one look after close.
- **PR C `feat/pickup-uship` (on PR B):** M10.5 `src/core/pickup.js` (trips + .ics), record fields `pickupBy`,
  `pickupBySource`, `pickedUp`, `GHGeneric.pickupDeadline`/`pickupByOnPage` (GovDeals adapter uses it too), Pickups tab;
  M10.6 `ushipLink` + `showShipQuote`, `GH.shipQuoteLink` (none on Municibid/LiveAuctioneers), sponsor line on the
  dashboard and popup (`src/shared/sponsor.js`).
- Owner checks: set a gas price and type a bid in the popup; set a budget and schedule a practice run over it; watch a
  cheap lot to its close and look for it under Past closes; on a won lot, set a pickup date and export the calendar;
  after joining uShip, paste the link and check the button on a GovDeals listing.
- Not verified: the extension loaded in Chrome with these changes; `tests/load.py` (Playwright not installed).

## Bidding on more sites 2026-12-21 (Claude, branch `feat/more-bidding`, stacked on `feat/cross-site-search` / PR #2, PR open, not merged)
Owner asked: "make bidding work for all of sites you can". No sign-ins, no bids, nothing clicked on a live site.

- **Terms** (docs/bidding-terms.md): GSA Auctions has no clause against bidding tools; BidSpotter bans sniping (manual or
  automated); Public Surplus bans robots that "monitor or copy" its pages; AllSurplus (Liquidity Services), HiBid, Proxibid,
  ShopGoodwill ban robots/bots/automated means (ShopGoodwill names browser extensions). eBay, LiveAuctioneers, Municibid as in M8.
  **Flag for the owner:** the Liquidity Services agreement also covers GovDeals, whose bidding is unchanged.
- **Built:** `GHSites.canBid(site, kind, settings)` with kinds now/at/snipe; `capabilities.bid: "unverified"` + Settings >
  Bidding switch (`settings.bidSites`, empty by default); kit bid flows (`cfg.bid`) for GSA (all kinds), BidSpotter (now only),
  Public Surplus (now only, review page); dashboard "Now" option; search-row Bid picks an allowed kind; popup checks kinds;
  page result read after a bid (only new page text counts).
- **Verified:** 70 unit tests, 11 of them new bid tests on fake pages (tests/fixtures/{bidspotter,gsaauctions,publicsurplus}).
  Selectors for BidSpotter and Public Surplus copied from live signed-out pages 2026-12-21.
- **Not verified:** any bid on a live page; the GSA bid box and Public Surplus review page (both need a sign-in, never seen);
  the extension loaded in Chrome with these changes; `tests/load.py` (Playwright not installed).
- **Next (owner):** review/merge PR #2 then this PR; tick a site in Settings > Bidding; practice run (Now); one small real bid.
  If a selector misses, save the bid box HTML (personal info stripped) to `tests/fixtures/<site>/`.

## ☀️ Morning summary: overnight run 2026-11-30 (Claude, unattended)

**Done:** M1.2, M1.4, M2 (all five tasks), M3 (all five), M4 (all seven). **Partly done:** M1.1 (fixes in, final timing
rerun and live check pending) and M1.3 (verified offline; live notification check pending). **Skipped (owner-gated):**
M1.5, M1.6. No real bid was placed. Nothing was clicked on a live GovDeals page. No tags, no releases, nothing published.
Everything is pushed to `main`, one commit per task.

### Verified vs untested

| Area | Verified (what was actually run) | Not verified |
|---|---|---|
| M1.2 travel cost removed | grep clean; load test seeds old settings, saves, retired keys gone | n/a |
| M1.4 test harness | `bash tests/check.sh` passes from a fresh clone | Fixtures are **synthetic**: GovDeals blocks automated browsers ("Access Denied") and getting around that was deliberately not tried |
| M1.1 lead timer | Old code, offline fake site: 5 s / 2 s / 3 s with clock skew all fired exactly; **stopping the service worker after arming lost the bid** (bug). Fixed. New code: popup fallback and set-time practice run pass | New-code reruns of `console5 console2 skew popup2 restart offline_real` (the run was stopped by the host for low memory, not by a failure). Live practice run (owner) |
| M1.3 background checks | `tests/e2e_checks.py`: outbid alert once, no repeat; saved search alerts only on the new card | A real Windows notification on a real watched item |
| M2 multi-site core | Unit tests, load test (migration in real IndexedDB, run twice = no-op), e2e panel/badges | Your real data migrating (load over your install, check the dashboard) |
| M3 lifecycle | 28 unit tests; e2e: manual bid capture (local fake page), closed lot settles to lost with final price and notification, account import | **GovDeals account-page layout is a guess**; a real closed auction you bid on |
| M4 dashboard | 5,000 records: 336 filter combinations match a reference; browser search < 5 ms; views, hide, CSV export | Your own day-to-day use |

### Needs the owner

1. **Tell us the exact lead-timer symptom you saw** (no notification? wrong time? never armed? an error?).
2. Load this version over your current install. Check that the Auctions tab shows all your watched items and notes.
   The old data is backed up in storage as `legacyV02`.
3. Practice run from the popup on a live lot: tick **Practice run (no bid is placed)** and try 5 s and 2 s. The popup now shows the last result.
4. On a real watched item, set My bid below the current price and click **Check now**. Confirm the Windows notification shows.
5. Open GovDeals **My Bids** (and Won/Lost) and click **Read this page** in the popup. Check the statuses in the dashboard.
   If they're wrong, save the page (DevTools → Copy outerHTML, strip personal info) into `tests/fixtures/govdeals/`.
6. Decide M1.5 (Autobid on/off) and approve M1.6 (first real bid). Review M2–M4 and decide on version tags (none were made).

### Exact next task (for the next agent)

**M1.1 verification:** with at least 1.5 GB free RAM, run `cd tests && python e2e_snipe.py console5 console2 skew popup2 restart offline_real`
(~90 s per case, fully offline). All six must PASS. `restart` proves the worker-restart fix. `offline_real` clicks Bid Now / Accept Bid
**only on the local fake page**. Record the results in M1.1 below. Then wait for the owner's live practice run.

### Assumptions made overnight (no one to ask)

- Pushed straight to `main` per this file's session loop, not PR branches.
- Built M2–M4 while M1 waits on the owner, because the run's instructions listed them in order and M1's remaining items are owner-gated.
- Scheduled bids stay in `chrome.storage.local.bids` (an operational queue). Only watchlist and notes moved to records.
- Without the account page, "won" means "high bidder at the last check before close". The history line says so.
- The account-page reader is generic because the real layout is unknown. The user picks which page it is (bids/won/lost).
- Distance display and filter kept (M1.2 decision note).
- Manifest per-site entries are now generated (`node tools/gen-manifest.js`). Its JSON formatting changed (expanded arrays), but not its content.

### Incidents

- While building the M1.1 harness, one GET request for a made-up asset page (`/en/asset/4321/1001`) reached the real
  govdeals.com from a tab the extension opened. Playwright's request routing doesn't cover such tabs. The site answered "Access Denied".
  It was read-only: no login, no form, no bid. The harness now maps the hosts browser-wide to a local server, so this can't recur.
- The host stopped the long timing run for low memory. Orphaned test browsers were cleaned up, and that run wasn't restarted.

## Search across sites 2026-12-17 (Claude, branch `feat/cross-site-search`, PR open, not merged)
Manifest 0.2.0 (version bump on the branch only; no tag). No sign-ins, no bids, nothing clicked on a site.

How each site is searched (adapter `search.mode`, checked live 2026-12-16/17 in the owner's Chrome, logged out):

| Site | Mode | Why |
|---|---|---|
| HiBid, Public Surplus | fetch (no tab) | results with prices and times are in the page HTML (25 and 25 rows read through a DOMParser'd fetch) |
| GovDeals, AllSurplus, Proxibid, ShopGoodwill, BidSpotter | hidden tab | results built by JavaScript (raw HTML had 0 rows, or BidSpotter: rows but no prices/times) |
| eBay, LiveAuctioneers, Municibid | visible tab, user's click only | terms bar automated access (LiveAuctioneers T&C 8.3, Municibid ToU) |
| GSA Auctions | link to search page | its search page takes no keyword in the URL (M8.7) |

Verified: 57 unit tests; fetch-mode parse on live HiBid and Public Surplus pages; rendered parse on BidSpotter and
the ShopGoodwill search link (40 rows). **Not verified:** the extension itself loaded in Chrome (offscreen
document, dashboard Search tab, hidden-tab runs, alerts). `tests/load.py` not run (Playwright not installed).
Public Surplus search rows have no location, so distance is blank there. HiBid/BidSpotter times on some lots are sale starts.

Next: owner loads the branch (M8.6). Then M8.7 (GSA).

### First-run hints (2026-12-17, same branch)
Owner loaded the branch unpacked and saw only GovDeals in Search all sites. Cause: `enabledSites` defaults to
`["govdeals"]` (accounts and sign-ins play no part in searching). Added: a dismissable getting-started card on
the dashboard (`tipsDismissed` in storage.local; Settings > Show getting-started tips brings it back), a nudge on
Search all sites when one site or none is on, a "+ Add <site>" button for every site that is off, tooltips on site
chips saying how each is read, and a popup line "Searching N of 11 sites. Add more sites" plus a Search all sites
button. Checked in jsdom with a stub chrome API (not in real Chrome: the owner's Chrome wasn't connected).

### Distance filter fix (2026-12-17, same branch)
Owner: multi-site search works, Max miles didn't. Causes: (1) `placePath` only read exact "City, ST", so
"Tampa, FL 33601"-style text worked only via the ZIP and "City, FL - County", "Location: City, State, USA",
"Tampa FL", "123 Main St, Tampa, FL" gave no miles; (2) only 40 places were looked up per search, one at a time;
(3) lots with unknown distance always stayed in, with no way to drop them. Fixed: tolerant `GH.placePath`, 200
lookups 6 at a time with an in-memory memo (cache writes re-read zipCache so parallel lookups don't drop entries),
a "Hide unknown distance" box (`hideUnknownMiles`, saved with searches) and a count of unknown-distance rows.
Not checked on live pages (owner's Chrome not connected); Public Surplus result cards carry no location at all.

## Multi-site run 2026-12-15 (Claude, branch `feat/multi-site-adapters`, PR open, not merged)

- New `src/sites/generic.js` kit + 10 track-only adapters (AllSurplus, Public Surplus, GSA Auctions, Municibid, HiBid,
  Proxibid, BidSpotter, LiveAuctioneers, ShopGoodwill, eBay). URL rules checked against real URLs from live search results.
- Core gates: `GHSites.can(url, cap)`. Content script refuses placeBid/checkBid/armSnipe on track-only sites; background
  `scheduleBid` refuses them; popup and dashboard say so. Sites with `alerts: false` (eBay) are never read in the background
  and get no "Save this search" button.
- `tools/gen-manifest.js` now also writes the popup/dashboard adapter script tags (`<!-- gh:sites -->` markers).
- Checks: syntax and 45 unit tests pass, manifest check passes. **Load test not run** (Playwright isn't installed in that
  session). No live page of any new site was read by the extension; only Municibid's labels were seen live.
- **Next task:** load unpacked, open one listing + one results page per new site, confirm title/price/end/location fill in.
  Where one misses, add exact selectors to that site's `sel` in its adapter and save a stripped fixture.
- Note for distribution: new host permissions make Chrome ask existing users to approve them on update.

## Live read 2026-12-16 (Claude, same branch, read only: no sign-ins, no bids)

- Each adapter was loaded from the branch into the real page (logged out) and run on a listing and a results page.
  All 11 sites now read title, price, end time and location where the page shows them; GovDeals re-read fine too.
- Fixed in `generic.js`: dates with zone words ("8:00 AM Eastern", "12:00 PM CT") and no year; label values in the
  next wrapper/cell; a value that repeats the label ("19.5% Buyer's Premium"); prices like "310 USD"; premium stated
  in prose; site name trimmed from titles; result titles that are only a price; "1 Day Left" on cards; a `<time>`
  whose datetime has only a date (LiveAuctioneers). Per-site selectors added for HiBid, BidSpotter, eBay results,
  Municibid results, Public Surplus, GSA, LiveAuctioneers. 48 unit tests pass.
- Known limits: Proxibid result cards show no end time or place; Proxibid and LiveAuctioneers times are live-sale
  starts, not lot closes. On 2026-12-15 GovDeals pages briefly failed to load their own data in the owner's Chrome;
  they loaded normally on 2026-12-16.
- Still not run: the Playwright load test (Playwright isn't installed in these sessions).

---

**You need nothing but this file to start.** Read it top to bottom, then follow "How to work" below.
`ROADMAP.md` holds the full plan, the loops and every milestone's checks; this file says where we are now.

Last updated: 2026-11-30 (overnight) by Claude. Manifest version still **0.1.3** (no bump or tag without the owner). M1 waits on the owner; M2–M4 code-complete, awaiting owner review.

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
- All page-layout knowledge lives in `src/sites/<site>/adapter.js` (contract in `src/sites/adapter-contract.md`).
- Home ZIP, radius, tax and premium are defaults in `src/shared/cost.js` and must stay user-editable
  in Dashboard → Settings, because the extension will be distributed. Owner's defaults: ZIP 34951, 80 mi.
- GovDeals has built-in proxy bidding, and its terms may restrict automated bidding. The README says so; keep that warning.
- `pagehook.js` only reads responses the site already fetches. Don't copy site API keys or make our own API calls.
- No personal data in commits, fixtures or public docs (`promotion.md` "Never claim" list applies).
- Commits end with the Co-Authored-By / session lines the owner's tooling adds.

---

## Task queue (M1, in order)

### M1.1 Fix the "seconds before close" lead timer  ← NEXT: rerun e2e (see Morning summary)
Claimed: Claude (overnight run), 2026-11-30 (fixture dry runs only)
Owner says it doesn't work (2026-11-30). Exact symptom still not recorded: **ask the owner what he saw.**

**Overnight 2026-11-30 findings (offline fixture site only, dry runs, nothing live):**
`tests/e2e_snipe.py` runs the whole timed-bid flow against a local HTTPS stand-in for GovDeals
(`tests/harness.py`, browser-wide host mapping, so no request can reach the live site).

| Case (old v0.1.3 code) | Result |
|---|---|
| console dry run, 5 s / 2 s lead | PASS: fired 5.0 s / 2.0 s before close, result 29–49 ms after target |
| server clock 4 s ahead of PC, 3 s lead | PASS: 3.0 s, skew corrected |
| **service worker stopped after arming** | **FAIL: nothing fires, no notification, bid stuck "armed" forever** |
| popup UI | couldn't be dry-run: popup had no dry-run option |

Likely real-world causes found and fixed (commit "fix(snipe)..."):
1. **Worker restart mid-snipe** (confirmed above). Chrome can stop the MV3 worker at any time; its timers live in
   memory. Fix: the listing tab reconnects its port when it drops; the worker resumes the bid from storage
   (`hello` handler in `background.js`); `{gone:true}` stops the tab if the bid was cancelled or finished.
2. **Listing tab opened before the extension was installed/reloaded** has no content script, so the popup's
   `getEnd` fails and it says it can't read the closing time. Fix: popup falls back to reading the listing in a
   hidden tab. (Couldn't simulate a real reload in Playwright; tested with a tab that has no content script: PASS.)
3. **No visible result** when Windows suppresses notifications. Fix: popup shows the last result (`lastBidResult`,
   now with `detail.firedBeforeEndMs`).
4. **Stuck "armed" bids** when Chrome closes mid-snipe: `sweepStaleBids()` reports and removes them on startup and every poll.
5. Arm timing: alarms under 30 s may be delayed for packed extensions, so `scheduleBid` also arms directly;
   `fireBid` ignores a second arm. `waitLoaded` no longer misses a tab that finished loading first.
6. **Safety fix:** a `dryRun` bid without a lead time used to go down the set-time path and place a REAL bid.
   Now it only checks the bid box is there (`checkBid`), clicks nothing (e2e `settime_dry`: PASS, 0 clicks).
   The popup's new "Practice run (no bid is placed)" box refuses the set-time option.

**Not yet verified on the new code:** e2e cases `console5 console2 skew popup2 restart offline_real`. The run was
stopped by the host for low memory (not a test failure). Next agent: `python tests/e2e_snipe.py` (about 90 s per
case, needs ~1.5 GB free RAM). `offline_real` clicks Bid Now / Accept Bid **only on the local fake page**.
Then the owner: practice run from the popup on a live lot (tick "Practice run"), 5 s and 2 s.

Done when: practice runs at 5 s and 2 s fire within ±0.5 s from the popup UI on a live lot (owner).

### M1.2 Remove the travel cost estimator: DONE 2026-11-30 (see Done)

### M1.3 Verify background checks: OFFLINE VERIFIED, live check left to owner
Claimed: Claude (overnight run), 2026-11-30
`python tests/e2e_checks.py` (fake GovDeals site, one browser, ~30 s): 8/8 PASS. Saving a search doesn't alert; the
first Check now gives one "Outbid" alert (My bid $1,000, page price $1,500) and no search alert; the second check doesn't
repeat Outbid and gives exactly "1 new: Trucks" naming the new card; watchlist price refreshed; badge "1".
Limits: the test captures `chrome.notifications.create` calls, so it proves the alerts are *sent*, not that Windows shows
them. "Ending soon" isn't covered. **Owner:** on a real watched item, set My bid below the current price, click Check
now, and confirm the Windows notification appears.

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

## Task queue (M4, dashboard v2)

### M4.1–M4.7 main table, search + keyword index, show/hide filters, hide per item, saved views, stats, CSV/JSON: DONE 2026-11-30, awaiting owner review
- `src/core/query.js` (`GHQuery`): inverted keyword index with prefix search over title/notes/tags/location/category/site,
  filters (site, status, category, tag, price, ends, miles) each in show or hide mode, sorting, facets, stats, CSV in/out
  (formula-looking cells neutralised; imported URLs must be http(s)).
- Dashboard: **Auctions** tab is the default (old `#watchlist` links open it with the Watching view). Built-in views All /
  Watching / Bidding now / Won this month / Lost, plus saved custom views (`chrome.storage.local.views`). Stats strip with
  clickable status chips. 300 rows per page. No `alert/confirm/prompt` left in the dashboard (inline `#toast`).
  UI written by a builder subagent from a spec, reviewed (escaping checked) and tested here.
- Tests at 5,000 generated records (`tests/lib/gen-records.js`): unit tests check every filter alone and every pair, both
  modes, with hidden/watched toggles (336 combinations), against a naive reference; worst query 3 ms in Node.
  `tests/e2e_dashboard.py` in Chromium: 9/9 (search 0.5–3 ms per keystroke, first render ~0.4 s, view, hide, CSV export).
- Known gaps: True cost column isn't sortable; editing a tag re-renders the table (focus can jump).

## Task queue (M3, lifecycle tracking)

### M3.1–M3.5 statuses, bid capture, account pages (read only), settle after close, notification toggles: DONE 2026-11-30, awaiting owner review
- `src/core/lifecycle.js`: `deriveStatus`/`settle`/`needsRefresh`. Without an account page, "won" means *high bidder at the
  last check before close* (history says so); a reserve not met would show wrongly until the account page is read.
- Bids recorded on the record (`myBids[]`): GavelHawk's own (set-time and snipe) and bids placed by hand (capture-phase click
  on Accept Bid; GavelHawk's own clicks are skipped).
- Account pages: popup shows "Read this page" (My bids / Won / Lost) on any GovDeals page that isn't a listing. **The GovDeals
  account-page layout is UNVERIFIED** (no agent has seen it signed in); the reader is generic (asset links grouped into cards,
  status words, "My bid" label). Owner: open My Bids, click Read this page, check the dashboard. If wrong, save the page
  (DevTools → Copy outerHTML, strip personal info) to `tests/fixtures/govdeals/` and fix `readAccountPages` in the adapter.
- `settle:<id>` alarm checks a bid-on auction 2 min after close. Settings has toggles for outbid / ending / won / lost.
- Tests: 28 unit tests; `tests/e2e_checks.py` 17/17 (manual bid capture on the local fake page, settle to lost + notification,
  account import). Not verified: a real closed auction on the live site (ROADMAP M3 check).

## Task queue (M2, multi-site core; started overnight 2026-11-30 while M1 waits on the owner)

### M2.1 Adapter contract + site registry: DONE 2026-11-30
### M2.2 Port GovDeals into `src/sites/govdeals/` (+ M2.5 manifest generator): DONE 2026-11-30
### M2.3 IndexedDB auction store (`src/core/store.js`): DONE 2026-11-30
### M2.4 Migration of `watchlist`/`notes` into the store; core reads/writes records: DONE 2026-11-30

**M2 is code-complete: awaiting owner review.** Owner check: load the new version over your current install and confirm the
watchlist and notes are all still there (Dashboard). The old data is kept in `chrome.storage.local.legacyV02` as a backup.


---

## Blockers

1. **Lead timer (M1.1)**: worker-restart bug reproduced and fixed offline; new-code e2e rerun pending (host ran low on memory); owner's exact symptom and a live practice run still needed.
2. **No real bid placed yet**: needs owner approval (M1.6).
3. **Autobid decision pending** (M1.5).
4. Background alerts verified offline (M1.3); owner to confirm one live Windows notification.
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
| M4.1–4.7 | 2026-11-30 | Dashboard v2: Auctions table, keyword search, show/hide filters, hide per item, saved views, stats, CSV/JSON. 5,000-record tests: 336 filter combinations match a reference; browser search < 5 ms |
| M3.1–3.5 | 2026-11-30 | Lifecycle statuses with history, bid capture (GavelHawk + manual), account-page import (read only, layout unverified), settle check after close, notification toggles. e2e 17/17 offline |
| M2.3/2.4 | 2026-11-30 | `src/core/store.js` (IndexedDB `gavelhawk`/`auctions`, indexes site/status/endsAt/keywords) holds one record per auction; `src/core/migrate.js` moves `watchlist`+`notes` into it once (originals kept in `legacyV02`). Content script reaches records via background messages (`getRecords`, `toggleWatch`, `setNote`, `setMyBid`). Backup format 3 (`records`); v0.2 backups still import. 21 unit tests, load test checks migration in real IndexedDB, e2e 12/12 |
| M2.1/2.2/2.5 | 2026-11-30 | Adapter contract + `GHSites` registry; GovDeals moved to `src/sites/govdeals/` (git mv, history kept); core content script, popup, dashboard and background go through the adapter; manifest per-site parts generated (`tools/gen-manifest.js`, checked by `check.sh`). Same behaviour: 16 unit tests, load test, e2e background checks 8/8, popup fallback and set-time dry run pass |
| M1.4 | 2026-11-30 | `bash tests/check.sh` runs every standing check. `tests/run.js` (Node, no install, tiny DOM in `tests/lib/minidom.js`) runs parser tests on `tests/fixtures/govdeals/`; `tests/load.py` loads the extension in Playwright Chromium. Fixtures are **synthetic** (live capture blocked by GovDeals bot protection) |
| M1.2 | 2026-11-30 | Travel cost removed: true cost = bid + premium + tax. Panel shows a Distance row instead. `cleanSettings()` keeps only known keys, so old settings with `costPerMile`/`roundTrip` load and are dropped on next save (verified by `tests/load.py`). Distance display and filter kept |

---

## Reference

### Files

| File | What lives there |
|---|---|
| `manifest.json` | MV3 manifest. **Per-site parts generated** by `node tools/gen-manifest.js` from `src/sites/*/site.json`. Content scripts: site `pagehook.js` (MAIN world, document_start), then `cost.js` + `sites/registry.js` + site `adapter.js` + `content.js` |
| `src/sites/adapter-contract.md` | What every site adapter exports. Read before touching a site |
| `src/sites/registry.js` | `GHSites` (register/forUrl/byId/recordId/isListingUrl) and `GHParseUtil` (text, num, zipIn, byLabel, pageHas, isVisible) |
| `src/sites/index.js` | Generated: the background worker's import list of adapters |
| `src/sites/govdeals/adapter.js` | **Only file that knows GovDeals' layout** (was `src/content/selectors.js`). `SEL`, `LABELS`, `parseWhen`, `parseListing`, `parseResults`, `findBidControls`, `findConfirm`, `autoBidOn`, `readApi`, URL helpers; registers with `GHSites` |
| `src/sites/govdeals/pagehook.js` | Forwards GovDeals' own bid-box and server-clock responses via `postMessage` (makes no requests) |
| `src/content/content.js` | Site-neutral core content script (uses `GHSites.forUrl(location.href)`). Listing panel (`renderPanel`), results badges/filters (`decorateResults`, `ensureToolbar`), `stageBid`/`placeBid`, `closeServer`/`closeLocal`/`getEnd`, `armSnipe`, SPA routing |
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

### Storage

**IndexedDB** `gavelhawk` → object store `auctions` (`src/core/store.js`, `GHStore`): one record per auction, id
`<site>:<listingKey>` (e.g. `govdeals:4321-1001`). Fields: `id site key url title category location zip price currency
endsAt premiumPct miles highBidder pickupOnly status watched myMaxBid myBids[] finalPrice notes notesUpdated tags[]
keywords[] hidden firstSeen lastChecked history[] alerts{outbidAt,ending}`. `GHStore.update(id, fn)` is the safe
read-modify-write. Every write bumps `chrome.storage.local.storeRev`, so pages re-render from `storage.onChanged`.
Content scripts can't open the extension's IndexedDB: they message the background.

**`chrome.storage.local`**: `settings`, `searches{id}`, `bids{bid-*}` (scheduled-bid queue; snipes add `leadSec`,
`endsAt`, `armed`, optional `dryRun`), `lastBidResult` (with `detail`), `lastLead`, `zipCache`, `storeRev`,
`storeVersion` (1 = migrated), `legacyV02` (pre-M2 watchlist/notes backup; safe to delete in a later version).
Worker tab ids: `chrome.storage.session.workerTabs`.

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

## 2027-01-01 · freebuff · issue-20
- Did: added synthetic saved pages and parser tests for eBay, Proxibid and AllSurplus (listing page plus a missing-fields page each) in `tests/fixtures/{ebay,proxibid,allsurplus}/` and `tests/unit/15-generic-sites.js`. Checks: `node tests/run.js` 121 passed / 0 failed; `bash tests/check.sh` -> ALL CHECKS PASSED.
- Next: none.
- Gotchas: fixtures are synthetic (built from the adapter and generic.js reads), not live saved pages.
