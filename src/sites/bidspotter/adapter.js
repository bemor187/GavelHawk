// BidSpotter (industrial auctions). Track only.
// URLs verified from live search results (2026-12-15):
//   /en-us/auction-catalogues/<house>/catalogue-id-<cat>/lot-<uuid>
GHGeneric.site({
  id: "bidspotter", name: "BidSpotter",
  host: /(^|\.)bidspotter\.(com|co\.uk)$/i,
  listing: /\/lot-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i,
  verified: "url-only"
});
