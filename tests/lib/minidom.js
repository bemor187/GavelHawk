"use strict";
// minidom: a tiny dependency-free HTML parser + DOM + CSS selector engine,
// just enough to run GavelHawk content-script code against saved HTML.
// Usage: const { window, document } = parseHTML(html, url);

// ---------------------------------------------------------------- constants
const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);
const ENTITY_DECODED_RAW = new Set(["textarea", "title"]); // script/style are not decoded
const TEXT_SKIP = new Set(["script", "style", "noscript", "template"]);
const BLOCK = new Set("div p li ul ol h1 h2 h3 h4 h5 h6 tr table section article header footer nav main dl dt dd form br".split(" "));
// Start tags that implicitly close an open <p>.
const CLOSES_P = new Set("address article aside blockquote div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul li dd dt".split(" "));
const HEAD_TAGS = new Set("title meta link base style script noscript".split(" "));
const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®",
  ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’",
  ldquo: "“", rdquo: "”", bull: "•", middot: "·", trade: "™",
  euro: "€", pound: "£", cent: "¢", times: "×", deg: "°"
};

function decode(s) {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));/g, (m, dec, hex, name) => {
    if (name) return Object.prototype.hasOwnProperty.call(NAMED, name) ? NAMED[name] : m;
    const cp = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    try { return String.fromCodePoint(cp); } catch { return m; }
  });
}
const escText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

// ---------------------------------------------------------------- events
class Event {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = !!init.bubbles;
    this.cancelable = !!init.cancelable;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    this._stopped = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
  stopImmediatePropagation() { this._stopped = true; }
}

// Mixin: simple listener registry + dispatch (bubbles through parentNode).
function listenerMethods(Base) {
  Base.prototype.addEventListener = function (type, fn) {
    if (!this._listeners) this._listeners = {};
    (this._listeners[type] = this._listeners[type] || []).push(fn);
  };
  Base.prototype.removeEventListener = function (type, fn) {
    const l = this._listeners && this._listeners[type];
    if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
  };
  Base.prototype.dispatchEvent = function (ev) {
    ev.target = this;
    let n = this, first = true;
    while (n) {
      if (first || ev.bubbles) {
        ev.currentTarget = n;
        const l = n._listeners && n._listeners[ev.type];
        if (l) for (const fn of l.slice()) {
          if (typeof fn === "function") fn.call(n, ev); else if (fn && fn.handleEvent) fn.handleEvent(ev);
        }
      }
      if (ev._stopped || !ev.bubbles) break;
      first = false;
      n = n.parentNode;
    }
    return !ev.defaultPrevented;
  };
}

// ---------------------------------------------------------------- nodes
class Node {
  constructor() { this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() {
    if (!this.parentNode) return null;
    const s = this.parentNode.childNodes; return s[s.indexOf(this) + 1] || null;
  }
  get previousSibling() {
    if (!this.parentNode) return null;
    const s = this.parentNode.childNodes; return s[s.indexOf(this) - 1] || null;
  }
  get nextElementSibling() { let n = this.nextSibling; while (n && n.nodeType !== 1) n = n.nextSibling; return n; }
  get previousElementSibling() { let n = this.previousSibling; while (n && n.nodeType !== 1) n = n.previousSibling; return n; }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
  get childElementCount() { return this.children.length; }
  get ownerDocument() { return this._doc || null; }

  _detach() {
    if (this.parentNode) {
      const s = this.parentNode.childNodes, i = s.indexOf(this);
      if (i >= 0) s.splice(i, 1);
      this.parentNode = null;
    }
  }
  _insertAt(node, index) {
    if (typeof node === "string") node = new Text(node, this._doc);
    if (node.nodeType === 11) { // fragment: move its children
      for (const c of node.childNodes.slice()) { this._insertAt(c, index); if (index != null) index++; }
      return node;
    }
    node._detach();
    node.parentNode = this;
    if (index == null || index > this.childNodes.length) this.childNodes.push(node);
    else this.childNodes.splice(index, 0, node);
    return node;
  }
  appendChild(n) { return this._insertAt(n, null); }
  append(...ns) { for (const n of ns) this._insertAt(n, null); }
  prepend(...ns) { let i = 0; for (const n of ns) { this._insertAt(n, i); i++; } }
  insertBefore(n, ref) {
    if (!ref) return this._insertAt(n, null);
    return this._insertAt(n, this.childNodes.indexOf(ref));
  }
  removeChild(n) { if (n.parentNode === this) n._detach(); return n; }
  remove() { this._detach(); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  hasChildNodes() { return this.childNodes.length > 0; }
}
listenerMethods(Node);

class Text extends Node {
  constructor(data, doc) { super(); this.data = data; this._doc = doc; }
  get nodeType() { return 3; }
  get nodeName() { return "#text"; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
  get nodeValue() { return this.data; }
}
class Comment extends Node {
  constructor(data, doc) { super(); this.data = data; this._doc = doc; }
  get nodeType() { return 8; }
  get nodeName() { return "#comment"; }
  get textContent() { return this.data; }
}
class DocumentType extends Node {
  constructor(name) { super(); this.name = name; }
  get nodeType() { return 10; }
  get nodeName() { return this.name; }
}
class DocumentFragment extends Node {
  get nodeType() { return 11; }
  get nodeName() { return "#document-fragment"; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(""); }
}

// Shared query methods for Element / Document.
const Queryable = {
  querySelectorAll(sel) {
    const list = compileSelector(sel), out = [];
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        if (matchesList(c, list)) out.push(c);
        walk(c);
      }
    };
    walk(this);
    return out;
  },
  querySelector(sel) {
    const list = compileSelector(sel);
    let found = null;
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (found) return;
        if (c.nodeType !== 1) continue;
        if (matchesList(c, list)) { found = c; return; }
        walk(c);
      }
    };
    walk(this);
    return found;
  }
};

