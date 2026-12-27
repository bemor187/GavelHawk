// HiBid, including auctioneer sites at <name>.hibid.com. Pages you open only
// (store build, 2026-12-27): its Terms of Use ban robots and automated access.
// URLs verified from live search results (2026-12-15): /lot/<id>/<slug>.
// HiBid is a JavaScript app: reads the rendered page by labels and JSON-LD.
GHGeneric.site({
  id: "hibid", name: "HiBid",
  bidTerms: "Bid on the site. HiBid's Terms of Use (updated November 22, 2022, section 7) ban scraping and any robot or other automated means to access the site.",
  termsNote: "Pages you open only: no background checks, no hidden tabs, Search opens the site in a tab you look at.",
  host: /(^|\.)hibid\.com$/i,
  listing: /\/lot\/(\d+)/i,
  // Search: terms bar automated access, so only in a tab you can see, when you press Search.
  search: { url: "https://hibid.com/lots?q={q}", mode: "visible" },
  capabilities: { alerts: false },
  sel: {
    // checked live 2026-12-16
    price: ".lot-high-bid",                           // "High Bid: 0.00 USD"
    endsAt: ".lot-time-left",                         // "Time Remaining: 1m 6s - Wednesday 07:27 AM"
    location: "app-city-state-zip-link",              // "Punta Gorda, FL 33950"
    card: ".lot-tile",
    resultTitle: ".app-auction-lot-card__title",
    resultPrice: ".app-auction-lot-card__amount",
    resultEndsAt: ".app-auction-lot-badge__value",    // "1m 2s"
    resultLocation: ".shipping-distance"              // "INDIANAPOLIS, IN"
  },
  verified: "live",
  notes: "Read live 2026-12-16. Many sales are live/webcast: the time shown may be the sale start, not a fixed close."
});
