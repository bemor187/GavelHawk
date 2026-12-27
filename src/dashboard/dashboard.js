const { getSettings, trueCost, money, timeLeft } = GH;
const $ = (id) => document.getElementById(id);
const send = (m) => chrome.runtime.sendMessage(m);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ago = (t) => (t ? Math.round((Date.now() - t) / 60000) + " min ago" : "never");
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- toast (replaces alert/confirm/prompt) ----------
let toastTimer;
function toast(msg, bad) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ""), 4000);
}

// ---------- download helper ----------
function download(name, text, type) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.appendChild(a); a.click(); a.remove();
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// ---------- tabs ----------
function showTab() {
  // Old #watchlist links land on Auctions with the Watching view.
  if (location.hash === "#watchlist") { history.replaceState(null, "", "#auctions"); applyView("watching"); }
  const id = (location.hash || "#auctions").slice(1);
  document.querySelectorAll("section").forEach((s) => s.classList.toggle("active", s.id === id));
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.hash === "#" + id));
  if (id === "searches") send({ type: "clearNew" });
}
window.addEventListener("hashchange", showTab);

// ---------- auctions: state ----------
const PAGE = 300;
const defaultQ = () => ({ text: "", filters: {}, watchedOnly: false, showHidden: false, sort: { key: "endsAt", dir: "asc" } });
let records = [], ix = GHQuery.buildIndex([]), settings = null;
let currentQ = defaultQ(), result = { rows: [], total: 0, ms: 0 };
let lastQueryMs = 0, limit = PAGE, activeView = "all", customViews = {}, facetSig = "";

const STATUS_LABEL = { watching: "Watching", bidding: "Bidding", winning: "Winning", outbid: "Outbid", won: "Won", lost: "Lost", ended: "Ended" };
const CLOSED = new Set(["won", "lost", "ended"]);
const FILTER_LISTS = [["site", "Site"], ["status", "Status"], ["category", "Category"], ["tag", "Tag"]];
const siteName = (id) => (globalThis.GHSites && GHSites.byId(id)?.name) || id || "—";
const labelFor = (key, v) => (key === "site" ? siteName(v) : key === "status" ? STATUS_LABEL[v] || v : v);

// ---------- saved views (M4.5) ----------
function builtinViews() {
  const d = new Date(), monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return {
    all: { name: "All", q: {} },
    watching: { name: "Watching", q: { watchedOnly: true } },
    bidding: { name: "Bidding now", q: { filters: { status: { mode: "show", values: ["bidding", "winning", "outbid"] } } } },
    wonMonth: { name: "Won this month", q: { filters: { status: { mode: "show", values: ["won"] }, ends: { mode: "show", from: monthStart } } } },
    lost: { name: "Lost", q: { filters: { status: { mode: "show", values: ["lost"] } } } }
  };
}
function applyView(id) {
  const v = builtinViews()[id] || customViews[id];
  if (!v) return;
  activeView = id;
  setQuery({ ...defaultQ(), ...JSON.parse(JSON.stringify(v.q || {})) }, true);
}
function renderViews() {
  const b = builtinViews(), typed = $("viewName")?.value || "", hadFocus = document.activeElement?.id === "viewName";
  const btn = (id, v, custom) => `<span class="view ${id === activeView ? "on" : ""}"><button class="secondary small" data-view="${esc(id)}">${esc(v.name)}</button>${custom ? `<button class="x" data-delview="${esc(id)}" title="Delete view" aria-label="Delete view ${esc(v.name)}">×</button>` : ""}</span>`;
  $("views").innerHTML = Object.entries(b).map(([id, v]) => btn(id, v, false)).join("") +
    Object.entries(customViews).map(([id, v]) => btn(id, v, true)).join("") +
    `<span class="saveview"><input id="viewName" placeholder="View name" maxlength="40"><button id="saveView" class="small">Save view</button></span>`;
  $("viewName").value = typed;
  if (hadFocus) $("viewName").focus();
}
$("views").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.dataset.view) return applyView(t.dataset.view);
  if (t.dataset.delview) {
    delete customViews[t.dataset.delview];
    if (activeView === t.dataset.delview) activeView = null;
    await chrome.storage.local.set({ views: customViews });
    renderViews();
  }
  if (t.id === "saveView") {
    const name = $("viewName").value.trim();
    if (!name) return toast("Enter a name for the view.", true);
    const id = "v" + Date.now().toString(36);
    customViews[id] = { name, q: JSON.parse(JSON.stringify(currentQ)) };
    activeView = id;
    await chrome.storage.local.set({ views: customViews });
    renderViews(); toast(`Saved view "${name}".`);
  }
});

// ---------- auctions: query + render ----------
// Apply a new query object, sync the controls to it and render.
function setQuery(q, fromView) {
  currentQ = { ...defaultQ(), ...q, filters: { ...(q.filters || {}) } };
  if (!fromView) activeView = null;
  limit = PAGE;
  syncControls();
  runQuery();
}
// A user edit of the query: drop the active-view highlight and re-run.
function userChanged() { activeView = null; limit = PAGE; renderViews(); runQuery(); }

function runQuery() {
  result = GHQuery.run(ix, currentQ);
  lastQueryMs = result.ms;
  render();
}

function renderStats() {
  const s = GHQuery.stats(records.filter((r) => !r.hidden));
  const chips = Object.keys(STATUS_LABEL).map((k) => `<button class="chip" data-status="${k}">${STATUS_LABEL[k]} <b>${s.byStatus[k]}</b></button>`).join("");
  $("stats").innerHTML = chips +
    `<span class="stat">Active bids <b>${s.active}</b></span><span class="stat">Won spend <b>${money(s.wonSpend)}</b></span>` +
    `<span class="stat">Win rate <b>${s.winRate == null ? "—" : Math.round(s.winRate * 100) + "%"}</b></span>`;
}
$("stats").addEventListener("click", (e) => {
  const st = e.target.closest("[data-status]")?.dataset.status;
  if (!st) return;
  const cur = currentQ.filters.status;
  const same = cur && cur.mode === "show" && cur.values.length === 1 && cur.values[0] === st;
  if (same) delete currentQ.filters.status; else currentQ.filters.status = { mode: "show", values: [st] };
  syncControls(); userChanged();
});

// Budget cap (M10.3): what's riding on open bids, against your limit.
async function renderBudget() {
  const c = await send({ type: "budgetItems" }).catch(() => null);
  if (!c || !settings) return;
  const cap = +settings.budgetCap || 0;
  const over = cap > 0 && c.total > cap;
  $("budgetLine").innerHTML = !c.items.length && !cap ? "" :
    `<span class="stat ${over ? "far" : ""}">On open bids <b>${money(c.total)}</b>${cap ? ` of your <b>${money(cap)}</b> budget${over ? ` · <b>${money(c.total - cap)} over</b>` : ` · ${money(cap - c.total)} left`}` : ` · <a href="#settings">set a budget</a>`}</span>` +
    (c.items.length ? ` <span class="hint">${c.items.slice(0, 5).map((x) => `${esc(x.title || x.url).slice(0, 40)} ${money(x.amount)}`).join(" · ")}${c.items.length > 5 ? ` · +${c.items.length - 5} more` : ""}</span>` : "");
}

