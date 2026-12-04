// ============================================================================
// PraiseStore — 매일찬양 데이터
// ----------------------------------------------------------------------------
// · 메타(제목·분류·작곡자·가사·태그 등): localStorage  bible-praise-items
// · mp3 음원(대용량): 곡마다 사는 곳이 하나 — src.at (v5.30.0, docs/tojesus-자료폴더-설계.md 14항)
//     tj    tojesus/praise 안(기본) — 복사하지 않고 그 자리에서 튼다(/_tojesus_/praise/…)
//     link  위치 등록 — 사용자 폴더 그 자리(/_praiselink_/<위치>/…, 안드로이드 PraiseLink)
//     app   앱 안 IndexedDB  bible-praise-audio — 5.29 까지 담은 곡 · tojesus 연결이 없을 때 · src 없음
//   tj·link 곡의 hasAudio 는 「원본이 있다」는 뜻이다 — 원본이 없어지면 false(🚫)로 맞춘다(PraiseSrc.check)
// · 새벽예약: bible-praise-plan  { "YYYY-MM-DD": [id,…] }  (전날 밤에 담는 큐)
// · 들은기록: bible-praise-log   { "YYYY-MM-DD": [id,…] }  (달력·종합달력 재료)
// ============================================================================

const PraiseStore = (() => {
  const K_ITEMS = "bible-praise-items";
  const K_PLAN  = "bible-praise-plan";
  const K_LOG   = "bible-praise-log";

  // 기본 분류·채널 + 사용자가 추가한 것 (bible-praise-custom)
  const BASE_CATEGORIES = ["찬미가", "찬송가", "복음성가", "연주찬양", "묵상찬양", "자연의소리"];
  const K_CUSTOM = "bible-praise-custom";
  function custom() {
    const c = _load(K_CUSTOM, {});
    return { cats: Array.isArray(c.cats) ? c.cats : [], chans: Array.isArray(c.chans) ? c.chans : [] };
  }
  function saveCustom(c) { _save(K_CUSTOM, c); }
  // '기타'는 늘 마지막 — 새 분류는 그 앞에 들어간다
  function allCategories() { return [...BASE_CATEGORIES, ...custom().cats, "기타"]; }
  function addCategory(name) {
    const t = String(name || "").trim();
    if (!t) return { ok: false, msg: "이름을 입력해 주세요" };
    if (allCategories().includes(t)) return { ok: false, msg: "이미 있는 분류입니다" };
    const c = custom(); c.cats.push(t); saveCustom(c);
    return { ok: true };
  }
  function removeCategory(name) {
    const c = custom();
    if (!c.cats.includes(name)) return false;      // 기본 분류는 지울 수 없다
    c.cats = c.cats.filter(x => x !== name); saveCustom(c);
    const arr = items().map(x => {
      if (!inCat(x, name)) return x;
      const left = catsOf(x).filter(c => c !== name);
      const cats = left.length ? left : ["기타"];
      return Object.assign({}, x, { cats, category: cats[0] });
    });
    saveItems(arr);
    return true;
  }
  function addChannel(name, icon) {
    const t = String(name || "").trim();
    if (!t) return { ok: false, msg: "이름을 입력해 주세요" };
    if (allChannels().some(c => c.key === t)) return { ok: false, msg: "이미 있는 채널입니다" };
    const c = custom(); c.chans.push({ key: t, name: `${icon || "🎵"} ${t}` }); saveCustom(c);
    return { ok: true };
  }
  function removeChannel(key) {
    const c = custom();
    if (!c.chans.some(x => x.key === key)) return false;   // 기본 채널은 지울 수 없다
    c.chans = c.chans.filter(x => x.key !== key); saveCustom(c);
    return true;                                            // 곡의 태그는 그대로 둔다(태그로 듣기에 남음)
  }
  // ── 채널: 태그로 모으는 재생 묶음 (간이 뮤직플레이어) ──────────────────
  //  · 곡의 태그에 채널 키워드가 있으면 그 채널에 속한다
  //  · 폴더째 담기 때 폴더 이름(예: "기도찬양")도 자동으로 태그가 된다
  //  · ❤️ 즐겨듣기(v5.44.0)는 태그가 아니라 곡의 favorite(♥)로 모은다 — 들으며 ♡ 한 번이면 담긴다.
  //    담은 때는 favAt. 「담은 순서」는 이 채널에서는 ♥ 를 누른 순서다
  const FAV_KEY = "♥";
  const BASE_CHANNELS = [
    { key: FAV_KEY, name: "❤️ 즐겨듣기", fav: true },
    { key: "새벽", name: "🌅 새벽찬양" },
    { key: "기도", name: "🙏 기도찬양" },
    { key: "밝은", name: "☀️ 밝은찬양" },
    { key: "맑은", name: "💧 맑은찬양" },
    { key: "저녁", name: "🌙 저녁찬양" },
    { key: "천연계", name: "🌿 천연계", extraCat: "자연의소리" }
  ];
  function allChannels() { return [...BASE_CHANNELS, ...custom().chans]; }
  // 채널에 속한 곡 (태그 일치, 천연계는 '자연의소리' 분류도 포함)
  function channelSongs(chKey) {
    if (chKey === FAV_KEY) return favSongs();
    const ch = allChannels().find(c => c.key === chKey);
    return items().filter(x =>
      (x.tags || []).some(t => t.includes(chKey)) ||
      (ch && ch.extraCat && inCat(x, ch.extraCat)));
  }
  const inChannel = (item, chKey) => chKey === FAV_KEY ? !!item.favorite : (item.tags || []).some(t => t.includes(chKey));
  // 즐겨듣기 곡 — ♥ 를 누른 순서(favAt). 예전에 ♥ 한 곡은 favAt 이 없어 맨 앞에 목록 순서대로
  function favSongs() {
    return items().map((x, i) => [x, i]).filter(([x]) => x.favorite)
      .sort((a, b) => ((a[0].favAt || 0) - (b[0].favAt || 0)) || (a[1] - b[1])).map(([x]) => x);
  }
  // ♥ 켜고 끄기 — 켤 때 담은 때를 남긴다. 돌려줌: 켜졌으면 true
  function toggleFav(id) {
    const arr = items();
    const i = arr.findIndex(x => x.id === id);
    if (i < 0) return false;
    const on = !arr[i].favorite;
    arr[i] = Object.assign({}, arr[i], { favorite: on, favAt: on ? Date.now() : 0, updatedAt: Date.now() });
    saveItems(arr);
    return on;
  }
  // 곡을 채널에 넣고 빼기 — 채널 소속은 태그로 표현되므로 태그를 더하고 지운다
  function toggleChannel(id, chKey) {
    if (chKey === FAV_KEY) return toggleFav(id);
    const arr = items();
    const i = arr.findIndex(x => x.id === id);
    if (i < 0) return false;
    const tags = arr[i].tags || [];
    const has = inChannel(arr[i], chKey);
    const next = has ? tags.filter(t => !t.includes(chKey)) : tags.concat(chKey);
    arr[i] = Object.assign({}, arr[i], { tags: next, updatedAt: Date.now() });
    saveItems(arr);
    return !has;
  }
  // 채널·분류에 쓰이지 않는 사용자 태그 모음 (태그로 듣기 카드용)
  function userTags() {
    const chans = allChannels().filter(c => !c.fav);
    const skip = new Set(chans.map(c => c.key));
    const count = {};
    for (const it of items()) for (const t of (it.tags || [])) {
      if (!t || skip.has(t) || chans.some(c => t.includes(c.key))) continue;
      count[t] = (count[t] || 0) + 1;
    }
    return Object.entries(count).filter(([, n]) => n >= 2)      // 2곡 이상 묶인 태그만 카드로
      .sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ tag: t, n }));
  }
  const tagSongs = (tag) => items().filter(x => (x.tags || []).includes(tag));
  const LANGS = ["한글", "외국어"];

  // ── 곡이 사는 곳 (v5.30.0) — 모든 곳이 이 판정 하나를 본다 ──────────────
  const SRC_AT = ["tj", "link", "app"];
  function validSrc(src) {
    if (!src || !SRC_AT.includes(src.at)) return false;
    if (src.at === "app") return true;
    const okPath = typeof src.path === "string" && src.path && !src.path.startsWith("/") &&
      !src.path.split("/").some(seg => !seg || seg === "." || seg === "..");
    return okPath && (src.at !== "link" || /^L\d+$/.test(String(src.loc || "")));
  }
  /** { at: "tj"|"link"|"app", path?, loc? } — src 가 없거나 이상하면 app(예전 곡) */
  function srcOf(it) { return it && validSrc(it.src) ? it.src : { at: "app" }; }

  // 읽은 것을 한 차례 일(task) 동안만 기억한다(v5.36.5).
  //   곡 목록에는 가사까지 들어 있어 곡이 많으면 몇 MB 다. 예전에는 꺼낼 때마다 통째로 다시 풀었는데,
  //   「오늘」 화면 하나를 그리면서 곡마다 꺼내(_byId · 채널 카드 · 들은 기록) 800곡이면 2천 번 넘게 풀었다 —
  //   폰에서는 매일찬양이 멈춘 것처럼 보였다. 이제 한 차례 일 안에서는 한 번만 푼다.
  //   · 다음 차례 일이 오면 잊는다(setTimeout 0) — 다른 화면·숨은 재생 화면이 고친 것을 놓치지 않게
  //   · 이 화면이 저장하면(_save) 곧 잊는다 · 다른 화면이 고치면(storage) 곧 잊는다
  //   · 꺼내 주는 것은 겉 한 겹 사본 — 받은 쪽이 배열에 넣고 빼도(push·sort) 기억한 것은 그대로다
  const _memo = new Map();
  let _memoTimer = 0;
  const _forget = () => { _memo.clear(); if (_memoTimer) { clearTimeout(_memoTimer); _memoTimer = 0; } };
  window.addEventListener("storage", _forget);
  const _copy = (v) => Array.isArray(v) ? v.slice() : (v && typeof v === "object" ? Object.assign({}, v) : v);
  const _load = (k, d) => {
    if (!_memo.has(k)) {
      let v = null;
      try { v = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { v = null; }
      _memo.set(k, v);
      if (!_memoTimer) _memoTimer = setTimeout(_forget, 0);
    }
    const v = _memo.get(k);
    return v == null ? d : _copy(v);
  };
  const _save = (k, v) => { _memo.delete(k); localStorage.setItem(k, JSON.stringify(v)); };
  const _id = () => `ps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  // 로컬 기준 날짜 — toISOString(UTC)은 한국 새벽(0~9시)에 하루 전 날짜가 되므로 금지
  const _localDay = (d) => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  const today = () => _localDay(new Date());
  const tomorrow = () => _localDay(new Date(Date.now() + 86400000));

  // ── 항목 ──────────────────────────────────────────────────────────────
  function items() { return _load(K_ITEMS, []); }
  function saveItems(arr) { _save(K_ITEMS, arr); }

  // ── 분류는 여러 개 가질 수 있다 (채널과 같은 방식) ──────────────────
  //  · cats  : 이 곡이 속한 분류 전부
  //  · category : 그중 대표 분류 — 서재 목록은 대표 분류 아래 한 번만 묶여
  //    중복해서 나오지 않는다. 옛 곡은 cats가 없으므로 [category]로 본다.
  function catsOf(it) {
    if (!it) return [];
    if (Array.isArray(it.cats) && it.cats.length) return it.cats;
    return it.category ? [it.category] : [];
  }
  function inCat(it, cat) { return catsOf(it).includes(cat); }
  // 대표 분류가 늘 cats의 첫 번째가 되도록 정리해서 돌려준다
  function normCats(cats, primary) {
    const all = allCategories();
    let list = (Array.isArray(cats) ? cats : []).filter(c => all.includes(c));
    const head = all.includes(primary) ? primary : (list[0] || "기타");
    list = [head].concat(list.filter(c => c !== head));
    return list;
  }

  function add(data) {
    const item = {
      id: _id(),
      title:    data.title || "",
      category: allCategories().includes(data.category) ? data.category : "기타",
      cats:     normCats(data.cats, data.category),   // 대표 분류가 [0]번
      lang:     LANGS.includes(data.lang) ? data.lang : "한글",
      composer: data.composer || "",     // 작곡자
      lyricist: data.lyricist || "",     // 작사자
      performer: data.performer || "",   // 연주자
      verseRef: data.verseRef || "",     // 주제성경절
      youtube:  data.youtube || "",      // 유튜브 링크 (mp3와 병행 가능)
      hasAudio: !!data.hasAudio,         // 들을 음원이 있나 (app: IndexedDB · tj/link: 원본이 있나)
      ...(validSrc(data.src) ? { src: data.src } : {}),   // 곡이 사는 곳 — 없으면 app(PraiseSrc)
      lyrics:   data.lyrics || "",
      tags:     Array.isArray(data.tags) ? data.tags : [],
      favorite: false,
      memorized: false,                  // 가사 암송 완료 표시
      createdAt: Date.now(), updatedAt: Date.now()
    };
    const arr = items(); arr.push(item); saveItems(arr);
    return item;
  }

  function update(id, patch) {
    const arr = items();
    const i = arr.findIndex(x => x.id === id);
    if (i < 0) return null;
    arr[i] = Object.assign({}, arr[i], patch, { updatedAt: Date.now() });
    saveItems(arr);
    return arr[i];
  }

  // keepAudio=true면 목록 항목만 지우고 음원(IndexedDB)은 남긴다.
  // tj·link 곡의 원본 파일(tojesus/praise · 사용자 폴더)은 어느 쪽이든 건드리지 않는다 — 앱 안 저장소만 다룬다
  // (모으기 뒤 「앱 안 사본」을 남겨 둔 tj 곡도 있다 — 지울 때 그 사본은 함께 지운다. 없으면 아무 일도 없다)
  function remove(id, keepAudio) {
    saveItems(items().filter(x => x.id !== id));
    // 예약·기록에서도 정리 (기록은 남겨도 무방하나 깨진 참조 방지)
    const plan = _load(K_PLAN, {});
    for (const d in plan) { plan[d] = plan[d].filter(x => x !== id); if (!plan[d].length) delete plan[d]; }
    _save(K_PLAN, plan);
    return keepAudio ? Promise.resolve() : PraiseAudio.remove(id).catch(() => {});
  }

  // 유튜브 URL → 영상 ID (watch·youtu.be·shorts·embed 형태 지원)
  function youtubeId(url) {
    const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
    return m ? m[1] : null;
  }

  // ── 새벽예약 (큐) ─────────────────────────────────────────────────────
  // 여러 곡을 목록에서 한 번에 뺀다(v5.42.0) — 음원(앱 안 사본)은 남긴다. 예약에서도 뺀다
  function removeMany(ids) {
    const set = new Set(ids);
    if (!set.size) return 0;
    const before = items();
    saveItems(before.filter(x => !set.has(x.id)));
    const p = _load(K_PLAN, {});
    for (const d in p) { p[d] = p[d].filter(x => !set.has(x)); if (!p[d].length) delete p[d]; }
    _save(K_PLAN, p);
    return before.length - items().length;
  }
  function plan() { return _load(K_PLAN, {}); }
  function planFor(date) { return plan()[date] || []; }
  function togglePlan(date, id) {
    const p = plan();
    const list = p[date] || [];
    const has = list.includes(id);
    const next = has ? list.filter(x => x !== id) : list.concat(id);
    if (next.length) p[date] = next; else delete p[date];
    _save(K_PLAN, p);
    return !has;
  }

  // ── 들은기록 ──────────────────────────────────────────────────────────
  function log() { return _load(K_LOG, {}); }
  function logListen(id) {
    const l = log();
    const d = today();
    const list = l[d] || [];
    if (!list.includes(id)) { l[d] = list.concat(id); _save(K_LOG, l); }
  }

  // ── 목록 순서 — 채널·분류·태그 목록과 그 재생·알람 순서(매일찬양·매일기도가 함께 쓴다) ──
  //  기본은 이름순. 01·02·10 처럼 앞에 붙은 번호도 숫자 크기대로 선다(10 이 02 앞에 오지 않게).
  //  「담은 순서」는 서재에 들어온 차례 — 예전 판의 순서다. 고르는 곳은 매일찬양 목록 창.
  const K_LIST_SORT = "bible-praise-listsort";
  const LIST_SORTS = ["name", "added"];
  const _titleCollator = new Intl.Collator("ko", { numeric: true, sensitivity: "base" });
  function listSort() {
    try { const v = localStorage.getItem(K_LIST_SORT); return LIST_SORTS.includes(v) ? v : "name"; }
    catch (e) { return "name"; }
  }
  function setListSort(v) {
    if (!LIST_SORTS.includes(v)) return false;
    try { localStorage.setItem(K_LIST_SORT, v); } catch (e) { console.warn("[찬양] 목록 순서를 저장하지 못했습니다", e); }
    return true;
  }
  function sortSongs(songs) {
    if (listSort() === "added") return songs.slice();
    return songs.slice().sort((a, b) => _titleCollator.compare(a.title || "", b.title || ""));
  }

  return { get CATEGORIES() { return allCategories(); }, LANGS,
           get CHANNELS() { return allChannels(); },
           BASE_CATEGORIES, BASE_CHANNELS, custom,
           addCategory, removeCategory, addChannel, removeChannel,
           channelSongs, inChannel, toggleChannel, userTags, tagSongs, FAV_KEY, favSongs, toggleFav,
           listSort, setListSort, sortSongs,
           catsOf, inCat, normCats, srcOf, validSrc,
           today, tomorrow, items, saveItems, add, update, remove, removeMany,
           youtubeId, plan, planFor, togglePlan, log, logListen };
})();

// ============================================================================
// PraiseAudio — mp3 음원 (IndexedDB). 키 = 찬양 id
// ============================================================================
const PraiseAudio = (() => {
  const DB = "bible-praise-audio", STORE = "files";

  function _open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" }); };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();   // 아래에서 고치려고 지울 때 붙잡고 있지 않게
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
  }
  function _delete() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.deleteDatabase(DB);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }
  // 예전 백업·복원은 이 DB 를 '저장소 없는 빈 판 1'로 만들어 두곤 했다(js/backup-core.js 참고).
  // 그러면 판 1로 열어도 저장소를 만들 기회가 오지 않아 넣지도 꺼내지도 못한다.
  // 안이 비어 있으니 지우고 제 모양으로 다시 만든다.
  async function _db() {
    const db = await _open();
    if (db.objectStoreNames.contains(STORE)) return db;
    const empty = db.objectStoreNames.length === 0;
    db.close();
    if (!empty) throw new Error("찬양 음원 저장소의 모양이 다릅니다");
    await _delete();
    return _open();
  }
  function _tx(mode, fn) {
    return _db().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const out = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { db.close(); resolve(out && typeof out === "object" && "result" in out ? out.result : out); };   // 조회 미스는 undefined로 (요청 객체가 새어 나가 truthy 오판되던 버그 수정)
      tx.onerror = () => { db.close(); reject(tx.error); };
    }));
  }

  const save = (id, blob) => _tx("readwrite", os => os.put({ id, blob, mime: blob.type || "audio/mpeg", size: blob.size }));
  const get = (id) => _tx("readonly", os => os.get(id));
  const remove = (id) => _tx("readwrite", os => os.delete(id));
  async function getURL(id) { const rec = await get(id); return rec && rec.blob ? URL.createObjectURL(rec.blob) : null; }
  /** 음원이 실제로 든 곡 id 들 — 내용은 읽지 않고 열쇠만 */
  const keys = () => _tx("readonly", os => os.getAllKeys());

  // 보이지 않는 음원 — 곡 목록에 없는데 음원만 남은 것. [{ id, size }]
  // (tj·link 곡은 이 저장소에 음원이 없으므로 여기 걸리지 않는다. 모으기 뒤 「앱 안 사본」을 남긴 곡은 목록에 있어 걸리지 않는다)
  // (담는 도중 앱이 꺼지면 음원은 저장됐는데 목록에서는 빠진 채 남는다. 「목록만 삭제(음원 보관)」도 그렇다)
  // getAll 은 음원의 손잡이만 꺼낸다 — 알맹이를 메모리에 올리지 않는다
  async function orphans() {
    const listed = new Set(PraiseStore.items().map(x => x.id));
    const all = await _tx("readonly", os => os.getAll());
    return (all || []).filter(r => !listed.has(r.id))
      .map(r => ({ id: r.id, size: r.size || (r.blob && r.blob.size) || 0 }));
  }

  // 곡 목록의 「음원 있음」 표시를 실제 음원과 맞춘다 — 앱 안(app) 곡만.
  // 백업은 기본으로 mp3 를 빼고 곡 정보만 담는다. 그래서 다른 기기에 복원하면 표시만 넘어와,
  // 목록에는 곡 수가 다 보이는데 누르면 0:00 으로 말없이 끝까지 넘어가 버렸다.
  // 돌려줌: { missing: 표시는 있는데 음원이 없던 곡 수, found: 그 반대 }
  //        음원 DB 를 읽지 못하면 null — 그때는 아무 표시도 바꾸지 않는다(멀쩡한 표시를 지우지 않게)
  async function reconcile() {
    let have;
    try { have = new Set(await keys()); }
    catch (e) { console.warn("[PraiseAudio] 음원 목록을 읽지 못해 표시를 맞추지 않았습니다", e); return null; }
    let missing = 0, found = 0;
    const arr = PraiseStore.items().map(it => {
      if (PraiseStore.srcOf(it).at !== "app") return it;   // tj·link 곡은 원본으로 판정한다(PraiseSrc.check)
      const real = have.has(it.id);
      if (!!it.hasAudio === real) return it;
      if (real) found++; else missing++;
      return Object.assign({}, it, { hasAudio: real });
    });
    if (missing || found) PraiseStore.saveItems(arr);
    return { missing, found };
  }

  return { save, get, getURL, remove, keys, reconcile, orphans };
})();

// ============================================================================
// PraiseSrc — 곡이 사는 곳에 따라 소리를 꺼낸다 (v5.30.0)
// ----------------------------------------------------------------------------
//   PraiseSrc.urlOf(item)       tj·link 곡의 그 자리 주소(안드로이드가 흘려 준다) · app 이면 null
//   PraiseSrc.getURL(id)        재생 주소 — 그 자리 주소, 또는 앱 안 음원의 blob: 주소(다 쓰면 revoke)
//   PraiseSrc.blob(id)          곡 알맹이(알람 복사·공유·모으기) — 없으면 null
//   PraiseSrc.head(url)         태그 읽기용 — 앞 1MB + 끝 128바이트만(통째로 읽지 않는다)
//   PraiseSrc.check()           tj·link 곡의 원본이 있는지 보고 hasAudio 를 맞춘다 → { gone, back } | null
// ============================================================================
const PraiseSrc = (() => {
  const enc = (rel) => rel.split("/").map(encodeURIComponent).join("/");
  function urlOf(it) {
    const s = PraiseStore.srcOf(it);
    if (s.at === "tj") return "/_tojesus_/praise/" + enc(s.path);
    if (s.at === "link") return "/_praiselink_/" + encodeURIComponent(s.loc) + "/" + enc(s.path);
    return null;
  }
  const byId = (id) => PraiseStore.items().find(x => x.id === id);
  async function getURL(id) {
    const u = urlOf(byId(id));
    return u || PraiseAudio.getURL(id);
  }
  async function blob(id) {
    const it = byId(id);
    const u = urlOf(it);
    if (!u) { const rec = await PraiseAudio.get(id); return rec && rec.blob ? rec.blob : null; }
    const r = await fetch(u);
    if (!r.ok) return null;
    return r.blob();
  }
  const HEAD = 1024 * 1024, TAIL = 128;
  async function head(url) {
    const r = await fetch(url, { headers: { Range: `bytes=0-${HEAD - 1}` } });
    if (!r.ok) throw new Error(r.status === 404 ? "파일이 없습니다" : `읽지 못했습니다(${r.status})`);
    const front = await r.blob();
    const m = /\/(\d+)$/.exec(r.headers.get("Content-Range") || "");
    const size = m ? Number(m[1]) : front.size;
    if (r.status !== 206 || size <= front.size) return { blob: front, size };
    const t = await fetch(url, { headers: { Range: `bytes=-${TAIL}` } });
    const tail = t.ok ? await t.blob() : new Blob([]);
    return { blob: new Blob([front, tail]), size };
  }
  const plugin = () => {
    const P = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.PraiseLink;
    return P && typeof Capacitor.isNativePlatform === "function" && Capacitor.isNativePlatform() ? P : null;
  };
  async function check() {
    const P = plugin();
    if (!P) return null;
    const arr = PraiseStore.items();
    const idx = [], items = [];
    arr.forEach((it, i) => { const s = PraiseStore.srcOf(it); if (s.at !== "app") { idx.push(i); items.push(s); } });
    if (!items.length) return { gone: 0, back: 0 };
    let res;
    try { res = await P.exists({ items }); }
    catch (e) { console.warn("[PraiseSrc] 원본을 확인하지 못했습니다 — 표시를 그대로 둡니다", e); return null; }
    const ok = (res && res.ok) || [];
    let gone = 0, back = 0;
    const next = PraiseStore.items().slice();
    idx.forEach((i, k) => {
      if (typeof ok[k] !== "boolean") return;   // 모른다(tojesus 가 닿지 않음) — 🚫 로 바꾸지 않는다
      const real = ok[k];
      if (!next[i] || next[i].id !== arr[i].id || !!next[i].hasAudio === real) return;
      if (real) back++; else gone++;
      next[i] = Object.assign({}, next[i], { hasAudio: real });
    });
    if (gone || back) PraiseStore.saveItems(next);
    return { gone, back };
  }
  return { urlOf, getURL, blob, head, check, available: () => !!plugin() };
})();
