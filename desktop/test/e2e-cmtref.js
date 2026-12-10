"use strict";
// ─────────────────────────────────────────────────────────────────────
// 주석 장절 링크 실물 시험 — `DESKTOP_E2E_CASE=cmtref DESKTOP_E2E_TJ=<tojesus(bethlehem/재림교주석·만나주석)> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   ① 출 13장 본문 사이 주석의 책 이름 없는 장절(「12:51」「20:2」「8:19」「12:15~20」)이 출애굽기 링크가 된다
//   ② 그래도 주석 낱말 수(형광펜 순번)는 그대로
//   ③ 링크(출 12:51)를 누르면 작은 창에 그 절이 뜨고 본문은 그대로(v6.4.0) — 「본문으로 →」를 눌러야 그 장으로 가서
//      51절이 본문 맨 위에 온다(본문 사이 주석이 늦게 끼워져도). 간 절은 고르지 않는다(팝업 바 없음)
// ─────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.confirm = () => true; window.alert = () => {}; 1");
    // DESKTOP_E2E_LAZY=1 이면 큰 자료를 필요한 쪽만 읽는 길로(v6.12.0) — 같은 시험을 두 길로 돌린다
    if (process.env.DESKTOP_E2E_LAZY === "1") await js("localStorage.setItem('bible-db-lazy', '1'); 1");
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
    // v5.41.0 글로 풀어 쓴 장절 — 「12장, 특히 15, 16, 19, 26, 27절」「여기 6~8절」(출 13:6 재림교주석)
    out.worded = await js(`[...document.querySelectorAll("#reader .inline-cmt")].filter(d => d.dataset.v == "6")
      .flatMap(d => [...d.querySelectorAll(".cw .cmt-ref")].map(a => a.textContent + "→" + a.dataset.b + ":" + a.dataset.c + ":" + a.dataset.v + (a.classList.contains("cmt-ref-quiet") ? "·조용" : "")))`);
    const wantW = ["12장→2:12:1", "15→2:12:15", "16→2:12:16", "19→2:12:19", "26→2:12:26", "27→2:12:27", "6~8→2:13:6·조용"];
    out.missingW = wantW.filter(w => !out.worded.includes(w));
    out.quiet = await js(`(() => { const q = [...document.querySelectorAll("#reader .cmt-ref-quiet")]; const st = q[0] ? getComputedStyle(q[0]) : null;
      return { n: q.length, deco: st && st.textDecorationLine, sameColor: st && q[0].closest(".cw") ? st.color === getComputedStyle(q[0].closest(".cw")).color : null }; })()`);
    out.missing = want.filter(w => !out.bare.includes(w));
    // ③-1 원래 있던 다른 책 링크(신 5장 — 자료에 따라 5:6 이나 5:15)를 눌러 — 작은 창, 「본문으로 →」로 가면 절이 맨 위에 오는가
    const c0 = await js(`(() => { const all = [...document.querySelectorAll("#reader .cmt-ref")];
      const a = all.find(x => x.dataset.b == "5" && x.dataset.c == "5" && x.dataset.v == "6") || all.find(x => x.dataset.b == "5" && x.dataset.c == "5");
      if (!a) return null; a.click(); return { b: +a.dataset.b, c: +a.dataset.c, v: +a.dataset.v }; })()`);
    out.c0 = c0;
    await sleep(1500);
    out.peekOld = await js(`(() => { const b = document.getElementById("vr-peek");
      return { shown: !!b && !b.hidden, ref: b ? document.getElementById("vr-peek-ref").textContent : "", text: b ? document.getElementById("vr-peek-text").textContent.length : 0,
               stay: state.bookIdx + 1 === 2 && state.chapter === 13 }; })()`);
    await js(`(() => { const g = document.querySelector("#vr-peek .vr-peek-go"); if (g) g.click(); return 1; })()`);
    await sleep(3500);
    out.jumpOld = await js(`(() => {
      const el = document.querySelector('#reader .verse[data-v="${c0 ? c0.v : 0}"]');
      return { clicked: ${!!c0}, chap: state.chapter, book: state.bookIdx + 1, cmts: document.querySelectorAll("#reader .inline-cmt").length,
               off: el ? Math.round(el.getBoundingClientRect().top - _readerTopEdge()) : null,
               sel: state.selStart, bar: document.getElementById("action-bar").classList.contains("show"), peekHidden: document.getElementById("vr-peek").hidden };
    })()`);
    await js("applyGoto(1, 13, 1, { atTop: true })"); await sleep(3000);
    // ③ 12:51 을 눌러 간다
    const clicked = await js(`(() => { const a = [...document.querySelectorAll("#reader .cmt-ref")].find(x => x.dataset.c == "12" && x.dataset.v == "51"); if (!a) return false; a.click(); return true; })()`);
    await sleep(1500);
    out.peek = await js(`(() => { const b = document.getElementById("vr-peek");
      return { shown: !!b && !b.hidden, ref: b ? document.getElementById("vr-peek-ref").textContent : "", stay: state.bookIdx + 1 === 2 && state.chapter === 13 }; })()`);
    await js(`(() => { const g = document.querySelector("#vr-peek .vr-peek-go"); if (g) g.click(); return 1; })()`);
    await sleep(3500);
    out.jump = await js(`(() => {
      const el = document.querySelector('#reader .verse[data-v="51"]');
      const r = document.getElementById("reader");
      return { chap: state.chapter, book: state.bookIdx + 1, cmts: document.querySelectorAll("#reader .inline-cmt").length,
               off: el ? Math.round(el.getBoundingClientRect().top - _readerTopEdge()) : null,
               atBottom: r.scrollTop >= r.scrollHeight - r.clientHeight - 2, last: CHAP_COUNTS[1] && el && !document.querySelector('#reader .verse[data-v="52"]'),
               sel: state.selStart, bar: document.getElementById("action-bar").classList.contains("show") };
    })()`);
    out.clicked = clicked;
    out.each = { worded: out.missingW.length === 0, quiet: out.quiet.n > 0 && out.quiet.deco === "none" && out.quiet.sameColor === true, links: out.missing.length === 0, jumpChap: out.jump.book === 2 && out.jump.chap === 12, atTop: out.jump.off !== null && Math.abs(out.jump.off) <= 4,   // 장의 끝 절(출 12:51)도 맨 위에

                 oldLinkAtTop: out.jumpOld.book === 5 && out.jumpOld.chap === 5 && out.jumpOld.off !== null && Math.abs(out.jumpOld.off) <= 4,
                 // v6.4.0 — 누르면 작은 창(본문 그대로), 「본문으로 →」로만 옮기고, 간 절은 고르지 않는다
                 peek: !!c0 && out.peekOld.shown && out.peekOld.stay && out.peekOld.text > 0 && out.peekOld.ref.startsWith(`신명기 5:${c0.v}`) && out.peek.shown && out.peek.stay && /출애굽기 12:51/.test(out.peek.ref),
                 noSelect: out.jumpOld.sel === null && !out.jumpOld.bar && out.jump.sel === null && !out.jump.bar && out.jumpOld.peekHidden === true };
    out.ok = out.each.worded && out.each.quiet && out.each.links && out.each.jumpChap && out.each.atTop && out.each.oldLinkAtTop && out.each.peek && out.each.noSelect;
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
