# GavelHawk for AI agents (v0.3.0, agent API 1)

Claude, Grok, ChatGPT, Gemini, local models and plain scripts can all use GavelHawk through one set of
tools. There are four ways in; every one ends in the same code in the extension, with the same rules.

| You are | Use | Needs |
|---|---|---|
| A model with function calling (any cloud or local model) | **HTTP bridge**, `POST /v1/call` with the tool list from `GET /v1/tools?format=...` | the bridge running, GavelHawk connected to it |
| A shell agent or a script (Claude Code, Grok CLI, cron on a Pi) | **CLI**, `node bridge/gavelhawk.mjs` | same |
| An MCP client (Claude Desktop, Claude Code, Cursor, others) | **MCP server**, `node bridge/mcp.mjs` | same |
| A headless browser runner (Playwright) | **Worker API**, `self.gavelHawkAgent` in the service worker | Chromium with GavelHawk loaded |

Node 20 or newer, no npm packages. Nothing here works until you turn it on in **GavelHawk Settings > Agents**.

## The rule: an agent gets no more than a person, and less where a site bans bots

An agent driving an auction site *is* a bot, and most of these sites' terms ban bots
(docs/bidding-terms.md). So:

| Site | What an agent can do through GavelHawk |
|---|---|
| **GSA Auctions** | Everything below, plus refresh lots, check now, watch any lot by link, practice runs, and **bid requests you confirm** |
| BidSpotter, Public Surplus, GovDeals, AllSurplus, HiBid, Proxibid, eBay, LiveAuctioneers, Municibid | **GavelHawk's own saved data only**: list and read saved lots, notes, max bids, true cost, budget, past closes, pickups, saved searches, settings. GavelHawk never opens, reads or bids on these sites for an agent, and an agent can't add new lots from them (you open the lot and press Watch yourself). |

- **An agent can never place a real bid.** `gavelhawk_propose_bid` puts a request under **Scheduled bids >
  Bids an agent asked for**, and GavelHawk shows a notification. Nothing is bid until you press **Confirm
  this bid** there. Requests expire after 24 hours or when their time passes. Only GavelHawk's own pages can
  confirm; a web page, the bridge or an agent can't.
- Bid requests and practice runs need **Let agents ask for bids** (off by default) *and* GSA Auctions ticked
  under Settings > Bidding.
- Agents can change cost and pickup settings (ZIP, tax, premium, gas, budget cap). They can't change which
  sites are on, bidding switches or agent switches. Those live apart from settings (`chrome.storage.local`
  `agent`), so a backup file can't turn them on either.
- The rules are in `src/core/agent.js` (`authorize`). A site gets live agent tools only when its adapter sets
  `capabilities.agent` and `capabilities.alerts` (`src/sites/adapter-contract.md`); tests/unit/14-agent.js
  fails if any site but GSA Auctions does.

## Setup

1. Run the bridge on the computer where Chrome runs:
   ```sh
   node bridge/gavelhawk-bridge.mjs          # prints a token; kept in ~/.gavelhawk/token (mode 600)
   ```
2. In GavelHawk Settings > Agents: tick **Let agents use GavelHawk**, paste the token, press **Save bridge**,
   tick **Connect to the local bridge**. The status line says "connected ✓". Tick **Let agents ask for bids**
   only if you want bid requests.
3. Check it: `node bridge/gavelhawk.mjs status`

Bridge options: `--port 8797`, `--host 127.0.0.1`, `--token T` (or `GAVELHAWK_TOKEN`).
Clients read `GAVELHAWK_URL` (default `http://127.0.0.1:8797`) and `GAVELHAWK_TOKEN` (default the token file).

## The tools

`node bridge/gavelhawk.mjs --help` lists them; `node bridge/gavelhawk.mjs help <tool>` shows one tool's
arguments. Names start with `gavelhawk_`; the CLI also takes them without it.

| Tool | Access | What it does |
|---|---|---|
| `status` | data | Version, which sites are on, what an agent may do on each, waiting requests. Call first. |
| `list_sites` | data | Every site, on or off, with `agent_access` "full" or "local-data". |
| `list_lots` | data | Saved lots: `status`, `site`, `watched`, `q`, `open_only`, `limit`. |
| `get_lot` | data | One lot (`id` or `url`) with bids, notes, history and true cost at its price. |
| `watch_lot` / `unwatch_lot` | data | Watch any GSA Auctions lot by link; elsewhere only lots already saved. |
| `set_note`, `set_max_bid` | data | Your note; your max bid for outbid alerts and the budget (places no bid). |
| `true_cost` | data | Bid + premium + tax (+ gas when a gas price is set). |
| `budget` | data | Money on open bids, your cap, and whether a new bid goes over. |
| `past_closes` | data | What similar lots closed for. |
| `pickups`, `set_pickup` | data | Wins to collect, grouped into trips; set a deadline or mark picked up. |
| `list_searches` | data | Saved searches and their new lots. |
| `list_bids`, `cancel_bid` | data | Scheduled bids, waiting requests, last result; cancel or withdraw (nothing is bid). |
| `get_settings`, `update_settings` | data | Cost and pickup settings only. |
| `refresh_lot` | GSA | Read a GSA lot's page now. |
| `check_now` | GSA | Check watched lots and saved searches now (only GSA Auctions is read). |
| `practice_bid` | GSA | Open the lot, find the bid box, click nothing. |
| `propose_bid` | GSA | Ask you to confirm a real bid (`kind` now, at with `when`, or snipe with `lead_sec`). |

