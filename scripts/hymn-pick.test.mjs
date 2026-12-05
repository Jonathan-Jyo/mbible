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
