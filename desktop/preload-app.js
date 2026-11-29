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
  "openRead", "readNext", "closeRead", "praiseWriteBegin", "praiseWriteChunk", "praiseWriteEnd", "praiseWriteAbort",
  "pickZip", "zipList", "zipExtract", "cancelExtract", "deleteDoc", "praiseCopy", "attachMigrate", "praiseDropPart"];
const HT = ["adopt", "saved", "forget", "list", "uri", "pick", "read", "openRead", "readNext", "closeRead"];

const TojesusFolder = Object.fromEntries(TJ.map(m => [m, call("tj:" + m)]));
TojesusFolder.addListener = noListener;          // zipProgress — 맥 판에는 압축 넣기가 없다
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
