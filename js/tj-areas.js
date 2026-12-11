"use strict";
// ─────────────────────────────────────────────────────────────────────
// TjAreas — tojesus 자료 폴더의 구역 이름 한 곳(v6.14.0, 2026-12-11 대표 결정)
//
//   새 이름                 옛 이름(읽기는 계속 한다 · 재등록이 묻고 새 이름으로 바꾼다)
//   a_bible/   오디오 성경   audiobible/
//   e_books/   화잇·참고도서  ebooks/ · egwbooks/
//   a_books/   오디오북      audioegw/
//   a_sermon/  오디오 설교   audiosermon/
//   mr_hymnal/ 반주용 찬미가  sdahymnal/
//   그대로: bethlehem/ · praise/ · attach/ · _inbox/
//
//   e_books 안 — <언어>/책.wdb (KR·EN·CN·JP·ID) 는 화잇저서(대조읽기),
//                e_books/ 바로 아래 .epub·.pdf·.rdb 는 참고도서. 옛 egw/<언어>/ · ref/ 칸도 읽는다.
//
//   데스크톱(desktop/lib/tojesus.js)의 폴더 연결 옮기기도 같은 표를 쓴다 — 바꾸면 그쪽 LEGACY 도 함께.
// ─────────────────────────────────────────────────────────────────────
const TjAreas = (() => {
  const BIBLE = "a_bible", BOOKS = "e_books", ABOOKS = "a_books", SERMON = "a_sermon", HYMN = "mr_hymnal";
  // 옛 이름 → 새 이름. 한 새 이름에 옛 이름이 여럿일 수 있다(e_books ← ebooks · egwbooks)
  const LEGACY = { audiobible: BIBLE, ebooks: BOOKS, egwbooks: BOOKS, audioegw: ABOOKS, audiosermon: SERMON, sdahymnal: HYMN };
  const EGW_LANGS = ["KR", "EN", "CN", "JP", "ID"];

  const low = (s) => String(s || "").normalize("NFC").toLowerCase();
  /** 맨 위 폴더 이름 → 구역 열쇠(새 이름). 옛 이름도 새 이름으로. 모르는 이름은 소문자 그대로 */
  const areaOf = (top) => { const k = low(top); return LEGACY[k] || k; };
  /** 새 이름 → 그 구역으로 읽을 폴더들 [새 이름, …옛 이름] */
  const dirsOf = (key) => [key, ...Object.keys(LEGACY).filter(o => LEGACY[o] === key)];
  const isLegacy = (top) => Object.prototype.hasOwnProperty.call(LEGACY, low(top));

  /** tojesus 기준 경로의 맨 위 칸을 새 이름으로 — "audiobible/개역한글/…" → "a_bible/개역한글/…" */
  function renamePath(rel) {
    const s = String(rel || ""), i = s.indexOf("/");
    const top = i < 0 ? s : s.slice(0, i);
    return isLegacy(top) ? areaOf(top) + (i < 0 ? "" : s.slice(i)) : s;
  }

  /** 한 구역을 훑는다 — 새 이름과 옛 이름 폴더를 모두(이름을 아직 안 바꾼 기기). P: TojesusFolder 부품 */
  async function scanArea(P, key) {
    const out = [];
    for (const d of dirsOf(key)) {
      try { out.push(...(((await P.scan({ sub: d })) || {}).files || [])); } catch (e) { /* 그 칸이 없다 */ }
    }
    return out;
  }

  // ── 기기에 남은 기록의 경로를 새 이름으로 ──
  //   글 속의 "audiobible/…"·"tj:audiobible/…" 를 새 이름으로 바꾼다(열쇠·값 모두).
  //   ① 들은 자리·들음(bible-listen-pos) — 열쇠를 늘 새 이름으로 견주므로(TjAudio.posKey) 앱을 열 때 바로 바꿔도 된다
  //   ② 이어 듣기·재생 기록 — 실제 파일 경로라 폴더 이름을 바꾼 **뒤에만** 바꾼다(재등록이 부른다)
  const POS_KEYS = ["bible-listen-pos"];
  const PATH_KEYS = ["bible-listen-pos", "bible-listen-last", "play-log"];
  const DONE_KEY = "bible-tj-areas-v1";
  // 경로의 맨 앞(글 시작 · 따옴표 뒤 · "tj:" 뒤)에 오는 옛 이름만 — 「praise/ebooks/…」 같은 앨범 이름은 건드리지 않는다
  const reOf = (names) => new RegExp(`(^|"|tj:)(${names.join("|")})/`, "g");
  const OLD_RE = reOf(Object.keys(LEGACY));
  /** names: 바꿀 옛 이름만(폴더 이름을 실제로 바꾼 것) — 없으면 모두 */
  function fixText(t, names) {
    const re = names && names.length ? reOf(names) : (names ? null : OLD_RE);
    return re ? String(t).replace(re, (m, head, old) => head + LEGACY[old] + "/") : String(t);
  }
  const hasLegacy = (t) => { OLD_RE.lastIndex = 0; return OLD_RE.test(String(t || "")); };
  function migrateSaved(ls, keys, names) {
    const S = ls || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!S) return 0;
    let n = 0;
    for (const k of keys || PATH_KEYS) {
      let v;
      try { v = S.getItem(k); } catch (e) { continue; }
      if (v == null) continue;
      const nv = fixText(v, names);
      if (nv !== v) { try { S.setItem(k, nv); n++; } catch (e) { /* 다음에 다시 */ } }
    }
    return n;
  }
  /** 들은 자리 열쇠 — 앱을 열 때 한 번. 백업을 되살려 옛 열쇠가 돌아와도 TjAudio.positions 가 읽을 때 다시 바꾼다(hasLegacy) */
  function migrateOnce(force) {
    try {
      if (!force && localStorage.getItem(DONE_KEY)) return 0;
      const n = migrateSaved(localStorage, POS_KEYS);
      localStorage.setItem(DONE_KEY, String(Date.now()));
      return n;
    } catch (e) { return 0; }
  }

  /** 지난 재등록 요약의 오디오 수 — { a_bible, a_books, a_sermon } · 요약이 없으면 null(그때만 폴더를 훑는다, 검토 M3).
   *  재등록 전에 저장된 옛 요약(audiobible…)도 새 이름으로 모은다 */
  function audioCounts(ls) {
    let s = null;
    try { s = JSON.parse((ls || localStorage).getItem("bible-tojesus-summary") || "null"); } catch (e) { return null; }
    if (!s || !s.audio) return null;
    const out = { [BIBLE]: 0, [ABOOKS]: 0, [SERMON]: 0 };
    for (const k of Object.keys(s.audio)) { const a = areaOf(k); if (a in out) out[a] += (s.audio[k] && s.audio[k].files) || 0; }
    return out;
  }

  return { audioCounts, BIBLE, BOOKS, ABOOKS, SERMON, HYMN, LEGACY, EGW_LANGS, areaOf, dirsOf, isLegacy, renamePath, scanArea,
           fixText, hasLegacy, migrateSaved, migrateOnce, PATH_KEYS, POS_KEYS };
})();
if (typeof window !== "undefined") { window.TjAreas = TjAreas; try { TjAreas.migrateOnce(); } catch (e) { /* 다음에 */ } }
if (typeof module !== "undefined" && module.exports) module.exports = TjAreas;
