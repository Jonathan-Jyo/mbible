// 참고도서 1단계(v5.46.0) — ebooks 폴더·이름 규칙·.rdb — node --test scripts/ebooks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {}, console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, TextDecoder, module: { exports: {} },
              BdbStore: { has: async () => false } };
vm.runInNewContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + "\n;globalThis.__x = DatasetImport;", ctx);
const D = ctx.__x;
const ectx = { window: {}, console, TextDecoder };
vm.runInNewContext(fs.readFileSync(new URL("../js/epub-rdb.js", import.meta.url), "utf8"), ectx);
const E = ectx.window.EpubRdb;
const plain = (x) => JSON.parse(JSON.stringify(x));

test("앱 안 이름 — 새 자리 e_books/<언어>/ (v6.14.0)", () => {
  assert.equal(D.bookFileName("e_books/KR/DA.wdb"), "ko_DA.wdb");
  assert.equal(D.bookFileName("e_books/kr/ko_DA.wdb"), "ko_DA.wdb");
  assert.equal(D.bookFileName("e_books/EN/DA.wdb"), "DA.wdb");
  assert.equal(D.bookFileName("e_books/ID/DA.wdb"), "in_DA.wdb");
  assert.equal(D.bookFileName("e_books/ko_DA.wdb"), "ko_DA.wdb");          // 옛 egwbooks 를 이름만 바꾼 자리 — 같은 이름
  assert.equal(D.bookFileName("e_books/교회요람.rdb"), "교회요람.rdb");     // 참고도서 — 바로 아래
  assert.equal(D.bookFileName("e_books/KR/성경사전.epub"), "성경사전.epub"); // 언어 칸에 둔 참고도서도 이름 그대로
});

test("앱 안 이름 — 옛 자리(ebooks/egw/<언어>)도 같은 이름", () => {
  assert.equal(D.bookFileName("ebooks/egw/KR/DA.wdb"), "ko_DA.wdb");
  assert.equal(D.bookFileName("ebooks/egw/kr/ko_DA.wdb"), "ko_DA.wdb");     // 이미 붙은 ko_ 는 두 번 붙이지 않는다
  assert.equal(D.bookFileName("ebooks/egw/EN/DA.wdb"), "DA.wdb");
  assert.equal(D.bookFileName("ebooks/egw/ID/DA.wdb"), "in_DA.wdb");
  assert.equal(D.bookFileName("ebooks/egw/CN/DA.wdb"), "zh_DA.wdb");
  assert.equal(D.bookFileName("ebooks/egw/JP/DA.wdb"), "ja_DA.wdb");
  assert.equal(D.bookFileName("ebooks/egw/ko_DA.wdb"), "ko_DA.wdb");        // 언어 폴더가 없으면 이름 그대로
  assert.equal(D.bookFileName("egwbooks/ko_DA.wdb"), "ko_DA.wdb");          // 옛 자리 — 지금까지의 이름과 같다
  assert.equal(D.bookFileName("ebooks/ref/교회요람.rdb"), "교회요람.rdb");
  assert.equal(D.bookFileName("ebooks/ref/KR/교회요람.rdb"), "교회요람.rdb"); // 참고도서는 대역이 없어 언어를 이름에 붙이지 않는다
  assert.equal(D.bookFileName("bethlehem/찬미가.hdb"), "찬미가.hdb");
});

test(".rdb 는 참고도서(ref:) — 사라진 자료 고르기도 같은 이름 규칙", () => {
  assert.ok(D.DB_EXT.test("교회요람.rdb"));
  const names = ["ebooks/egw/KR/DA.wdb", "ebooks/ref/교회요람.rdb"].map(D.bookFileName);
  assert.deepEqual(plain(D.goneDatasets(["egw:ko_DA", "egw:DA", "ref:교회요람", "ref:지운책"], names)), ["egw:DA", "ref:지운책"]);
});

test("압축을 풀 때 — .wdb 는 e_books/<언어>, .rdb 는 e_books 바로 아래(v6.14.0)", () => {
  assert.equal(D.placeEntry("ko_DA.wdb").dest, "e_books/KR/ko_DA.wdb");   // 파일 이름은 바꾸지 않는다(v6.5.0 대표 결정 — 꺼내 봐도 한글책인 줄 알게)
  assert.equal(D.placeEntry("DA.wdb").dest, "e_books/EN/DA.wdb");
  assert.equal(D.placeEntry("교회요람.rdb").dest, "e_books/교회요람.rdb");
  assert.equal(D.placeEntry("tojesus/e_books/kr/DA.wdb").dest, "e_books/KR/DA.wdb");   // 언어 폴더는 대문자로
  // 옛 이름으로 싼 압축도 새 자리로
  assert.equal(D.placeEntry("tojesus/ebooks/egw/kr/DA.wdb").dest, "e_books/KR/DA.wdb");
  assert.equal(D.placeEntry("ebooks/ref/교회요람.rdb").dest, "e_books/교회요람.rdb");
  assert.equal(D.placeEntry("egwbooks/ko_GC.wdb").dest, "e_books/KR/ko_GC.wdb");
  assert.equal(D.placeEntry("audiobible/개역한글/01_창세기/001.mp3").dest, "a_bible/개역한글/01_창세기/001.mp3");
  assert.equal(D.placeEntry("audioegw/kr/시대의소망/001.mp3").dest, "a_books/KR/시대의소망/001.mp3");
  assert.equal(D.placeEntry("sdahymnal/연합회/반주/001.mp3").dest, "mr_hymnal/연합회/반주/001.mp3");
  assert.equal(D.placeEntry("반주/001.mp3").dest, "mr_hymnal/반주/001.mp3");
  assert.equal(D.placeEntry("주소록.json").dest, "mr_hymnal/주소록.json");
});

