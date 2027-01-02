# 🦅 GavelHawk

A Chrome extension that cuts the time you spend on online auctions, on 10 government and surplus auction sites. It follows each site's own terms: it bids on GSA Auctions (now, set time, seconds before close) and, once you turn them on, on BidSpotter and Public Surplus (Bid now only). On the other sites it only helps on pages you open yourself, because their terms ban bots and automated access.

## Supported sites (store build, terms re-read 2026-12-27)

| Site | On pages you open (watch, notes, true cost, distance) | Background checks and alerts | Bidding from GavelHawk | Why |
|---|---|---|---|---|
| GSA Auctions | ✅ | ✅ | Off until you turn it on: Now, set time, seconds before close | Terms have no clause against bidding tools (read 2026-12-21) |
| BidSpotter | ✅ | — | Off until you turn it on: Now only | Bidder Terms ban sniping (3.4.1) and systematic downloading or spidering (3.3.6) |
| Public Surplus | ✅ | — | Off until you turn it on: Now only | Buyer Agreement 1.5(v) bans robots that monitor or copy its pages |
| GovDeals | ✅ (starts off) | — | — bid on the site | Liquidity Services User Agreement bans robots (sec 2) and storing listing data (App. D sec 3) |
| AllSurplus | ✅ (starts off) | — | — bid on the site | Same agreement as GovDeals |
| HiBid | ✅ | — | — | Terms of Use sec 7 ban scraping and automated means |
| Proxibid | ✅ | — | — | User agreement bans bots without consent |
| Municibid | ✅ | — | — | Terms ban automated and non-browser access |
| LiveAuctioneers | ✅ | — | — | Terms 8.3 ban automated access |
| eBay | ✅ | — | — | User Agreement bans robots and automated access |

ShopGoodwill was removed: its Terms of Use ban any browser extension it hasn't authorized. The build before these changes is kept on branch `backup/pre-compliance-2026-12-27`.

"Search all sites" opens each site's own results in a tab you look at; GavelHawk doesn't read sites in the background except GSA Auctions. GSA Auctions, BidSpotter and Public Surplus have a bid flow built from their signed-out pages and tested on fake pages only, so GavelHawk won't bid there until you tick the site in Dashboard > Settings > Bidding. Do a practice run and one small real bid you pick before you count on it. Details: [docs/bidding-terms.md](docs/bidding-terms.md). This is a reading of public terms, not legal advice.

| Feature | What it does |
|---|---|
| **Auctions dashboard** | Every auction you watch, bid on, win or lose in one table: search by keyword, show/hide filters (site, status, category, tag, price, dates, distance), saved views, win-rate stats, CSV/JSON export. |
| **Status tracking** | Watching → bidding → winning/outbid → won/lost, with a dated history. Updated in the background on GSA Auctions; on other sites, when you open the lot. Bids you place by hand are recorded too. |
| **New-match alerts** | GSA Auctions: checks your saved searches in the background and notifies you when new lots appear. The Saved searches tab lists the newest matches; mute any search on its own. |
| **True cost** | Bid + buyer's premium + sales tax, plus pickup gas once you set a gas price. Shown on listings, results, the dashboard, and under every bid box for the amount you type. |
| **Budget cap** | Set the most you want riding on open bids across every site; GavelHawk shows the running total and warns before a bid takes you over. |
| **Past closes** | Saves what lots went for when they closed and shows similar past closes on each listing, so you know a fair max bid. |
| **Pickup planner** | Lists the auctions you won that still need collecting, by pickup deadline, groups nearby pickups into one trip, and exports the deadlines as a calendar file (.ics). |
| **Shipping quotes** | Optional "Get a shipping quote (uShip)" button on listings and pickups, shown only once a uShip link is set. It's an affiliate link and says so. |
| **Outbid alerts** | Desktop notification when the price passes your bid, plus an "ending soon" alert. |
| **Quick filters** | Hide listings past your distance limit or marked pickup-only, right on the results page. |
| **Private notes** | A note box on every listing; notes also show as badges on search results. |
| **Timed bids** | Pick 10 to 2 seconds before close (or a set time); GavelHawk reads the exact closing time, opens the listing and places the bid, following any auto-extension. |

## AI agents (Claude, Grok, ChatGPT, Gemini, scripts)

GavelHawk has a command line, a local HTTP API and an MCP server, so any AI model or script can use it:
`node bridge/gavelhawk-bridge.mjs`, then turn on Settings > Agents. Agents get GavelHawk's own saved data on
every site, live tools on GSA Auctions only, and can never bid by themselves: they ask, you confirm.
See [docs/AGENTS.md](docs/AGENTS.md).

## Affiliate disclosure

If a uShip tracking link is set in Settings, the "Get a shipping quote (uShip)" button on listings and pickups, and the "Sponsored" uShip line at the top of the dashboard and in the popup, are affiliate links: the GavelHawk developer may earn a commission when you book a shipment through it. Each opens only when you click it, is marked as an affiliate link, can be hidden in Settings, and never shows on Municibid or LiveAuctioneers listings.

