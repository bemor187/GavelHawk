#!/usr/bin/env node
// Standing checks from ROADMAP.md, in one command:  node tests/check.mjs
// Node version of tests/check.sh for Windows without bash. Same four steps:
// 1 syntax, 2 unit tests, 3 load test, 4 no layout knowledge outside the site folder.
// Add --e2e to also run the offline end-to-end checks.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const e2e = process.argv.includes("--e2e");
let fail = 0;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", ...opts });
  if (r.error) return { status: -1, stdout: "", stderr: String(r.error.message || r.error) };
  return { status: r.status ?? -1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

function show(r) {
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
}

function gitFiles(args) {
  const r = run("git", ["ls-files", ...args]);
  if (r.status !== 0) return [];
  return r.stdout.split(/\r?\n/).filter(Boolean);
}

console.log("== 1. syntax");
const files = [
  ...gitFiles(["*.js", "*.mjs"]),
  ...gitFiles(["--others", "--exclude-standard", "*.js", "*.mjs"])
];
for (const f of files) {
  const r = run(process.execPath, ["--check", f]);
  if (r.status !== 0) {
    console.log(`  syntax error: ${f}`);
    show(r);
    fail = 1;
  }
}

console.log("== 2. unit tests");
{
  const r = run(process.execPath, ["tests/lib/minidom.selftest.js"]);
  if (r.status !== 0) {
    console.log("  minidom selftest failed");
    fail = 1;
  }
}
{
  const r = run(process.execPath, ["tests/run.js"]);
  const lines = r.stdout.split(/\r?\n/).filter(Boolean);
  if (lines.length) console.log(lines[lines.length - 1]);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) fail = 1;
}

console.log("== 3. load test");
let PY = "";
for (const name of ["python3", "python"]) {
  const r = run(name, ["--version"]);
  if (r.status === 0 && /Python 3/.test(r.stdout + r.stderr)) {
    PY = name;
    break;
  }
}
if (!PY) {
  console.log("  no Python found (looked for python3 and python); install Python 3 to run the load test");
  fail = 1;
} else {
  const r = run(PY, ["tests/load.py"]);
  show(r);
  if (r.status !== 0) fail = 1;
}

console.log("== 4. selectors only in site code; manifest generated from sites");
{
  const r = run(process.execPath, ["tools/gen-manifest.js", "--check"]);
  show(r);
  if (r.status !== 0) fail = 1;
}
const SELECTORS = /#currentBid|product-title|card-search|btnPostBid|btnAcceptbid|app-ux-timer|lnkAssetDetailLocation/;
let hits = 0;
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(full);
    } else if (ent.name.endsWith(".js")) {
      const rel = path.relative(ROOT, full).split(path.sep).join("/");
      if (/^src\/sites\/[^/]+\//.test(rel)) continue;
      const text = fs.readFileSync(full, "utf8");
      text.split(/\r?\n/).forEach((line, i) => {
        if (SELECTORS.test(line)) {
          console.log(`${rel}:${i + 1}:${line}`);
          hits++;
        }
      });
    }
  }
}
walk(path.join(ROOT, "src"));
if (hits) fail = 1;

if (e2e && PY) {
  console.log("== 5. offline end-to-end (background checks)");
  {
    const r = run(PY, ["e2e_checks.py"], { cwd: path.join(ROOT, "tests") });
    show(r);
    if (r.status !== 0) fail = 1;
  }
  console.log("== 6. offline end-to-end (dashboard, 5,000 records)");
  {
    const r = run(PY, ["e2e_dashboard.py"], { cwd: path.join(ROOT, "tests") });
    show(r);
    if (r.status !== 0) fail = 1;
  }
}

console.log(fail === 0 ? "ALL CHECKS PASSED" : "CHECKS FAILED");
process.exitCode = fail;
