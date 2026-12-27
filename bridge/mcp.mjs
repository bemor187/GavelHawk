#!/usr/bin/env node
// GavelHawk MCP server (stdio), for MCP clients such as Claude Desktop and
// Claude Code. Node 20+, no npm packages. Needs the bridge running and
// GavelHawk connected to it. Tools come from src/core/agent.js.
//
//   { "mcpServers": { "gavelhawk": { "command": "node", "args": ["/path/to/GavelHawk/bridge/mcp.mjs"] } } }
//
// GAVELHAWK_URL (default http://127.0.0.1:8797), GAVELHAWK_TOKEN (default ~/.gavelhawk/token).
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { loadGavelHawk, loadToken, makeClient, plain } from './lib.mjs';

const PROTOCOL = '2025-06-18';

export function makeServer({ client } = {}) {
  const { GHAgent, version } = loadGavelHawk();
  const bridge = client || makeClient({ token: loadToken({ create: false }) });
  const text = (x) => [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x, null, 2) }];

  return async function handle(msg) {
    const { id, method, params = {} } = msg || {};
    const reply = (result) => (id === undefined ? null : { jsonrpc: '2.0', id, result });
    const error = (code, message) => (id === undefined ? null : { jsonrpc: '2.0', id, error: { code, message } });
    switch (method) {
      case 'initialize':
        return reply({ protocolVersion: params.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'gavelhawk', version },
          instructions: 'GavelHawk tracks government and surplus auctions. Call gavelhawk_status first. Agents may open, read or bid on a site only where its terms allow bots (GSA Auctions). Elsewhere use saved data only. Real bids are requests the owner confirms in GavelHawk.' });
      case 'notifications/initialized': case 'notifications/cancelled': return null;
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: plain(GHAgent.tools('mcp')) });
      case 'tools/call': {
        const name = GHAgent.toolName(String(params.name || ''));
        if (!name) return reply({ isError: true, content: text(`No tool "${params.name}".`) });
        try {
          const r = await bridge('POST', '/v1/call', { name, arguments: params.arguments || {} });
          return reply({ content: text(r.result), structuredContent: r.result && typeof r.result === 'object' && !Array.isArray(r.result) ? r.result : { result: r.result } });
        } catch (e) {
          return reply({ isError: true, content: text({ ok: false, code: e.code || 'failed', error: e.message }) });
        }
      }
      default: return error(-32601, 'Method not found: ' + method);
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const handle = makeServer();
  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n'); return; }
    const res = await handle(msg);
    if (res) process.stdout.write(JSON.stringify(res) + '\n');
  });
}
