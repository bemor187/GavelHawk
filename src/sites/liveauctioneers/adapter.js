// LiveAuctioneers (arts, antiques, collectibles). Track only.
// URLs verified from live search results (2026-12-15): /item/<id>_<slug>.
GHGeneric.site({
  id: "liveauctioneers", name: "LiveAuctioneers",
  bidTerms: "Track only. LiveAuctioneers' terms (section 8.3) ban robots and automated access for any purpose.",
  termsNote: "Pages you open only: its terms (8.3) ban robots and automated access.",
  host: /(^|\.)liveauctioneers\.com$/i,
  listing: /\/item\/(\d+)/i,
  // Search: its Terms (8.3) bar robots, scrapers and other automated access, so only in a tab
  // you can see, when you press Search. No background checks either.
  search: { url: "https://www.liveauctioneers.com/search/?keyword={q}", mode: "visible" },
  capabilities: { alerts: false },
  sel: {
    // checked live 2026-12-16: JSON-LD's end time is a midnight-UTC placeholder
    endsAt: "time"                                    // "Dec 17, 2026, 3:00 PM EST"
  },
  verified: "live",
  notes: "Read live 2026-12-16. Most sales are live events: the time is the sale start, and a lot closes when it comes up. Terms bar automated access: pages you open only."
});
