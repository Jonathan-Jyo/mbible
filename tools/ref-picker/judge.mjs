// 참고도서 판정 — 「참고도서 고르기」·「tojesus로 보내기」가 함께 쓴다(앱 js/pdf-rdb.js 와 같은 판정)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "..", "..");                    // 저장소(항상예수께로)
const require = createRequire(path.join(ROOT, "package.json"));
const pdfjs = require("pdfjs-dist/legacy/build/pdf.js");

// 앱과 같은 판정 — js/pdf-rdb.js 를 그대로 싣는다(isOcrScan · itemsToLines)
const appCtx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/pdf-rdb.js"), "utf8"), appCtx);
const PdfRdb = appCtx.window.PdfRdb;
// epub 은 앱에 든 JSZip 으로 연다
const zipMod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "lib/jszip.min.js"), "utf8"),
  { module: zipMod, exports: zipMod.exports, setTimeout, clearTimeout, setImmediate, Promise, Uint8Array, ArrayBuffer, TextDecoder, TextEncoder });
const JSZip = zipMod.exports;

const SCAN_PROBE = 12, SCAN_CHARS = 20;                         // js/pdf-rdb.js 와 같은 값
const EPUB_MIN_TEXT = 3000, EPUB_PICS = 5;                      // 글자가 이보다 적고 그림이 많으면 그림 위주

// ── 판정 ────────────────────────────────────────────────────────────────
export async function judgePdf(file) {
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported: false, verbosity: 0,
      cMapUrl: path.join(ROOT, "lib/pdfjs/cmaps") + "/", cMapPacked: true, disableFontFace: true }).promise;
  } catch (e) {
    return { ok: false, kind: "열지 못함", why: /password/i.test(String(e && e.message)) ? "암호가 걸린 PDF" : "깨졌거나 PDF 가 아님" };
  }
  try {
    const n = doc.numPages;
    if (await PdfRdb.isOcrScan(pdfjs, doc)) return { ok: false, kind: "스캔(기계 글자층)", why: "스캔 그림 위에 OCR 글자가 덧붙음 — 오타가 많아 전용 리더기로", pages: n };
    let chars = 0; const probe = Math.min(SCAN_PROBE, n);
    for (let i = 1; i <= probe; i++) {
      const page = await doc.getPage(i);
      const lines = PdfRdb.itemsToLines((await page.getTextContent()).items);
      chars += lines.reduce((a, l) => a + l.t.replace(/\s/g, "").length, 0);
      page.cleanup();
    }
    if (chars / Math.max(1, probe) < SCAN_CHARS) return { ok: false, kind: "스캔(글자 없음)", why: "그림뿐인 PDF — 전용 리더기로", pages: n };
    return { ok: true, kind: "글자 PDF", why: `쪽당 글자 ${Math.round(chars / probe)}자 안팎`, pages: n };
  } finally { try { await doc.destroy(); } catch (e) { /* 이미 닫힘 */ } }
}

export async function judgeEpub(file) {
  let zip;
  try { zip = await JSZip.loadAsync(fs.readFileSync(file)); }
  catch (e) { return { ok: false, kind: "열지 못함", why: "깨졌거나 epub 이 아님" }; }
  const names = Object.keys(zip.files);
  const enc = zip.file("META-INF/encryption.xml");
  if (enc && /EncryptedData/i.test(await enc.async("string"))) return { ok: false, kind: "잠긴 epub", why: "저작권 잠금(DRM) — 글자를 읽을 수 없음" };
  let text = 0;
  for (const n of names.filter(x => /\.x?html?$/i.test(x))) {
    const s = await zip.file(n).async("string");
    text += s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s/g, "").length;
  }
  const pics = names.filter(x => /\.(jpe?g|png|gif|webp|svg)$/i.test(x)).length;
  if (text < EPUB_MIN_TEXT && pics >= EPUB_PICS) return { ok: false, kind: "그림 위주 epub", why: `글자 ${text}자 · 그림 ${pics}장 — 전용 리더기로` };
  if (!text) return { ok: false, kind: "글자 없는 epub", why: "본문 글자가 없음" };
  return { ok: true, kind: "epub", why: `글자 ${Math.round(text / 1000)}천 자${pics ? ` · 그림 ${pics}장(앱에는 빠짐)` : ""}` };
}

// 저장소의 앱 코드 하나를 싣는다(js/dataset-import.js 등) — 브라우저 전역 몇 개만 흉내
export function loadAppScript(rel, name, extra) {
  const ctx = Object.assign({ window: {}, console, TextDecoder, TextEncoder, module: { exports: {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, BdbStore: {} }, extra || {});
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8") + `\n;globalThis.__x = ${name};`, ctx);
  return ctx.__x;
}
