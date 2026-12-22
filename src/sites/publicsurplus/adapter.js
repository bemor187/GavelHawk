// Public Surplus. Bid now only (M9): its Buyer Agreement (section 1.5(v))
// bans robots that "monitor or copy our web pages", so no timed bids, which
// would have to watch the page until the time comes.
// URLs verified from live search results (2026-12-15):
//   www. or m.publicsurplus.com/sms/<org,state>/auction/view?auc=<id>  (org part optional)
// Page layout not seen (the site refused our fetch): reads by labels and JSON-LD.
GHGeneric.site({
  id: "publicsurplus", name: "Public Surplus",
  host: /(^|\.)publicsurplus\.com$/i,
  listing: /\/auction\/view\?(?:[^#]*&)?auc=(\d+)/i,
  // Search: results are in the page HTML (checked 2026-12-16); robots.txt allows it.
  search: { url: "https://www.publicsurplus.com/sms/browse/search?posting=y&keyWord={q}", mode: "fetch" },
  sel: {
    // checked live 2026-12-16
    title: ".nav-sub-head .text-wrap",                // "Auction #4146013 - 2012 Dodge Avenger 4 Door"
    endsAt: ".auction-time_left"                      // "Time Left: 12 days 5 hours"
  },
  // Bid box read live 2026-12-21 (logged out): form "theform" posts to
  // /sms/<auc>/bid/verify, a review page that holds the final confirm. That
  // page needs a sign-in and hasn't been seen: its confirm is found by label
  // and only pressed when the page shows the amount GavelHawk typed.
  bid: {
    input: "#maxBidAmount",                           // "Your proxy bid: $"
    button: "#sendOfferButton",                       // "Submit" (input type=button)
    flow: "nextpage",
    verifyPage: /publicsurplus\.com\/sms\/\d+\/bid\/verify/i
  },
  capabilities: { bid: "unverified", at: false, snipe: false },
  bidTerms: "Bid now only. Public Surplus's Buyer Agreement bans robots that monitor its pages, so GavelHawk offers no timed bids there.",
  verified: "live",
  notes: "Read live 2026-12-16. Buyer's premium is read from the terms text. Bid box read live 2026-12-21 (logged out); review page not seen."
});
