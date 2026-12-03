"use strict";
// ─────────────────────────────────────────────────────────────────────
// 항상예수께로 맥·데스크톱 판 — Electron 본체
//   · 화면은 app://local/ 로 싣는다(lib/app-protocol.js — www 와 /_tojesus_/ 흘려 주기)
//   · 주 창 하나 + 보이지 않는 재생 창 하나(player.html — 안드로이드 PlayerHost 와 같은 몫)
//   · 웹이 부르는 「네이티브」 손발은 IPC 로 받는다 — tj:* (TojesusFolder) · ht:* (HymnTree) · bg:* · app:exit
//   설계: docs/superpowers/specs/2026-11-30-desktop-mac-design.md
// ─────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, protocol, ipcMain, dialog, Menu, shell, screen } = require("electron");
const { initialBounds, MIN_W, MIN_H } = require("./lib/window-state.js");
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
// 개발 실행(npx electron .)은 설치본과 다른 폴더에 — 같은 이름(package.json name)이라 같은 폴더를 써서,
// 시험이 대표 기록(형광펜·기도·찬양)과 한 저장소를 나눠 썼다(2026-11-30 찾음)
else if (!app.isPackaged) app.setPath("userData", path.join(app.getPath("appData"), app.getName() + "-dev"));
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

let mainWin = null, engineWin = null, tj = null, ht = null, store = null;
const WIN_KEY = "window";            // 주 창의 크기·자리 기억 { x, y, width, height, maximized }
const relay = createRelay((js) => {
  if (engineWin && !engineWin.isDestroyed()) engineWin.webContents.executeJavaScript(js).catch(e => console.error("[desktop] 엔진 명령 실패", e));
});

function wireIpc() {
  const TJ_METHODS = ["status", "findDefault", "forget", "scan", "ensureDirs", "allFilesStatus", "requestAllFiles",
    "openRead", "readNext", "closeRead", "praiseWriteBegin", "praiseWriteChunk", "praiseWriteEnd", "praiseWriteAbort",
    "pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart"];
  // 둘째 인자 = 부른 화면 — 그 화면이 바뀌거나 닫히면 열어 둔 조각 읽기·쓰기를 닫는다(releaseOwner)
  for (const m of TJ_METHODS) ipcMain.handle("tj:" + m, (e, o) => tj[m](o || {}, e.sender.id));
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
  ipcMain.handle("bg:engine", (_e, json) => { relay.command(String(json)); return {}; });   // JSON 이 아니면 relay 가 던진다 → 화면은 거절을 받는다
  ipcMain.on("bg:ready", () => relay.ready());
  ipcMain.on("bg:state", (_e, json) => {
    let st; try { st = JSON.parse(json); } catch (e) { return; }
    for (const w of BrowserWindow.getAllWindows()) if (w !== engineWin && !w.isDestroyed()) w.webContents.send("bg:state", st);
  });
  ipcMain.handle("app:exit", () => { setImmediate(() => app.quit()); return {}; });
}

let quitting = false;
app.on("before-quit", () => { quitting = true; });

function createEngine() {
  const win = new BrowserWindow({
    show: false, width: 200, height: 200,
    webPreferences: { preload: path.join(__dirname, "preload-engine.js"), backgroundThrottling: false }
  });
  engineWin = win;
  win.webContents.on("did-start-loading", () => relay.reset());
  // 숨은 재생 창이 죽으면(렌더러가 꺼짐) 새로 띄운다 — 화면들에는 「멈춤」을 알려 재생 중으로 굳지 않게(최종 검토 M-3)
  win.webContents.on("render-process-gone", (_e, details) => {
    console.error("[desktop] 숨은 재생 창이 꺼졌습니다 — 다시 띄웁니다", details && details.reason);
    relay.reset();
    if (engineWin === win) engineWin = null;
    for (const w of BrowserWindow.getAllWindows()) if (w !== win && !w.isDestroyed()) w.webContents.send("bg:state", { ev: "stop", paused: true });
    if (!win.isDestroyed()) win.destroy();
    if (!quitting) setTimeout(() => { if (!quitting && !engineWin) createEngine(); }, 500);
  });
  win.loadURL(ENGINE);
}

// 화면들의 쓸 수 있는 넓이 — 주 화면이 맨 앞
function workAreas() {
  const primary = screen.getPrimaryDisplay();
  return [primary, ...screen.getAllDisplays().filter(d => d.id !== primary.id)].map(d => d.workArea);
}

// 창 크기·자리를 기억한다 — 끌거나 늘이는 동안은 잠깐 기다렸다가 한 번만 적는다
function rememberWindow(win) {
  let t = 0;
  const save = () => {
    if (win.isDestroyed() || win.isFullScreen() || win.isMinimized()) return;
    const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    store.set(WIN_KEY, { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() });
  };
  const later = () => { clearTimeout(t); t = setTimeout(save, 500); };
  win.on("resize", later); win.on("move", later);
  win.on("maximize", save); win.on("unmaximize", save);
  win.on("close", () => { clearTimeout(t); save(); });
}

