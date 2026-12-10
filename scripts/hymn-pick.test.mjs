// 찬미가 가사 책·악보 고르기(v5.44.1, 2026-12-05 태블릿2) — node --test scripts/hymn-pick.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("../js/hymn-pick.js", import.meta.url), "utf8"), ctx);
const { chooseLyrics, scoreFor } = ctx.window.HymnPick;
const L = (...n) => n.map(x => ({ id: "hym:" + x }));
const S = (...n) => n.map(x => ({ id: "hymimg:" + x }));

test("태블릿2 — 새찬송가가 앞에 있어도 악보와 이름이 같은 찬미가를 고른다", () => {
  assert.equal(chooseLyrics(L("새찬송가", "찬미가"), S("찬미가")), "hym:찬미가");
});
test("사용자가 고른 책이 먼저 — 없어진 책이면 무시한다", () => {
  assert.equal(chooseLyrics(L("새찬송가", "찬미가"), S("찬미가"), "hym:새찬송가"), "hym:새찬송가");
  assert.equal(chooseLyrics(L("새찬송가", "찬미가"), S("찬미가"), "hym:지운책"), "hym:찬미가");
});
test("악보가 없으면 이름에 찬미가가 든 책, 그것도 없으면 맨 앞", () => {
  assert.equal(chooseLyrics(L("새찬송가", "재림 찬미가"), []), "hym:재림 찬미가");
  assert.equal(chooseLyrics(L("새찬송가", "Hymns"), []), "hym:새찬송가");
  assert.equal(chooseLyrics([], S("찬미가")), null);
});
test("자모 풀린 이름(NFD)도 같은 이름으로 본다", () => {
  assert.equal(chooseLyrics(L("새찬송가", "찬미가".normalize("NFD")), S("찬미가")), "hym:" + "찬미가".normalize("NFD"));
});
test("악보 — 이름이 같은 것, 책이 하나면 맨 앞, 다른 책이면 없음", () => {
  assert.equal(scoreFor("hym:찬미가", L("새찬송가", "찬미가"), S("찬미가")), "hymimg:찬미가");
  assert.equal(scoreFor("hym:새찬송가", L("새찬송가", "찬미가"), S("찬미가")), null);   // 찬미가 악보를 새찬송가 번호로 보이지 않는다
  assert.equal(scoreFor("hym:찬미가2024", L("찬미가2024"), S("찬미가")), "hymimg:찬미가"); // 책이 하나뿐이면 예전처럼
  assert.equal(scoreFor("hym:찬미가", L("찬미가"), []), null);
});

// A6(v6.9.0) — 즐겨부르기·마지막 장을 가사 책마다. 책 구분이 없던 옛 값은 기본 책(악보와 짝이 맞는 책)의 것으로 이어 받는다
const { adoptLegacy } = ctx.window.HymnPick;
const J = (x) => JSON.parse(JSON.stringify(x));
test("옛 즐겨부르기·마지막 장 → 기본 책으로", () => {
  const r = J(adoptLegacy({ fav: { 1: 100, 50: 200 }, last: 7 }, { favBy: {}, lastBy: {} }, "hym:찬미가"));
  assert.deepEqual(r, { favBy: { "hym:찬미가": { 1: 100, 50: 200 } }, lastBy: { "hym:찬미가": 7 } });
});
test("이미 책마다 있으면 합친다(새 것이 이긴다) · 마지막 장은 덮지 않는다", () => {
  const r = J(adoptLegacy({ fav: { 1: 100, 3: 300 }, last: 9 },
    { favBy: { "hym:찬미가": { 1: 999 }, "hym:새찬송가": { 2: 5 } }, lastBy: { "hym:찬미가": 4 } }, "hym:찬미가"));
  assert.deepEqual(r.favBy, { "hym:찬미가": { 1: 999, 3: 300 }, "hym:새찬송가": { 2: 5 } });
  assert.deepEqual(r.lastBy, { "hym:찬미가": 4 });
});
test("옛 값이 없거나 기본 책을 모르면 그대로", () => {
  assert.deepEqual(J(adoptLegacy({}, { favBy: { a: { 1: 1 } }, lastBy: {} }, "hym:찬미가")), { favBy: { a: { 1: 1 } }, lastBy: {} });
  assert.deepEqual(J(adoptLegacy({ fav: { 1: 1 }, last: 3 }, { favBy: {}, lastBy: {} }, null)), { favBy: {}, lastBy: {} });
  assert.deepEqual(J(adoptLegacy({ fav: [1, 2], last: "x" }, { favBy: {}, lastBy: {} }, "hym:찬미가")), { favBy: {}, lastBy: {} });   // 이상한 옛 값은 버린다
});
