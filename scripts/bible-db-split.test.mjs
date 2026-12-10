// 내장 성경을 역본별 파일로 나눔(v6.11.0, 2차 A2) — BibleDB 가 역본 하나씩 받는지
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import vm from "node:vm";

const ROOT = new URL("../", import.meta.url);
const SRC = readFileSync(new URL("js/bible-db.js", ROOT), "utf8");
const VERS = ["ko_han", "ko_gae", "ko_new", "en_nkjv", "en_esv", "ja", "zh", "zh_trad", "in"];

function load(missing = new Set()) {
  const asked = [];
  const ctx = {
    asked,
    fetch: async (url) => {
      const path = String(url).split("?")[0];
      asked.push(path);
      const ver = path.split("/")[2];
      const file = new URL(path, ROOT);
      if (missing.has(ver) || !existsSync(file)) return { ok: false, status: 404 };
      return { ok: true, status: 200, json: async () => JSON.parse(readFileSync(file, "utf8")) };
    },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + "\nthis.BibleDB = BibleDB;", ctx);
  return ctx;
}

test("아홉 역본 모두 66권씩 있고 옛 합본은 없다", () => {
  for (const v of VERS) assert.equal(readdirSync(new URL(`data/bible-db/${v}/`, ROOT)).filter(f => f.endsWith(".json")).length, 66, v);
  assert.equal(readdirSync(new URL("data/bible-db/", ROOT)).filter(f => /^\d\d\.json$/.test(f)).length, 0);
});

test("한 역본만 받는다 — 시편 개역한글은 0.5MB 아래", async () => {
  const c = load();
  const b = await c.BibleDB.fetchVer(19, "ko_han");
  assert.ok(b.verses["23.1"].includes("여호와"));
  assert.deepEqual(c.asked, ["data/bible-db/ko_han/19.json"]);
  assert.ok(readFileSync(new URL("data/bible-db/ko_han/19.json", ROOT)).length < 512 * 1024);
});

test("암송 조회는 다섯 언어 역본을 함께 받아 붙인다", async () => {
  const c = load();
  const r = await c.BibleDB.lookup("요 3:16-17", { ko: "ko_gae", en: "en_esv", zh: "zh_trad" });
  assert.deepEqual(Object.keys(r.verses).sort(), ["en", "in", "ja", "ko", "zh"]);
  assert.equal(r.versions.en, "en_esv");
  assert.equal(r.versions.zh, "zh_trad");
  assert.ok(r.verses.ko.includes("하나님이 세상을"));
  assert.equal(r.refs.ko, "요 3:16-17");
});

test("판에 없는 역본(가벼운 판의 번체 등)은 빼고 나머지로 답한다", async () => {
  const c = load(new Set(["zh_trad", "ja", "in"]));
  const r = await c.BibleDB.lookup("요 3:16", { ko: "ko_han", zh: "zh_trad" });
  assert.deepEqual(Object.keys(r.verses).sort(), ["en", "ko"]);
});

test("받은 책은 최근 24개까지만 기억한다", async () => {
  const c = load();
  for (let b = 1; b <= 30; b++) await c.BibleDB.fetchVer(b, "ko_han");
  c.asked.length = 0;
  await c.BibleDB.fetchVer(30, "ko_han");          // 최근 것 — 다시 받지 않는다
  assert.equal(c.asked.length, 0);
  await c.BibleDB.fetchVer(1, "ko_han");           // 오래된 것 — 다시 받는다
  assert.deepEqual(c.asked, ["data/bible-db/ko_han/01.json"]);
});
