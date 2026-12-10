"use strict";
// ─────────────────────────────────────────────────────────────────────
// EpubRdb — epub 을 참고도서(.rdb) 꼴로 바꾼다(v5.47.0, 참고도서 2단계 — 대표 결정 12-06)
//   tojesus/ebooks/ref 에 epub 을 넣고 재등록하면 앱이 이것으로 바꿔 앱 안에 ref: 로 담는다. 맥에서 따로 돌릴 변환기가 없다.
//   .rdb 는 화잇 저서(.wdb)와 같은 표 — Egw(code, page, chapter, ptext) · Meta(…, pagekind="seq", kind="ref") · Book(title, lang)
//   그래서 목차·쪽 넘기기·검색·형광펜·장절 링크를 화잇 책과 함께 쓴다.
//
//   · 글자만 담는다 — 그림·표 모양은 버린다(그런 책은 전용 리더기, 대표 결정)
//   · 장 = epub 목차(toc.ncx · nav)의 이름. 목차가 가리키지 않는 파일은 앞 장을 잇는다
//   · 쪽 = 이 판 번호(seq). 본문 파일 하나를 문단 경계에서 PAGE_CHARS 글자 안팎으로 나눈다 — 한 쪽이 너무 길지 않게
//   EpubRdb.convert(buf, { SQL, name }) → { bytes, title, lang, pages, chapters }
//   EpubRdb.textOf(html) → [문단 …]   (시험·디버그용)
// ─────────────────────────────────────────────────────────────────────
(function () {
  const PAGE_CHARS = 2400;
  const BLOCK = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "PRE", "DT", "DD", "TR", "TABLE",
                         "SECTION", "ARTICLE", "HEADER", "FOOTER", "ASIDE", "FIGCAPTION", "UL", "OL", "DL", "HR", "CENTER"]);
  const SKIP = new Set(["SCRIPT", "STYLE", "HEAD", "TITLE", "SVG", "MATH", "NOSCRIPT", "IMG", "FIGURE"]);
  const LANG = { ko: "ko", kor: "ko", en: "en", eng: "en", zh: "zh", ja: "ja", id: "in", in: "in", ind: "in" };

  const dirOf = (p) => { const i = p.lastIndexOf("/"); return i >= 0 ? p.slice(0, i + 1) : ""; };
  function joinPath(base, href) {
    const parts = (base + decodeURIComponent(String(href || "").split("#")[0])).split("/");
    const out = [];
    for (const s of parts) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); }
    return out.join("/");
  }
  const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
  // 본문 — xhtml 이 꼭 맞는 XML 이 아닌 책이 있어 HTML 로 읽는다(이름 붙은 문자 &nbsp; 등도 그대로 풀린다)
  const html = (s) => new DOMParser().parseFromString(String(s).replace(/^﻿?<\?xml[^>]*>/, ""), "text/html");
  const tag = (el) => String(el.localName || el.nodeName || "").toUpperCase();
  const byLocal = (doc, name) => [...doc.getElementsByTagName("*")].filter(e => (e.localName || "").toLowerCase() === name);

  // HTML 한 파일 → 문단들. 블록이 바뀌는 자리에서 끊고, <br> 은 줄바꿈으로 남긴다
  function textOf(src) {
    const doc = typeof src === "string" ? html(src) : src;
    const paras = []; let cur = "";
    const flush = () => { const t = cur.replace(/[ \t 　]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n").trim(); if (t) paras.push(t); cur = ""; };
    const walk = (node) => {
      if (node.nodeType === 3) { cur += node.nodeValue.replace(/[\r\n\t]+/g, " "); return; }
      if (node.nodeType !== 1) return;
      const t = tag(node);
      if (SKIP.has(t)) return;
      if (t === "BR") { cur += "\n"; return; }
      const block = BLOCK.has(t);
      if (block) flush();
      for (const ch of node.childNodes) walk(ch);
      if (block) flush();
    };
    walk(doc.body || doc.documentElement);
    flush();
    return paras;
  }

  // 목차 — 파일 경로 → 그 파일을 처음 가리키는 이름(겉 목차가 먼저 나온다)
  async function readToc(zip, opfDir, opf, manifest) {
    const names = new Map();
    const put = (href, label, base) => {
      const p = joinPath(base, href), l = String(label || "").replace(/\s+/g, " ").trim();
      if (p && l && !names.has(p)) names.set(p, l);
    };
    const spine = byLocal(opf, "spine")[0];
    const ncxId = spine && spine.getAttribute("toc");
    let ncxHref = ncxId && manifest.get(ncxId) ? manifest.get(ncxId).href : null;
    if (!ncxHref) for (const [, m] of manifest) if (/ncx/i.test(m.type)) { ncxHref = m.href; break; }
    if (ncxHref) {
      const path = joinPath(opfDir, ncxHref), f = zip.file(path);
      if (f) {
        const d = xml(await f.async("string")), base = dirOf(path);
        for (const np of byLocal(d, "navpoint")) {
          const lab = byLocal(np, "text")[0], ct = byLocal(np, "content")[0];
          if (lab && ct) put(ct.getAttribute("src"), lab.textContent, base);
        }
      }
    }
    if (!names.size) {                                   // epub3 — nav 문서
      for (const [, m] of manifest) {
        if (!/\bnav\b/.test(m.props || "")) continue;
        const path = joinPath(opfDir, m.href), f = zip.file(path);
        if (!f) continue;
        const d = html(await f.async("string")), base = dirOf(path);
        d.querySelectorAll("nav a[href]").forEach(a => put(a.getAttribute("href"), a.textContent, base));
      }
    }
    return names;
  }

  // 한글 책의 목차에 epub 을 만드는 프로그램이 붙인 영어 이름(A8, v6.10.0) — 시험 epub 18권 중 16권이 「Title Page」.
  //   정확히 그 이름일 때만, 한글 책일 때만 우리말로. 그 밖의 목차 이름은 epub 안의 이름 그대로(원칙)
  const GENERIC_TOC = { "title page": "표지", "cover": "표지", "table of contents": "목차", "contents": "목차", "copyright": "판권", "copyright page": "판권" };
  function tocName(name, korean) {
    const k = String(name || "").trim().toLowerCase();
    return korean && GENERIC_TOC[k] ? GENERIC_TOC[k] : name;
  }
  async function convert(buf, opt) {
    const o = opt || {};
    if (typeof JSZip === "undefined") throw new Error("압축 도구(JSZip)가 없습니다");
    if (!o.SQL) throw new Error("SQLite 도구가 없습니다");
    const zip = await JSZip.loadAsync(buf);
    // 1) 책 정보(opf)
    let opfPath = null;
    const cont = zip.file("META-INF/container.xml");
    if (cont) { const rf = byLocal(xml(await cont.async("string")), "rootfile")[0]; if (rf) opfPath = rf.getAttribute("full-path"); }
    if (!opfPath || !zip.file(opfPath)) opfPath = Object.keys(zip.files).find(n => /\.opf$/i.test(n));
    if (!opfPath) throw new Error("epub 책 정보(.opf)가 없습니다");
    const opfDir = dirOf(opfPath), opf = xml(await zip.file(opfPath).async("string"));
    const meta = (n) => { const e = byLocal(opf, n)[0]; return e ? e.textContent.trim() : ""; };
    const title = meta("title") || o.name || "제목 없음";
    const lang = LANG[String(meta("language")).toLowerCase().split(/[-_]/)[0]] || "ko";
    const manifest = new Map();
    byLocal(opf, "item").forEach(it => manifest.set(it.getAttribute("id"), { href: it.getAttribute("href"), type: it.getAttribute("media-type") || "", props: it.getAttribute("properties") || "" }));
    const spineIds = byLocal(opf, "itemref").filter(r => r.getAttribute("linear") !== "no").map(r => r.getAttribute("idref"));
    const toc = await readToc(zip, opfDir, opf, manifest);
    // 2) 본문 파일 차례대로 → 쪽
    const pages = []; let chapter = "", chapters = 0;
    for (const id of spineIds) {
      const m = manifest.get(id); if (!m || !/html|xml/i.test(m.type || m.href)) continue;
      const path = joinPath(opfDir, m.href), f = zip.file(path);
      if (!f) continue;
      if (toc.has(path)) { chapter = toc.get(path); chapters++; }
      const paras = textOf(await f.async("string"));
      if (!paras.length) continue;
      let acc = [], len = 0;
      const push = () => { if (acc.length) pages.push({ chapter: chapter || title, text: acc.join("\n\n") }); acc = []; len = 0; };
      for (const p of paras) {
        if (len && len + p.length > PAGE_CHARS) push();
        acc.push(p); len += p.length;
      }
      push();
    }
    if (!pages.length) throw new Error("epub 안에 읽을 글자가 없습니다");
    // 3) .rdb(SQLite) — 화잇 저서와 같은 표
    const db = new o.SQL.Database();
    try {
      db.run("CREATE TABLE Egw (code TEXT, page INTEGER, chapter TEXT, ptext TEXT);" +
             "CREATE TABLE Meta (code TEXT, title_en TEXT, pages INTEGER, pagekind TEXT, kind TEXT);" +
             "CREATE TABLE Book (code TEXT, lang TEXT, title TEXT, source TEXT);" +
             "CREATE INDEX Epage ON Egw (page);");
      db.run("BEGIN");
      const st = db.prepare("INSERT INTO Egw VALUES ('', ?, ?, ?)");
      // 본문이 한글 책인가 — 한글이 글자의 30% 넘게
      const sample = pages.slice(0, 40).map(p => p.text).join(" ");
      const ko = (sample.match(/[가-힣]/g) || []).length, latin = (sample.match(/[A-Za-z]/g) || []).length;
      const korean = ko > 0 && ko >= (ko + latin) * 0.3;
      pages.forEach((pg, i) => st.run([i + 1, tocName(pg.chapter, korean), pg.text]));
      st.free();
      db.run("INSERT INTO Meta VALUES ('', '', ?, 'seq', 'ref')", [pages.length]);
      db.run("INSERT INTO Book VALUES ('', ?, ?, 'epub')", [lang, title]);
      db.run("COMMIT");
      return { bytes: db.export(), title, lang, pages: pages.length, chapters };
    } finally { db.close(); }
  }

  window.EpubRdb = { convert, textOf, tocName, PAGE_CHARS };
})();
