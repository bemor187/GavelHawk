# 🦅 GavelHawk

A Chrome extension that cuts the time you spend on online auctions: [GovDeals](https://www.govdeals.com) plus 10 more sites (track only for now, see below).

## Supported sites

| Site | Watch, notes, true cost, distance | Background alerts | Timed bids | How far it's checked |
|---|---|---|---|---|
| GovDeals | ✅ | ✅ | ✅ | Live (2026-11-20; re-read 2026-12-16) |
| AllSurplus | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| Public Surplus | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| GSA Auctions | ✅ | ✅ | — | Live read 2026-12-16 (listing + results; GSA charges no premium) |
| Municibid | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| HiBid | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| Proxibid | ✅ | ✅ | — | Live read 2026-12-16 (lot + cards; cards show no end time; a lot's time is the sale start) |
| BidSpotter | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| LiveAuctioneers | ✅ | ✅ | — | Live read 2026-12-16 (listing + results; time is the live sale start) |
| ShopGoodwill | ✅ | ✅ | — | Live read 2026-12-16 (listing + results) |
| eBay | ✅ (pages you open) | Off: eBay's terms bar automated access | — | Live read 2026-12-16 (listing + results) |

"Track only" sites never get a bid click: GavelHawk refuses to schedule a bid there until that site's bid flow passes a dry run and an approved live bid. On sites other than GovDeals, fields the page doesn't show clearly stay blank rather than guessed. If a site reads wrong, its exact selectors go in `src/sites/<site>/adapter.js`.

| Feature | What it does |
|---|---|
| **Auctions dashboard** | Every auction you watch, bid on, win or lose in one table: search by keyword, show/hide filters (site, status, category, tag, price, dates, distance), saved views, win-rate stats, CSV/JSON export. |
| **Status tracking** | Watching → bidding → winning/outbid → won/lost, updated in the background, with a dated history. Bids you place by hand are recorded too. |
| **Saved-search alerts** | Checks your saved searches in the background and notifies you when new listings appear. |
| **True cost** | Bid + buyer's premium + sales tax, shown on listings, results and the dashboard. |
| **Outbid alerts** | Desktop notification when the price passes your bid, plus an "ending soon" alert. |
| **Quick filters** | Hide listings past your distance limit or marked pickup-only, right on the results page. |
| **Private notes** | A note box on every listing; notes also show as badges on search results. |
| **Timed bids** | Pick 10 to 2 seconds before close (or a set time); GavelHawk reads the exact closing time, opens the listing and places the bid, following any auto-extension. |

## Install (developer mode)

1. Download this repo (Code → Download ZIP) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `gavelhawk` folder.
4. Pin the 🦅 icon, click it, then **Open dashboard → Settings**.

## Settings

Everything is changeable in **Dashboard → Settings**:

| Setting | Default |
|---|---|
| Home ZIP | 34951 |
| Max distance | 80 miles |
| Buyer's premium | 10% (varies by seller, check the listing) |
| Sales tax | 6.5% |
| Check every | 30 minutes |

Distances are estimated from ZIP codes (straight line × 1.2) using the free [Zippopotam.us](https://zippopotam.us) lookup, cached locally. Settings and data can be exported and imported as JSON.

## How it reads GovDeals

GovDeals is a JavaScript app, so GavelHawk reads the rendered page. By default it finds values by their labels ("Current Bid", "Auction Close", "Location"). If GovDeals changes its layout, set exact CSS selectors in [`src/sites/govdeals/adapter.js`](src/sites/govdeals/adapter.js); it's the only file that knows about the page layout.

Background checks open the listing or search in an inactive tab for a few seconds, read it, and close it.

## Timed bids: read this

- Chrome must be running and you must be logged in to GovDeals when the bid fires.
- Open the popup on a listing: it loads the closing time (to the second) and you pick how many seconds before close to bid.
- About 75 seconds before close GavelHawk opens the listing in a tab. Leave that tab open. A few seconds early it types the amount and clicks Bid Now; at your chosen second it clicks Accept Bid.
- Timing uses GovDeals' server clock, so a wrong PC clock doesn't matter. If the auction auto-extends, the bid moves with it.
- Test it once on a low-stakes item before trusting it.
- GovDeals already offers proxy (max) bidding, and its terms may restrict automated bidding tools. Check them; you're responsible for your account.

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
tests/                 bash tests/check.sh runs every check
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
