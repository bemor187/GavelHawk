// Agent API (M11): one list of tools that any AI model or script can call,
// the rules on what an agent may do on each site, and the tool list in the
// shapes OpenAI, Anthropic, Google Gemini and MCP clients expect.
//
// Plain script (no import/export): imported for side effects by the
// background module, script-tagged in the dashboard, and loaded by the Node
// bridge, CLI and MCP server (bridge/) through node:vm. See docs/AGENTS.md.
//
// The rule (store build, 2026-12-27): an agent gets no more on a site than
// GavelHawk gives a person there, and less where a site's terms ban bots,
// because an agent driving a site *is* a bot. So:
//   - "local" tools read and change GavelHawk's own data (saved lots, notes,
//     true cost, budget, past closes, pickups, saved searches, settings).
//     They never open, read or bid on an auction site. Every site.
//   - "live" tools open a site's pages (refresh a lot, check now, practice
//     runs, bid requests). Only on sites whose adapter sets
//     capabilities.agent AND capabilities.alerts: today GSA Auctions alone.
//   - A real bid from an agent is only ever a request. It waits in the
//     dashboard until you press Confirm, and only when you've turned on
//     "Let agents ask for bids" (off by default).
(function () {
  if (globalThis.GHAgent) return;
  const API = 1;
  const PREFIX = "gavelhawk_";

  // ---------- tool list (the single source for every format) ----------
  const s = (description, extra = {}) => ({ type: "string", description, ...extra });
  const n = (description, extra = {}) => ({ type: "number", description, ...extra });
  const int = (description, extra = {}) => ({ type: "integer", description, ...extra });
  const b = (description) => ({ type: "boolean", description });
  const ID = s("Lot id from gavelhawk_list_lots, like \"gsaauctions:1234-5\". Give id or url.");
  const URLP = s("The lot's page address (https://...). Give id or url.");
  const KIND = s("now = one bid right away; at = at a set time (give when); snipe = lead_sec seconds before close.",
    { enum: ["now", "at", "snipe"] });

  function tool(name, access, description, properties = {}, required = [], extra = {}) {
    return { name: PREFIX + name, access, description,
      parameters: { type: "object", properties, required, additionalProperties: false }, ...extra };
  }

  const TOOLS = [
    tool("status", "local", "GavelHawk's version, whether agent bid requests are on, and which auction sites are on, with what an agent may do on each. Call this first."),
    tool("list_sites", "local", "Every auction site GavelHawk knows: whether you have it on, and agent access. agent_access \"full\" = an agent may refresh lots and request bids there; \"local-data\" = an agent may only use what GavelHawk already saved, because the site's terms ban bots."),
    tool("list_lots", "local", "Auctions saved in GavelHawk (watched, bid on, won, lost) on every site, newest close first. Read from GavelHawk's own store; no site is visited.", {
      status: s("Only this status.", { enum: ["watching", "bidding", "winning", "outbid", "won", "lost", "ended"] }),
      site: s("Only this site id, like gsaauctions (see gavelhawk_list_sites)."),
      watched: b("true: only watched lots; false: only unwatched."),
      q: s("Words that must all be in the title, location or tags."),
      open_only: b("true: only lots that haven't closed."),
      limit: int("Most lots to return (1 to 500). Default 50.", { minimum: 1, maximum: 500 })
    }),
    tool("get_lot", "local", "One saved lot with its bids, notes, history and true cost at its current price. From GavelHawk's store; no site is visited.", { id: ID, url: URLP }, [], { target: "lot" }),
    tool("watch_lot", "local", "Watch a lot. On GSA Auctions any lot link works (GavelHawk reads the page on its next check). On other sites only lots already saved in GavelHawk can be watched again: their terms ban bots, so you open the lot yourself and press Watch in the GavelHawk panel.", {
      url: s("The lot's page address (https://...)."), title: s("A title to show until the page is read.", { maxLength: 300 })
    }, ["url"], { target: "lot" }),
    tool("unwatch_lot", "local", "Stop watching a saved lot. Lots with notes, bids or a result are kept, just not watched.", { id: ID, url: URLP }, [], { target: "lot" }),
    tool("set_note", "local", "Set the note on a lot (empty text clears it). Creates a saved record for a lot GavelHawk knows the site of.", {
      id: ID, url: URLP, text: s("The note.", { maxLength: 5000 })
    }, ["text"], { target: "lot" }),
    tool("set_max_bid", "local", "Set your max bid on a saved lot, used for outbid alerts and the budget. This places no bid. 0 clears it.", {
      id: ID, url: URLP, amount: n("Dollars. 0 clears.", { minimum: 0 })
    }, ["amount"], { target: "lot" }),
    tool("true_cost", "local", "What a bid really costs: bid + buyer's premium + sales tax, plus pickup gas when a gas price is set. Uses the lot's own premium and miles when GavelHawk has them, else your settings.", {
      amount: n("Bid in dollars.", { minimum: 0 }), url: s("Optional lot address, for its premium and distance.")
    }, ["amount"]),
    tool("budget", "local", "Money riding on open bids across every site, your budget cap, and whether a new bid would go over it.", {
      amount: n("Optional new bid to check, in dollars.", { minimum: 0 }), url: s("The lot that new bid is on (its old amount is replaced, not added).")
    }),
    tool("past_closes", "local", "What similar lots closed for, from auctions GavelHawk followed to the end. Use it to pick a fair max bid.", {
      title: s("Words from the lot's title.", { maxLength: 300 }), limit: int("Most closes (1 to 50). Default 8.", { minimum: 1, maximum: 50 })
    }, ["title"]),
    tool("pickups", "local", "Won lots still to collect, grouped into trips by distance, soonest deadline first."),
    tool("set_pickup", "local", "Set your own pickup deadline on a won lot, or mark it picked up.", {
      id: ID, url: URLP,
      pickup_by: s("Last day to collect, YYYY-MM-DD. Empty string clears your deadline."),
      picked_up: b("true: collected; false: not yet.")
    }, [], { target: "lot" }),
    tool("list_searches", "local", "Your saved searches and their new lots since you last looked."),
    tool("list_bids", "local", "Bids scheduled in GavelHawk, bid requests from agents waiting for your confirmation, and the last bid or practice run result."),
    tool("cancel_bid", "local", "Cancel a scheduled bid or withdraw an agent's bid request. Nothing is bid.", {
      id: s("The id from gavelhawk_list_bids (bid-... or req-...).")
    }, ["id"]),
    tool("get_settings", "local", "Your cost and pickup settings: home ZIP, max miles, buyer's premium, sales tax, gas, budget cap."),
    tool("update_settings", "local", "Change cost and pickup settings. Site switches, bidding switches and agent switches can't be changed by an agent.", {
      homeZip: s("5-digit home ZIP, or empty."), maxMiles: n("Furthest you'll drive.", { minimum: 1 }),
      buyerPremiumPct: n("Default buyer's premium %.", { minimum: 0, maximum: 100 }),
      salesTaxPct: n("Sales tax %.", { minimum: 0, maximum: 30 }),
      gasPrice: n("$ per gallon; 0 leaves gas out.", { minimum: 0 }), gasMpg: n("Vehicle MPG.", { minimum: 1 }),
      gasRoundTrip: b("Count gas both ways."), budgetCap: n("Most on open bids, all sites; 0 = no limit.", { minimum: 0 }),
      pickupGroupMiles: n("Wins this close make one trip.", { minimum: 1 })
    }),
    tool("refresh_lot", "live", "Read a lot's page again now (price, close time, high bidder). GSA Auctions only: other sites' terms ban bots.", { id: ID, url: URLP }, [], { target: "lot" }),
    tool("check_now", "live", "Check every watched lot and saved search now, as the timer does. Only GSA Auctions is read; GavelHawk never checks other sites in the background."),
    tool("practice_bid", "live", "Practice run on a GSA Auctions lot: GavelHawk opens the lot and finds the bid box, and clicks nothing. Needs \"Let agents ask for bids\" on and GSA Auctions ticked under Settings > Bidding.", {
      url: s("The GSA Auctions lot address."), amount: n("Bid in dollars.", { minimum: 1 }), kind: KIND,
      when: s("For kind at: when, as an ISO time like 2027-01-05T18:30:00-05:00."),
      lead_sec: int("For kind snipe: seconds before close (3 to 60).", { minimum: 3, maximum: 60 })
    }, ["url", "amount", "kind"], { target: "lot", bid: true }),
    tool("propose_bid", "live", "Ask the owner to approve a real bid on a GSA Auctions lot. Nothing is bid until they press Confirm in GavelHawk; the answer says the request is waiting. Needs \"Let agents ask for bids\" on and GSA Auctions ticked under Settings > Bidding.", {
      url: s("The GSA Auctions lot address."), amount: n("Bid in dollars.", { minimum: 1 }), kind: KIND,
      when: s("For kind at: when, as an ISO time like 2027-01-05T18:30:00-05:00."),
      lead_sec: int("For kind snipe: seconds before close (3 to 60).", { minimum: 3, maximum: 60 }),
      reason: s("One line the owner sees: why this bid.", { maxLength: 300 })
    }, ["url", "amount", "kind"], { target: "lot", bid: true })
  ];
  const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));
  // Settings an agent may change (never site, bidding or agent switches).
  const AGENT_SETTINGS = ["homeZip", "maxMiles", "buyerPremiumPct", "salesTaxPct", "gasPrice", "gasMpg", "gasRoundTrip", "budgetCap", "pickupGroupMiles"];

  // Agent switches live in chrome.storage.local "agent", apart from settings,
  // so a backup file or an agent can't turn them on.
  const DEFAULT_CFG = { api: false, bids: false, bridge: false, bridgeUrl: "ws://127.0.0.1:8797/ext", token: "" };
  function cleanCfg(saved) {
    const c = { ...DEFAULT_CFG };
    for (const k of Object.keys(DEFAULT_CFG)) if (saved && saved[k] !== undefined) c[k] = saved[k];
    for (const k of ["api", "bids", "bridge"]) c[k] = c[k] === true;
    c.token = String(c.token || "").trim();
    c.bridgeUrl = bridgeUrlOk(c.bridgeUrl) ? String(c.bridgeUrl).trim() : DEFAULT_CFG.bridgeUrl;
    return c;
  }
  // ws:// only to this computer; anything else must be wss://.
  function bridgeUrlOk(u) {
    try {
      const x = new URL(String(u || "").trim());
      if (x.username || x.password || x.search || x.hash) return false;
      if (x.protocol === "wss:") return true;
      return x.protocol === "ws:" && ["127.0.0.1", "localhost", "[::1]"].includes(x.hostname);
    } catch { return false; }
  }

  // ---------- who may do what, per site ----------
  const siteFull = (site) => !!(site && site.capabilities && site.capabilities.agent === true && site.capabilities.alerts);
  const siteAccess = (site) => (siteFull(site) ? "full" : "local-data");
  const name = (t) => (BY_NAME.has(t) ? t : BY_NAME.has(PREFIX + t) ? PREFIX + t : null);

  // ---------- argument checks ----------
  function checkArgs(t, args) {
    if (args == null) args = {};
    if (typeof args !== "object" || Array.isArray(args)) return "arguments must be a JSON object";
    const p = t.parameters;
    for (const k of Object.keys(args)) if (!(k in p.properties)) return `unknown argument "${k}" (takes: ${Object.keys(p.properties).join(", ") || "nothing"})`;
    for (const k of p.required) if (args[k] == null || args[k] === "" && p.properties[k].type !== "string") return `"${k}" is required`;
    for (const [k, v] of Object.entries(args)) {
      if (v == null) continue;
      const sc = p.properties[k];
      if (sc.type === "string" && typeof v !== "string") return `"${k}" must be text`;
      if ((sc.type === "number" || sc.type === "integer") && (typeof v !== "number" || !isFinite(v))) return `"${k}" must be a number`;
      if (sc.type === "integer" && !Number.isInteger(v)) return `"${k}" must be a whole number`;
      if (sc.type === "boolean" && typeof v !== "boolean") return `"${k}" must be true or false`;
      if (sc.enum && !sc.enum.includes(v)) return `"${k}" must be one of ${sc.enum.join(", ")}`;
      if (sc.minimum != null && v < sc.minimum) return `"${k}" must be at least ${sc.minimum}`;
      if (sc.maximum != null && v > sc.maximum) return `"${k}" must be at most ${sc.maximum}`;
      if (sc.maxLength != null && v.length > sc.maxLength) return `"${k}" is longer than ${sc.maxLength} characters`;
    }
    if (t.target === "lot" && !t.parameters.required.includes("url") && !args.id && !args.url) return "give id or url";
    if (args.url != null && !/^https:\/\//i.test(args.url)) return "url must start with https://";
    if (t.bid) {
      if (args.kind === "at" && !(Date.parse(args.when || "") > 0)) return "kind at needs when, an ISO time";
      if (args.kind === "snipe" && !args.lead_sec) return "kind snipe needs lead_sec";
    }
    if (args.pickup_by && !/^\d{4}-\d{2}-\d{2}$/.test(args.pickup_by)) return "pickup_by must be YYYY-MM-DD";
    return null;
  }

  const fail = (code, error) => ({ ok: false, code, error });

  // The site a call is about, from its url or the id's "<site>:" prefix.
  function siteOf(args, sites) {
    if (args.url) return sites.forUrl(args.url);
    if (args.id && String(args.id).includes(":")) return sites.byId(String(args.id).split(":")[0]);
    return null;
  }

  // Everything that can be decided without touching storage or a site.
  // ctx: { cfg, settings, sites (GHSites) }. Returns { tool, args, site } or a fail().
  function authorize(toolName, args, ctx) {
    const cfg = cleanCfg(ctx.cfg);
    if (!cfg.api) return fail("off", "The agent API is off. Turn on \"Let agents use GavelHawk\" in GavelHawk Settings > Agents.");
    const nm = name(String(toolName || ""));
    if (!nm) return fail("unknown_tool", `No tool "${toolName}". Call gavelhawk_status or list the tools.`);
    const t = BY_NAME.get(nm);
    args = args == null ? {} : args;
    const bad = checkArgs(t, args);
    if (bad) return fail("bad_args", `${nm}: ${bad}`);
    const site = siteOf(args, ctx.sites);
    if (t.target === "lot" && (args.url || args.id) && !site) return fail("unknown_site", "GavelHawk doesn't know that site.");
    if (t.access === "live") {
      if (site && !siteFull(site))
        return fail("site_not_allowed", `${site.name}'s terms ban bots, so an agent can't open, read or bid on it through GavelHawk. Agents can use what GavelHawk already saved (gavelhawk_list_lots, gavelhawk_get_lot).`);
      if (site && !((ctx.settings && ctx.settings.enabledSites) || []).includes(site.id))
        return fail("site_off", `${site.name} is off in GavelHawk Settings > Your auction sites.`);
      if (t.bid) {
        if (!cfg.bids) return fail("bids_off", "Agent bid requests are off. The owner can turn on \"Let agents ask for bids\" in Settings > Agents.");
        if (!ctx.sites.canBid(site, args.kind, ctx.settings))
          return fail("bid_not_allowed", `GavelHawk can't place a "${args.kind}" bid on ${site.name} right now: tick it under Settings > Bidding first.`);
      }
    }
    if (nm === PREFIX + "watch_lot" && !siteFull(site)) {
      // Decided with the store in the background (only lots already saved).
      return { ok: true, tool: t, args, site, savedOnly: true };
    }
    return { ok: true, tool: t, args, site };
  }

  // Run a call. impl: { [toolName]: async (args, info) => result } from the
  // background. Never throws: answers { ok, result } or { ok:false, code, error }.
  async function dispatch(toolName, args, ctx) {
    const a = authorize(toolName, args, ctx);
    if (!a.ok) return a;
    const fn = ctx.impl && ctx.impl[a.tool.name];
    if (!fn) return fail("unavailable", `${a.tool.name} isn't available here.`);
    try {
      const result = await fn(a.args, { site: a.site, savedOnly: !!a.savedOnly, tool: a.tool });
      if (result && result.error) return fail(result.code || "refused", result.error);
      return { ok: true, result: result === undefined ? null : result };
    } catch (e) {
      return fail("failed", String((e && e.message) || e));
    }
  }

  // A tool call in the shape a model sends it: OpenAI ({ function: { name,
  // arguments: "json" } } or { name, arguments }), Anthropic tool_use
  // ({ name, input }), Gemini functionCall ({ name, args }) or MCP
  // ({ name, arguments }). Returns { name, args } or { error }.
  function normalizeCall(c) {
    if (!c || typeof c !== "object") return { error: "send a JSON object with name and arguments" };
    const f = c.function && typeof c.function === "object" ? c.function : c.functionCall && typeof c.functionCall === "object" ? c.functionCall : c;
    const nm = f.name || c.name || c.tool;
    let args = f.arguments !== undefined ? f.arguments : f.input !== undefined ? f.input : f.args !== undefined ? f.args : c.arguments;
    if (typeof args === "string") {
      if (!args.trim()) args = {};
      else try { args = JSON.parse(args); } catch { return { error: "arguments is a string but not JSON" }; }
    }
    if (!nm) return { error: "missing tool name" };
    return { name: String(nm), args: args == null ? {} : args };
  }

  // ---------- the tool list for each kind of model ----------
  const plainSchema = (p) => JSON.parse(JSON.stringify(p));
  // Gemini's function schema takes a subset of JSON Schema.
  function geminiSchema(p) {
    const q = plainSchema(p);
    delete q.additionalProperties;
    for (const v of Object.values(q.properties)) { delete v.maxLength; if (v.type === "integer") v.type = "integer"; }
    if (!q.required.length) delete q.required;
    return q;
  }
  function describe(t) { return t.description + (t.access === "live" ? " [opens GSA Auctions pages]" : " [GavelHawk data only]"); }
  function tools(format = "openai") {
    switch (format) {
      case "openai": return TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: describe(t), parameters: plainSchema(t.parameters) } }));
      case "anthropic": return TOOLS.map((t) => ({ name: t.name, description: describe(t), input_schema: plainSchema(t.parameters) }));
      case "mcp": return TOOLS.map((t) => ({ name: t.name, description: describe(t), inputSchema: plainSchema(t.parameters),
        annotations: { readOnlyHint: /^gavelhawk_(status|list_|get_|true_cost|budget|past_closes|pickups)/.test(t.name), openWorldHint: t.access === "live" } }));
      case "gemini": return [{ functionDeclarations: TOOLS.map((t) => ({ name: t.name, description: describe(t), parameters: geminiSchema(t.parameters) })) }];
      case "raw": return TOOLS.map((t) => ({ name: t.name, access: t.access, description: t.description, parameters: plainSchema(t.parameters) }));
      default: return null;
    }
  }
  const FORMATS = ["openai", "anthropic", "mcp", "gemini", "raw"];

  // What the agent is told about each site.
  function siteSummary(sites, settings) {
    const on = new Set((settings && settings.enabledSites) || []);
    return sites.all().map((x) => ({
      id: x.id, name: x.name, on: on.has(x.id), agent_access: siteAccess(x),
      agent_can: siteFull(x)
        ? ["read saved lots", "refresh lots", "check now", "practice runs", "bid requests you confirm"]
        : ["read saved lots"],
      bid_kinds_for_you: sites.bidKinds(x), terms: x.termsNote || ""
    }));
  }

  globalThis.GHAgent = { API, PREFIX, TOOLS, FORMATS, AGENT_SETTINGS, DEFAULT_CFG, cleanCfg, bridgeUrlOk,
    siteAccess, siteFull, toolName: name, checkArgs, authorize, dispatch, normalizeCall, tools, siteSummary };
})();