class Element extends Node {
  constructor(tag, doc) {
    super();
    this._tag = tag.toLowerCase();
    this._attrs = [];
    this._doc = doc;
  }
  get nodeType() { return 1; }
  get localName() { return this._tag; }
  get tagName() { return this._tag.toUpperCase(); }
  get nodeName() { return this.tagName; }

  // attributes
  _attr(name) { return this._attrs.find((a) => a.name === name); }
  getAttribute(name) { const a = this._attr(String(name).toLowerCase()); return a ? a.value : null; }
  setAttribute(name, value) {
    name = String(name).toLowerCase();
    const a = this._attr(name);
    if (a) a.value = String(value); else this._attrs.push({ name, value: String(value) });
  }
  hasAttribute(name) { return !!this._attr(String(name).toLowerCase()); }
  removeAttribute(name) {
    const i = this._attrs.findIndex((a) => a.name === String(name).toLowerCase());
    if (i >= 0) this._attrs.splice(i, 1);
  }
  get attributes() { return this._attrs; }
  get id() { return this.getAttribute("id") || ""; }
  set id(v) { this.setAttribute("id", v); }
  get className() { return this.getAttribute("class") || ""; }
  set className(v) { this.setAttribute("class", v); }
  get classList() {
    const el = this;
    const toks = () => el.className.split(/\s+/).filter(Boolean);
    const set = (a) => el.setAttribute("class", a.join(" "));
    return {
      contains: (c) => toks().includes(c),
      add: (...cs) => { const t = toks(); for (const c of cs) if (!t.includes(c)) t.push(c); set(t); },
      remove: (...cs) => set(toks().filter((c) => !cs.includes(c))),
      toggle(c, force) {
        const has = toks().includes(c), want = force === undefined ? !has : !!force;
        if (want && !has) this.add(c); else if (!want && has) this.remove(c);
        return want;
      },
      get length() { return toks().length; },
      item: (i) => toks()[i] || null,
      toString: () => el.className,
      [Symbol.iterator]: () => toks()[Symbol.iterator]()
    };
  }

