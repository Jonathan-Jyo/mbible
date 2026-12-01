"use strict";
// ─────────────────────────────────────────────────────────────────────
// CmtVerseWords — 주석 본문의 글로 풀어 쓴 장절 표기를 찾는다 (v5.41.0, 대표 요청)
//   표본 100곳으로 고른 규칙(옵시디언 「주석 장절 글표기 링크 표본_20261202」):
//   A 장+절   「12장, 특히 15, 16, 27절」「18장 9절」「신명기 32장 11절」「시편 104편 30절」 → 그 장의 절(「12장」 자체는 12:1)
//             장과 절은 바로 붙었거나 「특히·곧·즉·중·가운데」로 이어진 것만 — 쉼표만으로 이은 「시 114편, 10~19절」은 아니다
//   B 절만    「(27절)」「여기 6~8절」「(7, 16, 21, 27절)」 → 주석이 달린 장의 절 (quiet — 화면에 밑줄 없이)
//             앞 인용(「(마 27:37) … (38절)」)의 장은 이어받지 않는다 — 표본에서 14곳 중 12곳이 달린 장이었다
//             장이 하나뿐인 책 이름이 붙으면(「유 25절」) 그 책 1장의 절
//   C 책+장   「창 6장」「시 23편」 → 그 장 1절. 책 이름 없는 「1장에서 다섯 번」은 잇지 않는다
//   「편」은 시편만. 책 이름 없는 장 앞 40자에 영문·「권」「책」「정경」「문서」「저술」「저서」가 있으면 성경 밖 책으로 보고 잇지 않는다.
//   「장:절」 표기와 그 안의 숫자는 건드리지 않는다(5.40.0 까지의 링크가 맡는다).
//
//   CmtVerseWords.create({ books: [책 이름 66], abbr: { 약칭: 0부터 }, chapCounts: [66] })
//     .scan(text, 달린 책(1부터), 달린 장) → [{ start, end, b(1부터), c, v, quiet }]   (start·end 는 text 의 자리)
// ─────────────────────────────────────────────────────────────────────
(function () {
  const PSALMS = 18;                          // 0부터
  const MAX_VERSE = 176;
  const NUM = "[1-9]\\d{0,2}";
  const RANGE = `${NUM}(?:\\s*[-~–]\\s*${NUM})?`;
  const LIST = `(?:${RANGE}\\s*,\\s*)*${RANGE}`;
  const CV = /\d{1,3}\s?:\s?\d{1,3}(?:\s?[-~–]\s?\d{1,3})?/g;
  const LATIN_BEFORE = /[A-Za-z]{1,6}\.?\s*$/;
  const NON_BIBLE = /[A-Za-z]|권|책|정경|문서|저술|저서|서\)|서,|서에|p\./;
  const CHAP_BEFORE = /\d+\s*(?:장|권)\s*,?\s*$/;       // 「5장, 2절」 — 앞 장에 이어 쓴 절(성경 밖 책일 때가 많다)
  const ELEM = new RegExp(`(${NUM})(?:\\s*[-~–]\\s*${NUM})?`, "g");
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function create({ books, abbr, chapCounts }) {
    const names = {};
    books.forEach((n, i) => { names[n] = i; });
    Object.keys(abbr).forEach(k => { names[k] = abbr[k]; });
    const alt = Object.keys(names).sort((a, b) => b.length - a.length).map(esc).join("|");
    const TOK = new RegExp(
      `(?:(?<![가-힣A-Za-z#\\d])(?<cb>${alt})\\s?|(?<![\\d가-힣A-Za-z#]))(?<c>${NUM})(?:\\s*[-~–]\\s*${NUM})?\\s*(?<u>장|편)` +
      `|(?:(?<![가-힣A-Za-z#\\d])(?<vb>${alt})\\s?|(?<![\\d:장편#]))(?<vl>${LIST})\\s*절`, "g");
    const AFTER = new RegExp(`(?:\\s*,\\s*(?:특히|곧|즉|중|가운데)\\s*|\\s+)(${LIST})\\s*절`, "y");

    // 목록 「15, 16, 19」 의 칸마다 { start, end, v }
    function elems(text, from, list) {
      const out = []; let m;
      ELEM.lastIndex = 0;
      while ((m = ELEM.exec(list))) out.push({ start: from + m.index, end: from + m.index + m[0].length, v: +m[1] });
      return out;
    }

    function scan(text, ownBook, ownChap) {
      const t = String(text).replace(CV, (s) => "#".repeat(s.length));   // 장:절은 다른 링크가 맡는다
      const ob = ownBook - 1, out = [];
      const okChap = (b, c) => c >= 1 && c <= (chapCounts[b] || 0);
      let m;
      TOK.lastIndex = 0;
      while ((m = TOK.exec(t))) {
        const g = m.groups, before = t.slice(Math.max(0, m.index - 40), m.index);
        if (LATIN_BEFORE.test(before.slice(-8))) continue;               // 「PP 3장」 같은 화잇 저서 표기
        if (g.c) {                                                       // ── A·C: N장 / N편
          const cs = m.index + m[0].indexOf(g.c, g.cb ? g.cb.length : 0);
          AFTER.lastIndex = m.index + m[0].length;
          const tail = AFTER.exec(t);
          const end = tail ? AFTER.lastIndex : m.index + m[0].length;
          let b = g.cb != null ? names[g.cb] : (g.u === "편" ? PSALMS : ob);
          const skip = () => { TOK.lastIndex = end; };
          if (g.u === "편" && b !== PSALMS) { skip(); continue; }
          if (g.cb == null && NON_BIBLE.test(before)) { skip(); continue; }
          const c = +g.c;
          if (!okChap(b, c)) { skip(); continue; }
          if (!tail && g.cb == null) continue;                           // 책 이름 없는 「N장」만은 잇지 않는다
          const vs = tail ? elems(t, tail.index + tail[0].indexOf(tail[1]), tail[1]) : [];
          if (vs.some(e => e.v > MAX_VERSE)) { skip(); continue; }
          out.push({ start: cs, end: cs + m[0].slice(cs - m.index).trimEnd().length, b: b + 1, c, v: 1, quiet: false });
          const same = b === ob && c === ownChap;
          vs.forEach(e => out.push({ start: e.start, end: e.end, b: b + 1, c, v: e.v, quiet: same }));
          skip();
          continue;
        }
        // ── B: M절
        const ls = m.index + m[0].indexOf(g.vl, g.vb ? g.vb.length : 0);
        const vs = elems(t, ls, g.vl);
        if (vs.some(e => e.v > MAX_VERSE)) continue;
        if (g.vb != null) {                                              // 「유 25절」 — 장 하나뿐인 책만
          const b = names[g.vb];
          if ((chapCounts[b] || 0) !== 1) continue;
          vs.forEach(e => out.push({ start: e.start, end: e.end, b: b + 1, c: 1, v: e.v, quiet: false }));
          continue;
        }
        if (CHAP_BEFORE.test(t.slice(Math.max(0, ls - 12), ls))) continue;
        vs.forEach(e => out.push({ start: e.start, end: e.end, b: ob + 1, c: ownChap, v: e.v, quiet: true }));
      }
      return out.sort((a, b) => a.start - b.start);
    }
    return { scan };
  }

  window.CmtVerseWords = { create };
})();
