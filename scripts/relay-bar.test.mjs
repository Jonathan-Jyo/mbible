// v6.23.0 — 소리 미니바의 이전(⏮)·다음(⏭) 단추 — node --test scripts/relay-bar.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

test("⏮ 는 이전, ⏭ 는 다음, ▶ 는 재생/멈춤, ✕ 는 끄기 — 순서는 ⏮ 다음에 ⏭", () => {
  const code = fs.readFileSync(new URL("../js/relay-bar.js", import.meta.url), "utf8");
  const sent = [], clicks = {};
  let barHtml = "";
  const make = () => ({
    offsetHeight: 45, remove() {}, getBoundingClientRect: () => ({ top: 787, bottom: 832, height: 45 }),
    set innerHTML(h) { barHtml = h; },
    // 막대에 정말 있는 단추만 찾아진다
    querySelector: (sel) => barHtml.includes(`id="${sel.slice(1)}"`) ? { addEventListener: (_, fn) => { clicks[sel] = fn; } } : null
  });
  vm.runInNewContext(code, {
    PraiseStore: {}, setTimeout: (fn) => fn(),
    PlayEngine: { state: { ids: ["a", "b"], title: "가" }, subscribe() {}, adoptRelay() {}, cmd: (c) => sent.push(c) },
    window: { innerHeight: 892, addEventListener() {} },
    document: {
      querySelector: () => null, createElement: make, head: { appendChild() {} },
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      documentElement: { style: { setProperty() {}, removeProperty() {} } }
    }
  });
  ["#rb-prev", "#rb-next", "#rb-toggle", "#rb-close"].forEach(s => { assert.ok(clicks[s], s + " 단추가 없다"); clicks[s](); });
  assert.deepEqual(sent, ["prev", "next", "toggle", "stop"]);
  assert.ok(barHtml.indexOf("rb-prev") < barHtml.indexOf("rb-next"));
  assert.match(barHtml, /id="rb-prev" aria-label="이전 곡"/);
});

// 주간 회고 「모아 듣기」 재생줄(journal.html) — 따로 만든 재생줄이라 여기서 함께 본다
function journal(playable) {
  const html = fs.readFileSync(new URL("../journal.html", import.meta.url), "utf8");
  const code = html.slice(html.indexOf("  const audio = new Audio();"), html.indexOf("  function startWeekPlay()"));
  const handlers = html.match(/\$\("#mp-(prev|next)"\)\.onclick = .*;/g) || [];
  const els = {}, toasts = [];
  const $ = (s) => (els[s] = els[s] || { classList: { add() {}, remove() {} } });
  const ctx = {
    $, Audio: class { addEventListener() {} async play() {} }, URL: { revokeObjectURL() {} },
    PraiseSrc: { getURL: async (id) => (playable.includes(id) ? "blob:" + id : null) },
    toast: (m) => toasts.push(m), stopPlay() {}
  };
  vm.runInNewContext(code + handlers.join("\n") +
    '\n;globalThis.J = { load(l) { plist = l; }, playAt, now: () => plist[pIdx].id };', ctx);
  return { J: ctx.J, els, html, toasts };
}
const settle = () => new Promise(r => setTimeout(r, 5));
const SONGS = ["a", "b", "c", "d"].map(id => ({ id, title: id }));

test("주간 회고 — ⏮ 로 앞 곡, 첫 곡에서는 마지막 곡", async () => {
  const { J, els, html } = journal(["a", "b", "c", "d"]);
  assert.match(html, /<button id="mp-prev" title="이전 곡">⏮<\/button>\s*<button id="mp-next"/);
  J.load(SONGS); await J.playAt(1, 0);
  els["#mp-prev"].onclick(); await settle(); assert.equal(J.now(), "a");
  els["#mp-prev"].onclick(); await settle(); assert.equal(J.now(), "d");
  els["#mp-next"].onclick(); await settle(); assert.equal(J.now(), "a");
});

test("주간 회고 — mp3 없는 곡은 가던 방향으로 건너뛴다", async () => {
  const { J, els, toasts } = journal(["a", "d"]);
  J.load(SONGS); await J.playAt(3, 0);
  els["#mp-prev"].onclick(); await settle(); assert.equal(J.now(), "a");   // c·b 를 건너 a (되튀면 d)
  els["#mp-next"].onclick(); await settle(); assert.equal(J.now(), "d");
  assert.equal(toasts.length, 0);
});
