// Public Surplus. Track only.
// URLs verified from live search results (2026-12-15):
//   www. or m.publicsurplus.com/sms/<org,state>/auction/view?auc=<id>  (org part optional)
// Page layout not seen (the site refused our fetch): reads by labels and JSON-LD.
GHGeneric.site({
  id: "publicsurplus", name: "Public Surplus",
  host: /(^|\.)publicsurplus\.com$/i,
  listing: /\/auction\/view\?(?:[^#]*&)?auc=(\d+)/i,
  verified: "url-only"
});