// 판 번호는 js/version.js 한 곳에서 — 묶을 때 그대로 www 에 들어간다
const APP_VER = (() => {
  try { return (/name:\s*"(\d+\.\d+\.\d+)"/.exec(fs.readFileSync(path.join(WWW, "js", "version.js"), "utf8")) || [])[1] || ""; }
  catch (e) { return ""; }
})();
function winTitle(page) {
  const base = page && page !== "항상예수께로" ? `항상예수께로 · ${page}` : "항상예수께로";
  return APP_VER ? `${base} v${APP_VER}` : base;
}

function createMain() {
  const saved = store.get(WIN_KEY);
  const b = initialBounds(saved, workAreas());   // 처음엔 세로로 긴 창, 그 뒤로는 지난번 그대로
  mainWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: MIN_W, minHeight: MIN_H, show: !SMOKE && !E2E,
    title: winTitle(""), backgroundColor: "#ffffff",
    webPreferences: { preload: path.join(__dirname, "preload-app.js") }
  });
  // 창 제목에 판 번호(v5.42.1, 맥 앱 공통 규칙) — 화면 제목 뒤에 「v5.42.1」
  mainWin.on("page-title-updated", (e, t) => { e.preventDefault(); mainWin.setTitle(winTitle(t)); });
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
  // 화면을 옮기거나 다시 읽으면 그 화면이 열어 둔 tojesus 조각 읽기·쓰기를 닫는다(최종 검토 M-4)
  const wcId = mainWin.webContents.id;
  const release = () => { tj.releaseOwner(wcId).catch(e => console.error("[desktop] 손잡이를 닫지 못했습니다", e)); };
  mainWin.webContents.on("did-start-navigation", (d) => {
    const det = d && typeof d === "object" && "isMainFrame" in d ? d : null;   // Electron 판마다 모양이 다르다
    if (!det || (det.isMainFrame && !det.isSameDocument)) release();
  });
  mainWin.webContents.on("destroyed", release);
  mainWin.on("closed", () => {
    mainWin = null;
    if (engineWin && !engineWin.isDestroyed()) engineWin.destroy();
    app.quit();
  });
  if (saved && saved.maximized && !SMOKE && !E2E) mainWin.maximize();
  if (!SMOKE) rememberWindow(mainWin);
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
  const userData = app.getPath("userData");
  const bounds = mainWin.getBounds();
  if (!store.get(WIN_KEY) && !(bounds.height > bounds.width)) errors.push("첫 창이 세로로 길지 않다: " + JSON.stringify(bounds));
  // 개발 실행(설치본이 아닌 것)은 설치본과 다른 저장 폴더를 써야 한다 — 같은 폴더를 쓰면 대표 기록을 건드린다
  if (!app.isPackaged && !process.env.DESKTOP_USER_DATA && !/-dev$/.test(userData)) errors.push("개발 실행이 설치본 저장 폴더를 쓴다: " + userData);
  const ok = main[1] && main[2] === "electron" && main[3] === "undefined" && main[4] && eng[0] === "object" && eng[1] === "function" && !errors.length;
  process.stdout.write(JSON.stringify({ ok, main, engine: eng, errors, userData, bounds }) + "\n");
  app.exit(ok ? 0 : 1);
}

app.whenReady().then(() => {
  store = createStore(path.join(app.getPath("userData"), "desktop-settings.json"));
  tj = createTojesus({ store, candidates });
  ht = createHymnTree({ store, tojesusDir: () => tj.dir() });
  protocol.handle("app", (req) => handle(req, { wwwDir: WWW, tojesusDir: () => tj.dir() }));
  wireIpc();
  buildMenu();
  createEngine();
  createMain();
  if (SMOKE) smoke().catch(e => { console.error(e); app.exit(1); });
  if (E2E) mainWin.webContents.once("did-finish-load", () => {
    // 설치본에는 test/ 가 없다 — 꺼지지 말고 까닭을 알리고 끝낸다(최종 검토 M-6)
    let run;
    try { run = require("./test/e2e-" + ({ rereg: "rereg", backup: "backup", restorefile: "restorefile", window: "window", cmthl: "cmthl", engine: "engine", cmtref: "cmtref", device: "device" }[process.env.DESKTOP_E2E_CASE] || "listen") + ".js"); }
    catch (e) { process.stdout.write(JSON.stringify({ ok: false, error: "이 판에는 실물 시험이 들어 있지 않습니다(개발 실행에서 돌리세요)" }) + "\n"); return app.exit(1); }
    run({ app, mainWin, engineWin, getEngine: () => engineWin, tj, dir: process.env.DESKTOP_E2E_TJ });
  });
});

app.on("window-all-closed", () => app.quit());
