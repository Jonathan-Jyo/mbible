"use strict";
// ─────────────────────────────────────────────────────────────────────
// 화면 → 숨은 재생 창(player.html) 명령 잇기
//   안드로이드 PlayerHost.command 와 같다 — 엔진이 준비되기 전에 온 명령은 모아 두었다가
//   준비되면(NativeEngine.ready) 차례로 보낸다. 숨은 창이 다시 실리면 reset() 으로 준비 전으로.
// ─────────────────────────────────────────────────────────────────────
function createRelay(send) {
  let isReady = false;
  let pending = [];
  const jsOf = (json) => "window.__engineCmd&&window.__engineCmd(" + json + ")";
  return {
    // 숨은 창에 넣기 전에 JSON 으로 한 번 거른다 — JSON 이 아니면 던진다(코드가 섞여 들어가지 못하게, 최종 검토 M-2)
    command(json) {
      const js = jsOf(JSON.stringify(JSON.parse(String(json))));
      if (isReady) send(js); else pending.push(js);
    },
    ready() {
      isReady = true;
      const list = pending; pending = [];
      list.forEach(send);
    },
    reset() { isReady = false; }
  };
}

module.exports = { createRelay };
