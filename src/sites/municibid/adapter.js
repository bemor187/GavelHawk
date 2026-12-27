// Municibid. Track only.
// URLs verified from live search results (2026-12-15):
//   /Listing/Details/<id>/<slug>  and  /listing/<id>/<slug>
// Labels seen on one live (ended) listing, 2026-12-15: "End Date" ->
// "Wednesday, January 24, 2024 10:17 AM ET", "Final price" -> "$3,800.00",
// "Buyer's Fee" -> "9%". Location shows city/state only ("Drexel Hill, PA US").
GHGeneric.site({
  id: "municibid", name: "Municibid",
  bidTerms: "Track only. Municibid's Terms of Use ban automated access.",
  termsNote: "Pages you open only: its Terms of Use ban automated and non-browser access.",
  host: /(^|\.)municibid\.com$/i,
  listing: /\/listing\/(?:details\/)?(\d+)/i,
  // Search: its Terms of Use bar automated access and access other than a standard browser,
  // so only in a tab you can see, when you press Search. No background checks either.
  search: { url: "https://municibid.com/browse?search={q}", mode: "visible" },
  capabilities: { alerts: false },
  sel: {
    // browse/search rows, checked live 2026-12-16
    card: "article.listing-row",
    resultTitle: ".listing-row__title",
    resultLocation: ".listing-row__where span"        // "Hawley, PA" (the seller name follows)
  },
  labels: { endsAt: [/end\s*date/i] },
  verified: "live",
  notes: "Listing and browse pages read live 2026-12-16; bid box not looked at. Terms bar automated access: pages you open only."
});
