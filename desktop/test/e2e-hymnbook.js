"use strict";
// A6 실물 시험(v6.9.0) — 찬미가 즐겨부르기·마지막 장을 가사 책마다
//   `DESKTOP_E2E_CASE=hymnbook DESKTOP_E2E_TJ=<…/tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   시험용 tojesus: bethlehem/찬미가.hdb · bethlehem/새찬송가.hdb(같은 파일 사본)
//   ① 옛 값(책 구분 없음: ★5장 · 마지막 12장) → 기본 책(찬미가)으로 이어 받고 옛 자리는 비운다
//   ② 새찬송가로 바꾸면 ★5 가 보이지 않는다 · ★7 을 담으면 새찬송가에만 · 찬미가로 돌아가면 ★5 그대로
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
    await js("window.confirm = () => false; window.alert = () => {}; localStorage.setItem('bible-hymn-favs', JSON.stringify({ 5: 111 })); localStorage.setItem('bible-hymn-last', '12'); 1");
    out.rereg = await js("Tojesus.reregister().then(r => r.db.added)");
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("재등록이 다른 tojesus 로 옮겨 갔다");
    await mainWin.loadURL("app://local/praise.html#hymnal"); await sleep(2500);
    const ls = () => js("({ favBy: JSON.parse(localStorage.getItem('bible-hymn-favs-by') || '{}'), lastBy: JSON.parse(localStorage.getItem('bible-hymn-last-by') || '{}'), oldFav: localStorage.getItem('bible-hymn-favs'), oldLast: localStorage.getItem('bible-hymn-last') })");
    await js("Hymnal.renderList({ center: true })"); await sleep(1200);
    out.one = await ls();
    const ok1 = out.one.favBy["hym:찬미가"] && out.one.favBy["hym:찬미가"]["5"] === 111 && out.one.lastBy["hym:찬미가"] === 12 && out.one.oldFav == null && out.one.oldLast == null;
    const star = (n) => js(`(document.querySelector('#hym-body [data-fav="${n}"]') || {}).textContent || ''`);
    out.starA5 = await star(5);
    const pick = (id) => js(`(() => { const s = document.getElementById('hym-book'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.hidden; })()`);
    out.pickHidden = await pick("hym:새찬송가"); await sleep(1500);
    out.starB5 = await star(5);
    await js(`document.querySelector('#hym-body [data-fav="7"]').click(); 1`); await sleep(400);
    out.two = await ls();
    await pick("hym:찬미가"); await sleep(1500);
    out.starA5again = await star(5); out.starA7 = await star(7);
    const ok2 = out.starA5 === "★" && out.starB5 === "☆" && out.two.favBy["hym:새찬송가"] && out.two.favBy["hym:새찬송가"]["7"] &&
      !out.two.favBy["hym:찬미가"]["7"] && out.starA5again === "★" && out.starA7 === "☆";
    out.each = { ok1, ok2 }; out.ok = !!(ok1 && ok2);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
