// 주석의 「N장 M절」「M절」「책 N장」「N편 M절」 글 표기 링크 규칙(js/cmt-verse-words.js)
//   표본 100곳(옵시디언 「주석 장절 글표기 링크 표본_20261202」)에서 나온 사례를 그대로 시험한다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const win = {};
vm.runInNewContext(fs.readFileSync(new URL("../js/cmt-verse-words.js", import.meta.url), "utf8"), { window: win });
const src = fs.readFileSync(new URL("../reader.html", import.meta.url), "utf8");
const BOOKS = [...src.slice(src.indexOf("const BOOKS = ["), src.indexOf("const KO_ABBR")).matchAll(/\["[0-9A-Z]{3}","([^"]+)"\]/g)].map(m => m[1]);
// KO_ABBR 는 별칭을 더하는 계산식이라(v6.7.0) 글자로 떼어 읽지 않고 reader.html 의 식을 그대로 돌린다
const ABBR = (() => {
  const i = src.indexOf("const BOOKS ="), j = src.indexOf("const KO_ABBR ="), k = src.indexOf("})();", j) + 5;
  const c = {}; vm.createContext(c); vm.runInContext(src.slice(i, src.indexOf("];", i) + 2) + "\n" + src.slice(j, k) + "\nglobalThis.K = KO_ABBR;", c);
  return JSON.parse(JSON.stringify(c.K));
})();
const CHAP = JSON.parse(src.match(/const CHAP_COUNTS = (\[.*?\]);/)[1]);
const S = win.CmtVerseWords.create({ books: BOOKS, abbr: ABBR, chapCounts: CHAP });
const IDX = {}; for (const [ab, i] of Object.entries(ABBR)) if (!(i in IDX) || ab.length < IDX[i].length) IDX[i] = ab;
// [잡은 글, 갈 곳, 조용함(밑줄 없음)]
const run = (text, book, chap) => JSON.parse(JSON.stringify(S.scan(text, BOOKS.indexOf(book) + 1, chap))).map(s => [text.slice(s.start, s.end), `${IDX[s.b - 1]} ${s.c}:${s.v}`, s.quiet]);   // vm 안 물건은 원형이 달라 JSON 으로

test("대표 사진 — 「12장, 특히 15, 16, 19, 26, 27절」「여기 6~8절」", () => {
  assert.deepEqual(run("6. 12장, 특히 15, 16, 19, 26, 27절들에 주어진 여러 표현들과 규정들이 여기 6~8절에서 반복된다.", "출애굽기", 13), [
    ["12장", "출 12:1", false], ["15", "출 12:15", false], ["16", "출 12:16", false], ["19", "출 12:19", false],
    ["26", "출 12:26", false], ["27", "출 12:27", false], ["6~8", "출 13:6", true]]);
});
test("책 이름이 붙은 장절 — 「신명기 32장 11절」「빌립보서 2장 6, 7절」", () => {
  assert.deepEqual(run("신명기 32장 11절에서 그 말은", "창세기", 1), [["32장", "신 32:1", false], ["11", "신 32:11", false]]);
  assert.deepEqual(run("‘…같이 되’(빌립보서 2장 6, 7절)기로", "다니엘", 7), [["2장", "빌 2:1", false], ["6", "빌 2:6", false], ["7", "빌 2:7", false]]);
});
test("시편 「N편 M절」 — 책 이름이 없어도 시편(대표 요청 3)", () => {
  assert.deepEqual(run("시편 104편 30절에서는", "창세기", 1), [["104편", "시 104:1", false], ["30", "시 104:30", false]]);
  assert.deepEqual(run("이는 23편 3절과 같다", "요한복음", 10), [["23편", "시 23:1", false], ["3", "시 23:3", false]]);
  assert.deepEqual(run("여기 3절에서", "시편", 23), [["3", "시 23:3", true]]);
});
test("「N장」만 있는 것은 책 이름이 붙은 것만(대표 요청 4)", () => {
  assert.deepEqual(run("이 표현은 창 6장, 레 11장에 나타나고 1장에서 다섯 번 반복된다", "창세기", 1), [["6장", "창 6:1", false], ["11장", "레 11:1", false]]);
  assert.deepEqual(run("시 23편, 79:13", "요한복음", 10), [["23편", "시 23:1", false]]);
});
test("절만 있으면 주석이 달린 장(앞 인용의 장을 이어받지 않는다)", () => {
  assert.deepEqual(run("반면(마 27:37, 막 15:26) 누가는 이후에(38절) 언급한다", "누가복음", 23), [["38", "눅 23:38", true]]);
  assert.deepEqual(run("(7, 16, 21, 27절)과", "창세기", 1), [["7", "창 1:7", true], ["16", "창 1:16", true], ["21", "창 1:21", true], ["27", "창 1:27", true]]);
  assert.deepEqual(run("1:18-2:22와 본 장 10-18절의", "로마서", 3), [["10-18", "롬 3:10", true]]);
  assert.deepEqual(run("1장, 2장에서만도 여섯번 이상을 언급한다(41, 67, 80절, 2:25)", "누가복음", 1), [["41", "눅 1:41", true], ["67", "눅 1:67", true], ["80", "눅 1:80", true]]);
});
test("쉼표로만 이은 「N편, M절」「N장, M절」은 장+절로 보지 않는다", () => {
  assert.deepEqual(run("1~9절까지는 시 114편, 10~19절까지가 시 115편이다", "시편", 116), [
    ["1~9", "시 116:1", true], ["114편", "시 114:1", false], ["10~19", "시 116:10", true], ["115편", "시 115:1", false]]);
});
test("장 하나뿐인 책 + 절 — 「유 25절」", () => {
  assert.deepEqual(run("벧후 3:18; 유 25절. 심판.", "요한계시록", 14), [["25", "유 1:25", false]]);
});
test("성경 밖 책의 장·절은 잇지 않는다", () => {
  assert.deepEqual(run("이 비(非)정경서 1장 9절에는", "유다서", 1), []);
  assert.deepEqual(run("디다케(Didache)라는 책 6장 2절에서", "마태복음", 5), []);
  assert.deepEqual(run("(Historiae, 5권, 5장, 2절)", "데살로니가전서", 2), []);
  assert.deepEqual(run("(PP 3장)", "창세기", 3), []);
});
test("장:절과 그 안의 숫자는 건드리지 않는다 · 없는 장은 잇지 않는다", () => {
  assert.deepEqual(run("(참조 12:51)와 출 20:2", "출애굽기", 13), []);
  assert.deepEqual(run("룻기 9장 3절", "창세기", 1), []);
  assert.deepEqual(run("제3장에서", "창세기", 1), []);
});
test("「7장 1절」 — 장과 1절이 각각", () => {
  assert.deepEqual(run("한편 7장 1절부터는", "열왕기하", 6), [["7장", "왕하 7:1", false], ["1", "왕하 7:1", false]]);
});
test("같은 장의 「N장 M절」은 절만 조용히", () => {
  assert.deepEqual(run("15장 6절의 첫 문장은", "마태복음", 15), [["15장", "마 15:1", false], ["6", "마 15:6", true]]);
});
