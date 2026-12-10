// 참고도서 1단계(v5.46.0) — ebooks 폴더·이름 규칙·.rdb — node --test scripts/ebooks.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {}, console, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, TextDecoder, module: { exports: {} },
              BdbStore: { has: async () => false } };
vm.runInNewContext(fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + "\n;globalThis.__x = DatasetImport;", ctx);
const D = ctx.__x;
const ectx = { window: {}, console, TextDecoder };
vm.runInNewContext(fs.readFileSync(new URL("../js/epub-rdb.js", import.meta.url), "utf8"), ectx);
const E = ectx.window.EpubRdb;
const plain = (x) => JSON.parse(JSON.stringify(x));

test("앱 안 이름 — 언어 폴더(KR·EN·ID·CN·JP)에서 한글·영문을 가린다", () => {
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

test("압축을 풀 때 — .wdb 는 ebooks/egw/<언어>, .rdb 는 ebooks/ref", () => {
  assert.equal(D.placeEntry("ko_DA.wdb").dest, "ebooks/egw/KR/ko_DA.wdb");   // 파일 이름은 바꾸지 않는다(v6.5.0 대표 결정 — 꺼내 봐도 한글책인 줄 알게)
  assert.equal(D.placeEntry("DA.wdb").dest, "ebooks/egw/EN/DA.wdb");
  assert.equal(D.placeEntry("교회요람.rdb").dest, "ebooks/ref/교회요람.rdb");
  assert.equal(D.placeEntry("tojesus/ebooks/egw/kr/DA.wdb").dest, "ebooks/egw/KR/DA.wdb");   // 언어 폴더는 대문자로
});

test("새로 만드는 구역 폴더에 옛 egwbooks 는 없다 — 읽기는 한다", () => {
  assert.ok(D.AREA_KEYS.includes("egwbooks"));
  assert.ok(D.AREA_KEYS.includes("ebooks"));
  assert.ok(!D.DIR_KEYS.includes("egwbooks"));
  assert.ok(D.DIR_KEYS.includes("ebooks"));
});

test("책 제목 다듬기 — 영문 소개글은 떼고, 한글 제목의 괄호는 그대로", () => {
  assert.equal(D.cleanBookTitle("The Desire of Ages The Desire of Ages (Volume 3 of the Confl"), "The Desire of Ages");
  assert.equal(D.cleanBookTitle("The Acts of the Apostles The amazing story of the early Chri"), "The Acts of the Apostles");
  assert.equal(D.cleanBookTitle("Prophets and Kings Prophets and Kings, the second volume in "), "Prophets and Kings");
  assert.equal(D.cleanBookTitle("교회요람(2015 개정)"), "교회요람(2015 개정)");
});

test("epub(v5.47.0) — 참고도서로 들이고, 압축을 풀 때는 ebooks/ref 로", () => {
  assert.ok(D.DB_EXT.test("성경사전.epub"));
  assert.equal(D.placeEntry("성경사전.epub").dest, "ebooks/ref/성경사전.epub");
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
  assert.equal(D.looseKind("사진.jpg"), "other");
  assert.equal(D.bookFileName("내 책들/ko_DA.wdb"), "ko_DA.wdb");          // 아무 데나 두어도 앱 안 이름은 같다
});

test("PDF(v5.47.0) — 참고도서로, 압축을 풀 때는 ebooks/ref 로", () => {
  assert.ok(D.DB_EXT.test("언약의말씀.pdf"));
  assert.equal(D.placeEntry("언약의말씀.pdf").dest, "ebooks/ref/언약의말씀.pdf");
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