  // text
  get textContent() { return this.childNodes.map((c) => c.textContent).join(""); }
  set textContent(v) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (v !== "" && v != null) this.appendChild(new Text(String(v), this._doc));
  }
  get innerText() { return innerTextOf(this); }
  set innerText(v) { this.textContent = v; }

  // serialization
  get innerHTML() { return this.childNodes.map(serialize).join(""); }
  set innerHTML(html) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    parseInto(this, String(html), this._doc);
  }
  get outerHTML() { return serialize(this); }

  // reflected properties (inputs override value/checked/type)
  get name() { return this.getAttribute("name") || ""; }
  set name(v) { this.setAttribute("name", v); }
  get type() { return this.getAttribute("type") || ""; }
  set type(v) { this.setAttribute("type", v); }
  get placeholder() { return this.getAttribute("placeholder") || ""; }
  set placeholder(v) { this.setAttribute("placeholder", v); }
  get value() { return this.getAttribute("value") || ""; }
  set value(v) { this.setAttribute("value", v); }
  get title() { return this.getAttribute("title") || ""; }
  get href() {
    const h = this.getAttribute("href");
    if (h == null) return "";
    try { return new URL(h, this._doc ? this._doc._url : undefined).href; } catch { return h; }
  }
  set href(v) { this.setAttribute("href", v); }
  get hidden() { return this.hasAttribute("hidden"); }

  // queries
  closest(sel) {
    const list = compileSelector(sel);
    for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (matchesList(n, list)) return n;
    return null;
  }
  matches(sel) { return matchesList(this, compileSelector(sel)); }

  // visibility
  _hidden() {
    for (let n = this; n && n.nodeType === 1; n = n.parentNode) {
      if (n.hasAttribute("hidden")) return true;
      if (/display\s*:\s*none/i.test(n.getAttribute("style") || "")) return true;
      if (n._tag === "head") return true;
    }
    return false;
  }
  get offsetParent() {
    if (this._hidden()) return null;
    if (this._tag === "html" || this._tag === "body") return null;
    return this.parentElement || (this._doc && this._doc.body) || null;
  }
  getClientRects() { return this._hidden() ? [] : [{}]; }
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }

  // actions
  focus() {}
  blur() {}
  scrollIntoView() {}
  click() {
    const ev = new Event("click", { bubbles: true, cancelable: true });
    this.dispatchEvent(ev);
  }
}
Object.assign(Element.prototype, Queryable);

class HTMLInputElement extends Element {
  get value() { return this._value !== undefined ? this._value : (this.getAttribute("value") || ""); }
  set value(v) { this._value = String(v); }
  get checked() { return this._checked !== undefined ? this._checked : this.hasAttribute("checked"); }
  set checked(v) { this._checked = !!v; }
  get type() { return (this.getAttribute("type") || "text").toLowerCase(); }
  set type(v) { this.setAttribute("type", v); }
}

function createElement(tag, doc) {
  return tag.toLowerCase() === "input" ? new HTMLInputElement(tag, doc) : new Element(tag, doc);
}

