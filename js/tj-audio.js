"use strict";
// ─────────────────────────────────────────────────────────────────────
// TjAudio — tojesus 폴더의 오디오(성경·예언의신·설교)를 재생 엔진이 다루는 약속
//
//   재생 엔진(js/play-engine.js)의 곡 id 는 매일찬양 곡이면 "ps-…", tojesus 오디오면
//   "tj:a_bible/개역한글/01_창세기/001.mp3" 처럼 tojesus 기준 경로에 "tj:" 를 붙인다.
//   소리는 "/_tojesus_/경로" 로 부르면 안드로이드가 그 자리에서 흘려 준다(TojesusMedia.java).
//
//   이어 듣기 — 파일마다 들은 자리를 기억한다(긴 설교·오디오북). 끝까지 들으면 「들음」으로 남긴다.
//   「들음」은 한 번 붙으면 계속 남고, 끝까지 들을 때마다 횟수(count)가 는다(v5.35.0 — 다시 들으면 떼어 내던 것을 바꿈)
//   엔진 화면(player.html)과 오디오 화면이 같은 저장소(localStorage)를 본다.
// ─────────────────────────────────────────────────────────────────────
const TjAudio = (() => {
  const PREFIX = "tj:";
  const TA = () => (typeof TjAreas !== "undefined" ? TjAreas : null);
  const areaOf = (top) => (TA() ? TA().areaOf(top) : String(top || "").toLowerCase());
  const renamePath = (rel) => (TA() ? TA().renamePath(rel) : String(rel));
  const POS_KEY = "bible-listen-pos";     // { 경로: { pos, dur, done, count, at } } — count: 끝까지 들은 횟수
  const LAST_KEY = "bible-listen-last";   // { list:[경로…], rel, at, title } — 「이어 듣기」
  const POS_MAX = 5000;                   // 기억해 둘 파일 수(성경 한 역본 1,189장) — 넘으면 오래된 것부터 지운다
  const RESUME_MIN_SEC = 5;               // 이보다 앞이면 처음부터
  const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|opus|wav|flac)$/i;

  const isId = (id) => typeof id === "string" && id.startsWith(PREFIX);
  const relOf = (id) => (isId(id) ? id.slice(PREFIX.length) : "");
  const idOf = (rel) => PREFIX + rel;
  const urlOf = (rel) => "/_tojesus_/" + String(rel).split("/").map(encodeURIComponent).join("/");
  const stripExt = (n) => String(n).replace(AUDIO_EXT, "");
  const numOf = (name) => { const m = String(name).match(/^(\d{1,4})/); return m ? +m[1] : null; };
  // 장 번호 — 앞 번호가 없으면 이름 속 마지막 숫자(「마태복음20」→ 20, 「GC03-DA01」→ 1, v5.29.5)
  const digitRuns = (name) => (stripExt(String(name)).match(/\d+/g) || []).map(Number);
  function chapterOf(name) {
    const n = numOf(stripExt(name));
    if (n != null) return n;
    const r = digitRuns(name);
    return r.length ? r[r.length - 1] : null;
  }
  // 한 폴더의 파일들 → { 경로: 장 번호 }. 파일마다 숫자 개수가 같으면 **파일마다 달라지는 첫 숫자 자리**를 장으로 본다
  // (「GC03-DA01 · GC03-DA02」는 03 이 늘 같고 01·02 가 달라진다). 꼴이 섞였으면 파일마다 chapterOf
  function chapterMap(rels) {
    const leaf = (p) => String(p).split("/").pop();
    const runs = rels.map(p => digitRuns(leaf(p)));
    const k = runs.length > 1 && runs.every(r => r.length === runs[0].length && r.length > 0)
      ? runs[0].findIndex((_, i) => new Set(runs.map(r => r[i])).size > 1) : -1;
    const out = {};
    rels.forEach((p, j) => { out[p] = k >= 0 ? runs[j][k] : chapterOf(leaf(p)); });
    return out;
  }

  // "01_창세기" → "창세기", "003_시대의 소망" → "시대의 소망"
  const dropNum = (name) => String(name).replace(/^\d{1,4}[\s._-]*/, "") || String(name);

  // 파일 이름의 장 표시 — "001.mp3" → "1장", "003_겟세마네.mp3" → "3. 겟세마네"
  function chapterLabel(file) {
    const base = stripExt(file), n = numOf(base), rest = dropNum(base);
    if (n == null) return base;
    return rest && rest !== base ? `${n}. ${rest}` : `${n}장`;
  }

  // 화면·알림 줄에 보일 이름
  function titleOf(rel) {
    const seg = String(rel).split("/");
    const file = seg[seg.length - 1] || "";
    const top = areaOf(seg[0]);                      // 옛 이름(audiobible…)도 새 이름(a_bible…)으로 본다(v6.14.0)
    if (top === "a_bible" && seg.length >= 4) {
      const n = chapterOf(file);
      return `${dropNum(seg[2])} ${n != null ? n + "장" : stripExt(file)} · ${seg[1]}`;
    }
    if (top === "a_books" && seg.length >= 4) return `${dropNum(seg[2])} ${chapterLabel(file)}`;
    if (top === "a_sermon" && seg.length >= 3) return `${stripExt(file)} · ${seg[1]}`;
    return stripExt(file);
  }

  function _load(k, d) { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } }
  function _save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch (e) { console.warn("[TjAudio] 들은 자리를 저장하지 못했습니다", e); }
  }

  // 읽을 때 옛 이름 열쇠가 섞여 있으면(백업을 되살린 뒤 등) 새 이름으로 바꿔 둔다(v6.14.0 검토 M6)
  function positions() {
    try { const raw = localStorage.getItem(POS_KEY); if (TA() && TA().hasLegacy(raw)) TA().migrateSaved(localStorage, TA().POS_KEYS); } catch (e) { /* 그대로 읽는다 */ }
    return _load(POS_KEY, {});
  }
  // 들은 자리의 열쇠 — 늘 새 폴더 이름으로(v6.14.0). 폴더 이름을 아직 안 바꾼 기기에서도, 바꾼 뒤에도 같은 기록이다
  const posKey = (rel) => renamePath(rel);
  function posOf(rel) { const all = positions(); return all[posKey(rel)] || all[rel] || null; }
  /** 끝까지 들은 횟수 — 옛 기록(count 없음)은 들음이면 1 */
  function countOf(p) { return p ? (p.count || (p.done ? 1 : 0)) : 0; }
  /** 「✓ 들음」 꼬리표 — 두 번 넘게 들었으면 「✓ 3번 들음」 */
  function doneLabel(p) { const n = countOf(p); return n >= 2 ? `✓ ${n}번 들음` : "✓ 들음"; }
  function savePos(rel, pos, dur, done) {
    const all = positions();
    // 「들음」은 끝까지 들었을 때 붙고 다시 들어도 그대로 남는다. 끝까지 들을 때마다 횟수가 하나 는다(v5.35.0).
    // 다시 듣는 중이면 pos 에 그 자리가 남아 이어 듣기가 그리로 간다(done 이면서 pos > 0 = 다시 듣는 중)
    const key = posKey(rel), was = all[key] || all[rel] || {};
    if (key !== rel) delete all[rel];
    const count = (was.count || (was.done ? 1 : 0)) + (done ? 1 : 0);
    all[key] = { pos: done ? 0 : Math.round(pos), dur: Math.round(dur || 0), done: !!done || !!was.done, count, at: Date.now() };
    const keys = Object.keys(all);
    if (keys.length > POS_MAX) keys.sort((a, b) => all[a].at - all[b].at).slice(0, keys.length - POS_MAX).forEach(k => delete all[k]);
    _save(POS_KEY, all);
  }
  // 이어 들을 자리 — 끝까지 들었거나 앞부분이면 처음부터
  function resumeAt(rel) {
    const p = posOf(rel);
    if (!p || !p.pos || p.pos < RESUME_MIN_SEC) return 0;
    if (p.dur && p.pos > p.dur - RESUME_MIN_SEC) return 0;
    return p.pos;
  }

  /** 들은 기록을 모두 지운다 — 말씀듣기 ⚙ 설정의 「들은 기록 지우기」 */
  function clearAll() {
    try { localStorage.removeItem(POS_KEY); localStorage.removeItem(LAST_KEY); } catch (e) { /* 지울 것이 없다 */ }
  }

  const last = () => _load(LAST_KEY, null);
  function setLast(list, rel) { _save(LAST_KEY, { list, rel, at: Date.now(), title: titleOf(rel) }); }

  // ── 성경 오디오 역본 폴더의 언어 · 언어별 기본 듣기 역본 (v5.32.0) ──────────
  //   성경읽기 「👂 이 장 듣기」가 지금 역본의 오디오가 없을 때 같은 언어에서 고른다.
  //   같은 언어가 여럿이면 처음 한 번 묻고 여기 기억한다 — 말씀듣기 ⚙ 에서 바꾼다.
  //   「들은 기록 지우기」와는 따로다(그쪽은 POS_KEY·LAST_KEY 만 지운다)
  const LANG_NAME = { ko: "한국어", en: "영어", zh: "중국어", ja: "일본어", in: "인도네시아어" };
  const BIBLE_VER_KEY = "bible-listen-bible-ver";   // { ko: "개역한글", en: "NIV" }
  /** 폴더 이름의 언어 — 한글이면 한국어, 가나면 일본어, 한자만이면 중국어, 그 밖(로마자)은 영어.
   *  (v5.42.1) 언어 약자로 지은 폴더(「KR」「EN」「ID」「CN」「JP」 — 말씀듣기 화잇 폴더와 같은 약속)는 그 언어로.
   *  예전에는 「KR」을 로마자라 영어로 보아, 성경읽기 👂 가 한국어 오디오를 못 찾고 EN 으로 틀자고 물었다(태블릿2 피드백) */
  const LANG_CODE = { kr: "ko", ko: "ko", kor: "ko", korean: "ko", en: "en", eng: "en", english: "en",
                      id: "in", ind: "in", indo: "in", cn: "zh", zh: "zh", chn: "zh", chinese: "zh",
                      jp: "ja", ja: "ja", jpn: "ja", japanese: "ja" };
  function folderLang(name) {
    const n = String(name || "");
    const code = n.toLowerCase().split(/[^a-z]+/).filter(Boolean).find(t => LANG_CODE[t]);
    if (code && !/[가-힣\u3040-\u30ff\u4e00-\u9fff]/.test(n)) return LANG_CODE[code];
    if (/[가-힣]/.test(n)) return "ko";
    if (/[\u3040-\u30ff]/.test(n)) return "ja";
    if (/[\u4e00-\u9fff]/.test(n)) return "zh";
    if (/indones|terjemahan|\btb\b/i.test(n)) return "in";
    return "en";
  }
  // 예전 판이 다른 언어 칸에 적어 둔 것도 그 폴더의 실제 언어로 읽는다(v5.42.1) — 「KR」을 영어 칸에서 고른 경우
  function bibleVer(lang) {
    const m = _load(BIBLE_VER_KEY, {}) || {};
    if (m[lang]) return m[lang];
    return Object.values(m).find(v => v && folderLang(dropNum(v)) === lang) || "";
  }
  function setBibleVer(lang, ver) {
    const m = Object.assign({}, _load(BIBLE_VER_KEY, {}) || {});
    if (ver) m[lang] = ver; else delete m[lang];
    _save(BIBLE_VER_KEY, m);
  }

  return { PREFIX, AUDIO_EXT, isId, relOf, idOf, urlOf, titleOf, chapterLabel, dropNum, numOf, stripExt, chapterOf, chapterMap,
           positions, posKey, posOf, countOf, doneLabel, savePos, resumeAt, last, setLast, clearAll,
           LANG_NAME, folderLang, bibleVer, setBibleVer };
})();
