# GavelHawk Roadmap

**Goal:** one place for all of your auction needs. GavelHawk tracks every auction you watch, bid on,
win or lose, across several auction sites, in one searchable dashboard.

Today it's a GovDeals-only Chrome extension (v0.1.3). This file is the plan to get from there to there.
`HANDOFF.md` says where work stands right now and what to do next. Agents work from `HANDOFF.md`;
this file is the map it points into.

---

## How work moves: the loops

### 1. Session loop (every agent, every time)

```
pull ──► read HANDOFF.md ──► claim the top open task ──► do it ──► run its checks
  ▲                                                                     │
  │                                                     pass? ──no──► fix, or record a blocker
  │                                                       │yes
  └── push ◄── update HANDOFF.md, ROADMAP.md, promotion.md ◄┘
```

1. `git pull --rebase origin main`.
2. Read `HANDOFF.md` top to bottom. Nothing else is required to start.
3. **Claim** the first unchecked task in the "Task queue" whose blockers are clear: write your agent
   name and the date in its `Claimed:` field, commit and push right away. If a task is already claimed
   in the last 24 h, take the next one. (Two agents once did the same work in parallel. Claiming stops that.)
4. Do the task. Keep each commit to one task.
5. Run the task's **checks** (listed with each task below) plus the **standing checks** (section below).
6. If a check fails and you can't fix it this session, leave the task open, add a blocker to
   `HANDOFF.md` saying exactly what fails and how to reproduce it.
7. Update docs: tick the task here, move it to "Done" in `HANDOFF.md` with a one-line result,
   write the next task's starting point, and add a dated entry to `promotion.md` (standing rule).
8. `git pull --rebase` again, then push. Never force-push `main`.

### 2. Bug loop

Reproduce → write down exact steps and what you saw → add a fixture or test that fails →
fix → test passes → re-check live → record cause and fix in `HANDOFF.md`.
If you can't reproduce it, record what you tried and ask the owner for the exact symptom.

### 3. Site adapter loop (used for every new auction site, M5 onward)

| Step | Output | Check |
|---|---|---|
| 1. Recon | Notes on the site's listing page, results page, bid box, "my bids/won" pages, login, terms on automation | Notes saved in `docs/sites/<site>.md` |
| 2. Fixtures | Saved HTML of listing, results, and account pages under `tests/fixtures/<site>/` (strip personal info) | Files load in the test runner |
| 3. Adapter | `src/sites/<site>/adapter.js` implementing the adapter contract | Unit tests on fixtures pass |
| 4. Live read | Listing, results and status parsing on the real site | Every required field non-null on 3 listings and 1 results page |
| 5. Bid flow, dry run | `findBidControls` / confirm found; dry run fires on time | Dry run notification within ±0.5 s |
| 6. Live bid | One real low bid | **Owner approves item and amount first** |
| 7. Docs | Site added to README support table and `promotion.md` | Owner sees it in the dashboard |

A site can ship in "track only" mode after step 4. Bidding stays off for it until step 6 passes.

### 4. Milestone gate

A milestone is done when all its tasks are ticked, all its exit checks pass, and the owner has
looked at it. Then: bump `manifest.json` version, tag `vX.Y.0`, note it in `promotion.md`.

### Owner gates (never skip, never assume)

- Placing any real bid.
- Adding a site that needs his login.
- Anything that publishes: Chrome Web Store, public posts, promo.
- Removing or renaming a feature he asked for.

---

## Standing checks (run before every push)

All of these in one command: `bash tests/check.sh`.

1. **Syntax:** `node --check` on every `.js` file (`--input-type=module` for `src/background.js`).
2. **Unit tests:** `node tests/run.js` passes (exists from M1.4; until then, skip).
3. **Load test:** extension loads in Chrome with no service-worker or console errors
   (see "Test harness" in `HANDOFF.md`).
4. **No layout knowledge outside adapters:** selectors live only in `src/sites/<site>/`;
   `node tools/gen-manifest.js --check` passes.
5. **Settings stay editable:** no personal value (ZIP, radius, tax) hard-coded outside defaults.
6. **No secrets or personal data** in commits or fixtures.

