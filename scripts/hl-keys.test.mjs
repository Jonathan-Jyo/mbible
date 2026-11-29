// 형광펜 열쇠의 한글 꼴 맞추기(js/hl-keys.js) — node --test scripts/hl-keys.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const win = {};
vm.runInNewContext(fs.readFileSync(new URL("../js/hl-keys.js", import.meta.url), "utf8"), { window: win });
const plain = (x) => JSON.parse(JSON.stringify(x));   // vm 안에서 만든 물건은 원형이 달라 그대로는 견주지 못한다
const nfcKeyed = (o) => { const r = win.HlKeys.nfcKeyed(o); return { obj: r.changed ? plain(r.obj) : r.obj, changed: r.changed }; };
const nfcTimes = (o) => { const r = win.HlKeys.nfcTimes(o); return { obj: plain(r.obj), changed: r.changed }; };
const NFD = (s) => s.normalize("NFD");

// 맥 웹앱은 주석을 자모가 풀린 이름(NFD)으로 들였다 — 그 이름으로 적힌 형광펜이 NFC 이름의 주석에서 안 보였다(2026-11-30)
test("주석 이름이 NFD 인 형광펜을 NFC 이름 아래로 옮긴다", () => {
  const r = nfcKeyed({ [NFD("cmt:만나주석")]: { "2:12:29": { 3: "yellow" } } });
  assert.equal(r.changed, true);
  assert.deepEqual(Object.keys(r.obj), ["cmt:만나주석"]);
  assert.deepEqual(r.obj["cmt:만나주석"], { "2:12:29": { 3: "yellow" } });
});
test("NFD·NFC 두 벌은 하나로 — 같은 절이면 낱말마다 합친다", () => {
  const r = nfcKeyed({
    "cmt:만나주석": { "2:12:29": { 1: "yellow" }, "2:12:30": { 0: "green" } },
    [NFD("cmt:만나주석")]: { "2:12:29": { 5: "blue" }, "2:11:2": { 2: "yellow" } }
  });
  assert.deepEqual(Object.keys(r.obj), ["cmt:만나주석"]);
  assert.deepEqual(r.obj["cmt:만나주석"], { "2:12:29": { 1: "yellow", 5: "blue" }, "2:12:30": { 0: "green" }, "2:11:2": { 2: "yellow" } });
});
test("이미 NFC 면 바꾸지 않는다(changed false, 같은 물건)", () => {
  const o = { "cmt:만나주석": { "2:1:1": { 0: "yellow" } }, "cmt:EGW인덱스": {} };
  const r = nfcKeyed(o);
  assert.equal(r.changed, false); assert.equal(r.obj, o);
});
test("칠한 때 열쇠(cmt|주석|권:장:절)도 NFC 로, 겹치면 더 늦은 때", () => {
  const r = nfcTimes({
    [`cmt|${NFD("cmt:만나주석")}|2:12:29`]: { at: 5, ref: "a" },
    "cmt|cmt:만나주석|2:12:29": { at: 3, ref: "b" },
    "egw|egw:ko_DA|3|1": { at: 1, ref: "c" }
  });
  assert.equal(r.changed, true);
  assert.deepEqual(r.obj, { "cmt|cmt:만나주석|2:12:29": { at: 5, ref: "a" }, "egw|egw:ko_DA|3|1": { at: 1, ref: "c" } });
});
test("엉터리 값은 그대로 둔다", () => {
  assert.deepEqual(plain(nfcKeyed(null)), { obj: {}, changed: false });
  assert.deepEqual(nfcTimes("x"), { obj: {}, changed: false });
});
