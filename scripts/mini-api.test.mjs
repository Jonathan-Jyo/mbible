// mini-api — 크롬 74 에 없는 기능을 확인 없이 쓰는 곳 찾기(2026-12-10, 2차 B2 권고)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { scanText, scanHtml } from "./mini-api.mjs";

const rules = (s) => scanText(s).map(x => x.rule);

test("확인 없이 쓰면 잡는다 — replaceAll · at · allSettled · structuredClone", () => {
  assert.deepEqual(rules('const a = s.replaceAll("a", "b");'), ["String.replaceAll"]);
  assert.deepEqual(rules("const last = arr.at(-1);"), ["Array/String.at"]);
  assert.deepEqual(rules("await Promise.allSettled(list);"), ["Promise.allSettled"]);
  assert.deepEqual(rules("const c = structuredClone(o);"), ["structuredClone"]);
});

test("있는지 먼저 확인하고 쓰는 꼴은 넘어간다", () => {
  assert.deepEqual(rules('if (typeof DecompressionStream === "undefined") return null; const d = new DecompressionStream("deflate-raw");'), []);
  assert.deepEqual(rules("ci.showPicker ? ci.showPicker() : ci.click();"), []);
  assert.deepEqual(rules('if (typeof Intl !== "undefined" && Intl.Segmenter) { const s = new Intl.Segmenter(l); }'), []);
  assert.deepEqual(rules('if ("wakeLock" in navigator) await navigator.wakeLock.request("screen");'), []);
});

test("그 줄이나 윗줄의 mini-ok 표시는 넘어간다 · 주석 줄은 보지 않는다", () => {
  assert.deepEqual(rules("await Promise.allSettled(x); // mini-ok: 미니엔 없는 화면"), []);
  assert.deepEqual(rules("// mini-ok: 찬미가는 미니에 없음\nconst c = structuredClone(o);"), []);
  assert.deepEqual(rules("// 예전에는 s.replaceAll(...) 을 썼다"), []);
});

test("html 은 일반 <script> 글만 보고 줄 번호는 html 그대로", () => {
  const html = '<div>replaceAll(</div>\n<script src="x.js"></script>\n<script>\nconst a = b.replaceAll("x", "y");\n</script>';
  const f = scanHtml(html, "a.html");
  assert.equal(f.length, 1);
  assert.equal(f[0].line, 4);
});

// 미니에 실리는 원본(화면 html · js) — 지금 막지 않은 곳이 없어야 한다
test("지금 저장소의 화면·스크립트에 막지 않은 곳이 없다", () => {
  const root = new URL("../", import.meta.url);
  const found = [];
  for (const f of ["index.html", "reader.html", "listen.html", "praise.html", "player.html", "diag.html", "help.html", "webview-old.html"]) {
    found.push(...scanHtml(readFileSync(new URL(f, root), "utf8"), f));
  }
  for (const f of readdirSync(new URL("js/", root)).filter(n => n.endsWith(".js") && n !== "mini-polyfill.js")) {
    found.push(...scanText(readFileSync(new URL("js/" + f, root), "utf8"), "js/" + f));
  }
  assert.deepEqual(found.map(x => `${x.file}:${x.line} ${x.rule}`), []);
});
