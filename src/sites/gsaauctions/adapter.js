// GSA Auctions (US General Services Administration). Track only.
// URLs verified from live search results (2026-12-15): /auctions/preview/<id>.
// The site is a JavaScript app (a plain fetch gets an empty shell), so the
// content script reads the rendered page by labels.
GHGeneric.site({
  id: "gsaauctions", name: "GSA Auctions",
  host: /(^|\.)gsaauctions\.gov$/i,
  listing: /\/auctions\/(?:preview|details?)\/(\d+)/i,
  // Search: the search page takes no keyword in its address (checked 2026-12-16), so the
  // dashboard links to it instead of reading it.
  search: { url: null, home: "https://www.gsaauctions.gov/auctions/search" },
  sel: {
    // checked live 2026-12-16; the search page's class names carry build
    // hashes ("_dateValue_bah3i_1635"), so match on the stable part only
    location: "a.text-primary.text-semibold.text-no-wrap",   // "BATTLE CREEK, MI"
    resultEndsAt: "[class*='_dateValue_']",           // "Dec 16 12:00 PM CT"
    resultPrice: "[class*='_bidAmount_']",
    resultLocation: "[class*='_location_']"           // "BATTLE CREEK, MI 49037"
  },
  labels: { endsAt: [/close\s*date/i, /closing\s*time/i] },
  verified: "live",
  notes: "Read live 2026-12-16. Times show no year; the next such date is assumed."
});
