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

function rowHtml(it) {
  const s = settings;
  const cost = it.price != null ? trueCost(it.price, it.premiumPct != null ? { ...s, buyerPremiumPct: it.premiumPct } : s).total : null;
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
  $("searchList").innerHTML = list.length ? list.map((x) => `
    <div class="card" data-id="${esc(x.id)}">
      <b>${esc(x.name)}</b>
      <div class="meta">${x.maxPrice ? "Under " + money(x.maxPrice) + " · " : ""}${(x.seen || []).length} seen · checked ${ago(x.lastChecked)}</div>
      <div class="row"><a href="${esc(x.url)}" target="_blank" rel="noopener"><button class="secondary small">Open</button></a>
      <button class="danger small rm">Delete</button></div>
    </div>`).join("") : `<div class="empty">No saved searches yet.</div>`;
}
$("searchList").addEventListener("click", async (e) => {
  if (!e.target.classList.contains("rm")) return;
  const id = e.target.closest(".card").dataset.id;
  const { searches = {} } = await chrome.storage.local.get("searches");
  delete searches[id];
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
$("bidRows").addEventListener("click", async (e) => {
  if (e.target.classList.contains("rm")) await send({ type: "cancelBid", id: e.target.closest("tr").dataset.id });
});
$("bidForm").onsubmit = async (e) => {
  e.preventDefault();
  const url = $("bUrl").value.trim(), amount = parseFloat($("bAmt").value), when = new Date($("bWhen").value).getTime();
  if (!GHSites.isListingUrl(url)) return toast("Enter a listing URL from a supported site", true);
  if (!GHSites.can(url, "bid")) return toast(`GavelHawk tracks ${GHSites.forUrl(url).name} but can't bid there yet`, true);
  if (!(when > Date.now())) return toast("Pick a future time", true);
  const rid = GHSites.recordId(url);
  const title = (rid && (await GHStore.get(rid))?.title) || "";
  await send({ type: "scheduleBid", url, amount, when, title });
  e.target.reset();
};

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

// ---------- live updates ----------
chrome.storage.onChanged.addListener((ch) => {
  if (ch.storeRev || ch.settings) reload();
  if (ch.searches) renderSearches();
  if (ch.bids) renderBids();
  if (ch.views) { customViews = ch.views.newValue || {}; renderViews(); }
});
setInterval(render, 60000); // keep "time left" current
(async () => {
  customViews = (await chrome.storage.local.get("views")).views || {};
  renderViews();
  showTab(); loadSettings(); renderSearches(); renderBids();
  await loadAuctions();
})();
