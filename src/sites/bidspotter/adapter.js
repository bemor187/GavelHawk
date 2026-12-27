// BidSpotter (industrial auctions). Bid now only (M9): its Bidder Terms ban
// sniping, manual or automated, so no set-time or seconds-before-close bids.
// Pages you open only (store build, 2026-12-27): terms 3.3.6 ban building a
// database by systematic downloading or spidering, so no background checks.
// URLs verified from live search results (2026-12-15):
//   /en-us/auction-catalogues/<house>/catalogue-id-<cat>/lot-<uuid>
GHGeneric.site({
  id: "bidspotter", name: "BidSpotter",
  host: /(^|\.)bidspotter\.(com|co\.uk)$/i,
  listing: /\/lot-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
  // Search: only in a tab you can see, when you press Search (terms 3.3.6, above).
  search: { url: "https://www.bidspotter.com/en-us/search-results?searchTerm={q}", mode: "visible" },
  sel: {
    // catalogue grid, checked live 2026-12-16
    card: "article.item",
    resultTitle: ".lot-title",
    resultPrice: "li.current-price",                  // "Current bid 310 USD"
    resultEndsAt: ".countdown"                        // "Ends in 2h 31m"
  },
  // Bid box read live 2026-12-21 on a timed lot, logged out: amount box, Place Bid,
  // then a Confirm button in a modal. Not yet run signed in (owner turns it on).
  bid: {
    input: "#timedBidAmount",                         // placeholder "Enter your maximum bid"
    button: "#timedBidButton",                        // "Place Bid" (an <a>)
    confirm: "#timedBidConfirmationButton",           // "Confirm", in a modal; never #buyItNow*
    confirmRequired: true
  },
  capabilities: { alerts: false, bid: "unverified", at: false, snipe: false },
  bidTerms: "Bid now only. BidSpotter's Bidder Terms (updated June 24, 2024, 3.4.1) ban sniping, manual or automated, so GavelHawk offers no timed bids there.",
  termsNote: "Bid now only, a bid you start. No background checks: its terms ban systematic downloading or spidering.",
  verified: "live",
  notes: "Read live 2026-12-16 (labels on the lot page). Bid box read live 2026-12-21 (logged out)."
});
