// PDF·epub 은 바꾸는 방식의 판(CONVERT_VER)이 오르면 날짜가 같아도 한 번 다시 들인다(v6.10.0 — A7·A8 고침을 이미 들인 책에도)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const store = {};
const ctx = { window: {}, console, TextDecoder,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  BdbStore: { has: async () => true } };
vm.runInNewContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + "\n;globalThis.__x = DatasetImport;", ctx);
const D = ctx.__x;

test("날짜가 같아도 바꾸는 방식의 판 기록이 없는 PDF·epub 은 다시 들인다 · 다른 자료는 그대로 건너뛴다", async () => {
  store["bible-bdb-mtime"] = JSON.stringify({ "ref:책": 100, "ref:소설": 100, "bdb:개역한글": 100 });
  assert.equal(await D.isUpToDate("책.pdf", 100), false);
  assert.equal(await D.isUpToDate("소설.epub", 100), false);
  assert.equal(await D.isUpToDate("개역한글.bdb", 100), true);
  store["bible-bdb-convver"] = JSON.stringify({ "ref:책": 2, "ref:소설": 1 });
  assert.equal(await D.isUpToDate("책.pdf", 100), true);              // 지금 판으로 바꾼 책
  assert.equal(await D.isUpToDate("소설.epub", 100), false);          // 옛 판으로 바꾼 책 — 다시
});
