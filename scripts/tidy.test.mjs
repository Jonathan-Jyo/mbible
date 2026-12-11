// A1 — 옛 egwbooks/·구역 밖 자료 파일을 제자리로(재등록이 묻고 옮긴다, v6.5.0). 옮기기만 하고 파일 이름은 그대로
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {}, console, TextDecoder };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../js/broken-name.js", import.meta.url), "utf8"), ctx);
vm.runInContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + ";window.DatasetImport = DatasetImport;", ctx);
const D = ctx.window.DatasetImport;
const plan = (paths, skip) => JSON.parse(JSON.stringify(D.tidyPlan(paths.map(p => ({ path: p, size: 1 })), skip)));

test("e_books 안 옛 칸 → 새 자리 — egw/<언어>/ → <언어>/ · ref/ → 바로 아래 · 언어 칸 없는 .wdb → <언어>/ (v6.14.0)", () => {
  assert.deepEqual(plan(["e_books/egw/KR/ko_DA.wdb", "e_books/egw/EN/DA.wdb", "e_books/ref/교회요람.rdb", "e_books/ko_GC.wdb", "e_books/PP.wdb", "e_books/ID/in_GC.wdb"]), [
    { from: "e_books/egw/KR/ko_DA.wdb", to: "e_books/KR/ko_DA.wdb" },
    { from: "e_books/egw/EN/DA.wdb", to: "e_books/EN/DA.wdb" },
    { from: "e_books/ref/교회요람.rdb", to: "e_books/교회요람.rdb" },
    { from: "e_books/ko_GC.wdb", to: "e_books/KR/ko_GC.wdb" },
    { from: "e_books/PP.wdb", to: "e_books/EN/PP.wdb" }
  ]);
});
test("옛 이름 폴더(egwbooks·ebooks…) 안은 건드리지 않는다 — 폴더째 바꾸기가 맡는다", () => {
  assert.deepEqual(plan(["egwbooks/ko_DA.wdb", "ebooks/egw/KR/DA.wdb", "audiobible/KR/1.mp3"]), []);
});
test("구역 밖 자료 → 제자리(맨 위·아무 폴더)", () => {
  assert.deepEqual(plan(["개역한글.bdb", "받은것/만나주석.cdb", "시대의 소망.epub", "책/예수의 생애.pdf", "ko_PP.wdb"]), [
    { from: "개역한글.bdb", to: "bethlehem/개역한글.bdb" },
    { from: "받은것/만나주석.cdb", to: "bethlehem/만나주석.cdb" },
    { from: "시대의 소망.epub", to: "e_books/시대의 소망.epub" },
    { from: "책/예수의 생애.pdf", to: "e_books/예수의 생애.pdf" },
    { from: "ko_PP.wdb", to: "e_books/KR/ko_PP.wdb" }
  ]);
});
test("옮기지 않는 것 — 제자리 파일·음원·압축·안내 파일·고른 대로 둔 것", () => {
  assert.deepEqual(plan([
    "bethlehem/개역한글.bdb", "e_books/KR/ko_DA.wdb", "e_books/a.pdf", "e_books/신학/b.epub", "e_books/kr/ko_PP.wdb", "egwbooks/readme.txt",
    "노래.mp3", "받은.zip", "00_읽어주세요.md", "tojesus.json", "praise/앨범/1.mp3", "BETHLEHEM/큰글.bdb"
  ]), []);
  assert.deepEqual(plan(["e_books/DA.wdb", "e_books/GC.wdb"], ["e_books/DA.wdb"]), [{ from: "e_books/GC.wdb", to: "e_books/EN/GC.wdb" }]);
});
test("같은 자리로 가는 것이 둘이면 앞의 것만(뒤의 것은 겹친다고 남김)", () => {
  assert.deepEqual(plan(["e_books/ko_DA.wdb", "ko_DA.wdb"]), [{ from: "e_books/ko_DA.wdb", to: "e_books/KR/ko_DA.wdb" }]);
});