---

## Milestones

### M0: Handoff system (done 2026-11-30)
- [x] M0.1 `ROADMAP.md` with milestones, checks, loops.
- [x] M0.2 `HANDOFF.md` rewritten so a new agent needs nothing else.

### M1: Stabilize GovDeals
Make what exists work before adding more.

- [ ] **M1.1 Fix the "seconds before close" lead timer.** Owner reports it doesn't work.
  Check: a dry run at 5 s and 2 s lead fires within ±0.5 s on a live lot, from the popup UI
  (not only the console), and a real-lot test passes once the owner approves.
- [x] **M1.2 Remove the travel cost estimator.** (done 2026-11-30) Owner decision: not feasible.
  Remove cost-per-mile, round-trip and the travel line from true cost, the panel, the dashboard,
  settings and docs. True cost becomes bid + buyer's premium + sales tax.
  Keep distance display and the "hide over N miles" filter (see `HANDOFF.md` decision note).
  Check: no `travel`/`costPerMile`/`roundTrip` left (`grep -rn`); old saved settings load without errors.
- [~] **M1.3 Verify background checks.** (offline verified 2026-11-30; live notification check: owner) Outbid alert and saved-search "new listing" alert on live data.
  Check: both notifications seen; a second check doesn't re-alert on the same items.
- [x] **M1.4 Commit a test harness.** (done 2026-11-30; fixtures synthetic, see HANDOFF) `tests/run.js` (Node, no install) runs parser tests on saved
  fixtures in `tests/fixtures/govdeals/`; `tests/load.py` loads the extension in headless Chrome.
  Check: both run clean from a fresh clone.
- [ ] **M1.5 Autobid decision.** Ask the owner: leave GovDeals' Autobid box as is (bid = max), or
  untick it (exact bid). Implement his answer and show the mode in the popup.
- [ ] **M1.6 First real bid.** Owner picks item and amount. Check: bid lands, notification correct.

**Exit:** all M1 tasks done, v0.2.0 tagged.

### M2: Multi-site core
Turn the GovDeals extension into a platform with GovDeals as its first site. No user-visible change.

- [x] **M2.1 Adapter contract.** (done 2026-11-30) Define `src/sites/adapter-contract.md`. Each site adapter exports:
  `id`, `name`, `matches(url)`, `parseListing()`, `parseResults()`, `findBidControls()`, `findConfirm()`,
  `readAccountPages()` (my bids / won / lost), `listingKey(url)`, optional `readApi()`, `capabilities`
  (`{track, alerts, bid, snipe}`).
- [x] **M2.2 Port GovDeals** (done 2026-11-30) into `src/sites/govdeals/` behind the contract. Core code calls adapters only.
  Check: all M1 checks still pass; GovDeals behaves exactly as before.
- [x] **M2.3 Unified auction record + IndexedDB store** (done 2026-11-30) (`src/core/store.js`). Record fields:
  `id` (`<site>:<key>`), `site`, `url`, `title`, `category`, `location`, `price`, `currency`, `endsAt`,
  `status`, `myMaxBid`, `myBids[]`, `finalPrice`, `notes`, `tags[]`, `keywords[]`, `hidden`,
  `firstSeen`, `lastChecked`, `history[]` (status changes with timestamps).
  Use IndexedDB (chrome.storage.local caps at 10 MB).
- [x] **M2.4 Migration** (done 2026-11-30; awaiting owner check on real data) from the old `watchlist`/`notes`/`bids` keys into the store, run once on update.
  Check: a v0.2 export imported into v0.3 shows every item and note.
- [x] **M2.5 Manifest per-site matches.** (done 2026-11-30, `tools/gen-manifest.js`) Content scripts and host permissions generated from the adapter list.

**Exit:** GovDeals runs entirely through the adapter; store holds all records; v0.3.0.

### M3: Auction lifecycle tracking
Every auction you touch gets a status, kept up to date automatically.

- [x] **M3.1 Statuses:** `watching` → `bidding` → `winning` / `outbid` → `won` / `lost` / `ended` (watched, never bid).
  Status changes append to `history[]`.
