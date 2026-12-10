"use strict";
// A2-③ 실물 시험(v6.12.0) — 큰 주석·원어·사전을 필요한 쪽만 읽는다
//   `DESKTOP_E2E_CASE=lazycmt DESKTOP_E2E_TJ=<…/tojesus> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   시험용 tojesus: bethlehem/<큰 주석>.cdb · 원전분해.sdb · HebGrkKo.dct · ebooks/egw/KR/ko_GC.wdb (진짜 자료 사본)
//   같은 질의를 ① 필요한 쪽만 읽는 길(bible-db-lazy=1) ② 예전 통째 길(=0) 로 돌려 답이 같은지 견준다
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
    out.kinds = await js("BdbStore.list().then(l => Promise.all(l.map(async x => { const r = await BdbStore.getRaw(x.id); return x.id + (r instanceof Blob ? ' Blob ' : ' 바이트 ') + Math.round((r.size || r.byteLength) / 1048576) + 'MB'; })))");
    const heap = () => js("(window.gc && gc(), performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1)");
    const probe = `(async () => {
      const l = await BdbStore.list();
      const cmt = l.filter(x => x.id.startsWith('cmt:')).sort((a, b) => a.id.localeCompare(b.id))[0].id;
      const org = l.find(x => x.id.startsWith('org:')).id;
      const dct = l.find(x => x.id.startsWith('dct:')).id;
      const o = {};
      const t0 = performance.now();
      const ch = await fetchCmtChapter(cmt, 43, 3);
      o.cmtVerses = Object.keys(ch).length; o.cmt16 = String(ch[16] || '').slice(0, 40);
      o.msCmt = Math.round(performance.now() - t0);
      const t1 = performance.now();
      const db = await openBdb(org);
      const r = await db.exec('SELECT book, chapter, verse FROM "' + bdbTable(db) + '" WHERE btext LIKE ? ORDER BY book, chapter, verse', ['%<WH3117>%']);
      o.concH3117 = r.length ? r[0].values.length : 0; o.concFirst = r.length ? r[0].values[0].join(':') : '';
      o.msConc = Math.round(performance.now() - t1);
      const d = await openBdb(dct);
      const dr = await d.exec("SELECT dtext FROM Lexicon WHERE scode='H3117' LIMIT 1");
      o.dict = dr.length ? String(dr[0].values[0][0]).slice(0, 40) : '';
      const t2 = performance.now();
      const idx = await buildStrongIndex(org);
      o.strongKeys = Object.keys(idx).length;
      o.msStrong = Math.round(performance.now() - t2);
      // 화잇 책(작아서 보통은 통째지만, 강제하면 필요한 쪽만) — 쪽 읽기·장 목록
      const egw = (l.find(x => x.id.startsWith('egw:ko_')) || l.find(x => x.id.startsWith('egw:')) || {}).id;
      if (egw) {
        const f = await egwFetch(egw, 5);
        o.egwPage = f ? [f.got, String(f.ptext || '').slice(0, 30)].join(' ') : '';
        const edb = await openBdb(egw);
        o.egwChapters = (await egwChapters(edb, egw)).length;
        delete _egwTocCache[egw];
      }
      const ids = [cmt, org, dct].concat(egw ? [egw] : []);
      o.lazy = ids.map(id => !!(_sqlDbs[id] && _sqlDbs[id].lazy));
      ids.forEach(id => { closeBdb(id); delete _strongIdx[id]; });
      Object.keys(_cmtChapCache).forEach(k => delete _cmtChapCache[k]);
      return o;
    })()`;
    await mainWin.loadURL("app://local/reader.html"); await sleep(2500);
    await js("localStorage.setItem('bible-db-lazy', '1'); 1");
    out.heapBeforeLazy = await heap();
    out.lazy = await js(probe);
    out.heapAfterLazy = await heap();
    await mainWin.loadURL("app://local/reader.html"); await sleep(2500);
    await js("localStorage.setItem('bible-db-lazy', '0'); 1");
    out.heapBeforeMem = await heap();
    out.mem = await js(probe);
    out.heapAfterMem = await heap();
    await js("localStorage.removeItem('bible-db-lazy'); 1");
    const same = ["cmtVerses", "cmt16", "concH3117", "concFirst", "dict", "strongKeys", "egwPage", "egwChapters"].every(k => out.lazy[k] === out.mem[k]);
    const ok1 = out.lazy.lazy.every(Boolean) && !out.mem.lazy.some(Boolean);
    const ok2 = same && out.lazy.cmtVerses > 0 && out.lazy.concH3117 > 100 && out.lazy.dict && out.lazy.strongKeys > 1000;
    out.each = { lazyUsed: ok1, sameAnswers: ok2 }; out.ok = !!(ok1 && ok2);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
