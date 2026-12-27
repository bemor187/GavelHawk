// Bidding beyond GovDeals (M9): which sites may bid and how, the owner's
// switch, and the bid flows run against FAKE pages (tests/fixtures/*/
// lot-bidbox.html etc.). No real site is touched.
module.exports = ({ test, assert, loadScripts, read, FIX }) => {
  const fs = require("fs"), path = require("path"), vm = require("vm");
  const { parseHTML } = require("../lib/minidom");
  const SITES = path.join(__dirname, "..", "..", "src", "sites");
  const ids = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js", ...ids.map((d) => `src/sites/${d}/adapter.js`)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Terms read 2026-12-21: these ban bots or automated access, so they stay track only.
  const BANNED = ["allsurplus", "hibid", "proxibid", "ebay", "liveauctioneers", "municibid"];
  const LOT = {
    govdeals: "https://www.govdeals.com/en/asset/4321/1001",
    gsaauctions: "https://www.gsaauctions.gov/auctions/preview/385400",
    bidspotter: "https://www.bidspotter.com/en-us/auction-catalogues/bidworx/catalogue-id-bidwor10042/lot-34a17fa6-81cc-4c06-84df-b511015795ff",
    publicsurplus: "https://www.publicsurplus.com/sms/auction/view?auc=4142442"
  };

  test("bid kinds per site follow each site's terms", () => {
    const { GHSites } = loadScripts(ALL);
    const kinds = (id) => GHSites.bidKinds(id).join(",");
    assert.equal(kinds("govdeals"), "", "store build: Liquidity Services agreement bans robots");
    assert.equal(kinds("gsaauctions"), "now,at,snipe");
    assert.equal(kinds("bidspotter"), "now", "BidSpotter bans sniping");
    assert.equal(kinds("publicsurplus"), "now", "Public Surplus bans robots that monitor pages");
    for (const id of BANNED) {
      assert.equal(kinds(id), "", id);
      const s = GHSites.byId(id);
      assert.equal(s.capabilities.bid, false, id);
      assert.equal(s.findBidControls().input, null, id);
      assert.ok(/track only|bid on the site/i.test(s.bidTerms || ""), id + " says why it's track only");
    }
  });

  test("unverified sites bid only after the owner turns them on", () => {
    const { GHSites, GH } = loadScripts(ALL);
    const off = GH.cleanSettings({}), on = GH.cleanSettings({ bidSites: ["gsaauctions", "bidspotter", "publicsurplus", "hibid"] });
    assert.deepEqual(Array.from(off.bidSites), []);
    for (const id of ["gsaauctions", "bidspotter", "publicsurplus"]) {
      assert.equal(GHSites.canBid(LOT[id], "now", off), false, id + " off by default");
      assert.equal(GHSites.canBid(LOT[id], "now", on), true, id + " on");
    }
    assert.equal(GHSites.canBid(LOT.gsaauctions, "snipe", on), true);
    assert.equal(GHSites.canBid(LOT.gsaauctions, "at", on), true);
    assert.equal(GHSites.canBid(LOT.bidspotter, "snipe", on), false);
    assert.equal(GHSites.canBid(LOT.bidspotter, "at", on), false);
    assert.equal(GHSites.canBid(LOT.publicsurplus, "at", on), false);
    assert.equal(GHSites.canBid("https://hibid.com/lot/288264275/x", "now", on), false, "a switch can't open a banned site");
    // Store build: GovDeals takes no bids from GavelHawk, even with a switch.
    for (const k of ["now", "at", "snipe"]) assert.equal(GHSites.canBid(LOT.govdeals, k, { bidSites: ["govdeals"] }), false, k);
    assert.equal(GHSites.canBid("https://example.com/x", "now", on), false);
    assert.equal(GHSites.canBid(LOT.govdeals, "later", on), false, "unknown kind");
  });

  // ---------- the content script on a fake page ----------
  // chrome.* stub: storage holds settings; messages to the background are
  // logged; runtime.connect gives a port the test drives (snipes).
  function loadContent(fixture, url, { bidSites = [] } = {}) {
    const html = fs.readFileSync(path.join(FIX, fixture), "utf8");
    const { window, document } = parseHTML(html, url);
    const store = { settings: { bidSites, enabledSites: ["govdeals", "gsaauctions", "bidspotter", "publicsurplus"] } };
    const sent = [], ports = [];
    let onMessage = null;
    const replies = { isWorkerTab: true, takeVerify: null };
    const chrome = {
      storage: {
        local: {
          async get(k) { const keys = [].concat(k); return Object.fromEntries(keys.filter((x) => x in store).map((x) => [x, store[x]])); },
          async set(o) { Object.assign(store, o); }
        },
        onChanged: { addListener() {} }
      },
      runtime: {
        sendMessage: async (m) => { sent.push(m); return replies[m.type] ?? true; },
        onMessage: { addListener(fn) { onMessage = fn; } },
        connect() {
          const port = { out: [], onMessage: { addListener(fn) { port.fn = fn; } }, onDisconnect: { addListener() {} },
            postMessage(m) { port.out.push(m); } };
          ports.push(port);
          return port;
        },
        getURL: (p) => "chrome-extension://test/" + p
      }
    };
    const ctx = { window, document, location: window.location, console, URL, setTimeout, clearTimeout, setInterval, clearInterval,
      HTMLInputElement: window.HTMLInputElement, Event: window.Event, chrome };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const s of [...ALL, "src/content/content.js"]) vm.runInContext(read(s), ctx, { filename: s });
    // Ask the content script like the background does; resolves with its reply.
    const ask = (msg) => new Promise((resolve) => { const keep = onMessage(msg, {}, resolve); if (keep !== true) resolve(undefined); });
    return { document, window, sent, ports, replies, store, ask, ctx };
  }
  // Clicks the fake page reacts to, standing in for the site's own scripts.
  const on = (el, fn) => el.addEventListener("click", fn);
  const show = (el) => { el.removeAttribute("hidden"); el.setAttribute("style", ""); };

  test("BidSpotter (fake page): Bid now types, presses Place Bid, confirms once, never Buy it now; old page text is no answer", async () => {
    const p = loadContent("bidspotter/lot-bidbox.html", LOT.bidspotter, { bidSites: ["bidspotter"] });
    const d = p.document, log = [];
    on(d.getElementById("timedBidButton"), () => { log.push("place:" + d.getElementById("timedBidAmount").value); show(d.getElementById("confirmModal")); });
    on(d.getElementById("timedBidConfirmationButton"), () => { log.push("confirm"); d.getElementById("status").textContent = "Your bid has been placed."; });
    on(d.getElementById("buyItNowSubmitButton"), () => log.push("BUY"));
    on(d.getElementById("buyItNowConfirmationButton"), () => log.push("BUY-CONFIRM"));
    const r = await p.ask({ type: "placeBid", amount: 350, kind: "now" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.confirmed, true);
    assert.deepEqual(log, ["place:350", "confirm"]);
  });

  test("BidSpotter (fake page): refuses snipes and set-time bids (terms), and bids nothing while switched off", async () => {
    const p = loadContent("bidspotter/lot-bidbox.html", LOT.bidspotter, { bidSites: ["bidspotter"] });
    const log = [];
    on(p.document.getElementById("timedBidButton"), () => log.push("place"));
    assert.equal((await p.ask({ type: "armSnipe", bidId: "b1", amount: 5 })).ok, false);
    assert.equal((await p.ask({ type: "placeBid", amount: 5, kind: "at" })).ok, false);
    const off = loadContent("bidspotter/lot-bidbox.html", LOT.bidspotter, { bidSites: [] });
    on(off.document.getElementById("timedBidButton"), () => log.push("place-off"));
    const r = await off.ask({ type: "placeBid", amount: 5, kind: "now" });
    assert.equal(r.ok, false);
    assert.ok(/off|not allowed/i.test(r.error), r.error);
    assert.deepEqual(log, []);
  });

  test("BidSpotter (fake page): a missing confirm step means no bid is reported", async () => {
    const p = loadContent("bidspotter/lot-bidbox.html", LOT.bidspotter, { bidSites: ["bidspotter"] });
    // Place Bid does nothing (e.g. signed out): GavelHawk must not call it placed.
    const r = await p.ask({ type: "placeBid", amount: 350, kind: "now" });
    assert.equal(r.ok, false);
    assert.ok(/NOT confirmed/.test(r.error), r.error);
  });

  test("GSA (fake page): opens the bid box, bids once, reads the page's answer", async () => {
    const p = loadContent("gsaauctions/lot-bidbox.html", LOT.gsaauctions, { bidSites: ["gsaauctions"] });
    const d = p.document, dlg = d.getElementById("bidDialog"), log = [];
    const [placeBtn] = [...d.querySelectorAll("button.usa-button")].filter((b) => /place bid/i.test(b.textContent));
    const submit = dlg.querySelector("button[type=submit]");
    on(placeBtn, () => { log.push("open"); show(dlg); });
    on(submit, () => { log.push("submit:" + d.getElementById("amt").value); d.getElementById("status").textContent = "Your bid has been submitted."; });
    const r = await p.ask({ type: "placeBid", amount: 40, kind: "now" });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.confirmed, true);
    assert.deepEqual(log, ["open", "submit:40"], "Submit Bid pressed once, not again as a 'confirm'");
  });

  test("GSA (fake page): the site's 'too low' answer is a failed bid", async () => {
    const p = loadContent("gsaauctions/lot-bidbox.html", LOT.gsaauctions, { bidSites: ["gsaauctions"] });
    const d = p.document, dlg = d.getElementById("bidDialog");
    const [placeBtn] = [...d.querySelectorAll("button.usa-button")].filter((b) => /place bid/i.test(b.textContent));
    on(placeBtn, () => show(dlg));
    on(dlg.querySelector("button[type=submit]"), () => { d.getElementById("status").textContent = "Bid must be at least $35.00"; });
    const r = await p.ask({ type: "placeBid", amount: 30, kind: "now" });
    assert.equal(r.ok, false);
    assert.ok(/at least/.test(r.error), r.error);
  });

  test("GSA (fake page): snipe staging only types; the bid button is pressed at fire time", async () => {
    const p = loadContent("gsaauctions/lot-bidbox.html", LOT.gsaauctions, { bidSites: ["gsaauctions"] });
    const d = p.document, dlg = d.getElementById("bidDialog"), log = [];
    const [placeBtn] = [...d.querySelectorAll("button.usa-button")].filter((b) => /place bid/i.test(b.textContent));
    on(placeBtn, () => { log.push("open"); show(dlg); });
    on(dlg.querySelector("button[type=submit]"), () => log.push("submit:" + d.getElementById("amt").value));
    assert.equal((await p.ask({ type: "armSnipe", bidId: "g1", amount: 45, dryRun: false })).ok, true);
    // armSnipe waits up to 10 s for an exact close time the GSA page never sends.
    for (let i = 0; i < 60 && !p.ports.length; i++) await sleep(250);
    const port = p.ports[0];
    assert.ok(port, "snipe port opened");
    await port.fn({ stage: true });
    assert.deepEqual(log, ["open"], "staging pressed no bid button");
    assert.equal(d.getElementById("amt").value, "45");
    assert.ok(port.out.some((m) => m.staged === true), JSON.stringify(port.out));
    await port.fn({ fire: true });
    for (let i = 0; i < 40 && !port.out.some((m) => m.done); i++) await sleep(100);
    assert.deepEqual(log, ["open", "submit:45"]);
    assert.equal(port.out.find((m) => m.done).ok, true);
  });

  test("Public Surplus (fake pages): Submit hands the amount to the review page, which confirms it", async () => {
    const p = loadContent("publicsurplus/listing-bidbox.html", LOT.publicsurplus, { bidSites: ["publicsurplus"] });
    const d = p.document, log = [];
    on(d.getElementById("sendOfferButton"), () => log.push("submit:" + d.getElementById("maxBidAmount").value));
    const r = await p.ask({ type: "placeBid", amount: 12, kind: "now" });
    assert.deepEqual({ ok: r.ok, pending: r.pending }, { ok: true, pending: true });
    assert.equal(typeof r.after, "undefined", "no function in the reply");
    await sleep(120);   // the button is pressed just after the reply
    assert.deepEqual(log, ["submit:12"]);
    assert.ok(p.sent.some((m) => m.type === "expectVerify" && m.amount === 12 && m.key === "4142442"));

    // The review page: confirms only what the background hands it.
    const v = loadContent("publicsurplus/bid-verify.html", "https://www.publicsurplus.com/sms/4142442/bid/verify", { bidSites: ["publicsurplus"] });
    // (that load asked takeVerify and got nothing, so it did nothing)
    await sleep(100);
    assert.ok(!v.sent.some((m) => m.type === "verifyResult"));
  });

  test("Public Surplus review page (fake): presses confirm when the amount matches, nothing when it doesn't", async () => {
    const url = "https://www.publicsurplus.com/sms/4142442/bid/verify";
    // A second loader whose background hands over a pending bid.
    const run = async (amount) => {
      const html = fs.readFileSync(path.join(FIX, "publicsurplus/bid-verify.html"), "utf8");
      const { window, document } = parseHTML(html, url);
      const sent = [], log = [];
      document.getElementById("go").addEventListener("click", () => { log.push("confirm"); document.getElementById("status").textContent = "Thank you for your bid."; });
      const chrome = {
        storage: { local: { async get() { return { settings: { bidSites: ["publicsurplus"], enabledSites: ["publicsurplus"] } }; }, async set() {} }, onChanged: { addListener() {} } },
        runtime: { sendMessage: async (m) => { sent.push(m); return m.type === "takeVerify" ? { amount, key: "4142442" } : m.type === "isWorkerTab" ? true : null; },
          onMessage: { addListener() {} }, connect() {}, getURL: (p) => p }
      };
      const ctx = { window, document, location: window.location, console, URL, setTimeout, clearTimeout, setInterval, clearInterval,
        HTMLInputElement: window.HTMLInputElement, Event: window.Event, chrome };
      ctx.globalThis = ctx;
      vm.createContext(ctx);
      for (const s of [...ALL, "src/content/content.js"]) vm.runInContext(read(s), ctx, { filename: s });
      for (let i = 0; i < 120 && !sent.some((m) => m.type === "verifyResult"); i++) await sleep(100);
      return { sent, log, result: sent.find((m) => m.type === "verifyResult") };
    };
    const good = await run(12);
    assert.deepEqual(good.log, ["confirm"]);
    assert.equal(good.result.ok, true, JSON.stringify(good.result));
    const bad = await run(13);   // page shows $12.00, GavelHawk typed 13
    assert.deepEqual(bad.log, [], "nothing pressed");
    assert.equal(bad.result.ok, false);
    assert.ok(/doesn't show 13/.test(bad.result.error), bad.result.error);
  });

  test("practice report (fake page): names the bid parts it found", async () => {
    const p = loadContent("bidspotter/lot-bidbox.html", LOT.bidspotter, { bidSites: ["bidspotter"] });
    const r = await p.ask({ type: "checkBid" });
    assert.equal(r.input, true);
    assert.equal(r.report.found, true);
    assert.ok(/^input#timedBidAmount/.test(r.report.input), r.report.input);
    assert.ok(/^a#timedBidButton/.test(r.report.button), r.report.button);
    assert.equal(r.report.confirmStep, "confirm on the page");
    assert.deepEqual(Array.from(r.report.candidates), []);
  });

  test("practice report (fake page): lists bid-like parts when the box isn't found, never a typed value or password box", async () => {
    const p = loadContent("bidspotter/lot-no-bidbox.html", LOT.bidspotter, { bidSites: ["bidspotter"] });
    const r = await p.ask({ type: "checkBid" });
    assert.equal(r.input, false);
    const rep = r.report;
    assert.equal(rep.found, false);
    assert.equal(rep.signInLinkSeen, true);
    const all = rep.candidates.join("\n");
    assert.ok(/input#maxBidNew\[name=maxBid\]\[type=text\]/.test(all), all);
    assert.ok(/button#placeBidNew/.test(all), all);
    assert.ok(!/999/.test(JSON.stringify(rep)), "no typed value");
    assert.ok(!/#pw|password/i.test(all), "no password box");
    assert.ok(!/Watch/.test(all), "only bid-like parts");
  });

  test("GSA (fake page): a practice snipe with no bid box reports failure and clicks nothing", async () => {
    const p = loadContent("bidspotter/lot-no-bidbox.html", LOT.gsaauctions.replace("385400", "385401"), { bidSites: ["gsaauctions"] });
    // the page is served under a GSA URL, so the GSA adapter reads it
    const log = [];
    p.document.getElementById("placeBidNew").addEventListener("click", () => log.push("click"));
    assert.equal((await p.ask({ type: "armSnipe", bidId: "d1", amount: 5, dryRun: true })).ok, true);
    for (let i = 0; i < 60 && !p.ports.length; i++) await sleep(250);
    const port = p.ports[0];
    await port.fn({ stage: true });
    await port.fn({ fire: true });
    const done = port.out.find((m) => m.done);
    assert.equal(done.ok, false);
    assert.equal(done.dry, true);
    assert.equal(done.report.found, false);
    assert.deepEqual(log, []);
  });

  test("confirm finder never picks Buy it now, Cancel, or the bid button itself", () => {
    const { GHGeneric } = loadScripts(ALL);
    const html = `<div class="modal"><button>Buy it now</button><button>Cancel</button><button id="b">Bid</button><button>Confirm purchase</button></div>`;
    const { window, document } = parseHTML(html, "https://x.test/");
    const ctx = { window, document, location: window.location, console, URL, setTimeout, clearTimeout,
      HTMLInputElement: window.HTMLInputElement, Event: window.Event, chrome: { storage: { local: { async get() { return {}; } }, onChanged: { addListener() {} } }, runtime: {} } };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const s of ["src/sites/registry.js", "src/sites/generic.js"]) vm.runInContext(read(s), ctx, { filename: s });
    const kit = ctx.GHGeneric.bidKit({ input: "#i", button: "#b" });
    assert.equal(kit.findConfirm(), null);
    document.querySelector(".modal").innerHTML += "<button>Confirm</button>";
    assert.equal(kit.findConfirm().textContent, "Confirm");
    assert.ok(GHGeneric);
  });
};