function rowHtml(it) {
  const s = settings;
  const cost = it.price != null ? trueCost(it.price, it.premiumPct != null ? { ...s, buyerPremiumPct: it.premiumPct } : s, it.miles ?? null).total : null;
  const label = STATUS_LABEL[it.status] || "—";
  const cls = { winning: "status-win", won: "status-win", outbid: "status-out", lost: "status-out" }[it.status];
  const status = cls ? `<span class="${cls}">${label}</span>` : label;
  const ends = CLOSED.has(it.status) ? (it.endsAt ? new Date(it.endsAt).toLocaleDateString() : "—") : timeLeft(it.endsAt);
  return `<tr data-key="${esc(it.id)}" class="${it.hidden ? "is-hidden" : ""}">
    <td>${esc(siteName(it.site))}</td>
    <td class="title"><a href="${/^https?:\/\//i.test(it.url || "") ? esc(it.url) : "#"}" target="_blank" rel="noopener">${esc(it.title || it.url)}</a></td>
    <td>${status}</td>
    <td class="num">${money(it.price)}</td>
    <td class="num"><b>${money(cost)}</b></td>
    <td><input type="number" class="mybid" min="0" value="${esc(it.myMaxBid ?? "")}" placeholder="$"></td>
    <td class="num">${money(it.finalPrice)}</td>
    <td class="num">${esc(ends)}</td>
    <td>${esc(it.location || "—")}</td>
    <td class="num ${it.miles != null && it.miles > s.maxMiles ? "far" : ""}">${it.miles ?? "—"}</td>
    <td><input class="tags" value="${esc((it.tags || []).join(", "))}" placeholder="tags"></td>
    <td class="acts"><button class="secondary small" data-act="watch">${it.watched ? "Unwatch" : "Watch"}</button>
      <button class="secondary small" data-act="hide">${it.hidden ? "Unhide" : "Hide"}</button>
      <button class="danger small" data-act="rm">Remove</button></td></tr>`;
}

function render() {
  if (!settings) return;
  const rows = result.rows, shown = rows.slice(0, limit);
  $("auctionRows").innerHTML = rows.length ? shown.map(rowHtml).join("")
    : `<tr><td colspan="12" class="empty">${records.length ? "No auctions match." : "Nothing here yet. Watch a listing on a supported site."}</td></tr>`;
  $("count").textContent = `${rows.length} of ${result.total} auctions · ${lastQueryMs.toFixed(1)} ms`;
  $("more").hidden = rows.length <= limit;
  $("more").textContent = `Show ${PAGE} more`;
  if (document.activeElement !== $("q") && $("q").value !== currentQ.text) $("q").value = currentQ.text || "";
  // Sort arrows
  document.querySelectorAll("th[data-sort]").forEach((th) => {
    const on = th.dataset.sort === currentQ.sort.key;
    th.classList.toggle("sorted", on);
    th.dataset.arrow = on ? (currentQ.sort.dir === "desc" ? " ▼" : " ▲") : "";
  });
  renderViews();
}

