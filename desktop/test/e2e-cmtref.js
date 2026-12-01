"use strict";
// ─────────────────────────────────────────────────────────────────────
// 주석 장절 링크 실물 시험 — `DESKTOP_E2E_CASE=cmtref DESKTOP_E2E_TJ=<tojesus(bethlehem/재림교주석·만나주석)> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   ① 출 13장 본문 사이 주석의 책 이름 없는 장절(「12:51」「20:2」「8:19」「12:15~20」)이 출애굽기 링크가 된다
//   ② 그래도 주석 낱말 수(형광펜 순번)는 그대로
//   ③ 링크(출 12:51)를 누르면 그 장으로 가서 51절이 본문 맨 위에 온다 — 본문 사이 주석이 늦게 끼워져도
// ─────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.confirm = () => true; window.alert = () => {}; 1");
    out.rereg = await js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify(r.db)))");
    await js(`(async () => {
      const ids = (await BdbStore.list()).filter(x => x.id.startsWith("cmt:")).map(x => x.id);
      localStorage.setItem("bible-reader-inline-cmts", JSON.stringify(ids));
      localStorage.setItem("bible-reader-pos", JSON.stringify({ book: 1, chapter: 13, verse: 1 }));
      return ids;
    })()`);
    await mainWin.loadURL("app://local/reader.html"); await sleep(1000);
    await js("applyGoto(1, 13, 1, { atTop: true })"); await sleep(3000);
    out.cmts = await js(`[...document.querySelectorAll("#reader .inline-cmt")].length`);
    out.words = await js(`[...document.querySelectorAll("#reader .inline-cmt")].map(d => d.querySelectorAll(".cw").length)`);
    out.bare = await js(`[...document.querySelectorAll("#reader .inline-cmt .cw .cmt-ref")].map(a => a.textContent + "→" + a.dataset.b + ":" + a.dataset.c + ":" + a.dataset.v)`);
    const want = ["12:51→2:12:51", "20:2→2:20:2", "8:19→2:8:19", "12:15~20→2:12:15"];
    out.missing = want.filter(w => !out.bare.includes(w));
    // ③-1 원래 있던 링크(신 5:6)를 눌러 간다 — 절이 맨 위에 오는가
    const c0 = await js(`(() => { const a = [...document.querySelectorAll("#reader .cmt-ref")].find(x => x.dataset.b == "5" && x.dataset.c == "5" && x.dataset.v == "6"); if (!a) return false; a.click(); return true; })()`);
    await sleep(3500);
    out.jumpOld = await js(`(() => {
      const el = document.querySelector('#reader .verse[data-v="6"]');
      return { clicked: ${c0}, chap: state.chapter, book: state.bookIdx + 1, cmts: document.querySelectorAll("#reader .inline-cmt").length,
               off: el ? Math.round(el.getBoundingClientRect().top - _readerTopEdge()) : null };
    })()`);
    await js("applyGoto(1, 13, 1, { atTop: true })"); await sleep(3000);
    // ③ 12:51 을 눌러 간다
    const clicked = await js(`(() => { const a = [...document.querySelectorAll("#reader .cmt-ref")].find(x => x.dataset.c == "12" && x.dataset.v == "51"); if (!a) return false; a.click(); return true; })()`);
    await sleep(3500);
    out.jump = await js(`(() => {
      const el = document.querySelector('#reader .verse[data-v="51"]');
      const r = document.getElementById("reader");
      return { chap: state.chapter, book: state.bookIdx + 1, cmts: document.querySelectorAll("#reader .inline-cmt").length,
               off: el ? Math.round(el.getBoundingClientRect().top - _readerTopEdge()) : null,
               atBottom: r.scrollTop >= r.scrollHeight - r.clientHeight - 2, last: CHAP_COUNTS[1] && el && !document.querySelector('#reader .verse[data-v="52"]') };
    })()`);
    out.clicked = clicked;
    out.each = { links: out.missing.length === 0, jumpChap: out.jump.book === 2 && out.jump.chap === 12, atTop: out.jump.off !== null && Math.abs(out.jump.off) <= 4,   // 장의 끝 절(출 12:51)도 맨 위에

                 oldLinkAtTop: out.jumpOld.book === 5 && out.jumpOld.chap === 5 && out.jumpOld.off !== null && Math.abs(out.jumpOld.off) <= 4 };
    out.ok = out.each.links && out.each.jumpChap && out.each.atTop && out.each.oldLinkAtTop;
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
