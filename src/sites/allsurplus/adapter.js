// AllSurplus (Liquidity Services, same platform as GovDeals). Track only.
// URLs verified from live search results (2026-12-15): /asset/<account>/<asset>,
// with or without /en/. Selectors copied from the GovDeals adapter because the
// two sites share a platform: UNVERIFIED on AllSurplus. If they miss, the kit
// falls back to JSON-LD and label text.
GHGeneric.site({
  id: "allsurplus", name: "AllSurplus",
  bidTerms: "Track only. The Liquidity Services User Agreement (effective April 1, 2021), which covers AllSurplus and GovDeals, says no user may use spiders, crawlers, robots or any other similar means to access the site.",
  host: /(^|\.)allsurplus\.com$/i,
  listing: /\/asset\/(\d+)\/(\d+)/i,
  // Search: JavaScript app (no results in the page HTML, checked 2026-12-16): hidden tab.
  search: { url: "https://www.allsurplus.com/en/search?kWord={q}", mode: "tab" },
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
