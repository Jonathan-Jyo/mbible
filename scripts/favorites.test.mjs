// 즐겨듣기·자료 목록 바로잡기(v5.44.0, 2026-12-05 대표 요청 1~5) — node --test scripts/favorites.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k)
  };
}
// 시계는 부를 때마다 1ms 씩 간다 — 같은 1ms 안에 ♥ 두 번이 같은 때로 묶여 순서가 흔들리던 것(시험만의 일)
let tick = 1_000_000;
class StepDate extends Date { static now() { return ++tick; } }
function load(file, name, ls) {
  const ctx = { window: { addEventListener() {} }, console, localStorage: ls, Intl, Date: StepDate, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(new URL("../" + file, import.meta.url), "utf8") + `\n;globalThis.__x = ${name};`, ctx);
  return ctx.__x;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

// ── 2 ❤️ 즐겨듣기 — ♥ 한 순서대로 모인다 ──
test("PraiseStore — 즐겨듣기는 ♥ 누른 순서, 빼면 빠진다", () => {
  const ls = fakeStorage({ "bible-praise-items": JSON.stringify([
    { id: "a", title: "다 와서 찬양해", tags: [] },
    { id: "b", title: "Amazing Grace", tags: [] },
    { id: "c", title: "옛 즐겨찾기", tags: [], favorite: true }          // 예전 ♥ — favAt 없음 → 맨 앞
  ]) });
  const P = load("js/praise-store.js", "PraiseStore", ls);
  assert.equal(P.CHANNELS[0].key, "♥");
  assert.equal(P.toggleFav("b"), true);
  assert.equal(P.toggleChannel("a", "♥"), true);                       // 🌙 시트의 채널 단추도 같은 일
  assert.deepEqual(plain(P.channelSongs("♥").map(x => x.id)), ["c", "b", "a"]);
  assert.ok(P.inChannel(P.items().find(x => x.id === "a"), "♥"));
  assert.deepEqual(plain(P.items().find(x => x.id === "a").tags), []);  // 태그는 건드리지 않는다
  assert.equal(P.toggleFav("b"), false);
  assert.deepEqual(plain(P.favSongs().map(x => x.id)), ["c", "a"]);
});

// ── 3 정렬 — 이름순은 가나다, 담은 순서는 모은 순서 그대로 ──
test("PraiseStore.sortSongs — 이름순·담은 순서", () => {
  const ls = fakeStorage({});
  const P = load("js/praise-store.js", "PraiseStore", ls);
  const songs = [{ title: "하늘" }, { title: "Amazing" }, { title: "가나" }];
  P.setListSort("name");
  assert.deepEqual(plain(P.sortSongs(songs).map(x => x.title)), ["가나", "하늘", "Amazing"]);
  P.setListSort("added");
  assert.deepEqual(plain(P.sortSongs(songs).map(x => x.title)), ["하늘", "Amazing", "가나"]);
});

// ── 5 목록 기억에만 있는 자료 — 실제 저장소와 맞춘다 ──
test("BdbStore.verify — 저장소에 없는 것은 목록에서 빼고, 기억에 없는 것은 더한다", async () => {
  const ls = fakeStorage({ "bible-bdb-meta": JSON.stringify([
    { id: "hym:찬미가", name: "찬미가", savedAt: 1 },                    // 알맹이가 없어진 것
    { id: "bdb:개역한글", name: "개역한글", savedAt: 2 }
  ]) });
  const B = load("js/bdb-store.js", "BdbStore", ls);
  const keys = ["bdb:개역한글", "cmt:만나주석"];
  B.db = async () => ({ transaction: () => ({ objectStore: () => ({ getAllKeys() {
    const req = {}; setTimeout(() => req.onsuccess({ target: { result: keys } })); return req;
  } }) }) });
  const list = await B.verify();
  assert.deepEqual(plain(list.map(x => x.id)), ["cmt:만나주석", "bdb:개역한글"]);
  assert.deepEqual(plain(JSON.parse(ls.getItem("bible-bdb-meta")).map(x => x.id)), ["bdb:개역한글", "cmt:만나주석"]);
});
