// Agent API (M11): the tool list, the per-site rules, the real background
// worker's agent calls (fake chrome, in-memory store), the local bridge, the
// CLI and the MCP server. If a rule test fails, a change gave agents more on a
// site than its terms allow: read docs/bidding-terms.md before relaxing it.
module.exports = ({ test, assert, loadScripts }) => {
  const fs = require("fs"), path = require("path");
  const ROOT = path.join(__dirname, "..", "..");
  const SITES = path.join(ROOT, "src", "sites");
  const ids = fs.readdirSync(SITES).filter((d) => fs.existsSync(path.join(SITES, d, "site.json")));
  const ALL = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/generic.js", ...ids.map((d) => `src/sites/${d}/adapter.js`), "src/core/agent.js"];
  const { loadBackground } = require("../lib/bg-harness.js");

  const GSA = "https://www.gsaauctions.gov/auctions/preview/383003";
  const GD = "https://www.govdeals.com/en/asset/4321/1001";
  const PS = "https://www.publicsurplus.com/sms/all,az/auction/view?auc=4101192";
  const HOUR = 3600e3;
  const recs = () => [
    { id: "gsaauctions:383003", site: "gsaauctions", key: "383003", url: GSA, title: "Ford F-150 pickup", price: 4200, endsAt: Date.now() + 48 * HOUR, watched: true, status: "watching" },
    { id: "govdeals:4321-1001", site: "govdeals", key: "4321-1001", url: GD, title: "Dump truck", price: 9000, endsAt: Date.now() + 24 * HOUR, watched: true, status: "bidding", myMaxBid: 9500 },
    { id: "publicsurplus:4101192", site: "publicsurplus", key: "4101192", url: PS, title: "Office chairs", price: 40, endsAt: Date.now() - HOUR, status: "won", finalPrice: 45, watched: false }
  ];
  const ON = { api: true };
  const settingsWith = (extra = {}) => ({ settings: { enabledSites: ["gsaauctions", "govdeals", "publicsurplus"], ...extra } });

  // ---------- the rule ----------
  test("agent rule: only GSA Auctions gets live agent tools; every other site saved data only", () => {
    const { GHSites, GHAgent } = loadScripts(ALL);
    for (const s of GHSites.all()) assert.equal(GHAgent.siteAccess(s), s.id === "gsaauctions" ? "full" : "local-data", s.id);
    // agent access always rides on background checks being allowed
    for (const s of GHSites.all()) if (GHAgent.siteFull(s)) assert.ok(s.capabilities.alerts, s.id);
  });

  test("agent rule: every live tool on a non-GSA site is refused before anything runs", async () => {
    const { GHSites, GHAgent } = loadScripts(ALL);
    const all = GHSites.all().map((s) => s.id);
    const ctx = { cfg: { api: true, bids: true }, settings: { enabledSites: all, bidSites: all }, sites: GHSites, impl: new Proxy({}, { get: () => () => { throw new Error("must not run"); } }) };
    const live = GHAgent.TOOLS.filter((t) => t.access === "live" && t.target === "lot");
    assert.deepEqual(JSON.parse(JSON.stringify(live.map((t) => t.name).sort())), ["gavelhawk_practice_bid", "gavelhawk_propose_bid", "gavelhawk_refresh_lot"]);
    for (const url of [GD, PS, "https://www.hibid.com/lot/12345/x", "https://www.bidspotter.com/en-us/auction-catalogues/a/catalogue-id-b/lot-c"]) {
      for (const t of live) {
        const r = await GHAgent.dispatch(t.name, t.bid ? { url, amount: 10, kind: "now" } : { url }, ctx);
        assert.equal(r.ok, false, `${t.name} ${url}`);
        assert.equal(r.code, GHSites.forUrl(url) ? "site_not_allowed" : "unknown_site", `${t.name} ${url}: ${r.error}`);
      }
    }
  });

  test("agent rule: off until the owner turns it on; bids need their own switch and Settings > Bidding", async () => {
    const { GHSites, GHAgent } = loadScripts(ALL);
    const impl = { gavelhawk_status: async () => "ok", gavelhawk_propose_bid: async () => "asked" };
    const st = { enabledSites: ["gsaauctions"], bidSites: [] };
    assert.equal((await GHAgent.dispatch("gavelhawk_status", {}, { cfg: {}, settings: st, sites: GHSites, impl })).code, "off");
    assert.equal((await GHAgent.dispatch("status", {}, { cfg: ON, settings: st, sites: GHSites, impl })).result, "ok", "prefix optional");
    const bid = { url: GSA, amount: 100, kind: "now" };
    assert.equal((await GHAgent.dispatch("gavelhawk_propose_bid", bid, { cfg: ON, settings: st, sites: GHSites, impl })).code, "bids_off");
    assert.equal((await GHAgent.dispatch("gavelhawk_propose_bid", bid, { cfg: { api: true, bids: true }, settings: st, sites: GHSites, impl })).code, "bid_not_allowed");
    assert.equal((await GHAgent.dispatch("gavelhawk_propose_bid", bid, { cfg: { api: true, bids: true }, settings: { ...st, bidSites: ["gsaauctions"] }, sites: GHSites, impl })).result, "asked");
    assert.equal((await GHAgent.dispatch("gavelhawk_propose_bid", bid, { cfg: { api: true, bids: true }, settings: { enabledSites: [], bidSites: ["gsaauctions"] }, sites: GHSites, impl })).code, "site_off");
    const d = GHAgent.cleanCfg(undefined);
    assert.equal(d.api || d.bids || d.bridge, false, "all off by default");
  });

  test("agent args: unknown tools, extra arguments, wrong types and missing ones are refused", async () => {
    const { GHSites, GHAgent } = loadScripts(ALL);
    const ctx = { cfg: ON, settings: {}, sites: GHSites, impl: {} };
    const code = async (n, a) => (await GHAgent.dispatch(n, a, ctx)).code;
    assert.equal(await code("gavelhawk_bid_everything", {}), "unknown_tool");
    assert.equal(await code("gavelhawk_list_lots", { limit: "5" }), "bad_args");
    assert.equal(await code("gavelhawk_list_lots", { limit: 0 }), "bad_args");
    assert.equal(await code("gavelhawk_list_lots", { sneaky: 1 }), "bad_args");
    assert.equal(await code("gavelhawk_get_lot", {}), "bad_args");
    assert.equal(await code("gavelhawk_get_lot", { url: "http://www.gsaauctions.gov/x" }), "bad_args");
    assert.equal(await code("gavelhawk_true_cost", {}), "bad_args");
    assert.equal(await code("gavelhawk_propose_bid", { url: GSA, amount: 10, kind: "at" }), "bad_args");
    assert.equal(await code("gavelhawk_list_lots", []), "bad_args");
  });

  test("agent calls: any model's tool-call shape is read the same way", () => {
    const { GHAgent } = loadScripts(ALL);
    const want = { name: "gavelhawk_true_cost", args: { amount: 50 } };
    const norm = (c) => JSON.parse(JSON.stringify(GHAgent.normalizeCall(c)));
    assert.deepEqual(norm({ type: "function", function: { name: "gavelhawk_true_cost", arguments: "{\"amount\":50}" } }), want);   // OpenAI
    assert.deepEqual(norm({ type: "tool_use", id: "t1", name: "gavelhawk_true_cost", input: { amount: 50 } }), want);              // Anthropic
    assert.deepEqual(norm({ functionCall: { name: "gavelhawk_true_cost", args: { amount: 50 } } }), want);                         // Gemini
    assert.deepEqual(norm({ name: "gavelhawk_true_cost", arguments: { amount: 50 } }), want);                                      // MCP / plain
    assert.ok(GHAgent.normalizeCall({ function: { name: "x", arguments: "{oops" } }).error);
  });

  test("agent tools: one list in OpenAI, Anthropic, MCP and Gemini shapes", () => {
    const { GHAgent } = loadScripts(ALL);
    const n = GHAgent.TOOLS.length;
    const oa = GHAgent.tools("openai"), an = GHAgent.tools("anthropic"), mc = GHAgent.tools("mcp"), ge = GHAgent.tools("gemini");
    assert.equal(oa.length, n); assert.equal(an.length, n); assert.equal(mc.length, n); assert.equal(ge[0].functionDeclarations.length, n);
    for (const t of oa) { assert.equal(t.type, "function"); assert.match(t.function.name, /^[a-zA-Z0-9_-]{1,64}$/); assert.equal(t.function.parameters.type, "object"); }
    for (const t of an) assert.ok(t.input_schema && t.name);
    for (const t of mc) assert.ok(t.inputSchema && t.annotations);
    for (const f of ge[0].functionDeclarations) assert.equal(f.parameters.additionalProperties, undefined);
    assert.equal(GHAgent.tools("nope"), null);
    for (const t of oa) assert.match(t.function.description, /\[(GavelHawk data only|opens GSA Auctions pages)\]$/);
  });

  test("agent bridge address: ws:// only to this computer, else wss://", () => {
    const { GHAgent } = loadScripts(ALL);
    assert.ok(GHAgent.bridgeUrlOk("ws://127.0.0.1:8797/ext"));
    assert.ok(GHAgent.bridgeUrlOk("ws://localhost:9000/ext"));
    assert.ok(GHAgent.bridgeUrlOk("wss://pi.example.ts.net/ext"));
    assert.ok(!GHAgent.bridgeUrlOk("ws://192.168.1.20:8797/ext"));
    assert.ok(!GHAgent.bridgeUrlOk("ws://127.0.0.1:8797/ext?token=x"));
    assert.ok(!GHAgent.bridgeUrlOk("http://127.0.0.1:8797/ext"));
    assert.equal(GHAgent.cleanCfg({ bridgeUrl: "ws://evil.example/ext" }).bridgeUrl, "ws://127.0.0.1:8797/ext");
  });

  // ---------- the real background worker ----------
  test("worker: agent calls are refused while the agent API is off", async () => {
    const h = loadBackground({ records: recs() });
    const r = await h.agent.call("gavelhawk_list_lots", {});
    assert.equal(r.code, "off");
  });

  test("worker: saved data on every site; GovDeals lots readable, never refreshed or added", async () => {
    const h = loadBackground({ local: { agent: ON, ...settingsWith() }, records: recs(), pages: () => { throw new Error("no page may open"); } });
    const all = await h.agent.call("gavelhawk_list_lots", {});
    assert.equal(all.ok, true); assert.equal(all.result.total, 3);
    assert.equal((await h.agent.call("gavelhawk_list_lots", { site: "govdeals" })).result.lots[0].my_max_bid, 9500);
    assert.equal((await h.agent.call("gavelhawk_list_lots", { status: "won" })).result.lots[0].final_price, 45);
    assert.equal((await h.agent.call("gavelhawk_list_lots", { q: "truck" })).result.total, 1);
    const lot = await h.agent.call("gavelhawk_get_lot", { id: "govdeals:4321-1001" });
    assert.equal(lot.result.title, "Dump truck"); assert.ok(lot.result.true_cost_at_price.total > 9000);
    assert.equal((await h.agent.call("gavelhawk_refresh_lot", { url: GD })).code, "site_not_allowed");
    const add = await h.agent.call("gavelhawk_watch_lot", { url: "https://www.govdeals.com/en/asset/4321/2002" });
    assert.equal(add.code, "site_not_allowed");
    assert.equal((await h.agent.call("gavelhawk_set_note", { url: GD, text: "check the hydraulics" })).result.notes, "check the hydraulics");
    assert.equal((await h.agent.call("gavelhawk_unwatch_lot", { url: GD })).result.watching, false, "kept: it has a note");
    assert.equal((await h.agent.call("gavelhawk_watch_lot", { url: GD })).result.watching, true, "re-watching a saved lot is local");
    assert.equal((await h.agent.call("gavelhawk_set_max_bid", { id: "govdeals:4321-1001", amount: 9800 })).result.my_max_bid, 9800);
    assert.equal(h.calls.tabs.length, 0, "no site page was opened");
  });

  test("worker: true cost, budget and settings; agents can't change site, bidding or agent switches", async () => {
    const h = loadBackground({ local: { agent: ON, ...settingsWith({ buyerPremiumPct: 10, salesTaxPct: 5, budgetCap: 10000 }) }, records: recs() });
    const c = (await h.agent.call("gavelhawk_true_cost", { amount: 1000 })).result;
    assert.equal(Math.round(c.total), 1155);
    const b = (await h.agent.call("gavelhawk_budget", { amount: 2000, url: GSA })).result;
    assert.equal(b.over, true, JSON.stringify(b));
    const u = await h.agent.call("gavelhawk_update_settings", { salesTaxPct: 7, homeZip: "34951" });
    assert.equal(u.result.salesTaxPct, 7);
    assert.equal((await h.agent.call("gavelhawk_update_settings", { bidSites: ["gsaauctions"] })).code, "bad_args");
    assert.equal((await h.agent.call("gavelhawk_update_settings", { enabledSites: ["hibid"] })).code, "bad_args");
    assert.equal((await h.agent.call("gavelhawk_update_settings", { homeZip: "abc" })).code, "bad_args");
    assert.deepEqual(h.local.settings.bidSites || [], []);
    assert.deepEqual(h.local.agent, ON, "agent switches untouched");
  });

  test("worker: a bid request waits for the owner; only GavelHawk's own page can confirm it", async () => {
    const h = loadBackground({ local: { agent: { api: true, bids: true }, ...settingsWith({ bidSites: ["gsaauctions"] }) }, records: recs() });
    const r = await h.agent.call("gavelhawk_propose_bid", { url: GSA, amount: 4300, kind: "snipe", lead_sec: 8, reason: "under last close" });
    assert.equal(r.ok, true, r.error);
    const id = r.result.request_id;
    assert.match(r.result.status, /waiting/);
    assert.deepEqual(h.local.bids || {}, {}, "nothing scheduled yet");
    assert.equal(h.calls.tabs.length, 0, "nothing opened");
    await new Promise((res) => setTimeout(res, 20));
    assert.equal(h.calls.notifications.length, 1);
    const listed = (await h.agent.call("gavelhawk_list_bids", {})).result.waiting_for_owner;
    assert.equal(listed[0].id, id); assert.equal(listed[0].reason, "under last close");
    // A content script (a site's page) can't confirm.
    const fromSite = await h.send({ type: "agentConfirm", id }, { tab: { id: 9 }, url: GSA });
    assert.ok(fromSite.error);
    assert.ok(h.local.agentRequests[id], "still waiting");
    // The dashboard can.
    const ok = await h.send({ type: "agentConfirm", id });
    assert.ok(ok.id && !ok.error, JSON.stringify(ok));
    const bid = h.local.bids[ok.id];
    assert.equal(bid.amount, 4300); assert.equal(bid.kind, "snipe"); assert.equal(bid.leadSec, 8); assert.ok(!bid.dryRun);
    assert.equal(h.local.agentRequests[id], undefined);
    // And the agent can withdraw a request or cancel a scheduled bid.
    const r2 = await h.agent.call("gavelhawk_propose_bid", { url: GSA, amount: 4100, kind: "now" });
    assert.equal((await h.agent.call("gavelhawk_cancel_bid", { id: r2.result.request_id })).result.cancelled, r2.result.request_id);
    assert.equal((await h.agent.call("gavelhawk_cancel_bid", { id: ok.id })).result.cancelled, ok.id);
    assert.deepEqual(h.local.bids, {});
  });

  test("worker: a confirm after the owner turns agent bids off doesn't schedule anything", async () => {
    const h = loadBackground({ local: { agent: { api: true, bids: true }, ...settingsWith({ bidSites: ["gsaauctions"] }) }, records: recs() });
    const r = await h.agent.call("gavelhawk_propose_bid", { url: GSA, amount: 4300, kind: "now" });
    await h.chrome.storage.local.set({ agent: { api: true, bids: false } });
    const c = await h.send({ type: "agentConfirm", id: r.result.request_id });
    assert.ok(c.error);
    assert.deepEqual(h.local.bids || {}, {});
  });

  test("worker: GSA refresh reads the lot; practice runs need the bid switch and click nothing", async () => {
    const pages = (url, msg) => (msg.type === "scrapeListing" ? { title: "Ford F-150 pickup 4x4", price: 4600, endsAt: Date.now() + 47 * HOUR, highBidder: false } : null);
    const h = loadBackground({ local: { agent: { api: true, bids: true }, ...settingsWith({ bidSites: ["gsaauctions"] }) }, records: recs(), pages });
    const r = await h.agent.call("gavelhawk_refresh_lot", { id: "gsaauctions:383003" });
    assert.equal(r.ok, true, r.error); assert.equal(r.result.price, 4600);
    assert.equal(h.calls.tabs.length, 1); assert.equal(h.calls.tabs[0].active, false); assert.equal(h.calls.tabs[0].url, GSA);
    const p = await h.agent.call("gavelhawk_practice_bid", { url: GSA, amount: 4700, kind: "at", when: new Date(Date.now() + HOUR).toISOString() });
    assert.equal(p.ok, true, p.error);
    assert.equal(h.local.bids[p.result.id].dryRun, true);
    const snipe = await h.agent.call("gavelhawk_practice_bid", { url: "https://www.gsaauctions.gov/auctions/preview/999", amount: 10, kind: "snipe", lead_sec: 8 });
    assert.equal(snipe.code, "need_close_time");
  });

  test("worker: a new GSA lot can be watched by link; a lot on a site that's off can't be refreshed", async () => {
    const h = loadBackground({ local: { agent: ON, settings: { enabledSites: ["publicsurplus"] } }, records: recs() });
    const w = await h.agent.call("gavelhawk_watch_lot", { url: "https://www.gsaauctions.gov/auctions/preview/385400", title: "Forklift" });
    assert.equal(w.ok, true, w.error); assert.equal(w.result.id, "gsaauctions:385400");
    assert.equal((await h.agent.call("gavelhawk_refresh_lot", { id: "gsaauctions:385400" })).code, "site_off");
  });

  // ---------- bridge, CLI and MCP, end to end with the worker above ----------
  test("bridge: token, web pages refused; tools served without the extension", async () => {
    const { createBridge } = await import("../../bridge/gavelhawk-bridge.mjs");
    const { server } = createBridge({ token: "t0k" });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const base = "http://127.0.0.1:" + server.address().port;
    try {
      assert.equal((await fetch(base + "/v1/status")).status, 401);
      assert.equal((await fetch(base + "/v1/status", { headers: { authorization: "Bearer t0k", origin: "https://evil.example" } })).status, 403);
      const st = await (await fetch(base + "/v1/status", { headers: { authorization: "Bearer t0k" } })).json();
      assert.equal(st.extension, false);
      const tools = await (await fetch(base + "/v1/tools?format=anthropic", { headers: { authorization: "Bearer t0k" } })).json();
      assert.ok(tools.find((t) => t.name === "gavelhawk_propose_bid").input_schema);
      const r = await fetch(base + "/v1/call", { method: "POST", headers: { authorization: "Bearer t0k" }, body: JSON.stringify({ name: "gavelhawk_status" }) });
      assert.equal(r.status, 503);
      const early = await fetch(base + "/v1/call", { method: "POST", headers: { authorization: "Bearer t0k" }, body: JSON.stringify({ name: "gavelhawk_refresh_lot", arguments: { url: GD } }) });
      assert.equal(early.status, 403, "refused at the bridge, before the extension");
    } finally { server.close(); }
  });

  test("bridge + worker + CLI + MCP: one GavelHawk, same rules on every path", async () => {
    const { createBridge } = await import("../../bridge/gavelhawk-bridge.mjs");
    const { makeClient } = await import("../../bridge/lib.mjs");
    const { main } = await import("../../bridge/gavelhawk.mjs");
    const { makeServer } = await import("../../bridge/mcp.mjs");
    const { server, connected } = createBridge({ token: "t0k", allowOrigin: () => true });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const port = server.address().port, base = "http://127.0.0.1:" + port;
    const h = loadBackground({ WebSocket, records: recs(),
      local: { agent: { api: true, bids: true, bridge: true, token: "t0k", bridgeUrl: `ws://127.0.0.1:${port}/ext` }, ...settingsWith({ bidSites: ["gsaauctions"] }) } });
    try {
      for (let i = 0; i < 200 && !connected(); i++) await new Promise((r) => setTimeout(r, 10));
      assert.ok(connected(), "the worker connected out to the bridge");
      assert.equal(h.session.agentBridge.state, "connected");
      const client = makeClient({ base, token: "t0k" });
      // HTTP, an OpenAI-style call as the model sent it
      const r = await client("POST", "/v1/call", { id: "call_1", type: "function", function: { name: "gavelhawk_list_lots", arguments: "{\"status\":\"won\"}" } });
      assert.equal(r.id, "call_1"); assert.equal(r.result.lots[0].title, "Office chairs");
      // a batch with one refused call
      const batch = await client("POST", "/v1/call", { tool_calls: [{ name: "gavelhawk_true_cost", input: { amount: 100 } }, { name: "gavelhawk_refresh_lot", input: { url: GD } }] });
      assert.equal(batch.results[0].ok, true); assert.equal(batch.results[1].code, "site_not_allowed");
      // the CLI
      const lines = [];
      const write = process.stdout.write;
      process.stdout.write = (s) => (lines.push(String(s)), true);
      let code;
      try { code = await main(["list_lots", "--site", "govdeals", "--limit", "1"], { client }); } finally { process.stdout.write = write; }
      assert.equal(code, 0); assert.equal(JSON.parse(lines.join("")).lots[0].id, "govdeals:4321-1001");
      const ew = process.stderr.write; process.stderr.write = () => true;
      try { assert.equal(await main(["propose_bid", "--url", GD, "--amount", "5", "--kind", "now"], { client }), 1, "refused on GovDeals"); }
      finally { process.stderr.write = ew; }
      // MCP
      const mcp = makeServer({ client });
      const init = await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
      assert.equal(init.result.serverInfo.name, "gavelhawk");
      const list = await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      assert.ok(list.result.tools.length > 15);
      const call = await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "gavelhawk_propose_bid", arguments: { url: GSA, amount: 4400, kind: "now" } } });
      assert.ok(!call.result.isError, JSON.stringify(call.result));
      assert.match(call.result.structuredContent.status, /waiting/);
      assert.deepEqual(h.local.bids || {}, {}, "an agent's bid is only a request");
      const bad = await mcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "gavelhawk_practice_bid", arguments: { url: PS, amount: 5, kind: "now" } } });
      assert.equal(bad.result.isError, true);
      // turning the bridge off disconnects it
      await h.chrome.storage.local.set({ agent: { ...h.local.agent, bridge: false } });
      for (let i = 0; i < 200 && connected(); i++) await new Promise((r) => setTimeout(r, 10));
      assert.ok(!connected());
    } finally { server.close(); }
  });
};
