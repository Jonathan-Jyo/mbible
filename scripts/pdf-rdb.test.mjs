// 글자 PDF → 참고도서(v5.47.0) — 줄·문단·머리말 다루기 — node --test scripts/pdf-rdb.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("../js/pdf-rdb.js", import.meta.url), "utf8"), ctx);
const P = ctx.window.PdfRdb;
const plain = (x) => JSON.parse(JSON.stringify(x));
const L = (t, y) => ({ t, y });

test("조각 → 줄 — 줄 끝 표시와 높이가 바뀌는 자리에서 끊는다", () => {
  const items = [{ str: "하나님이 ", transform: [1, 0, 0, 1, 0, 700] }, { str: "세상을", transform: [1, 0, 0, 1, 50, 700], hasEOL: true },
                 { str: "사랑하사", transform: [1, 0, 0, 1, 0, 686] }, { str: "독생자를", transform: [1, 0, 0, 1, 0, 672] }];
  assert.deepEqual(plain(P.itemsToLines(items).map(l => l.t)), ["하나님이 세상을", "사랑하사", "독생자를"]);
});

test("줄 → 문단 — 줄 사이가 크게 벌어진 곳에서 문단이 바뀌고, 영어 하이픈은 붙인다", () => {
  const lines = [L("첫 문단 첫 줄", 700), L("첫 문단 둘째 줄", 686), L("둘째 문단", 650), L("exam-", 636), L("ple word", 622)];
  assert.deepEqual(plain(P.linesToParas(lines)), ["첫 문단 첫 줄 첫 문단 둘째 줄", "둘째 문단 example word"]);
});

test("쪽마다 되풀이되는 머리말·쪽 번호는 걷는다", () => {
  const body = [["태초에 하나님이", "천지를 창조하시니라"], ["땅이 혼돈하고", "공허하며"], ["하나님이 가라사대", "빛이 있으라"], ["빛이 하나님의", "보시기에 좋았더라"]];
  const page = (n) => [L("언약의 말씀", 800), L(body[n - 1][0], 700), L(body[n - 1][1], 686), L(String(n), 40)];
  const out = P.stripRepeats([page(1), page(2), page(3), page(4)]);
  assert.deepEqual(plain(out[2].map(l => l.t)), ["하나님이 가라사대", "빛이 있으라"]);
});

test("스캔에 덧붙인 글자층(OCR) — 고른 쪽의 글자 대부분이 보이지 않으면 스캔본", async () => {
  const OPS = { setTextRenderingMode: 1, showText: 2, showSpacedText: 3, paintImageXObject: 4 };
  const fakeDoc = (mode) => ({ numPages: 40, getPage: async () => ({
    getOperatorList: async () => ({ fnArray: [1, 4, 2, 2, 3, 2], argsArray: [[mode], [], [], [], [], []] }), cleanup() {} }) });
  assert.equal(await P.isOcrScan({ OPS }, fakeDoc(3)), true);    // 언약의말씀·사복음서 같은 것
  assert.equal(await P.isOcrScan({ OPS }, fakeDoc(0)), false);   // 글자로 만든 PDF(믿음의 상록수처럼 사진이 섞여도)
});
