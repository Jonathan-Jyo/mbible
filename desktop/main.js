"use strict";
// ─────────────────────────────────────────────────────────────────────
// 항상예수께로 맥·데스크톱 판 — Electron 본체
//   · 화면은 app://local/ 로 싣는다(lib/app-protocol.js — www 와 /_tojesus_/ 흘려 주기)
//   · 주 창 하나 + 보이지 않는 재생 창 하나(player.html — 안드로이드 PlayerHost 와 같은 몫)
//   · 웹이 부르는 「네이티브」 손발은 IPC 로 받는다 — tj:* (TojesusFolder) · ht:* (HymnTree) · bg:* · app:exit
//   설계: docs/superpowers/specs/2026-11-30-desktop-mac-design.md
// ─────────────────────────────────────────────────────────────────────
const { app, BrowserWindow, protocol, ipcMain, dialog, Menu, shell, screen, session, Tray, nativeImage } = require("electron");
const { initialBounds, MIN_W, MIN_H } = require("./lib/window-state.js");
const { linkTarget } = require("./lib/links.js");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { handle } = require("./lib/app-protocol.js");
const { createTojesus } = require("./lib/tojesus.js");
const { createHymnTree } = require("./lib/hymn-tree.js");
const { createRelay } = require("./lib/engine-relay.js");
const updater = require("./lib/updater.js");
const updateSign = require("./lib/update-sign.js");      // 설치 파일 서명 확인(v6.14.0)
const UPDATE_KEYS = require("./lib/update-pubkey.js");

app.commandLine.appendSwitch("enable-features", "StorageAccessAPI");

const SMOKE = process.argv.includes("--smoke");
const E2E = process.argv.includes("--e2e");
// 시험 때 대표 기억(설정·저장소)을 건드리지 않게 따로 쓰는 자리
if (process.env.DESKTOP_USER_DATA) app.setPath("userData", process.env.DESKTOP_USER_DATA);
// 개발 실행(npx electron .)은 설치본과 다른 폴더에 — 같은 이름(package.json name)이라 같은 폴더를 써서,
// 시험이 대표 기록(형광펜·기도·찬양)과 한 저장소를 나눠 썼다(2026-11-30 찾음)
else if (!app.isPackaged) app.setPath("userData", path.join(app.getPath("appData"), app.getName() + "-dev"));
// 하나만 띄운다 — ✕ 는 트레이로 숨기므로 아이콘을 또 누르기 쉽다. 둘째가 뜨면 같은 저장소(IndexedDB·localStorage)를
// 첫째가 잠그고 있어 둘째에는 기록이 텅 빈 것처럼 보이고(처음 안내문이 뜬다) 자료 들이기는 Internal error 가 난다(2026-12-07 재현).
// 둘째는 곧바로 끝나고 첫째 창을 앞으로 가져온다. 저장 폴더(userData)를 정한 뒤에 잠가야 폴더마다 따로 잠긴다
const SINGLE = SMOKE || E2E || app.requestSingleInstanceLock();
if (!SINGLE) app.quit();
app.on("second-instance", () => {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show(); mainWin.focus();
});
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

// tojesus 를 찾아볼 자리 — 홈 · 다운로드 · 문서 · 바탕화면 · 구글 드라이브(맥) · OneDrive·드라이브 문자(윈도우)
function candidates() {
  // 실물 시험(--e2e)은 시험용 tojesus 의 바로 위 폴더만 본다 — 시험 폴더가 비었다고 재등록이 다시 찾을 때
  //   대표의 진짜 ~/tojesus 를 잡아 파일을 건드리면 안 된다(2026-12-10 A1 시험에서 실제로 일어나 되돌림)
  if (E2E) return process.env.DESKTOP_E2E_TJ ? [path.dirname(path.resolve(process.env.DESKTOP_E2E_TJ))] : [];
  const home = os.homedir();
  const out = [home, "Downloads", "Documents", "Desktop"].map(d => (d === home ? d : path.join(home, d)));
  if (process.platform === "win32") {
    // OneDrive
    const od = process.env.OneDrive || path.join(home, "OneDrive");
    try { if (fs.statSync(od).isDirectory()) out.push(od); } catch (e) { /* OneDrive 없음 */ }
    // Google Drive — 마운트 드라이브 문자 찾기
    for (const letter of "DEFGHIJKLMNOPQRSTUVWXYZ") {
      const root = letter + ":\\";
      try { if (fs.statSync(root).isDirectory()) out.push(root); } catch (e) { /* 없는 드라이브 */ }
    }
  } else {
    // 맥 — 구글 드라이브(CloudStorage)
    const cloud = path.join(home, "Library", "CloudStorage");
    try {
      for (const d of fs.readdirSync(cloud)) {
        if (!d.startsWith("GoogleDrive-")) continue;
        for (const sub of fs.readdirSync(path.join(cloud, d))) out.push(path.join(cloud, d, sub));
      }
    } catch (e) { /* 구글 드라이브가 없다 */ }
  }
  return out;
}

