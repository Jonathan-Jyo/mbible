// 기기 사이 백업 옮기기(2026-12-03 대표 피드백 1~4) — node --test scripts/device-move.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const TA = (() => { const c = {}; vm.runInNewContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n;globalThis.__a = TjAreas;", c); return c.__a; })();

const NFD = (s) => s.normalize("NFD");
const plain = (x) => JSON.parse(JSON.stringify(x));
function fakeStorage(init) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m)
  };
}
function load(file, extra) {
  const ctx = Object.assign({ window: {}, console }, extra || {});
  vm.runInNewContext(fs.readFileSync(new URL("../" + file, import.meta.url), "utf8") + "\n;globalThis.__x = typeof BackupCore !== 'undefined' ? BackupCore : null;", ctx);
  return ctx;
}

// ── 1 같은 이름 두 벌 — 설정 속 자료 이름을 NFC 로 ──
test("NfcFix.fixStorage — 값·열쇠의 NFD 를 NFC 로, 두 벌이면 합친다", () => {
  const { window: w } = load("js/nfc-fix.js");
  const ls = fakeStorage({
    "bible-reader-inline-cmts": JSON.stringify([NFD("cmt:만나주석"), "cmt:만나주석", "cmt:EGW인덱스"]),
    "bible-reader-cmt": NFD("cmt:재림교주석"),
    "bible-bdb-mtime": JSON.stringify({ [NFD("cmt:만나주석")]: 5, "cmt:만나주석": 9 }),
    "other-app": NFD("만나"),
    "bible-reader-marks": JSON.stringify({ "1:1:1": { hl: "yellow" } })
  });
  const n = w.NfcFix.fixStorage(ls);
  const d = ls.dump();
  assert.equal(n, 3);
  assert.deepEqual(JSON.parse(d["bible-reader-inline-cmts"]), ["cmt:만나주석", "cmt:EGW인덱스"]);
  assert.equal(d["bible-reader-cmt"], "cmt:재림교주석");
  assert.deepEqual(JSON.parse(d["bible-bdb-mtime"]), { "cmt:만나주석": 9 });   // 더 큰 값(새것)
  assert.equal(d["other-app"], NFD("만나"));                                   // 이 앱 것(bible-)만
  assert.equal(w.NfcFix.fixStorage(ls), 0);                                    // 두 번째는 할 일 없음
});

// ── 2 기기 전용 음원 설정은 백업에 담지 않고, 옛 백업에 있어도 복원하지 않는다 ──
test("BackupCore — 기기 전용 설정은 collectLocal 에 없다", () => {
  const ls = fakeStorage({
    "bible-hymn-folder-idx2": "{}", "bible-hymn-folder-srcs": "[]", "bible-hymn-tree-name": "x", "bible-hymn-pick": "{}", "bible-hymn-src": "a",
    "bible-praise-link-names": "{}", "bible-hymn-role": "song", "bible-praise-items": "[]", "bible-hymn-packs": "{}"
  });
  const { __x: B } = load("js/backup-core.js", { localStorage: ls });
  assert.deepEqual(Object.keys(B.collectLocal(B.ALL_SCOPES)).sort(), ["bible-hymn-packs", "bible-hymn-role", "bible-praise-items"]);
  assert.ok(B.isDeviceKey("bible-hymn-folder-idx2"));
});

// ── 2 같은 곡이 두 줄 — 제목이 같으면 하나로, 예약·기록의 id 도 바꾼다 ──
test("BackupCore.mergePraise — 같은 제목은 이 기기 곡을 남기고 id 를 잇는다", () => {
  const { __x: B } = load("js/backup-core.js", { localStorage: fakeStorage({}) });
  const cur = [{ id: "t1", title: "호산나의 아카펠라8mp3", hasAudio: true, src: { at: "tj", path: "a/호산나.mp3" }, tags: ["호산나"] },
               { id: "t2", title: "acappella01", hasAudio: true }];
  const inc = [{ id: "p1", title: " 호산나의 아카펠라8mp3 ", hasAudio: true, favorite: true, src: { at: "tj", path: "b/호산나.mp3" }, tags: ["찬양(영어)"] },
               { id: "p2", title: "ACAPPELLA01", hasAudio: false },
               { id: "p3", title: "새 곡", hasAudio: false }];
  const r = plain(B.mergePraise(cur, inc));
  assert.deepEqual(r.items.map(x => x.id), ["t1", "t2", "p3"]);
  assert.equal(r.items[0].favorite, true);                 // 즐겨찾기·외움은 어느 쪽이든 남긴다
  assert.deepEqual(r.items[0].src, { at: "tj", path: "a/호산나.mp3" });   // 음원 자리는 이 기기 것
  assert.deepEqual(r.idMap, { p1: "t1", p2: "t2" });
});

