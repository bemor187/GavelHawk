// Proxibid. Track only.
// URLs verified from live search results (2026-12-15):
//   /lotinformation/<id>/<slug>, /<slug>/lotInformation/<id>, old /asp/LotDetail.asp?...lid=<id>
GHGeneric.site({
  id: "proxibid", name: "Proxibid",
  host: /(^|\.)proxibid\.com$/i,
  listing: /\/lotinformation\/(\d+)|LotDetail\.asp\?[^#]*?\blid=(\d+)/i,
  verified: "live",
  notes: "Read live 2026-12-16 (labels). Live/webcast lots end when the sale reaches them; the time shown is the sale start."
});
