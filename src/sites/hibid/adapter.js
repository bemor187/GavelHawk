// HiBid, including auctioneer sites at <name>.hibid.com. Track only.
// URLs verified from live search results (2026-12-15): /lot/<id>/<slug>.
// HiBid is a JavaScript app: reads the rendered page by labels and JSON-LD.
GHGeneric.site({
  id: "hibid", name: "HiBid",
  host: /(^|\.)hibid\.com$/i,
  listing: /\/lot\/(\d+)/i,
  verified: "url-only",
  notes: "Many sales are live/webcast: the time shown may be the sale start, not a fixed close."
});
