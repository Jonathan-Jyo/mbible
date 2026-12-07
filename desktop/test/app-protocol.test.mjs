import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const { handle } = createRequire(import.meta.url)("../lib/app-protocol.js");

let www, tj, ctx;
const REL_DIR = "audiobible/개역한글";
const NAME = "001 시험#1.mp3";
before(() => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-proto-"));
  www = path.join(root, "www"); tj = path.join(root, "tojesus");
  fs.mkdirSync(path.join(www, "js"), { recursive: true });
  fs.writeFileSync(path.join(www, "index.html"), "<!doctype html>");
  fs.writeFileSync(path.join(www, "js", "a.js"), "1");
  fs.writeFileSync(path.join(root, "package.json"), "{}");
  fs.mkdirSync(path.join(tj, REL_DIR), { recursive: true });
  fs.writeFileSync(path.join(tj, REL_DIR, NAME), Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256)));
  const big = path.join(tj, "big.mp3"); fs.writeFileSync(big, ""); fs.truncateSync(big, 50 * 1024 * 1024);
  ctx = { wwwDir: www, tojesusDir: () => tj };
});
const enc = (rel) => rel.split("/").map(encodeURIComponent).join("/");
const get = (url, headers = {}, c = ctx) => handle(new Request(url, { headers }), c);
const TJ_URL = "app://local/_tojesus_/" + enc(REL_DIR + "/" + NAME);

test("뿌리는 index.html", async () => {
  const r = await get("app://local/");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
});
test("www 파일과 종류", async () => {
  const r = await get("app://local/js/a.js");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "text/javascript; charset=utf-8");
});
test("tojesus 음원 — 한글·공백·# 이름, Range 206", async () => {
  const r = await get(TJ_URL, { Range: "bytes=100-199" });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get("content-range"), "bytes 100-199/1000");
  assert.equal(r.headers.get("accept-ranges"), "bytes");
  const b = Buffer.from(await r.arrayBuffer());
  assert.equal(b.length, 100);
  assert.equal(b[0], 100);
});
test("Range 없으면 200 통째", async () => {
  const r = await get(TJ_URL);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-length"), "1000");
});
test("범위 밖 Range 는 416", async () => {
  const r = await get(TJ_URL, { Range: "bytes=2000-" });
  assert.equal(r.status, 416);
  assert.equal(r.headers.get("content-range"), "bytes */1000");
});
test("tojesus·www 밖으로 나가지 못한다", async () => {
  assert.equal((await get("app://local/_tojesus_/..%2F..%2Fetc%2Fpasswd")).status, 404);
  assert.equal((await get("app://local/../package.json")).status, 404);
  assert.equal((await get("app://local/%2E%2E/package.json")).status, 404);
});
test("연결이 없으면 tojesus 는 404", async () => {
  const r = await get("app://local/_tojesus_/x.mp3", {}, { wwwDir: www, tojesusDir: () => null });
  assert.equal(r.status, 404);
});
test("위치 등록 주소는 맥 판에 없다", async () => {
  assert.equal((await get("app://local/_praiselink_/a/b.mp3")).status, 404);
});
test("큰 파일 중간 Range 는 앞부분을 읽지 않는다", async () => {
  const t = Date.now();
  const r = await get("app://local/_tojesus_/big.mp3", { Range: "bytes=40000000-40000099" });
  assert.equal(r.status, 206);
  assert.equal(Buffer.from(await r.arrayBuffer()).length, 100);
  assert.ok(Date.now() - t < 200, "느림 " + (Date.now() - t) + "ms");
});
test("풀 수 없는 퍼센트는 400", async () => {
  assert.equal((await get("app://local/_tojesus_/%E0%A4%A.mp3")).status, 400);
});

// 맥에서 옮긴 자모 분리(NFD) 이름 — 화면은 NFC 주소로 부른다(scan 이 NFC 로 돌려주므로). 윈도우에서도 열려야 한다
test("tojesus 음원 — 디스크 이름이 NFD 여도 NFC 주소로 열린다", async () => {
  const dirNfd = "찬미가".normalize("NFD"), fileNfd = "반주 001.mp3".normalize("NFD");
  fs.mkdirSync(path.join(tj, "sdahymnal", dirNfd), { recursive: true });
  fs.writeFileSync(path.join(tj, "sdahymnal", dirNfd, fileNfd), "abc");
  const r = await get("app://local/_tojesus_/" + enc("sdahymnal/찬미가/반주 001.mp3"));
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "abc");
});

// 자료 넣기에서 고른 파일 — 표를 아는 것만 읽힌다
test("_pick_ 은 main 이 내준 표의 파일만", async () => {
  const f = path.join(tj, REL_DIR, NAME);
  const c = { ...ctx, pickedFile: (tok) => (tok === "abc123" ? f : null) };
  assert.equal((await get("app://local/_pick_/abc123/x.pdf", {}, c)).status, 200);
  assert.equal((await get("app://local/_pick_/zzz/x.pdf", {}, c)).status, 404);
  assert.equal((await get("app://local/_pick_/abc123/x.pdf")).status, 404);   // pickedFile 이 없으면 막힌다
});
