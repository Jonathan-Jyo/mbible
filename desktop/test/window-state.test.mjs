import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { initialBounds, DEFAULT_W, MIN_W, MIN_H } = createRequire(import.meta.url)("../lib/window-state.js");

const MAC = [{ x: 0, y: 25, width: 1440, height: 875 }];          // 화면 하나(메뉴 막대 아래)

test("기억이 없으면 세로로 긴 창 — 폭보다 높이가 크고, 화면 가운데", () => {
  const b = initialBounds(null, MAC);
  assert.equal(b.width, DEFAULT_W);
  assert.ok(b.height > b.width * 1.4, JSON.stringify(b));
  assert.ok(b.height <= 875);
  assert.equal(b.x, Math.round((1440 - b.width) / 2));
  assert.ok(b.y >= 25);
});
test("기억한 자리·크기를 그대로 쓴다", () => {
  assert.deepEqual(initialBounds({ x: 100, y: 60, width: 600, height: 820 }, MAC), { x: 100, y: 60, width: 600, height: 820 });
});
test("기억한 자리가 지금 화면 밖이면(모니터를 뺐다) 기본 세로 창", () => {
  const b = initialBounds({ x: 3000, y: 100, width: 600, height: 820 }, MAC);
  assert.equal(b.width, DEFAULT_W); assert.ok(b.x < 1440);
});
test("화면보다 크면 화면 안으로 줄인다 · 너무 작으면 최소 크기", () => {
  const big = initialBounds({ x: 0, y: 25, width: 3000, height: 3000 }, MAC);
  assert.ok(big.width <= 1440 && big.height <= 875);
  const small = initialBounds({ x: 10, y: 30, width: 50, height: 50 }, MAC);
  assert.equal(small.width, MIN_W); assert.equal(small.height, MIN_H);
});
test("엉터리 기억은 무시", () => {
  assert.equal(initialBounds({ x: "a", width: NaN }, MAC).width, DEFAULT_W);
});
