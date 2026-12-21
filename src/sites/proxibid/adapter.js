// Proxibid. Track only.
// URLs verified from live search results (2026-12-15):
//   /lotinformation/<id>/<slug>, /<slug>/lotInformation/<id>, old /asp/LotDetail.asp?...lid=<id>
GHGeneric.site({
  id: "proxibid", name: "Proxibid",
  bidTerms: "Track only. Proxibid's Unified User Agreement (December 2024) bans spiders, bots or similar devices without Proxibid's consent.",
  host: /(^|\.)proxibid\.com$/i,
  listing: /\/lotinformation\/(\d+)|LotDetail\.asp\?[^#]*?\blid=(\d+)/i,
  // Search: JavaScript app (no results in the page HTML, checked 2026-12-16): hidden tab.
  search: { url: "https://www.proxibid.com/asp/SearchAdvanced_i.asp?searchTerm={q}&category=all+categories", mode: "tab" },
  verified: "live",
  notes: "Read live 2026-12-16 (labels). Live/webcast lots end when the sale reaches them; the time shown is the sale start."
});
