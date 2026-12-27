// GSA Auctions (US General Services Administration). Bid now, at a set time and
// seconds before close (M9): its Terms and Conditions (read 2026-12-21) say
// nothing against bidding tools. Lots extend when bids come in late.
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
  // Logged out (read live 2026-12-21) a lot shows only a "Place Bid" button
  // (class usa-button); the amount box appears after it, signed in. Its
  // markup hasn't been seen, so the box is found by its label and type, and
  // a confirm step is clicked if one appears. Not run signed in yet.
  bid: {
    opener: "button.usa-button",
    openerText: /^\s*place\s*bid\s*$/i,
    input: "[role=dialog] input[type=number], [role=dialog] input[inputmode=decimal], .usa-modal input[type=text], input[name*=bid i], input[id*=bid i]",
    button: "[role=dialog] button[type=submit], .usa-modal button[type=submit], .usa-modal .usa-button:not(.usa-button--outline)",
    confirmRequired: false
  },
  capabilities: { alerts: true, bid: "unverified", at: true, snipe: true, agent: true },
  bidTerms: "Bid now, at a set time or seconds before close. GSA Auctions' Terms and Conditions (read 2026-12-21) say nothing against bidding tools. A late bid can extend the lot.",
  termsNote: "Full features: background checks, alerts and timed bids. Its terms (read 2026-12-21) have no clause against bidding tools.",
  verified: "live",
  notes: "Read live 2026-12-16. Times show no year; the next such date is assumed. Bid box not seen signed in."
});
