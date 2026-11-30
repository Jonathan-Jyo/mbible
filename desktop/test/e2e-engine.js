"use strict";
// ─────────────────────────────────────────────────────────────────────
// 숨은 재생 창 실물 시험 — `DESKTOP_E2E_CASE=engine DESKTOP_E2E_TJ=<시험용 tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   ① 재생하면 「지금 재생 중」(Media Session) 이 곡 이름·재생 중으로 잡힌다(맥 키보드 재생 키가 이것을 부른다)
//   ② 다음 곡 명령(미디어 키 처리기가 부르는 core.run("next")와 같은 길)으로 다음 장 — 실제 키 누름은 흉내 낼 길이 없다
//   ③ 숨은 창을 일부러 죽이면 화면은 「멈춤」을 받고, 창이 다시 떠서 다시 틀면 소리가 난다
// ─────────────────────────────────────────────────────────────────────
const REL = ["audiobible/개역한글/01_창세기/001.mp3", "audiobible/개역한글/01_창세기/002.mp3"];
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, getEngine, tj, dir }) {
  const out = { steps: {} };
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const ejs = (code) => getEngine().webContents.executeJavaScript(code);
  const st = () => js("JSON.stringify(PlayEngine.state)").then(JSON.parse);
  const play = () => js(`PlayEngine.cmd("playList", { list: ${JSON.stringify(REL.map(r => "tj:" + r))}, start: ${JSON.stringify("tj:" + REL[0])}, mode: "order", source: "listen" })`);
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/listen.html"); await sleep(1500);
    await play(); await sleep(2500);
    out.steps.session = await ejs("({ title: navigator.mediaSession.metadata && navigator.mediaSession.metadata.title, album: navigator.mediaSession.metadata && navigator.mediaSession.metadata.album, state: navigator.mediaSession.playbackState })");
    const ok1 = !!out.steps.session.title && out.steps.session.state === "playing" && out.steps.session.album === "말씀듣기";

    // 다음 곡 — 미디어 키 처리기(setActionHandler nexttrack)가 부르는 것과 같은 core.run("next")
    await getEngine().webContents.executeJavaScript("window.__engineCmd({ cmd: 'next', args: {} })");
    await sleep(2000);
    const s2 = await st();
    out.steps.next = { id: s2.id, paused: s2.paused };
    const ok2 = s2.id === "tj:" + REL[1] && !s2.paused;

    getEngine().webContents.forcefullyCrashRenderer();
    await sleep(1200);
    const s3 = await st();
    out.steps.afterCrash = { paused: s3.paused, ev: s3.ev };
    const ok3a = s3.paused === true;
    for (let i = 0; i < 20 && !(getEngine() && !getEngine().webContents.isLoading()); i++) await sleep(300);
    await sleep(800);
    await play(); await sleep(2500);
    const s4 = await st();
    out.steps.replay = { id: s4.id, paused: s4.paused, pos: s4.pos };
    const ok3b = s4.id === "tj:" + REL[0] && !s4.paused && s4.pos > 0.3;
    await js(`PlayEngine.cmd("stop")`);
    out.each = { ok1, ok2, ok3a, ok3b };
    out.ok = ok1 && ok2 && ok3a && ok3b;
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
