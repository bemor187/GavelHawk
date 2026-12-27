# promotion.md — GavelHawk

Last reviewed: 2026-12-27 (America/New_York).

## What it is

A Chrome MV3 extension for GovDeals (govdeals.com): watchlist dashboard, true cost (bid + buyer's premium + sales tax), distance to pickup, saved-search alerts, outbid / ending-soon alerts, distance and pickup-only filters, private notes, and timed bids. Plain JS, no build step. Repo: https://github.com/bemor187/GavelHawk

Dev-mode install (Load unpacked). Not on the Chrome Web Store. MIT license. Not affiliated with GovDeals or Liquidity Services.

## Update 2026-12-27: works with any AI agent (PR open, not merged)

- GavelHawk now has a command line, a local HTTP API and an MCP server, so Claude, Grok, ChatGPT, Gemini, local
  models and scripts can use it. One tool list in every model's format (OpenAI, Anthropic, Gemini, MCP).
- Agents read and manage GavelHawk's own data on every site (saved lots, notes, true cost, budget, past closes,
  pickups). Only on GSA Auctions can an agent refresh lots, run practice bids or ask for a bid, because the other
  sites' terms ban bots. An agent can never bid by itself: it asks, and the owner presses Confirm.
- Everything is off until the owner turns it on; the bridge runs on the owner's own computer, with a token.
- Honest limits: tested in Node with the real background code and a fake Chrome; not yet run in Chrome or with a
  live model. Message: "Let your AI agent watch your auctions, and keep the final say on every bid."

## Update 2026-12-27: store build follows each site's terms

- GavelHawk now does on each site only what that site's terms allow. Full features (background alerts, timed and
  seconds-before-close bids) on GSA Auctions; Bid now on BidSpotter and Public Surplus; on GovDeals, AllSurplus, HiBid,
  Proxibid, Municibid, LiveAuctioneers and eBay it helps on pages you open yourself. ShopGoodwill was removed.
- Honest limits: cross-site search now opens each site's results in tabs rather than one merged list, and new-match
  alerts work on GSA Auctions only. Not yet submitted to the Chrome Web Store.
- Message for promotion: "Built to play by each auction site's rules." Don't promise sniping on GovDeals any more.

## Current status

- Current code: v0.1.3 (2026-11-20/23): bid 2–10 seconds before close, with exact close time; earlier 0.1.2 verified bid controls while signed in.
- The parser was verified on live GovDeals (2026-11-20, logged out) for listing fields.
- **No real bid has been placed yet.** Background outbid / saved-search alerts are untested in production use.
- GovDeals already offers proxy (max) bidding, and its terms may restrict automated bidding tools. Users must check those terms; they are responsible for their account.
- Chrome must be running and the user must be logged in to GovDeals when a timed bid fires. The README says to test once on a low-stakes item first.

## Real milestones

- v0.1.0: feature set written, loads cleanly, mock-page parser tests.
- v0.1.1: live parser verification (logged out).
- v0.1.2–0.1.3: signed-in bid-control work and timed-bid close-time handling, still without a real placed bid.

## Build log (newest first)

## 2026-12-22 — Pickup planner and shipping quotes
**What's new:** A Pickups tab lists everything you won that still needs collecting, soonest deadline first, groups pickups near each other into one trip, and exports the deadlines to your calendar. An optional "Get a shipping quote" button sends you to uShip when you'd rather ship than drive.
**How we got here:** Winning is half the job on surplus sites; missing a removal deadline can cost you the item.
**Honest limits:** Pickup deadlines are read from listing labels where pages show them, which hasn't been checked on live pages yet; you can type your own. The uShip button is an affiliate link, off until the owner joins uShip's program; any store listing must disclose it. Never claim the planner books pickups or that shipping is cheaper. Unit tests only.

## 2026-12-22 — A budget across sites, and what similar lots went for
**What's new:** Set one budget for all your open bids, on every site. GavelHawk adds up your max bids and scheduled bids, shows how much is left, and asks for a second press before a bid takes you over. The listing panel now shows what similar lots closed for (median and range), from lots GavelHawk followed to the end.
**How we got here:** Bidding on several sites at once makes it easy to lose track of the total, and a fair max bid is easier with past prices in front of you.
**Honest limits:** Past closes only include lots GavelHawk watched or bid on until they closed, so the list starts empty and grows with use. Matching is by title words, so check the matches. The budget warns; it never stops a bid. Unit tests only; not yet tried in a real Chrome install.

## 2026-12-22 — New-match lists and what a bid really costs
**What's new:** Saved searches now keep a list of the newest lots that matched, with links, and any search can be muted without deleting it. Type an amount in any bid box and GavelHawk says what it really costs: premium, tax and, if you set your gas price and MPG, the gas to go pick it up.
**How we got here:** Alerts already fired; the gap was seeing which lots they were about once the notification was gone.
**Honest limits:** Gas is a rough estimate (miles × 2 ÷ MPG × price, distance from ZIP codes), off until you set a gas price. Not yet tried in a real Chrome install; unit tests only.

