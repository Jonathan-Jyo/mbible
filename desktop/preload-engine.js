"use strict";
// ─────────────────────────────────────────────────────────────────────
// 숨은 재생 창(player.html) preload — 안드로이드 PlayerHost 가 넣는 window.NativeEngine 과 같은 모양
//   ready()        엔진이 준비됐다 — 모아 둔 명령을 받는다
//   post(json)     상태를 화면들에 알린다("engine" 알림)
//   bg*            알림 줄·잠금화면 — 맥 판에는 없으므로 빈 문자열(= 오류 없음)을 돌려준다
//   명령은 main 이 window.__engineCmd(...) 로 넣는다(lib/engine-relay.js)
// ─────────────────────────────────────────────────────────────────────
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("NativeEngine", {
  ready: () => ipcRenderer.send("bg:ready"),
  post: (json) => ipcRenderer.send("bg:state", String(json)),
  bgStart: () => "", bgPaused: () => "", bgProgress: () => "", bgIdle: () => "", bgStop: () => ""
});
contextBridge.exposeInMainWorld("DESKTOP_EDITION", true);
