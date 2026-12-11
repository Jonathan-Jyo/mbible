"use strict";
// ─────────────────────────────────────────────────────────────────────
// A1 실물 시험(v6.5.0 · v6.14.0) — 옛 egwbooks/ 는 폴더째 e_books 로, 구역 밖 자료는 제자리로(재등록이 묻는다, 이름 그대로)
//   `DESKTOP_E2E_CASE=tidy DESKTOP_E2E_TJ=<시험용 tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   시험용 tojesus: egwbooks/ko_DA.wdb · 맨 위 DA.wdb · 받은것/ko_COL.wdb
//   ① [확인] → egwbooks → e_books 로 이름을 바꾸고, 셋 모두 제자리(e_books/KR/ko_DA.wdb · EN/DA.wdb · KR/ko_COL.wdb),
//      앱 안 이름 egw:ko_DA·egw:DA·egw:ko_COL(예전과 같다)
//   ② 다시 재등록 → 묻지 않는다(옮길 것이 없다)
//   ③ 새로 맨 위에 둔 ko_DA.wdb(자리에 이미 있음) → 묻고 [확인]해도 덮어쓰지 않고 남긴다 → 다음엔 묻지 않는다
//   ④ 새로 둔 파일에 [취소] → 그대로 두고, 다음 재등록엔 묻지 않는다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = { steps: {} };
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const answer = (yes) => js(`window.__asks = []; window.confirm = (m) => { window.__asks.push(String(m).split("\\n")[0]); return ${yes}; }; window.alert = () => {}; 1`);
  const rereg = () => js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify({ tidy: r.tidy, db: r.db, renamed: r.renamed })))");
  const asks = () => js("window.__asks.filter(m => m.startsWith('제자리가 아닌'))");
  const has = (rel) => fs.existsSync(path.join(dir, ...rel.split("/")));
  try {
    if (path.basename(dir).toLowerCase() !== "tojesus") throw new Error("시험 폴더 이름은 tojesus 여야 한다(아니면 그 안에 빈 tojesus 를 만들어 연결한다)");
    await tj.link(dir);
    if (path.resolve(tj.dir()) !== path.resolve(dir)) throw new Error("시험 폴더가 아닌 곳에 연결됐다: " + tj.dir());
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    // 재등록이 다른 tojesus 로 옮겨 가지 않았는지 — 매번 본다
    const sameDir = async () => { const p = tj.dir(); if (!p || path.resolve(p) !== path.resolve(dir)) throw new Error("재등록이 다른 tojesus 로 옮겨 갔다: " + p); };

    await answer(true);
    const r1 = await rereg(); await sameDir(); const a1 = await asks();
    const ids = await js("BdbStore.list().then(l => l.filter(x => x.id.startsWith('egw:')).map(x => x.id).sort())");
    out.steps.one = { tidy: r1.tidy, renamed: r1.renamed, asks: a1, ids, added: r1.db.added };
    const ok1 = a1.length === 1 && r1.tidy.moved === 3 && r1.renamed.renamed.length === 1 && !has("egwbooks") &&
      has("e_books/KR/ko_DA.wdb") && has("e_books/EN/DA.wdb") && has("e_books/KR/ko_COL.wdb") &&
      !has("egwbooks/ko_DA.wdb") && !has("DA.wdb") && !has("받은것/ko_COL.wdb") &&
      ["egw:DA", "egw:ko_COL", "egw:ko_DA"].every(x => ids.includes(x));

    await answer(true);
    const r2 = await rereg(); await sameDir(); const a2 = await asks();
    out.steps.two = { tidy: r2.tidy, asks: a2 };
    const ok2 = a2.length === 0 && r2.tidy.moved === 0;

    fs.copyFileSync(path.join(dir, "e_books", "KR", "ko_DA.wdb"), path.join(dir, "ko_DA.wdb"));   // 자리에 이미 있는 이름
    await answer(true);
    const r3 = await rereg(); await sameDir(); const a3 = await asks();
    await answer(true);
    const r3b = await rereg(); const a3b = await asks();
    out.steps.three = { tidy: r3.tidy, asks: a3, again: a3b.length };
    const ok3 = a3.length === 1 && r3.tidy.moved === 0 && r3.tidy.kept.length === 1 && has("ko_DA.wdb") && a3b.length === 0;

    fs.mkdirSync(path.join(dir, "더받은것"), { recursive: true });
    fs.copyFileSync(path.join(dir, "e_books", "EN", "DA.wdb"), path.join(dir, "더받은것", "GC.wdb"));
    await answer(false);
    const r4 = await rereg(); await sameDir(); const a4 = await asks();
    await answer(true);
    const r4b = await rereg(); const a4b = await asks();
    out.steps.four = { tidy: r4.tidy, asks: a4, again: a4b.length, stays: has("더받은것/GC.wdb") };
    const ok4 = a4.length === 1 && r4.tidy.declined === 1 && has("더받은것/GC.wdb") && a4b.length === 0;

    out.each = { ok1, ok2, ok3, ok4 };
    out.ok = !!(ok1 && ok2 && ok3 && ok4);
  } catch (e) {
    out.ok = false; out.error = String(e && e.stack || e);
  }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