## 2026-12-22 — Practice runs that tell you what they saw
**What's new:** Bidding on GSA Auctions, BidSpotter and Public Surplus is now in the main build (still off until you switch each site on). A practice run now says which amount box and bid button it found on the page. If it finds none, it lists the bid-like parts the page does have, and one button copies that as a short report.
**How we got here:** Two of the new sites hide their bid steps behind a sign-in, so nobody but the user can see them. The report lets the user's own practice run show what those steps look like, without sharing a password or anything typed.
**Honest limits:** Still no live bid on any new site. The report never includes what's typed in a box or any password field; it's ids, names, classes and button labels. 73 unit tests pass on fake pages.

## 2026-12-21 — Bid on more sites, within each site's rules
**What's new:** GavelHawk can now bid on GSA Auctions (now, at a set time, or seconds before close), and on BidSpotter and Public Surplus (bid now only). Each new site stays off until you switch it on in Settings > Bidding, and every bid asks you to confirm first. The dashboard's Bids tab has a new "Now" option, and the Bid button on search results picks a kind of bid the site allows.
**How we got here:** Read the terms of all 11 sites before writing code. Seven ban bots or automated access outright (one names browser extensions), so they stay track only. BidSpotter allows bidding but bans sniping, manual or automated; Public Surplus bans robots that watch its pages, so both get a single bid you start yourself. GSA's terms say nothing against bidding tools.
**Interesting facts:** Public Surplus's bid button doesn't confirm on the page: it loads a separate review page, so GavelHawk hands the amount across and presses that page's confirm only if the page shows the same number. The same terms that cover AllSurplus also cover GovDeals.
**Honest limits:** No live bid has been placed on any new site. The GSA bid box and the Public Surplus review page sit behind a sign-in and were never seen; their parts are best guesses tested on fake pages. 70 unit tests pass; the browser load test wasn't run.


## 2026-12-17 — Pick your sites, search them all at once
**What's new:** Turn on the auction sites you use, then type one search and get one list from all of them, with filters for price, closing time, distance and pickup-only. Hide a lot and it stays out of later searches. Save a search and GavelHawk alerts you to new lots across your sites. Timed bids (GovDeals) can now be set from the dashboard, N seconds before close.
**How we got here:** Checked each site's real search page: two sites put results straight in the page, so GavelHawk reads them in the background with no tab; five build results with JavaScript, so it reads them in a hidden tab that closes itself; three sites' terms ban automated access, so GavelHawk just opens their search in a tab for you.
**Interesting facts:** One site's page lists every lot but leaves the prices blank until its scripts run, which is why "is it in the HTML?" needed a second look at the numbers, not just the row count.
**First-run hints:** The first real install showed only GovDeals in the search, because only GovDeals is on until you pick more. Now the dashboard says so, gives every other site a one-tap "+ Add" button, and explains that no account is needed to search, only to bid.
**Distance fix:** The first real test found Max miles letting far lots through. Sites write places a dozen ways ("Tampa FL", "Jacksonville, FL - Duval County", "Location: Orlando, Florida, USA"), and GavelHawk only understood one. Now it reads them all, looks up more places at once, and lets you drop lots that never say where they are.
**Honest limits:** Searching across sites not yet run end to end in an installed extension; bidding is still GovDeals only and no real bid has been placed.

## 2026-12-16 — Eleven sites, read on the real pages
**What's new:** Every supported site was checked on its real listing and search pages, logged out and read only. Six sites had gaps (missing end times, prices, locations or premiums) and all are fixed.
**How we got here:** Loaded each site's adapter into a real page and compared what it read with what the page showed, then fixed the shared reader and added exact selectors where needed.
**Interesting facts:** Auction sites write times many ways: "Saturday, December 19 | 8:00 AM Eastern", "Time Left: 12 days 5 hours", "1 Day Left", or a date-only tag next to the real time. Some sites' structured data even carries a placeholder midnight end time.

## 2026-12-15 — From one site to eleven
**What's new:** GavelHawk now recognises listings and search pages on AllSurplus, Public Surplus, GSA Auctions, Municibid, HiBid, Proxibid, BidSpotter, LiveAuctioneers, ShopGoodwill and eBay, alongside GovDeals. On those sites you get the panel (true cost, distance, watch, notes), result badges and filters, and the same dashboard. Bidding stays GovDeals-only: the new sites are "track only" and the extension refuses to schedule a bid on them.
**How we got here:** A shared reading kit (`src/sites/generic.js`) reads each field from, in order, exact selectors, schema.org structured data, label text and meta tags, so adding a site is about 10 lines (its URL rules). Every site's URL rules were checked against real listing URLs from live search results.
**Interesting facts:** eBay's user agreement bars automated access, so GavelHawk only reads eBay pages you open and never refreshes them in the background. Honest limit: the page-reading on the new sites is tested on synthetic pages only (one Municibid listing's labels were read live); real-world checks on each site are next.

