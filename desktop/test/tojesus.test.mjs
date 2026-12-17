import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { createTojesus } = createRequire(import.meta.url)("../lib/tojesus.js");

let root, A, B, T, mem;
const memStore = () => { const m = {}; return { get: k => m[k], set: (k, v) => { if (v == null) delete m[k]; else m[k] = v; } }; };
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-tj-"));
  A = path.join(root, "A"); B = path.join(root, "B");
  fs.mkdirSync(A); fs.mkdirSync(path.join(B, "tojesus", "audiobible", "개역한글"), { recursive: true });
  fs.writeFileSync(path.join(B, "tojesus", "audiobible", "개역한글", "001.mp3"), Buffer.alloc(3000, 7));
  fs.writeFileSync(path.join(B, "tojesus", "audiobible", ".DS_Store"), "x");
  mem = memStore();
  T = createTojesus({ store: mem, candidates: () => [A, B] });
});
const TJ = () => path.join(B, "tojesus");

test("처음에는 연결이 없다", async () => {
  const st = await T.status();
  assert.equal(st.linked, false); assert.equal(st.ok, false);
  assert.equal(T.dir(), null);
});
test("findDefault 는 후보 차례로 tojesus 를 찾는다", async () => {
  const r = await T.findDefault({});
  assert.equal(r.found, true); assert.equal(r.ok, true);
  assert.equal(r.abs, TJ()); assert.equal(r.tree, "file:" + TJ()); assert.equal(r.way, "auto");
  assert.equal(T.dir(), TJ());
});
test("없으면 found false, create 면 첫 후보에 만든다", async () => {
  fs.rmSync(TJ(), { recursive: true });
  assert.equal((await T.findDefault({})).found, false);
  const r = await T.findDefault({ create: true });
  assert.equal(r.found, true); assert.equal(r.abs, path.join(A, "tojesus"));
});
test("연결한 폴더가 사라지면 linked true · ok false", async () => {
  await T.findDefault({});
  fs.rmSync(TJ(), { recursive: true });
  const st = await T.status();
  assert.equal(st.linked, true); assert.equal(st.ok, false);
  assert.equal(T.dir(), null);
});
test("link 는 tojesus 를 고르면 그것, 위 폴더면 안의 tojesus", async () => {
  assert.equal((await T.link(TJ())).abs, TJ());
  assert.equal((await T.link(A)).abs, path.join(A, "tojesus"));
  assert.ok(fs.statSync(path.join(A, "tojesus")).isDirectory());
});
test("forget 은 연결을 놓는다", async () => {
  await T.findDefault({}); await T.forget({});
  assert.equal((await T.status()).linked, false);
});
test("scan 은 tojesus 기준 / 경로, 숨김 파일 뺌", async () => {
  await T.findDefault({});
  const r = await T.scan({ sub: "audiobible" });
  assert.deepEqual(r.files.map(f => f.path), ["audiobible/개역한글/001.mp3"]);
  assert.equal(r.files[0].size, 3000); assert.equal(typeof r.files[0].mtime, "number");
  assert.equal(r.cut, false);
  await assert.rejects(T.scan({ sub: "../x" }));
});
test("조각 읽기를 이으면 원본과 같다", async () => {
  await T.findDefault({});
  const o = await T.openRead({ rel: "audiobible/개역한글/001.mp3" });
  assert.equal(o.size, 3000);
  const parts = []; let r;
  do { r = await T.readNext({ handle: o.handle, length: 1024 }); parts.push(Buffer.from(r.data, "base64")); } while (!r.eof);
  assert.deepEqual(Buffer.concat(parts), Buffer.alloc(3000, 7));
  await T.closeRead({ handle: o.handle });
  await assert.rejects(T.openRead({ rel: "../x" }));
});
test("ensureDirs 는 빠진 구역과 표지를 만든다", async () => {
  await T.findDefault({});
  const r = await T.ensureDirs({ names: ["egwbooks", "attach", "audiobible", "../bad"], marker: '{"v":1}' });
  assert.deepEqual(r.made.sort(), ["attach", "egwbooks"]);
  assert.equal(fs.readFileSync(path.join(TJ(), "tojesus.json"), "utf8"), '{"v":1}');
  await T.ensureDirs({ names: [], marker: '{"v":2}' });
  assert.equal(fs.readFileSync(path.join(TJ(), "tojesus.json"), "utf8"), '{"v":1}');   // 있으면 덮지 않는다
});
test("attach 쓰기 — 임시 이름에 쓰고 끝나면 진짜 이름", async () => {
  await T.findDefault({});
  const data = Buffer.from("첨부 내용");
  const b = await T.praiseWriteBegin({ area: "attach", dest: "2026/사진:1.jpg", size: data.length });
  assert.equal(b.path, "2026/사진_1.jpg");
  await T.praiseWriteChunk({ handle: b.handle, data: data.toString("base64") });
  assert.deepEqual(await T.praiseWriteEnd({ handle: b.handle }), { path: "2026/사진_1.jpg" });
  const dir = path.join(TJ(), "attach", "2026");
  assert.deepEqual(fs.readdirSync(dir), ["사진_1.jpg"]);
  const same = await T.praiseWriteBegin({ area: "attach", dest: "2026/사진:1.jpg", size: data.length });
  assert.equal(same.same, true);
  const other = await T.praiseWriteBegin({ area: "attach", dest: "2026/사진:1.jpg", size: 99 });
  assert.equal(other.path, "2026/사진_1 (2).jpg");
  await T.praiseWriteAbort({ handle: other.handle });
  assert.deepEqual(fs.readdirSync(dir), ["사진_1.jpg"]);
});
test("크기가 다르게 끝나면 거절하고 임시 파일을 지운다", async () => {
  await T.findDefault({});
  const b = await T.praiseWriteBegin({ area: "attach", dest: "x.bin", size: 10 });
  await T.praiseWriteChunk({ handle: b.handle, data: Buffer.from("abc").toString("base64") });
  await assert.rejects(T.praiseWriteEnd({ handle: b.handle }));
  assert.deepEqual(fs.readdirSync(path.join(TJ(), "attach")), []);
});
test("맥에서 하지 않는 손발은 거절", async () => {
  await T.findDefault({});
  await assert.rejects(T.praiseWriteBegin({ area: "praise", dest: "a.mp3", size: 1 }), /데스크톱에서는/);
  for (const m of ["pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart"]) {
    await assert.rejects(T[m]({}), /데스크톱에서는/, m);
  }
});
test("모든 파일 접근은 늘 허락", async () => {
  assert.deepEqual(await T.allFilesStatus(), { granted: true });
  assert.deepEqual(await T.requestAllFiles(), { granted: true });
});

