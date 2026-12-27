#!/usr/bin/env node
// GavelHawk command line, for agents and scripts. Talks to the local bridge
// (bridge/gavelhawk-bridge.mjs). Node 20+, no npm packages. Prints JSON.
//
//   node bridge/gavelhawk.mjs status
//   node bridge/gavelhawk.mjs tools [--format openai|anthropic|mcp|gemini|raw]   (no bridge needed)
//   node bridge/gavelhawk.mjs help [tool]
//   node bridge/gavelhawk.mjs <tool> [--arg value ...]     e.g.  list_lots --status won --limit 5
//   node bridge/gavelhawk.mjs call <tool> '<json arguments>'
//
// GAVELHAWK_URL (default http://127.0.0.1:8797) and GAVELHAWK_TOKEN (default
// ~/.gavelhawk/token). Exit code 0 ok, 1 refused or failed, 2 bad command line.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGavelHawk, loadToken, makeClient, plain } from './lib.mjs';

const out = (x) => process.stdout.write(JSON.stringify(x, null, 2) + '\n');
const err = (x) => process.stderr.write(JSON.stringify(x, null, 2) + '\n');

// --key value pairs into typed arguments, by the tool's own schema.
export function parseArgs(tool, argv) {
  const props = tool.parameters.properties, a = {};
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (!t.startsWith('--')) throw new Error(`unexpected "${t}" (use --name value)`);
    let [k, v] = t.slice(2).split(/=(.*)/s);
    const key = k in props ? k : k.replace(/-/g, '_') in props ? k.replace(/-/g, '_') : null;
    if (!key) throw new Error(`${tool.name} has no argument "${k}" (takes: ${Object.keys(props).join(', ') || 'nothing'})`);
    const sc = props[key];
    if (v === undefined) {
      if (sc.type === 'boolean' && (argv[i + 1] == null || argv[i + 1].startsWith('--'))) { a[key] = true; continue; }
      v = argv[++i];
      if (v === undefined) throw new Error(`--${k} needs a value`);
    }
    if (sc.type === 'number' || sc.type === 'integer') { const x = Number(v); if (v === '' || !isFinite(x)) throw new Error(`--${k} must be a number`); a[key] = x; }
    else if (sc.type === 'boolean') { if (!/^(true|false)$/i.test(v)) throw new Error(`--${k} must be true or false`); a[key] = /^true$/i.test(v); }
    else a[key] = v;
  }
  return a;
}

function usage(GHAgent) {
  const lines = ['GavelHawk command line. Tools (call with or without the gavelhawk_ prefix):', ''];
  for (const t of GHAgent.TOOLS) lines.push(`  ${t.name.replace(GHAgent.PREFIX, '').padEnd(16)} ${t.access === 'live' ? '[GSA only] ' : ''}${t.description.split('. ')[0].replace(/\.$/, '')}.`);
  lines.push('', 'node bridge/gavelhawk.mjs help <tool>   arguments of one tool', 'node bridge/gavelhawk.mjs tools --format openai   the tool list for a model', 'See docs/AGENTS.md.');
  return lines.join('\n');
}

export async function main(argv, { client } = {}) {
  const { GHAgent } = loadGavelHawk();
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(usage(GHAgent)); return 0; }
  if (cmd === 'help') {
    const nm = rest[0] && GHAgent.toolName(rest[0]);
    if (!nm) { console.log(usage(GHAgent)); return rest[0] ? 2 : 0; }
    out(plain(GHAgent.tools('raw').find((t) => t.name === nm)));
    return 0;
  }
  if (cmd === 'tools') {
    const i = rest.indexOf('--format');
    const fmt = i >= 0 ? rest[i + 1] : 'openai';
    const t = GHAgent.tools(fmt);
    if (!t) { err({ ok: false, code: 'bad_args', error: `format must be one of ${GHAgent.FORMATS.join(', ')}` }); return 2; }
    out(plain(t));
    return 0;
  }
  const bridge = client || makeClient({ token: loadToken({ create: false }) });
  try {
    if (cmd === 'status') { out(await bridge('GET', '/v1/status')); return 0; }
    let name, args;
    if (cmd === 'call') {
      name = GHAgent.toolName(rest[0] || '');
      if (!name) { err({ ok: false, code: 'unknown_tool', error: `No tool "${rest[0] || ''}".` }); return 2; }
      try { args = rest[1] ? JSON.parse(rest[1]) : {}; } catch { err({ ok: false, code: 'bad_args', error: 'arguments must be JSON' }); return 2; }
    } else {
      name = GHAgent.toolName(cmd);
      if (!name) { err({ ok: false, code: 'unknown_tool', error: `No command or tool "${cmd}". Run with --help.` }); return 2; }
      try { args = parseArgs(GHAgent.TOOLS.find((t) => t.name === name), rest); }
      catch (e) { err({ ok: false, code: 'bad_args', error: e.message }); return 2; }
    }
    const r = await bridge('POST', '/v1/call', { name, arguments: args });
    out(r.result);
    return 0;
  } catch (e) {
    err({ ok: false, code: e.code || 'failed', error: e.message });
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