test("NfcFix.dedupeBdb — NFD 열쇠는 NFC 로 옮기고, 둘 다 있으면 NFD 를 버린다 · 목록 캐시는 버린다", async () => {
  const { window: w } = load("js/nfc-fix.js");
  const data = new Map([[NFD("cmt:만나주석"), "A"], ["cmt:만나주석", "B"], [NFD("bdb:개역한글"), "C"], ["bdb:KJV", "D"]]);
  const store = {
    STORE: "bdbs", mini: () => false, nameOf: (id) => id.slice(id.indexOf(":") + 1),
    db: async () => ({ transaction: () => ({ objectStore: () => {
      const req = {}; setTimeout(() => req.onsuccess({ target: { result: [...data.keys()] } })); return { getAllKeys: () => req };
    } }) }),
    getBytes: async (k) => data.get(k), save: async (k, _n, b) => { data.set(k, b); }, remove: async (k) => { data.delete(k); }
  };
  assert.equal(await w.NfcFix.dedupeBdb(store), 2);
  assert.deepEqual(plain(Object.fromEntries(data)), { "cmt:만나주석": "B", "bdb:KJV": "D", "bdb:개역한글": "C" });
  assert.equal(await w.NfcFix.dedupeBdb(Object.assign({}, store, { mini: () => true })), 0);
  const ls = fakeStorage({ "bible-bdb-meta": JSON.stringify([{ id: NFD("cmt:만나주석") }, { id: "cmt:만나주석" }]) });
  w.NfcFix.fixStorage(ls);
  assert.equal(ls.getItem("bible-bdb-meta"), null);
});

// ── 3·4 재등록 — 대소문자 무시 · 빈 tojesus 면 다시 찾기 · 다른 기기 찬미가 목록 비우기 · 찬양 두 벌 ──
function loadTojesus({ volumes, items, hymnLinked }) {
  const ls = fakeStorage({});
  let cur = volumes[0];
  const calls = [];
  const P = {
    status: async () => ({ linked: true, ok: true, way: "auto", path: cur.path, tree: "file:" + cur.path, root: "", writable: true }),
    findDefault: async () => { const hit = volumes.find(v => v.files.some(f => f.path.includes("/"))) || volumes[0]; cur = hit; return { found: true, path: hit.path }; },
    ensureDirs: async () => { calls.push("ensureDirs:" + cur.path); return { ok: true }; },
    scan: async () => ({ files: cur.files, cut: false })
  };
  const Capacitor = { isNativePlatform: () => true, Plugins: { TojesusFolder: P, HymnTree: { saved: async () => ({ ok: false }) } } };
  let saved = items.slice();
  const PraiseStore = {
    items: () => saved.slice(), saveItems: (a) => { saved = a.slice(); },
    srcOf: (it) => it.src || { at: "app" }, youtubeId: (u) => (String(u || "").match(/youtu\.be\/([\w-]{11})/) || [])[1] || "",
    removeMany: (ids) => { const s = new Set(ids); const n = saved.length; saved = saved.filter(x => !s.has(x.id)); return n - saved.length; }
  };
  let cleared = 0;
  const HymnFolder = { isLinked: () => hymnLinked, clear: () => { cleared++; }, scan: async () => {}, count: () => 0 };
  const DatasetImport = {
    AREAS: [], AREA_KEYS: ["bethlehem", "a_bible", "e_books", "a_books", "a_sermon", "mr_hymnal", "praise", "attach", "_inbox"],
    areaOf: (top) => TA.areaOf(top), LEGACY_KEYS: Object.keys(TA.LEGACY),
    DB_EXT: /\.(bdb|sdb|cdb|dct|hdb|cmp|wdb)$/i, AUDIO_EXT: /\.(mp3|m4a|aac|ogg|wav|opus|flac)$/i,
    isUpToDate: async () => true, storeDb: async () => ({ ok: true })
  };
  const ctx = { window: { Capacitor, APP_VERSION: { name: "t" } }, Capacitor, PraiseStore, HymnFolder, DatasetImport, localStorage: ls, console, confirm: () => false, alert: () => {} };
  const src = fs.readFileSync(new URL("../js/tojesus-folder.js", import.meta.url), "utf8").split("\nconst TojesusUI")[0];
  vm.runInNewContext(src + "\n;globalThis.__T = Tojesus;", ctx);
  return { T: ctx.__T, calls, saved: () => saved, cleared: () => cleared };
}

