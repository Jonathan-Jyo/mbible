#!/usr/bin/env node
// ============================================================================
// mini-api — 소형폰 판(mini, WebView 74)에 **없는 기능(API)** 을 쓰는 코드를 빌드 때 잡는다 (2026-12-10, 2차 B2 권고)
// ----------------------------------------------------------------------------
// mini-transpile 은 「크롬 74가 읽을 수 있는 문법인가」만 본다. 문법은 맞아도 그 기능이 크롬 74에 없으면
// (예: Promise.allSettled 는 76, replaceAll 은 85) 실행할 때 오류가 나 화면이 멈춘다 — 실기기 확인 없이는 모른다.
// 여기서는 그런 기능의 이름을 찾아, **있는지 먼저 확인하고 쓰는 꼴**(typeof X · X ? … · && X)이 아니면 알린다.
//
//   · 막아도 되는 곳은 그 줄이나 바로 윗줄에 `mini-ok` 라고 적는다(왜 괜찮은지 함께 — 예: 「찬미가는 미니에 없음」)
//   · js/mini-polyfill.js 가 채우는 기능(Blob.text·arrayBuffer)은 목록에 없다
//   · CSS(clamp·:is 등)는 보지 않는다 — 옛 브라우저는 모르는 선언을 버리고 앞 선언을 쓴다. 칸 띄우기(gap)는 mini-cssfix 가 맡는다
//
//   node scripts/mini-api.mjs <폴더>     — build-mini.sh 가 문법 바꾸기(주석이 지워지기) 전에 부른다
// ============================================================================
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// { 이름, 찾는 식, 크롬 판, 확인할 이름 } — 글 안에 「typeof 이름 · 이름 ? · && 이름 · 이름 === "undefined" · "이름" in」 이 있으면
// 있는지 먼저 확인하고 쓰는 꼴로 보고 넘어간다
export const RULES = [
  { rule: "String.replaceAll", rx: /\.replaceAll\(/, chrome: 85, tok: "replaceAll" },
  { rule: "Array/String.at", rx: /\.at\(\s*-?[\w$]/, chrome: 92, tok: "at" },
  { rule: "Object.hasOwn", rx: /\bObject\.hasOwn\(/, chrome: 93, tok: "Object.hasOwn" },
  { rule: "structuredClone", rx: /\bstructuredClone\(/, chrome: 98, tok: "structuredClone" },
  { rule: "Promise.allSettled", rx: /\bPromise\.allSettled\(/, chrome: 76, tok: "Promise.allSettled" },
  { rule: "Promise.any", rx: /\bPromise\.any\(/, chrome: 85, tok: "Promise.any" },
  { rule: "Promise.withResolvers", rx: /\bPromise\.withResolvers\(/, chrome: 119, tok: "Promise.withResolvers" },
  { rule: "AggregateError", rx: /\bAggregateError\b/, chrome: 85, tok: "AggregateError" },
  { rule: "Array.findLast", rx: /\.findLast(Index)?\(/, chrome: 97, tok: "findLast" },
  { rule: "Array.toSorted/toReversed/toSpliced", rx: /\.to(Sorted|Reversed|Spliced)\(/, chrome: 110, tok: "toSorted" },
  { rule: "Object.groupBy/Map.groupBy", rx: /\b(Object|Map)\.groupBy\(/, chrome: 117, tok: "groupBy" },
  { rule: "Element.replaceChildren", rx: /\.replaceChildren\(/, chrome: 86, tok: "replaceChildren" },
  { rule: "crypto.randomUUID", rx: /\brandomUUID\(/, chrome: 92, tok: "randomUUID" },
  { rule: "AbortSignal.timeout/any", rx: /\bAbortSignal\.(timeout|any)\(/, chrome: 103, tok: "AbortSignal.timeout" },
  { rule: "DecompressionStream", rx: /\bnew\s+DecompressionStream\b/, chrome: 80, tok: "DecompressionStream" },
  { rule: "CompressionStream", rx: /\bnew\s+CompressionStream\b/, chrome: 80, tok: "CompressionStream" },
  { rule: "Blob.stream", rx: /\.stream\(\)/, chrome: 76, tok: "DecompressionStream" },
  { rule: "Intl.Segmenter", rx: /\bnew\s+Intl\.Segmenter\b/, chrome: 87, tok: "Intl.Segmenter" },
  { rule: "Intl.DisplayNames", rx: /\bnew\s+Intl\.DisplayNames\b/, chrome: 81, tok: "Intl.DisplayNames" },
  { rule: "WeakRef/FinalizationRegistry", rx: /\bnew\s+(WeakRef|FinalizationRegistry)\b/, chrome: 84, tok: "WeakRef" },
  { rule: "navigator.wakeLock", rx: /\bnavigator\.wakeLock\.request\(/, chrome: 84, tok: "wakeLock" },
  { rule: "HTMLInputElement.showPicker", rx: /\.showPicker\(\)/, chrome: 99, tok: "showPicker" },
  { rule: "URL.canParse", rx: /\bURL\.canParse\(/, chrome: 120, tok: "URL.canParse" },
  { rule: "module Worker", rx: /new\s+Worker\([^)]*type\s*:\s*["']module["']/, chrome: 80, tok: "" },
];

function guardRx(tok) {
  if (!tok) return null;
  const t = tok.replace(/\./g, "\\.");
  return new RegExp(`typeof\\s+[\\w$.]*\\b${t}\\b|\\b${t}\\s*\\?|&&\\s*[\\w$.]*\\b${t}\\b|\\b${t}\\s*===?\\s*["']undefined["']|["']${t}["']\\s+in\\b|\\(\\s*[\\w$.]*\\b${t}\\s*\\)`);
}

/** 글 하나에서 찾는다 — [{ rule, chrome, line, text }] (막지 않아도 되는 곳은 뺀다) */
export function scanText(text, file = "") {
  const lines = String(text).split("\n");
  const out = [];
  for (const { rule, rx, chrome, tok } of RULES) {
    if (!rx.test(text)) continue;
    const g = guardRx(tok);
    const guarded = g ? g.test(text) : false;
    lines.forEach((ln, i) => {
      if (!rx.test(ln)) return;
      if (/mini-ok/.test(ln) || (i > 0 && /mini-ok/.test(lines[i - 1]))) return;
      if (guarded) return;
      if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;              // 주석 줄
      out.push({ file, rule, chrome, line: i + 1, text: ln.trim().slice(0, 140) });
    });
  }
  return out;
}

const SCRIPT_RE = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
/** html 안 일반 <script> 글만 — 줄 번호는 html 의 줄 그대로 */
export function scanHtml(html, file = "") {
  const blanked = html.replace(/[\s\S]/g, (c) => (c === "\n" ? "\n" : " "));
  let js = blanked.split("");
  let m;
  while ((m = SCRIPT_RE.exec(html))) {
    if (/\ssrc\s*=/i.test(m[1] || "")) continue;
    const start = m.index + m[0].indexOf(">") + 1;
    for (let i = 0; i < m[2].length; i++) js[start + i] = m[2][i];
  }
  return scanText(js.join(""), file);
}

/** 폴더 하나(www-mini) — 맨 위 *.html 과 js/*.js */
export async function scanDir(dir) {
  const found = [];
  for (const f of (await readdir(dir)).filter(n => n.endsWith(".html"))) {
    found.push(...scanHtml(await readFile(join(dir, f), "utf8"), f));
  }
  const jsDir = join(dir, "js");
  if (existsSync(jsDir)) {
    for (const f of (await readdir(jsDir)).filter(n => n.endsWith(".js") && n !== "mini-polyfill.js")) {
      found.push(...scanText(await readFile(join(jsDir, f), "utf8"), "js/" + f));
    }
  }
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2];
  if (!dir || !existsSync(dir)) { console.error("쓰기: node scripts/mini-api.mjs <www-mini 폴더>"); process.exit(2); }
  const found = await scanDir(dir);
  if (!found.length) { console.log("  크롬 74 에 없는 기능 — 막지 않은 곳 없음"); process.exit(0); }
  console.error(`  ✗ 크롬 74 에 없는 기능을 확인 없이 쓰는 곳 ${found.length}곳 — 미니(S45 Pro)에서 멈출 수 있다`);
  for (const f of found) console.error(`    ${f.file}:${f.line}  ${f.rule}(크롬 ${f.chrome}+)  ${f.text}`);
  console.error("  → 있는지 먼저 확인하고 쓰거나(typeof · ?), 미니에서 닿지 않는 길이면 그 줄에 `mini-ok: 까닭` 을 적는다");
  process.exit(1);
}
