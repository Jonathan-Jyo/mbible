"use strict";
// ─────────────────────────────────────────────────────────────────────
// 맥 판 재등록 실물 시험 — `DESKTOP_E2E_CASE=rereg DESKTOP_E2E_TJ=<시험용 tojesus> npx electron . --e2e`
//   시험용 tojesus: egwbooks/<화잇 저서>.wdb · sdahymnal/001.mp3 · praise/앨범/곡.mp3
//   ① 첫화면에서 재등록 → 옛 이름 폴더가 새 이름으로(egwbooks→e_books · sdahymnal→mr_hymnal) · 구역 폴더·표지가 생기고 화잇 저서 1권 들임 · 찬미가 음원 1곡 연결 · 새 찬양 1곡
//   ② 매일찬양 ?collect=tojesus → 담기 → 곡 목록에 tj 곡이 들고 음원 있음
//   확인 창(confirm)은 모두 [확인], 알림(alert)은 넘긴다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = { steps: {} };
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const stub = () => js("window.confirm = () => true; window.alert = (m) => { (window.__alerts = window.__alerts || []).push(String(m)); }; 1");
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/index.html"); await sleep(1500); await stub();
    const rep = await js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify(r)))");
    out.steps.rereg = { db: rep && rep.db, hymn: rep && rep.hymn, praise: rep && rep.praise, stray: rep && rep.stray, renamed: rep && rep.renamed };
    // 옛 이름(egwbooks·sdahymnal)은 [확인]으로 새 이름이 되고, 빠진 구역은 새 이름으로 생긴다(v6.14.0)
    const dirsOk = ["e_books", "mr_hymnal", "attach", "a_bible"].every(n => fs.existsSync(path.join(dir, n))) &&
      !["egwbooks", "sdahymnal", "audiobible"].some(n => fs.existsSync(path.join(dir, n))) && fs.existsSync(path.join(dir, "tojesus.json"));
    const egw = await js("BdbStore.list().then(l => l.filter(x => x.id.startsWith('egw:')).map(x => x.id))");
    out.steps.egw = egw;
    const ok1 = dirsOk && rep && rep.db.added === 1 && rep.db.failed.length === 0 && egw.length === 1 &&
      rep.hymn && rep.hymn.files === 1 && !rep.hymn.error && rep.praise.fresh === 1;

    await mainWin.loadURL("app://local/praise.html?collect=tojesus"); await sleep(800); await stub(); await sleep(1500);
    const shown = await js("document.getElementById('imp-overlay').classList.contains('show')");
    if (shown) { await js("document.getElementById('imp-go').click(); 1"); await sleep(2500); }
    const songs = await js("PraiseStore.items().filter(x => x.src && x.src.at === 'tj').map(x => ({ title: x.title, path: x.src.path, hasAudio: !!x.hasAudio }))");
    const url = songs[0] ? await js(`PraiseSrc.getURL(PraiseStore.items().find(x => x.src && x.src.at === 'tj').id)`) : null;
    const head = url ? await js(`fetch(${JSON.stringify(url)}, { headers: { Range: "bytes=0-9" } }).then(r => r.status)`) : null;
    out.steps.praise = { shown, songs, url, head, alerts: await js("window.__alerts || []") };
    const ok2 = shown && songs.length === 1 && songs[0].hasAudio && head === 206;

    out.each = { ok1, ok2 };
    out.ok = !!(ok1 && ok2);
  } catch (e) {
    out.ok = false; out.error = String(e && e.stack || e);
  }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
