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

// A7(v6.10.0) — 양쪽 맞춤 PDF 의 줄 끝에서 낱말 가운데가 끊긴 곳을 붙인다(「쟁⏎투의」 → 「쟁투의」).
//   그 책 안에서 쓰인 낱말로 가린다: 붙인 꼴이 한 줄 안에 쓰였거나 · 두 조각 모두 따로 쓰인 적이 없거나 ·
//   다음 줄 첫 조각이 홀로 못 쓰는 조사(은·을·에게…)거나 · 앞 조각이 줄 안에서 따로 쓰인 적 없는 한 글자면 붙인다
test("줄 끝에서 끊긴 한글 낱말 붙이기 — 그 책의 낱말로 가린다", () => {
  const L = (...t) => t.map((x, i) => ({ t: x, y: 800 - i * 20 }));
  const book = [
    L("그에게 말씀하셨다 그리고", "함께 가셨다 사람들이 모였다", "치욕과 고난을 받으셨다 정말로"),   // 한 줄 안에 쓰인 낱말들
    L("그는 큰 원수로서 그 쟁", "투의 들판을 떠났다 그리고 그", "에게 말하였다 그들은 함", "께 갔다 재난", "은 지나갔다 그는 치", "욕과 수치를 당했다 인간", "가족들에게 은혜가 임했다")
  ];
  const freq = P.wordFreq(book);
  assert.deepEqual(plain(P.linesToParas(book[1], freq)),
    ["그는 큰 원수로서 그 쟁투의 들판을 떠났다 그리고 그에게 말하였다 그들은 함께 갔다 재난은 지나갔다 그는 치욕과 수치를 당했다 인간 가족들에게 은혜가 임했다"]);
  assert.deepEqual(plain(P.linesToParas(book[1])), [book[1].map(l => l.t).join(" ")]);   // 빈도를 안 주면 예전처럼 띄운다
});
