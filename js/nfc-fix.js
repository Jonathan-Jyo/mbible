"use strict";
// ─────────────────────────────────────────────────────────────────────
// NfcFix — 자모가 풀린(NFD) 한글 이름을 모은 꼴(NFC)로 맞춘다 (v5.42.0, 2026-12-03 대표 피드백 1)
//   예전 판은 맥에서 옮긴 파일 이름을 그대로(NFD) 들여, 같은 「만나주석」이 NFD 한 벌 · NFC 한 벌로 두 번 보였다.
//   지금은 들일 때 NFC 로 맞추지만(dataset-import storeDb) 옛 것이 남아 있었다.
//
//   NfcFix.fixStorage(localStorage)  이 앱의 설정(bible-…) 속 이름을 NFC 로 — 두 벌이면 합친다(겹치면 더 큰 수·앞의 것). 바꾼 열쇠 수
//   NfcFix.dedupeBdb(BdbStore)       저장된 자료의 NFD 열쇠를 NFC 로 옮긴다 — NFC 가 이미 있으면 NFD 쪽을 지운다. 정리한 수
//   이 파일을 읽으면 localStorage 는 곧바로 한 번 맞춘다(화면이 설정을 읽기 전에)
// ─────────────────────────────────────────────────────────────────────
(function () {
  const JAMO = /[ᄀ-ᇿ]/;              // NFD 한글은 조합용 자모로 풀려 있다
  const PREFIX = "bible-";
  const META_KEY = "bible-bdb-meta";      // BdbStore.META_KEY
  const nfc = (s) => { try { return String(s).normalize("NFC"); } catch (e) { return String(s); } };
  const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

  function merge(a, b) {
    if (isObj(a) && isObj(b)) {
      const out = Object.assign({}, a);
      for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v;
      return out;
    }
    if (Array.isArray(a) && Array.isArray(b)) return dedupe(a.concat(b));
    if (typeof a === "number" && typeof b === "number") return Math.max(a, b);
    return a;                                   // 그 밖에는 앞의 것
  }
  function dedupe(arr) {
    const seen = new Set();
    return arr.filter(x => { const k = typeof x === "object" ? JSON.stringify(x) : String(x); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function deep(v) {
    if (typeof v === "string") return nfc(v);
    if (Array.isArray(v)) return dedupe(v.map(deep));
    if (isObj(v)) {
      const out = {};
      for (const [k, x] of Object.entries(v)) {
        const nk = nfc(k), nx = deep(x);
        out[nk] = nk in out ? merge(out[nk], nx) : nx;
      }
      return out;
    }
    return v;
  }

  function fixStorage(ls) {
    if (!ls) return 0;
    const keys = [];
    for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(PREFIX)) keys.push(k); }
    let n = 0;
    for (const k of keys) {
      const raw = ls.getItem(k);
      // 자료 목록 캐시는 고치지 않고 버린다 — 다음 BdbStore.list() 가 저장소를 NFC 로 정리한 뒤 새로 만든다
      if (k === META_KEY) { if (raw && JAMO.test(raw)) { ls.removeItem(k); n++; } continue; }
      if (raw == null || (!JAMO.test(raw) && !JAMO.test(k))) continue;
      let out;
      try { out = JSON.stringify(deep(JSON.parse(raw))); }
      catch (e) { out = nfc(raw); }               // JSON 이 아닌 글(「cmt:재림교주석」 같은 값)
      const nk = nfc(k);
      try {
        if (nk !== k) { ls.removeItem(k); const prev = ls.getItem(nk); if (prev != null) { try { out = JSON.stringify(merge(JSON.parse(prev), JSON.parse(out))); } catch (e) { out = prev; } } }
        ls.setItem(nk, out);
        n++;
      } catch (e) { /* 저장 공간이 모자라면 그대로 둔다 */ }
    }
    return n;
  }

  async function dedupeBdb(store) {
    if (!store || (store.mini && store.mini())) return 0;
    const db = await store.db();
    const keys = await new Promise((resolve, reject) => {
      const req = db.transaction(store.STORE).objectStore(store.STORE).getAllKeys();
      req.onsuccess = e => resolve((e.target.result || []).map(String));
      req.onerror = e => reject(e.target.error);
    });
    const have = new Set(keys);
    let n = 0;
    for (const k of keys) {
      const nk = nfc(k);
      if (nk === k) continue;
      if (!have.has(nk)) {                       // NFD 만 있다 — 알맹이를 NFC 열쇠로 옮긴다(한 번에 한 벌만 메모리에)
        const bytes = await (store.getRaw ? store.getRaw(k) : store.getBytes(k));   // 담긴 그대로 옮긴다(악보 Blob 포함)
        if (bytes) { await store.save(nk, store.nameOf(nk), bytes); have.add(nk); }
      }
      await store.remove(k);
      n++;
    }
    return n;
  }

  window.NfcFix = { fixStorage, dedupeBdb, nfc };
  try { if (typeof localStorage !== "undefined") fixStorage(localStorage); } catch (e) { /* 저장소를 못 읽으면 그대로 */ }
})();