// ---------- filter panel ----------
function ymd(ms) { if (ms == null) return ""; const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
// Build the panel from facets + current query. Skipped while typing unless forced.
function syncControls(force = true) {
  const f = GHQuery.facets(records);
  const sig = JSON.stringify(f);
  if (!force && sig === facetSig && $("filters").firstChild) return;
  facetSig = sig;
  const fl = currentQ.filters;
  const lists = FILTER_LISTS.map(([key, title]) => {
    const cur = fl[key] || { mode: "show", values: [] };
    const vals = new Set(key === "category" || key === "tag" ? cur.values.map((v) => v.toLowerCase()) : cur.values);
    const items = f[key].map(({ value, count }) => {
      const on = vals.has(key === "category" || key === "tag" ? value.toLowerCase() : value);
      return `<label class="opt"><input type="checkbox" data-fk="${key}" value="${esc(value)}" ${on ? "checked" : ""}> ${esc(labelFor(key, value))} <span class="hint">${count}</span></label>`;
    }).join("") || `<span class="hint">none</span>`;
    return `<fieldset><legend>${title} <select data-mode="${key}" title="Show or hide the checked values"><option value="show" ${cur.mode !== "hide" ? "selected" : ""}>Show</option><option value="hide" ${cur.mode === "hide" ? "selected" : ""}>Hide</option></select></legend><div class="opts">${items}</div></fieldset>`;
  }).join("");
  const p = fl.price || {}, e = fl.ends || {}, m = fl.miles || {};
  $("filters").innerHTML = `<div class="flists">${lists}</div>
    <div class="franges">
      <label>Price $ <input id="fPmin" type="number" min="0" placeholder="min" value="${esc(p.min ?? "")}"> – <input id="fPmax" type="number" min="0" placeholder="max" value="${esc(p.max ?? "")}"></label>
      <label>Ends <input id="fEfrom" type="date" value="${ymd(e.from)}"> – <input id="fEto" type="date" value="${ymd(e.to)}"></label>
      <label>Max miles <input id="fMiles" type="number" min="0" placeholder="any" value="${esc(m.max ?? "")}"></label>
      <label class="check"><input id="fWatched" type="checkbox" ${currentQ.watchedOnly ? "checked" : ""}> Watched only</label>
      <label class="check"><input id="fHidden" type="checkbox" ${currentQ.showHidden ? "checked" : ""}> Show hidden</label>
      <button id="clearFilters" class="secondary small">Clear filters</button>
    </div>`;
}
// Read the panel controls back into currentQ.filters.
function readFilters() {
  const fl = {};
  for (const [key] of FILTER_LISTS) {
    const values = [...$("filters").querySelectorAll(`input[data-fk="${key}"]:checked`)].map((c) => c.value);
    if (values.length) fl[key] = { mode: $("filters").querySelector(`select[data-mode="${key}"]`).value, values };
  }
  const num = (id) => { const v = $(id).value; return v === "" || isNaN(+v) ? null : +v; };
  const pmin = num("fPmin"), pmax = num("fPmax");
  if (pmin != null || pmax != null) fl.price = { mode: "show", min: pmin, max: pmax };
  const day = (id, end) => { const v = $(id).value; if (!v) return null; const [y, mo, d] = v.split("-").map(Number); return new Date(y, mo - 1, d, end ? 23 : 0, end ? 59 : 0, end ? 59 : 0, end ? 999 : 0).getTime(); };
  const from = day("fEfrom", false), to = day("fEto", true);
  if (from != null || to != null) fl.ends = { mode: "show", from, to };
  const mi = num("fMiles");
  if (mi != null) fl.miles = { mode: "show", max: mi };
  currentQ.filters = fl;
  currentQ.watchedOnly = $("fWatched").checked;
  currentQ.showHidden = $("fHidden").checked;
}
const onFilterInput = () => { readFilters(); userChanged(); };
$("filters").addEventListener("change", onFilterInput);
$("filters").addEventListener("input", debounce((e) => { if (e.target.type === "number") onFilterInput(); }, 200));
$("filters").addEventListener("click", (e) => {
  if (e.target.id === "clearFilters") { currentQ = { ...defaultQ(), text: currentQ.text, sort: currentQ.sort }; syncControls(); userChanged(); }
});

// ---------- toolbar ----------
$("q").addEventListener("input", debounce(() => { currentQ.text = $("q").value; userChanged(); }, 80));
$("more").onclick = () => { limit += PAGE; render(); };
$("exportCsv").onclick = () => download(`gavelhawk-auctions-${today()}.csv`, GHQuery.toCSV(result.rows), "text/csv");
$("exportJson").onclick = () => download(`gavelhawk-auctions-${today()}.json`,
  JSON.stringify({ format: "gavelhawk", version: 3, exported: new Date().toISOString(), records: result.rows }, null, 2), "application/json");

// Sortable headers: click to sort, click again to flip.
document.querySelector("#auctions thead").addEventListener("click", (e) => {
  const key = e.target.closest("th[data-sort]")?.dataset.sort;
  if (!key) return;
  const s = currentQ.sort;
  currentQ.sort = { key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" };
  userChanged();
});

// Row actions (event delegation).
$("auctionRows").addEventListener("click", async (e) => {
  const act = e.target.dataset.act, tr = e.target.closest("tr");
  if (!act || !tr) return;
  const id = tr.dataset.key;
  if (act === "watch") await GHStore.update(id, (r) => (r ? { ...r, watched: !r.watched } : undefined));
  else if (act === "hide") await GHStore.update(id, (r) => (r ? { ...r, hidden: !r.hidden } : undefined));
  else if (act === "rm") await GHStore.update(id, () => null);
});
$("auctionRows").addEventListener("change", async (e) => {
  const tr = e.target.closest("tr");
  if (!tr) return;
  const id = tr.dataset.key;
  if (e.target.classList.contains("mybid")) {
    const v = parseFloat(e.target.value) || null;
    await GHStore.update(id, (r) => (r ? { ...r, myMaxBid: v, alerts: { ...r.alerts, outbidAt: undefined } } : undefined));
  } else if (e.target.classList.contains("tags")) {
    const tags = [...new Set(e.target.value.split(",").map((t) => t.trim()).filter(Boolean))];
    await GHStore.update(id, (r) => (r ? { ...r, tags } : undefined));  // store recomputes keywords
  }
});

// Load everything, rebuild the index, re-run the query.
async function loadAuctions() {
  settings = await getSettings();
  records = await GHStore.all();
  ix = GHQuery.buildIndex(records);
  renderStats();
  syncControls(false);   // only rebuilds the panel if the facets changed
  runQuery();
  renderNotes();
}
const reload = debounce(loadAuctions, 150);

globalThis.__ghDash = {
  getQuery: () => currentQ,
  setQuery: (q) => setQuery(q),
  lastMs: () => lastQueryMs,
  rowCount: () => result.rows.length,
  renderedRows: () => $("auctionRows").querySelectorAll("tr[data-key]").length
};

// ---------- saved searches ----------
async function renderSearches() {
  const { searches = {} } = await chrome.storage.local.get("searches");
  const list = Object.values(searches);
  const n = list.reduce((a, x) => a + (x.newCount || 0), 0);
  $("newBadge").hidden = !n; $("newBadge").textContent = n;
  const safe = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "#");
  // Alert switch and the newest matches, shared by both kinds of search.
  const extras = (x) => `
      <label class="check small"><input type="checkbox" class="alertOn" ${x.alert !== false ? "checked" : ""}> Notify me about new lots</label>
      ${(x.newItems || []).length ? `<div class="newitems"><div class="meta"><b>New matches</b> (newest first)</div><ul>${x.newItems.map((it) => `
        <li><a href="${safe(it.url)}" target="_blank" rel="noopener">${esc(it.title || it.url)}</a>
          <span class="meta">${it.site ? esc(siteName(it.site)) + " · " : ""}${it.price != null ? money(it.price) + " · " : ""}${it.miles != null ? esc(it.miles) + " mi · " : ""}found ${esc(new Date(it.at).toLocaleString())}</span></li>`).join("")}</ul>
        <button class="secondary small clearNew">Clear this list</button></div>` : ""}`;
  $("searchList").innerHTML = list.length ? list.map((x) => x.kind === "cross" ? `
    <div class="card" data-id="${esc(x.id)}">
      <b>${esc(x.name)}</b>
      <div class="meta">All your sites: "${esc(x.q)}"${x.filters?.maxPrice ? " · under " + money(x.filters.maxPrice) : ""}${x.newCount ? ` · <b>${x.newCount} new</b>` : ""} · checked ${ago(x.lastChecked)}</div>
      ${extras(x)}
      <div class="row"><button class="secondary small run">Run now</button>
      <button class="danger small rm">Delete</button></div>
    </div>` : `
    <div class="card" data-id="${esc(x.id)}">
      <b>${esc(x.name)}</b>
      <div class="meta">${esc(GHSites.forUrl(x.url)?.name || "")} · ${x.maxPrice ? "Under " + money(x.maxPrice) + " · " : ""}${(x.seen || []).length} seen · checked ${ago(x.lastChecked)}</div>
      ${extras(x)}
      <div class="row"><a href="${safe(x.url)}" target="_blank" rel="noopener"><button class="secondary small">Open</button></a>
      <button class="danger small rm">Delete</button></div>
    </div>`).join("") : `<div class="empty">No saved searches yet.</div>`;
}
$("searchList").addEventListener("change", (e) => {
  const card = e.target.closest(".card");
  if (card && e.target.classList.contains("alertOn")) {
    send({ type: "setSearchAlert", id: card.dataset.id, on: e.target.checked });
    toast(e.target.checked ? "You'll get a notification for new lots." : "Muted. New lots still show here.");
  }
});
$("searchList").addEventListener("click", async (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  if (e.target.classList.contains("clearNew")) return send({ type: "clearNewItems", id: card.dataset.id });
  const { searches = {} } = await chrome.storage.local.get("searches");
  const x = searches[card.dataset.id];
  if (e.target.classList.contains("run") && x) {
    loadXFilters(x.filters || {}, x.siteIds);
    $("xQ").value = x.q;
    location.hash = "#search";
    return runXSearch();
  }
  if (!e.target.classList.contains("rm")) return;
  delete searches[card.dataset.id];
  await chrome.storage.local.set({ searches });
});
$("searchForm").onsubmit = async (e) => {
  e.preventDefault();
  if (GHSites.forUrl($("sUrl").value.trim()) && !GHSites.can($("sUrl").value.trim(), "alerts"))
    return toast(GHSites.forUrl($("sUrl").value.trim()).name + "'s terms bar background checks, so saved-search alerts are off for it", true);
  if (!GHSites.forUrl($("sUrl").value.trim())) return toast("Paste a search URL from a supported site (" + GHSites.all().map((s) => s.name).join(", ") + ")", true);
  await send({ type: "saveSearch", search: { name: $("sName").value.trim(), url: $("sUrl").value.trim(), maxPrice: parseFloat($("sMax").value) || null } });
  e.target.reset();
};

// ---------- scheduled bids ----------
async function renderBids() {
  const { bids = {} } = await chrome.storage.local.get("bids");
  const rows = Object.entries(bids).sort((a, b) => a[1].when - b[1].when);
  $("bidRows").innerHTML = rows.length ? rows.map(([id, b]) => `
    <tr data-id="${esc(id)}"><td><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title || b.url)}</a></td>
    <td class="num">${money(b.amount)}</td><td class="num">${b.leadSec ? `${esc(b.leadSec)}s before close${b.armed ? " (armed)" : ""}<br>` : ""}${new Date(b.when).toLocaleString()}</td>
    <td><button class="danger small rm">Cancel</button></td></tr>`).join("")
    : `<tr><td colspan="4" class="empty">No bids scheduled.</td></tr>`;
}
// Last bid or practice run, with what the page had (M9.8). "Copy report"
// gives text to paste to whoever fixes a site's selectors: no amounts typed,
// no account details, only element ids, names, classes and labels.
async function renderLastBid() {
  const { lastBidResult: r } = await chrome.storage.local.get("lastBidResult");
  if (!r) { $("lastBid").innerHTML = `<p class="hint">Nothing yet.</p>`; return; }
  const rep = r.detail && r.detail.report;
  const row = (k, v) => (v ? `<div><b>${esc(k)}</b> ${esc(v)}</div>` : "");
  $("lastBid").innerHTML = `
    <div><b class="${/FAILED/.test(r.title) ? "status-out" : "status-win"}">${esc(r.title)}</b> · ${esc(new Date(r.at).toLocaleString())}</div>
    <div>${esc(r.message)}</div>
    ${r.url && /^https?:\/\//i.test(r.url) ? `<div><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url)}</a></div>` : ""}
    ${rep ? `<div class="meta">
      ${row("Site", GHSites.byId(rep.site)?.name || rep.site)}
      ${row("Amount box", rep.input || (rep.opener ? "behind " + rep.opener : "not found"))}
      ${row("Bid button", rep.button || (rep.opener ? "behind " + rep.opener : "not found"))}
      ${row("Confirm", rep.confirmStep)}
      ${rep.signInLinkSeen ? row("Note", "the page shows a sign-in link: you may be signed out") : ""}
      ${rep.candidates && rep.candidates.length ? `<div><b>Bid-like parts on the page</b><ul>${rep.candidates.map((c) => `<li><code>${esc(c)}</code></li>`).join("")}</ul></div>` : ""}
    </div><button class="secondary small" id="copyBidReport">Copy report</button>` : ""}`;
  const btn = $("copyBidReport");
  if (btn) btn.onclick = async () => {
    const text = [`GavelHawk practice report (${r.title}, ${new Date(r.at).toISOString()})`, r.message,
      `site: ${rep.site}`, `page: ${rep.url}`, `amount box: ${rep.input || "not found"}`, `bid button: ${rep.button || "not found"}`,
      `opener: ${rep.opener || "none"}`, `confirm: ${rep.confirmStep}`, `sign-in link seen: ${rep.signInLinkSeen}`,
      ...(rep.candidates || []).map((c) => `candidate: ${c}`)].join("\n");
    try { await navigator.clipboard.writeText(text); toast("Report copied."); } catch { toast("Couldn't copy. Select the text instead.", true); }
  };
}
$("bidRows").addEventListener("click", async (e) => {
  if (e.target.classList.contains("rm")) await send({ type: "cancelBid", id: e.target.closest("tr").dataset.id });
});
// Bid form: N seconds before close (reads the exact close from the listing in
// a hidden tab) or at a set time. The first press asks to confirm; a real bid
// is only placed by the scheduled run, with you logged in.
const bidHow = () => {
  const how = $("bHow").value;
  $("bLead").hidden = how !== "snipe"; $("bWhen").hidden = how !== "at"; $("bWhen").required = how === "at";
};
const KIND_NAME = { now: "Bid now", at: "set-time", snipe: "seconds-before-close" };
// Why a site can't take this kind of bid, or null if it can (M9).
function bidBlock(url, kind) {
  const site = GHSites.forUrl(url);
  if (!site) return "Enter a listing URL from a supported site";
  if (GHSites.canBid(site, kind, settings)) return null;
  if (!site.capabilities?.bid) return `GavelHawk tracks ${site.name} but doesn't bid there. Open the lot and bid on the site.`;
  if (!GHSites.canBid(site, kind, { bidSites: [site.id] }))
    return `${site.name} only takes ${GHSites.bidKinds(site).map((k) => KIND_NAME[k]).join(" or ")} bids from GavelHawk (its terms).`;
  return `Bidding on ${site.name} is off. Turn it on in Settings > Bidding first.`;
}
$("bHow").onchange = bidHow;
// True cost under the bid box, for the amount you type (M10.2).
const showBidCost = debounce(async () => {
  const url = $("bUrl").value.trim(), amount = parseFloat($("bAmt").value);
  if (!GHSites.isListingUrl(url) || !(amount > 0)) { $("bCost").textContent = ""; return; }
  const c = await send({ type: "costAt", url, amount }).catch(() => null);
  $("bCost").textContent = c ? GH.costLine(c) + (c.miles == null && c.gasOn ? " Gas left out: distance unknown until you watch the lot." : "") : "";
}, 250);
$("bUrl").addEventListener("input", showBidCost);
$("bAmt").addEventListener("input", showBidCost);
let bidConfirm = null;
const resetBidBtn = () => { bidConfirm = null; $("bGo").textContent = "Schedule"; };
$("bidForm").addEventListener("input", resetBidBtn);
$("bidForm").onsubmit = async (e) => {
  e.preventDefault();
  const url = $("bUrl").value.trim(), amount = parseFloat($("bAmt").value), dryRun = $("bDry").checked;
  const how = $("bHow").value, snipe = how === "snipe", leadSec = Math.min(60, Math.max(3, parseInt($("bLead").value, 10) || 8));
  if (!GHSites.isListingUrl(url)) return toast("Enter a listing URL from a supported site", true);
  settings = settings || await getSettings();
  const why = bidBlock(url, how);
  if (why) return toast(why, true);
  if (!(amount > 0)) return toast("Enter a bid amount", true);
  const sig = JSON.stringify([url, amount, dryRun, how, leadSec, $("bWhen").value]);
  if (bidConfirm !== sig) {
    bidConfirm = sig;
    const where = GHSites.forUrl(url).name;
    const b = dryRun ? null : await send({ type: "budget", url, amount }).catch(() => null);
    $("bGo").textContent = (dryRun ? "Confirm practice run" : how === "now" ? `Confirm ${money(amount)} bid on ${where} now` : `Confirm ${money(amount)} bid`) +
      (b?.over ? " (over budget)" : "");
    if (b?.over) { $("bCost").textContent = b.warning; toast(b.warning, true); }
    return;
  }
  resetBidBtn();
  const rid = GHSites.recordId(url);
  let title = (rid && (await GHStore.get(rid))?.title) || "";
  let res;
  if (how === "now") {
    res = await send({ type: "scheduleBid", url, amount, now: true, title, dryRun });
    if (res?.error) return toast(res.error, true);
    toast(dryRun ? "Practice run: opening the lot. It clicks nothing." : `Bidding ${money(amount)} now. The lot opens in a tab; the result shows in the popup and as a notification.`);
    e.target.reset(); $("bLead").value = 8; bidHow();
    return;
  }
  if (snipe) {
    $("bGo").textContent = "Reading close time…"; $("bGo").disabled = true;
    const end = await send({ type: "getEnd", url }).catch(() => null);
    $("bGo").textContent = "Schedule"; $("bGo").disabled = false;
    if (!end || !end.endsAt) return toast("Couldn't read when that auction closes. Try a set time instead.", true);
    if (end.endsAt - leadSec * 1000 < Date.now() + 60000) return toast("That auction closes too soon to schedule.", true);
    title = title || end.title || "";
    res = await send({ type: "scheduleBid", url, amount, leadSec, endsAt: end.endsAt, title, dryRun });
  } else {
    const when = new Date($("bWhen").value).getTime();
    if (!(when > Date.now())) return toast("Pick a future time", true);
    res = await send({ type: "scheduleBid", url, amount, when, title, dryRun });
  }
  if (res?.error) return toast(res.error, true);
  toast(dryRun ? "Practice run scheduled. It clicks nothing." : `Bid of ${money(amount)} scheduled.`);
  e.target.reset(); $("bLead").value = 8; bidHow();
};
bidHow();

