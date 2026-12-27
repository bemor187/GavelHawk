// eBay auctions. Track only, and NO background checks: eBay's User Agreement
// bars automated access (robots, scrapers), so GavelHawk only reads eBay pages
// the user opens. Watch, notes, true cost and distance work on those pages.
// URLs verified from live search results (2026-12-15): /itm/<id> and /itm/<slug>/<id>.
GHGeneric.site({
  id: "ebay", name: "eBay",
  bidTerms: "Track only. eBay's User Agreement bans robots and other automated access.",
  termsNote: "Pages you open only: its User Agreement bans robots and other automated access.",
  host: /(^|\.)ebay\.(com|ca|co\.uk|com\.au)$/i,
  listing: /\/itm\/(?:[^/?#]+\/)?(\d{9,})/i,
  // Search: terms bar automated access, so only in a tab you can see, when you press Search.
  search: { url: "https://www.ebay.com/sch/i.html?_nkw={q}&LH_Auction=1", mode: "visible" },
  sel: {
    // search results, checked live 2026-12-16 (older and newer card markup)
    card: "li.su-item-card, li.s-item, li.s-card",
    resultTitle: ".su-item-card__title, .s-item__title, .s-card__title",
    resultPrice: ".su-styled-text.primary.bold, .s-item__price, .s-card__price",
    resultEndsAt: ".s-card__time-left, .s-item__time-left"
  },
  labels: { location: [/located\s*in/i], endsAt: [/time\s*left/i] },
  capabilities: { alerts: false },
  verified: "live",
  notes: "Read live 2026-12-16. eBay's terms bar automated access: pages you open only, no background refresh."
});
