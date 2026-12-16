// LiveAuctioneers (arts, antiques, collectibles). Track only.
// URLs verified from live search results (2026-12-15): /item/<id>_<slug>.
GHGeneric.site({
  id: "liveauctioneers", name: "LiveAuctioneers",
  host: /(^|\.)liveauctioneers\.com$/i,
  listing: /\/item\/(\d+)/i,
  sel: {
    // checked live 2026-12-16: JSON-LD's end time is a midnight-UTC placeholder
    endsAt: "time"                                    // "Dec 17, 2026, 3:00 PM EST"
  },
  verified: "live",
  notes: "Read live 2026-12-16. Most sales are live events: the time is the sale start, and a lot closes when it comes up."
});
