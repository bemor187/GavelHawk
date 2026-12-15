// Municibid. Track only.
// URLs verified from live search results (2026-12-15):
//   /Listing/Details/<id>/<slug>  and  /listing/<id>/<slug>
// Labels seen on one live (ended) listing, 2026-12-15: "End Date" ->
// "Wednesday, January 24, 2024 10:17 AM ET", "Final price" -> "$3,800.00",
// "Buyer's Fee" -> "9%". Location shows city/state only ("Drexel Hill, PA US").
GHGeneric.site({
  id: "municibid", name: "Municibid",
  host: /(^|\.)municibid\.com$/i,
  listing: /\/listing\/(?:details\/)?(\d+)/i,
  labels: { endsAt: [/end\s*date/i] },
  verified: "labels",
  notes: "Labels checked on one live listing; bid box not looked at."
});
