// uShip sponsor slot on GavelHawk's own pages (M10.6): the dashboard (every
// tab) and the popup. Static text and one link packed in the extension: no ad
// scripts, nothing loaded from elsewhere, nothing sent anywhere until you click.
// Shown only when a uShip tracking link is set in Settings and "Show uShip
// shipping-quote links" is on; labelled as an affiliate link.
// Needs src/shared/cost.js (GH) loaded first. Plain script.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  function html(link) {
    return `<span class="gh-sp-tag">Sponsored</span> Won something you can't haul home?
      <a href="${esc(link)}" target="_blank" rel="noopener sponsored">Get a shipping quote on uShip</a>
      <span class="gh-sp-note">Affiliate link: GavelHawk may earn a commission. Hide it in Settings.</span>`;
  }
  async function render() {
    const el = document.querySelector("#gh-sponsor");
    if (!el || !globalThis.GH) return;
    const link = GH.shipQuoteLink(await GH.getSettings());
    if (link) el.removeAttribute("hidden"); else el.setAttribute("hidden", "");
    el.innerHTML = link ? html(link) : "";
  }
  render();
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch.settings) render(); });
  globalThis.GHSponsor = { render, html };
})();
