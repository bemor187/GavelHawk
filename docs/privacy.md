# GavelHawk privacy policy

Last updated: December 27, 2026

GavelHawk is a Chrome extension that helps you track and bid on online auctions. This policy says what it
does with your information. In short: everything stays in your browser, and nothing is sent to the
GavelHawk developer.

## What GavelHawk stores

GavelHawk keeps these in your browser's own extension storage (`chrome.storage` and IndexedDB), on your
computer only:

- The auctions you watch, bid on, win or lose: titles, prices, closing times, locations and links.
- Your notes, tags, hidden lots, saved searches and saved views.
- Bids you schedule in GavelHawk and the results of bids and practice runs, and bid requests from agents.
- If you use agents: your agent switches and the local bridge's address and token.
- Your settings: home ZIP code, distance limit, buyer's premium, sales tax, gas price and MPG, budget,
  which sites are on, and an optional uShip link.

GavelHawk does not read or store passwords, payment details or the contents of your auction-site accounts,
apart from the bid and lot details shown on pages you open. Uninstalling GavelHawk deletes all of it.
You can export it (CSV or JSON) from Dashboard > Settings at any time.

## What leaves your computer

GavelHawk has no server, no analytics, no ads network and no tracking. The only network requests it makes are:

- **Auction sites you turned on.** On most sites GavelHawk only reads the pages you open yourself, and
  "Search all sites" opens each site's results in a normal tab for you to look at. Only on GSA Auctions, whose
  terms allow it, does GavelHawk check your watched lots and saved searches on a schedule, by opening the
  page in a tab it closes again. Bids are placed on the auction site in your own signed-in browser, only after
  you confirm them, and only on sites whose terms allow it (GSA Auctions, BidSpotter, Public Surplus).
- **Zippopotam.us** (api.zippopotam.us), a free ZIP-code lookup, to turn ZIP codes and town names into map
  points for the distance filter. It receives a ZIP code or a town and state, never your name or anything else.
  Its own privacy terms apply.
- **Your own computer, if you turn on agents.** In Settings > Agents you can let AI agents and scripts use
  GavelHawk through a small program you run on your own computer (the "local bridge", docs/AGENTS.md).
  GavelHawk then connects to that program at 127.0.0.1 (or a `wss://` address you type) and answers its
  questions with your saved GavelHawk data. This is off until you turn it on. What an agent you run does
  with that data is up to that agent and its provider: an agent built on a cloud AI model sends what it
  reads to that model's provider, under that provider's terms. GavelHawk never sends anything to an AI
  provider itself. An agent can't place a bid: it can only ask, and you confirm in GavelHawk.
- **uShip**, only if you set a uShip link and click "Get a shipping quote". That opens uShip's site in a new tab.
  It is an affiliate link, so uShip may tell the developer that a shipment was booked through it. Nothing is
  sent before you click.

## What GavelHawk never does

- It never sells or shares your data with anyone.
- It never sends your data to the GavelHawk developer.
- It never uses your data for advertising, credit or lending decisions, or anything unrelated to tracking
  your auctions.
- It loads no code from the internet; all of its code ships inside the extension.

## Permissions

- **Access to the auction sites** it supports: to read listings and search results, show the GavelHawk panel,
  and place bids you confirm.
- **api.zippopotam.us**: for the distance lookups above.
- **storage**: to keep your data on your computer.
- **alarms**: to check watched lots and saved searches on GSA Auctions on a schedule, and to time bids there.
- **notifications**: for outbid, ending-soon, new-match, won and lost alerts.

## Children

GavelHawk is not meant for children under 13 and does not knowingly collect anything from them.

## Changes and contact

If this policy changes, the new version will be posted here with a new date. Questions: open an issue at
https://github.com/bemor187/GavelHawk/issues.

GavelHawk is not affiliated with GovDeals, Liquidity Services, GSA, or any other auction site.
