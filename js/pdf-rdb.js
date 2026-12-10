"use strict";
// ─────────────────────────────────────────────────────────────────────
// PdfRdb — 글자 PDF 를 참고도서(.rdb) 꼴로 바꾼다(v5.47.0, 참고도서 3단계 — 대표 결정 12-06)
//   pdf.js(lib/pdfjs, pdfjs-dist 3.11.174 legacy — 옛 태블릿에서도 도는 판)를 처음 쓸 때만 불러온다.
//   · 쪽 = PDF 의 쪽 번호 그대로(seq) — PDF 와 견주어 보기 쉽게. 글자가 없는 쪽은 건너뛴다
//   · 장 = PDF 책갈피(목차)의 첫 단계. 없으면 「1–10쪽」처럼 10쪽씩 묶는다
//   · 쪽마다 되풀이되는 머리말·꼬리말(책 이름·쪽 번호)은 걷어 낸다
//   · 글자가 거의 없으면(스캔본) 바꾸지 않고 「전용 리더기에서」로 알린다(대표 결정 — 글자 PDF 만)
//   · 스캔 그림 위에 기계로 읽은 글자층(OCR)을 덧붙인 PDF 도 걸러 낸다(v5.47.1 대표 결정) — 그 글자층은
//     「보이지 않는 글자」(그리기 방식 3)로 깔려 있다. 몇 쪽을 골라 보아 글자 대부분이 보이지 않는 글자면 스캔본으로 본다
//   PdfRdb.convert({ url } | { data }, { SQL, name, onProgress(i, n) }) → { bytes, title, lang, pages }
//     url — tojesus 파일 주소(/_tojesus_/…). pdf.js 가 필요한 조각만 읽어 큰 스캔 PDF(수백 MB)도 그림은 읽지 않는다
//   PdfRdb.linesToParas(lines) · stripRepeats(pages) — 시험용
// ─────────────────────────────────────────────────────────────────────
(function () {
  const LIB = "lib/pdfjs/";
  const SCAN_PROBE = 12;        // 처음 이만큼의 쪽으로 스캔본인지 본다
  const SCAN_CHARS = 20;        // 쪽당 평균 글자가 이보다 적으면 스캔본
  const GROUP = 10;             // 책갈피가 없을 때 장 하나에 묶을 쪽 수
  const OCR_PAGES = 4;          // 글자층(OCR) 검사에 볼 쪽 수 — 앞·사분·가운데·뒤사분
  const OCR_SHARE = 0.8;        // 보이지 않는 글자가 이만큼 넘으면 스캔에 덧붙인 글자층
  let _lib = null;

  function loadLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (_lib) return _lib;
    _lib = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = LIB + "pdf.min.js";
      s.onload = () => {
        if (!window.pdfjsLib) { reject(new Error("PDF 도구를 불러오지 못했습니다")); return; }
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIB + "pdf.worker.min.js";
        resolve(window.pdfjsLib);
      };
      s.onerror = () => { _lib = null; reject(new Error("PDF 도구(lib/pdfjs)가 없습니다")); };
      document.head.appendChild(s);
    });
    return _lib;
  }

  // 글자 조각 → 줄. pdf.js 는 조각마다 줄 끝(hasEOL)과 자리(transform[5] = y)를 준다
  function itemsToLines(items) {
    const lines = []; let cur = "", y = null;
    for (const it of items) {
      if (typeof it.str !== "string") continue;
      const iy = it.transform ? it.transform[5] : y;
      if (y !== null && iy !== null && Math.abs(iy - y) > 2 && cur.trim()) { lines.push({ t: cur.trim(), y }); cur = ""; }
      cur += it.str; y = iy;
      if (it.hasEOL) { if (cur.trim()) lines.push({ t: cur.trim(), y }); cur = ""; }
    }
    if (cur.trim()) lines.push({ t: cur.trim(), y });
    return lines;
  }
  // 줄 → 문단. 줄 사이가 보통보다 1.6배 넘게 벌어지면 문단이 바뀐 것으로 본다.
  // 문단 안의 줄은 띄어 잇고, 영어 낱말 끝 하이픈(«exam-» «ple»)은 붙인다
  // 책 전체의 낱말 빈도(A7, v6.10.0) — 줄 끝에서 끊긴 낱말을 가리는 데 쓴다. all = 모든 조각, inner = 줄의 처음·끝을 뺀 조각
  //   (줄의 처음·끝 조각은 잘린 것일 수 있어 「따로 쓰인 낱말」의 증거로 약하다)
  const wtok = (s) => String(s || "").replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/g, "");
  function wordFreq(pages) {
    const all = new Map(), inner = new Map();
    (pages || []).forEach(lines => (lines || []).forEach(l => {
      const ws = String(l.t || "").split(/\s+/);
      ws.forEach((w, k) => {
        const t = wtok(w); if (!t) return;
        all.set(t, (all.get(t) || 0) + 1);
        if (k > 0 && k < ws.length - 1) inner.set(t, (inner.get(t) || 0) + 1);
      });
    }));
    return { all, inner };
  }
  // 홀로 쓰이지 못하는 조사 — 다음 줄이 이것으로 시작하면 앞 낱말에 붙는다(「이·가·도·다·하고」는 따로 쓰이기도 해 넣지 않는다)
  const PARTICLES = new Set(["은", "는", "을", "를", "의", "에", "에게", "께", "께서", "에서", "으로", "로", "와", "과", "에는", "에도", "까지", "부터", "처럼", "보다", "만", "게"]);
  // 앞 줄 끝(prev)과 다음 줄 첫머리(next) 사이에 빈칸이 없어야 하나 — 양쪽 맞춤 PDF 는 낱말 가운데서도 줄을 바꾼다
  function glued(prev, next, freq) {
    if (!freq || !/[가-힣]$/.test(prev) || !/^[가-힣]/.test(next)) return false;
    const a = wtok(prev.split(/\s+/).pop()), b = wtok(next.split(/\s+/)[0]);
    if (!a || !b) return false;
    const f = (w) => freq.all.get(w) || 0, fi = (w) => freq.inner.get(w) || 0;
    return f(a + b) > 0 || (f(a) === 0 && f(b) === 0) || PARTICLES.has(b) || (a.length === 1 && fi(a) === 0);
  }
  function linesToParas(lines, freq) {
    if (!lines.length) return [];
    const gaps = [];
    for (let i = 1; i < lines.length; i++) { const g = Math.abs(lines[i - 1].y - lines[i].y); if (g > 0) gaps.push(g); }
    gaps.sort((a, b) => a - b);
    const typical = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    const paras = []; let cur = "";
    lines.forEach((ln, i) => {
      const gap = i ? Math.abs(lines[i - 1].y - ln.y) : 0;
      if (i && typical && gap > typical * 1.6 && cur) { paras.push(cur); cur = ""; }
      if (!cur) cur = ln.t;
      else if (/[A-Za-z]-$/.test(cur)) cur = cur.slice(0, -1) + ln.t;
      else if (glued(cur, ln.t, freq)) cur += ln.t;                    // 「쟁⏎투의」 → 「쟁투의」(A7)
      else cur += " " + ln.t;
    });
    if (cur) paras.push(cur);
    return paras.map(p => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  }
  // 쪽마다 되풀이되는 머리말·꼬리말을 걷는다 — 쪽의 첫 두 줄·끝 두 줄 가운데 숫자를 지운 꼴이
  // 쪽 수의 30% 넘게(적어도 3쪽) 나오면 머리말로 본다. 숫자만 있는 줄(쪽 번호)도 뺀다
  function stripRepeats(pages) {
    const key = (t) => t.replace(/[0-9０-９ivxlcdmIVXLCDM]+/g, "#").replace(/\s+/g, "");
    const count = new Map();
    pages.forEach(lines => {
      const seen = new Set();
      [...lines.slice(0, 2), ...lines.slice(-2)].forEach(l => { const k = key(l.t); if (k && !seen.has(k)) { seen.add(k); count.set(k, (count.get(k) || 0) + 1); } });
    });
    const limit = Math.max(3, Math.ceil(pages.length * 0.3));
    const drop = new Set([...count].filter(([, n]) => n >= limit).map(([k]) => k));
    return pages.map(lines => lines.filter((l, i) => {
      if (/^[-–—\s]*\d{1,4}[-–—\s]*$/.test(l.t)) return false;                     // 쪽 번호만
      const edge = i < 2 || i >= lines.length - 2;
      return !(edge && drop.has(key(l.t)));
    }));
  }

  // 스캔에 덧붙인 글자층인가 — 고른 쪽들의 글자 그리기 가운데 보이지 않는 것(방식 3)의 몫
  async function isOcrScan(lib, doc) {
    const n = doc.numPages, OPS = lib.OPS;
    const picks = [...new Set([Math.min(3, n), Math.ceil(n * 0.25), Math.ceil(n * 0.5), Math.ceil(n * 0.75)])].filter(p => p >= 1).slice(0, OCR_PAGES);
    let shown = 0, hidden = 0;
    for (const p of picks) {
      const page = await doc.getPage(p);
      const ops = await page.getOperatorList();
      let mode = 0;
      ops.fnArray.forEach((fn, i) => {
        if (fn === OPS.setTextRenderingMode) mode = ops.argsArray[i][0];
        else if (fn === OPS.showText || fn === OPS.showSpacedText) { if (mode === 3) hidden++; else shown++; }
      });
      page.cleanup();
    }
    return shown + hidden >= 10 && hidden / (shown + hidden) >= OCR_SHARE;
  }

  // 책갈피 첫 단계 → [{ page(1~), title }]
  async function outlineStarts(doc) {
    let ol = null; try { ol = await doc.getOutline(); } catch (e) { return []; }
    const out = [];
    for (const it of ol || []) {
      try {
        let dest = it.dest;
        if (typeof dest === "string") dest = await doc.getDestination(dest);
        if (!Array.isArray(dest) || !dest[0]) continue;
        const idx = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
        const t = String(it.title || "").replace(/\s+/g, " ").trim();
        if (t) out.push({ page: idx + 1, title: t });
      } catch (e) { /* 가리키는 쪽을 모르는 책갈피 */ }
    }
    return out.sort((a, b) => a.page - b.page);
  }

  async function convert(src, opt) {
    const o = opt || {};
    if (!o.SQL) throw new Error("SQLite 도구가 없습니다");
    const lib = await loadLib();
    const params = { cMapUrl: LIB + "cmaps/", cMapPacked: true, isEvalSupported: false, disableFontFace: true, useSystemFonts: false };
    if (src.url) Object.assign(params, { url: src.url, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144 });
    else params.data = src.data instanceof Uint8Array ? src.data : new Uint8Array(src.data);
    const task = lib.getDocument(params);
    const doc = await task.promise;
    try {
      const n = doc.numPages;
      if (await isOcrScan(lib, doc)) {      // 다 읽기 전에 먼저 — 수백 쪽을 헛되이 읽지 않게
        const e = new Error("스캔한 PDF(기계로 읽은 글자층)입니다 — 전용 리더기에서 읽으세요"); e.scan = true; e.ocr = true; throw e;
      }
      const raw = []; let probeChars = 0;
      for (let i = 1; i <= n; i++) {
        if (o.onProgress && (i === 1 || i % 10 === 0)) o.onProgress(i, n);
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        const lines = itemsToLines(tc.items);
        raw.push(lines);
        page.cleanup();
        if (i <= SCAN_PROBE) probeChars += lines.reduce((a, l) => a + l.t.replace(/\s/g, "").length, 0);
        if (i === Math.min(SCAN_PROBE, n) && probeChars / i < SCAN_CHARS) {
          const e = new Error("글자가 없는 PDF(스캔본)입니다 — 전용 리더기에서 읽으세요"); e.scan = true; throw e;
        }
      }
      const pagesLines = stripRepeats(raw);
      const freq = wordFreq(pagesLines);                               // 책 전체 낱말 — 줄 끝에서 끊긴 낱말 가리기(A7)
      // 제목은 파일 이름 — PDF 안의 제목 칸은 「Microsoft Word - 문서1」 같은 것이 흔하다. 파일 이름이 없을 때만 그것을
      let meta = {}; if (!o.name) { try { meta = (await doc.getMetadata()).info || {}; } catch (e) {} }
      const title = o.name || String(meta.Title || "").trim() || "제목 없음";
      const marks = await outlineStarts(doc);
      const chapterOf = (p) => {
        let t = "";
        for (const m of marks) { if (m.page <= p) t = m.title; else break; }
        if (t) return t;
        const a = Math.floor((p - 1) / GROUP) * GROUP + 1;
        return `${a}–${Math.min(a + GROUP - 1, n)}쪽`;
      };
      const rows = [];
      let hangul = 0, letters = 0;
      pagesLines.forEach((lines, i) => {
        const paras = linesToParas(lines, freq);
        if (!paras.length) return;
        const text = paras.join("\n\n");
        hangul += (text.match(/[가-힣]/g) || []).length; letters += (text.match(/[A-Za-z가-힣]/g) || []).length;
        rows.push([i + 1, chapterOf(i + 1), text]);
      });
      if (!rows.length) { const e = new Error("글자가 없는 PDF(스캔본)입니다 — 전용 리더기에서 읽으세요"); e.scan = true; throw e; }
      const lang = letters && hangul / letters > 0.3 ? "ko" : "en";
      const db = new o.SQL.Database();
      try {
        db.run("CREATE TABLE Egw (code TEXT, page INTEGER, chapter TEXT, ptext TEXT);" +
               "CREATE TABLE Meta (code TEXT, title_en TEXT, pages INTEGER, pagekind TEXT, kind TEXT);" +
               "CREATE TABLE Book (code TEXT, lang TEXT, title TEXT, source TEXT);" +
               "CREATE INDEX Epage ON Egw (page);");
        db.run("BEGIN");
        const st = db.prepare("INSERT INTO Egw VALUES ('', ?, ?, ?)");
        rows.forEach(r => st.run(r));
        st.free();
        db.run("INSERT INTO Meta VALUES ('', '', ?, 'seq', 'ref')", [n]);
        db.run("INSERT INTO Book VALUES ('', ?, ?, 'pdf')", [lang, title]);
        db.run("COMMIT");
        return { bytes: db.export(), title, lang, pages: rows.length };
      } finally { db.close(); }
    } finally {
      try { await doc.destroy(); } catch (e) { /* 이미 닫힘 */ }
    }
  }

  window.PdfRdb = { convert, linesToParas, stripRepeats, itemsToLines, wordFreq, loadLib, isOcrScan };
})();