## 2026-11-30 — The all-in-one auction dashboard
**What's new:** A new Auctions dashboard: one table of every auction you've watched, bid on, won or lost, with instant keyword search, filters you can flip between "show only" and "hide" (site, status, category, tag, price, dates, distance), per-item hide, saved views like "Won this month", a stats strip with win rate and total spend, and CSV/JSON export.
**How we got here:** Built a small search engine first (an inverted keyword index with prefix matching) as a pure, tested module, then the UI on top of it. Tested with 5,000 generated auctions: all 336 combinations of filter pairs, modes and toggles return exactly what a slow reference implementation returns.
**Interesting facts:** In the browser, searching 5,000 auctions takes under 5 ms per keystroke (target was 200 ms); the first screen renders in about 0.4 s. CSV export guards against spreadsheet formula injection. Still GovDeals-only data in real use; multi-site is the next step.
**Hook:** 5,000 auctions, searched in under 5 milliseconds.

## 2026-11-30 — Watching, bidding, winning, outbid, won, lost: tracked automatically
**What's new:** Every auction now has a status that updates itself, with a dated history of each change. Bids GavelHawk places and bids you place by hand are both recorded. One extra check 2 minutes after an auction you bid on closes decides won or lost, and each notification type (outbid, ending, won, lost) can be switched off.
**How we got here:** Status rules live in one small pure module with their own tests. Manual bids are caught by listening for the click on the site's final confirm button, skipping GavelHawk's own clicks so nothing is double-counted. Reading your account's My Bids / Won / Lost pages is a read-only button in the popup.
**Interesting facts:** 17 of 17 offline end-to-end checks pass, including a closed lot settling to "lost" with its final price. Honest limits: the account-page reader is built on a guessed layout (GovDeals' signed-in pages haven't been seen yet), and "won" without the account page means "high bidder at the last check".
**Hook:** Won it? Lost it? GavelHawk knows, and keeps the receipts.

## 2026-11-30 — Every auction gets one record, with room to grow
**What's new:** Watched items and notes now live in one auction record each, in the browser's built-in database (IndexedDB) instead of a 10 MB settings store. Existing watchlists and notes move over automatically on update, and old backup files still import.
**How we got here:** Defined one record shape for every site (price, close time, status, my max bid, bids, notes, tags, keywords, history), wrote a one-time migration that keeps the original data as a backup, and routed the on-page panel through the background worker because page scripts can't open the extension's database.
**Interesting facts:** The browser test seeds old-style data, migrates it, runs the migration a second time (it correctly does nothing) and checks the dashboard. The panel's Watch button, note box and My bid all round-trip into the new records in the end-to-end test (12/12).
**Hook:** One record per auction, every site, searchable: the foundation for the all-in-one dashboard.

## 2026-11-30 — Under the hood: ready for more than one auction site
**What's new:** GavelHawk's core no longer knows anything about GovDeals' pages. GovDeals is now a plug-in "site adapter", and adding a site means adding a folder. No visible change for users, which was the point.
**How we got here:** Wrote an adapter contract, a site registry, moved every GovDeals selector and URL rule into `src/sites/govdeals/`, and made the manifest's site entries generate from a small per-site file. Then reran everything.
**Interesting facts:** Same results before and after: 16 unit tests, the browser load test, all 8 background-alert checks and the timed-bid safety checks pass. Still GovDeals only; other sites are planned, not built.
**Hook:** One extension, many auction sites. The groundwork is in.

## 2026-11-30 — Outbid and new-listing alerts proven (offline)
**What's new:** The background checks now have an automated test: outbid alerts fire once and don't repeat, and a saved search alerts only on listings it hasn't seen.
**How we got here:** Same offline stand-in site as the timed-bid tests; the test watches an item, saves a search, runs Check now twice and adds one new listing in between.
**Interesting facts:** 8 of 8 checks pass. It proves the alerts are sent; seeing one on a real Windows desktop is the owner's last check, so don't claim "proven in production" yet.
**Hook:** One new listing, one alert. No repeats, no spam.

