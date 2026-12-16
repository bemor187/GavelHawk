// Public Surplus. Track only.
// URLs verified from live search results (2026-12-15):
//   www. or m.publicsurplus.com/sms/<org,state>/auction/view?auc=<id>  (org part optional)
// Page layout not seen (the site refused our fetch): reads by labels and JSON-LD.
GHGeneric.site({
  id: "publicsurplus", name: "Public Surplus",
  host: /(^|\.)publicsurplus\.com$/i,
  listing: /\/auction\/view\?(?:[^#]*&)?auc=(\d+)/i,
  sel: {
    // checked live 2026-12-16
    title: ".nav-sub-head .text-wrap",                // "Auction #4146013 - 2012 Dodge Avenger 4 Door"
    endsAt: ".auction-time_left"                      // "Time Left: 12 days 5 hours"
  },
  verified: "live",
  notes: "Read live 2026-12-16. Buyer's premium is read from the terms text."
});
