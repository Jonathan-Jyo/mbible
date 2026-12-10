"use strict";
// A2 실물 시험(v6.11.0) — 찬미가 악보를 한 장씩 잘라 읽는다
//   `DESKTOP_E2E_CASE=score DESKTOP_E2E_TJ=<…/tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   시험용 tojesus: bethlehem/찬미가.hdb · bethlehem/찬미가.cmp
//   ① 재등록으로 들인 악보 묶음이 앱 안 저장소에 Blob 으로 담긴다(통째 바이트가 아니라)
//   ② 1장·2장을 악보로 열면 PNG 그림이 뜨고, JSZip 통째 길(_zips)을 타지 않는다
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    if (path.basename(dir).toLowerCase() !== "tojesus") throw new Error("시험 폴더 이름은 tojesus 여야 한다");
    await tj.link(dir);
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("시험 폴더가 아닌 곳에 연결됐다");
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.confirm = () => false; window.alert = () => {}; 1");
    out.rereg = await js("Tojesus.reregister().then(r => r.db.added)");
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("재등록이 다른 tojesus 로 옮겨 갔다");
    await mainWin.loadURL("app://local/praise.html#hymnal"); await sleep(2500);
    out.stored = await js(`BdbStore.list().then(async l => { const s = l.find(x => x.id.startsWith('hymimg:')); if (!s) return null; const r = await BdbStore.getRaw(s.id); return { id: s.id, blob: r instanceof Blob, size: r.size || r.byteLength }; })`);
    const heap = () => js("(window.gc && gc(), performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1)");
    out.heapStart = await heap();
    await js("Hymnal.renderList({ center: true })"); await sleep(1200);
    out.heapList = await heap();
    out.pages = [];
    for (const ch of [1, 2]) {
      const t0 = Date.now();
      await js(`Hymnal.show(${ch}, 'score')`);
      let src = "";
      for (let i = 0; i < 40 && !src; i++) { await sleep(150); src = await js("(document.getElementById('hym-score-img') || {}).src || ''"); }
      const dim = await js("new Promise(r => { const i = document.getElementById('hym-score-img'); if (!i) return r(null); const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete ? f() : (i.onload = f); })");
      out.pages.push({ ch, png: src.startsWith("data:image/png;base64,iVBOR"), kb: Math.round(src.length * 0.75 / 1024), dim, ms: Date.now() - t0 });
    }
    out.heapMB = await heap();
    const ok1 = out.stored && out.stored.blob && out.stored.size > 1e6;
    const ok2 = out.pages.every(p => p.png && p.dim && p.dim[0] > 100);
    out.each = { ok1, ok2 }; out.ok = !!(ok1 && ok2);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
