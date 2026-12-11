// v6.14.0 — tojesus 구역 새 이름(a_bible · e_books · a_books · a_sermon · mr_hymnal) — node --test scripts/tj-areas.test.mjs
//   옛 이름도 읽고 · 재등록이 묻고 폴더째 바꾸고 · 들은 자리 기록이 이어진다
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (rel) => fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
function loadAreas(ls) {
  const ctx = { console, localStorage: ls || fakeStorage() };
  vm.runInNewContext(read("js/tj-areas.js") + "\n;globalThis.__a = TjAreas;", ctx);
  return ctx.__a;
}

test("구역 이름 — 옛 이름은 새 이름으로, 대소문자는 가리지 않는다", () => {
  const A = loadAreas();
  assert.equal(A.areaOf("audiobible"), "a_bible");
  assert.equal(A.areaOf("EGWBooks"), "e_books");
  assert.equal(A.areaOf("ebooks"), "e_books");
  assert.equal(A.areaOf("audioegw"), "a_books");
  assert.equal(A.areaOf("audiosermon"), "a_sermon");
  assert.equal(A.areaOf("sdahymnal"), "mr_hymnal");
  assert.equal(A.areaOf("Praise"), "praise");
  assert.deepEqual(plain(A.dirsOf("e_books")), ["e_books", "ebooks", "egwbooks"]);
  assert.equal(A.renamePath("audiobible/KR/41_마가복음/09장.mp3"), "a_bible/KR/41_마가복음/09장.mp3");
  assert.equal(A.renamePath("a_bible/KR/x.mp3"), "a_bible/KR/x.mp3");
  assert.equal(A.renamePath("praise/앨범/1.mp3"), "praise/앨범/1.mp3");
  assert.equal(A.renamePath("audiobibleX/1.mp3"), "audiobibleX/1.mp3");    // 이름이 비슷하기만 한 폴더는 그대로
});

test("기록 옮기기 — 들은 자리는 앱을 열 때, 이어 듣기는 폴더를 바꾼 뒤에만", () => {
  const ls = fakeStorage({
    "bible-listen-pos": JSON.stringify({ "audiobible/KR/a.mp3": { pos: 30 }, "audioegw/KR/소망/1.mp3": { done: true }, "praise/x.mp3": { pos: 1 } }),
    "bible-listen-last": JSON.stringify({ list: ["audiobible/KR/a.mp3"], rel: "audiobible/KR/a.mp3" }),
    "play-log": JSON.stringify([{ id: "tj:audiosermon/목사/1.mp3" }])
  });
  const A = loadAreas(ls);
  assert.equal(A.migrateOnce(), 1);                                        // 들은 자리만
  assert.deepEqual(Object.keys(JSON.parse(ls.getItem("bible-listen-pos"))), ["a_bible/KR/a.mp3", "a_books/KR/소망/1.mp3", "praise/x.mp3"]);
  assert.match(ls.getItem("bible-listen-last"), /audiobible/);              // 아직 옛 폴더 — 그대로
  assert.equal(A.migrateOnce(), 0);                                        // 한 번만
  assert.equal(A.migrateSaved(ls), 2);                                     // 폴더를 바꾼 뒤(재등록이 부른다)
  assert.deepEqual(plain(JSON.parse(ls.getItem("bible-listen-last"))), { list: ["a_bible/KR/a.mp3"], rel: "a_bible/KR/a.mp3" });
  assert.equal(JSON.parse(ls.getItem("play-log"))[0].id, "tj:a_sermon/목사/1.mp3");
});

test("들은 자리 — 옛 이름 경로로 듣든 새 이름으로 듣든 같은 기록", () => {
  const ls = fakeStorage({});
  const ctx = { console, localStorage: ls };
  vm.runInNewContext(read("js/tj-areas.js") + "\n" + read("js/tj-audio.js") + "\n;globalThis.__t = TjAudio;", ctx);
  const T = ctx.__t;
  T.savePos("audiobible/KR/41/09장.mp3", 100, 300, false);                 // 폴더 이름을 아직 안 바꾼 기기
  assert.equal(T.resumeAt("a_bible/KR/41/09장.mp3"), 100);                 // 바꾼 뒤에도 이어 듣는다
  T.savePos("a_bible/KR/41/09장.mp3", 0, 300, true);
  assert.equal(T.countOf(T.posOf("audiobible/KR/41/09장.mp3")), 1);
  assert.deepEqual(Object.keys(T.positions()), ["a_bible/KR/41/09장.mp3"]);
  assert.match(T.titleOf("audiobible/개역한글/01_창세기/003.mp3"), /^창세기 3장/);   // 이름 붙이기도 옛 경로 그대로
  assert.match(T.titleOf("a_bible/개역한글/01_창세기/003.mp3"), /^창세기 3장/);
});

