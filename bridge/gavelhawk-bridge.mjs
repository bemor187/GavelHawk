#!/usr/bin/env node
// GavelHawk local bridge: an HTTP API on this computer for AI agents and
// scripts, and a WebSocket the GavelHawk extension connects out to.
// Node 20+, no npm packages. Runs on a desktop or a Raspberry Pi.
//
//   node bridge/gavelhawk-bridge.mjs [--port 8797] [--host 127.0.0.1] [--token T]
//
// The extension (Settings > Agents > Connect to the local bridge) connects to
// ws://127.0.0.1:8797/ext?token=...  Agents call, with Authorization: Bearer <token>:
//   GET  /v1/status
//   GET  /v1/tools?format=openai|anthropic|mcp|gemini|raw
//   POST /v1/call          one call ({ name, arguments }, or an OpenAI / Anthropic /
//                          Gemini tool call as the model sent it), or a list of them
//   POST /v1/tools/<name>  the body is the arguments
// The token comes from --token, GAVELHAWK_TOKEN, or ~/.gavelhawk/token (made on
// first start). The extension decides what each call may do; this bridge only
// passes calls on and refuses clearly wrong ones early. See docs/AGENTS.md.
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGavelHawk, loadToken, plain, DEFAULT_PORT } from './lib.mjs';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_BODY = 1024 * 1024;
const MAX_BATCH = 20;
const SLOW = new Set(['gavelhawk_check_now', 'gavelhawk_refresh_lot', 'gavelhawk_pickups']);

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// HTTP status for each error code the extension or this bridge gives.
export const STATUS = { bad_args: 400, unknown_tool: 400, unknown_site: 400, unknown_method: 400,
  off: 403, site_not_allowed: 403, site_off: 403, bids_off: 403, bid_not_allowed: 403,
  not_found: 404, busy: 409, no_extension: 503, timeout: 504 };
const statusOf = (code) => STATUS[code] || 422;

// ---------- minimal WebSocket (RFC 6455) for the one extension connection ----------
function wsFrame(text, opcode = 1) {
  const data = Buffer.from(text);
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
  return Buffer.concat([head, data]);
}
function wsReader(onText, onClose, onPing) {
  let buf = Buffer.alloc(0), parts = [];
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const fin = buf[0] & 0x80, op = buf[0] & 0x0f, masked = buf[1] & 0x80;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (len > 16 * MAX_BODY) { onClose(1009); return; }
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      let payload = buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const mask = buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      }
      buf = buf.subarray(need);
      if (op === 8) { onClose(1000); return; }
      if (op === 9) { onPing(payload); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2 || op === 0) {
        parts.push(payload);
        if (fin) { const text = Buffer.concat(parts).toString('utf8'); parts = []; onText(text); }
      }
    }
  };
}

