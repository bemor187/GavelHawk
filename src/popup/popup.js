const $ = (id) => document.getElementById(id);
const send = (m) => chrome.runtime.sendMessage(m);
const isListingUrl = (u) => GHSites.isListingUrl(u || "");
const fmt = (ms) => new Date(ms).toLocaleString(undefined,
  { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });

let end = null;        // { endsAt, exact, clockSkewMs, title, url } for the URL in the box

async function refresh() {
  const { bids = {} } = await chrome.storage.local.get("bids");
  const list = $("list");
  list.innerHTML = "";
  for (const [id, b] of Object.entries(bids).sort((a, z) => a[1].when - z[1].when)) {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = (b.dryRun ? "Practice · " : "") + `$${b.amount} · ` + (b.leadSec
      ? `${b.leadSec}s before close${b.armed ? " (armed)" : ""} · ${fmt(b.endsAt)}`
      : new Date(b.when).toLocaleString());
    span.title = b.title || b.url;
    const x = document.createElement("button");
    x.className = "secondary small";
    x.textContent = "Cancel";
    x.onclick = async () => { await send({ type: "cancelBid", id }); refresh(); };
    li.append(span, x);
    list.appendChild(li);
  }
}

function showEnd() {
  const el = $("ends");
  if (!end) { el.textContent = ""; return; }
  if (!end.endsAt) { el.textContent = "Couldn't read the closing time. Refresh the listing tab and reopen this, or use “At a set time…”."; return; }
  const lead = $("lead").value;
  const left = end.endsAt - (Date.now() + (end.clockSkewMs || 0));
  const h = Math.floor(left / 3600000), m = Math.floor((left % 3600000) / 60000), s = Math.floor((left % 60000) / 1000);
  el.innerHTML = "";
  const line1 = document.createElement("div");
  line1.append("Closes ", Object.assign(document.createElement("b"), { textContent: fmt(end.endsAt) }),
    left > 0 ? ` (in ${h ? h + "h " : ""}${m}m ${s}s)` : " (closed)");
  el.appendChild(line1);
  if (lead !== "custom" && left > 0) {
    const line2 = document.createElement("div");
    line2.textContent = `Bid goes in at ${fmt(end.endsAt - lead * 1000)}` + (end.exact ? "" : " (time to the minute only)");
    el.appendChild(line2);
  }
  if (end.clockSkewMs != null && Math.abs(end.clockSkewMs) >= 1000) {
    const warn = document.createElement("div");
    warn.textContent = `Your PC clock is ${(Math.abs(end.clockSkewMs) / 1000).toFixed(1)}s ${end.clockSkewMs > 0 ? "slow" : "fast"}; GavelHawk corrects for it.`;
    el.appendChild(warn);
  }
}

// Load the close time: from the open tab when it's this listing, otherwise
// the background reads it in a hidden tab.
let loadSeq = 0;
async function loadEnd(url, tabId) {
  const seq = ++loadSeq;
  end = null;
  if (!isListingUrl(url)) { showEnd(); return; }
  $("ends").textContent = "Loading closing time…";
  let r = null;
  // The open tab answers fastest. It can't when it was opened before
  // GavelHawk was installed or reloaded (no content script yet: "Receiving end
  // does not exist"), so fall back to reading the listing in a hidden tab.
  if (tabId != null) {
    try { r = await chrome.tabs.sendMessage(tabId, { type: "getEnd" }); } catch {}
    if (!r?.endsAt && seq === loadSeq) $("ends").textContent = "Loading closing time (reading the listing in the background)…";
  }
  if (!r?.endsAt) {
    try { r = await send({ type: "getEnd", url }); } catch {}
  }
  if (seq !== loadSeq) return;
  end = r || { endsAt: null };
  if (r?.title) $("f").dataset.title = r.title;
  showEnd();
}

chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => {
  // A supported site but not a listing: offer to read it as an account page (M3.3).
  if (t?.url && GHSites.forUrl(t.url)?.readAccountPages && !isListingUrl(t.url)) {
    $("acct").classList.remove("hidden");
    $("acctRead").onclick = async () => {
      $("acctMsg").textContent = "Reading…";
      let r = null;
      try { r = await chrome.tabs.sendMessage(t.id, { type: "readAccount", kind: $("acctKind").value }); } catch {}
      if (!r) { $("acctMsg").textContent = "Couldn't read the page. Refresh it and try again."; return; }
      if (!r.items.length) { $("acctMsg").textContent = "No auctions found on this page."; return; }
      const res = await send({ type: "importAccount", site: r.site, items: r.items });
      $("acctMsg").textContent = `Read ${res.imported} auction${res.imported === 1 ? "" : "s"} into your dashboard.`;
    };
  }
  if (t?.url && isListingUrl(t.url)) {
    $("url").value = t.url;
    $("f").dataset.title = t.title || "";
    loadEnd(t.url, t.id);
  }
});
$("url").onchange = () => { loadEnd($("url").value.trim()); showCost(); };
// True cost of the amount you type: premium, tax and (if set) pickup gas.
let costSeq = 0;
async function showCost() {
  const seq = ++costSeq, url = $("url").value.trim(), amount = parseFloat($("amount").value);
  if (!isListingUrl(url) || !(amount > 0)) { $("cost").textContent = ""; return; }
  const [c, b] = await Promise.all([send({ type: "costAt", url, amount }).catch(() => null),
    send({ type: "budget", url, amount }).catch(() => null)]);
  if (seq !== costSeq) return;
  $("cost").textContent = [c ? GH.costLine(c) : "", b?.warning || ""].filter(Boolean).join(" ");
  $("cost").classList.toggle("bad", !!b?.over);
}
// Over your budget cap: the first press warns, the second schedules (M10.3).
let budgetOk = null;
$("amount").addEventListener("input", showCost);

