// ShopGoodwill. Track only.
// URLs verified from live search results (2026-12-15): /item/<id>.
GHGeneric.site({
  id: "shopgoodwill", name: "ShopGoodwill",
  bidTerms: "Track only. ShopGoodwill's Terms of Use (updated January 22, 2025) ban any browser extension or other automated means it hasn't authorized.",
  host: /(^|\.)shopgoodwill\.com$/i,
  listing: /\/item\/(\d+)/i,
  // Search: JavaScript app (no results in the page HTML, checked 2026-12-16): hidden tab.
  // The site only shows results with its full set of search options in the address.
  search: { url: "https://shopgoodwill.com/categories/listing?st={q}&sg=&c=&s=&lp=0&hp=999999&sbn=&spo=false&snpo=false&socs=false&sd=false&sca=false&cadb=7&scs=false&sis=false&col=1&p=1&ps=40&desc=false&ss=0&UseBuyerPrefs=true&sus=false&cln=1&catIds=&pn=&wc=false&mci=false&hmt=false&layout=grid&ihp=true", mode: "tab" },
  verified: "url-only"
});