// ---------- notes ----------
async function renderNotes() {
  const list = (await GHStore.all()).filter((r) => r.notes).sort((a, b) => (b.notesUpdated || 0) - (a.notesUpdated || 0));
  $("noteList").innerHTML = list.length ? list.map((n) => `
    <div class="card" data-key="${esc(n.id)}">
      <a href="${esc(n.url)}" target="_blank" rel="noopener"><b>${esc(n.title || n.url)}</b></a>
      <textarea class="note" rows="3">${esc(n.notes)}</textarea>
      <div class="row"><span class="meta">Edited ${n.notesUpdated ? new Date(n.notesUpdated).toLocaleDateString() : "—"}</span>
      <button class="danger small rm">Delete</button></div>
    </div>`).join("") : `<div class="empty">No notes yet.</div>`;
}
$("noteList").addEventListener("change", async (e) => {
  if (!e.target.classList.contains("note")) return;
  const id = e.target.closest(".card").dataset.key;
  const text = e.target.value;
  await GHStore.update(id, (r) => (r ? { ...r, notes: text, notesUpdated: Date.now() } : undefined));
});
$("noteList").addEventListener("click", async (e) => {
  if (!e.target.classList.contains("rm")) return;
  const id = e.target.closest(".card").dataset.key;
  // Drop the note; drop the whole record if nothing else is kept on it.
  await GHStore.update(id, (r) => (!r ? undefined : r.watched || r.myBids.length ? { ...r, notes: "", notesUpdated: Date.now() } : null));
});

