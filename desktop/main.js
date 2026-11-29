"use strict";
// ─────────────────────────────────────────────────────────────────────
// 항상예수께로 맥·데스크톱 판 — Electron 본체
//   · 화면은 app://local/ 로 싣는다(lib/app-protocol.js — www 와 /_tojesus_/ 흘려 주기)
//   · 주 창 하나 + 보이지 않는 재생 창 하나(player.html — 안드로이드 PlayerHost 와 같은 몫)
//   · 웹이 부르는 「네이티브」 손발은 IPC 로 받는다 — tj:* (TojesusFolder) · ht:* (HymnTree) · bg:* · app:exit
//   설계: docs/superpowers/specs/2026-11-30-desktop-mac-design.md
// ─────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, protocol, ipcMain, dialog, Menu, shell } = require("electron");
const { linkTarget } = require("./lib/links.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { handle } = require("./lib/app-protocol.js");
const { createTojesus } = require("./lib/tojesus.js");
const { createHymnTree } = require("./lib/hymn-tree.js");
const { createRelay } = require("./lib/engine-relay.js");

const SMOKE = process.argv.includes("--smoke");
const E2E = process.argv.includes("--e2e");
// 시험 때 대표 기억(설정·저장소)을 건드리지 않게 따로 쓰는 자리
if (process.env.DESKTOP_USER_DATA) app.setPath("userData", process.env.DESKTOP_USER_DATA);
const START = "app://local/index.html";
const ENGINE = "app://local/player.html";
const WWW = path.join(__dirname, "www");

// 서비스 워커는 허락하지 않는다 — 화면들의 sw.js 등록이 조용히 실패해 /_tojesus_/ 를 건드릴 일이 없다
protocol.registerSchemesAsPrivileged([{
  scheme: "app",
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
}]);

// ── 기억(설정 파일) ──
function createStore(file) {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { data = {}; }
  return {
    get: (k) => data[k],
    set: (k, v) => {
      if (v == null) delete data[k]; else data[k] = v;
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
      catch (e) { console.error("[desktop] 설정을 저장하지 못했습니다", e); }
    }
  };
}

// tojesus 를 찾아볼 자리 — 홈 · 다운로드 · 문서 · 바탕화면 · 구글 드라이브(맥) 맨 위
function candidates() {
  const home = os.homedir();
  const out = [home, "Downloads", "Documents", "Desktop"].map(d => (d === home ? d : path.join(home, d)));
  const cloud = path.join(home, "Library", "CloudStorage");
  try {
    for (const d of fs.readdirSync(cloud)) {
      if (!d.startsWith("GoogleDrive-")) continue;
      for (const sub of fs.readdirSync(path.join(cloud, d))) out.push(path.join(cloud, d, sub));
    }
  } catch (e) { /* 구글 드라이브가 없다 */ }
  return out;
}

let mainWin = null, engineWin = null, tj = null, ht = null;
const relay = createRelay((js) => {
  if (engineWin && !engineWin.isDestroyed()) engineWin.webContents.executeJavaScript(js).catch(e => console.error("[desktop] 엔진 명령 실패", e));
});

function wireIpc() {
  const TJ_METHODS = ["status", "findDefault", "forget", "scan", "ensureDirs", "allFilesStatus", "requestAllFiles",
    "openRead", "readNext", "closeRead", "praiseWriteBegin", "praiseWriteChunk", "praiseWriteEnd", "praiseWriteAbort",
    "pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart"];
  for (const m of TJ_METHODS) ipcMain.handle("tj:" + m, (_e, o) => tj[m](o || {}));
  ipcMain.handle("tj:pick", async () => {
    const r = await dialog.showOpenDialog(mainWin, {
      title: "tojesus 폴더 고르기", buttonLabel: "이 폴더로",
      message: "tojesus 폴더를 고르세요. 그 위 폴더를 고르면 안에서 찾거나 만듭니다.",
      properties: ["openDirectory", "createDirectory"]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    return tj.link(r.filePaths[0]);
  });
  for (const m of ["adopt", "saved", "forget", "list", "uri", "pick", "read", "openRead", "readNext", "closeRead"]) {
    ipcMain.handle("ht:" + m, (_e, o) => ht[m](o || {}));
  }
  ipcMain.handle("bg:engine", (_e, json) => { relay.command(String(json)); return {}; });
  ipcMain.on("bg:ready", () => relay.ready());
  ipcMain.on("bg:state", (_e, json) => {
    let st; try { st = JSON.parse(json); } catch (e) { return; }
    for (const w of BrowserWindow.getAllWindows()) if (w !== engineWin && !w.isDestroyed()) w.webContents.send("bg:state", st);
  });
  ipcMain.handle("app:exit", () => { setImmediate(() => app.quit()); return {}; });
}

function createEngine() {
  engineWin = new BrowserWindow({
    show: false, width: 200, height: 200,
    webPreferences: { preload: path.join(__dirname, "preload-engine.js"), backgroundThrottling: false }
  });
  engineWin.webContents.on("did-start-loading", () => relay.reset());
  engineWin.loadURL(ENGINE);
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 1200, height: 860, minWidth: 900, minHeight: 640, show: !SMOKE && !E2E,
    title: "항상예수께로", backgroundColor: "#ffffff",
    webPreferences: { preload: path.join(__dirname, "preload-app.js") }
  });
  // 바깥 주소(유튜브·화잇 원문·메일)는 맥의 기본 브라우저로 — 앱 창으로 열면 메뉴도 뒤로 가기도 없다
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (linkTarget(url) === "external") shell.openExternal(url).catch(e => console.error("[desktop] 바깥 주소를 열지 못했습니다", e));
    return { action: "deny" };
  });
  mainWin.webContents.on("will-navigate", (e, url) => {
    const t = linkTarget(url);
    if (t === "app") return;
    e.preventDefault();
    if (t === "external") shell.openExternal(url).catch(err => console.error("[desktop] 바깥 주소를 열지 못했습니다", err));
  });
  mainWin.on("closed", () => {
    mainWin = null;
    if (engineWin && !engineWin.isDestroyed()) engineWin.destroy();
    app.quit();
  });
  mainWin.loadURL(START);
}

