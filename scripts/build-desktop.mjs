#!/usr/bin/env node
// ============================================================================
// build-desktop.mjs — 항상예수께로 데스크톱 판 만들기 (v5.37.0~)
// ----------------------------------------------------------------------------
// 사용: node scripts/build-desktop.mjs [arm64|x64]   (없으면 플랫폼 기본값)
//   ① scripts/sync-www.sh 로 www/ 를 새로 만든다(안드로이드와 같은 웹 자산)
//   ② desktop/www 를 그것으로 새로 채운다
//   ③ js/version.js 의 정식 판 번호(name)를 읽어 electron-builder 에 넘긴다
//   ④ electron-builder 로 dmg 또는 nsis → ⑤ 산출물 폴더로 옮기고 크기를 찍는다
// ============================================================================
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESK = path.join(ROOT, "desktop");
const IS_WIN = process.platform === "win32";
const OUT = path.join(ROOT, IS_WIN ? "산출물EXE" : "산출물DMG");
const ARCHS = IS_WIN ? ["x64"] : ["arm64", "x64"];

const arg = process.argv[2];
if (arg && !ARCHS.includes(arg)) { console.error(`판 종류는 ${ARCHS.join(" · ")} 중 하나입니다: ${arg}`); process.exit(1); }
const archs = arg ? [arg] : ARCHS;

const verSrc = fs.readFileSync(path.join(ROOT, "js", "version.js"), "utf8");
const m = /name:\s*"(\d+\.\d+\.\d+)"/.exec(verSrc);
if (!m) { console.error("js/version.js 에서 정식 판 번호(name)를 읽지 못했습니다"); process.exit(1); }
const version = m[1];

// 윈도우의 npx 는 npx.cmd 라 셸 없이는 실행되지 않는다(spawnSync npx ENOENT) — 윈도우에서만 셸을 거친다(인자에 빈칸이 없다)
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit", shell: IS_WIN && cmd === "npx" });

console.log(`▶ ${IS_WIN ? "윈도우" : "맥"} 판 ${version} — ${archs.join(" · ")}`);
run("bash", ["scripts/sync-www.sh"], ROOT);
fs.rmSync(path.join(DESK, "www"), { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "www"), path.join(DESK, "www"), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

for (const arch of archs) {
  if (IS_WIN) {
    console.log(`▶ nsis 설치 파일 만들기 — ${arch}`);
    run("npx", ["electron-builder", "--win", "nsis", `--${arch}`, "--publish", "never",
      `-c.extraMetadata.version=${version}`], DESK);
    const name = `항상예수께로-윈도우-${version}-${arch}.exe`;
    const src = path.join(DESK, "dist", name);
    if (!fs.existsSync(src)) { console.error(`만든 설치 파일을 찾지 못했습니다: ${src}`); process.exit(1); }
    const dst = path.join(OUT, name);
    fs.copyFileSync(src, dst);
    console.log(`  ${name}  ${(fs.statSync(dst).size / 1048576).toFixed(0)}MB → 산출물EXE/`);
    // 앱 안 업데이트용 서명(v6.14.0) — 설치 파일 옆에 .sig. 앱에 공개 열쇠가 들어 있는데 비밀 열쇠가 없으면 멈춘다
    //   (서명 없는 판을 올리면 앱이 받지 않는다). 드라이브에는 .exe 와 .sig 를 함께 올린다
    const keyFile = process.env.ATJ_UPDATE_KEY || path.join(os.homedir(), ".alwaystojesus", "update-key.pem");
    const pubKeys = createRequire(import.meta.url)(path.join(DESK, "lib", "update-pubkey.js"));
    if (fs.existsSync(keyFile)) {
      run(process.execPath, [path.join(DESK, "scripts", "update-key.mjs"), "sign", dst], ROOT);
    } else if (pubKeys.length) {
      console.error(`✗ 서명 열쇠가 없습니다(${keyFile}) — 앱에 공개 열쇠가 들어 있어, 서명 없는 설치 파일은 앱 안 업데이트가 받지 않습니다`);
      process.exit(1);
    } else {
      console.log("  (서명 열쇠를 아직 만들지 않았습니다 — update-key.mjs init. 지금 판은 서명 없이도 앱 안 업데이트가 받습니다)");
    }
  } else {
    console.log(`▶ dmg 만들기 — ${arch}`);
    run("npx", ["electron-builder", "--mac", "dmg", `--${arch}`, "--publish", "never",
      `-c.extraMetadata.version=${version}`], DESK);
    const name = `항상예수께로-맥-${version}-${arch}.dmg`;
    const src = path.join(DESK, "dist", name);
    if (!fs.existsSync(src)) { console.error(`만든 dmg 를 찾지 못했습니다: ${src}`); process.exit(1); }
    const dst = path.join(OUT, name);
    fs.copyFileSync(src, dst);
    console.log(`  ${name}  ${(fs.statSync(dst).size / 1048576).toFixed(0)}MB → 산출물DMG/`);
    if (arch === process.arch && process.platform === "darwin") installHere(arch);
    else forgetBuilt(arch);
  }
}

function lsreg() { return "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"; }
function builtApp(arch) { return path.join(DESK, "dist", arch === "arm64" ? "mac-arm64" : "mac", "AlwaysToJesus.app"); }
function forgetBuilt(arch) {
  if (process.platform !== "darwin") return;
  try { execFileSync(lsreg(), ["-u", builtApp(arch)]); } catch (e) { /* 등록돼 있지 않았다 */ }
}
function installHere(arch) {
  const built = builtApp(arch);
  const target = path.join("/Applications", "AlwaysToJesus.app");
  if (!fs.existsSync(built)) { console.warn(`  (설치 건너뜀 — 만든 앱이 없습니다: ${built})`); return; }
  try { execFileSync("pkill", ["-x", "AlwaysToJesus"]); console.log("  켜져 있던 앱을 껐습니다"); } catch (e) { /* 꺼져 있었다 */ }
  fs.mkdirSync(target, { recursive: true });
  run("rsync", ["-a", "--delete", built + "/", target + "/"], ROOT);
  try { execFileSync(lsreg(), ["-f", target]); } catch (e) { console.warn("  (앱 등록 정보를 고치지 못했습니다)", e.message); }
  forgetBuilt(arch);
  console.log(`  설치: ${target} ← ${version}`);
}
