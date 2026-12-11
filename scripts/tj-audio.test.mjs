// 말씀듣기 「들음」 기록 시험 — node --test scripts/tj-audio.test.mjs
// 대표 보고(2026-11-29): 한번 들어 「들음」이 붙은 장을 다시 들으면 「들음」이 떨어졌다 → 남기고, 들은 횟수를 센다(v5.35.0)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function load(src) {
  const store = new Map();
  const ctx = {
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    console, Date
  };
  vm.createContext(ctx);
  vm.runInContext((readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + (src || readFileSync(new URL("../js/tj-audio.js", import.meta.url), "utf8"))) + "\n;this.TjAudio = TjAudio;", ctx);
  ctx.TjAudio._store = store;
  return ctx.TjAudio;
}
const REL = "audiobible/개역한글/02_출애굽기/01.mp3";

test("done-survives-relistening", () => {
  const A = load();
  A.savePos(REL, 300, 300, true);          // 끝까지 들음
  A.savePos(REL, 120, 300, false);         // 다시 듣는 중 — 앞부분을 넘겼다
  const p = A.posOf(REL);
  assert.equal(p.done, true);
  assert.equal(p.pos, 120);                // 다시 듣는 자리는 남는다(이어 듣기)
  assert.equal(A.countOf(p), 1);
  assert.equal(A.doneLabel(p), "✓ 들음");
});

test("count-grows-each-full-listen", () => {
  const A = load();
  A.savePos(REL, 300, 300, true);
  A.savePos(REL, 60, 300, false);
  A.savePos(REL, 300, 300, true);
  A.savePos(REL, 300, 300, true);
  const p = A.posOf(REL);
  assert.equal(A.countOf(p), 3);
  assert.equal(p.pos, 0);
  assert.equal(A.doneLabel(p), "✓ 3번 들음");
});

test("old-record-without-count-reads-as-once", () => {
  const A = load();
  // 예전 판이 남긴 기록 — 횟수(count) 칸이 없다
  A._store.set("bible-listen-pos", JSON.stringify({ [REL]: { pos: 0, dur: 300, done: true, at: 1 } }));
  assert.equal(A.countOf(A.posOf(REL)), 1);
  A.savePos(REL, 300, 300, true);          // 다시 끝까지 → 2번
  assert.equal(A.countOf(A.posOf(REL)), 2);
  assert.equal(A.doneLabel(A.posOf(REL)), "✓ 2번 들음");
});
