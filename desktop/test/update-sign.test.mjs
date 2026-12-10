// 윈도우 업데이트 설치 파일 서명(v6.14.0) — 만들기·미리 보기·지문 확인
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const S = require("../lib/update-sign.js");
const { addPublicKey } = await import("../scripts/update-key.mjs");

function keys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return { pub: publicKey.export({ type: "spki", format: "pem" }), priv: privateKey.export({ type: "pkcs8", format: "pem" }) };
}
function installer(dir, ver = "6.14.0", bytes = 64 * 1024) {
  const p = path.join(dir, `항상예수께로-윈도우-${ver}-x64.exe`);
  const b = crypto.randomBytes(bytes); b[0] = 0x4d; b[1] = 0x5a;   // MZ
  fs.writeFileSync(p, b);
  return p;
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "upd-sign-"));

test("서명한 설치 파일은 미리 보기·지문 확인 모두 통과", async () => {
  const d = tmp(), k = keys(), exe = installer(d);
  fs.writeFileSync(exe + S.SIG_EXT, await S.signInstaller(exe, k.priv, { version: "6.14.0" }));
  const pre = await S.precheck(exe, [k.pub]);
  assert.equal(pre.ok, true); assert.ok(!pre.unsigned);
  const staged = path.join(d, "staged.exe"); fs.copyFileSync(exe, staged);
  assert.deepEqual(await S.verifyStaged(staged, pre), { ok: true });
  assert.equal(pre.sig.keyId, S.keyIdOf(k.pub));
});

test("공개 열쇠가 아직 없으면 보지 않는다(넘어가는 기간)", async () => {
  const d = tmp(), exe = installer(d);
  const pre = await S.precheck(exe, []);
  assert.deepEqual(pre, { ok: true, unsigned: true });
  assert.equal((await S.verifyStaged(exe, pre)).ok, true);
});

test("서명 파일이 없거나 · 다른 열쇠로 서명했거나 · 다른 파일의 것이면 막는다", async () => {
  const d = tmp(), k = keys(), other = keys(), exe = installer(d);
  assert.match((await S.precheck(exe, [k.pub])).why, /없습니다/);
  fs.writeFileSync(exe + S.SIG_EXT, await S.signInstaller(exe, other.priv));
  assert.match((await S.precheck(exe, [k.pub])).why, /서명이 맞지 않습니다/);
  const exe2 = installer(d, "6.15.0");
  fs.writeFileSync(exe2 + S.SIG_EXT, fs.readFileSync(exe + S.SIG_EXT));
  assert.match((await S.precheck(exe2, [other.pub])).why, /다른 설치 파일/);
  fs.writeFileSync(exe + S.SIG_EXT, "아무 글");
  assert.match((await S.precheck(exe, [k.pub])).why, /읽을 수 없습니다/);
});

test("크기가 다르면 미리 보기에서, 같은 크기로 바꿔치기하면 지문 확인에서 막는다", async () => {
  const d = tmp(), k = keys(), exe = installer(d);
  fs.writeFileSync(exe + S.SIG_EXT, await S.signInstaller(exe, k.priv));
  fs.appendFileSync(exe, "x");
  assert.match((await S.precheck(exe, [k.pub])).why, /크기/);
  fs.truncateSync(exe, 64 * 1024);
  const pre = await S.precheck(exe, [k.pub]);
  assert.equal(pre.ok, true);
  const staged = path.join(d, "staged.exe"); fs.copyFileSync(exe, staged);
  const b = fs.readFileSync(staged); b[100] ^= 0xff; fs.writeFileSync(staged, b);
  assert.match((await S.verifyStaged(staged, pre)).why, /내용이 서명과 다릅니다/);
});

test("열쇠가 여러 개면 하나만 맞아도 된다(열쇠 바꾸는 기간) · 드라이브를 거쳐 이름이 NFD 여도 같은 파일", async () => {
  const d = tmp(), oldK = keys(), newK = keys();
  const nfd = path.join(d, "항상예수께로-윈도우-6.14.0-x64.exe".normalize("NFD"));
  fs.writeFileSync(nfd, crypto.randomBytes(4096));
  fs.writeFileSync(nfd + S.SIG_EXT, await S.signInstaller(nfd, newK.priv));
  assert.equal((await S.precheck(nfd, [oldK.pub, newK.pub])).ok, true);
});

test("update-key init 이 공개 열쇠를 목록 파일에 넣은 글은 불러올 수 있다", () => {
  const src = fs.readFileSync(new URL("../lib/update-pubkey.js", import.meta.url), "utf8");
  const k = keys();
  const out = addPublicKey(src, k.pub, "열쇠 시험");
  const p = path.join(tmp(), "update-pubkey.js"); fs.writeFileSync(p, out);
  const list = require(p);
  const repo = require("../lib/update-pubkey.js");               // 저장소의 목록(윈도우 PC 에서 init 한 뒤로는 열쇠가 들어 있다)
  assert.equal(list.length, repo.length + 1);
  assert.equal(list[list.length - 1].trim(), k.pub.trim());       // 새 열쇠는 맨 뒤에 더해진다
  for (const pem of repo) assert.match(pem, /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=]+\n-----END PUBLIC KEY-----\n$/);
});
