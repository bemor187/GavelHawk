// LiveAuctioneers (arts, antiques, collectibles). Track only.
// URLs verified from live search results (2026-12-15): /item/<id>_<slug>.
GHGeneric.site({
  id: "liveauctioneers", name: "LiveAuctioneers",
  host: /(^|\.)liveauctioneers\.com$/i,
  listing: /\/item\/(\d+)/i,
  verified: "url-only",
  notes: "Most sales are live events: a lot closes when it comes up, not at a fixed time."
});