Answers are JSON. Errors come back as `{ "ok": false, "code": "...", "error": "plain words" }`. Codes:
`off`, `unknown_tool`, `bad_args`, `unknown_site`, `site_not_allowed`, `site_off`, `bids_off`,
`bid_not_allowed`, `not_found`, `need_close_time`, `busy`, `no_extension`, `timeout`.

## Any model with function calling

Get the tool list in your model's shape, give it to the model, and send each tool call it makes to
`POST /v1/call` as it came. The bridge reads OpenAI (`{ "function": { "name", "arguments": "<json>" } }`),
Anthropic (`{ "name", "input" }`), Gemini (`{ "functionCall": { "name", "args" } }`) and MCP/plain
(`{ "name", "arguments" }`) calls, one at a time or as a list (`[...]` or `{ "tool_calls": [...] }`).
An `id` on the call comes back on the answer, so you can match tool results.

```sh
TOKEN=$(cat ~/.gavelhawk/token)
curl -s -H "Authorization: Bearer $TOKEN" "http://127.0.0.1:8797/v1/tools?format=openai" > tools.json   # or anthropic, gemini, mcp, raw
curl -s -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"gavelhawk_list_lots","arguments":{"status":"winning"}}' http://127.0.0.1:8797/v1/call
curl -s -H "Authorization: Bearer $TOKEN" -d '{"amount":1500}' http://127.0.0.1:8797/v1/tools/gavelhawk_true_cost
```

OpenAI-compatible APIs (OpenAI, xAI Grok, Groq, OpenRouter, Ollama, LM Studio): pass `tools.json` as
`tools`. Anthropic: `format=anthropic` as `tools`. Gemini: `format=gemini` as `tools`. The CLI prints the
same lists with no bridge running: `node bridge/gavelhawk.mjs tools --format anthropic`.

Status codes: 200 ok, 400 bad call, 401 wrong token, 403 a web page called, or the rule refused it,
404 not saved, 409 busy, 422 refused for another reason, 503 GavelHawk not connected, 504 no answer in time.

## CLI

```sh
node bridge/gavelhawk.mjs status
node bridge/gavelhawk.mjs list_lots --status won --limit 5
node bridge/gavelhawk.mjs true_cost --amount 1500 --url https://www.gsaauctions.gov/auctions/preview/383003
node bridge/gavelhawk.mjs propose_bid --url https://www.gsaauctions.gov/auctions/preview/383003 --amount 4300 --kind snipe --lead_sec 8 --reason "below last close"
node bridge/gavelhawk.mjs call gavelhawk_budget '{"amount":2000}'
```

Prints JSON on stdout; errors as JSON on stderr. Exit 0 ok, 1 refused or failed, 2 bad command line.

## MCP

```json
{ "mcpServers": { "gavelhawk": { "command": "node", "args": ["/path/to/GavelHawk/bridge/mcp.mjs"] } } }
```

Claude Code: `claude mcp add gavelhawk -- node /path/to/GavelHawk/bridge/mcp.mjs`. Tools carry
`readOnlyHint` and `openWorldHint` (true for the GSA tools).

## Worker API (headless runners)

With **Let agents use GavelHawk** on, the service worker has `self.gavelHawkAgent`:

```js
const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
await sw.evaluate(() => self.gavelHawkAgent.call('gavelhawk_list_lots', { open_only: true }));
await sw.evaluate(() => self.gavelHawkAgent.tools('openai'));
```

## Raspberry Pi and other machines

The bridge listens on 127.0.0.1 only. For an agent on another machine (a Pi, a server), keep it that way
and reach it through an SSH tunnel (`ssh -L 8797:127.0.0.1:8797 you@desktop`) or `tailscale serve`, rather
than `--host 0.0.0.0`. GavelHawk accepts a `ws://` bridge address only on this computer; anything else
must be `wss://`.

## Safety built in

- Every switch starts off. Turning **Let agents use GavelHawk** off disconnects the bridge and refuses every
  call.
- Every bridge call needs the token. Requests that carry a browser `Origin` are refused, so web pages can't
  use the bridge. The extension socket accepts only a `chrome-extension://` origin.
- The token stays on your computer: in `~/.gavelhawk/token` and in GavelHawk's local storage. It isn't in
  backups or exports.
- The bridge refuses clearly wrong calls early; the extension checks everything again with your real switches.
- Settings > Agents shows the last agent call; an agent's reason for a bid shows on its request, marked as
  the agent's words.

## Honest limits

- Tested with Node only: the real background worker runs with a fake Chrome API and an in-memory store
  (tests/lib/bg-harness.js), connected over a real WebSocket to the real bridge, with the CLI and MCP
  server on top. Not yet run in Chrome or headless Chromium, on a Pi, or with a live model.
- MV3 can stop the service worker; GavelHawk pings the bridge every 20 s while connected and reconnects
  within a minute after a restart.
- `check_now` and `refresh_lot` open GSA Auctions pages in background tabs, like the timer does. GSA's terms
  were last read 2026-12-21 (docs/bidding-terms.md).