// ── 재등록이 묻고 폴더 이름을 바꾼다 ──────────────────────────────────────
function loadTojesus({ files, confirmAns, exists }) {
  const ls = fakeStorage({ "bible-listen-last": JSON.stringify({ list: ["audiobible/KR/a.mp3"], rel: "audiobible/KR/a.mp3" }) });
  let cur = files.map(p => ({ path: p, mtime: 1 }));
  const calls = [], asked = [];
  const rewrite = (from, to) => { cur = cur.map(f => (f.path.split("/")[0] === from ? { ...f, path: to + f.path.slice(from.length) } : f)); };
  const P = {
    status: async () => ({ linked: true, ok: true, way: "auto", path: "/t", tree: "file:/t", root: "", writable: true }),
    ensureDirs: async (o) => { calls.push("ensureDirs:" + o.names.join(",")); return {}; },
    scan: async () => ({ files: cur.slice(), cut: false }),
    renameDir: async ({ from, to }) => {
      calls.push(`renameDir:${from}>${to}`);
      if ((exists || []).includes(to) || cur.some(f => f.path.split("/")[0] === to)) return { ok: false, why: "exists" };
      rewrite(from, to); return { ok: true };
    },
    moveFile: async ({ from, to }) => {
      calls.push(`move:${from}>${to}`);
      if (cur.some(f => f.path === to)) return { ok: false, why: "exists" };   // 자리에 같은 이름 — 덮지 않는다
      cur = cur.map(f => (f.path === from ? { ...f, path: to } : f)); return { ok: true };
    },
    dropEmptyDir: async ({ rel }) => { calls.push("drop:" + rel); return { ok: false, why: "missing" }; }
  };
  const Capacitor = { isNativePlatform: () => true, Plugins: { TojesusFolder: P, HymnTree: { saved: async () => ({ ok: false }) } } };
  const base = { console, TextDecoder, localStorage: ls };
  const dctx = Object.assign({ window: {} }, base);
  vm.runInNewContext(read("js/tj-areas.js") + "\n" + read("js/dataset-import.js") + "\n;globalThis.__d = DatasetImport; globalThis.__a = TjAreas;", dctx);
  const DatasetImport = Object.assign({}, dctx.__d, { isUpToDate: async () => true, storeDb: async () => ({ ok: true }) });
  const ctx = Object.assign({ window: { Capacitor, APP_VERSION: { name: "t" } }, Capacitor, DatasetImport, TjAreas: dctx.__a,
    PraiseStore: { items: () => [], saveItems() {}, srcOf: () => ({ at: "app" }), youtubeId: () => "", removeMany: () => 0 },
    HymnFolder: { isLinked: () => false, clear() {}, scan: async () => {}, count: () => 0 },
    confirm: (m) => { asked.push(m); return confirmAns; }, alert: () => {} }, base);
  vm.runInNewContext(read("js/tojesus-folder.js").split("\nconst TojesusUI")[0] + "\n;globalThis.__T = Tojesus;", ctx);
  return { T: ctx.__T, calls, asked, ls, files: () => cur.map(f => f.path) };
}

