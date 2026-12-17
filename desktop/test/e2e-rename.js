"use strict";
// ─────────────────────────────────────────────────────────────────────
// 맥 판 「매일찬양 곡의 음원 파일 이름 바꾸기」 실물 시험(v6.16.0)
//   `DESKTOP_E2E_CASE=rename DESKTOP_E2E_TJ=<시험용 tojesus> npx electron . --e2e`
//   시험용 tojesus: praise/앨범/01 주 품에.mp3 하나
//   ① 매일찬양 ?collect=tojesus → 담기 → tj 곡 하나
//   ② 찬양 서재에서 곡을 눌러 상세 창 → 「✏ 파일 이름」 단추가 보인다
//   ③ 새 이름 「주 품에」(prompt 를 바꿔 끼움) → 디스크의 파일 이름이 바뀌고 곡 기록(src.path)이 따라가며 새 주소로 들린다
//   ④ 다시 재등록 → 새 곡 0 · 없어진 곡 0 (「이미 담은 곡」 목록도 새 이름으로)
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = { steps: {} };
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const stub = () => js("window.confirm = () => true; window.prompt = () => '주 품에'; window.alert = (m) => { (window.__alerts = window.__alerts || []).push(String(m)); }; 1");
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/praise.html?collect=tojesus"); await sleep(800); await stub(); await sleep(1500);
    if (await js("document.getElementById('imp-overlay').classList.contains('show')")) { await js("document.getElementById('imp-go').click(); 1"); await sleep(2500); }
    const before = await js("PraiseStore.items().filter(x => x.src && x.src.at === 'tj').map(x => ({ id: x.id, path: x.src.path }))");
    out.steps.before = before;
    if (before.length !== 1) throw new Error("담은 tj 곡이 하나가 아닙니다");
    const id = before[0].id;

    await js("document.querySelector('[data-tab=\"lib\"]').click(); 1"); await sleep(600);
    await js(`document.querySelector('[data-open="${id}"]').click(); 1`); await sleep(600);
    const btn = await js("!!document.getElementById('d-rename')");
    out.steps.button = btn;
    await js("document.getElementById('d-rename').click(); 1"); await sleep(1500);

    const after = await js(`PraiseStore.items().find(x => x.id === ${JSON.stringify(id)}).src.path`);
    const onDisk = fs.readdirSync(path.join(dir, "praise", "앨범")).map(n => n.normalize("NFC"));
    const url = await js(`PraiseSrc.getURL(${JSON.stringify(id)})`);
    const head = await js(`fetch(${JSON.stringify(url)}, { headers: { Range: "bytes=0-9" } }).then(r => r.status)`);
    const where = await js("(document.querySelector('.d-where') || {}).textContent || ''");
    const done = await js("JSON.parse(localStorage.getItem('bible-praise-tojesus-done') || '[]')");
    out.steps.after = { after, onDisk, url, head, where, done, alerts: await js("window.__alerts || []") };
    // ④ 다시 재등록 — 이름을 바꾼 곡을 「새 곡」으로 세지 않는다(재등록의 「이미 담은 곡」 목록이 따라갔다)
    await mainWin.loadURL("app://local/index.html"); await sleep(1500); await stub();
    const again = await js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify(r.praise)))");
    out.steps.again = again;
    out.ok = !!(btn && after === "앨범/주 품에.mp3" && onDisk.length === 1 && onDisk[0] === "주 품에.mp3" && head === 206 && where.includes("주 품에.mp3") &&
      done.includes("앨범/주 품에.mp3") && !done.includes("앨범/01 주 품에.mp3") && again && again.fresh === 0 && again.gone === 0);
  } catch (e) {
    out.ok = false; out.error = String(e && e.stack || e);
  }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
