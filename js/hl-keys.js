"use strict";
// ─────────────────────────────────────────────────────────────────────
// HlKeys — 형광펜 저장 열쇠의 한글 꼴을 하나로 (v5.37.2)
//   주석 형광펜(bible-reader-cmthl)은 { "cmt:만나주석": { "권:장:절": { 낱말순번: 색 } } } 처럼 주석 이름이 열쇠다.
//   맥은 파일 이름의 한글을 자모로 풀어(NFD) 두는데, 맥 웹앱은 그 이름 그대로 주석을 들여 형광펜도 NFD 이름으로 적혔다.
//   같은 「만나주석」이라도 맥 앱·폰은 NFC 로 들여 짝을 못 찾았다 — 백업을 옮겨도 형광펜이 안 보였다(2026-11-30 대표).
//   성경읽기는 읽을 때 이것으로 열쇠를 NFC 로 맞추고, 찾고 칠할 때도 NFC 이름을 쓴다.
//
//   HlKeys.nfcKeyed(obj)  { 이름: { 절: { 순번: 색 } } } → { obj, changed } — 두 벌이면 절·순번마다 합친다
//   HlKeys.nfcTimes(obj)  칠한 때 { "cmt|이름|절" | "egw|…": { at, ref } } → { obj, changed } — 겹치면 더 늦은 때
// ─────────────────────────────────────────────────────────────────────
(function () {
  const nfc = (s) => { try { return String(s).normalize("NFC"); } catch (e) { return String(s); } };
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

  function nfcKeyed(obj) {
    if (!isObj(obj)) return { obj: {}, changed: false };
    if (Object.keys(obj).every(k => nfc(k) === k)) return { obj, changed: false };
    const out = {};
    for (const [k, verses] of Object.entries(obj)) {
      const nk = nfc(k);
      if (!isObj(verses)) { if (!(nk in out)) out[nk] = verses; continue; }
      const dst = out[nk] || (out[nk] = {});
      for (const [vk, words] of Object.entries(verses)) {
        dst[vk] = isObj(words) ? Object.assign({}, isObj(dst[vk]) ? dst[vk] : {}, words) : (dst[vk] || words);
      }
    }
    return { obj: out, changed: true };
  }

  function nfcTimes(obj) {
    if (!isObj(obj)) return { obj: {}, changed: false };
    if (Object.keys(obj).every(k => nfc(k) === k)) return { obj, changed: false };
    const out = {};
    for (const [k, t] of Object.entries(obj)) {
      const nk = nfc(k);
      const cur = out[nk];
      if (!cur || ((t && t.at) || 0) > ((cur && cur.at) || 0)) out[nk] = t;
    }
    return { obj: out, changed: true };
  }

  window.HlKeys = { nfcKeyed, nfcTimes, nfc };
})();
