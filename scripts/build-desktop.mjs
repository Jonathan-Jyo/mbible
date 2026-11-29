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
}
