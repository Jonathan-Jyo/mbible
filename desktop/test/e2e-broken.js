"use strict";
// A3 실물 시험(v6.6.0) — 이름이 깨진 폴더를 재등록이 알리고, 들이지도 담지도 않는다
//   `DESKTOP_E2E_CASE=broken DESKTOP_E2E_TJ=<…/tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   시험용 tojesus: praise/찬양앨범/01 주 품에.mp3(정상) · praise/<깨진 이름>/01.mp3 · <깨진 이름>.bdb(맨 위)
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    if (path.basename(dir).toLowerCase() !== "tojesus") throw new Error("시험 폴더 이름은 tojesus 여야 한다");
    await tj.link(dir);
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("시험 폴더가 아닌 곳에 연결됐다: " + tj.dir());
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.__alerts = []; window.confirm = () => false; window.alert = (m) => window.__alerts.push(String(m)); 1");
    const r = await js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify({ broken: r.broken, praise: r.praise, db: r.db, tidy: r.tidy })))");
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("재등록이 다른 tojesus 로 옮겨 갔다");
    const text = await js("TojesusUI && TojesusUI.reportText ? TojesusUI.reportText(JSON.parse(localStorage.getItem('bible-tojesus-summary') || 'null') || {}) : ''").catch(() => "");
    out.r = r; out.text = String(text).slice(0, 300);
    out.ok = r.broken.length === 2 && r.praise.fresh === 1 && r.db.added === 0 && (!r.tidy || r.tidy.moved === 0);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