test("구역 폴더 — 새 이름만 만들고, 옛 이름은 새 구역으로 읽는다", () => {
  assert.deepEqual(plain(D.DIR_KEYS), ["bethlehem", "a_bible", "e_books", "a_books", "a_sermon", "mr_hymnal", "praise", "attach", "_inbox"]);
  for (const old of ["audiobible", "ebooks", "egwbooks", "audioegw", "audiosermon", "sdahymnal"]) assert.ok(!D.AREA_KEYS.includes(old));
  assert.equal(D.areaOf("egwbooks"), "e_books");
  assert.equal(D.areaOf("EBooks"), "e_books");
  assert.equal(D.areaOf("AudioBible"), "a_bible");
  assert.equal(D.areaOf("praise"), "praise");
});

test("옛 이름 폴더 바꾸기 계획 — 파일이 든 옛 폴더만, ebooks 를 egwbooks 보다 먼저", () => {
  const files = ["audiobible/KR/a.mp3", "audiobible/KR/b.mp3", "egwbooks/ko_DA.wdb", "ebooks/egw/KR/DA.wdb", "praise/x/1.mp3", "a_bible/EN/c.mp3"]
    .map(p => ({ path: p }));
  assert.deepEqual(plain(D.renamePlan(files)), [
    { from: "ebooks", to: "e_books", files: 1 }, { from: "audiobible", to: "a_bible", files: 2 }, { from: "egwbooks", to: "e_books", files: 1 }
  ]);
  assert.deepEqual(plain(D.renamePlan([{ path: "a_bible/x.mp3" }])), []);
});

test("책 제목 다듬기 — 영문 소개글은 떼고, 한글 제목의 괄호는 그대로", () => {
  assert.equal(D.cleanBookTitle("The Desire of Ages The Desire of Ages (Volume 3 of the Confl"), "The Desire of Ages");
  assert.equal(D.cleanBookTitle("The Acts of the Apostles The amazing story of the early Chri"), "The Acts of the Apostles");
  assert.equal(D.cleanBookTitle("Prophets and Kings Prophets and Kings, the second volume in "), "Prophets and Kings");
  assert.equal(D.cleanBookTitle("교회요람(2015 개정)"), "교회요람(2015 개정)");
});

test("epub(v5.47.0) — 참고도서로 들이고, 압축을 풀 때는 e_books 바로 아래로", () => {
  assert.ok(D.DB_EXT.test("성경사전.epub"));
  assert.equal(D.placeEntry("성경사전.epub").dest, "e_books/성경사전.epub");
  assert.equal(D.bookFileName("ebooks/ref/KR/성경사전.epub"), "성경사전.epub");
  assert.deepEqual(plain(D.goneDatasets(["ref:성경사전", "ref:지운책"], ["성경사전.epub"])), ["ref:지운책"]);
});

test("구역 폴더 밖에 둔 파일 — 자료는 읽고, 압축은 풀지 묻고, 음원은 알리기만", () => {
  assert.equal(D.looseKind("성경사전.epub"), "db");
  assert.equal(D.looseKind("내 책들/ko_DA.wdb"), "db");
  assert.equal(D.looseKind("찬미가.hdb"), "db");
  assert.equal(D.looseKind("받은것.zip"), "zip");
  assert.equal(D.looseKind("항상예수께로_전체백업_20261130.zip"), null);   // 백업 묶음은 묻지 않는다
  assert.equal(D.looseKind("새 폴더/주님.mp3"), "audio");
  assert.equal(D.looseKind("00_읽어주세요.md"), null);
  assert.equal(D.looseKind("tojesus.json"), null);
  assert.equal(D.looseKind("help.html"), null);                          // 맨 위 도움말은 알리지 않는다(v6.15.1)
  assert.equal(D.looseKind("책/help.html"), "other");                     // 다른 칸의 html 은 그대로
  assert.equal(D.looseKind("사진.jpg"), "other");
  assert.equal(D.bookFileName("내 책들/ko_DA.wdb"), "ko_DA.wdb");          // 아무 데나 두어도 앱 안 이름은 같다
});

test("PDF(v5.47.0) — 참고도서로, 압축을 풀 때는 e_books 바로 아래로", () => {
  assert.ok(D.DB_EXT.test("언약의말씀.pdf"));
  assert.equal(D.placeEntry("언약의말씀.pdf").dest, "e_books/언약의말씀.pdf");
  assert.equal(D.looseKind("언약의말씀.pdf"), "db");
  assert.deepEqual(plain(D.goneDatasets(["ref:언약의말씀", "ref:지운책"], ["언약의말씀.pdf"])), ["ref:지운책"]);
});

// A8(v6.10.0) — 한글 책의 목차에 epub 을 만드는 프로그램이 붙인 영어 이름(「Title Page」 — 시험 epub 18권 중 16권)을 우리말로.
//   정확히 그 이름일 때만, 한글 책일 때만. 영어 책은 그대로
test("epub 목차 — 한글 책의 「Title Page」 등은 우리말로", () => {
  const T = E.tocName;
  assert.equal(T("Title Page", true), "표지"); assert.equal(T("Cover", true), "표지");
  assert.equal(T("Table of Contents", true), "목차"); assert.equal(T("contents", true), "목차"); assert.equal(T("Copyright", true), "판권");
  assert.equal(T("Title Page", false), "Title Page");                 // 영어 책은 그대로
  assert.equal(T("Title Page and Preface", true), "Title Page and Preface");   // 정확히 그 이름일 때만
  assert.equal(T("1장 창조", true), "1장 창조");
});
