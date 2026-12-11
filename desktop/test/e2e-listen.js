"use strict";
// ─────────────────────────────────────────────────────────────────────
// 맥 판 말씀 듣기 실물 시험 — `DESKTOP_E2E_TJ=<시험용 tojesus> npx electron . --e2e`
//   시험용 tojesus 의 audiobible/개역한글/01_창세기/001.mp3 · 002.mp3 를 써서
//   ① 재생이 시작되고 위치가 늘어난다 ② 중간으로 옮겨도 이어진다(Range) ③ 끝까지 들으면 다음 장으로
//   ④ 재생 중 성경읽기로 옮겨도 소리가 이어진다(숨은 재생 창) ⑤ 「들음」 기록이 남는다
//   결과를 JSON 한 줄로 찍고, 다 맞으면 종료 코드 0
// ─────────────────────────────────────────────────────────────────────
const REL = ["audiobible/개역한글/01_창세기/001.mp3", "audiobible/개역한글/01_창세기/002.mp3"];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = { steps: {} };
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const st = () => js("JSON.stringify(PlayEngine.state)").then(JSON.parse);
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/listen.html"); await sleep(1500);
    const ids = JSON.stringify(REL.map(r => "tj:" + r));
    await js(`PlayEngine.cmd("playList", { list: ${ids}, start: ${JSON.stringify("tj:" + REL[0])}, mode: "order", source: "listen" })`);
    await sleep(3000);
    let s = await st();
    out.steps.playing = { id: s.id, paused: s.paused, pos: s.pos, dur: s.dur };
    const ok1 = s.id === "tj:" + REL[0] && !s.paused && s.pos > 0.5;

    await js(`PlayEngine.cmd("seek", { sec: 20 })`); await sleep(2000);
    s = await st();
    out.steps.seek = { pos: s.pos, paused: s.paused };
    const ok2 = s.pos >= 20 && !s.paused;

    await js(`PlayEngine.cmd("seek", { sec: ${"Math.max(0, PlayEngine.state.dur - 1.5)"} })`); await sleep(4500);
    s = await st();
    out.steps.next = { id: s.id, paused: s.paused, pos: s.pos };
    const ok3 = s.id === "tj:" + REL[1] && !s.paused;

    await mainWin.loadURL("app://local/reader.html"); await sleep(2500);
    const a = await st(); await sleep(1500); const b = await st();
    out.steps.otherScreen = { id: b.id, paused: b.paused, pos1: a.pos, pos2: b.pos };
    const ok4 = b.id === "tj:" + REL[1] && !b.paused && b.pos > a.pos;

    // 들은 자리는 새 이름(a_bible) 경로로 적힌다(v6.14.0) — 옛 이름 audiobible 폴더로 들어도 같은 기록
    const pos = await js(`JSON.parse(localStorage.getItem("bible-listen-pos") || "{}")[${JSON.stringify(REL[0].replace(/^audiobible\//, "a_bible/"))}] || null`);
    out.steps.done = pos;
    const ok5 = !!(pos && pos.done);

    await js(`PlayEngine.cmd("stop")`);
    out.ok = ok1 && ok2 && ok3 && ok4 && ok5;
    out.each = { ok1, ok2, ok3, ok4, ok5 };
  } catch (e) {
    out.ok = false; out.error = String(e && e.stack || e);
  }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
