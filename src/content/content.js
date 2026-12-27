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

  // Track-only sites never get a bid click. A site whose bid flow is
  // "unverified" bids only once the owner has turned it on (Settings >
  // Bidding), and each site only gets the kinds of bid its terms allow (M9).
  const BID_MSGS = { placeBid: (m) => m.kind || "at", checkBid: () => "now", armSnipe: () => "snipe" };
  const notAllowed = (kind) => ({ ok: false, error: !site.capabilities?.bid
    ? `GavelHawk tracks ${site.name} but doesn't bid there.`
    : `GavelHawk can't place a ${kind === "snipe" ? "seconds-before-close" : kind === "at" ? "set-time" : ""} bid on ${site.name}` +
      (GHSites.bidKinds(site).length ? " (turned off in Settings, or not allowed by the site's terms)." : ".") });

  // ---------- requests from the background worker ----------
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (BID_MSGS[msg.type]) {
      const kind = BID_MSGS[msg.type](msg);
      getSettings().then((s) => {
        if (!GHSites.canBid(site, kind, s)) return reply(notAllowed(kind));
        if (msg.type === "placeBid") return placeBid(msg.amount).then(({ after, ...r }) => { reply(r); if (after) setTimeout(after, 50); });
        if (msg.type === "checkBid")   // dry run: report what's there, click nothing
          return waitFor(() => bidReport().found, 8000).then(() => { const r = bidReport(); reply({ input: r.found, button: r.found, report: r }); });
        reply({ ok: true }); armSnipe(msg);
      });
      return true;
    }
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
    if (msg.type === "getEnd") { getEnd().then(reply); return true; }
    if (msg.type === "readAccount") {   // read only: the user's own My Bids / Won / Lost page
      reply(site.readAccountPages ? { site: site.id, items: site.readAccountPages(msg.kind) } : { site: site.id, items: [], error: "not supported" });
      return false;
    }
  });

  // How the site takes a bid (M9). GovDeals and BidSpotter: type, press Bid,
  // then a Confirm step on the same page ("confirmRequired"). GSA (unseen
  // signed in): press Bid and click a confirm only if one shows up. Public
  // Surplus: press Bid, and the review page that loads holds the confirm.
  const flow = site.bidFlow || "page";
  const confirmRequired = site.bidFlow ? !!site.confirmRequired : true;   // hand-written adapters (GovDeals) always confirm

  // Show the bid box if the site hides it behind a button, then type the amount.
  async function typeAmount(amount, waitMs) {
    const opener = site.openBidBox && site.openBidBox();
    if (opener) { opener.click(); await sleep(300); }
    const c = await waitFor(() => { const x = findBidControls(); return x.input && x.button ? x : null; }, waitMs);
    if (!c) return { error: "Bid box or button not found. Are you signed in?" };
    // Set the value the way a framework-driven page (Angular/React) will notice.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    c.input.focus();
    setter.call(c.input, String(amount));
    c.input.dispatchEvent(new Event("input", { bubbles: true }));
    c.input.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(150);
    return { c };
  }

  // Type the amount and click Bid Now, then wait for the Accept Bid step.
  // Only for sites that always confirm: there, pressing Bid Now places nothing.
  async function stageBid(amount, waitMs = 8000) {
    const t = await typeAmount(amount, waitMs);
    if (t.error) return t;
    t.c.button.click();
    const confirm = await waitFor(findConfirm, waitMs);
    if (!confirm) return { error: "Clicked Bid Now but no Accept Bid step appeared. Bid NOT confirmed; check the tab." };
    return { confirm };
  }

  // ---------- practice-run report (M9.8) ----------
  // What a practice run saw, so a missed selector can be fixed without
  // anyone signing in for the agent: the bid parts found, and when they
  // weren't, the page's own inputs and buttons that look bid-related.
  // Ids, names, classes and button labels only: never what's typed in a box.
  const BIDDY = /\b(bid|bidding|offer|submit|confirm|place)\b/i;
  function describe(el) {
    if (!el) return null;
    const label = (el.getAttribute("aria-label") || el.getAttribute("placeholder") ||
      (el.tagName === "INPUT" ? (["button", "submit"].includes(el.type) ? el.value : "") : el.textContent) || "")
      .replace(/\s+/g, " ").trim().slice(0, 40);
    const cls = String(el.getAttribute("class") || "").trim().split(/\s+/).filter(Boolean).slice(0, 3).map((c) => "." + c).join("");
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (el.getAttribute("name") ? `[name=${el.getAttribute("name")}]` : "") +
      (el.tagName === "INPUT" ? `[type=${el.type}]` : "") + cls + (label ? ` "${label}"` : "");
  }
  function bidReport() {
    const { isVisible } = GHParseUtil;
    const c = findBidControls();
    const opener = !c.input && site.openBidBox ? site.openBidBox() : null;
    const found = !!((c.input && c.button) || opener);
    const signIn = [...document.querySelectorAll("a, button")].some((el) => isVisible(el) && /^\s*(log\s*in|sign\s*in|login)\s*$/i.test(el.textContent || ""));
    let candidates = [];
    if (!found) {
      const fields = [...document.querySelectorAll("input, textarea")].filter((el) => isVisible(el) &&
        !["hidden", "password", "checkbox", "radio", "search", "button", "submit"].includes(el.type) &&
        BIDDY.test([el.id, el.getAttribute("name"), el.getAttribute("placeholder"), el.getAttribute("aria-label")].join(" ")));
      const buttons = [...document.querySelectorAll("button, a, input[type=submit], input[type=button]")].filter((el) => isVisible(el) &&
        BIDDY.test(el.tagName === "INPUT" ? el.value : el.textContent || "") && (el.textContent || el.value || "").trim().length <= 40);
      candidates = [...fields, ...buttons].slice(0, 10).map(describe);
    }
    return {
      site: site.id, url: location.href.split("#")[0].split("?")[0] + (location.search && /auc=\d+/.test(location.search) ? "?" + location.search.match(/auc=\d+/)[0] : ""),
      found, input: describe(c.input), button: describe(c.button), opener: describe(opener),
      confirmStep: flow === "nextpage" ? "review page" : confirmRequired ? "confirm on the page" : "confirm if the site shows one",
      signInLinkSeen: signIn, candidates
    };
  }

  // What the page says after a bid, if the adapter can tell.
  const pageText = () => (document.body ? document.body.innerText : "");
  const outcome = (before) => (site.bidOutcome ? site.bidOutcome(before) : null);
  function result(before, extra = {}) {
    const o = outcome(before);
    if (o && o.startsWith("failed")) return { ok: false, error: `${site.name} says: ${o.slice(8)}. Check the tab.` };
    return { ok: true, confirmed: o === "placed", autoBid: autoBidOn(), ...extra,
      ...(o === "placed" ? {} : { note: "The page didn't say the bid went in. Check the tab." }) };
  }

  async function placeBid(amount) {
    if (flow === "nextpage") {
      // The bid button loads a review page. Tell the background what to expect
      // on it, answer before the page unloads, then press the button.
      const t = await typeAmount(amount, 8000);
      if (t.error) return { ok: false, error: t.error };
      await chrome.runtime.sendMessage({ type: "expectVerify", key: listingKey(location.href), amount }).catch(() => {});
      return { ok: true, pending: true, after: () => t.c.button.click() };
    }
    if (confirmRequired) {
      const st = await stageBid(amount);
      if (st.error) return { ok: false, error: st.error };
      const autoBid = autoBidOn(), before = pageText();
      ownClick(st.confirm);
      await sleep(2000);
      return site.bidOutcome ? result(before) : { ok: true, confirmed: true, autoBid };
    }
    // Confirm step not known: press Bid, then confirm if the site asks.
    const t = await typeAmount(amount, 8000);
    if (t.error) return { ok: false, error: t.error };
    const before = pageText();
    ownClick(t.c.button);
    const confirm = await waitFor(findConfirm, 4000);
    if (confirm) ownClick(confirm);
    await sleep(2000);
    return result(before);
  }

  // ---------- review page of a "nextpage" site (Public Surplus) ----------
  // Press its confirm only if GavelHawk sent this tab here for a bid in the
  // last 90 s, and the page shows that same amount. Otherwise click nothing.
  if (flow === "nextpage" && site.isVerifyPage && site.isVerifyPage(location.href)) {
    chrome.runtime.sendMessage({ type: "takeVerify" }).then(async (p) => {
      if (!p || !(p.amount > 0)) return;
      const found = await waitFor(() => { const c = site.findVerifyConfirm(); return c && site.amountsShown().includes(+p.amount) ? c : null; }, 8000);
      if (!found) {
        const shown = site.amountsShown().includes(+p.amount);
        return chrome.runtime.sendMessage({ type: "verifyResult", ok: false,
          error: shown ? "The review page has no confirm button GavelHawk knows. Nothing was confirmed; finish it in the tab."
            : `The review page doesn't show ${p.amount}. Nothing was confirmed; check the tab.` });
      }
      const before = pageText();
      ownClick(found);
      await sleep(2500);
      const r = result(before);
      chrome.runtime.sendMessage({ type: "verifyResult", ...r, autoBid: null }).catch(() => {});
    }).catch(() => {});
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
  // A page hook could forward a site's own bid-box and server-clock responses.
  // None ships in the store build (GovDeals' hook was removed 2026-12-27).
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
        if (!confirmRequired) {
          // Pressing Bid may place the bid here, so staging only types the amount.
          const t = await typeAmount(amount, 4000);
          staged = t.c ? t.c.button : null;
          port.postMessage({ staged: !!staged, error: t.error });
          return;
        }
        const st = await stageBid(amount, 4000);
        staged = st.confirm || null;
        port.postMessage({ staged: !!staged, error: st.error });
      }
      if (m.fire && !finished) {
        finished = true;   // fire once, never reconnect after this
        const t = Date.now(), endAt = closeLocal();
        let result;
        if (dryRun) {
          const rep = bidReport();
          result = rep.found ? { ok: true, dry: true, report: rep }
            : { ok: false, dry: true, report: rep, error: "Bid box not found. Nothing was clicked." };
        } else {
          if (!confirmRequired) {
            let btn = staged && staged.isConnected ? staged : null;
            if (!btn) { const t = await typeAmount(amount, 3000); btn = t.c ? t.c.button : null; if (!btn) result = { ok: false, error: t.error }; }
            if (btn) {
              ownClick(btn);
              const c = await waitFor(findConfirm, 3000);
              if (c) ownClick(c);
              result = { ok: true, autoBid: autoBidOn() };
            }
          } else {
            let confirm = findConfirm();
            if (!confirm) { const st = await stageBid(amount, 3000); confirm = st.confirm; if (!confirm) result = { ok: false, error: st.error }; }
            if (confirm) { const autoBid = autoBidOn(); ownClick(confirm); result = { ok: true, autoBid }; }
          }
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
    const c = trueCost(d.price || 0, sc, miles);

    const el = document.createElement("div");
    el.id = "gh-panel";
    el.innerHTML = `
      <div class="gh-head"><b>GavelHawk</b><button class="gh-x" title="Collapse">–</button></div>
      <div class="gh-body">
        <div class="gh-total">${money(c.total, d.currency)} <span>true cost</span></div>
        <div class="gh-rows">
          <div>Bid</div><div>${money(c.price, d.currency)}</div>
          <div>Premium ${sc.buyerPremiumPct}%</div><div>${money(c.premium, d.currency)}</div>
          <div>Tax ${s.salesTaxPct}%</div><div>${money(c.tax, d.currency)}</div>
          ${c.gas != null ? `<div>Gas (${Math.round(c.tripMiles)} mi)</div><div>${money(c.gas)}</div>` : ""}
          <div>Distance</div><div>${miles == null ? "—" : miles + " mi"}</div>
          <div>Time left</div><div>${timeLeft(d.endsAt)}</div>
        </div>
        ${miles != null && miles > s.maxMiles ? `<div class="gh-warn">Past your ${s.maxMiles} mi limit</div>` : ""}
        <div class="gh-line">
          <input class="gh-mybid" type="number" min="0" step="1" placeholder="My bid / max $" value="${rec?.myMaxBid ?? ""}">
          <button class="gh-watch">${rec?.watched ? "Watching ✓" : "Watch"}</button>
        </div>
        <div class="gh-atbid"></div>
        <div class="gh-budget gh-warn" hidden></div>
        <div class="gh-comps"></div>
        ${GH.shipQuoteLink(s, site.id) ? `<div class="gh-ship"><a href="${GH.shipQuoteLink(s, site.id).replace(/[&<>"']/g, (ch) => "&#" + ch.charCodeAt(0) + ";")}" target="_blank" rel="noopener sponsored">Get a shipping quote (uShip)</a> <span>Affiliate link</span></div>` : ""}
        <textarea class="gh-note" placeholder="Private note, e.g. rust on frame, max $800">${(rec?.notes || "").replace(/</g, "&lt;")}</textarea>
      </div>`;
    document.body.appendChild(el);

    el.querySelector(".gh-x").onclick = () => el.classList.toggle("gh-min");
    el.querySelector(".gh-watch").onclick = async (e) => {
      const myBid = parseFloat(el.querySelector(".gh-mybid").value) || null;
      const res = await chrome.runtime.sendMessage({ type: "toggleWatch", item: { ...d, key, miles, myBid } });
      e.target.textContent = res.watching ? "Watching ✓" : "Watch";
    };
    // What your max bid really costs, as you type it.
    let budgetSeq = 0;
    const atBid = async () => {
      const v = parseFloat(el.querySelector(".gh-mybid").value);
      el.querySelector(".gh-atbid").textContent = v > 0 ? GH.costLine(trueCost(v, sc, miles), d.currency) : "";
      // Budget cap across all sites (M10.3).
      const seq = ++budgetSeq, box = el.querySelector(".gh-budget");
      const b = v > 0 ? await chrome.runtime.sendMessage({ type: "budget", url: d.url, amount: v }).catch(() => null) : null;
      if (seq !== budgetSeq) return;
      box.textContent = b?.warning || "";
      box.hidden = !b?.warning;
    };
    el.querySelector(".gh-mybid").addEventListener("input", atBid);
    atBid();
    el.querySelector(".gh-mybid").onchange = async (e) => {
      await chrome.runtime.sendMessage({ type: "setMyBid", item: d, myBid: parseFloat(e.target.value) || null });
    };
    // Similar past closes (M10.4).
    chrome.runtime.sendMessage({ type: "comps", title: d.title, url: d.url, limit: 5 }).then((r) => {
      const box = el.querySelector(".gh-comps");
      if (!r || !r.n) { box.textContent = ""; return; }
      box.innerHTML = `<details><summary>Past closes like this: median <b>${money(r.median)}</b> (${r.n})</summary><ul>${r.matches.map((m) =>
        `<li>${money(m.price)} · ${String(m.title).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c])).slice(0, 70)}</li>`).join("")}</ul></details>`;
    }).catch(() => {});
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
      const c = trueCost(it.price || 0, s, miles);
      let badge = it.card.querySelector(".gh-badge");
      if (!badge) { badge = document.createElement("div"); badge.className = "gh-badge"; it.card.prepend(badge); }
      const html = `${it.price != null ? money(c.total, it.currency) + " true" : ""}${miles != null ? ` · ${miles} mi` : ""}` +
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