## Install (developer mode)

1. Download this repo (Code → Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `gavelhawk` folder.
4. Pin the 🦅 icon, click it, then **Open dashboard → Settings**.

## Settings

Everything is changeable in **Dashboard → Settings**:

| Setting | Default |
|---|---|
| Home ZIP | blank (set it on first run; no miles until you do) |
| Max distance | 80 miles |
| Buyer's premium | 10% (varies by seller, check the listing) |
| Sales tax | 0% (set your local rate) |
| Check every | 30 minutes |
| Gas price | 0 = gas left out of true cost |
| Vehicle MPG | 25 |
| Gas both ways | on |
| Notify about new lots | on |
| Budget | 0 = no limit |
| Group pickups within | 25 miles |
| uShip tracking link | empty (no shipping-quote button) |

Distances are estimated from ZIP codes (straight line × 1.2) using the free [Zippopotam.us](https://zippopotam.us) lookup, cached locally. Settings and data can be exported and imported as JSON.

## How it reads GovDeals

GovDeals is a JavaScript app, so GavelHawk reads the rendered page. By default it finds values by their labels ("Current Bid", "Auction Close", "Location"). If GovDeals changes its layout, set exact CSS selectors in [`src/sites/govdeals/adapter.js`](src/sites/govdeals/adapter.js); it's the only file that knows about the page layout.

Background checks (GSA Auctions only) open the listing or search in an inactive tab for a few seconds, read it, and close it.

## Bidding: read this

- Every bid asks you to confirm in GavelHawk first (the button changes to "Confirm $X bid"); GavelHawk then also presses the site's own confirm step.
- **Bid now** (dashboard, Bids tab): opens the lot in a tab and places one bid right away. On Public Surplus, the Submit button loads a review page; GavelHawk presses its confirm only if that page shows the amount you typed, within 90 seconds.
- **Set time / seconds before close**: GSA Auctions only. BidSpotter's terms ban sniping and Public Surplus's terms ban robots that watch its pages.
- After a bid, GavelHawk reads what the page says. If the page doesn't say the bid went in, the result says "check the tab".

## Timed bids: read this

- Chrome must be running and you must be logged in to the site when the bid fires.
- Open the popup on a listing: it loads the closing time (to the second) and you pick how many seconds before close to bid.
- About 75 seconds before close GavelHawk opens the listing in a tab. Leave that tab open. A few seconds early it types the amount and clicks Bid Now; at your chosen second it clicks Accept Bid.
- Test it once on a low-stakes item before trusting it.
- GovDeals and AllSurplus take no bids from GavelHawk: the Liquidity Services User Agreement bans robots (section 2). Use the site's own proxy (max) bid.
- GSA Auctions extends a lot when bids come in late, so a seconds-before-close bid may start an extension rather than end the auction.

## Project layout

```
manifest.json
icons/
src/
  background.js        alarms, background checks, notifications, timed bids
  shared/cost.js       settings, true-cost math, ZIP distance
  content/             site-neutral page script: panel, badges, filters, bid clicks
  sites/               one folder per auction site (adapter.js, pagehook.js, site.json)
    adapter-contract.md  what a site adapter must provide
    generic.js           shared reading kit: selectors -> structured data -> labels
    govdeals/            GovDeals: the only code that knows its page layout
    allsurplus/ ebay/ hibid/ ...  one small adapter each (URL rules + optional selectors)
tools/gen-manifest.js  builds the per-site manifest entries from src/sites/*/site.json
tests/                 bash tests/check.sh (or node tests/check.mjs on Windows) runs every check
  popup/               toolbar popup: quick bid scheduling
  dashboard/           full dashboard + settings
```

## Support my work 🙏

I build GavelHawk and my other projects on my own, with spare time and old hardware. My biggest project, [DarkGarlic LLM](https://github.com/bemor187/garlic-llm/tree/darkgarlic) (a language model on a PS4's GPU), has a Stage 2 planned: bigger models across several PS4s. It is waiting on hardware I cannot afford yet. If this has been useful to you, anything helps, and I am truly grateful.

**Hardware I am hoping for (used is perfect):** PS4 Pros, Dell PowerEdge servers (or similar rack servers), GPU compute or cloud credits, a gigabit network switch.

**Money, any amount:**

- Cash App: [$bemor187](https://cash.app/$bemor187)
- PayPal: [kultivatedkustoms@gmail.com](https://www.paypal.com/donate/?business=kultivatedkustoms%40gmail.com&currency_code=USD)

To donate hardware or compute, [open an issue](https://github.com/bemor187/GavelHawk/issues/new). A ⭐ or a share helps too. Thank you.

## License

MIT. Not affiliated with GovDeals or Liquidity Services.
