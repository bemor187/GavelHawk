// Runs on every supported auction site page: adds the GavelHawk panel to
// listings, cost/distance badges and filters to search results, and does the
// scraping and bid clicks that the background worker asks for. Knows nothing
// about any site's layout: everything goes through the site's adapter
// (src/sites/<site>/adapter.js).
(function () {
  const site = GHSites.forUrl(location.href);
  if (!site) return;
  const { parseListing, parseResults, findBidControls, findConfirm } = site;
  const autoBidOn = () => (site.autoBidOn ? site.autoBidOn() : null);
  const { getSettings, trueCost, money, timeLeft, milesBetween } = GH;
  const listingKey = (url) => site.listingKey(url) || String(url).split("?")[0];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isListing = () => site.isListingUrl(location.href);

  async function waitFor(fn, ms = 15000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(400); }
    return fn();
  }

  // Track-only sites (no tested bid flow yet) never get a bid click.
  const canBid = !!site.capabilities?.bid;
  const trackOnly = { ok: false, error: `GavelHawk tracks ${site.name} but doesn't bid there yet.` };

  // ---------- requests from the background worker ----------
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!canBid && ["placeBid", "checkBid", "armSnipe"].includes(msg.type)) { reply(trackOnly); return false; }
    if (msg.type === "scrapeListing") {
      waitFor(() => { const d = parseListing(); return d.price != null ? d : null; })
        .then((d) => reply(d || parseListing()));
      return true;
    }
    if (msg.type === "scrapeResults") {
      waitFor(() => { const r = parseResults(); return r.length ? r : null; })
        .then((r) => reply((r || []).map(({ card, ...rest }) => rest)));
      return true;
    }
    if (msg.type === "placeBid") { placeBid(msg.amount).then(reply); return true; }
    if (msg.type === "checkBid") {   // dry run: report what's there, click nothing
      waitFor(() => { const x = findBidControls(); return x.input && x.button ? x : null; }, 8000)
        .then((x) => reply({ input: !!x?.input, button: !!x?.button }));
      return true;
    }
    if (msg.type === "getEnd") { getEnd().then(reply); return true; }
    if (msg.type === "readAccount") {   // read only: the user's own My Bids / Won / Lost page
      reply(site.readAccountPages ? { site: site.id, items: site.readAccountPages(msg.kind) } : { site: site.id, items: [], error: "not supported" });
      return false;
    }
    if (msg.type === "armSnipe") { reply({ ok: true }); armSnipe(msg); return false; }
  });

  // Type the amount and click Bid Now, then wait for the Accept Bid step.
  async function stageBid(amount, waitMs = 8000) {
    const c = await waitFor(() => { const x = findBidControls(); return x.input && x.button ? x : null; }, waitMs);
    if (!c) return { error: "Bid box or button not found. Are you signed in? (selectors: bidInput/bidButton)" };
    // Set the value the way a framework-driven page (Angular/React) will notice.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    c.input.focus();
    setter.call(c.input, String(amount));
    c.input.dispatchEvent(new Event("input", { bubbles: true }));
    c.input.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(150);
    c.button.click();
    const confirm = await waitFor(findConfirm, waitMs);
    if (!confirm) return { error: "Clicked Bid Now but no Accept Bid step appeared. Bid NOT confirmed; check the tab." };
    return { confirm };
  }

  async function placeBid(amount) {
    const st = await stageBid(amount);
    if (st.error) return { ok: false, error: st.error };
    const autoBid = autoBidOn();
    ownClick(st.confirm);
    await sleep(2000);
    return { ok: true, confirmed: true, autoBid };
  }

  // ---------- bids placed by hand (M3.2) ----------
  // GavelHawk's own clicks are recorded by the background; skip them here.
  let ownClicking = false;
  function ownClick(el) { ownClicking = true; try { el.click(); } finally { ownClicking = false; } }
  document.addEventListener("click", (e) => {
    if (ownClicking || !site.isBidConfirm || !site.isBidConfirm(e.target) || !isListing()) return;
    const amount = site.bidAmount && site.bidAmount();
    if (!(amount > 0)) return;
    const d = parseListing();
    chrome.runtime.sendMessage({ type: "recordBid", item: d, amount, autoBid: autoBidOn() }).catch(() => {});
  }, true);

  // ---------- exact close time ----------
  // pagehook.js forwards GovDeals' own bid-box and server-clock responses.
  const apiData = { endsAt: null, key: null, skew: 0, haveClock: false };   // skew = server clock - PC clock
  // The single-page app keeps this script alive across listings, so only use
  // an end time that belongs to the listing now on screen.
  const api = {
    get endsAt() { return apiData.key && apiData.key === listingKey(location.href) ? apiData.endsAt : null; },
    get skew() { return apiData.skew; },
    get haveClock() { return apiData.haveClock; }
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data.__gavelhawk) return;
    const r = site.readApi ? site.readApi(e.data.url, e.data.body) : null;
    if (!r) return;
    if (r.endsAt) { apiData.endsAt = r.endsAt; apiData.key = r.key; }
    if (r.serverNow) { apiData.skew = r.serverNow - (e.data.sentAt + e.data.recvAt) / 2; apiData.haveClock = true; }
  });
  window.postMessage({ __gavelhawkReplay: 1 }, location.origin);

  // Close time on the server's clock. The page text only shows minutes and
  // follows auto-extensions live; the API value has seconds but is from page
  // load. Use the API value unless the page has moved on (an extension), then
  // the page's minute plus the API's seconds.
  function closeServer() {
    const dom = parseListing().endsAt;
    if (api.endsAt && (dom == null || Math.abs(api.endsAt - dom) < 60000)) return api.endsAt;
    if (dom != null) return dom + (api.endsAt ? ((api.endsAt % 60000) + 60000) % 60000 : 0);
    return null;
  }
  const closeLocal = () => { const s = closeServer(); return s == null ? null : s - api.skew; };

  async function getEnd() {
    await waitFor(() => api.endsAt && api.haveClock, 8000);
    const d = parseListing();
    return { endsAt: closeServer(), exact: !!api.endsAt, clockSkewMs: api.haveClock ? Math.round(api.skew) : null,
      title: d.title, url: d.url };
  }

  // ---------- bid N seconds before close ----------
  // The background opens this tab ~75 s before close and sends armSnipe. We
  // keep a port open and report the close time (PC clock) every 2 s; the
  // background, whose timers aren't throttled like a hidden tab's, tells us
  // when to stage (amount typed, Bid Now clicked) and when to fire (Accept Bid).
  const armed = new Set();   // bid ids armed in this tab
  async function armSnipe({ bidId, amount, dryRun }) {
    if (armed.has(bidId)) return;     // a retried armSnipe message
    armed.add(bidId);
    await waitFor(() => api.endsAt && api.haveClock, 10000);
    let staged = null, finished = false, port = null, iv = null, retries = 0;
    const report = () => { try { port.postMessage({ endLocal: closeLocal(), exact: !!api.endsAt, skew: api.skew }); } catch {} };
    // The port also wakes the background worker. If the worker is stopped
    // (Chrome can stop it at any time), the port drops; reconnect so the
    // worker restarts and resumes this bid from storage.
    const connect = () => {
      port = chrome.runtime.connect({ name: "snipe" });
      port.postMessage({ hello: bidId, staged: !!staged });
      port.onMessage.addListener(onMsg);
      port.onDisconnect.addListener(() => {
        clearInterval(iv);
        if (finished || ++retries > 20) return;
        setTimeout(() => { if (!finished) { connect(); report(); iv = setInterval(report, 2000); } }, 200);
      });
    };
    const onMsg = async (m) => {
      if (m.gone) { finished = true; clearInterval(iv); return; }
      if (m.stage) {
        if (dryRun) { port.postMessage({ staged: true, dry: true }); return; }
        const st = await stageBid(amount, 4000);
        staged = st.confirm || null;
        port.postMessage({ staged: !!staged, error: st.error });
      }
      if (m.fire && !finished) {
        finished = true;   // fire once, never reconnect after this
        const t = Date.now(), endAt = closeLocal();
        let result;
        if (dryRun) {
          result = { ok: true, dry: true };
        } else {
          let confirm = findConfirm();
          if (!confirm) { const st = await stageBid(amount, 3000); confirm = st.confirm; if (!confirm) result = { ok: false, error: st.error }; }
          if (confirm) { const autoBid = autoBidOn(); ownClick(confirm); result = { ok: true, autoBid }; }
        }
        const firedBeforeEndMs = endAt == null ? null : Math.round(endAt - t);
        clearInterval(iv);
        if (!dryRun && result.ok) await sleep(2500);
        port.postMessage({ done: true, ...result, firedBeforeEndMs, highBidder: parseListing().highBidder });
      }
    };
    connect();
    report();
    iv = setInterval(report, 2000);
  }

  // ---------- listing page panel ----------
  async function renderPanel() {
    document.getElementById("gh-panel")?.remove();
    const s = await getSettings();
    const d = await waitFor(() => { const x = parseListing(); return x.price != null ? x : null; }, 10000) || parseListing();
    const key = listingKey(d.url);
    // Records live in the extension's IndexedDB, which only the background can reach.
    const rec = (await chrome.runtime.sendMessage({ type: "getRecords", urls: [d.url] }).catch(() => ({})))?.[d.url] || null;
    const where = d.zip || d.location;
    const miles = where ? await milesBetween(s.homeZip, where) : null;
    // Use the listing's own buyer's premium when the page shows one.
    const sc = d.premiumPct != null ? { ...s, buyerPremiumPct: d.premiumPct } : s;
    const c = trueCost(d.price || 0, sc);

    const el = document.createElement("div");
    el.id = "gh-panel";
    el.innerHTML = `
      <div class="gh-head"><b>GavelHawk</b><button class="gh-x" title="Collapse">–</button></div>
      <div class="gh-body">
        <div class="gh-total">${money(c.total)} <span>true cost</span></div>
        <div class="gh-rows">
          <div>Bid</div><div>${money(c.price)}</div>
          <div>Premium ${sc.buyerPremiumPct}%</div><div>${money(c.premium)}</div>
          <div>Tax ${s.salesTaxPct}%</div><div>${money(c.tax)}</div>
          <div>Distance</div><div>${miles == null ? "—" : miles + " mi"}</div>
          <div>Time left</div><div>${timeLeft(d.endsAt)}</div>
        </div>
        ${miles != null && miles > s.maxMiles ? `<div class="gh-warn">Past your ${s.maxMiles} mi limit</div>` : ""}
        <div class="gh-line">
          <input class="gh-mybid" type="number" min="0" step="1" placeholder="My bid / max $" value="${rec?.myMaxBid ?? ""}">
          <button class="gh-watch">${rec?.watched ? "Watching ✓" : "Watch"}</button>
        </div>
        <textarea class="gh-note" placeholder="Private note, e.g. rust on frame, max $800">${(rec?.notes || "").replace(/</g, "&lt;")}</textarea>
      </div>`;
    document.body.appendChild(el);

    el.querySelector(".gh-x").onclick = () => el.classList.toggle("gh-min");
    el.querySelector(".gh-watch").onclick = async (e) => {
      const myBid = parseFloat(el.querySelector(".gh-mybid").value) || null;
      const res = await chrome.runtime.sendMessage({ type: "toggleWatch", item: { ...d, key, miles, myBid } });
      e.target.textContent = res.watching ? "Watching ✓" : "Watch";
    };
    el.querySelector(".gh-mybid").onchange = async (e) => {
      await chrome.runtime.sendMessage({ type: "setMyBid", item: d, myBid: parseFloat(e.target.value) || null });
    };
    let t;
    el.querySelector(".gh-note").oninput = (e) => {
      clearTimeout(t);
      t = setTimeout(async () => {
        await chrome.runtime.sendMessage({ type: "setNote", item: d, text: e.target.value.trim() });
      }, 500);
    };
  }

  // ---------- search results: badges + filters ----------
  async function decorateResults() {
    const items = parseResults();
    if (!items.length) return;
    const s = await getSettings();
    const recs = (await chrome.runtime.sendMessage({ type: "getRecords", urls: items.map((i) => i.url) }).catch(() => ({}))) || {};
    ensureToolbar(s);
    let hidden = 0;
    for (const it of items) {
      const key = listingKey(it.url);
      const where = it.zip || it.location;
      const miles = where ? await milesBetween(s.homeZip, where) : null;
      const c = trueCost(it.price || 0, s);
      let badge = it.card.querySelector(".gh-badge");
      if (!badge) { badge = document.createElement("div"); badge.className = "gh-badge"; it.card.prepend(badge); }
      const html = `${it.price != null ? money(c.total) + " true" : ""}${miles != null ? ` · ${miles} mi` : ""}` +
        `${recs[it.url]?.watched ? " · ★" : ""}${recs[it.url]?.notes ? ` · 📝 ${recs[it.url].notes.slice(0, 40).replace(/</g, "&lt;")}` : ""}`;
      // Only touch the DOM when something changed, so our own edits don't
      // retrigger the page observer in a loop.
      if (badge.innerHTML !== html) badge.innerHTML = html;
      const tooFar = s.hideTooFar && miles != null && miles > s.maxMiles;
      const pickup = s.hidePickupOnly && it.pickupOnly;
      const hide = tooFar || pickup;
      it.card.classList.toggle("gh-hidden", hide);
      if (hide) hidden++;
    }
    const n = document.getElementById("gh-hidden-count");
    const label = hidden ? `${hidden} hidden` : "";
    if (n && n.textContent !== label) n.textContent = label;
  }

  function ensureToolbar(s) {
    if (document.getElementById("gh-bar")) return;
    const bar = document.createElement("div");
    bar.id = "gh-bar";
    bar.innerHTML = `<b>GavelHawk</b>
      <label><input type="checkbox" data-k="hideTooFar" ${s.hideTooFar ? "checked" : ""}> Hide over ${s.maxMiles} mi</label>
      <label><input type="checkbox" data-k="hidePickupOnly" ${s.hidePickupOnly ? "checked" : ""}> Hide pickup-only</label>
      <span id="gh-hidden-count"></span>
      ${site.capabilities?.alerts ? `<button id="gh-save-search">Save this search</button>` : ""}`;
    document.body.appendChild(bar);
    bar.querySelectorAll("input[data-k]").forEach((cb) => (cb.onchange = async () => {
      const cur = await getSettings();
      await chrome.storage.local.set({ settings: { ...cur, [cb.dataset.k]: cb.checked } });
      decorateResults();
    }));
    const saveBtn = bar.querySelector("#gh-save-search");
    if (saveBtn) saveBtn.onclick = async () => {
      const name = prompt("Name this search (e.g. Pickups under $5k):", document.title.slice(0, 40));
      if (!name) return;
      const max = parseFloat(prompt("Alert only under this price? (leave blank for any)", "")) || null;
      await chrome.runtime.sendMessage({ type: "saveSearch", search: { name, url: location.href, maxPrice: max } });
      alert("Saved. You'll get a notification when new listings show up.");
    };
  }

  // ---------- page routing (GovDeals is a single-page app) ----------
  let lastUrl = "", timer;
  function route() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      document.getElementById("gh-panel")?.remove();
      document.getElementById("gh-bar")?.remove();
      if (isListing()) renderPanel();
    }
    if (!isListing()) { clearTimeout(timer); timer = setTimeout(decorateResults, 600); }
  }
  // Skip UI in tabs the background opened just to read data, and on sites
  // that are off in Settings > Your auction sites (it shows up as soon as
  // the site is turned on). The background can still ask this page for data.
  let started = false;
  function start() {
    if (started) return;
    started = true;
    route();
    new MutationObserver(route).observe(document.body, { childList: true, subtree: true });
  }
  chrome.runtime.sendMessage({ type: "isWorkerTab" }).then(async (isWorker) => {
    if (isWorker) return;
    if (GH.siteEnabled(site.id, await getSettings())) start();
    chrome.storage.onChanged.addListener((ch) => {
      if (!ch.settings) return;
      if (!started && GH.siteEnabled(site.id, ch.settings.newValue)) start();
      else if (started && isListing()) renderPanel();
    });
  }).catch(() => {});
})();
