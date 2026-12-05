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

  window.HymnPick = { chooseLyrics, scoreFor, nameOf };
})();
