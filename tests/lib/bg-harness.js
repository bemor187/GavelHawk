// Runs the real background worker (src/background.js) in Node with a fake
// chrome.* API and an in-memory record store, for agent API tests. Not Chrome:
// tabs, notifications and alarms are recorded, not run.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const ROOT = path.resolve(__dirname, "..", "..");

// background.js and the files it imports, in import order (recursive).
function scriptOrder(rel, seen = new Set(), out = []) {
  if (seen.has(rel)) return out;
  seen.add(rel);
  const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
  for (const m of src.matchAll(/^import\s+"(\.[^"]+)";/gm)) scriptOrder(path.posix.join(path.posix.dirname(rel), m[1]), seen, out);
  out.push(rel);
  return out;
}

function events() { const l = []; return { addListener: (f) => l.push(f), removeListener: (f) => { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); }, _l: l }; }

function area(name, data, changed) {
  return {
    _data: data,
    async get(k) {
      if (k == null) return { ...data };
      const keys = Array.isArray(k) ? k : typeof k === "string" ? [k] : Object.keys(k);
      return JSON.parse(JSON.stringify(Object.fromEntries(keys.filter((x) => x in data).map((x) => [x, data[x]]))));
    },
    async set(o) {
      const ch = {};
      for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: data[k], newValue: v }; data[k] = JSON.parse(JSON.stringify(v)); }
      for (const f of changed._l) f(ch, name);
    },
    async remove(k) { for (const x of [].concat(k)) delete data[x]; }
  };
}

function loadBackground({ local = {}, session = {}, records = [], pages = () => null, WebSocket } = {}) {
  const changed = events();
  const calls = { tabs: [], notifications: [], alarms: [] };
  let tabSeq = 1;
  const chrome = {
    storage: { local: area("local", local, changed), session: area("session", session, changed), onChanged: changed },
    alarms: { create: (n, o) => calls.alarms.push([n, o]), clear: async () => true, onAlarm: events() },
    runtime: { onInstalled: events(), onStartup: events(), onMessage: events(), onConnect: events(),
      getURL: (p) => "chrome-extension://abcdefghijklmnopabcdefghijklmnop/" + p,
      getManifest: () => JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")), sendMessage: async () => null },
    notifications: { create: (id, o) => calls.notifications.push(o), clear() {}, onClicked: events(), onButtonClicked: events() },
    action: { setBadgeText() {}, setBadgeBackgroundColor() {} },
    tabs: {
      create: async (o) => { const t = { id: tabSeq++, url: o.url, status: "complete" }; calls.tabs.push(o); return t; },
      remove: async () => {}, get: async (id) => ({ id, status: "complete" }), onUpdated: events(),
      sendMessage: async (id, msg) => { const tab = calls.tabs[id - 1]; const r = pages(tab && tab.url, msg); if (r == null) throw new Error("no page"); return r; }
    }
  };
  const ctx = { console: { log() {}, error() {}, warn() {} }, URL, setTimeout, clearTimeout, setInterval, clearInterval,
    fetch: async () => { throw new Error("no network in tests"); }, chrome, WebSocket };
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  const order = scriptOrder("src/background.js");
  for (const rel of order) {
    if (rel === "src/background.js") {
      // In-memory store with the real record shape, before the worker reads it.
      const S = ctx.GHStore, mem = new Map();
      for (const r of records) mem.set(r.id, S.makeRecord(r));
      const copy = (x) => (x ? JSON.parse(JSON.stringify(x)) : null);
      Object.assign(S, {
        get: async (id) => copy(mem.get(id)),
        all: async () => [...mem.values()].map(copy),
        put: async (r) => { const x = S.makeRecord(r); mem.set(x.id, x); return copy(x); },
        putMany: async (rs) => { for (const r of rs) mem.set(r.id, S.makeRecord(r)); },
        update: async (id, fn) => {
          const cur = mem.get(id) || null;
          const next = fn(cur ? copy(cur) : null);
          if (next === null) { mem.delete(id); return null; }
          if (next === undefined) return copy(cur);
          const x = S.makeRecord({ ...next, id }); mem.set(id, x); return copy(x);
        }
      });
      ctx.GHMigrate.run = async () => ({ migrated: 0 });
    }
    let src = fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^import\s+"[^"]+";.*$/gm, "");
    vm.runInContext(src, ctx, { filename: rel });
  }
  // A message as the dashboard (an extension page) would send it.
  const send = (msg, sender = { url: chrome.runtime.getURL("src/dashboard/dashboard.html") }) =>
    new Promise((res) => chrome.runtime.onMessage._l[0](msg, sender, res));
  return { ctx, chrome, calls, local, session, send, agent: ctx.gavelHawkAgent };
}

module.exports = { loadBackground, scriptOrder };