// A1 — 제자리로 옮기기(v6.5.0): 옮기기만 하고 이름·날짜 그대로, 자리에 이미 있으면 두기
test("moveFile 은 하위 폴더를 만들어 옮기고 날짜를 지킨다", async () => {
  await T.findDefault({});
  const from = path.join(TJ(), "egwbooks", "ko_DA.wdb");
  fs.mkdirSync(path.dirname(from), { recursive: true }); fs.writeFileSync(from, Buffer.alloc(500, 1));
  const when = new Date("2026-11-01T00:00:00Z"); fs.utimesSync(from, when, when);
  const r = await T.moveFile({ from: "egwbooks/ko_DA.wdb", to: "ebooks/egw/KR/ko_DA.wdb" });
  assert.equal(r.ok, true);
  const to = path.join(TJ(), "ebooks", "egw", "KR", "ko_DA.wdb");
  assert.equal(fs.existsSync(from), false); assert.equal(fs.statSync(to).size, 500);
  assert.equal(fs.statSync(to).mtime.getTime(), when.getTime());
});
test("moveFile 은 자리에 이미 있으면 옮기지 않는다(덮어쓰지 않음)", async () => {
  await T.findDefault({});
  fs.mkdirSync(path.join(TJ(), "bethlehem"), { recursive: true });
  fs.writeFileSync(path.join(TJ(), "개역한글.bdb"), "새것"); fs.writeFileSync(path.join(TJ(), "bethlehem", "개역한글.bdb"), "있던것");
  const r = await T.moveFile({ from: "개역한글.bdb", to: "bethlehem/개역한글.bdb" });
  assert.equal(r.ok, false); assert.equal(r.why, "exists");
  assert.equal(fs.readFileSync(path.join(TJ(), "bethlehem", "개역한글.bdb"), "utf8"), "있던것");
  assert.equal(fs.existsSync(path.join(TJ(), "개역한글.bdb")), true);
});
test("moveFile 은 tojesus 밖 경로를 거절한다", async () => {
  await T.findDefault({});
  await assert.rejects(T.moveFile({ from: "../x.bdb", to: "bethlehem/x.bdb" }));
  const r = await T.moveFile({ from: "없음.bdb", to: "bethlehem/없음.bdb" });
  assert.equal(r.ok, false); assert.equal(r.why, "missing");
});

