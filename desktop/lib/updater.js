"use strict";
// ─────────────────────────────────────────────────────────────────────
// 윈도우 판 업데이트 — 새 판 설치 파일을 찾아 그 자리에 덮어 설치한다(v6.4.5 윈도우 전용 · 대표 요청: 아이콘 하나로 계속 쓰게)
//   · 찾는 곳: 구글 드라이브(드라이브 문자\내 드라이브 · My Drive) 맨 위와 그 안 클로드 최종본\항상예수께로(v6.22.5) · 다운로드 · 바탕화면 · tojesus 폴더 · 사람이 고른 폴더
//   · 찾는 이름: 항상예수께로-윈도우-<주.부.수정>-x64.exe — 지금 판보다 높은 것 가운데 가장 높은 것
//   · 설치: 임시 폴더로 복사(드라이브의 자리표시 파일이면 이때 받아진다) → 조용히(/S) 덮어 설치(--updated: 바로가기·작업 표시줄
//     고정을 그대로 둔다) → 끝나면 앱을 다시 켠다(--force-run). 앱은 설치 파일을 띄운 뒤 곧바로 끝난다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");

const NAME_RE = /^항상예수께로-윈도우-(\d+)\.(\d+)\.(\d+)-x64\.exe$/;

/** "6.4.0" → [6,4,0] · 아니면 null */
function parseVer(s) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(s || "").trim());
  return m ? [+m[1], +m[2], +m[3]] : null;
}
/** a > b 면 양수 */
function cmpVer(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
/** 파일 이름 → 판 · 아니면 null (맥에서 옮긴 이름은 자모가 쪼개져 있을 수 있어 NFC 로 견준다) */
function verOfName(name) {
  const m = NAME_RE.exec(String(name || "").normalize("NFC"));
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/** 찾아볼 폴더 — 있는 것만 */
// v6.22.5 — 최종본은 이제 드라이브 「클로드 최종본/항상예수께로/」에 둔다(2026-12-17 대표 규칙) — 맨 위와 함께 거기도 본다
const RELEASE_SUBDIR = path.join("클로드 최종본", "항상예수께로");

function updateDirs({ home = os.homedir(), downloads, desktop, tojesusDir, extra = [], driveLetters = "DEFGHIJKLMNOPQRSTUVWXYZ", driveRoots } = {}) {
  const out = [];
  const add = (p) => { if (p && !out.includes(p)) { try { if (fs.statSync(p).isDirectory()) out.push(p); } catch (e) { /* 없는 폴더 */ } } };
  for (const p of extra) add(p);
  // 구글 드라이브(데스크톱 앱) — 「내 드라이브」 맨 위와 그 안의 클로드 최종본/항상예수께로
  const roots = driveRoots || [...driveLetters].flatMap(L => ["내 드라이브", "My Drive"].map(n => `${L}:\\${n}`));
  for (const r of roots) { add(r); add(path.join(r, RELEASE_SUBDIR)); }
  add(downloads || path.join(home, "Downloads"));
  add(desktop || path.join(home, "Desktop"));
  if (tojesusDir) add(tojesusDir);
  return out;
}

/** dirs 바로 아래(하위 폴더는 보지 않는다)에서 current 보다 높은 설치 파일 가운데 가장 높은 것 · 없으면 null */
async function findUpdate(dirs, current) {
  const cur = parseVer(current); if (!cur) return null;
  let best = null;
  for (const d of dirs) {
    let names;
    try { names = await fsp.readdir(d); } catch (e) { continue; }
    for (const n of names) {
      const v = verOfName(n); if (!v || cmpVer(v, cur) <= 0) continue;
      if (best && cmpVer(v, best.ver) <= 0) continue;
      const abs = path.join(d, n);
      try { const st = await fsp.stat(abs); if (!st.isFile() || st.size < 10 * 1048576) continue; best = { ver: v, version: v.join("."), abs, dir: d, size: st.size }; }
      catch (e) { /* 읽지 못하는 파일 */ }
    }
  }
  return best;
}

/** 고른 파일 하나를 검사 — 이름 꼴·판·크기·실행 파일 머리(MZ) */
async function checkInstaller(abs, current) {
  const v = verOfName(path.basename(abs));
  if (!v) return { ok: false, why: "항상예수께로 윈도우 설치 파일 이름(항상예수께로-윈도우-x.y.z-x64.exe)이 아닙니다" };
  const cur = parseVer(current);
  if (cur && cmpVer(v, cur) <= 0) return { ok: false, why: `지금 판(${current})보다 높지 않습니다(${v.join(".")})`, version: v.join(".") };
  let st; try { st = await fsp.stat(abs); } catch (e) { return { ok: false, why: "파일을 열 수 없습니다" }; }
  if (st.size < 10 * 1048576) return { ok: false, why: "파일이 너무 작습니다(받다 끊긴 파일일 수 있습니다)" };
  return { ok: true, ver: v, version: v.join("."), abs, size: st.size };
}

/** 임시 폴더로 복사한 뒤 머리를 본다 — 드라이브 자리표시 파일은 이때 받아진다 */
async function stageInstaller(abs, tmpDir = os.tmpdir()) {
  const dst = path.join(tmpDir, "AlwaysToJesus-update-" + Date.now() + ".exe");
  await fsp.copyFile(abs, dst);
  const fh = await fsp.open(dst, "r");
  try {
    const buf = Buffer.alloc(2); await fh.read(buf, 0, 2, 0);
    if (buf.toString("latin1") !== "MZ") throw new Error("실행 파일이 아닙니다");
  } finally { await fh.close(); }
  return dst;
}

/** PowerShell 한 줄 — 관리자 확인 창을 띄워(RunAs) 설치 파일을 조용히 실행한다. 확인 창에서 [아니요]면 실패(1) */
function elevateCommand(exe) {
  const q = String(exe).replace(/'/g, "''");
  return `try { Start-Process -FilePath '${q}' -ArgumentList '/S','--updated','--force-run' -Verb RunAs -ErrorAction Stop; exit 0 } catch { exit 1 }`;
}
/**
 * 조용히 덮어 설치하고 끝나면 앱을 다시 켜게 띄운다. 설치 파일이 실제로 시작됐으면 true — 그때만 부른 쪽이 앱을 끝낸다.
 *   설치 파일은 모든 사용자(Program Files) 설치라 관리자 권한을 요구한다. 그냥 spawn 하면 윈도우가 확인 창 없이
 *   거절한다(EACCES — v6.4.5 에서 실제로 남, 「A JavaScript error occurred in the main process」). 확인 창을 띄우는
 *   ShellExecute(RunAs)로 — PowerShell Start-Process -Verb RunAs 가 그 길이다
 */
function launchInstaller(exe, run = spawn) {
  return new Promise((resolve) => {
    let child;
    try {
      child = run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", elevateCommand(exe)],
        { windowsHide: true, stdio: "ignore" });
    } catch (e) { resolve(false); return; }
    child.on("error", () => resolve(false));
    child.on("exit", (code) => resolve(code === 0));
  });
}

/** 지난 업데이트 때 임시 폴더에 복사해 둔 설치 파일을 치운다(설치가 아직 돌고 있을 수 있어 한 시간 넘은 것만) */
async function cleanupStaged(tmpDir = os.tmpdir(), now = Date.now()) {
  let names; try { names = await fsp.readdir(tmpDir); } catch (e) { return 0; }
  let n = 0;
  for (const name of names) {
    if (!/^AlwaysToJesus-update-\d+\.exe$/.test(name)) continue;
    const p = path.join(tmpDir, name);
    try { const st = await fsp.stat(p); if (now - st.mtimeMs > 3600e3) { await fsp.unlink(p); n++; } } catch (e) { /* 쓰는 중이거나 이미 없음 */ }
  }
  return n;
}

module.exports = { parseVer, cmpVer, verOfName, updateDirs, findUpdate, checkInstaller, stageInstaller, launchInstaller, elevateCommand, cleanupStaged, NAME_RE };
