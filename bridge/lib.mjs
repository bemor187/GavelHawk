// Shared by the bridge, the CLI and the MCP server. Node 20+, no npm packages.
// Loads GavelHawk's own tool list and site rules (src/core/agent.js and the
// site adapters) so every tool, in every format, comes from one place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_PORT = 8797;
export const DEFAULT_URL = `http://127.0.0.1:${DEFAULT_PORT}`;

let loaded = null;
// { GHAgent, GHSites, version } from the extension's own files.
export function loadGavelHawk() {
  if (loaded) return loaded;
  const sitesDir = path.join(ROOT, 'src', 'sites');
  const ids = fs.readdirSync(sitesDir).filter((d) => fs.existsSync(path.join(sitesDir, d, 'site.json'))).sort();
  const files = ['src/shared/cost.js', 'src/sites/registry.js', 'src/sites/generic.js',
    ...ids.map((d) => `src/sites/${d}/adapter.js`), 'src/core/agent.js'];
  const ctx = { console, URL, setTimeout, clearTimeout };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')).version;
  loaded = { GHAgent: ctx.GHAgent, GHSites: ctx.GHSites, version };
  return loaded;
}

// JSON that crossed the vm boundary, as plain objects.
export const plain = (x) => JSON.parse(JSON.stringify(x));

export function tokenFile() { return path.join(os.homedir(), '.gavelhawk', 'token'); }
export function loadToken({ token, env = process.env, file = tokenFile(), create = true } = {}) {
  if (token) return token;
  if (env.GAVELHAWK_TOKEN) return env.GAVELHAWK_TOKEN;
  try { const t = fs.readFileSync(file, 'utf8').trim(); if (t) return t; } catch { /* none yet */ }
  if (!create) return '';
  const t = crypto.randomBytes(24).toString('base64url');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, t + '\n', { mode: 0o600 });
  return t;
}

// A small client for the bridge's HTTP API.
export function makeClient({ base = process.env.GAVELHAWK_URL || DEFAULT_URL, token, fetchImpl = fetch } = {}) {
  return async function bridge(method, p, body) {
    let res;
    try {
      res = await fetchImpl(base.replace(/\/$/, '') + p, {
        method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw Object.assign(new Error(`Can't reach the GavelHawk bridge at ${base}. Start it with: node bridge/gavelhawk-bridge.mjs`), { code: 'no_bridge' });
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || 'bridge answered ' + res.status), { status: res.status, code: data.code });
    return data;
  };
}
