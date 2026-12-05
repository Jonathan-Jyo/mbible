// 외국어 성경 장절 찾기(v5.47.0) — node --test scripts/bible-names.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("../js/bible-names.js", import.meta.url), "utf8"), ctx);
const N = ctx.window.BibleNames;
const one = (t, o) => JSON.parse(JSON.stringify(N.find(t, o).map(x => `${x.lang} ${x.b}:${x.c}:${x.v} [${t.slice(x.start, x.end)}]`)));

test("표마다 66권", () => {
  for (const k of ["EN", "IN", "JA", "ZH"]) assert.equal(N[k].length, 66, k);
});

test("영어 — 이름·약자·숫자 붙은 책", () => {
  assert.deepEqual(one("as in John 3:16, and (Rom. 8:28)."), ["en 43:3:16 [John 3:16]", "en 45:8:28 [Rom. 8:28]"]);
  assert.deepEqual(one("see 1 Cor. 13:4-7 and 2Tim 3:16; I John 4:8"), ["en 46:13:4 [1 Cor. 13:4-7]", "en 55:3:16 [2Tim 3:16]", "en 62:4:8 [I John 4:8]"]);
  assert.deepEqual(one("Psalm 23:1 · Song of Solomon 2:4 · Rev 14:6"), ["en 19:23:1 [Psalm 23:1]", "en 22:2:4 [Song of Solomon 2:4]", "en 66:14:6 [Rev 14:6]"]);
  assert.deepEqual(one("at 3:16 pm in Johnson 3:16"), []);          // 책 이름이 없거나 낱말의 일부
});

test("인도네시아어 — 같은 이름은 책의 언어를 따른다", () => {
  assert.deepEqual(one("Yohanes 3:16 dan Kej. 1:1"), ["in 43:3:16 [Yohanes 3:16]", "in 1:1:1 [Kej. 1:1]"]);
  assert.deepEqual(one("Daniel 7:13", { bookLang: "in" }), ["in 27:7:13 [Daniel 7:13]"]);
  assert.deepEqual(one("Daniel 7:13", { bookLang: "en" }), ["en 27:7:13 [Daniel 7:13]"]);
});

test("일본어 — 「3:16」과 「3章16節」", () => {
  assert.deepEqual(one("（ヨハネ3:16）"), ["ja 43:3:16 [ヨハネ3:16]"]);
  assert.deepEqual(one("ヨハネによる福音書3章16節を読む"), ["ja 43:3:16 [ヨハネによる福音書3章16節]"]);
  assert.deepEqual(one("詩篇23篇1節"), ["ja 19:23:1 [詩篇23篇1節]"]);       // 詩篇 은 중국어에도 있지만 길이가 같아 표 순서대로
  assert.deepEqual(one("ヨハネの手紙一4:8"), ["ja 62:4:8 [ヨハネの手紙一4:8]"]);
});

test("중국어 — 간체·번체·약자, 한 글자 약자는 앞에 한자가 붙으면 걸지 않는다", () => {
  assert.deepEqual(one("约翰福音3:16"), ["zh 43:3:16 [约翰福音3:16]"]);
  assert.deepEqual(one("（約3:16；羅8:28）"), ["zh 43:3:16 [約3:16]", "zh 45:8:28 [羅8:28]"]);
  assert.deepEqual(one("大约3:30出发"), []);                           // 「약 3시 30분」 — 장절이 아니다
  assert.deepEqual(one("林前13:4"), ["zh 46:13:4 [林前13:4]"]);
});
