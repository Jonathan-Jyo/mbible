// 원어해설 | 성구사전 나란히 보기(v6.13.0) — 화면 폭으로 배치를 고르는 규칙과 켜지는 조건
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../js/org-split.js", import.meta.url), "utf8");

function load({ w, h, desktop = false, mini = false, orgMode = true, on = "1" }) {
  const store = { "bible-org-split": on };
  const win = { innerWidth: w, innerHeight: h, DESKTOP_EDITION: desktop, MINI_EDITION: mini, addEventListener() {} };
  const ctx = {
    window: win, state: { orgMode },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { getElementById: () => null, body: { classList: { toggle() {}, add() {}, remove() {} } } },
  };
  win.window = win;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return win.OrgSplit;
}

test("폰 세로는 위아래(stack), 태블릿 세로는 아래 두 칸(row), 넓은 화면은 세 칸(side)", () => {
  assert.equal(load({ w: 375, h: 812 }).layout(), "stack");
  assert.equal(load({ w: 430, h: 932 }).layout(), "stack");
  assert.equal(load({ w: 768, h: 1024 }).layout(), "row");
  assert.equal(load({ w: 820, h: 1180 }).layout(), "row");
  assert.equal(load({ w: 1280, h: 800 }).layout(), "side");
});

test("폰을 눕히면(높이 낮고 폭 700 넘음) 세 칸", () => {
  assert.equal(load({ w: 844, h: 390 }).layout(), "side");
  assert.equal(load({ w: 915, h: 412 }).layout(), "side");
  assert.equal(load({ w: 640, h: 360 }).layout(), "row");   // 아주 작은 폰 가로는 아래 두 칸
});

test("맥·윈도우(자기 칸)와 미니(원어 없음)에서는 켜지지 않는다", () => {
  assert.equal(load({ w: 1280, h: 800, desktop: true }).active(), false);
  assert.equal(load({ w: 375, h: 812, mini: true }).active(), false);
  assert.equal(load({ w: 375, h: 812 }).active(), true);
});

test("원어 보기가 아니거나 꺼 두면 켜지지 않는다", () => {
  assert.equal(load({ w: 375, h: 812, orgMode: false }).active(), false);
  assert.equal(load({ w: 375, h: 812, on: "0" }).active(), false);
});
