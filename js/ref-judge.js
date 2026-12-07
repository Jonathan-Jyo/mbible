"use strict";
// ─────────────────────────────────────────────────────────────────────
// RefJudge — 참고도서로 넣을 수 있는 PDF·epub 인가(v1.0.0, 2026-12-07)
//   tools/ref-picker/judge.mjs 를 화면(브라우저·Electron 렌더러)에서 그대로 쓰게 옮긴 것.
//   판정·문구는 judge.mjs · 미드가드(맥 RefBookJudge · 윈도우 midguard.py judge_refbook)와 같다.
//   PDF 는 앱의 PdfRdb(js/pdf-rdb.js — isOcrScan · itemsToLines · loadLib)를, epub 은 JSZip 을 쓴다.
//     <script src="js/pdf-rdb.js"> · <script src="lib/jszip.min.js"> 다음에 싣는다.
//
//   RefJudge.judge(name, src) → { ok, kind, why, pages? }
//     name — 파일 이름(확장자로 PDF·epub 을 가린다)
//     src  — { url } (pdf.js 가 필요한 조각만 읽는다 — 큰 스캔본에 좋다) 또는 { data: Uint8Array|ArrayBuffer }
//            epub 은 data 가 있어야 한다(url 이면 fetch 로 받아 온다)
//   RefJudge.isCandidate(name) — .pdf · .epub 인가
//   RefJudge.kindText(v)       — 「글자 PDF · 419쪽」
// ─────────────────────────────────────────────────────────────────────
(function () {
  const SCAN_PROBE = 12, SCAN_CHARS = 20;            // js/pdf-rdb.js 와 같은 값
  const EPUB_MIN_TEXT = 3000, EPUB_PICS = 5;          // 글자가 이보다 적고 그림이 이만큼 넘으면 그림 위주

  const isCandidate = (name) => /\.(pdf|epub)$/i.test(String(name || ""));
  const kindText = (v) => v.kind + (v.pages ? ` · ${v.pages}쪽` : "");

  async function judgePdf(src) {
    const PdfRdb = window.PdfRdb;
    if (!PdfRdb) throw new Error("js/pdf-rdb.js 가 실려 있지 않습니다");
    const lib = await PdfRdb.loadLib();
    let doc;
    try {
      const opts = { isEvalSupported: false, verbosity: 0, disableFontFace: true,
        cMapUrl: "lib/pdfjs/cmaps/", cMapPacked: true };
      if (src.url) opts.url = src.url; else opts.data = src.data instanceof Uint8Array ? src.data : new Uint8Array(src.data);
      doc = await lib.getDocument(opts).promise;
    } catch (e) {
      return { ok: false, kind: "열지 못함", why: /password/i.test(String(e && (e.name + " " + e.message))) ? "암호가 걸린 PDF" : "깨졌거나 PDF 가 아님" };
    }
    try {
      const n = doc.numPages;
      if (await PdfRdb.isOcrScan(lib, doc)) return { ok: false, kind: "스캔(기계 글자층)", why: "스캔 그림 위에 OCR 글자가 덧붙음 — 오타가 많아 전용 리더기로", pages: n };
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

  async function judgeEpub(src) {
    const JSZip = window.JSZip;
    if (!JSZip) throw new Error("lib/jszip.min.js 가 실려 있지 않습니다");
    let data = src.data;
    if (!data && src.url) data = await (await fetch(src.url)).arrayBuffer();
    let zip;
    try { zip = await JSZip.loadAsync(data); }
    catch (e) { return { ok: false, kind: "열지 못함", why: "깨졌거나 epub 이 아님" }; }
    const names = Object.keys(zip.files);
    const enc = zip.file("META-INF/encryption.xml");
    if (enc && /EncryptedData/i.test(await enc.async("string"))) return { ok: false, kind: "잠긴 epub", why: "저작권 잠금(DRM) — 글자를 읽을 수 없음" };
    let text = 0;
    for (const n of names.filter(x => /\.x?html?$/i.test(x))) {
      const f = zip.file(n);
      if (!f) continue;                                   // 폴더 항목
      const s = await f.async("string");
      text += s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s/g, "").length;
    }
    const pics = names.filter(x => /\.(jpe?g|png|gif|webp|svg)$/i.test(x)).length;
    if (text < EPUB_MIN_TEXT && pics >= EPUB_PICS) return { ok: false, kind: "그림 위주 epub", why: `글자 ${text}자 · 그림 ${pics}장 — 전용 리더기로` };
    if (!text) return { ok: false, kind: "글자 없는 epub", why: "본문 글자가 없음" };
    return { ok: true, kind: "epub", why: `글자 ${Math.round(text / 1000)}천 자${pics ? ` · 그림 ${pics}장(앱에는 빠짐)` : ""}` };
  }

  async function judge(name, src) {
    try { return /\.epub$/i.test(name) ? await judgeEpub(src || {}) : await judgePdf(src || {}); }
    catch (e) { return { ok: false, kind: "살피지 못함", why: String((e && e.message) || e).slice(0, 80) }; }
  }

  window.RefJudge = { judge, judgePdf, judgeEpub, isCandidate, kindText, VERSION: "1.0.0" };
})();
