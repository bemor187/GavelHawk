// Offscreen parser (M8 cross-site search). The background worker fetches a
// site's search page with no cookies and sends the HTML here; we parse it
// with DOMParser (scripts in it never run), add a <base> so relative links
// point at the site, and hand back the adapter's parseResults() rows.
"use strict";
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.target !== "offscreen") return false;   // not ours: let others answer
  if (msg.type === "parseResults") {
    try {
      const site = GHSites.byId(msg.site);
      if (!site || !site.parseResults) return reply({ error: "no parser for " + msg.site }), false;
      const doc = new DOMParser().parseFromString(String(msg.html || ""), "text/html");
      const base = doc.createElement("base");
      base.href = msg.url;
      doc.head.prepend(base);
      const rows = site.parseResults(doc).map(({ card, ...r }) => r);   // DOM nodes can't be sent
      reply({ results: rows });
    } catch (e) {
      reply({ error: String(e && e.message || e) });
    }
  }
  return false;
});
