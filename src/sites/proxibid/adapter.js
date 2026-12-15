// Proxibid. Track only.
// URLs verified from live search results (2026-12-15):
//   /lotinformation/<id>/<slug>, /<slug>/lotInformation/<id>, old /asp/LotDetail.asp?...lid=<id>
GHGeneric.site({
  id: "proxibid", name: "Proxibid",
  host: /(^|\.)proxibid\.com$/i,
  listing: /\/lotinformation\/(\d+)|LotDetail\.asp\?[^#]*?\blid=(\d+)/i,
  verified: "url-only"
});