test("재등록 — 대문자 구역(Praise·Bethlehem)도 읽고, 원본 없는 🚫 두 벌을 찾는다", async () => {
  const files = [{ path: "Praise/앨범/주 하나님.mp3", mtime: 0 }, { path: "BETHLEHEM/x.bdb", mtime: 0 }];
  const items = [
    { id: "a", title: "주 하나님", hasAudio: true, src: { at: "tj", path: "앨범/주 하나님.mp3" } },
    { id: "b", title: "주 하나님 ", hasAudio: true, src: { at: "tj", path: "옛앨범/주 하나님.mp3" } },
    { id: "c", title: "다른 곡", hasAudio: true, src: { at: "tj", path: "옛앨범/다른 곡.mp3" } }
  ];
  const t = loadTojesus({ volumes: [{ path: "/sd/Tojesus", files }], items, hymnLinked: false });
  const r = await t.T.reregister();
  assert.deepEqual(plain(r.stray), []);
  assert.equal(r.counts.praise, 1);
  assert.equal(r.counts.bethlehem, 1);
  assert.equal(r.praise.total, 1);
  assert.equal(r.praise.fresh, 1);
  assert.equal(r.praise.gone, 2);
  assert.deepEqual(plain(r.praise.twinIds), ["b"]);
  assert.equal(t.saved().find(x => x.id === "a").hasAudio, true);
  assert.equal(t.saved().find(x => x.id === "b").hasAudio, false);
});

test("재등록 — 잡힌 tojesus 가 비었으면 자료 든 다른 tojesus 로 옮기고, 이 기기에 없는 찬미가 목록은 비운다", async () => {
  const t = loadTojesus({
    volumes: [{ path: "/internal/tojesus", files: [{ path: "tojesus.json" }] }, { path: "/sd/Tojesus", files: [{ path: "praise/앨범/곡.mp3" }] }],
    items: [], hymnLinked: true
  });
  const r = await t.T.reregister();
  assert.equal(r.counts.praise, 1);
  assert.deepEqual(plain(t.calls), ["ensureDirs:/sd/Tojesus"]);     // 빈 내장 폴더에 구역 폴더를 만들지 않는다
  assert.equal(t.cleared(), 1);
  assert.equal(r.hymnCleared, true);
});

// ── 5.42.1 태블릿2 — 앱 안·고른 폴더 곡의 🚫 도 빼기 · 「KR」 폴더는 한국어 ──
test("재등록 — 음원 없는 앱 안 곡도 뺄 후보(유튜브 곡은 남김), tj 곡은 praise 칸이 비었으면 후보 아님", async () => {
  const items = [
    { id: "app1", title: "하루를 마치는 고요한 기도 찬송가", hasAudio: false, src: { at: "app" } },
    { id: "yt1", title: "유튜브 곡", hasAudio: false, youtube: "https://youtu.be/abcdefghijk", src: { at: "app" } },
    { id: "tj1", title: "옛 tj 곡", hasAudio: true, src: { at: "tj", path: "옛앨범/곡.mp3" } },
    { id: "ok1", title: "맑은 안식일 오후", hasAudio: true, src: { at: "app" } }
  ];
  const t = loadTojesus({ volumes: [{ path: "/sd/tojesus", files: [{ path: "bethlehem/x.bdb" }] }], items, hymnLinked: false });
  const r = await t.T.reregister();
  assert.equal(r.praise.total, 0);
  assert.deepEqual(plain(r.praise.goneIds), ["app1"]);     // tj1 은 praise 칸이 비어 묻지 않는다, yt1 은 유튜브로 들을 수 있다
  assert.equal(r.praise.gone, 2);
});

test("TjAudio.folderLang — 언어 약자 폴더 · 옛 기본 역본 값은 실제 언어로", () => {
  const ls = fakeStorage({ "bible-listen-bible-ver": JSON.stringify({ en: "KR" }) });
  const ctx = { window: {}, localStorage: ls, console };
  vm.runInNewContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/tj-audio.js", import.meta.url), "utf8") + "\n;globalThis.__A = TjAudio;", ctx);
  const A = ctx.__A;
  assert.deepEqual(["KR", "EN", "ID", "CN", "JP", "쉬운성경(4복음)", "NIV", "Terjemahan Baru"].map(A.folderLang),
                   ["ko", "en", "in", "zh", "ja", "ko", "en", "in"]);
  assert.equal(A.bibleVer("ko"), "KR");
});
