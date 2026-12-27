// AllSurplus (Liquidity Services, same platform as GovDeals). Pages you open
// only (store build, 2026-12-27): its User Agreement bans robots (sec 2) and
// recording or storing listing data (App. D sec 3), so it starts off.
// URLs verified from live search results (2026-12-15): /asset/<account>/<asset>,
// with or without /en/. Selectors copied from the GovDeals adapter because the
// two sites share a platform: UNVERIFIED on AllSurplus. If they miss, the kit
// falls back to JSON-LD and label text.
GHGeneric.site({
  id: "allsurplus", name: "AllSurplus",
  bidTerms: "Bid on the site. The Liquidity Services User Agreement (effective April 1, 2021), which covers AllSurplus and GovDeals, bans spiders, crawlers, robots or similar means (section 2) and recording or storing listing data (Appendix D, section 3).",
  termsNote: "Off until you turn it on: its user agreement bans robots and storing its listing data. When on, GavelHawk only helps on pages you open.",
  host: /(^|\.)allsurplus\.com$/i,
  listing: /\/asset\/(\d+)\/(\d+)/i,
  // Search: terms bar robots, so only in a tab you can see, when you press Search.
  search: { url: "https://www.allsurplus.com/en/search?kWord={q}", mode: "visible" },
  capabilities: { alerts: false },
  sel: {
    title: "h1.product-title", price: "#currentBid", endsAt: ".product-details app-ux-timer",
    location: "#lnkAssetDetailLocation", address: "#seller_information a[href*='maps.google']",
    premium: "#lblBuyerPremium",
    resultTitle: "a.link-click", resultPrice: "[name=pAssetCurrentBid], p.card-amount",
    resultLocation: "[name=pAssetLocation], p.card-grey", resultEndsAt: "app-ux-timer"
  },
  verified: "live",
  notes: "Same company as GovDeals; the shared selectors read listing and results pages live 2026-12-16."
});