// ---------- settings: your auction sites (M8) ----------
const MODE_NOTE = { fetch: "searched in the background", tab: "searched in a hidden tab", visible: "Search opens the site in a tab you look at (its terms bar automated reading)" };
function siteNote(site) {
  const m = GHSites.searchMode(site);
  const search = m ? MODE_NOTE[m] : "no keyword search link: opens the site's search page";
  const kinds = GHSites.bidKinds(site);
  const bid = !kinds.length ? "bid on the site" : site.capabilities.bid === true ? "bidding from GavelHawk"
    : `bidding from GavelHawk once on in Bidding (${kinds.map((k) => KIND_NAME[k]).join(", ")})`;
  const alerts = site.capabilities?.alerts ? "" : " · no background checks";
  return `${search} · ${bid}${alerts}${site.termsNote ? ". " + site.termsNote : ""}`;
}
async function renderSiteList() {
  const s = await getSettings();
  $("siteList").innerHTML = GHSites.all().slice().sort((a, b) => a.name.localeCompare(b.name)).map((site) => `
    <label><input type="checkbox" data-site="${esc(site.id)}" ${s.enabledSites.includes(site.id) ? "checked" : ""}>
      <b>${esc(site.name)}</b><span class="meta">${esc(siteNote(site))}</span></label>`).join("");
}
// Settings > Bidding: sites whose bid flow is built but not yet run signed in (M9).
async function renderBidSiteList() {
  const s = await getSettings();
  const list = GHSites.all().filter((site) => site.capabilities?.bid && site.capabilities.bid !== true)
    .sort((a, b) => a.name.localeCompare(b.name));
  $("bidSiteList").innerHTML = list.map((site) => `
    <label><input type="checkbox" data-bidsite="${esc(site.id)}" ${s.bidSites.includes(site.id) ? "checked" : ""}>
      <b>Let GavelHawk bid on ${esc(site.name)}</b><span class="meta">${esc(site.bidTerms || "")} Not yet tried signed in.</span></label>`).join("")
    || `<p class="hint">No sites waiting.</p>`;
}
$("bidSiteList").addEventListener("change", async (e) => {
  const id = e.target.dataset.bidsite;
  if (!id) return;
  const cur = await getSettings();
  const on = new Set(cur.bidSites);
  if (e.target.checked) on.add(id); else on.delete(id);
  await chrome.storage.local.set({ settings: { ...cur, bidSites: [...on] } });
  toast(`Bidding on ${GHSites.byId(id).name} ${e.target.checked ? "on. Try a practice run first." : "off."}`);
});
$("siteList").addEventListener("change", async (e) => {
  const id = e.target.dataset.site;
  if (!id) return;
  const cur = await getSettings();
  const on = new Set(cur.enabledSites);
  if (e.target.checked) on.add(id); else on.delete(id);
  await chrome.storage.local.set({ settings: { ...cur, enabledSites: [...on] } });
  toast(`${GHSites.byId(id).name} ${e.target.checked ? "on" : "off"}.`);
});

// ---------- settings ----------
async function loadSettings() {
  const s = await getSettings(), f = $("settingsForm");
  for (const [k, v] of Object.entries(s)) {
    const el = f.elements[k];
    if (!el) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = v;
  }
}
$("settingsForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, cur = await getSettings(), next = { ...cur };  // getSettings drops retired keys
  for (const el of f.elements) {
    if (!el.name) continue;
    next[el.name] = el.type === "checkbox" ? el.checked : el.type === "number" ? parseFloat(el.value) || 0 : el.value.trim();
  }
  if (next.ushipLink && !GH.ushipOk(next.ushipLink))
    return toast("The uShip link must be an https link on uship.com (copy it from uShip's affiliate page).", true);
  if (next.homeZip !== cur.homeZip) {
    // Distances are relative to home, so clear them to be recalculated.
    const recs = await GHStore.all();
    await GHStore.putMany(recs.map((r) => ({ ...r, miles: null })));
  }
  await chrome.storage.local.set({ settings: next });
  $("saved").textContent = "Saved ✓";
  setTimeout(() => ($("saved").textContent = ""), 2000);
};

// Backup format 3 (v0.3+): records replace the old watchlist/notes keys.
$("export").onclick = async () => {
  const { settings, searches, bids } = await chrome.storage.local.get(["settings", "searches", "bids"]);
  const records = await GHStore.all();
  download("gavelhawk-backup.json", JSON.stringify({ format: "gavelhawk", version: 3, exported: new Date().toISOString(),
    settings, searches, bids, records }, null, 2), "application/json");
};
$("import").onchange = async (e) => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!data || typeof data !== "object" || !(data.records || data.watchlist || data.notes || data.settings)) throw 0;
    const keep = ["settings", "searches"];
    await chrome.storage.local.set(Object.fromEntries(keep.filter((k) => data[k]).map((k) => [k, data[k]])));
    // v0.3+ backups carry records; v0.1/v0.2 backups carry watchlist + notes.
    const incoming = Array.isArray(data.records) ? data.records : GHMigrate.fromLegacy(data);
    const valid = incoming.filter((r) => r && typeof r.id === "string" && r.id.includes(":"));
    const merged = [];
    for (const r of valid) merged.push({ ...((await GHStore.get(r.id)) || {}), ...r });
    if (merged.length) await GHStore.putMany(merged);
    toast(`Imported ${merged.length} auction${merged.length === 1 ? "" : "s"}. Scheduled bids aren't imported; set those again.`);
    loadSettings();
  } catch { toast("That file isn't a GavelHawk backup.", true); }
  e.target.value = "";
};

// CSV: export everything, or import rows merged into existing records by id.
$("exportCsvAll").onclick = async () => download(`gavelhawk-auctions-${today()}.csv`, GHQuery.toCSV(await GHStore.all()), "text/csv");
$("importCsv").onchange = async (e) => {
  try {
    const incoming = GHQuery.fromCSV(await e.target.files[0].text());
    if (!incoming.length) throw 0;
    const merged = [];
    for (const r of incoming) {
      const clean = Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined));  // don't overwrite with undefined
      merged.push({ ...((await GHStore.get(r.id)) || {}), ...clean });
    }
    await GHStore.putMany(merged);
    toast(`Imported ${merged.length} auction${merged.length === 1 ? "" : "s"} from CSV.`);
  } catch { toast("That file isn't a GavelHawk CSV export.", true); }
  e.target.value = "";
};

$("checkNow").onclick = async (e) => {
  e.target.textContent = "Checking…"; e.target.disabled = true;
  await send({ type: "checkNow" });
  e.target.textContent = "Check now"; e.target.disabled = false;
};

// ---------- search all sites (M8) ----------
// The background runs the search and writes progress to
// chrome.storage.session "xsearch"; this tab only filters and shows it.
let xState = null, xHidden = {}, xChosen = null;   // xChosen: site ids ticked for the next search
const X_TIP = { fetch: "Read in the background, no tab opens.", tab: "Read in a hidden tab that closes by itself.",
  visible: "Opens in a normal tab for you to look at. Its terms bar automated reading, so GavelHawk doesn't read it.",
  none: "No keyword search link: Search opens the site's own search page." };
const X_STATUS = { waiting: "waiting", searching: "searching…", done: "", error: "couldn't read", opened: "opened in a tab",
  manual: "open site", "not-background": "you look", disabled: "off" };
