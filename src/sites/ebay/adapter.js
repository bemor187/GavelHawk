// eBay auctions. Track only, and NO background checks: eBay's User Agreement
// bars automated access (robots, scrapers), so GavelHawk only reads eBay pages
// the user opens. Watch, notes, true cost and distance work on those pages.
// URLs verified from live search results (2026-12-15): /itm/<id> and /itm/<slug>/<id>.
GHGeneric.site({
  id: "ebay", name: "eBay",
  host: /(^|\.)ebay\.(com|ca|co\.uk|com\.au)$/i,
  listing: /\/itm\/(?:[^/?#]+\/)?(\d{9,})/i,
  labels: { location: [/located\s*in/i], endsAt: [/time\s*left/i] },
  capabilities: { alerts: false },
  verified: "url-only",
  notes: "eBay's terms bar automated access: pages you open only, no background refresh."
});
