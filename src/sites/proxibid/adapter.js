// Proxibid. Pages you open only (store build, 2026-12-27): its user
// agreement bans spiders, bots and similar devices.
// URLs verified from live search results (2026-12-15):
//   /lotinformation/<id>/<slug>, /<slug>/lotInformation/<id>, old /asp/LotDetail.asp?...lid=<id>
GHGeneric.site({
  id: "proxibid", name: "Proxibid",
  bidTerms: "Bid on the site. Proxibid's Unified User Agreement (December 2024, 10(h)) bans spiders, bots or similar devices without Proxibid's consent.",
  termsNote: "Pages you open only: no background checks, no hidden tabs, Search opens the site in a tab you look at.",
  host: /(^|\.)proxibid\.com$/i,
  listing: /\/lotinformation\/(\d+)|LotDetail\.asp\?[^#]*?\blid=(\d+)/i,
  // Search: terms bar bots, so only in a tab you can see, when you press Search.
  search: { url: "https://www.proxibid.com/asp/SearchAdvanced_i.asp?searchTerm={q}&category=all+categories", mode: "visible" },
  capabilities: { alerts: false },
  verified: "live",
  notes: "Read live 2026-12-16 (labels). Live/webcast lots end when the sale reaches them; the time shown is the sale start."
});
