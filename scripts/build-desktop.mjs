#!/usr/bin/env node
// ============================================================================
// build-desktop.mjs — 항상예수께로 맥(데스크톱) 판 dmg 만들기 (v5.37.0~)
// ----------------------------------------------------------------------------
// 사용: node scripts/build-desktop.mjs [arm64|x64]   (없으면 둘 다)
//   ① scripts/sync-www.sh 로 www/ 를 새로 만든다(안드로이드와 같은 웹 자산)
//   ② desktop/www 를 그것으로 새로 채운다
//   ③ js/version.js 의 정식 판 번호(name)를 읽어 electron-builder 에 넘긴다 — 숫자를 다른 데 적지 않는다
//   ④ electron-builder 로 dmg(임시 서명) → ⑤ 산출물DMG/ 로 옮기고 크기를 찍는다
// 윈도우 판 때는 ④ 의 --mac dmg 를 --win nsis 로 — 나머지는 그대로 쓰이게 node 로 짰다(docs/윈도우로-옮기기.md)
// ============================================================================
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DESK = path.join(ROOT, "desktop");
const OUT = path.join(ROOT, "산출물DMG");
const ARCHS = ["arm64", "x64"];

const arg = process.argv[2];
if (arg && !ARCHS.includes(arg)) { console.error(`판 종류는 ${ARCHS.join(" · ")} 중 하나입니다: ${arg}`); process.exit(1); }
const archs = arg ? [arg] : ARCHS;

const verSrc = fs.readFileSync(path.join(ROOT, "js", "version.js"), "utf8");
const m = /name:\s*"(\d+\.\d+\.\d+)"/.exec(verSrc);
if (!m) { console.error("js/version.js 에서 정식 판 번호(name)를 읽지 못했습니다"); process.exit(1); }
const version = m[1];

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });

console.log(`▶ 맥 판 ${version} — ${archs.join(" · ")}`);
run("bash", ["scripts/sync-www.sh"], ROOT);
fs.rmSync(path.join(DESK, "www"), { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "www"), path.join(DESK, "www"), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

for (const arch of archs) {
  console.log(`▶ dmg 만들기 — ${arch}`);
  run("npx", ["electron-builder", "--mac", "dmg", `--${arch}`, "--publish", "never",
    `-c.extraMetadata.version=${version}`], DESK);
  const name = `항상예수께로-맥-${version}-${arch}.dmg`;   // dmg 파일 이름은 한글이어도 된다(앱 안 이름만 영문 — desktop/test/build-config.test.mjs)
  const src = path.join(DESK, "dist", name);
  if (!fs.existsSync(src)) { console.error(`만든 dmg 를 찾지 못했습니다: ${src}`); process.exit(1); }
  const dst = path.join(OUT, name);
  fs.copyFileSync(src, dst);
  console.log(`  ${name}  ${(fs.statSync(dst).size / 1048576).toFixed(0)}MB → 산출물DMG/`);
  if (arch === process.arch && process.platform === "darwin") installHere(arch);
  else forgetBuilt(arch);
}

// (함수로 둔다 — 위의 빌드 고리가 이 줄보다 먼저 돈다)
function lsreg() { return "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"; }
function builtApp(arch) { return path.join(DESK, "dist", arch === "arm64" ? "mac-arm64" : "mac", "AlwaysToJesus.app"); }
// 작업용 빌드는 맥이 앱으로 기억하지 않게 — 「다음으로 열기」·Spotlight 가 그것을 열지 않도록
function forgetBuilt(arch) {
  if (process.platform !== "darwin") return;
  try { execFileSync(lsreg(), ["-u", builtApp(arch)]); } catch (e) { /* 등록돼 있지 않았다 */ }
}

// 이 맥에 깔린 앱을 그 자리에서 새 판으로(맥 앱 공통 규칙 — 설치된 앱은 /Applications/AlwaysToJesus.app 하나).
//   앱 폴더를 옮기거나 지우지 않고 안을 덮어쓴다 — 독에 고정한 아이콘이 그대로 새 판을 연다.
//   작업용 빌드(dist/…app)는 맥이 앱으로 기억하지 않게 등록을 지운다 — 열리는 앱은 하나뿐이게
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