class Document extends Node {
  constructor() { super(); this._doc = this; this._url = "about:blank"; }
  get nodeType() { return 9; }
  get nodeName() { return "#document"; }
  get textContent() { return null; }
  get documentElement() { return this.children.find((c) => c._tag === "html") || null; }
  get head() { const h = this.documentElement; return h && h.children.find((c) => c._tag === "head") || null; }
  get body() { const h = this.documentElement; return h && h.children.find((c) => c._tag === "body") || null; }
  get title() {
    const t = this.querySelector("title");
    return t ? t.textContent.replace(/[ \t\r\n\f]+/g, " ").trim() : "";
  }
  set title(v) { const t = this.querySelector("title"); if (t) t.textContent = v; }
  get location() { return this.defaultView.location; }
  get URL() { return this._url; }
  getElementById(id) { return this.querySelector("[id='" + String(id).replace(/'/g, "\\'") + "']"); }
  createElement(tag) { return createElement(tag, this); }
  createTextNode(s) { return new Text(String(s), this); }
  createDocumentFragment() { const f = new DocumentFragment(); f._doc = this; return f; }
}
Object.assign(Document.prototype, Queryable);

// ---------------------------------------------------------------- serialize / innerText
function serialize(n) {
  if (n.nodeType === 3) {
    const p = n.parentNode;
    return p && p.nodeType === 1 && (p._tag === "script" || p._tag === "style") ? n.data : escText(n.data);
  }
  if (n.nodeType === 8) return "<!--" + n.data + "-->";
  if (n.nodeType === 10) return "<!DOCTYPE " + n.name + ">";
  if (n.nodeType === 1) {
    let s = "<" + n._tag;
    for (const a of n._attrs) s += " " + a.name + '="' + escAttr(a.value) + '"';
    s += ">";
    if (VOID.has(n._tag)) return s;
    return s + n.childNodes.map(serialize).join("") + "</" + n._tag + ">";
  }
  return n.childNodes.map(serialize).join("");
}

function innerTextOf(el) {
  const parts = [];
  const walk = (n) => {
    if (n.nodeType === 3) { parts.push(n.data.replace(/[ \t\r\n\f]+/g, " ")); return; }
    if (n.nodeType !== 1 || TEXT_SKIP.has(n._tag)) return;
    const block = BLOCK.has(n._tag);
    if (block) parts.push("\n");
    for (const c of n.childNodes) walk(c);
    if (block) parts.push("\n");
  };
  for (const c of el.childNodes) walk(c);
  return parts.join("").split("\n").map((l) => l.replace(/^ +| +$/g, "")).filter(Boolean).join("\n");
}

// ---------------------------------------------------------------- HTML parser
function parseInto(root, html, doc) {
  const stack = [root];
  const top = () => stack[stack.length - 1];
  const addText = (s) => {
    if (!s) return;
    const t = top(), last = t.childNodes[t.childNodes.length - 1];
    if (last && last.nodeType === 3) last.data += s; else t.appendChild(new Text(s, doc));
  };
  // Pop up to and including the nearest open element in `names`, but stop (do nothing) at a boundary.
  const closeUntil = (names, bounds) => {
    for (let i = stack.length - 1; i > 0; i--) {
      const t = stack[i]._tag;
      if (names.includes(t)) { stack.length = i; return; }
      if (bounds.includes(t)) return;
    }
  };
  const impliedClose = (name) => {
    if (CLOSES_P.has(name)) closeUntil(["p"], ["td", "th", "button", "table", "body", "html", "li", "div", "section", "article"]);
    if (name === "li") closeUntil(["li"], ["ul", "ol", "menu"]);
    else if (name === "option") closeUntil(["option"], ["select", "datalist"]);
    else if (name === "optgroup") closeUntil(["optgroup", "option"], ["select"]);
    else if (name === "dt" || name === "dd") closeUntil(["dt", "dd"], ["dl"]);
    else if (name === "tr") closeUntil(["tr"], ["table"]);
    else if (name === "td" || name === "th") closeUntil(["td", "th"], ["tr", "table"]);
  };

  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) { addText(decode(html.slice(i))); break; }
    if (lt > i) addText(decode(html.slice(i, lt)));
    i = lt;
    if (html.startsWith("<!--", i)) {
      let end = html.indexOf("-->", i + 4);
      const body = html.slice(i + 4, end < 0 ? n : end);
      top().appendChild(new Comment(body, doc));
      i = end < 0 ? n : end + 3;
    } else if (html[i + 1] === "!" || html[i + 1] === "?") {
      let end = html.indexOf(">", i);
      if (end < 0) end = n - 1;
      const m = /^<!doctype\s+([^\s>]*)/i.exec(html.slice(i, end + 1));
      if (m && root === doc) root.appendChild(new DocumentType(m[1].toLowerCase()));
      i = end + 1;
    } else if (html[i + 1] === "/" && /[A-Za-z]/.test(html[i + 2] || "")) {
      let end = html.indexOf(">", i);
      if (end < 0) end = n - 1;
      const name = /^<\/([^\s>\/]+)/.exec(html.slice(i, end + 1))[1].toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) if (stack[k]._tag === name) { stack.length = k; break; }
      i = end + 1;
    } else if (/[A-Za-z]/.test(html[i + 1] || "")) {
      const m = /^<([^\s\/>]+)/.exec(html.slice(i, i + 200));
      const name = m[1].toLowerCase();
      let p = i + m[0].length;
      const attrs = [];
      let selfClose = false;
      const attrRe = /\s*([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
      while (p < n) {
        while (p < n && /\s/.test(html[p])) p++;
        if (html[p] === ">") { p++; break; }
        if (html[p] === "/") { if (html[p + 1] === ">") { selfClose = true; p += 2; break; } p++; continue; }
        attrRe.lastIndex = p;
        const am = attrRe.exec(html);
        if (!am) { p++; continue; }
        const an = am[1].toLowerCase();
        const av = am[2] !== undefined ? am[2] : am[3] !== undefined ? am[3] : am[4] !== undefined ? am[4] : "";
        if (!attrs.some((a) => a.name === an)) attrs.push({ name: an, value: decode(av) });
        p = attrRe.lastIndex;
      }
      impliedClose(name);
      const el = createElement(name, doc);
      el._attrs = attrs;
      top().appendChild(el);
      i = p;
      if (RAW_TEXT.has(name) && !selfClose) {
        const re = new RegExp("</" + name + "[\\s>/]", "i");
        const rest = html.slice(i), mm = re.exec(rest);
        const content = mm ? rest.slice(0, mm.index) : rest;
        if (content) el.appendChild(new Text(ENTITY_DECODED_RAW.has(name) ? decode(content) : content, doc));
        if (mm) { const e2 = html.indexOf(">", i + mm.index); i = e2 < 0 ? n : e2 + 1; } else i = n;
      } else if (!VOID.has(name) && !selfClose) {
        stack.push(el);
      }
    } else {
      addText("<");
      i++;
    }
  }
}

// Make sure html/head/body exist.
function normalize(doc) {
  let html = doc.documentElement;
  if (!html) {
    html = createElement("html", doc);
    for (const c of doc.childNodes.slice()) if (c.nodeType !== 10) html.appendChild(c);
    doc.appendChild(html);
  }
  let head = doc.head, body = doc.body;
  if (!head) {
    head = createElement("head", doc);
    html.prepend(head);
    if (!body) { // leading head-type elements belong in the new head
      for (const c of html.childNodes.slice()) {
        if (c === head) continue;
        if (c.nodeType === 1 && HEAD_TAGS.has(c._tag)) head.appendChild(c);
        else if (c.nodeType === 3 && !c.data.trim()) continue;
        else if (c.nodeType === 8) continue;
        else break;
      }
    }
  }
  if (!body) {
    body = createElement("body", doc);
    for (const c of html.childNodes.slice()) if (c !== head) body.appendChild(c);
    html.appendChild(body);
  }
}

// ---------------------------------------------------------------- selector engine
const IDENT = /^(?:[\w\- -￿]|\\.)+/;
const unescapeIdent = (s) => s.replace(/\\(.)/g, "$1");
const ATTR_RE = /^\s*([^\s~|^$*=]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))(?:\s+([iIsS]))?)?\s*$/;
const selCache = new Map();

