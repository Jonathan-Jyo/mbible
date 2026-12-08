// 콘코던스 목록에서 칠할 낱말 고르기(reader.html _boldMatch · _koTerms) — v6.1.1
// 대표 보고: H3117(날, 낮, 하루)에서 「하나님」의 「하」가 칠해지던 것
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const src = fs.readFileSync(new URL("../reader.html", import.meta.url), "utf8");
function grab(name) {
  const i = src.indexOf("function " + name + "(");
  let d = 0;
  for (let k = src.indexOf("{", i); k < src.length; k++) {
    if (src[k] === "{") d++;
    if (src[k] === "}" && --d === 0) return src.slice(i, k + 1);
  }
  throw new Error(name + " 를 찾지 못함");
}
const { _koTerms, _boldMatch } = new Function(grab("_koTerms") + grab("_boldMatch") + "; return { _koTerms, _boldMatch };")();
const hit = (text, cands) => { const m = _boldMatch(text, cands); return m ? text.slice(m.i, m.i + m.t.length) : null; };
const yom = _koTerms("날, 낮, 하루");

test("사전 뜻만으로 — 한 글자로 줄여 엉뚱한 낱말(하나님의 하)에 걸리지 않는다", () => {
  assert.equal(hit("저녁이 되고 아침이 되니 이는 셋째 날이니라", yom), "날");
  assert.equal(hit("하나님이 그가 하시던 일을 일곱째 날에 마치시니", yom), "날");
  assert.equal(hit("낮과 밤을 주관하게 하시고 빛과 어둠을 나뉘게 하시니", yom), "낮");
});
test("그 절의 코드역본 낱말이 사전 뜻보다 먼저", () => {
  assert.equal(hit("하나님이 빛을 낮이라 부르시고 어두움을 밤이라 부르시니라 저녁이 되고 아침이 되니 이는 첫째 날이니라", ["날이니라", ...yom]), "날이니라");
});
test("뒤 글자(조사)를 줄여도 두 글자까지, 낱말 첫머리에서만", () => {
  assert.equal(hit("그 궁창을 하늘이라 부르시니라", ["하늘로"]), "하늘");
  assert.equal(hit("하나님이 이르시되", ["하루"]), null);
});
test("후보가 없으면 칠하지 않는다", () => {
  assert.equal(hit("태초에 하나님이 천지를 창조하시니라", yom), null);
});
