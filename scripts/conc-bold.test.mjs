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
// 코드역본 한 절 「낮<WH3117> 이라 … 날이니라<WH3117>」 꼴을 읽는 간이 해석기(시험용)
const parseOrgVerse = (bt) => { const toks = []; const re = /([^<]*)<W([HG])(\d+)>/g; let m; while ((m = re.exec(bt))) toks.push({ word: m[1], lang: m[2], code: m[3] }); return { mode: "coded", tokens: toks }; };
const escapeHtml = (t) => String(t);
const { _koTerms, _boldMatch, _concMarks, _concSnippetHTML } = new Function("parseOrgVerse", "escapeHtml",
  grab("_koTerms") + grab("_boldMatch") + grab("_concCands") + grab("_concMarks") + grab("_concSnippetHTML") +
  "; return { _koTerms, _boldMatch, _concMarks, _concSnippetHTML };")(parseOrgVerse, escapeHtml);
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

test("한 절 안에 같은 코드가 두 번이면 두 곳 모두 칠한다(v6.1.2 — 창 1:5 · 1:14)", () => {
  const show = (t, bt) => _concSnippetHTML(t, _concMarks(t, bt, "H", "3117", yom));
  assert.equal(show("하나님이 빛을 낮이라 부르시고 어두움을 밤이라 부르시니라 저녁이 되고 아침이 되니 이는 첫째 날이니라",
                    "하나님이<WH430> 빛을<WH216> 낮<WH3117> 이라 부르시고<WH7121> 밤<WH3915> 이라 첫째<WH259> 날이니라<WH3117>"),
    "하나님이 빛을 <b>낮</b>이라 부르시고 어두움을 밤이라 부르시니라 저녁이 되고 아침이 되니 이는 첫째 <b>날이니라</b>");
  assert.equal(show("저녁이 되고 아침이 되니 이는 셋째 날이니라", "셋째<WH7992> 날이니라<WH3117>"),
    "저녁이 되고 아침이 되니 이는 셋째 <b>날이니라</b>");
  const t14 = "하나님이 이르시되 하늘의 궁창에 광명체들이 있어 낮과 밤을 나뉘게 하고 그것들로 징조와 계절과 날과 해를 이루게 하라";
  const marks = _concMarks(t14, "하나님이<WH430> 낮과<WH3117> 밤을<WH3915> 계절과<WH4150> 날과<WH3117>", "H", "3117", yom);
  assert.deepEqual(marks.map(m => t14.slice(m.i, m.i + m.t.length)), ["낮과", "날과"]);
});
