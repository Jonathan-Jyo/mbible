// v6.17.0 — 읽기 자동 스크롤을 손가락으로도(앱) — node --test scripts/auto-scroll.test.mjs
//   reader.html 의 자동 스크롤 부분만 떼어 가짜 문서 위에서 돌린다:
//   ⏬ 단추 · 조절 띠(− ⏸ +) · 키보드 S·A·D 그대로 · 화잇 저서 창이면 그 창 · 화면 켜 두기
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../reader.html", import.meta.url), "utf8");
const start = html.indexOf("const AUTO_SPEEDS");
const end = html.indexOf("function showToast(msg)");
const CODE = html.slice(start, end);

// ── 아주 작은 가짜 DOM ──
class El {
  constructor(id, tag = "DIV") { this.id = id; this.tagName = tag; this.children = []; this.attrs = {}; this.hidden = false; this.dataset = {};
    this.scrollTop = 0; this.scrollHeight = 5000; this.clientHeight = 800; this.listeners = {}; this._cls = new Set(); this.textContent = ""; this.isConnected = true;
    this.classList = { add: (c) => this._cls.add(c), remove: (c) => this._cls.delete(c), contains: (c) => this._cls.has(c), toggle: (c, on) => (on ? this._cls.add(c) : this._cls.delete(c)) }; }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); }
  set innerHTML(h) {   // 조절 띠 — 단추 셋과 키 안내 칸
    this.children = [];
    for (const m of h.matchAll(/<button[^>]*data-as="(-?\d)"[^>]*>/g)) { const b = new El(null, "BUTTON"); b.dataset.as = m[1]; b.disabled = false; b.closest = () => b; this.children.push(b); }
    this.keys = new El(null, "SPAN"); this.keys._cls.add("as-keys");
  }
  querySelectorAll(sel) { return sel === "button" ? this.children : []; }
  querySelector(sel) { return sel === ".as-keys" ? this.keys : null; }
  get parentElement() { return null; }
}
function setup({ keyboard = false, wakeLock = true, egwOpen = false } = {}) {
  const els = { reader: new El("reader"), "egw-overlay": new El("egw-overlay"), "egw-body": new El("egw-body") };
  if (egwOpen) els["egw-overlay"]._cls.add("show");
  const autoBtns = [new El(null, "BUTTON"), new El(null, "BUTTON")];
  let raf = [];
  const toasts = [], locks = { requested: 0, released: 0 };
  const docListeners = {};
  const document = {
    body: new El("body"), scrollingElement: new El("root"), documentElement: new El("root"), visibilityState: "visible",
    getElementById: (id) => els[id] || null,
    createElement: () => new El(null),
    querySelectorAll: (sel) => (sel === ".font-step .auto-btn" ? autoBtns : []),
    addEventListener: (ev, fn) => { (docListeners[ev] = docListeners[ev] || []).push(fn); }
  };
  document.body.appendChild = (b) => { els[b.id] = b; };
  const navigator = wakeLock ? { wakeLock: { request: async () => { locks.requested++; return { addEventListener() {}, release: async () => { locks.released++; } }; } } } : {};
  const ctx = {
    document, navigator, console,
    window: keyboard ? { DESKTOP_EDITION: true } : {},
    matchMedia: () => ({ matches: false }),
    getComputedStyle: (el) => ({ overflowY: el.id === "reader" ? "auto" : "visible" }),
    requestAnimationFrame: (fn) => { raf.push(fn); return raf.length; },
    cancelAnimationFrame: () => { raf = []; },
    showToast: (m) => toasts.push(m),
    KeyboardEvent: class {}
  };
  ctx.window.matchMedia = ctx.matchMedia;
  vm.runInNewContext(CODE + "\n;globalThis.__a = { _auto, autoScrollToggle, autoScrollSpeed, autoScrollStop, _autoKeyboard, AUTO_SPEEDS };", ctx);
  const tick = (ms) => { const fns = raf; raf = []; fns.forEach(f => f(ms)); };
  const key = (code, key) => (docListeners.keydown || []).forEach(f => f({ code, key, target: null, preventDefault() {} }));
  const badge = () => els["auto-scroll-badge"];
  return { A: ctx.__a, els, tick, key, badge, toasts, locks, autoBtns };
}
const flush = () => new Promise(r => setImmediate(r));

test("⏬ 로 시작 — 가운데 속도, 조절 띠가 뜨고 본문이 올라간다", async () => {
  const t = setup();
  t.A.autoScrollToggle();
  assert.equal(t.A._auto.on, true); assert.equal(t.A._auto.lv, 5);
  assert.equal(t.badge().hidden, false);
  assert.equal(t.badge().children[1].textContent, "⏸ 6/11");
  assert.ok(t.autoBtns.every(b => b.classList.contains("on")));
  t.tick(1000); t.tick(1100);                             // 0.1초 = 31px/s 로 3px
  assert.equal(t.els.reader.scrollTop, 3);
  assert.match(t.toasts.at(-1), /− 느리게 · \+ 빠르게 · ⏸ 멈춤/);   // 손가락 안내(키보드 없음)
});

