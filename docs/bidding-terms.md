# What GavelHawk does on each site, and why (store build)

Terms re-read 2026-12-27 (America/New_York) for the Chrome Web Store build. Short excerpts only; read the full
terms on each site. This is a reading of public terms, not legal advice. You're responsible for your own accounts.
The build before these changes (GovDeals snipes, background checks on every site, ShopGoodwill) is kept on branch
`backup/pre-compliance-2026-12-27`.

| Site | What GavelHawk does | Terms (where read) |
|---|---|---|
| GSA Auctions | Everything: background checks, alerts, bid now, set time, seconds before close (bidding off until you tick it) | gsaauctions.gov/auctions/terms-conditions has no clause on robots, scripts, software or sniping (read 2026-12-21 in a browser; on 2026-12-27 the page only loads with JavaScript, so it wasn't re-read) |
| BidSpotter | Pages you open; Bid now you start (off until you tick it). No background checks, no timed bids | Bidder Terms (last updated June 24, 2024): 3.4.1 sniping "whether manual or automated, is strictly prohibited"; 3.3.6 no building a database by "systematically and/or regularly downloading ... by spidering or otherwise" |
| Public Surplus | Pages you open; Bid now you start (off until you tick it). No background checks, no background search | Buyer Agreement 1.5(v): no "robot, spider, other automatic device, or manual process to monitor or copy our web pages" without written permission (undated; read 2026-12-27) |
| GovDeals | Starts off. When on: pages you open only. No bidding, no timed bids, no account-page import, no page hook | Liquidity Services User Agreement (effective April 1, 2021; covers AllSurplus, GovDeals, Liquidation.com): sec 2 no "spiders, crawlers, robots or any other similar means to access our Site"; Appendix D sec 3 no "record, store, duplicate, reproduce ... any Listing Data" |
| AllSurplus | Same as GovDeals | Same agreement |
| HiBid | Pages you open only | Terms of Use (updated November 22, 2022) sec 7: no web scraping; no "robot, spider, scraper ... or any other automated means to access our Sites" |
| Proxibid | Pages you open only | Unified User Agreement (December 2024) 10(h) bans spiders, bots or similar devices unless Proxibid consents (read 2026-12-21; the current text wasn't found on 2026-12-27) |
| Municibid | Pages you open only | Terms of Use sec c: no access "other than through a standard web browser", no "automated means", no scraping (undated PDF; read 2026-12-27) |
| LiveAuctioneers | Pages you open only | Terms 8.3 ban robots and automated access for any purpose (read 2026-12-16; not re-read) |
| eBay | Pages you open only | User Agreement bans robots and automated access (read in M5; not re-read) |
| ShopGoodwill | Removed from the build | Terms of Use (updated January 22, 2025): no "robot, spider, crawler, scraper, script, browser extension ... or interface not authorized by us" |

"Pages you open only" means: the GavelHawk panel, true cost and distance on a page you opened yourself, Watch and
notes you add by hand, and a Search button that opens the site's own results in a tab you look at. GavelHawk opens
no hidden tabs, fetches nothing, and runs no timer on those sites.

The pending question for GovDeals and AllSurplus is Appendix D: Watch saves a lot's title, price and closing time
in your browser. That is why both start off. Turn them on only if you're comfortable with that reading.

---

## Earlier reading: bidding from GavelHawk (M9, before the store build)

Read 2026-12-21 (America/New_York) unless noted. Quotes are short excerpts; read the full terms on each site. This is a reading of public terms, not legal advice. You're responsible for your own accounts.

| Site | Bidding in GavelHawk | Why |
|---|---|---|
| GSA Auctions | Now, set time, seconds before close (off until you turn it on) | Its Terms and Conditions page (gsaauctions.gov/auctions/terms-conditions) has no clause about robots, scripts, software or sniping. It describes its own proxy bidding and extends lots on late bids. |
| BidSpotter | Now only (off until you turn it on) | Bidder Terms (last updated June 24, 2024): "Bid sniping ... whether manual or automated, is strictly prohibited." Website Terms 4.2(c) ban "robots or similar data gathering or extraction methods" (data gathering, not bids). |
| Public Surplus | Now only (off until you turn it on) | Buyer Agreement 1.5(v): "You will not use any robot, spider, other automatic device, or manual process to monitor or copy our web pages" without written permission. A timed bid has to watch the page until its time, so only a bid you start right now. |
| GovDeals | Unchanged: now, set time, seconds before close | Built before M9. The Liquidity Services User Agreement (effective April 1, 2021), which names GovDeals, AllSurplus and Liquidation.com, says no user may "use spiders, crawlers, robots or any other similar means to access our Site". The owner decides; nothing was removed. |
| AllSurplus | Track only | Same Liquidity Services User Agreement as GovDeals (above). |
| HiBid | Track only | Terms of Use (updated November 22, 2022), Prohibited Uses: "use any robot, spider, scraper, ... or any other automated means to access our Sites or Services". |
| Proxibid | Track only | Unified User Agreement (December 2024, v1.23-12-2024) 10(h): "utilizing spiders, bots, or any similar devices, is prohibited unless Proxibid consents". Many lots are live webcast sales anyway. |
| ShopGoodwill | Track only | Terms of Use (updated January 22, 2025): don't "use any robot, spider, crawler, scraper, script, browser extension, offline reader or other automated means or interface not authorized by us to access the Services". This also covers GavelHawk's tracking there; the owner decides. |
| eBay | Track only, pages you open | User Agreement bans robots and automated access (checked in M5). |
| LiveAuctioneers | Track only, pages you open | Terms 8.3 ban robots and automated access for any purpose (checked 2026-12-16). |
| Municibid | Track only, pages you open | Terms of Use ban automated and non-browser access (checked 2026-12-16). |

## How each new bid flow was built (no sign-in, no bids)

- **BidSpotter**: a live timed lot, signed out, 2026-12-21: amount box `#timedBidAmount`, `#timedBidButton` ("Place Bid"), and a modal with `#timedBidConfirmationButton` ("Confirm"). The page also has Buy it now buttons; GavelHawk's confirm finder never picks them.
- **GSA Auctions**: a live lot, signed out, 2026-12-21, shows only a "Place Bid" button (`usa-button`). The box behind it hasn't been seen; GavelHawk looks for an amount box and submit button in a dialog, and clicks a confirm only if one appears.
- **Public Surplus**: a live auction, signed out, 2026-12-21: form `theform` posting to `/sms/<auc>/bid/verify`, amount `#maxBidAmount`, button `#sendOfferButton` ("Submit"). The review page needs a sign-in and hasn't been seen; GavelHawk presses its confirm only when the page shows the typed amount, within 90 seconds of its own Submit.

## Before you count on a site: practice checklist

Do this once per site, signed in to that site in Chrome. A practice run clicks nothing.

1. Dashboard > Settings > Bidding: tick the site.
2. Bids tab: paste a lot's URL, any amount, tick **Practice run**, pick the kind of bid, press **Schedule** twice (the second press confirms).
   - GSA Auctions: try **Now** and **Seconds before close** (pick a lot closing in the next hour or two).
   - BidSpotter, Public Surplus: **Now** only.
3. Read **Last bid or practice run** in the Bids tab:
   - "Dry run OK" with an amount box and bid button named: the parts are found.
   - "Dry run FAILED": the box lists the bid-like parts the page has. Press **Copy report** and paste it to the agent; that's enough to fix the selectors. The report has element ids, names, classes and button labels only, never what's typed in a box.
   - "the page shows a sign-in link": sign in to the site and run it again.
4. Then one small real bid with **Now** on a lot you'd be happy to win. Check the site's own page afterwards.
   - GSA Auctions: the box behind "Place Bid" has never been seen; if the real bid doesn't go in, run a practice run with the box open and copy the report.
   - Public Surplus: GavelHawk presses the review page's button only if that page shows your amount. If it stops there, finish in the tab and copy the report from a practice run.
5. Tell the agent which sites passed; those can switch from "off until you turn it on" to on by default (`bid: true`).