test("재등록 — 옛 이름 폴더를 묻고 새 이름으로 바꾼다(빈 새 폴더를 만들기 전에) · 이어 듣기 기록도", async () => {
  const t = loadTojesus({ files: ["audiobible/KR/a.mp3", "audioegw/KR/소망/1.mp3", "egwbooks/ko_DA.wdb", "praise/앨범/1.mp3"], confirmAns: true });
  const r = await t.T.reregister();
  assert.match(t.asked[0], /audiobible\/ → a_bible\//);
  assert.deepEqual(t.calls.slice(0, 3), ["renameDir:audiobible>a_bible", "renameDir:audioegw>a_books", "renameDir:egwbooks>e_books"]);
  assert.ok(t.calls.indexOf("renameDir:egwbooks>e_books") < t.calls.findIndex(c => c.startsWith("ensureDirs:")));
  assert.ok(t.calls.includes("drop:sdahymnal"));                              // 파일 없는 옛 이름 폴더는 치운다
  assert.deepEqual(plain(r.renamed.renamed.map(x => x.from)), ["audiobible", "audioegw", "egwbooks"]);
  assert.equal(r.counts.a_bible, 1);
  assert.equal(r.audio.a_books.files, 1);
  assert.equal(JSON.parse(t.ls.getItem("bible-listen-last")).rel, "a_bible/KR/a.mp3");
});

test("재등록 — 새 이름 폴더에 이미 파일이 있으면 파일마다 옮긴다(ebooks + egwbooks → e_books)", async () => {
  const t = loadTojesus({ files: ["ebooks/egw/KR/DA.wdb", "egwbooks/ko_GC.wdb"], confirmAns: true });
  const r = await t.T.reregister();
  assert.ok(t.calls.includes("renameDir:ebooks>e_books"));
  assert.ok(t.calls.includes("renameDir:egwbooks>e_books"));
  assert.ok(t.calls.includes("move:egwbooks/ko_GC.wdb>e_books/ko_GC.wdb"));
  assert.equal(r.renamed.moved, 1);
  // 이어서 e_books 안 옛 칸 → 새 자리(제자리 옮기기 — 같은 confirm 으로 [확인])
  assert.ok(t.calls.includes("move:e_books/egw/KR/DA.wdb>e_books/KR/DA.wdb"));
  assert.ok(t.calls.includes("move:e_books/ko_GC.wdb>e_books/KR/ko_GC.wdb"));
  assert.deepEqual(t.files().sort(), ["e_books/KR/DA.wdb", "e_books/KR/ko_GC.wdb"]);
});

test("재등록 — [취소]면 옛 이름 그대로 읽고 다시 묻지 않는다", async () => {
  const t = loadTojesus({ files: ["audiobible/KR/a.mp3", "sdahymnal/연합회/반주/001.mp3"], confirmAns: false });
  const r = await t.T.reregister();
  assert.ok(!t.calls.some(c => c.startsWith("renameDir")));
  assert.equal(r.counts.a_bible, 1);                                          // 옛 이름도 그 구역으로 읽는다
  assert.equal(r.counts.mr_hymnal, 1);
  assert.deepEqual(plain(r.legacyDirs.map(x => x.from).sort()), ["audiobible", "sdahymnal"]);
  const n = t.asked.length;
  await t.T.reregister();
  assert.equal(t.asked.filter(m => /새 약속/.test(m)).length, 1);              // 두 번째에는 묻지 않는다
  assert.ok(t.asked.length >= n);
});

// ── 검토(v6.14.0)에서 고친 것 ──────────────────────────────────────────
test("기록 옮기기 — 앨범 이름이 옛 이름과 같아도(praise/ebooks/…) 건드리지 않고, 바꾼 폴더만 고른다", () => {
  const A = loadAreas();
  assert.equal(A.fixText('{"praise/ebooks/1.mp3":1,"audiobible/a.mp3":2}'), '{"praise/ebooks/1.mp3":1,"a_bible/a.mp3":2}');
  assert.equal(A.fixText('["audiobible/a.mp3","audioegw/KR/b.mp3"]', ["audioegw"]), '["audiobible/a.mp3","a_books/KR/b.mp3"]');
  assert.equal(A.fixText('"tj:audiosermon/x.mp3"', ["audiosermon"]), '"tj:a_sermon/x.mp3"');
});

test("들은 자리 — 백업을 되살려 옛 열쇠가 돌아와도 읽을 때 새 이름으로", () => {
  const ls = fakeStorage({ "bible-tj-areas-v1": "1" });
  const ctx = { console, localStorage: ls };
  vm.runInNewContext(read("js/tj-areas.js") + "\n" + read("js/tj-audio.js") + "\n;globalThis.__t = TjAudio;", ctx);
  ls.setItem("bible-listen-pos", JSON.stringify({ "audiobible/KR/a.mp3": { pos: 50, dur: 100 } }));   // 복원
  assert.equal(ctx.__t.resumeAt("a_bible/KR/a.mp3"), 50);
  assert.deepEqual(Object.keys(JSON.parse(ls.getItem("bible-listen-pos"))), ["a_bible/KR/a.mp3"]);
});

test("오디오 수 — 지난 재등록 요약(옛 열쇠도)으로 · 요약이 없으면 null", () => {
  const A = loadAreas();
  assert.equal(A.audioCounts(fakeStorage({})), null);
  assert.deepEqual(plain(A.audioCounts(fakeStorage({ "bible-tojesus-summary": JSON.stringify({ audio: { audiobible: { files: 3 }, a_sermon: { files: 2 } } }) }))),
    { a_bible: 3, a_books: 0, a_sermon: 2 });
});

test("제자리 옮기기 — 앱 안 이름이 바뀌는 자리로는 옮기지 않는다(옛 egw/KR 의 참고도서)", () => {
  const ctx = { window: {}, console, TextDecoder, localStorage: fakeStorage() };
  vm.runInNewContext(read("js/tj-areas.js") + "\n" + read("js/dataset-import.js") + "\n;globalThis.__d = DatasetImport;", ctx);
  const D = ctx.__d;
  const p = plain(D.tidyPlan(["e_books/egw/KR/성경사전.epub", "e_books/egw/KR/ko_DA.wdb", "e_books/ref/x.rdb"].map(path => ({ path }))));
  assert.deepEqual(p, [{ from: "e_books/egw/KR/ko_DA.wdb", to: "e_books/KR/ko_DA.wdb" }, { from: "e_books/ref/x.rdb", to: "e_books/x.rdb" }]);
});

test("재등록 — 파일마다 옮기다 일부가 남은 폴더의 이어 듣기 기록은 그대로", async () => {
  const t = loadTojesus({ files: ["a_bible/KR/a.mp3", "audiobible/KR/a.mp3"], confirmAns: true });
  const r = await t.T.reregister();   // a_bible 에 같은 이름이 있어 옛 파일이 남는다
  assert.ok(t.calls.includes("renameDir:audiobible>a_bible"));
  assert.ok(t.calls.includes("move:audiobible/KR/a.mp3>a_bible/KR/a.mp3"));
  assert.equal(r.renamed.kept.length, 1);
  assert.equal(JSON.parse(t.ls.getItem("bible-listen-last")).rel, "audiobible/KR/a.mp3");   // 기록은 옛 경로 그대로
});