- [x] **M3.2 Capture bids** GavelHawk places and bids the user places by hand on a listing page.
- [x] **M3.3 Read the site's account pages** (GovDeals "My Bids", won/lost items) to set `won`/`lost`
  and `finalPrice`, including auctions not added through GavelHawk.
- [x] **M3.4 Background refresh** of open auctions; final check after close to settle won/lost.
- [x] **M3.5 Notifications** for outbid, won, lost (each one toggleable in Settings).
Check: on a real closed auction the owner bid on, the status and final price match the site.
(2026-11-30: all five built and passing offline; account-page layout unverified; live check is the owner's.)

**Exit:** a won and a lost auction both recorded correctly from live data; v0.4.0.

### M4: Dashboard v2
One detailed dashboard over every record.

- [x] **M4.1 Main table:** all auctions across sites. Columns: site, title, status, price, my max bid,
  final price, ends/ended, location, tags. Sortable. Click opens the listing.
- [x] **M4.2 Search and keyword index:** full-text search over title, notes, tags, location, category.
  Keywords are pulled from the title and category when the record is saved, plus user tags.
  Search results in < 200 ms at 5,000 records.
- [x] **M4.3 Filters:** site, status (watching / bidding / won / lost / ended), price range, date range,
  category, tag, distance. Each filter can show or hide.
- [x] **M4.4 Hide/show per item** and "show hidden" toggle.
- [x] **M4.5 Saved views** (e.g. "Won this month", "Trucks I'm bidding on").
- [x] **M4.6 Stats strip:** counts by status, total won spend, win rate.
- [x] **M4.7 Export/import** CSV and JSON of all records.
Check: test with 5,000 generated records; every filter combination returns correct results.
(2026-11-30: done offline: every single filter and every pair x modes x toggles match a reference; owner review pending.)

**Exit:** owner uses it as his main view; v0.5.0.

### M5/M6 status (2026-12-15)
Track-only kit adapters built for AllSurplus, Public Surplus, GSA Auctions, Municibid, HiBid, Proxibid, BidSpotter,
LiveAuctioneers, ShopGoodwill and eBay (`src/sites/generic.js`, one small folder per site). Site loop steps done per
site: URL rules checked against live URLs (step 1 partly), synthetic fixtures for Municibid/HiBid/Public Surplus
(step 2), adapter + unit tests (step 3). Step 4: one listing + one results page read live on every new site 2026-12-16 (see `HANDOFF.md`); more listings per site still to do.
Not added yet: Purple Wave (item URL shape not confirmed), GovPlanet/IronPlanet, BidFTA, Ritchie Bros.

### M5: Second site, AllSurplus
Same company as GovDeals (Liquidity Services), so likely the closest layout. Proves the adapter design.
Run the site adapter loop. **Exit:** AllSurplus tracked and alerts working; bidding after owner approval; v0.6.0.

### M6: More sites
One site per adapter loop. Proposed order (owner to confirm or change):
1. Public Surplus  2. GSA Auctions  3. Municibid  4. HiBid  5. Proxibid  6. eBay (watch/track only)
Each site gets a row in the README support table showing which capabilities work.

### M8: Your sites and search across them (2026-12-17, branch `feat/cross-site-search`, PR open)
- [x] **M8.1 Site picker:** Settings > Your auction sites turns each site on or off (`settings.enabledSites`).
  Off = no panel, no background checks, not searched. Updates keep on every site with records or saved searches.
- [x] **M8.2 Search all sites:** one query, every enabled site, merged results with filters (price, ends within,
  miles, site, pickup-only, every word in title) and sorting. Per-site mode in each adapter's `search`.
- [x] **M8.3 Hide from future searches** (`searchHidden`), with an unhide list.
- [x] **M8.4 Saved cross-site searches:** background checks alert on new lots that pass the filters.
- [x] **M8.5 Bid from the dashboard:** seconds-before-close or set time, practice run, confirm step. GovDeals only.
- [x] **M8.5b First-run hints:** getting-started card, one-site nudge, "+ Add" buttons on Search, popup site count.
- [x] **M8.5c Distance filter:** reads messy location text, more lookups in parallel, "Hide unknown distance".
- [ ] **M8.6** Owner loads the branch and runs a search; check hidden-tab reads and alerts in real use.
- [ ] **M8.7** GSA Auctions keyword search (its search page takes no keyword in the URL; the official
  api.gsa.gov GSA Auctions API is the likely route, needs an api.data.gov key from the owner).
Bidding beyond GovDeals: see M9 (built, off until the owner turns each site on; adapter loop steps 5 and 6 still the owner's).
eBay, LiveAuctioneers and Municibid terms bar automated access, so they stay open-the-page only.

### M9: Bidding on more sites (2026-12-21, merged 2026-12-22 as PR #3)
- [x] **M9.1 Terms check** for all 11 sites: [docs/bidding-terms.md](docs/bidding-terms.md). Allowed: GSA (all kinds),
  BidSpotter (bid now only: sniping banned), Public Surplus (bid now only: robots that monitor pages banned). Banned: AllSurplus,
  HiBid, Proxibid, ShopGoodwill (plus eBay, LiveAuctioneers, Municibid from M8).
- [x] **M9.2 Bid kinds** per site (`capabilities.at`, `capabilities.snipe`) and `GHSites.canBid(site, kind, settings)`.
- [x] **M9.3 Owner switch:** `capabilities.bid: "unverified"` sites bid only once ticked in Settings > Bidding (`settings.bidSites`).
- [x] **M9.4 Bid flows** in the kit (`cfg.bid`): same-page confirm (BidSpotter), unknown confirm (GSA), review page (Public Surplus).
- [x] **M9.5 Bid now** in the dashboard Bids tab; a Bid button on search rows picks a kind the site allows.
- [x] **M9.6 Tests on fake pages** (tests/unit/09-bidding.js).
- [ ] **M9.7** Owner: practice run + one small live bid per site (adapter loop steps 5 and 6). Then `bid: true` for that site.
- [x] **M9.8 Practice report** (2026-12-22, PR open): a practice run says which amount box and bid button it found, and if
  none, lists the page's bid-like parts (ids, names, classes, labels; never typed values or password boxes). Shown in the
  Bids tab under "Last bid or practice run" with **Copy report**. Practice snipes now fail when the box isn't there.
  Checklist: docs/bidding-terms.md.

### M10: Buyer tools (2026-12-22, owner: "take care of all of this" for the five feature ideas + uShip)
- [x] **M10.1 New-match alerts** (PR A): saved searches (one site or all sites) keep their newest 25 matches, listed on
  the Saved searches tab with Clear this list; each search has its own "Notify me" switch; Settings has
  "Notify about new lots in saved searches". Background reads follow the same per-site rules as before.
- [x] **M10.2 True cost with pickup gas** (PR A): optional gas line (miles × 2 ÷ MPG × gas price), off until a gas price
  is set. Shown on the listing panel, search badges, dashboard, and as "A $X bid really costs $Y" under the bid box in the
  popup, the dashboard Bids tab and the panel's My bid box.
- [x] **M10.3 Budget cap** (PR B): Settings > Budget (0 = no limit). Counts your max (or highest) bid on every open
  bidding/winning lot plus scheduled bids, once per lot; outbid lots and practice runs left out. Auctions tab shows
  "On open bids $X of your $Y budget". Popup and Bids tab warn and need a second press when a bid would go over; the
  panel's My bid box warns. It warns, it never blocks.
- [x] **M10.4 Past closes** (PR B): closing prices of lots GavelHawk followed to the end (watched or bid on, or read from a
  Won/Lost account page) in `chrome.storage.local.comps` (newest 2,000). Listing panel: "Past closes like this: median
  $X (n)"; dashboard Past closes tab with search and Remove. Watched lots now get one look after close (lifecycle), so
  their final price is caught; that's one extra background read per watched lot, on sites that allow background reads.

- [x] **M10.5 Pickup planner** (PR C): Pickups tab lists wins not yet collected, soonest deadline first, grouped into
  trips (wins within 25 mi of each other, setting `pickupGroupMiles`). Deadline read from a "Removal / Pickup deadline"
  label on the listing (`GHGeneric.pickupDeadline`: last date of a range, "by <date>", "within N (business) days" after
  close; not yet checked on live pages) or typed by you (yours wins). Picked up button. Export calendar (.ics): all-day
  event on each deadline with a reminder the day before.
- [x] **M10.6 uShip shipping-quote button** (PR C): Settings > your uShip tracking link (empty by default = no button;
  https on uship.com only) and a Show switch. Button on the listing panel and each pickup, opens only on click, labelled
  "Affiliate link", `rel="sponsored"`. Never on Municibid or LiveAuctioneers listings (terms). Owner (Dec 22, via the
  coordinator): "ad space on all pages for uship": a "Sponsored" uShip line (`src/shared/sponsor.js`, static text, no ad
  scripts) at the top of the dashboard (every tab) and in the popup, same link and Show switch. **Owner:** apply to uShip's
  affiliate program; before any Web Store listing, disclose the affiliate link there (store rule). To ship the button to
  every user, the link would go in `DEFAULT_SETTINGS.ushipLink`.
- [ ] **M10.7** Owner: load the three PRs in Chrome and try each tool once (see HANDOFF).

### M11: Agent API (2026-12-27, owner: "Make this agent ready and compatible with any cloud model by building cli or API for agents to use")
Branch `feat/agent-api`, PR open, not merged. docs/AGENTS.md.
- [x] M11.1 One tool list (`src/core/agent.js`, 22 tools) in OpenAI, Anthropic, Gemini, MCP and raw shapes; any model's tool-call shape accepted.
- [x] M11.2 Per-site rule: live tools (refresh, check now, practice runs, bid requests) only where `capabilities.agent` + `alerts` (GSA Auctions); every other site GavelHawk's saved data only; agents can't add lots from those sites.
- [x] M11.3 Bid requests (`agentRequests`) confirmed in the dashboard only (Scheduled bids); off by default (`agent.bids`); expire after 24 h.
- [x] M11.4 Agent switches in `chrome.storage.local.agent`, not settings (not in backups, not agent-editable).
- [x] M11.5 Local bridge (`bridge/gavelhawk-bridge.mjs`, port 8797, token), CLI (`bridge/gavelhawk.mjs`), MCP server (`bridge/mcp.mjs`), worker API (`self.gavelHawkAgent`).
- [x] M11.6 Tests: tests/unit/14-agent.js (16 tests), tests/lib/bg-harness.js runs the real worker in Node.
- [ ] M11.7 Owner: load the build, turn on Settings > Agents, run the bridge, `node bridge/gavelhawk.mjs status`, try one agent (Claude Code with the MCP server).
- [ ] M11.8 Not yet tried in Chrome, headless Chromium, on a Pi or with a live model.

### M7: Release readiness (owner decides if and when)
- [ ] Rename descriptions from "GovDeals" to "auctions" (manifest, README, popup).
- [ ] Onboarding page: pick sites, set ZIP/radius/tax.
- [ ] Privacy policy (everything stays on the user's computer).
- [ ] Chrome Web Store package and listing. **Owner gate.**

---

## Decisions log

| Date | Decision | By |
|---|---|---|
| 2026-11-20 | Defaults ZIP 34951 / 80 mi, but every setting user-editable for distribution | Owner |
| 2026-11-30 | Remove travel cost estimator (not feasible) | Owner |
| 2026-11-30 | Expand to multiple auction sites with one dashboard tracking watched/bid/won/lost | Owner |
| 2026-11-30 | Work handed between agents through `HANDOFF.md` on GitHub | Owner |
| 2026-12-16 | Per-site toggles, search across all sites, hide items, saved searches; run in background where possible, else open tabs | Owner |
| 2026-12-17 | LiveAuctioneers and Municibid treated like eBay (terms ban automated access): visible tabs on click only, no background checks | Claude (from site terms) |
| pending | Autobid on or off for scheduled bids (M1.5) | Owner |
| pending | Site order for M6 | Owner |
| 2026-12-22 | Pickup gas back in true cost as an opt-in line (off until a gas price is set); M1.2 removed the always-on estimator | Owner asked for the feature list; Claude chose off by default |