function compileSelector(sel) {
  let c = selCache.get(sel);
  if (!c) { c = parseSelectorList(String(sel)); selCache.set(sel, c); }
  return c;
}

// Split on `sep` at nesting depth 0 (outside quotes, [] and ()).
function splitTop(s, sep) {
  const out = []; let depth = 0, q = null, cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === "\\") cur += s[++i] || ""; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === "[" || ch === "(") depth++;
    else if (ch === "]" || ch === ")") depth--;
    else if (ch === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseSelectorList(src) {
  const bad = (msg) => new Error("minidom: unsupported or invalid selector (" + msg + "): " + src);
  const list = splitTop(src, ",").map((s) => s.trim());
  if (list.some((s) => !s)) throw bad("empty selector");
  return list.map((s) => parseComplex(s, bad));
}

// Returns [{comb, compound}], comb = relation to the previous part (null for the first).
function parseComplex(s, bad) {
  const parts = [];
  let i = 0, comb = null;
  const skipWs = () => { const st = i; while (i < s.length && /\s/.test(s[i])) i++; return i > st; };
  skipWs();
  while (i < s.length) {
    const [compound, next] = parseCompound(s, i, bad);
    parts.push({ comb, compound });
    i = next;
    const hadWs = skipWs();
    if (i >= s.length) break;
    if (">+~".includes(s[i])) { comb = s[i++]; skipWs(); if (i >= s.length) throw bad("dangling combinator"); }
    else if (hadWs) comb = " ";
    else throw bad("unexpected '" + s[i] + "'");
  }
  return parts;
}

function parseCompound(s, i, bad) {
  const c = { tag: null, id: null, classes: [], attrs: [], nots: [], pseudos: [] };
  const start = i;
  let m;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "*" && i === start) { c.tag = "*"; i++; }
    else if (i === start && (m = IDENT.exec(s.slice(i)))) { c.tag = unescapeIdent(m[0]).toLowerCase(); i += m[0].length; }
    else if (ch === "#" && (m = IDENT.exec(s.slice(i + 1)))) { c.id = unescapeIdent(m[0]); i += 1 + m[0].length; }
    else if (ch === "." && (m = IDENT.exec(s.slice(i + 1)))) { c.classes.push(unescapeIdent(m[0])); i += 1 + m[0].length; }
    else if (ch === "[") {
      let j = i + 1, q = null;
      for (; j < s.length; j++) {
        if (q) { if (s[j] === q) q = null; } else if (s[j] === '"' || s[j] === "'") q = s[j]; else if (s[j] === "]") break;
      }
      if (j >= s.length) throw bad("unterminated [");
      const am = ATTR_RE.exec(s.slice(i + 1, j));
      if (!am) throw bad("bad attribute selector");
      const val = am[3] !== undefined ? am[3] : am[4] !== undefined ? am[4] : am[5];
      c.attrs.push({ name: am[1].toLowerCase(), op: am[2] || null, val, ci: /i/i.test(am[6] || "") && am[6] !== undefined && /[iI]/.test(am[6]) });
      i = j + 1;
    } else if (ch === ":") {
      m = /^::?([\w-]+)/.exec(s.slice(i));
      if (!m || s[i + 1] === ":") throw bad("pseudo-element");
      const name = m[1].toLowerCase();
      i += m[0].length;
      if (s[i] === "(") {
        let depth = 0, j = i;
        for (; j < s.length; j++) { if (s[j] === "(") depth++; else if (s[j] === ")" && --depth === 0) break; }
        if (j >= s.length) throw bad("unterminated (");
        const inner = s.slice(i + 1, j);
        i = j + 1;
        if (name !== "not") throw bad(":" + name + "()");
        c.nots.push(parseSelectorList(inner));
      } else if (name === "first-child" || name === "last-child" || name === "only-child") {
        c.pseudos.push(name);
      } else throw bad(":" + name);
    } else break;
  }
  if (i === start) throw bad("unexpected '" + (s[i] || "end") + "'");
  return [c, i];
}