// v6.16.0 — 매일찬양 곡의 음원 파일 이름 바꾸기: 같은 폴더 안에서만, 덮어쓰지 않는다
test("renameFile 은 같은 폴더 안에서 이름만 바꾸고 새 경로를 돌려준다", async () => {
  await T.findDefault({});
  const dir = path.join(TJ(), "praise", "앨범");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "01 주 품에.mp3"), "소리");
  const r = await T.renameFile({ rel: "praise/앨범/01 주 품에.mp3", name: "주 품에.mp3" });
  assert.deepEqual(r, { ok: true, rel: "praise/앨범/주 품에.mp3" });
  assert.equal(fs.existsSync(path.join(dir, "01 주 품에.mp3")), false);
  assert.equal(fs.readFileSync(path.join(dir, "주 품에.mp3"), "utf8"), "소리");
});
test("renameFile 은 같은 이름이 있으면 덮어쓰지 않는다", async () => {
  await T.findDefault({});
  const dir = path.join(TJ(), "praise", "앨범");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "a.mp3"), "가"); fs.writeFileSync(path.join(dir, "b.mp3"), "나");
  const r = await T.renameFile({ rel: "praise/앨범/a.mp3", name: "b.mp3" });
  assert.equal(r.ok, false); assert.equal(r.why, "exists");
  assert.equal(fs.readFileSync(path.join(dir, "b.mp3"), "utf8"), "나");
  assert.equal(fs.existsSync(path.join(dir, "a.mp3")), true);
});
test("renameFile 은 쓸 수 없는 이름·없는 파일·밖 경로를 거절한다", async () => {
  await T.findDefault({});
  const dir = path.join(TJ(), "praise");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "a.mp3"), "가");
  for (const name of ["", " a.mp3", ".숨김.mp3", "x/y.mp3", "x\\y.mp3", "a?.mp3", "a:b.mp3"]) {
    assert.equal((await T.renameFile({ rel: "praise/a.mp3", name })).why, "badName", name);
  }
  assert.equal((await T.renameFile({ rel: "praise/없음.mp3", name: "b.mp3" })).why, "missing");
  await assert.rejects(T.renameFile({ rel: "../a.mp3", name: "b.mp3" }));
  assert.equal(fs.existsSync(path.join(dir, "a.mp3")), true);
});
test("renameFile 은 대소문자만 바꾸는 것도 된다", async () => {
  await T.findDefault({});
  const dir = path.join(TJ(), "praise");
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, "song.mp3"), "가");
  const r = await T.renameFile({ rel: "praise/song.mp3", name: "Song.mp3" });
  assert.equal(r.ok, true);
  assert.ok(fs.readdirSync(dir).includes("Song.mp3"));
});
