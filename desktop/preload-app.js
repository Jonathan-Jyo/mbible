"use strict";
// ─────────────────────────────────────────────────────────────────────
// 주 창 preload — 웹 화면에 안드로이드와 같은 모양의 「네이티브」를 내민다
//   window.Capacitor : isNativePlatform() → true · getPlatform() → "electron" · Plugins 는 맥에 있는 것만
//     TojesusFolder · HymnTree(일부) · BgPlay(숨은 재생 창 리모컨) · AppExit
//   window.DESKTOP_EDITION : 맥·데스크톱 판 표시(판 번호 옆 「· 맥」, 맥에 없는 단추 감추기)
//   안드로이드 전용 부품(PraiseAlarm · LocalNotifications · Contacts · StatusBar · Filesystem · RendererLog …)은 넣지 않는다
// ─────────────────────────────────────────────────────────────────────
const { contextBridge, ipcRenderer } = require("electron");

const call = (ch) => (o) => ipcRenderer.invoke(ch, o || {});
const noListener = () => Promise.resolve({ remove() {} });

const TJ = ["status", "findDefault", "forget", "scan", "ensureDirs", "allFilesStatus", "requestAllFiles", "pick",
  "openRead", "readNext", "closeRead", "pickFiles", "addFileLinks", "removeFileLink", "listFileLinks",
  "pickFolderLink", "addFolderLink", "removeFolderLink", "listFolderLinks",
  "importPick", "importCopy", "importStop",
  "praiseWriteBegin", "praiseWriteChunk", "praiseWriteEnd", "praiseWriteAbort",
  "pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart", "moveFile", "renameFile", "renameDir", "dropEmptyDir"];
const HT = ["adopt", "saved", "forget", "list", "uri", "pick", "read", "openRead", "readNext", "closeRead"];

const TojesusFolder = Object.fromEntries(TJ.map(m => [m, call("tj:" + m)]));
// zipProgress 는 맥·데스크톱 판에 없다 · importProgress — 자료 넣기(파일 메뉴)의 복사 진행
const importListeners = new Set();
ipcRenderer.on("tj:importProgress", (_e, p) => { for (const fn of importListeners) { try { fn(p); } catch (err) { console.error(err); } } });
TojesusFolder.addListener = (ev, fn) => {
  if (ev !== "importProgress") return noListener();
  importListeners.add(fn);
  return Promise.resolve({ remove() { importListeners.delete(fn); } });
};
const HymnTree = Object.fromEntries(HT.map(m => [m, call("ht:" + m)]));

const engineListeners = new Set();
ipcRenderer.on("bg:state", (_e, st) => { for (const fn of engineListeners) { try { fn(st); } catch (err) { console.error(err); } } });
const BgPlay = {
  engine: (o) => ipcRenderer.invoke("bg:engine", JSON.stringify(o || {})),
  addListener: (ev, fn) => {
    if (ev !== "engine") return noListener();
    engineListeners.add(fn);
    return Promise.resolve({ remove() { engineListeners.delete(fn); } });
  },
  // 알림 줄·잠금화면은 맥 판에 없다 — 할 일이 없다
  start: () => Promise.resolve(), paused: () => Promise.resolve(), progress: () => Promise.resolve(),
  idle: () => Promise.resolve(), stop: () => Promise.resolve()
};

contextBridge.exposeInMainWorld("Capacitor", {
  isNativePlatform: () => true,
  getPlatform: () => "electron",
  convertFileSrc: (u) => u,
  Plugins: { TojesusFolder, HymnTree, BgPlay, AppExit: { exit: call("app:exit") } }
});
contextBridge.exposeInMainWorld("DESKTOP_EDITION", true);

// 메뉴 명령 → 웹 화면에 전달 (도구 메뉴, 단축키)
const menuListeners = new Map();
for (const ch of ["open-concordance", "open-strong-dict", "open-parallel", "open-search", "layout-save", "layout-open"]) {
  ipcRenderer.on(ch, () => { const fn = menuListeners.get(ch); if (fn) fn(); });
}
// 돌려주는 값이 없어야 한다 — Map.set 이 돌려주는 Map 은 화면 쪽으로 넘길 수 없어(contextBridge 복제 실패)
// 첫 등록 뒤 예외가 나 나머지 메뉴 명령(원어사전·역본대조·검색 등)이 하나도 등록되지 않았다
contextBridge.exposeInMainWorld("desktopMenu", {
  on: (ch, fn) => { menuListeners.set(ch, fn); },
  off: (ch) => { menuListeners.delete(ch); }
});

// 작업 표시줄 진행 표시
// 자료가 있는 기능만 메뉴에 보이게(v6.14.0) — { org, dict }
contextBridge.exposeInMainWorld("desktopFeatures", (f) => ipcRenderer.send("app:features", { org: !!(f && f.org), dict: !!(f && f.dict) }));
contextBridge.exposeInMainWorld("desktopProgress", (ratio) => ipcRenderer.send("app:progress", ratio));