function matchCompound(el, c) {
  if (c.tag && c.tag !== "*" && c.tag !== el._tag) return false;
  if (c.id !== null && el.getAttribute("id") !== c.id) return false;
  if (c.classes.length) {
    const toks = el.className.split(/\s+/);
    for (const k of c.classes) if (!toks.includes(k)) return false;
  }
  for (const a of c.attrs) {
    const raw = el.getAttribute(a.name);
    if (raw === null) return false;
    if (!a.op) continue;
    let v = raw, w = a.val;
    if (a.ci) { v = v.toLowerCase(); w = w.toLowerCase(); }
    switch (a.op) {
      case "=": if (v !== w) return false; break;
      case "*=": if (!w || !v.includes(w)) return false; break;
      case "^=": if (!w || !v.startsWith(w)) return false; break;
      case "$=": if (!w || !v.endsWith(w)) return false; break;
      case "~=": if (!w || !v.split(/\s+/).includes(w)) return false; break;
      case "|=": if (v !== w && !v.startsWith(w + "-")) return false; break;
    }
  }
  for (const p of c.pseudos) {
    const par = el.parentNode;
    if (!par) return false;
    const sib = par.children;
    if (p === "first-child" && sib[0] !== el) return false;
    if (p === "last-child" && sib[sib.length - 1] !== el) return false;
    if (p === "only-child" && sib.length !== 1) return false;
  }
  for (const n of c.nots) if (matchesList(el, n)) return false;
  return true;
}

// Match a complex selector right-to-left; parts[idx] must match `el`.
function matchComplex(el, parts, idx) {
  if (!matchCompound(el, parts[idx].compound)) return false;
  if (idx === 0) return true;
  const comb = parts[idx].comb;
  if (comb === ">") { const p = el.parentElement; return !!p && matchComplex(p, parts, idx - 1); }
  if (comb === " ") {
    for (let p = el.parentElement; p; p = p.parentElement) if (matchComplex(p, parts, idx - 1)) return true;
    return false;
  }
  if (comb === "+") { const p = el.previousElementSibling; return !!p && matchComplex(p, parts, idx - 1); }
  if (comb === "~") {
    for (let p = el.previousElementSibling; p; p = p.previousElementSibling) if (matchComplex(p, parts, idx - 1)) return true;
    return false;
  }
  return false;
}
function matchesList(el, list) {
  for (const parts of list) if (matchComplex(el, parts, parts.length - 1)) return true;
  return false;
}

// ---------------------------------------------------------------- window / entry point
function makeLocation(url) {
  let u;
  try { u = new URL(url); } catch { u = new URL("about:blank"); }
  return {
    href: u.href, protocol: u.protocol, host: u.host, hostname: u.hostname, port: u.port,
    pathname: u.pathname, search: u.search, hash: u.hash, origin: u.origin,
    toString() { return u.href; }
  };
}

function parseHTML(html, url) {
  const doc = new Document();
  const window = {
    document: doc,
    location: makeLocation(url || "about:blank"),
    Event, HTMLInputElement, Element, Node,
    addEventListener() {}, removeEventListener() {}, postMessage() {}
  };
  window.window = window;
  doc.defaultView = window;
  doc._url = window.location.href;
  parseInto(doc, String(html), doc);
  normalize(doc);
  return { window, document: doc };
}

module.exports = { parseHTML };
