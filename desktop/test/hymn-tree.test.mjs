import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { createHymnTree } = createRequire(import.meta.url)("../lib/hymn-tree.js");

let tj, H, linked;
const memStore = () => { const m = {}; return { get: k => m[k], set: (k, v) => { if (v == null) delete m[k]; else m[k] = v; } }; };
beforeEach(() => {
  tj = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "desk-ht-")), "tojesus");
  fs.mkdirSync(path.join(tj, "sdahymnal", "MR"), { recursive: true });
  fs.writeFileSync(path.join(tj, "sdahymnal", "001 만세 반석.mp3"), "a");
  fs.writeFileSync(path.join(tj, "sdahymnal", "MR", "002.m4a"), "b");
  fs.writeFileSync(path.join(tj, "sdahymnal", "읽어보기.txt"), "c");
  fs.mkdirSync(path.join(tj, "praise", "앨범"), { recursive: true });
  fs.writeFileSync(path.join(tj, "praise", "앨범", "곡.mp3"), "d");
  linked = true;
  H = createHymnTree({ store: memStore(), tojesusDir: () => (linked ? tj : null) });
});

test("adopt 한 칸은 saved 에 tojesus 로 보인다", async () => {
  assert.deepEqual(await H.saved({}), { ok: false });
  assert.deepEqual(await H.adopt({ slot: "hymn", uri: "file:" + tj, root: "", sub: "sdahymnal" }), { ok: true, name: "sdahymnal" });
  assert.deepEqual(await H.saved({}), { ok: true, uri: "file:" + tj, name: "sdahymnal", tojesus: true, local: true });
});
test("list 는 칸 기준 음원 경로만", async () => {
  await H.adopt({ sub: "sdahymnal" });
  const r = await H.list({});
  assert.deepEqual(r.files.slice().sort(), ["001 만세 반석.mp3", "MR/002.m4a"]);
  assert.equal(r.count, 2); assert.equal(r.cut, false); assert.equal(r.local, true); assert.equal(r.slow, false);
});
test("uri 는 /_tojesus_/ 주소를 마디마다 encode", async () => {
  await H.adopt({ sub: "sdahymnal" });
  assert.deepEqual(await H.uri({ rel: "001 만세 반석.mp3" }),
    { uri: "/_tojesus_/sdahymnal/001%20%EB%A7%8C%EC%84%B8%20%EB%B0%98%EC%84%9D.mp3" });
  await assert.rejects(H.uri({ rel: "../x.mp3" }));
});
test("slot 은 섞이지 않는다", async () => {
  await H.adopt({ slot: "hymn", sub: "sdahymnal" });
  await H.adopt({ slot: "music", sub: "praise" });
  assert.deepEqual((await H.list({ slot: "music" })).files, ["앨범/곡.mp3"]);
  assert.equal((await H.saved({ slot: "hymn" })).name, "sdahymnal");
  await H.forget({ slot: "music" });
  assert.equal((await H.saved({ slot: "music" })).ok, false);
  assert.equal((await H.saved({ slot: "hymn" })).ok, true);
});
test("잘못된 칸은 거절", async () => {
  await assert.rejects(H.adopt({ sub: "../x" }), /자리가 올바르지 않습니다/);
});
test("tojesus 연결이 닿지 않으면 saved 는 ok false, list 는 거절", async () => {
  await H.adopt({ sub: "sdahymnal" });
  linked = false;
  assert.equal((await H.saved({})).ok, false);
  await assert.rejects(H.list({}));
});
test("맥에서 하지 않는 것은 거절", async () => {
  for (const m of ["pick", "read", "openRead", "readNext", "closeRead"]) await assert.rejects(H[m]({}), /데스크톱에서는/, m);
});
