"use strict";
// ─────────────────────────────────────────────────────────────────────
// HymnPick — 찬미가 화면이 쓸 가사 책·악보 묶음 고르기 (v5.44.1, 2026-12-05 태블릿2)
//   앱 안에 가사 자료(hym:)가 여럿이면 예전에는 맨 앞 하나(들인 때 → 이름 순)를 썼다.
//   「새찬송가」가 「찬미가」보다 이름이 앞이라 목록은 새찬송가, 악보(찬미가.cmp)는 찬미가로 어긋났다.
//
//   HymnPick.chooseLyrics(lyrics, scores, saved)  쓸 가사 책 id
//     ① 사용자가 고른 책(saved)이 있으면 그것 ② 악보와 이름이 같은 책 ③ 이름에 「찬미가」가 든 책 ④ 맨 앞
//   HymnPick.scoreFor(lyricsId, lyrics, scores)    그 책에 맞는 악보 묶음 id 또는 null
//     이름이 같은 악보 → 가사 책이 하나뿐이면 맨 앞 악보(예전처럼) → 없음(다른 책의 악보를 보이지 않는다)
//   lyrics·scores 는 BdbStore.list() 줄들 — { id: "hym:이름" | "hymimg:이름" }
// ─────────────────────────────────────────────────────────────────────
(function () {
  const nameOf = (id) => { const s = String(id || ""); const i = s.indexOf(":"); return (i >= 0 ? s.slice(i + 1) : s).normalize("NFC").trim(); };

  function chooseLyrics(lyrics, scores, saved) {
    const L = (lyrics || []).filter(x => x && x.id);
    if (!L.length) return null;
    if (saved && L.some(x => x.id === saved)) return saved;
    const scoreNames = new Set((scores || []).map(x => nameOf(x.id)));
    const paired = L.find(x => scoreNames.has(nameOf(x.id)));
    if (paired) return paired.id;
    const sda = L.find(x => nameOf(x.id).includes("찬미가"));
    return (sda || L[0]).id;
  }

  function scoreFor(lyricsId, lyrics, scores) {
    const S = (scores || []).filter(x => x && x.id);
    if (!lyricsId || !S.length) return null;
    const same = S.find(x => nameOf(x.id) === nameOf(lyricsId));
    if (same) return same.id;
    return (lyrics || []).length <= 1 ? S[0].id : null;
  }

  // 즐겨부르기·마지막 장을 가사 책마다(A6, v6.9.0). 책 구분이 없던 옛 값(legacy.fav = { 장: 담은 때 }, legacy.last = 장)을
  //   기본 책(악보와 짝이 맞는 책 — 대개 찬미가)의 것으로 이어 받는다. 이미 책마다 적힌 것이 이긴다(새 것을 덮지 않는다).
  //   cur = { favBy: { 책id: { 장: 때 } }, lastBy: { 책id: 장 } } → 새 객체(원본은 건드리지 않는다)
  function adoptLegacy(legacy, cur, defaultBook) {
    const favBy = Object.assign({}, (cur && cur.favBy) || {}), lastBy = Object.assign({}, (cur && cur.lastBy) || {});
    if (!defaultBook || !legacy) return { favBy, lastBy };
    const lf = legacy.fav;
    if (lf && typeof lf === "object" && !Array.isArray(lf) && Object.keys(lf).length) favBy[defaultBook] = Object.assign({}, lf, favBy[defaultBook] || {});
    const ll = parseInt(legacy.last, 10);
    if (ll > 0 && !(lastBy[defaultBook] > 0)) lastBy[defaultBook] = ll;
    return { favBy, lastBy };
  }

  window.HymnPick = { chooseLyrics, scoreFor, nameOf, adoptLegacy };
})();