async function renderXSites() {
  const s = await getSettings();
  const sites = GHSites.all().filter((x) => s.enabledSites.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
  if (xChosen) xChosen = xChosen.filter((id) => s.enabledSites.includes(id));
  const chosen = new Set(xChosen || sites.map((x) => x.id));
  const run = xState?.sites || {};
  $("xSites").innerHTML = sites.length ? sites.map((site) => {
    const r = run[site.id], mode = GHSites.searchMode(site);
    const how = { fetch: "", tab: "in a tab", visible: "you look" }[mode] ?? "open site";
    let st = r ? (r.status === "done" ? `${r.count}` : X_STATUS[r.status] || r.status) : how;
    if (r?.status === "done" && r.mode === "tab" && mode === "fetch") st += " (via tab)";
    const cls = r?.status === "error" ? "err" : r?.status === "done" ? "ok" : "";
    const link = r && !r.mode && r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">open</a>` : "";
    const tip = r?.error ? `Couldn't read it: ${r.error}` : X_TIP[mode || "none"];
    return `<label class="xsite" title="${esc(tip)}"><input type="checkbox" data-xsite="${esc(site.id)}" ${chosen.has(site.id) ? "checked" : ""}>${esc(site.name)} <span class="st ${cls}">${esc(st)}</span>${link}</label>`;
  }).join("") : `<span class="hint">No sites turned on yet. Tap <b>+ Add</b> on a site below, or pick yours in <a href="#settings">Settings</a>.</span>`;
  // Sites that are off: one tap turns each on, so a new user isn't stuck with the first few.
  const off = GHSites.all().filter((x) => !s.enabledSites.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
  $("xOff").hidden = !off.length;
  $("xOff").innerHTML = off.length ? `<span class="hint">Not searched (off):</span>` + off.map((site) =>
    `<button type="button" class="xadd" data-xadd="${esc(site.id)}" title="Turn on ${esc(site.name)}: ${esc(siteNote(site))}">+ Add ${esc(site.name)}</button>`).join("") : "";
  const nudge = $("xNudge");
  nudge.hidden = sites.length > 1;
  nudge.innerHTML = sites.length === 1
    ? `You're only searching <b>${esc(sites[0].name)}</b>. Tap <b>+ Add</b> on the sites below to search them too. No account is needed to search, only to bid.`
    : sites.length === 0 ? `No sites are on. Tap <b>+ Add</b> on the sites below to search them.` : "";
  const sel = $("xSite"), cur = sel.value;
  sel.innerHTML = `<option value="">All</option>` + sites.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
  sel.value = sites.some((x) => x.id === cur) ? cur : "";
}
$("xOff").addEventListener("click", async (e) => {
  const id = e.target.dataset.xadd;
  if (!id) return;
  const cur = await getSettings();
  if (cur.enabledSites.includes(id)) return;
  if (xChosen) xChosen = [...xChosen, id];   // keep a narrowed pick, and include the new site in it
  await chrome.storage.local.set({ settings: { ...cur, enabledSites: [...cur.enabledSites, id] } });
  const name = GHSites.byId(id).name, mode = GHSites.searchMode(id);
  toast(`${name} on.${mode === "visible" ? " It opens in a normal tab when you search, because its terms bar automated reading." : mode ? "" : " It has no keyword search link, so Search opens its search page."}`);
});
$("xSites").addEventListener("change", (e) => {
  if (!e.target.dataset.xsite) return;
  xChosen = [...$("xSites").querySelectorAll("input[data-xsite]:checked")].map((c) => c.dataset.xsite);
});
const xNum = (id) => { const v = $(id).value; return v === "" || isNaN(+v) ? null : +v; };
function readXFilters() {
  return { minPrice: xNum("xPmin"), maxPrice: xNum("xPmax"), endsWithinH: xNum("xEnds"), maxMiles: xNum("xMiles"),
    sites: $("xSite").value ? [$("xSite").value] : null, strict: $("xStrict").checked, hidePickupOnly: $("xPickup").checked,
    hideUnknownMiles: $("xNoMiles").checked,
    sort: $("xSort").value };
}
function loadXFilters(f, siteIds) {
  const set = (id, v) => ($(id).value = v ?? "");
  set("xPmin", f.minPrice); set("xPmax", f.maxPrice); set("xEnds", f.endsWithinH); set("xMiles", f.maxMiles);
  $("xStrict").checked = f.strict !== false; $("xPickup").checked = !!f.hidePickupOnly; $("xNoMiles").checked = !!f.hideUnknownMiles;
  if (f.sort) $("xSort").value = f.sort;
  xChosen = siteIds && siteIds.length ? [...siteIds] : null;
  renderXSites();
}
function xRowHtml(r) {
  const s = settings, site = GHSites.byId(r.site);
  const cost = r.price != null && s ? trueCost(r.price, s, r.miles ?? null).total : null;
  const hidden = !!(xHidden[r.id] || r.hidden);
  const bid = GHSites.bidKinds(GHSites.forUrl(r.url)).length ? `<button class="small" data-x="bid">Bid</button>` : "";
  return `<tr data-id="${esc(r.id)}" class="${hidden ? "is-hidden" : ""}">
    <td>${esc(site?.name || r.site)}</td>
    <td class="title"><a href="${/^https?:\/\//i.test(r.url || "") ? esc(r.url) : "#"}" target="_blank" rel="noopener">${esc(r.title || r.url)}</a></td>
    <td class="num">${money(r.price)}</td>
    <td class="num"><b>${money(cost)}</b></td>
    <td class="num">${esc(r.endsAt ? timeLeft(r.endsAt) : "—")}</td>
    <td>${esc(r.location || "—")}${r.pickupOnly ? ' <span class="hint">pickup only</span>' : ""}</td>
    <td class="num ${r.miles != null && s && r.miles > s.maxMiles ? "far" : ""}">${r.miles ?? "—"}</td>
    <td class="acts">${bid}<button class="secondary small" data-x="watch">${r.watched ? "Unwatch" : "Watch"}</button>
      <button class="secondary small" data-x="hide">${hidden ? "Unhide" : "Hide"}</button></td></tr>`;
}
function renderX() {
  renderXSites();
  const all = xState?.results || [];
  const f = readXFilters();
  const rows = GHXSearch.sort(GHXSearch.filter(all, { ...f, showHidden: $("xShowHidden").checked }, xHidden, xState?.q), f.sort);
  $("xRows").innerHTML = rows.length ? rows.slice(0, 500).map(xRowHtml).join("")
    : `<tr><td colspan="8" class="empty">${!xState ? "Search once and every site you use answers here." : xState.done ? (all.length ? "Nothing matches these filters." : "No results.") : "Searching…"}</td></tr>`;
  const hiddenN = all.length - GHXSearch.filter(all, { showHidden: false }, xHidden).length;
  const unknownN = f.maxMiles != null && !f.hideUnknownMiles ? rows.filter((r) => r.miles == null).length : 0;
  $("xCount").textContent = xState ? `${rows.length} of ${all.length} results for "${xState.q}"${hiddenN ? ` · ${hiddenN} hidden` : ""}` +
    `${unknownN ? ` · ${unknownN} with unknown distance shown (tick Hide unknown distance to drop them)` : ""}` +
    `${xState.done ? "" : " · still searching (miles fill in when it finishes)"}` : "";
  const hid = Object.entries(xHidden).sort((a, b) => b[1].at - a[1].at);
  $("xHiddenN").textContent = hid.length;
  $("xHiddenList").innerHTML = hid.length ? hid.slice(0, 200).map(([id, h]) => `
    <div class="card" data-id="${esc(id)}"><a href="${/^https?:\/\//i.test(h.url || "") ? esc(h.url) : "#"}" target="_blank" rel="noopener">${esc(h.title || h.url)}</a>
      <div class="row"><span class="meta">${esc(GHSites.byId(h.site)?.name || h.site)} · hidden ${new Date(h.at).toLocaleDateString()}</span>
      <button class="secondary small" data-x="unhide">Unhide</button></div></div>`).join("") : `<div class="empty">Nothing hidden.</div>`;
}
async function runXSearch() {
  const q = $("xQ").value.trim();
  if (!q) return toast("Type something to search for.", true);
  const res = await send({ type: "crossSearch", q, siteIds: xChosen });
  if (res?.error) toast(res.error, true);
}
$("xForm").onsubmit = (e) => { e.preventDefault(); runXSearch(); };
$("xTabs").onclick = async () => {
  const q = $("xQ").value.trim();
  if (!q) return toast("Type something to search for.", true);
  const r = await send({ type: "openSearchTabs", q, siteIds: xChosen });
  toast(`Opened ${r?.opened || 0} tab${r?.opened === 1 ? "" : "s"}.`);
};
$("xSave").onclick = async () => {
  const q = $("xQ").value.trim();
  if (!q) return toast("Type something to search for first.", true);
  // Store build: a saved search only alerts on sites whose terms allow background checks.
  const s = await getSettings();
  if (!GHXSearch.plan(GHSites.all(), q, s.enabledSites, { siteIds: xChosen, background: true }).some((st) => st.mode))
    return toast("None of these sites allow background checks in their terms, so a saved search can't alert you here. On GSA Auctions, open its search page and press Save this search in the GavelHawk bar.", true);
  const { sort, ...filters } = readXFilters();
  await send({ type: "saveSearch", search: { kind: "cross", name: q, q, siteIds: xChosen, filters: { ...filters, sort } } });
  toast(`Saved "${q}". You'll get a notification when new lots show up.`);
};
$("xFilters").addEventListener("input", debounce(renderX, 150));
$("xFilters").addEventListener("change", renderX);
$("xRows").addEventListener("click", async (e) => {
  const act = e.target.dataset.x, tr = e.target.closest("tr");
  if (!act || !tr) return;
  const r = (xState?.results || []).find((x) => x.id === tr.dataset.id);
  if (!r) return;
  if (act === "hide") {
    if (xHidden[r.id]) await send({ type: "unhideItem", id: r.id });
    else if (r.hidden) {   // hidden from the Auctions tab
      await GHStore.update(r.id, (x) => (x ? { ...x, hidden: false } : undefined));
      r.hidden = false; renderX();
    } else { await send({ type: "hideItem", item: r }); toast("Hidden from your searches."); }
  } else if (act === "watch") {
    const res = await send({ type: "toggleWatch", item: r });
    r.watched = !!res?.watching; renderX();
  } else if (act === "bid") {
    $("bUrl").value = r.url; resetBidBtn();
    // Pick a "when" the site's terms allow (BidSpotter, Public Surplus: now only).
    const kinds = GHSites.bidKinds(GHSites.forUrl(r.url));
    if (!kinds.includes($("bHow").value)) { $("bHow").value = kinds.includes("snipe") ? "snipe" : kinds[0] || "now"; bidHow(); }
    location.hash = "#bids"; $("bAmt").focus();
    const why = bidBlock(r.url, $("bHow").value);
    if (why) toast(why, true);
  }
});
$("xHiddenList").addEventListener("click", (e) => {
  if (e.target.dataset.x === "unhide") send({ type: "unhideItem", id: e.target.closest(".card").dataset.id });
});
async function initX() {
  xHidden = (await chrome.storage.local.get("searchHidden")).searchHidden || {};
  xState = (await chrome.storage.session.get("xsearch")).xsearch || null;
  if (xState?.q) $("xQ").value = xState.q;
  renderX();
}

// ---------- getting-started tips ----------
async function renderWelcome() {
  const { tipsDismissed } = await chrome.storage.local.get("tipsDismissed");
  $("welcome").hidden = !!tipsDismissed;
}
$("welcomeClose").onclick = () => chrome.storage.local.set({ tipsDismissed: true });
$("showTips").onclick = async () => { await chrome.storage.local.remove("tipsDismissed"); location.hash = "#auctions"; scrollTo(0, 0); };

// ---------- pickups (M10.5) ----------
const shipBtn = (siteId) => {
  const link = settings && GH.shipQuoteLink(settings, siteId);
  return link ? `<a class="shipq" href="${esc(link)}" target="_blank" rel="noopener sponsored">Get a shipping quote (uShip)</a> <span class="meta">Affiliate link</span>` : "";
};
const dateIn = (ms) => (ms == null ? "" : ymd(ms));
async function renderPickups() {
  settings = settings || await getSettings();
  const trips = (await send({ type: "pickupPlan" }).catch(() => null)) || [];
  const n = trips.reduce((a, t) => a + t.items.length, 0);
  $("pickupCount").textContent = n ? `${n} win${n === 1 ? "" : "s"} to collect in ${trips.length} trip${trips.length === 1 ? "" : "s"}` : "";
  $("pickupList").innerHTML = n ? trips.map((t, i) => `
    <div class="card trip">
      <b>Trip ${i + 1}${t.where ? ": " + esc(t.where) : ""}</b>
      <div class="meta">${t.items.length} pickup${t.items.length === 1 ? "" : "s"}${t.milesFromHome != null ? ` · about ${esc(t.milesFromHome)} mi from home` : ""}${t.deadline ? ` · first deadline <b>${esc(new Date(t.deadline).toLocaleDateString())}</b>${t.deadline < Date.now() ? ' <span class="far">passed</span>' : ""}` : " · no deadline set"}</div>
      <ul class="pickups">${t.items.map((r) => `<li data-id="${esc(r.id)}">
        <a href="${/^https?:\/\//i.test(r.url || "") ? esc(r.url) : "#"}" target="_blank" rel="noopener">${esc(r.title || r.url)}</a>
        <span class="meta">${esc(siteName(r.site))}${r.finalPrice != null ? " · won for " + money(r.finalPrice) : ""}${r.location ? " · " + esc(r.location) : ""}</span>
        <label class="meta">Pick up by <input type="date" class="pickBy" value="${esc(dateIn(r.pickupBy))}"></label>
        <span class="meta">${r.pickupBySource === "page" ? "read from the listing" : r.pickupBySource === "you" ? "set by you" : "not set"}</span>
        <button class="secondary small pickedUp">Picked up</button> ${shipBtn(r.site)}</li>`).join("")}</ul>
    </div>`).join("") : `<div class="empty">No wins waiting for pickup. When an auction you bid on is marked Won, it shows here.</div>`;
}
$("pickupList").addEventListener("change", async (e) => {
  if (!e.target.classList.contains("pickBy")) return;
  const id = e.target.closest("li").dataset.id, v = e.target.value;
  // Local noon on the day you pick, so time zones can't move it a day.
  const ms = v ? new Date(v + "T12:00:00").getTime() : null;
  await send({ type: "setPickup", id, pickupBy: ms });
});
$("pickupList").addEventListener("click", async (e) => {
  if (!e.target.classList.contains("pickedUp")) return;
  await send({ type: "setPickup", id: e.target.closest("li").dataset.id, pickedUp: true });
  toast("Marked picked up.");
});
$("pickupIcs").onclick = async () => {
  const r = await send({ type: "pickupIcs" });
  if (!r?.count) return toast("No pickup deadlines to export yet. Set a date on a win first.", true);
  download(`gavelhawk-pickups-${today()}.ics`, r.text, "text/calendar");
  toast(`Exported ${r.count} pickup deadline${r.count === 1 ? "" : "s"}.`);
};

// ---------- past closes (M10.4) ----------
const compLine = (r) => r.n ? `Similar past closes: median <b>${money(r.median)}</b> from ${r.n} lot${r.n === 1 ? "" : "s"} (${money(r.low)} to ${money(r.high)})` : "No similar closes saved yet.";
async function renderComps() {
  const all = (await send({ type: "compsAll" }).catch(() => null)) || [];
  $("compCount").textContent = all.length ? `(${all.length})` : "";
  $("compRows").innerHTML = all.length ? all.slice(0, 300).map((c) => `<tr data-id="${esc(c.id)}">
    <td class="title"><a href="${/^https?:\/\//i.test(c.url || "") ? esc(c.url) : "#"}" target="_blank" rel="noopener">${esc(c.title)}</a></td>
    <td>${esc(siteName(c.site))}</td><td class="num">${money(c.price)}</td>
    <td class="num">${c.endedAt ? esc(new Date(c.endedAt).toLocaleDateString()) : "—"}</td>
    <td><button class="danger small rmComp">Remove</button></td></tr>`).join("")
    : `<tr><td colspan="5" class="empty">None yet. Watch lots you're curious about; when they close, their prices land here.</td></tr>`;
}
$("compForm").onsubmit = async (e) => {
  e.preventDefault();
  const r = await send({ type: "comps", title: $("compQ").value, limit: 12 });
  $("compResult").innerHTML = `<p>${compLine(r)}</p>` + (r.n ? `<ul>${r.matches.map((m) => `<li><a href="${/^https?:\/\//i.test(m.url || "") ? esc(m.url) : "#"}" target="_blank" rel="noopener">${esc(m.title)}</a> · ${money(m.price)}${m.endedAt ? " · " + esc(new Date(m.endedAt).toLocaleDateString()) : ""}</li>`).join("")}</ul>` : "");
};
$("compRows").addEventListener("click", (e) => {
  if (e.target.classList.contains("rmComp")) send({ type: "removeComp", id: e.target.closest("tr").dataset.id });
});


// ---------- agents (M11) ----------
// Switches live in chrome.storage.local "agent" (not in settings, so backups
// and agents can't turn them on). Bid requests are confirmed here.
async function loadAgent() {
  const c = GHAgent.cleanCfg((await chrome.storage.local.get("agent")).agent);
  $("agentApi").checked = c.api; $("agentBids").checked = c.bids; $("agentBridge").checked = c.bridge;
  $("agentBridgeUrl").value = c.bridgeUrl; $("agentToken").value = c.token;
  for (const id of ["agentBids", "agentBridge"]) $(id).disabled = !c.api;
}
async function saveAgent(patch) {
  const cur = GHAgent.cleanCfg((await chrome.storage.local.get("agent")).agent);
  await chrome.storage.local.set({ agent: { ...cur, ...patch } });
}
$("agentBox").addEventListener("change", async (e) => {
  const key = { agentApi: "api", agentBids: "bids", agentBridge: "bridge" }[e.target.id];
  if (!key) return;
  await saveAgent({ [key]: e.target.checked });
  toast({ api: "Agent API", bids: "Agent bid requests", bridge: "Local bridge" }[key] + (e.target.checked ? " on." : " off."));
});
$("agentForm").onsubmit = async (e) => {
  e.preventDefault();
  const url = $("agentBridgeUrl").value.trim() || GHAgent.DEFAULT_CFG.bridgeUrl;
  if (!GHAgent.bridgeUrlOk(url)) return toast("Use ws://127.0.0.1:<port>/ext for this computer, or a wss:// address.", true);
  await saveAgent({ bridgeUrl: url, token: $("agentToken").value.trim() });
  $("agentSaved").textContent = "Saved ✓";
  setTimeout(() => ($("agentSaved").textContent = ""), 2000);
};
const BRIDGE_STATE = { off: "off", connecting: "connecting…", connected: "connected ✓", disconnected: "not connected (is the bridge running?)",
  "bad-token": "the bridge refused the token", error: "couldn't connect" };
async function renderAgentState() {
  const { agentBridge: b, agentLog: log = [] } = await chrome.storage.session.get(["agentBridge", "agentLog"]);
  $("agentBridgeState").textContent = BRIDGE_STATE[b?.state] || "off";
  const last = log.at(-1);
  $("agentLogLine").textContent = last ? `Last agent call: ${last.tool} (${last.ok ? "ok" : last.code}) at ${new Date(last.at).toLocaleTimeString()}, ${log.length} this session.` : "";
}
const KIND_TEXT = { now: "now", at: "at a set time", snipe: "seconds before close" };
async function renderAgentReqs() {
  const reqs = (await send({ type: "agentRequests" })) || {};
  const list = Object.entries(reqs).sort((a, b) => a[1].at - b[1].at);
  $("agentReqWrap").hidden = !list.length;
  $("agentReqs").innerHTML = list.map(([id, q]) => {
    const fires = q.kind === "now" ? "right after you confirm" : new Date(q.when || q.endsAt - q.leadSec * 1000).toLocaleString();
    return `<div class="card" data-id="${esc(id)}">
      <div><b>${money(q.amount)}</b> ${esc(KIND_TEXT[q.kind] || q.kind)}${q.kind === "snipe" ? ` (${esc(q.leadSec)}s)` : ""} on
        ${/^https:\/\//i.test(q.url) ? `<a href="${esc(q.url)}" target="_blank" rel="noopener">${esc(q.title || q.url)}</a>` : esc(q.title || q.url)}</div>
      <div class="meta">Fires ${esc(fires)} · asked ${esc(new Date(q.at).toLocaleString())}</div>
      ${q.reason ? `<div class="meta">The agent's reason (its words, not checked): ${esc(q.reason)}</div>` : ""}
      ${q.budgetWarning ? `<div class="meta status-out">${esc(q.budgetWarning)}</div>` : ""}
      <div class="row"><button class="small agentYes">Confirm this bid</button> <button class="secondary small agentNo">Decline</button></div></div>`;
  }).join("");
}
$("agentReqs").addEventListener("click", async (e) => {
  const card = e.target.closest(".card");
  if (!card) return;
  if (e.target.classList.contains("agentNo")) { await send({ type: "agentDecline", id: card.dataset.id }); toast("Declined. Nothing was bid."); }
  if (e.target.classList.contains("agentYes")) {
    const r = await send({ type: "agentConfirm", id: card.dataset.id });
    toast(r?.error || "Confirmed. It's under Scheduled bids now.", !!r?.error);
  }
  renderAgentReqs();
});

// ---------- live updates ----------
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === "session") {
    if (ch.xsearch) { xState = ch.xsearch.newValue || null; renderX(); }
    if (ch.agentBridge || ch.agentLog) renderAgentState();
    return;
  }
  if (ch.agent) { loadAgent(); }
  if (ch.agentRequests) renderAgentReqs();
  if (ch.settings) { getSettings().then((v) => { settings = v; }); renderSiteList(); renderBidSiteList(); renderXSites(); }
  if (ch.tipsDismissed) renderWelcome();
  if (ch.searchHidden) { xHidden = ch.searchHidden.newValue || {}; renderX(); }
  if (ch.storeRev || ch.settings) { reload(); renderBudget(); renderPickups(); }
  if (ch.searches) renderSearches();
  if (ch.bids) { renderBids(); renderBudget(); }
  if (ch.comps) renderComps();
  if (ch.lastBidResult) renderLastBid();
  if (ch.views) { customViews = ch.views.newValue || {}; renderViews(); }
});
setInterval(render, 60000); // keep "time left" current
(async () => {
  customViews = (await chrome.storage.local.get("views")).views || {};
  renderViews();
  showTab(); loadSettings(); renderSearches(); renderBids(); renderLastBid(); renderSiteList(); renderBidSiteList();
  initX(); renderWelcome(); renderComps(); renderPickups();
  loadAgent(); renderAgentState(); renderAgentReqs();
  await loadAuctions();
  renderBudget();
})();