function buildMenu() {
  const template = [
    { label: app.name, submenu: [{ role: "about", label: "항상예수께로에 대하여" }, { type: "separator" }, { role: "quit", label: "항상예수께로 끝내기" }] },
    { label: "편집", submenu: [{ role: "undo", label: "실행 취소" }, { role: "redo", label: "다시 실행" }, { type: "separator" },
      { role: "cut", label: "잘라내기" }, { role: "copy", label: "복사" }, { role: "paste", label: "붙여넣기" }, { role: "selectAll", label: "전체 선택" }] },
    { label: "보기", submenu: [{ role: "reload", label: "다시 읽기" }, { role: "resetZoom", label: "실제 크기" },
      { role: "zoomIn", label: "확대" }, { role: "zoomOut", label: "축소" }, { type: "separator" }, { role: "togglefullscreen", label: "전체 화면" },
      { role: "toggleDevTools", label: "개발자 도구", accelerator: "Alt+CommandOrControl+I", visible: false }] },
    { label: "창", submenu: [{ role: "minimize", label: "최소화" }, { role: "close", label: "닫기" }] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── 연기 시험(--smoke): 두 창이 제 모양으로 떴는지 보고 끝낸다 ──
async function smoke() {
  const waitLoad = (w) => new Promise(res => { if (!w.webContents.isLoading()) res(); else w.webContents.once("did-finish-load", res); });
  await Promise.all([waitLoad(mainWin), waitLoad(engineWin)]);
  await new Promise(r => setTimeout(r, 1500));
  const main = await mainWin.webContents.executeJavaScript(
    "[document.title, !!window.Capacitor, window.Capacitor && Capacitor.getPlatform(), typeof window.NativeEngine, !!window.DESKTOP_EDITION," +
    " (document.querySelector('[data-app-ver]')||{}).textContent || '']");
  const eng = await engineWin.webContents.executeJavaScript("[typeof window.NativeEngine, typeof window.__engineCmd]");
  // 화면마다 열어 보고 붉은 오류(console error · 잡히지 않은 예외)를 모은다
  const errors = [];
  mainWin.webContents.on("console-message", (e) => {
    const lv = e.level != null ? e.level : e;   // Electron 판마다 모양이 다르다
    if (lv === "error" || lv === 3) errors.push(`${mainWin.webContents.getURL().split("/").pop()}: ${e.message || ""}`);
  });
  for (const page of ["index.html", "reader.html", "key.html", "pray.html", "praise.html", "share.html", "journal.html", "listen.html", "diag.html"]) {
    await mainWin.loadURL("app://local/" + page).catch(err => errors.push(page + ": 열지 못함 " + err.message));
    await new Promise(r => setTimeout(r, 1500));
    // 맥에 없는 단추는 감춰져 있어야 한다(⏰ 찬양 알람)
    if (page === "praise.html" && !(await mainWin.webContents.executeJavaScript("document.getElementById('alarm-btn').hidden"))) errors.push("praise.html: ⏰ 단추가 보인다");
  }
  if (process.env.SMOKE_SELFTEST) await mainWin.webContents.executeJavaScript("console.error('자기 시험'); setTimeout(() => { throw new Error('잡히지 않은 예외'); }, 0)").then(() => new Promise(r => setTimeout(r, 500)));   // 오류를 잡는지 시험
  const ok = main[1] && main[2] === "electron" && main[3] === "undefined" && main[4] && eng[0] === "object" && eng[1] === "function" && !errors.length;
  process.stdout.write(JSON.stringify({ ok, main, engine: eng, errors }) + "\n");
  app.exit(ok ? 0 : 1);
}

app.whenReady().then(() => {
  const store = createStore(path.join(app.getPath("userData"), "desktop-settings.json"));
  tj = createTojesus({ store, candidates });
  ht = createHymnTree({ store, tojesusDir: () => tj.dir() });
  protocol.handle("app", (req) => handle(req, { wwwDir: WWW, tojesusDir: () => tj.dir() }));
  wireIpc();
  buildMenu();
  createEngine();
  createMain();
  if (SMOKE) smoke().catch(e => { console.error(e); app.exit(1); });
  if (E2E) mainWin.webContents.once("did-finish-load", () =>
    require("./test/e2e-" + ({ rereg: "rereg", backup: "backup" }[process.env.DESKTOP_E2E_CASE] || "listen") + ".js")({ app, mainWin, tj, dir: process.env.DESKTOP_E2E_TJ }));
});

app.on("window-all-closed", () => app.quit());
