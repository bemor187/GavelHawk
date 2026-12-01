"use strict";
// Self-test for minidom. Run from the repo root: node tests/lib/minidom.selftest.js
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { parseHTML } = require("./minidom.js");

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log("ok - " + name); };

test("nested parse + entities", () => {
  const { document } = parseHTML(
    '<!DOCTYPE html><html><head><title>A &amp; B</title></head><body>' +
    '<div id=x class="a b"><p>1 &lt; 2 &#39;q&#39; &#x41;&nbsp;z<p>second<ul><li>one<li>two</ul></div></body></html>', "https://e.com/p?q=1#h");
  assert.strictEqual(document.title, "A & B");
  const x = document.getElementById("x");
  assert.strictEqual(x.className, "a b");
  assert.ok(x.classList.contains("b"));
  assert.strictEqual(x.querySelectorAll("p").length, 2);
  assert.strictEqual(x.querySelectorAll("li").length, 2);
  assert.strictEqual(x.querySelector("p").textContent, "1 < 2 'q' A z");
  assert.strictEqual(document.querySelectorAll("li")[1].textContent, "two");
});

test("missing html/head/body are created", () => {
  const { document } = parseHTML("<h1>hi</h1>", "https://e.com/");
  assert.ok(document.documentElement && document.head && document.body);
  assert.strictEqual(document.body.firstElementChild.tagName, "H1");
});

test("attribute selectors from the GovDeals adapter", () => {
  const { document } = parseHTML(
    '<div id="seller_information"><a href="https://maps.google.com/?q=1">Addr</a><a href="/x">no</a></div>' +
    '<p name="pAssetCurrentBid" title="275">a</p><p class="card-amount">b</p><p>c</p>' +
    '<div class="product-details"><app-ux-timer>1h</app-ux-timer></div><app-ux-timer>other</app-ux-timer>' +
    '<a href="/en/asset/1/2">x</a><a href="/other">y</a>', "https://e.com/");
  assert.strictEqual(document.querySelector("#seller_information a[href*='maps.google']").textContent, "Addr");
  assert.strictEqual(document.querySelectorAll("[name=pAssetCurrentBid], p.card-amount").length, 2);
  assert.strictEqual(document.querySelectorAll(".product-details app-ux-timer").length, 1);
  assert.strictEqual(document.querySelectorAll('a[href*="/asset/"]').length, 1);
  assert.strictEqual(document.querySelector("a[href^='/oth']").textContent, "y");
  assert.strictEqual(document.querySelector("a[href$='/x']").textContent, "no");
  assert.strictEqual(document.querySelectorAll("p:not(.card-amount)").length, 2);
  assert.strictEqual(document.querySelector("[name='pAssetCurrentBid' i]").textContent, "a");
  assert.strictEqual(document.querySelector("#seller_information > a + a").textContent, "no");
  assert.throws(() => document.querySelector("a:hover"), /unsupported/);
});

test("closest / matches / href resolution", () => {
  const { document } = parseHTML('<div class="card-search"><span><a href="/en/asset/1/2#z">t</a></span></div>', "https://www.govdeals.com/en/search");
  const a = document.querySelector("a");
  assert.strictEqual(a.closest(".card-search").tagName, "DIV");
  assert.strictEqual(a.closest(".swiper"), null);
  assert.ok(a.matches("span > a"));
  assert.strictEqual(a.href, "https://www.govdeals.com/en/asset/1/2#z");
});

test("innerText newline behavior", () => {
  const { document } = parseHTML("<div>A<div>B</div></div><p>  x \n  y  </p><span>s</span><script>var z=1</script>", "https://e.com/");
  assert.strictEqual(document.body.firstElementChild.innerText, "A\nB");
  assert.strictEqual(document.body.innerText, "A\nB\nx y\ns");
});

test("hidden detection", () => {
  const { document } = parseHTML('<div hidden><b id=a>x</b></div><div style="display: none"><b id=b>y</b></div><b id=c>z</b>', "https://e.com/");
  for (const id of ["a", "b"]) {
    const e = document.getElementById(id);
    assert.strictEqual(e.offsetParent, null);
    assert.strictEqual(e.getClientRects().length, 0);
  }
  const c = document.getElementById("c");
  assert.ok(c.offsetParent);
  assert.strictEqual(c.getClientRects().length, 1);
});

test("HTMLInputElement value setter, checked, events", () => {
  const { window, document } = parseHTML('<input id=i placeholder="Bid" value="5"><input id=c type=checkbox checked><a id=l>go</a>', "https://e.com/");
  const i = document.getElementById("i");
  assert.ok(i instanceof window.HTMLInputElement);
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  assert.strictEqual(i.value, "5");
  setter.call(i, "42");
  assert.strictEqual(i.value, "42");
  assert.strictEqual(i.placeholder, "Bid");
  const c = document.getElementById("c");
  assert.strictEqual(c.checked, true);
  c.checked = false;
  assert.strictEqual(c.checked, false);
  let hits = 0;
  document.body.addEventListener("click", () => hits++);
  document.getElementById("l").click();
  assert.strictEqual(hits, 1);
  const ev = new window.Event("input", { bubbles: true });
  assert.strictEqual(ev.bubbles, true);
});

test("innerHTML set/get, classList, DOM edits", () => {
  const { document } = parseHTML("<div id=d></div>", "https://e.com/");
  const d = document.getElementById("d");
  d.innerHTML = '<b class="k">x &amp; y</b><br><img src="a.png">';
  assert.strictEqual(d.innerHTML, '<b class="k">x &amp; y</b><br><img src="a.png">');
  assert.strictEqual(d.outerHTML.slice(0, 12), '<div id="d">');
  d.firstElementChild.classList.toggle("k", false);
  assert.strictEqual(d.firstElementChild.className, "");
  const s = document.createElement("span");
  d.prepend(s);
  assert.strictEqual(d.firstElementChild, s);
  s.remove();
  assert.strictEqual(d.firstElementChild.tagName, "B");
});

test("GovDeals adapter runs against minidom", () => {
  const { window, document } = parseHTML(
    '<html><head><title>T</title></head><body><h1 class="product-title">Truck</h1><span id="currentBid">$36.00 USD</span></body></html>',
    "https://www.govdeals.com/en/asset/123/456");
  globalThis.document = document;
  globalThis.location = window.location;
  globalThis.window = window;
  globalThis.HTMLInputElement = window.HTMLInputElement;
  for (const f of [["sites", "registry.js"], ["sites", "govdeals", "adapter.js"]]) {
    const file = path.resolve(__dirname, "..", "..", "src", ...f);
    require("vm").runInThisContext(fs.readFileSync(file, "utf8"));
  }
  const r = globalThis.GHSites.byId("govdeals").parseListing();
  assert.strictEqual(r.title, "Truck");
  assert.strictEqual(r.price, 36);
  assert.strictEqual(r.url, "https://www.govdeals.com/en/asset/123/456");
  assert.strictEqual(r.highBidder, false);
});

console.log("\n" + passed + " tests passed");
