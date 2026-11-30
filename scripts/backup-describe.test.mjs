// 복원 창이 보여 줄 백업 설명(BackupCore.describe) — node --test scripts/backup-describe.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { localStorage: { length: 0, key: () => null, getItem: () => null, setItem() {} }, console, Date };
vm.runInNewContext(fs.readFileSync(new URL("../js/backup-core.js", import.meta.url), "utf8") + "\n;globalThis.BackupCore = BackupCore;", ctx);
const { describe } = ctx.BackupCore;

test("만든 때를 날짜·시각으로(이 기기 시간대)", () => {
  const at = new Date(2026, 10, 30, 8, 9).getTime();
  const d = describe({ exportedAt: at, scopes: ["reader"] });
  assert.equal(d.when, "2026년 11월 30일 08:09");
  assert.equal(d.whenShort, "11월 30일");
});
test("전체 백업이면 「전체」, 일부면 앱 이름", () => {
  assert.equal(describe({ exportedAt: 1, scopes: ["reader", "memorize", "pray", "praise", "listen", "share", "hub"] }).what, "전체");
  assert.equal(describe({ exportedAt: 1, scopes: ["reader"] }).what, "성경읽기");
  assert.equal(describe({ exportedAt: 1, scopes: ["pray", "praise"] }).what, "매일기도 · 매일찬양");
});
test("범위가 없던 옛 백업은 전체로 · 만든 때를 모르면 「날짜 모름」", () => {
  const d = describe({});
  assert.equal(d.what, "전체"); assert.equal(d.when, "날짜 모름");
});
test("찬양 음원을 담았는지", () => {
  assert.equal(describe({ exportedAt: 1, includeHeavy: true }).heavy, true);
  assert.equal(describe({ exportedAt: 1 }).heavy, false);
});
