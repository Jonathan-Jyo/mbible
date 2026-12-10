// 열린 자료 한도(v6.11.0, 2차 A2) — reader.html 의 openBdb·trimBdbs 를 그대로 꺼내 돌린다
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../reader.html", import.meta.url), "utf8");
const from = html.indexOf("const _sqlUse = {};");
const to = html.indexOf("function bdbTable(db)");
assert.ok(from > 0 && to > from, "openBdb 묶음을 찾지 못함");
const SRC = html.slice(from, to);
const MB = 1048576;

function setup({ gb = 2, sizes = {}, state = {} } = {}) {
  const closed = [];
  const ctx = {
    _sqlDbs: {}, state, closed,
    navigator: { deviceMemory: gb },
    _act: () => {},
    window: {},
    BdbStore: { getRaw: async (id) => ({ byteLength: sizes[id] || MB }), getBytes: async (id) => ({ byteLength: sizes[id] || MB }) },
    Uint8Array: function () {},
    initSql: async () => ({ Database: function () { this.close = () => closed.push(this.id); } }),
    Date,
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + "\nthis.openBdb = openBdb; this.closeBdb = closeBdb; this._sqlUse = _sqlUse;", ctx);
  return ctx;
}
const wait = (ms) => new Promise(r => setTimeout(r, ms));

test("한도(2GB 폰 120MB)를 넘으면 오래 안 쓴 것부터 닫는다", async () => {
  const c = setup({ sizes: { "cmt:a": 70 * MB, "cmt:b": 47 * MB, "cmt:c": 39 * MB } });
  await c.openBdb("cmt:a"); c._sqlUse["cmt:a"].at -= 60000;
  await c.openBdb("cmt:b"); c._sqlUse["cmt:b"].at -= 30000;
  await c.openBdb("cmt:c");                       // 70+47+39 = 156MB > 120MB
  assert.deepEqual(Object.keys(c._sqlDbs).sort(), ["cmt:b", "cmt:c"]);
});

test("지금 보는 주석·절 사이 주석·나란히 역본은 닫지 않는다", async () => {
  const c = setup({
    sizes: { "cmt:a": 70 * MB, "cmt:b": 47 * MB, "cmt:c": 39 * MB, "bdb:x": 30 * MB },
    state: { commentary: "cmt:a", inlineIds: ["cmt:b"], parallel: true, parVersions: ["bdb:x"] },
  });
  for (const id of ["cmt:a", "cmt:b", "bdb:x"]) { await c.openBdb(id); c._sqlUse[id].at -= 60000; }
  await c.openBdb("cmt:c");
  assert.deepEqual(Object.keys(c._sqlDbs).sort(), ["bdb:x", "cmt:a", "cmt:b", "cmt:c"]);
});

test("방금(5초 안) 쓴 것은 한도를 넘어도 남긴다", async () => {
  const c = setup({ sizes: { "cmt:a": 100 * MB, "cmt:b": 100 * MB } });
  await c.openBdb("cmt:a"); await c.openBdb("cmt:b");
  assert.equal(Object.keys(c._sqlDbs).length, 2);
});

test("다시 쓰면 마지막 쓴 때가 새로워진다", async () => {
  const c = setup({ sizes: { "cmt:a": 60 * MB, "cmt:b": 50 * MB, "cmt:c": 50 * MB } });
  await c.openBdb("cmt:a"); c._sqlUse["cmt:a"].at -= 60000;
  await c.openBdb("cmt:b"); c._sqlUse["cmt:b"].at -= 30000;
  await c.openBdb("cmt:a");                       // a 를 다시 씀 → b 가 더 오래됐다
  await wait(1); c._sqlUse["cmt:a"].at -= 10000;
  await c.openBdb("cmt:c");                       // 160MB > 120MB → b 를 닫는다
  assert.deepEqual(Object.keys(c._sqlDbs).sort(), ["cmt:a", "cmt:c"]);
});

test("메모리 큰 기기(8GB)는 한도가 넉넉하다", async () => {
  const c = setup({ gb: 8, sizes: { "cmt:a": 70 * MB, "cmt:b": 47 * MB, "cmt:c": 39 * MB } });
  for (const id of ["cmt:a", "cmt:b"]) { await c.openBdb(id); c._sqlUse[id].at -= 60000; }
  await c.openBdb("cmt:c");
  assert.equal(Object.keys(c._sqlDbs).length, 3);
});

test("closeBdb 는 닫고 기록도 지운다", async () => {
  const c = setup();
  await c.openBdb("bdb:k");
  c.closeBdb("bdb:k");
  assert.equal(c._sqlDbs["bdb:k"], undefined);
  assert.equal(c._sqlUse["bdb:k"], undefined);
  c.closeBdb("bdb:없음");                          // 없는 것을 닫아도 탈이 없다
});

// v6.12.0 — 같은 자료를 두 곳에서 함께 열면 한 번만 연다
test("같은 자료를 동시에 열어도 한 번만 꺼낸다", async () => {
  const c = setup();
  let n = 0; const orig = c.BdbStore.getRaw; c.BdbStore.getRaw = async (id) => { n++; return orig(id); };
  const [a, b] = await Promise.all([c.openBdb("cmt:z"), c.openBdb("cmt:z")]);
  assert.equal(a, b); assert.equal(n, 1);
});