test("조절 띠 — + 빠르게 · − 느리게 · ⏸ 멈춤, 끝 단에서는 그 단추가 흐려진다", () => {
  const t = setup();
  t.A.autoScrollToggle();
  const [slow, mid, fast] = t.badge().children;
  const click = (b) => t.badge().listeners.click[0]({ target: b, stopPropagation() {} });
  click(fast); click(fast);
  assert.equal(t.A._auto.lv, 7); assert.equal(mid.textContent, "⏸ 8/11");
  for (let i = 0; i < 10; i++) click(fast);
  assert.equal(t.A._auto.lv, 10); assert.equal(fast.disabled, true); assert.equal(slow.disabled, false);
  for (let i = 0; i < 12; i++) click(slow);
  assert.equal(t.A._auto.lv, 0); assert.equal(slow.disabled, true);
  click(mid);
  assert.equal(t.A._auto.on, false); assert.equal(t.badge().hidden, true);
  assert.ok(t.autoBtns.every(b => !b.classList.contains("on")));
});

test("키보드 S·A·D 는 그대로 — 한글 자판 글자도", () => {
  const t = setup({ keyboard: true });
  t.key("KeyS", "ㄴ"); assert.equal(t.A._auto.on, true);
  t.key("KeyD", "ㅇ"); assert.equal(t.A._auto.lv, 6);
  t.key("", "ㅁ"); assert.equal(t.A._auto.lv, 5);
  assert.equal(t.badge().keys.textContent, "A · D · S");   // 키보드가 있으면 키 안내도
  t.key("KeyS", "s"); assert.equal(t.A._auto.on, false);
});

test("화잇 저서 창이 열려 있으면 그 창을 스크롤하고, 쪽 끝에서 멈춘다", () => {
  const t = setup({ egwOpen: true });
  t.A.autoScrollToggle();
  t.tick(1000); t.tick(1100);
  assert.equal(t.els["egw-body"].scrollTop, 3); assert.equal(t.els.reader.scrollTop, 0);
  const eb = t.els["egw-body"]; eb.scrollTop = eb.scrollHeight - eb.clientHeight;   // 끝
  Object.defineProperty(eb, "scrollTop", { get: () => 4200, set: () => {} });
  t.tick(1200);
  assert.equal(t.A._auto.on, false);
  assert.match(t.toasts.at(-1), /쪽 끝/);
});

test("도는 중에 화잇 저서 창을 닫으면 성경 본문으로 옮겨 간다", () => {
  const t = setup({ egwOpen: true });
  t.A.autoScrollToggle(); t.tick(1000); t.tick(1100);
  t.els["egw-overlay"].classList.remove("show");
  t.tick(1200); t.tick(1300);
  assert.ok(t.els.reader.scrollTop > 0);
});

test("화면 켜 두기 — 시작할 때 잡고 멈출 때 놓는다, 지원하지 않으면 조용히 넘어간다", async () => {
  const t = setup();
  t.A.autoScrollToggle(); await flush();
  assert.equal(t.locks.requested, 1);
  t.A.autoScrollToggle(); await flush();
  assert.equal(t.locks.released, 1);
  const n = setup({ wakeLock: false });
  n.A.autoScrollToggle(); await flush();
  assert.equal(n.A._auto.on, true);
});

test("화면 — ⏬ 단추가 본문 위 묶음과 화잇 저서 창 머리줄에 있다", () => {
  const btns = html.match(/<button type="button" class="auto-btn" onclick="autoScrollToggle\(\)"/g) || [];
  assert.equal(btns.length, 2);
  assert.match(html, /\.auto-scroll-badge button \{[^}]*min-height: 40px/);   // 손가락 크기
});

// v6.22.9 — 소리 미니바(js/relay-bar.js)가 떠 있으면 조절 띠가 그 밑에 깔렸다
test("소리 미니바 — 막대 윗선을 재서 --relay-bar-top 으로 남기고, 끄면 지운다", () => {
  const code = fs.readFileSync(new URL("../js/relay-bar.js", import.meta.url), "utf8");
  const props = {}, cls = new Set();
  const make = () => ({
    offsetHeight: 56, querySelector: () => ({ addEventListener() {} }), remove() {},
    getBoundingClientRect: () => ({ top: 740, bottom: 796, height: 56 })
  });
  let send;
  vm.runInNewContext(code, {
    PraiseStore: {}, setTimeout: (fn) => fn(),
    PlayEngine: { state: { ids: ["a"], title: "가" }, subscribe: (fn) => { send = fn; }, adoptRelay() {}, cmd() {} },
    window: { innerHeight: 892, addEventListener() {} },
    document: {
      querySelector: () => null, createElement: make, head: { appendChild() {} },
      body: { appendChild() {}, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) } },
      documentElement: { style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } } }
    }
  });
  assert.equal(props["--relay-bar-top"], "152px");         // 892 − 740
  assert.equal(props["--relay-bar-h"], "56px");
  send({ ev: "stop", ids: [] });
  assert.equal(cls.has("relay-bar-on"), false);
  assert.deepEqual(props, {});
});

test("소리 미니바 — 조절 띠와 안내 글이 막대 위로 올라간다", () => {
  assert.match(html, /body\.relay-bar-on \.auto-scroll-badge \{ bottom: calc\(var\(--relay-bar-top, \d+px\) \+ 8px\)/);
  assert.match(html, /body\.relay-bar-on \.toast \{ bottom: calc\(var\(--relay-bar-top, \d+px\) \+ 66px\)/);
});

test("형광펜 색 판도 소리 미니바 위로 — 그때 조절 띠는 색 판 위로 비킨다", () => {
  assert.match(html, /body\.relay-bar-on \.hl-palette \{ bottom: calc\(var\(--relay-bar-top, \d+px\) \+ 8px\)/);
  assert.match(html, /body\.hl-mode \.auto-scroll-badge \{ bottom: calc\(128px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(html, /body\.hl-mode\.relay-bar-on \.auto-scroll-badge \{ bottom: calc\(var\(--relay-bar-top, \d+px\) \+ 66px\)/);
});