export function createBridge({ token, allowOrigin, log = () => {}, callTimeoutMs = 60000, slowTimeoutMs = 240000 } = {}) {
  if (!token) throw new Error('a token is required');
  const { GHAgent, GHSites, version } = loadGavelHawk();
  // Only a Chrome extension may take the /ext socket. A web page also sends an
  // Origin, but never chrome-extension://.
  const originOk = allowOrigin || ((o) => typeof o === 'string' && /^chrome-extension:\/\/[a-p]{32}$/.test(o));
  let ext = null;          // { socket, version }
  let seq = 0;
  const pending = new Map();

  function sendToExt(method, params, timeoutMs) {
    if (!ext) return Promise.reject(Object.assign(new Error('GavelHawk is not connected to this bridge. In GavelHawk Settings > Agents, turn on "Let agents use GavelHawk" and "Connect to the local bridge", and paste the token.'), { code: 'no_extension' }));
    const id = ++seq;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { pending.delete(id); rej(Object.assign(new Error('GavelHawk did not answer in time.'), { code: 'timeout' })); }, timeoutMs);
      pending.set(id, { res, rej, timer });
      ext.socket.write(wsFrame(JSON.stringify({ id, method, params })));
    });
  }

  // Refuse what's wrong whatever the owner's switches say (unknown tool, bad
  // arguments, a live tool on a site whose terms ban bots). The extension
  // checks everything again, with the owner's real switches.
  const allIds = GHSites.all().map((s) => s.id);
  function precheck(name, args) {
    const a = GHAgent.authorize(name, args, { cfg: { api: true, bids: true }, settings: { enabledSites: allIds, bidSites: allIds }, sites: GHSites });
    return a.ok ? { name: a.tool.name, args } : plain(a);
  }

  async function oneCall(raw) {
    const echo = raw && typeof raw === 'object' && raw.id != null ? { id: String(raw.id) } : {};
    const c = plain(GHAgent.normalizeCall(raw));
    if (c.error) return { ...echo, ok: false, code: 'bad_args', error: c.error };
    const pre = precheck(c.name, c.args);
    if (pre.ok === false) return { ...echo, name: c.name, ok: false, code: pre.code, error: pre.error };
    try {
      const r = await sendToExt('call', { name: pre.name, arguments: c.args }, SLOW.has(pre.name) ? slowTimeoutMs : callTimeoutMs);
      return { ...echo, name: pre.name, ok: true, result: r };
    } catch (e) {
      return { ...echo, name: pre.name, ok: false, code: e.code || 'failed', error: e.message };
    }
  }

  function json(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }
  function readBody(req) {
    return new Promise((res, rej) => {
      const chunks = []; let n = 0;
      req.on('data', (c) => { n += c.length; if (n > MAX_BODY) { rej(Object.assign(new Error('body too big'), { code: 'bad_args' })); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        try { res(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); }
        catch { rej(Object.assign(new Error('body must be JSON'), { code: 'bad_args' })); }
      });
      req.on('error', rej);
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://bridge');
    // Browsers send an Origin on cross-site requests; agents (curl, MCP, scripts) don't.
    if (req.headers.origin) return json(res, 403, { ok: false, code: 'forbidden', error: 'requests from web pages are not accepted' });
    if (!same(String(req.headers.authorization || ''), 'Bearer ' + token)) return json(res, 401, { ok: false, code: 'token', error: 'missing or wrong token' });
    try {
      if (req.method === 'GET' && url.pathname === '/v1/status') {
        const base = { bridge: version, api: GHAgent.API, extension: !!ext, extension_version: ext?.version || null };
        if (!ext) return json(res, 200, base);
        try { return json(res, 200, { ...base, ...(await sendToExt('status', {}, 15000)) }); }
        catch (e) { return json(res, 200, { ...base, error: e.message }); }
      }
      if (req.method === 'GET' && url.pathname === '/v1/tools') {
        const fmt = url.searchParams.get('format') || 'openai';
        const t = GHAgent.tools(fmt);
        if (!t) return json(res, 400, { ok: false, code: 'bad_args', error: `format must be one of ${GHAgent.FORMATS.join(', ')}` });
        return json(res, 200, plain(t));
      }
      if (req.method === 'POST' && url.pathname === '/v1/call') {
        const body = await readBody(req);
        const list = Array.isArray(body) ? body : Array.isArray(body?.tool_calls) ? body.tool_calls : null;
        if (list) {
          if (list.length > MAX_BATCH) return json(res, 400, { ok: false, code: 'bad_args', error: `at most ${MAX_BATCH} calls at once` });
          const results = [];
          for (const c of list) results.push(await oneCall(c));      // in order, one at a time
          log(`batch of ${list.length}`);
          return json(res, 200, { results });
        }
        const r = await oneCall(body);
        log(`${r.name || '?'}: ${r.ok ? 'ok' : r.code}`);
        return json(res, r.ok ? 200 : statusOf(r.code), r);
      }
      const m = url.pathname.match(/^\/v1\/tools\/([A-Za-z0-9_-]{1,64})$/);
      if (req.method === 'POST' && m) {
        const r = await oneCall({ name: m[1], arguments: await readBody(req) });
        log(`${r.name || m[1]}: ${r.ok ? 'ok' : r.code}`);
        return json(res, r.ok ? 200 : statusOf(r.code), r);
      }
      return json(res, 404, { ok: false, code: 'not_found', error: 'not found' });
    } catch (e) {
      return json(res, statusOf(e.code), { ok: false, code: e.code || 'failed', error: e.message });
    }
  });

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://bridge');
    const refuse = (code, msg) => { socket.end(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`); };
    if (url.pathname !== '/ext') return refuse(404, 'Not Found');
    if (!originOk(req.headers.origin)) return refuse(403, 'Forbidden');
    const key = req.headers['sec-websocket-key'];
    if (!key) return refuse(400, 'Bad Request');
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
    if (!same(url.searchParams.get('token') || '', token)) {
      // Close with 4001 so Settings can say the token is wrong.
      const reason = Buffer.from('bad token'); const p = Buffer.alloc(2 + reason.length); p.writeUInt16BE(4001, 0); reason.copy(p, 2);
      socket.end(Buffer.concat([Buffer.from([0x88, p.length]), p]));
      return;
    }
    if (ext) { try { ext.socket.end(); } catch { /* old one */ } }
    const me = { socket, version: '' };
    ext = me;
    log('GavelHawk connected');
    const drop = () => {
      if (ext !== me) return;
      ext = null;
      for (const [id, p] of pending) { clearTimeout(p.timer); p.rej(Object.assign(new Error('GavelHawk disconnected.'), { code: 'no_extension' })); pending.delete(id); }
      log('GavelHawk disconnected');
    };
    socket.on('data', wsReader((text) => {
      let msg; try { msg = JSON.parse(text); } catch { return; }
      if (msg.hello) { me.version = String(msg.version || ''); return; }
      if (msg.id == null || !pending.has(msg.id)) return;
      const p = pending.get(msg.id); pending.delete(msg.id); clearTimeout(p.timer);
      if (msg.error) p.rej(Object.assign(new Error(msg.error), { code: msg.code || 'failed' })); else p.res(msg.result);
    }, () => { try { socket.end(Buffer.from([0x88, 0])); } catch { /* gone */ } drop(); },
    (payload) => { try { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); } catch { /* gone */ } }));
    socket.on('close', drop);
    socket.on('error', drop);
  });

  return { server, connected: () => !!ext };
}

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') o.help = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  return o;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = args(process.argv.slice(2));
  if (a.help) {
    console.log('node bridge/gavelhawk-bridge.mjs [--port 8797] [--host 127.0.0.1] [--token T]\nSee docs/AGENTS.md.');
    process.exit(0);
  }
  const host = a.host || '127.0.0.1';
  const port = Number(a.port || DEFAULT_PORT);
  const token = loadToken({ token: a.token });
  const { server } = createBridge({ token, log: (m) => console.log(new Date().toISOString(), m) });
  server.listen(port, host, () => {
    console.log(`GavelHawk bridge on http://${host}:${port}  (extension socket ws://${host}:${port}/ext)`);
    console.log(`Token: ${token}`);
    console.log('Paste the token in GavelHawk Settings > Agents, then turn on "Connect to the local bridge".');
    if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
      console.log('Warning: listening beyond this computer. Anyone on that network with the token can use your GavelHawk data and send bid requests. Prefer an SSH tunnel.');
    }
  });
}
