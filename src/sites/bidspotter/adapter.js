// BidSpotter (industrial auctions). Bid now only (M9): its Bidder Terms ban
// sniping, manual or automated, so no set-time or seconds-before-close bids.
// URLs verified from live search results (2026-12-15):
//   /en-us/auction-catalogues/<house>/catalogue-id-<cat>/lot-<uuid>
GHGeneric.site({
  id: "bidspotter", name: "BidSpotter",
  host: /(^|\.)bidspotter\.(com|co\.uk)$/i,
  listing: /\/lot-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
  // Search: the page HTML lists lots but fills price and close time with JavaScript
  // (checked 2026-12-17), so results are read in a hidden tab. robots.txt allows search-results.
  search: { url: "https://www.bidspotter.com/en-us/search-results?searchTerm={q}", mode: "tab" },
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
  capabilities: { bid: "unverified", at: false, snipe: false },
  bidTerms: "Bid now only. BidSpotter's Bidder Terms (updated June 24, 2024) ban sniping, manual or automated, so GavelHawk offers no timed bids there.",
  verified: "live",
  notes: "Read live 2026-12-16 (labels on the lot page). Bid box read live 2026-12-21 (logged out)."
});
