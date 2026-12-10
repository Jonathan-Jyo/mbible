import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const U = createRequire(import.meta.url)("../lib/updater.js");
const require_ = createRequire(import.meta.url);

const big = (p) => { fs.writeFileSync(p, "MZ"); fs.truncateSync(p, 11 * 1048576); };

test("판 비교 — 주.부.수정 숫자로", () => {
  assert.ok(U.cmpVer([6, 10, 0], [6, 9, 9]) > 0);
  assert.ok(U.cmpVer([6, 4, 0], [6, 4, 0]) === 0);
  assert.equal(U.parseVer("6.4.x"), null);
});

test("설치 파일 이름 — 자모 분리(NFD) 이름도 알아본다", () => {
  assert.deepEqual(U.verOfName("항상예수께로-윈도우-6.5.0-x64.exe"), [6, 5, 0]);
  assert.deepEqual(U.verOfName("항상예수께로-윈도우-6.5.0-x64.exe".normalize("NFD")), [6, 5, 0]);
  assert.equal(U.verOfName("항상예수께로-맥-6.5.0-arm64.dmg"), null);
  assert.equal(U.verOfName("항상예수께로-윈도우-6.5.0-x64.exe.blockmap"), null);
});

test("찾기 — 지금보다 높은 것 가운데 가장 높은 것, 작은(받다 끊긴) 파일은 뺀다", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-upd-"));
  const a = path.join(root, "a"), b = path.join(root, "b"); fs.mkdirSync(a); fs.mkdirSync(b);
  big(path.join(a, "항상예수께로-윈도우-6.4.0-x64.exe"));        // 같은 판 — 아님
  big(path.join(a, "항상예수께로-윈도우-6.5.0-x64.exe"));
  big(path.join(b, "항상예수께로-윈도우-6.10.1-x64.exe"));       // 가장 높다
  fs.writeFileSync(path.join(b, "항상예수께로-윈도우-7.0.0-x64.exe"), "MZ");   // 너무 작다
  const hit = await U.findUpdate([a, b, path.join(root, "없는 폴더")], "6.4.0");
  assert.equal(hit.version, "6.10.1");
  assert.equal(hit.dir, b);
  assert.equal(await U.findUpdate([a], "6.5.0"), null);
});

test("고른 파일 검사 · 임시 복사는 실행 파일 머리(MZ)를 본다", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-upd2-"));
  const ok = path.join(root, "항상예수께로-윈도우-6.5.0-x64.exe"); big(ok);
  assert.equal((await U.checkInstaller(ok, "6.4.0")).ok, true);
  assert.equal((await U.checkInstaller(ok, "6.5.0")).ok, false);          // 높지 않다
  assert.equal((await U.checkInstaller(path.join(root, "setup.exe"), "6.4.0")).ok, false);   // 이름 꼴이 아니다
  const staged = await U.stageInstaller(ok, root);
  assert.ok(fs.existsSync(staged));
  const bad = path.join(root, "항상예수께로-윈도우-6.6.0-x64.exe"); fs.writeFileSync(bad, "XX"); fs.truncateSync(bad, 11 * 1048576);
  await assert.rejects(U.stageInstaller(bad, root), /실행 파일이 아닙니다/);
});

test("찾는 곳 — 구글 드라이브(내 드라이브) · 다운로드 · 바탕화면 · tojesus · 고른 폴더, 있는 것만", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "desk-upd3-"));
  const dl = path.join(root, "Downloads"); fs.mkdirSync(dl);
  const extra = path.join(root, "고른 곳"); fs.mkdirSync(extra);
  const dirs = U.updateDirs({ home: root, downloads: dl, desktop: path.join(root, "없음"), extra: [extra], driveLetters: "" });
  assert.deepEqual(dirs, [extra, dl]);
});

test("설치 설정 — 같은 자리에 덮어 설치(바로가기·작업 표시줄 고정 유지)", () => {
  const pkg = require_("../package.json");
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, false);   // true 면 덮어 설치 때 바로가기를 지웠다 다시 만든다(고정 아이콘이 끊긴다)
  assert.equal(pkg.build.nsis.perMachine, true);                            // 모든 사용자 한 벌 — 사용자별로 두 벌 생기지 않게
});
