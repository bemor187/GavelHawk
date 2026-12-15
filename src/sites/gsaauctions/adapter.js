// GSA Auctions (US General Services Administration). Track only.
// URLs verified from live search results (2026-12-15): /auctions/preview/<id>.
// The site is a JavaScript app (a plain fetch gets an empty shell), so the
// content script reads the rendered page by labels.
GHGeneric.site({
  id: "gsaauctions", name: "GSA Auctions",
  host: /(^|\.)gsaauctions\.gov$/i,
  listing: /\/auctions\/(?:preview|details?)\/(\d+)/i,
  labels: { endsAt: [/close\s*date/i] },
  verified: "url-only"
});