// Remember the last lead time picked.
chrome.storage.local.get("lastLead").then(({ lastLead }) => { if (lastLead) $("lead").value = lastLead; onLead(); });
function onLead() {
  const custom = $("lead").value === "custom";
  $("when").classList.toggle("hidden", !custom);
  $("when").required = custom;
  showEnd();
}
$("lead").onchange = () => { chrome.storage.local.set({ lastLead: $("lead").value }); onLead(); };
setInterval(showEnd, 1000);

$("f").onsubmit = async (e) => {
  e.preventDefault();
  const url = $("url").value.trim();
  const amount = parseFloat($("amount").value);
  const lead = $("lead").value;
  if (!isListingUrl(url)) return alert("Enter a listing URL from a supported site (" + GHSites.all().map((s) => s.name).join(", ") + ")");
  {
    const site = GHSites.forUrl(url), kind = lead === "custom" ? "at" : "snipe";
    const { settings } = await chrome.storage.local.get("settings");
    if (!GHSites.canBid(site, kind, settings || {})) {
      if (!site.capabilities?.bid) return alert(`GavelHawk tracks ${site.name} but doesn't bid there. Use Watch on the listing page.`);
      if (!GHSites.canBid(site, kind, { bidSites: [site.id] }))
        return alert(`${site.name}'s terms rule out timed bids. Use Bid now in the dashboard (Bids tab).`);
      return alert(`Bidding on ${site.name} is off. Turn it on in Dashboard > Settings > Bidding.`);
    }
  }
  if (!(amount > 0)) return alert("Enter a bid amount");
  if (!$("dry").checked) {
    const b = await send({ type: "budget", url, amount }).catch(() => null);
    const sig = url + "|" + amount;
    if (b?.over && budgetOk !== sig) {
      budgetOk = sig;
      $("cost").textContent = b.warning + " Press again to schedule anyway.";
      $("cost").classList.add("bad");
      $("submit").textContent = "Schedule anyway";
      return;
    }
  }
  budgetOk = null;
  $("submit").textContent = $("dry").checked ? "Schedule practice run" : "Schedule bid";
  const title = $("f").dataset.title || "";
  if (lead === "custom") {
    // Practice runs only exist for "N s before close"; never let a ticked
    // practice box turn into a real set-time bid.
    if ($("dry").checked) return alert("Practice runs work with “N s before close” only. Untick Practice run or pick a lead time.");
    const when = new Date($("when").value).getTime();
    if (!(when > Date.now())) return alert("Pick a future time");
    await send({ type: "scheduleBid", url, amount, when, title });
  } else {
    if (!end?.endsAt) return alert("Closing time not loaded yet. Wait a moment, or use “At a set time…”.");
    if (end.endsAt - lead * 1000 <= Date.now() + 15000) return alert("Too close to the end to schedule. Bid on the page instead.");
    const dryRun = $("dry").checked;
    await send({ type: "scheduleBid", url, amount, title, endsAt: end.endsAt, leadSec: +lead, ...(dryRun ? { dryRun } : {}) });
  }
  $("amount").value = "";
  showCost();
  refresh();
};
$("dash").onclick = () => chrome.runtime.openOptionsPage();
const dashUrl = (hash) => chrome.runtime.getURL("src/dashboard/dashboard.html") + hash;
$("xsearch").onclick = () => chrome.tabs.create({ url: dashUrl("#search") });
// Tell new users how many sites are on at first, and where to add more.
async function showSitesHint() {
  const { settings } = await chrome.storage.local.get("settings");
  const on = Array.isArray(settings?.enabledSites) && settings.enabledSites.length ? settings.enabledSites : ["gsaauctions", "publicsurplus", "bidspotter"];
  const total = GHSites.all().length, el = $("sitesHint");
  el.textContent = "";
  el.append(`Searching ${on.length} of ${total} sites. `);
  if (on.length < total) {
    const a = Object.assign(document.createElement("a"), { href: "#", textContent: "Add more sites" });
    a.onclick = (e) => { e.preventDefault(); chrome.tabs.create({ url: dashUrl("#settings") }); };
    el.append(a, ". No account needed to search.");
  }
}
$("check").onclick = async (e) => {
  e.target.textContent = "Checking…";
  await send({ type: "checkNow" });
  e.target.textContent = "Check now";
};
// Last timed-bid result, so it's visible even if Windows hides the notification.
async function showLast() {
  const { lastBidResult: r } = await chrome.storage.local.get("lastBidResult");
  const el = $("last");
  if (!r) { el.textContent = ""; return; }
  el.textContent = `Last: ${r.title}. ${r.message} (${new Date(r.at).toLocaleString()})`;
  el.className = "ends " + (/FAILED/.test(r.title) ? "bad" : "good");
}
$("dry").onchange = () => { $("submit").textContent = $("dry").checked ? "Schedule practice run" : "Schedule bid"; };
chrome.storage.onChanged.addListener((ch) => { if (ch.bids) refresh(); if (ch.lastBidResult) showLast(); if (ch.settings) showSitesHint(); });
refresh(); showLast(); showSitesHint();
// Exposed for tests (tests/e2e_snipe.py).
globalThis.loadEnd = loadEnd;