## 2026-11-30 — Timed bids survive a sleepy Chrome
**What's new:** Timed ("N seconds before close") bids now recover if Chrome stops GavelHawk's background worker mid-countdown, the popup can read the closing time even from a tab opened before the extension loaded, there's a "Practice run" checkbox, and the popup shows the last result in case Windows hides the notification.
**How we got here:** Built an offline stand-in for the auction site (a local HTTPS server the test browser is pointed at), so the whole timed-bid flow runs end to end without touching the real site. Normal runs hit the target exactly (5.0 s and 2.0 s before close, results within 50 ms); stopping the background worker after arming made the bid silently vanish. That's now fixed by having the listing tab reconnect and the worker resume the bid from storage. Also found and closed a path where a "dry run" with a set time would have bid for real.
**Interesting facts:** Playwright's request routing doesn't cover tabs an extension opens itself; the harness switched to browser-wide host mapping so nothing can leak to the live site. Still to do: rerun the full timing suite on the new code and a live practice run by the owner. Don't promote timed bids as reliable yet.
**Hook:** We stopped GavelHawk's brain mid-countdown on purpose. Now it wakes up and still bids on time. (Pending final checks.)

## 2026-11-30 — A test suite that runs anywhere Node does
**What's new:** GavelHawk has a committed test harness: 12 parser and cost tests that run with plain Node (no npm install), a headless Chrome load test, and one command (`bash tests/check.sh`) for every pre-push check.
**How we got here:** Earlier test scripts lived in throwaway session folders and were lost. This time a ~680-line dependency-free DOM and CSS-selector engine lets the real content-script parser run against saved pages inside Node. Live page capture was blocked by the site's bot protection, so the fixtures are hand-built from selectors verified on the live site.
**Interesting facts:** A deliberate break (removing the featured-carousel exclusion) is caught by the suite; breaking the price selector is not, because the label-based fallback still finds "Current Bid", which is the fallback doing its job.
**Hook:** Zero dependencies, real parser, real Chrome: GavelHawk now tests itself before every push.

## 2026-11-30 — True cost simplified: no more travel guesswork
**What's new:** The travel cost estimator is gone. True cost is now bid + buyer's premium + sales tax, everywhere (listing panel, result badges, dashboard). Distance to pickup still shows, and the "hide over N miles" filter still works.
**How we got here:** Owner ruled per-mile cost not feasible. Removed the two settings and the travel line; settings loading now keeps only keys the current version knows, so older saved settings load fine and the dead keys disappear on the next save.
**Interesting facts:** Verified with a headless Chrome load test that seeds old-style settings, opens the dashboard and saves: no console errors, retired keys gone, other values kept.
**Hook:** True cost, no guesswork: bid + premium + tax, plus how far you'd drive.

## Update 2026-11-30: roadmap and direction

- **New direction (planned, not built):** GavelHawk is meant to become one place for all of your auction
  needs: several auction sites, one dashboard tracking every auction watched, bid on, won and lost, with
  keyword search and show/hide filters. Plan is in `ROADMAP.md` (M2–M6). Today it still supports GovDeals only.
- **Travel cost estimator is being removed** (owner decision: not feasible). True cost will be bid +
  buyer's premium + sales tax. Distance display and the distance filter stay for now.
- **"Seconds before close" bidding has a reported bug.** Lab dry runs hit the target second, but the owner
  says it doesn't work for him. Fixing it is the first task (M1.1). Don't promote this feature until fixed.
- Work now passes between agents through `HANDOFF.md` on GitHub, with milestones and checks in `ROADMAP.md`.

## Next up

M1: fix the seconds-before-close timer, remove travel cost, prove background alerts, commit tests, then a real
low-stakes bid only with Brian's OK. Then M2: multi-site core. Web Store is not promised.

## Brag points

- Watchlist, true cost, and timed bids in a load-unpacked Chrome extension, aimed at cutting time on GovDeals.
- True cost includes buyer's premium and sales tax, not just the bid.

## Never claim

- That a real bid has been placed.
- That background outbid or saved-search alerts are proven in real use (verified offline only).
- That it is on the Chrome Web Store.
- That it fully supports sites besides GovDeals. Say: "tracks 10 more sites (watch, notes, true cost, distance), bidding on GovDeals only". The 10 adapters are built and unit-tested on synthetic pages; none has been checked end to end on the live site yet.
- That it bids on, or sends background checks to, eBay (track only, pages you open).
- That "seconds before close" bidding works reliably (fix in, final checks pending, M1.1).
- That reading GovDeals account pages (My Bids / Won / Lost) works: built on a guessed layout, unverified.
- That won/lost detection is exact: without the account page, "won" means high bidder at the last check.
- That the test fixtures are real GovDeals pages: they are hand-built from verified selectors.
- Travel cost estimates (removed in M1.2).
- That automated bidding is definitely allowed. Tell people to check GovDeals' terms.
- Do not include Brian's home ZIP, or any other personal defaults, in a public post.

## Promo status

Public, but **do not post without Brian's OK.** Confirm first, every time, until he says it is fine to include in the daily rotation.
