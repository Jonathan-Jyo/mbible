// A4 — 한국어 성경 책 별칭(v6.7.0). 화잇 책 10권·참고도서 21권을 훑어 실제로 쓰였는데 못 잡던 것만 더했다
//   「계시록」 · 복음서 「마태·마가·누가·요한」 · 「<책>서」(아가서·에스겔서…) · 편지서에서 「서」를 뗀 꼴(갈라디아·히브리…)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const src = fs.readFileSync(new URL("../reader.html", import.meta.url), "utf8");
const grab = (name) => { const i = src.indexOf("const " + name + " ="); return src.slice(i, src.indexOf("\n", src.indexOf(";", src.indexOf(name === "BOOKS" ? "];" : "})();", i)))); };
const ctx = {}; vm.createContext(ctx);
vm.runInContext(grab("BOOKS") + "\n" + grab("KO_ABBR") + "\nglobalThis.K = KO_ABBR; globalThis.B = BOOKS;", ctx);
const K = ctx.K, nm = (i) => ctx.B[i][1];

test("예전 약자는 그대로", () => {
  for (const [k, v] of [["창", 0], ["계", 65], ["요일", 61], ["고전", 45], ["마", 39]]) assert.equal(K[k], v, k);
});
test("실제 책에서 본 별칭", () => {
  assert.equal(nm(K["계시록"]), "요한계시록");
  assert.equal(nm(K["마태"]), "마태복음"); assert.equal(nm(K["마가"]), "마가복음");
  assert.equal(nm(K["누가"]), "누가복음"); assert.equal(nm(K["요한"]), "요한복음");
  assert.equal(nm(K["갈라디아"]), "갈라디아서"); assert.equal(nm(K["히브리"]), "히브리서");
  assert.equal(nm(K["아가서"]), "아가"); assert.equal(nm(K["에스겔서"]), "에스겔"); assert.equal(nm(K["미가서"]), "미가");
  assert.equal(nm(K["다니엘서"]), "다니엘"); assert.equal(nm(K["에스라서"]), "에스라");
});
test("흔한 낱말이 되는 꼴은 만들지 않는다", () => {
  for (const bad of ["전도", "사도행", "요한일", "고린도전", "데살로니가전", "베드로전", "창세기서", "시편서", "잠언서"]) assert.equal(K[bad], undefined, bad);
});
