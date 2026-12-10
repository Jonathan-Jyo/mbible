// 성구 줄 본문 역본 = 원어 자료(코드역본)의 짝 역본(v6.13.1) — 강조할 낱말이 그 역본의 낱말이라서
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../reader.html", import.meta.url), "utf8");
const from = html.indexOf("const ORG_PAIR =");
const to = html.indexOf("async function _concChapText(");
assert.ok(from > 0 && to > from);
const SRC = html.slice(from, to);
const VER_LABEL = { ko_han: "개역한글", ko_gae: "개역개정", ko_new: "새번역", en_nkjv: "NKJV", en_esv: "ESV", zh: "화합본", zh_trad: "화합본(번체)" };

function pick(orgId, { version = "ko_han", light = false } = {}) {
  const ctx = {
    state: { activeOrg: orgId, version }, VER_LABEL, window: { LIGHT_EDITION: light },
    BdbStore: { nameOf: (id) => { const s = String(id); const i = s.indexOf(":"); return i >= 0 ? s.slice(i + 1) : s; } },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + "\nthis.f = _concTextVersion;", ctx);
  return ctx.f();
}

test("개역개정S 면 개역개정, 개역한글S 면 개역한글 — 읽는 역본과 상관없이", () => {
  assert.equal(pick("org:개역개정S", { version: "ko_han" }), "ko_gae");
  assert.equal(pick("org:개역한글S", { version: "ko_gae" }), "ko_han");
  assert.equal(pick("org:개역개정S".normalize("NFD"), { version: "ko_han" }), "ko_gae");   // 맥에서 옮긴 자모 분리 이름
});

test("짝이 앱에 없는 자료(KJV_S · 원전분해)는 읽는 역본 그대로", () => {
  assert.equal(pick("org:KJV_S", { version: "en_esv" }), "en_esv");
  assert.equal(pick("org:원전분해", { version: "ko_han" }), "ko_han");
});

test("가벼운 판은 새번역 자료가 없어 읽는 역본으로", () => {
  assert.equal(pick("org:새번역S", { version: "ko_han" }), "ko_new");
  assert.equal(pick("org:새번역S", { version: "ko_han", light: true }), "ko_han");
});
