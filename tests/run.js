#!/usr/bin/env node
// GavelHawk unit tests. Node only, no npm install:  node tests/run.js
// Runs the page parsers against saved HTML fixtures in a tiny DOM
// (tests/lib/minidom.js), plus the shared helpers. Exit code 1 on failure.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert/strict");
const { parseHTML } = require("./lib/minidom");

const ROOT = path.resolve(__dirname, "..");
const FIX = path.join(__dirname, "fixtures");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

// Scripts a GovDeals page gets, in manifest order (minus pagehook/content UI).
const PAGE_SCRIPTS = ["src/shared/cost.js", "src/sites/registry.js", "src/sites/govdeals/adapter.js"];

// ---------- tiny test runner ----------
const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const suites = [];
// Each tests/unit/*.js file exports (ctx) => void and registers tests.
function loadSuites() {
  const dir = path.join(__dirname, "unit");
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()) suites.push(path.join(dir, f));
}

// A stub of the chrome.* APIs the shared scripts touch at load time or in tests.
function chromeStub(store = {}) {
  return {
    storage: {
      local: {
        async get(k) {
          if (k == null) return { ...store };
          const keys = Array.isArray(k) ? k : typeof k === "string" ? [k] : Object.keys(k);
          return Object.fromEntries(keys.filter((x) => x in store).map((x) => [x, store[x]]));
        },
        async set(o) { Object.assign(store, o); },
        async remove(k) { for (const x of [].concat(k)) delete store[x]; }
      },
      onChanged: { addListener() {} }
    },
    runtime: { sendMessage: async () => null, onMessage: { addListener() {} }, getURL: (p) => "chrome-extension://test/" + p }
  };
}

// Load a fixture page and run the page scripts in it. Returns the vm context
// (its globals: GH, GHParse, document, window...).
function loadPage(fixture, url, scripts = PAGE_SCRIPTS) {
  const html = fs.readFileSync(path.join(FIX, fixture), "utf8");
  const { window, document } = parseHTML(html, url);
  const ctx = {
    window, document, location: window.location, console, URL, setTimeout, clearTimeout,
    HTMLInputElement: window.HTMLInputElement, Event: window.Event, chrome: chromeStub()
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const s of scripts) vm.runInContext(read(s), ctx, { filename: s });
  return ctx;
}

// Load scripts with no page (shared helpers, background-free logic).
function loadScripts(scripts, extra = {}) {
  const ctx = { console, URL, setTimeout, clearTimeout, chrome: chromeStub(extra.store), ...extra };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const s of scripts) vm.runInContext(read(s), ctx, { filename: s });
  return ctx;
}

const api = { test, assert, loadPage, loadScripts, read, ROOT, FIX, chromeStub };

(async () => {
  loadSuites();
  for (const s of suites) require(s)(api);
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; console.log("  ok   " + t.name); }
    catch (e) { fail++; console.log("  FAIL " + t.name + "\n       " + String(e && e.stack || e).split("\n").slice(0, 4).join("\n       ")); }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
