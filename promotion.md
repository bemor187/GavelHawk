# promotion.md — GavelHawk

Last reviewed: 2026-11-29 (America/New_York).

## What it is

A Chrome MV3 extension for GovDeals (govdeals.com): watchlist dashboard, true cost (bid + buyer's premium + sales tax + travel), saved-search alerts, outbid / ending-soon alerts, distance and pickup-only filters, private notes, and timed bids. Plain JS, no build step. Repo: https://github.com/bemor187/GavelHawk

Dev-mode install (Load unpacked). Not on the Chrome Web Store. MIT license. Not affiliated with GovDeals or Liquidity Services.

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

## Next up

A real low-stakes bid test only with Brian's OK, then proving background alerts. Web Store is not promised.

## Brag points

- Watchlist, true cost, and timed bids in a load-unpacked Chrome extension, aimed at cutting time on GovDeals.
- True cost includes premium, tax, and travel, not just the bid.

## Never claim

- That a real bid has been placed.
- That background outbid or saved-search alerts are proven.
- That it is on the Chrome Web Store.
- That automated bidding is definitely allowed. Tell people to check GovDeals' terms.
- Do not include Brian's home ZIP, or any other personal defaults, in a public post.

## Promo status

Public, but **do not post without Brian's OK.** Confirm first, every time, until he says it is fine to include in the daily rotation.
