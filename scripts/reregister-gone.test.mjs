// 재등록 — 폴더에서 사라진 자료·바뀐 자료(v5.44.1, 2026-12-05 태블릿2 새찬송가) — node --test scripts/reregister-gone.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
function load(ls, has) {
  const ctx = { window: {}, console, localStorage: ls, TextDecoder, module: { exports: {} },
                BdbStore: { has: async () => has } };
  vm.runInNewContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + "\n;globalThis.__x = DatasetImport;", ctx);
  return ctx.__x;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

test("폴더에 없는 자료만 고른다 — 이름으로 견주고, 악보(.cmp)는 따로", () => {
  const D = load(fakeStorage());
  const app = ["hym:새찬송가", "hym:찬미가", "hymimg:찬미가", "bdb:개역한글", "cmt:만나주석", "egw:ko_DA", "기타:모름"];
  const files = ["bethlehem/찬미가.hdb", "bethlehem/찬미가.cmp", "bethlehem/03개역한글.bdb", "bethlehem/개역한글.bdb",
                 "bethlehem/만나주석.cdb", "egwbooks/ko_DA.wdb", "bethlehem/읽어주세요.txt"];
  assert.deepEqual(plain(D.goneDatasets(app, files)), ["hym:새찬송가"]);
});
test("악보 파일만 사라지면 악보 묶음만, 가사는 남는다", () => {
  const D = load(fakeStorage());
  assert.deepEqual(plain(D.goneDatasets(["hym:찬미가", "hymimg:찬미가"], ["bethlehem/찬미가.hdb"])), ["hymimg:찬미가"]);
});
test("자모 풀린 파일 이름(NFD)도 같은 이름으로 본다", () => {
  const D = load(fakeStorage());
  assert.deepEqual(plain(D.goneDatasets(["hym:찬미가"], ["bethlehem/" + "찬미가.hdb".normalize("NFD")])), []);
});
test("바뀐 자료 — 날짜가 다르면(더 옛 날짜여도) 다시 들인다", async () => {
  const ls = fakeStorage({ "bible-bdb-mtime": JSON.stringify({ "hym:찬미가": 2000 }) });
  const D = load(ls, true);
  assert.equal(await D.isUpToDate("찬미가.hdb", 2000), true);
  assert.equal(await D.isUpToDate("찬미가.hdb", 3000), false);
  assert.equal(await D.isUpToDate("찬미가.hdb", 1000), false);    // 예전에는 「이미 최신」으로 건너뛰었다
  D.forgetMtime("hym:찬미가");
  assert.equal(ls.getItem("bible-bdb-mtime"), "{}");
});
