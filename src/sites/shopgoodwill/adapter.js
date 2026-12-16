// ShopGoodwill. Track only.
// URLs verified from live search results (2026-12-15): /item/<id>.
GHGeneric.site({
  id: "shopgoodwill", name: "ShopGoodwill",
  host: /(^|\.)shopgoodwill\.com$/i,
  listing: /\/item\/(\d+)/i,
  verified: "url-only"
});