let mainWin = null, engineWin = null, tj = null, ht = null, store = null, tray = null;
const picked = new Map();            // 「자료 넣기」에서 고른 PDF·epub — 표 → 절대 경로(app://local/_pick_/<표>)
const WIN_KEY = "window";            // 주 창의 크기·자리 기억 { x, y, width, height, maximized }
const relay = createRelay((js) => {
  if (engineWin && !engineWin.isDestroyed()) engineWin.webContents.executeJavaScript(js).catch(e => console.error("[desktop] 엔진 명령 실패", e));
});

function wireIpc() {
  const TJ_METHODS = ["status", "findDefault", "forget", "scan", "ensureDirs", "allFilesStatus", "requestAllFiles",
    "openRead", "readNext", "closeRead", "addFileLinks", "removeFileLink", "listFileLinks",
    "addFolderLink", "removeFolderLink", "listFolderLinks",
    "praiseWriteBegin", "praiseWriteChunk", "praiseWriteEnd", "praiseWriteAbort",
    "pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart", "moveFile", "renameFile", "renameDir", "dropEmptyDir"];
  // 둘째 인자 = 부른 화면 — 그 화면이 바뀌거나 닫히면 열어 둔 조각 읽기·쓰기를 닫는다(releaseOwner)
  for (const m of TJ_METHODS) ipcMain.handle("tj:" + m, (e, o) => tj[m](o || {}, e.sender.id));
  ipcMain.handle("tj:pick", async () => {
    if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
    const r = await dialog.showOpenDialog(mainWin, {
      title: "tojesus 폴더 고르기", buttonLabel: "이 폴더로",
      message: "tojesus 폴더를 고르세요. 그 위 폴더를 고르면 안에서 찾거나 만듭니다.",
      properties: ["openDirectory", "createDirectory"]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    return tj.link(r.filePaths[0]);
  });
  ipcMain.handle("tj:pickFiles", async () => {
    if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
    const r = await dialog.showOpenDialog(mainWin, {
      title: "자료 파일 위치 등록", buttonLabel: "등록",
      properties: ["openFile", "multiSelections"],
      filters: [
        { name: "성경 자료", extensions: ["bdb", "sdb", "cdb", "dct", "hdb", "cmp", "wdb", "rdb", "epub", "pdf"] },
        { name: "모든 파일", extensions: ["*"] }
      ]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    return tj.addFileLinks({ paths: r.filePaths });
  });
  ipcMain.handle("tj:pickFolderLink", async (_e, o) => {
    const target = (o && o.target) || "";
    const labels = { bethlehem: "성경(베들레헴)", a_bible: "오디오 성경", e_books: "화잇저서·참고도서",
      a_books: "오디오북", mr_hymnal: "반주용 찬미가", praise: "찬양 앨범",
      a_sermon: "오디오 설교", attach: "기록 첨부" };
    const label = labels[target] || target;
    if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
    const r = await dialog.showOpenDialog(mainWin, {
      title: `${label} 폴더 연결`, buttonLabel: "이 폴더로",
      message: `${label} 구역에 연결할 폴더를 고르세요.`,
      properties: ["openDirectory"]
    });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    return tj.addFolderLink({ abs: r.filePaths[0], target });
  });
  // 파일 › tojesus로 자료 넣기 — 고르기(파일 여럿 · 폴더) → 화면이 행선지를 정해 → 복사
  ipcMain.handle("tj:importPick", async (_e, o) => {
    const folder = o && o.mode === "folder";
    if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
    const r = await dialog.showOpenDialog(mainWin, folder
      ? { title: "tojesus에 넣을 폴더 고르기", buttonLabel: "이 폴더로", properties: ["openDirectory"] }
      : { title: "tojesus에 넣을 파일 고르기", buttonLabel: "고르기", properties: ["openFile", "multiSelections"],
          filters: [
            { name: "성경 자료·책·음원", extensions: ["bdb", "sdb", "cdb", "dct", "hdb", "cmp", "wdb", "rdb", "epub", "pdf", "json", "zip", "mp3", "m4a", "m4b", "aac", "ogg", "opus", "wav", "flac"] },
            { name: "모든 파일", extensions: ["*"] }
          ] });
    if (r.canceled || !r.filePaths.length) return { ok: false };
    const got = folder ? await tj.importWalk(r.filePaths[0]) : await tj.importFiles(r.filePaths);
    // 참고도서 후보(PDF·epub)에는 읽기 주소를 단다 — 화면이 판정할 때 그 파일만 조각으로 읽는다(app://local/_pick_/…)
    for (const f of got.files) {
      if (!/\.(pdf|epub)$/i.test(f.abs)) continue;
      const tok = require("node:crypto").randomBytes(12).toString("hex");
      picked.set(tok, f.abs);
      f.url = `app://local/_pick_/${tok}/${encodeURIComponent(path.basename(f.abs))}`;
    }
    return { ok: true, ...got };
  });
  ipcMain.handle("tj:importCopy", (e, o) => tj.importCopy(o || {}, (p) => { if (!e.sender.isDestroyed()) e.sender.send("tj:importProgress", p); }));
  ipcMain.handle("tj:importStop", () => tj.importStop());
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
  ipcMain.on("app:features", (_e, f) => {
    const next = { org: !!(f && f.org), dict: !!(f && f.dict) };
    if (next.org === _menuFeat.org && next.dict === _menuFeat.dict) return;
    _menuFeat = next;
    buildMenu();
  });
  ipcMain.on("app:progress", (_e, ratio) => {
    if (mainWin && !mainWin.isDestroyed()) mainWin.setProgressBar(ratio < 0 ? -1 : ratio);
  });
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
  mainWin.on("close", (e) => {
    if (process.platform === "win32" && !quitting) {
      e.preventDefault();
      mainWin.hide();
      if (!store.get("trayNotified")) {
        tray && tray.displayBalloon({ title: "항상예수께로", content: "트레이에서 계속 실행됩니다" });
        store.set("trayNotified", true);
      }
      return;
    }
  });
  mainWin.on("closed", () => {
    mainWin = null;
    if (engineWin && !engineWin.isDestroyed()) engineWin.destroy();
    app.quit();
  });
  mainWin.on("focus", refreshMenu);                        // tojesus 를 바꾸거나 help.html 을 넣고 돌아오면
  mainWin.webContents.on("did-finish-load", refreshMenu);  // 재등록·연결 뒤 화면을 다시 읽을 때
  if (saved && saved.maximized && !SMOKE && !E2E) mainWin.maximize();
  if (!SMOKE) rememberWindow(mainWin);
  mainWin.loadURL(START);
}

// 메뉴에서 화면을 옮긴다(첫화면 설정 탭 · 자료 넣기 · 도움말 등)
function goPage(page) {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.show(); mainWin.focus();
  mainWin.loadURL("app://local/" + page).catch(e => console.error("[desktop] 화면을 열지 못했습니다", page, e));
}
// 성경 읽기 화면에서만 되는 명령(콘코던스·역본대조·창 설정) — 다른 화면이면 성경 읽기로 옮긴 뒤 보낸다
function onReader(ch) {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.show(); mainWin.focus();
  const wc = mainWin.webContents;
  if (/\/reader\.html(\?|#|$)/.test(wc.getURL())) { wc.send(ch); return; }
  wc.once("did-finish-load", () => setTimeout(() => { if (!wc.isDestroyed()) wc.send(ch); }, 900));   // desktop-panels.js 가 늦게 실린다
  mainWin.loadURL("app://local/reader.html").catch(e => console.error("[desktop] 성경 읽기를 열지 못했습니다", e));
}
function openTojesusFolder() {
  const d = tj && tj.dir();
  if (d) { shell.openPath(d).then(err => { if (err) dialog.showErrorBox("tojesus 폴더", err); }); return; }
  dialog.showMessageBox(mainWin, { type: "info", title: "tojesus 폴더", message: "tojesus 폴더가 아직 연결되어 있지 않습니다.",
    detail: "파일 › 파일관리(tojesus 자료 폴더)에서 연결하세요.", buttons: ["파일관리 열기", "닫기"], defaultId: 0, cancelId: 1 })
    .then(r => { if (r.response === 0) goPage("index.html?set=file"); });
}
function showAbout() {
  const r = dialog.showMessageBox(mainWin, {
    type: "info", title: "항상예수께로 정보",
    message: `항상예수께로 v${APP_VER || "?"}`,
    detail: `${process.platform === "darwin" ? "맥" : "윈도우"} 데스크톱 판\n\n만든 이  Jonathan Jyo\n문의  imotungi@gmail.com\n\n` +
      `Electron ${process.versions.electron} · Chrome ${process.versions.chrome}\n앱 데이터 폴더  ${app.getPath("userData")}`,
    buttons: ["확인", "앱 데이터 폴더 열기"], defaultId: 0, cancelId: 0
  });
  r.then(x => { if (x.response === 1) shell.openPath(app.getPath("userData")); });
}

// 도움말은 tojesus 폴더 맨 위 help.html 이 있을 때만 보인다(v6.1.0 — 자료마다 도움말이 다르다). js/tojesus-help.js 와 짝
function hasTojesusHelp() {
  try { const d = tj && tj.dir(); return !!(d && fs.statSync(path.join(d, "help.html")).isFile()); } catch (e) { return false; }
}
let _menuHelp = null;   // 지난번 메뉴를 만들 때 도움말이 있었나 — 바뀌었을 때만 다시 만든다
function refreshMenu() { if (hasTojesusHelp() !== _menuHelp) buildMenu(); }

// 자료가 있는 기능 — 성경읽기 화면이 알려 준다(v6.14.0 대표 원칙). 처음에는 보이게 두었다가 없으면 숨긴다
let _menuFeat = { org: true, dict: true };
function buildMenu() {
  const isMac = process.platform === "darwin";
  const help = _menuHelp = hasTojesusHelp();
  const template = [
    ...(isMac ? [{ label: app.name, submenu: [
      { role: "about", label: "항상예수께로에 대하여" }, { type: "separator" },
      { role: "quit", label: "항상예수께로 끝내기" }
    ] }] : []),
    { label: "파일", submenu: [
      { label: "📥 tojesus로 자료 넣기…", click: () => goPage("tojesus-import.html") },
      { label: "🔄 자료 재등록", click: () => goPage("index.html?set=file&rereg=1") },
      { label: isMac ? "📂 tojesus 폴더 열기(Finder)" : "📂 tojesus 폴더 열기(탐색기)", click: openTojesusFolder },
      { type: "separator" },
      { label: "⚙ 전체 설정…", accelerator: "CmdOrCtrl+,", click: () => goPage("index.html?set=user") },
      { label: "🗂 파일관리(tojesus 자료 폴더)…", click: () => goPage("index.html?set=file") },
      { label: "📦 백업·복원…", click: () => goPage("index.html?set=bak") },
      { type: "separator" },
      { label: "💾 창 설정 저장…", accelerator: "CmdOrCtrl+Shift+S", click: () => onReader("layout-save") },
      { label: "📂 창 설정 불러오기…", accelerator: "CmdOrCtrl+Shift+O", click: () => onReader("layout-open") },
      ...(isMac ? [] : [{ type: "separator" }, { role: "quit", label: "끝내기", accelerator: "Alt+F4" }])
    ] },
    { label: "편집", submenu: [
      { role: "undo", label: "실행 취소" }, { role: "redo", label: "다시 실행" }, { type: "separator" },
      { role: "cut", label: "잘라내기" }, { role: "copy", label: "복사" }, { role: "paste", label: "붙여넣기" }, { role: "selectAll", label: "전체 선택" }
    ] },
    { label: "보기", submenu: [
      { role: "reload", label: "다시 읽기" }, { role: "resetZoom", label: "실제 크기" },
      { role: "zoomIn", label: "확대" }, { role: "zoomOut", label: "축소" }, { type: "separator" },
      { role: "togglefullscreen", label: "전체 화면" },
      { role: "toggleDevTools", label: "개발자 도구", accelerator: "Alt+CommandOrControl+I", visible: false }
    ] },
    { label: "도구", submenu: [
      { label: "📖 원어 성구 콘코던스", accelerator: "CmdOrCtrl+G", click: () => onReader("open-concordance"), visible: _menuFeat.org },
      { type: "separator", visible: _menuFeat.org || _menuFeat.dict },
      { label: "원어사전", accelerator: "CmdOrCtrl+Shift+G", click: () => onReader("open-strong-dict"), visible: _menuFeat.dict },
      { label: "역본대조", accelerator: "CmdOrCtrl+P", click: () => onReader("open-parallel") },
      { type: "separator" },
      { label: "검색", accelerator: "CmdOrCtrl+F", click: () => onReader("open-search") }
    ] },
    { label: "창", submenu: [
      { role: "minimize", label: "최소화" },
      { label: "최대화 / 원래 크기", click: () => { if (mainWin) mainWin.isMaximized() ? mainWin.unmaximize() : mainWin.maximize(); } },
      { type: "separator" },
      { label: "💾 창 설정 저장…", click: () => onReader("layout-save") },
      { label: "📂 창 설정 불러오기…", click: () => onReader("layout-open") },
      { type: "separator" },
      { role: "close", label: isMac ? "창 닫기" : "닫기(트레이로)" }
    ] },
    { label: "도움말", submenu: [
      ...(help ? [
        { label: "📘 사용 설명서", accelerator: "F1", click: () => goPage("help.html") },
        { label: "🔑 단축키 모음", click: () => goPage("help.html#keys") },
        { label: "📂 tojesus 폴더 배치 안내", click: () => goPage("help.html#tojesus") },
        { type: "separator" }
      ] : []),
      { label: "🩺 기기 진단", click: () => goPage("diag.html") },
      { label: "📧 문의 메일 보내기", click: () => shell.openExternal(`mailto:imotungi@gmail.com?subject=${encodeURIComponent(`항상예수께로 ${isMac ? "맥" : "윈도우"} v${APP_VER} 문의`)}`) },
      { label: "📁 앱 데이터 폴더 열기", click: () => shell.openPath(app.getPath("userData")) },
      { type: "separator" },
      ...(isMac ? [] : [
        { label: "🔄 업데이트 확인…", click: () => checkForUpdate({ manual: true }).catch(e => dialog.showErrorBox("업데이트", String(e && e.message || e))) },
        { label: "📦 업데이트 설치 파일 직접 고르기…", click: () => pickUpdateFile().catch(e => dialog.showErrorBox("업데이트", String(e && e.message || e))) },
        { type: "separator" }
      ]),
      { label: "ℹ 항상예수께로 정보", click: showAbout }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ── 업데이트(윈도우) — lib/updater.js. 새 판 설치 파일을 찾아 묻고, 같은 자리에 덮어 설치한 뒤 다시 켠다(v6.4.5 윈도우 전용) ──
const UPDATE_SKIP = "updateSkip", UPDATE_DIR = "updateDir";
function updateSearchDirs() {
  const extra = [store.get(UPDATE_DIR), ...String(process.env.DESKTOP_UPDATE_DIRS || "").split(";")].filter(Boolean);
  return updater.updateDirs({ downloads: app.getPath("downloads"), desktop: app.getPath("desktop"), tojesusDir: tj && tj.dir(), extra });
}
async function checkForUpdate({ manual = false } = {}) {
  if (process.platform !== "win32") return;
  const dirs = updateSearchDirs();
  const hit = await updater.findUpdate(dirs, APP_VER);
  if (!hit) {
    if (!manual) return;
    const r = await dialog.showMessageBox(mainWin, { type: "info", title: "업데이트 확인", message: `최신 판입니다 (v${APP_VER})`,
      detail: "더 높은 판의 설치 파일(항상예수께로-윈도우-x.y.z-x64.exe)을 찾지 못했습니다.\n\n살펴본 곳:\n" + dirs.map(d => "· " + d).join("\n") +
        "\n\n새 판을 다른 곳에 받아 두셨으면 [설치 파일 고르기]로 직접 고르세요.",
      buttons: ["확인", "설치 파일 고르기…"], defaultId: 0, cancelId: 0, noLink: true });
    if (r.response === 1) await pickUpdateFile();
    return;
  }
  if (!manual && store.get(UPDATE_SKIP) === hit.version) return;   // 「이 판은 건너뛰기」한 판은 저절로 다시 묻지 않는다
  await askAndInstall(hit);
}
async function pickUpdateFile() {
  if (mainWin && !mainWin.isDestroyed()) { mainWin.show(); mainWin.focus(); }
  const r = await dialog.showOpenDialog(mainWin, { title: "업데이트 설치 파일 고르기", buttonLabel: "고르기", properties: ["openFile"],
    filters: [{ name: "항상예수께로 윈도우 설치 파일", extensions: ["exe"] }] });
  if (r.canceled || !r.filePaths.length) return;
  const c = await updater.checkInstaller(r.filePaths[0], APP_VER);
  if (!c.ok) { await dialog.showMessageBox(mainWin, { type: "warning", title: "업데이트", message: "이 파일로는 업데이트하지 않습니다", detail: c.why, buttons: ["확인"] }); return; }
  store.set(UPDATE_DIR, path.dirname(c.abs));   // 다음부터는 이 폴더도 저절로 살핀다
  await askAndInstall(c);
}
async function askAndInstall(hit) {
  // 서명부터(v6.14.0) — 앱에 공개 열쇠가 있으면, 설치 파일 옆 .sig 가 맞는 것만 묻는다. 맞지 않으면 설치하지 않는다
  const pre = await updateSign.precheck(hit.abs, UPDATE_KEYS);
  if (!pre.ok) {
    await dialog.showMessageBox(mainWin, { type: "warning", title: "업데이트", message: `v${hit.version} 설치 파일을 확인하지 못했습니다`,
      detail: `${pre.why}\n설치 파일: ${hit.abs}\n\n앱 안 업데이트는 서명이 맞는 설치 파일만 씁니다. 믿을 수 있는 파일이면 그 파일을 두 번 눌러 직접 설치하세요.`,
      buttons: ["확인"] });
    return;
  }
  const mb = Math.round(hit.size / 1048576);
  const r = await dialog.showMessageBox(mainWin, {
    type: "info", title: "업데이트", message: `새 판 v${hit.version} 이 있습니다`,
    detail: `지금 판 v${APP_VER}\n설치 파일: ${hit.abs} (${mb}MB)\n\n` +
      "[지금 업데이트]를 누르면 앱이 닫히고, 지금 설치된 자리에 덮어 설치한 뒤 다시 켜집니다.\n" +
      "· 바탕화면·시작 메뉴·작업 표시줄 아이콘은 그대로입니다\n· 형광펜·묵상·기도 등 기록은 그대로 남습니다\n" +
      "· 관리자 확인 창(이 앱이 디바이스를 변경하도록 허용…)이 뜨면 [예]를 누르세요",
    buttons: ["지금 업데이트", "나중에", "이 판은 건너뛰기"], defaultId: 0, cancelId: 1, noLink: true });
  if (r.response === 2) { store.set(UPDATE_SKIP, hit.version); return; }
  if (r.response !== 0) return;
  let staged;
  try { staged = await updater.stageInstaller(hit.abs); }
  catch (e) { dialog.showErrorBox("업데이트", "설치 파일을 준비하지 못했습니다: " + ((e && e.message) || e)); return; }
  // 옮긴 파일의 지문이 서명과 같은가 — 옮기는 사이 바뀌거나 받다 끊긴 파일이면 설치하지 않는다
  const fin = await updateSign.verifyStaged(staged, pre);
  if (!fin.ok) {
    try { require("node:fs").unlinkSync(staged); } catch (e) { /* 그만 */ }
    dialog.showErrorBox("업데이트", "설치 파일이 서명과 맞지 않아 설치하지 않았습니다: " + fin.why);
    return;
  }
  // 관리자 확인 창을 거쳐 설치 파일을 띄운다 — 정말 시작됐을 때만 앱을 끝낸다([아니요]면 그대로 쓴다)
  const started = await updater.launchInstaller(staged);
  if (!started) {
    await dialog.showMessageBox(mainWin, { type: "info", title: "업데이트", message: "업데이트를 하지 않았습니다",
      detail: "관리자 확인 창에서 [아니요]를 눌렀거나 설치 파일을 실행하지 못했습니다. 지금 판을 그대로 씁니다.\n다시 하려면 도움말 › 🔄 업데이트 확인.",
      buttons: ["확인"] });
    return;
  }
  quitting = true;
  app.quit();   // 설치 파일이 앱 파일을 덮으려면 앱이 먼저 끝나야 한다
}

// ── 시스템 트레이 (윈도우) ──
function createTray() {
  if (process.platform !== "win32") return;
  const icon = nativeImage.createFromPath(path.join(__dirname, "build", "icon.png"));
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("항상예수께로");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "열기", click: () => { if (mainWin) mainWin.show(); } },
    { type: "separator" },
    { label: "끝내기", click: () => { quitting = true; app.quit(); } }
  ]));
  tray.on("click", () => { if (mainWin) mainWin.show(); });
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
  for (const page of ["index.html", "reader.html", "key.html", "pray.html", "praise.html", "share.html", "journal.html", "listen.html", "diag.html", "help.html", "tojesus-import.html"]) {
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
  if (!SINGLE) return;   // 이미 떠 있는 앱이 있다 — 그쪽 창을 앞으로(second-instance) 하고 이쪽은 끝난다
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(true));
  store = createStore(path.join(app.getPath("userData"), "desktop-settings.json"));
  tj = createTojesus({ store, candidates });
  ht = createHymnTree({ store, tojesusDir: () => tj.dir() });
  protocol.handle("app", (req) => handle(req, { wwwDir: WWW, tojesusDir: () => tj.dir(), pickedFile: (tok) => picked.get(tok) || null }));
  wireIpc();
  buildMenu();
  createTray();
  createEngine();
  createMain();
  // 켤 때 한 번 새 판을 살핀다(조용히 — 없으면 아무 말 없다). 설치된 앱에서만 — 개발 실행은 DESKTOP_UPDATE_DIRS 로 시험할 때만
  if (process.platform === "win32" && !SMOKE && !E2E && (app.isPackaged || process.env.DESKTOP_UPDATE_DIRS)) {
    setTimeout(() => checkForUpdate().catch(e => console.error("[desktop] 업데이트 확인 실패", e)), 12000);
    updater.cleanupStaged().catch(() => {});   // 지난 업데이트 때 임시 폴더에 둔 설치 파일 사본
  }
  if (SMOKE) smoke().catch(e => { console.error(e); app.exit(1); });
  if (E2E) mainWin.webContents.once("did-finish-load", () => {
    // 설치본에는 test/ 가 없다 — 꺼지지 말고 까닭을 알리고 끝낸다(최종 검토 M-6)
    let run;
    try { run = require("./test/e2e-" + ({ rereg: "rereg", backup: "backup", restorefile: "restorefile", window: "window", cmthl: "cmthl", engine: "engine", cmtref: "cmtref", device: "device", tidy: "tidy", broken: "broken", hymnbook: "hymnbook", score: "score", lazycmt: "lazycmt", rename: "rename" }[process.env.DESKTOP_E2E_CASE] || "listen") + ".js"); }
    catch (e) { process.stdout.write(JSON.stringify({ ok: false, error: "이 판에는 실물 시험이 들어 있지 않습니다(개발 실행에서 돌리세요)" }) + "\n"); return app.exit(1); }
    run({ app, mainWin, engineWin, getEngine: () => engineWin, tj, dir: process.env.DESKTOP_E2E_TJ });
  });
});

app.on("window-all-closed", () => app.quit());
