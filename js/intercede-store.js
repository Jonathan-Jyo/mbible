// ============================================================================
// IntercedeStore — 중보기도의 사람 목록 (분류 → 가정 → 구성원) + 중보 기록
// ----------------------------------------------------------------------------
// · 기도제목 자체는 PrayStore(bible-pray-items)를 그대로 쓴다.
//   제목에 personId(또는 houseId)를 붙여 "누구를 위한 기도인가"만 잇는다.
//   그래야 응답 기록·비밀기도·전환·태그 검색·허브 달력을 두 벌 만들지 않는다.
// · 키는 모두 "bible-pray-" 로 시작 → 백업(backup-core.js)에 저절로 들어간다.
// · 분류는 두 단계(대·중)까지. 중분류 없는 대분류(특별)도 된다.
// ============================================================================

const IntercedeStore = (() => {
  const K_CATS   = "bible-pray-icats";
  const K_HOUSES = "bible-pray-houses";
  const K_PEOPLE = "bible-pray-people";
  const K_LOG    = "bible-pray-ilog";
  const K_CFG    = "bible-pray-icfg";
  const K_ITEMS  = "bible-pray-items";      // 지우기 전 "기도제목이 붙어 있나"만 본다

  // 처음 열 때 채우는 분류(2026-12-20 대표 지정). days: 0=일 … 6=안식일
  // 안식일(6)에는 분류 대신 "마음에 남는 사람"으로 고른 사람들을 위해 기도한다(대표 결정).
  // 특별은 날마다 함께 보이지 않는다(대표 결정) → 금요일 몫.
  const DEFAULT_CATS = [
    { name: "가족",         subs: ["친가", "처가", "친족"],                         days: [0] },
    { name: "살렘",         subs: ["교회", "동네1", "동네2", "동네3", "동네4"],       days: [1] },
    { name: "홍동성경교실", subs: ["교회", "약국", "동네"],                         days: [2] },
    { name: "선교회",       subs: ["중국", "동남아", "터키", "한국"],               days: [3] },
    { name: "아낙꾸",       subs: ["소곡모", "호부통고", "마나도", "자야푸라", "한국"], days: [4] },
    { name: "특별",         subs: [],                                            days: [5] }
  ];
  const MODES = ["weekday", "all"];          // 차례 돌기(cycle)는 4단계에서
  const SABBATH = 6;
  const SLOT_OK = ["dawn", "noon", "eve", "none"];   // 오늘의 기도에 「🤲 중보」 줄을 둘 시간대(none = 두지 않음)
  // 사람 이력·상태는 기도제목과 같은 규칙(PrayStore.HISTORY)을 쓴다 — 두 벌로 갈라지지 않게
  const H = PrayStore.HISTORY;

  function _load(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function _save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
  function _id(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; }
  const _localDay = (d) => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  function today() { return _localDay(new Date()); }
  function _name(s, what) {
    const v = String(s || "").trim();
    if (!v) throw new Error(`${what} 이름을 적어 주세요`);
    return v;
  }
  const _byOrder = (a, b) => (a.order || 0) - (b.order || 0);

  // ── 분류 ──────────────────────────────────────────────────────────────
  function _seed() {
    const out = [];
    DEFAULT_CATS.forEach((c, i) => {
      const top = { id: _id("ic"), name: c.name, parent: null, order: i, days: c.days.slice(), daily: !!c.daily };
      out.push(top);
      c.subs.forEach((s, j) => out.push({ id: _id("ic"), name: s, parent: top.id, order: j }));
    });
    _save(K_CATS, out);
    return out;
  }
  function cats() { const v = _load(K_CATS, null); return Array.isArray(v) ? _mergeSameCats(v) : _seed(); }

  const _nameKey = (s) => String(s || "").normalize("NFC").trim();   // 맥에서 온 자모 풀린 이름도 같은 이름으로

  // 같은 자리에 같은 이름의 분류가 둘이면 하나로 합친다(2026-12-23).
  //   까닭: 기본 분류의 id 는 기기마다 다른데 백업 복원은 id 로 합쳐서, 다른 기기의 백업을 들이면 두 벌이 됐다.
  //   가정이 더 많이 든 쪽(같으면 이 기기 것)의 설정을 남기고, 다른 쪽의 중분류·가정은 그리로 옮긴다.
  function _mergeSameCats(list) {
    const keyOf = (c, parent) => JSON.stringify([parent || "", _nameKey(c.name)]);
    const seen = new Set();
    if (!list.some(c => { const k = keyOf(c, c.parent); return seen.has(k) || !seen.add(k); })) return list;

    const hs = houses();
    const load = (c) => hs.filter(h => h.catId === c.id || list.some(s => s.parent === c.id && s.id === h.catId)).length;
    const idMap = new Map();                       // 없어지는 id → 남는 id
    const keepOne = (group) => {                   // 같은 이름끼리 묶어 하나만 남긴다
      const best = new Map();
      group.forEach(({ c, key }) => { const b = best.get(key); if (!b || load(c) > load(b)) best.set(key, c); });
      group.forEach(({ c, key }) => { if (best.get(key) !== c) idMap.set(c.id, best.get(key).id); });
    };
    keepOne(list.filter(c => !c.parent).map(c => ({ c, key: keyOf(c, null) })));
    const parentOf = (c) => idMap.get(c.parent) || c.parent;
    keepOne(list.filter(c => c.parent).map(c => ({ c, key: keyOf(c, parentOf(c)) })));

    const next = list.filter(c => !idMap.has(c.id)).map(c => (c.parent ? Object.assign({}, c, { parent: parentOf(c) }) : c));
    // 가정을 먼저 옮긴다 — 도중에 멈춰도 가정이 없는 분류를 가리키지 않게
    _save(K_HOUSES, hs.map(h => (idMap.has(h.catId) ? Object.assign({}, h, { catId: idMap.get(h.catId) }) : h)));
    _save(K_CATS, next);
    return next;
  }
  // 같은 자리에 같은 이름을 두지 않는다(두면 위에서 하나로 합쳐진다)
  function _noSameName(name, parent, exceptId) {
    if (cats().some(c => c.id !== exceptId && (c.parent || null) === (parent || null) && _nameKey(c.name) === _nameKey(name)))
      throw new Error(`「${name}」 분류가 이미 있습니다`);
  }
  function cat(id) { return cats().find(c => c.id === id) || null; }
  function topCats() { return cats().filter(c => !c.parent).sort(_byOrder); }
  function subCats(parentId) { return cats().filter(c => c.parent === parentId).sort(_byOrder); }

  function addCat(data) {
    const name = _name(data && data.name, "분류");
    const parent = (data && data.parent) || null;
    const all = cats();
    if (parent) {
      const p = all.find(c => c.id === parent);
      if (!p) throw new Error("위 분류를 찾을 수 없습니다");
      if (p.parent) throw new Error("분류는 두 단계(대·중)까지만 만듭니다");
    }
    _noSameName(name, parent, null);
    const siblings = all.filter(c => (c.parent || null) === parent);
    const order = siblings.reduce((m, c) => Math.max(m, c.order || 0), -1) + 1;
    const c = parent ? { id: _id("ic"), name, parent, order }
                     : { id: _id("ic"), name, parent: null, order, days: [], daily: false };
    _save(K_CATS, all.concat(c));
    return c;
  }
  function _patchCat(id, patch) {
    const all = cats();
    const i = all.findIndex(c => c.id === id);
    if (i < 0) return null;
    const next = all.slice();
    next[i] = Object.assign({}, all[i], patch);
    _save(K_CATS, next);
    return next[i];
  }
  function renameCat(id, name) {
    const c = cat(id);
    if (!c) return null;
    const v = _name(name, "분류");
    _noSameName(v, c.parent, id);
    return _patchCat(id, { name: v });
  }
  function setCatDays(id, days) {
    const v = (Array.isArray(days) ? days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6);
    return _patchCat(id, { days: Array.from(new Set(v)).sort() });
  }
  function setCatDaily(id, on) { return _patchCat(id, { daily: !!on }); }

  // 같은 단계 안에서 한 칸 위(-1)·아래(+1)로
  function moveCatOrder(id, dir) {
    const c = cat(id);
    if (!c) return false;
    const sibs = cats().filter(x => (x.parent || null) === (c.parent || null)).sort(_byOrder);
    const i = sibs.findIndex(x => x.id === id);
    const j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= sibs.length) return false;
    const swapped = sibs.slice();
    [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
    const rank = new Map(swapped.map((x, k) => [x.id, k]));
    _save(K_CATS, cats().map(x => rank.has(x.id) ? Object.assign({}, x, { order: rank.get(x.id) }) : x));
    return true;
  }

  // 안에 하위 분류나 가정이 있으면 지우지 않는다(먼저 옮기게)
  function removeCat(id) {
    if (!cat(id)) return { ok: false, reason: "없는 분류입니다" };
    if (subCats(id).length) return { ok: false, reason: "안에 하위 분류가 있습니다" };
    if (houses().some(h => h.catId === id)) return { ok: false, reason: "안에 가정이 있습니다. 먼저 다른 분류로 옮겨 주세요" };
    _save(K_CATS, cats().filter(c => c.id !== id));
    return { ok: true };
  }

  // ── 가정 ──────────────────────────────────────────────────────────────
  function houses() { return _load(K_HOUSES, []); }
  function house(id) { return houses().find(h => h.id === id) || null; }
  function housesIn(catId, opt) {
    const all = !!(opt && opt.all);
    return houses().filter(h => h.catId === catId && (all || !h.archivedAt)).sort(_byOrder);
  }
  function addHouse(data) {
    const catId = data && data.catId;
    if (!cat(catId)) throw new Error("분류를 찾을 수 없습니다");
    const name = _name(data.name, "가정");
    const all = houses();
    const order = all.filter(h => h.catId === catId).reduce((m, h) => Math.max(m, h.order || 0), -1) + 1;
    const h = { id: _id("ih"), catId, name, headId: null, order, archivedAt: null, createdAt: Date.now() };
    _save(K_HOUSES, all.concat(h));
    return h;
  }
  function _patchHouse(id, patch) {
    const all = houses();
    const i = all.findIndex(h => h.id === id);
    if (i < 0) return null;
    const next = all.slice();
    next[i] = Object.assign({}, all[i], patch);
    _save(K_HOUSES, next);
    return next[i];
  }
  function renameHouse(id, name) { return _patchHouse(id, { name: _name(name, "가정") }); }
  function moveHouse(id, catId) {
    if (!cat(catId)) throw new Error("분류를 찾을 수 없습니다");
    const order = houses().filter(h => h.catId === catId).reduce((m, h) => Math.max(m, h.order || 0), -1) + 1;
    return _patchHouse(id, { catId, order });
  }
  function setHead(houseId, personId) {
    const p = person(personId);
    if (!p || p.houseId !== houseId) throw new Error("이 가정의 구성원이 아닙니다");
    return _patchHouse(houseId, { headId: personId });
  }
  function archiveHouse(id, date) { return _patchHouse(id, { archivedAt: date || today() }); }
  function restoreHouse(id) { return _patchHouse(id, { archivedAt: null }); }
  function removeHouse(id) {
    if (!house(id)) return { ok: false, reason: "없는 가정입니다" };
    if (_hasItems({ houseId: id })) return { ok: false, reason: "가정 기도제목이 있습니다. 보관해 주세요" };
    if (people().some(p => p.houseId === id)) return { ok: false, reason: "구성원이 있습니다" };
    _save(K_HOUSES, houses().filter(h => h.id !== id));
    return { ok: true };
  }

  // ── 사람 ──────────────────────────────────────────────────────────────
  // 이력이 없던 사람(1단계 이전 자료)은 읽을 때 시작 이력을 만든다
  function people() {
    return _load(K_PEOPLE, []).map(p => Array.isArray(p.history) ? p
      : Object.assign({ status: "open", slots: [], pick: false }, p,
          { start: p.start || today(), history: [H.ev("start", p.start || today())] }));
  }
  function person(id) { return people().find(p => p.id === id) || null; }

  // 대표자는 늘 맨 앞, 나머지는 담은 순서
  function members(houseId, opt) {
    const all = !!(opt && opt.all);
    const h = house(houseId);
    const headId = h ? h.headId : null;
    return people().filter(p => p.houseId === houseId && (all || !p.archivedAt))
      .sort((a, b) => (a.id === headId ? -1 : b.id === headId ? 1 : _byOrder(a, b)));
  }
  function addPerson(data) {
    const houseId = data && data.houseId;
    const h = house(houseId);
    if (!h) throw new Error("가정을 찾을 수 없습니다");
    const name = _name(data.name, "사람");
    const all = people();
    const order = all.filter(p => p.houseId === houseId).reduce((m, p) => Math.max(m, p.order || 0), -1) + 1;
    const start = data.start || today();
    const p = { id: _id("ip"), houseId, name, relation: String(data.relation || "").trim(), order,
                archivedAt: null, moves: [],
                // 사람 자체의 기도 이력(시작·멈춤·재개·종료·응답) — 특별한 분을 매일기도로 넘길 때도 쓴다
                status: "open", start, history: [H.ev("start", start)],
                slots: [],          // 비어 있으면 중보 탭에서만. 시간대를 넣으면 오늘의 기도에도 뜬다(2단계 화면)
                pick: false,        // 안식일에 기도할 "마음에 남는 사람"
                createdAt: Date.now() };
    _save(K_PEOPLE, all.concat(p));
    if (data.isHead || !h.headId) _patchHouse(houseId, { headId: p.id });   // 첫 사람은 저절로 대표자
    return p;
  }
  function _patchPerson(id, patch) {
    const all = people();
    const i = all.findIndex(p => p.id === id);
    if (i < 0) return null;
    const next = all.slice();
    next[i] = Object.assign({}, all[i], patch);
    _save(K_PEOPLE, next);
    return next[i];
  }
  function updatePerson(id, patch) {
    const safe = {};
    if (patch && "name" in patch) safe.name = _name(patch.name, "사람");
    if (patch && "relation" in patch) safe.relation = String(patch.relation || "").trim();
    return _patchPerson(id, safe);
  }

  // 대표자가 떠나면 남은 사람 중 맨 앞이 대표자를 맡는다(없으면 빈칸)
  function _handOverHead(houseId, leavingId) {
    const h = house(houseId);
    if (!h || h.headId !== leavingId) return;
    const rest = people().filter(p => p.houseId === houseId && p.id !== leavingId && !p.archivedAt).sort(_byOrder);
    _patchHouse(houseId, { headId: rest.length ? rest[0].id : null });
  }

  // 한 사람만 다른 가정으로(예: 자녀가 결혼해 새 가정). 옮긴 기록을 남긴다.
  function movePerson(id, toHouseId, opt) {
    const p = person(id);
    const to = house(toHouseId);
    if (!p) throw new Error("사람을 찾을 수 없습니다");
    if (!to) throw new Error("가정을 찾을 수 없습니다");
    if (p.houseId === toHouseId) return p;
    _handOverHead(p.houseId, id);
    const order = people().filter(x => x.houseId === toHouseId).reduce((m, x) => Math.max(m, x.order || 0), -1) + 1;
    const moved = _patchPerson(id, {
      houseId: toHouseId, order,
      moves: (p.moves || []).concat({ date: (opt && opt.date) || today(), from: p.houseId, to: toHouseId })
    });
    if ((opt && opt.asHead) || !to.headId) _patchHouse(toHouseId, { headId: id });
    return moved;
  }
  // ── 사람 이력 (기도제목과 같은 규칙) ─────────────────────────────────
  const PERSON_EVENTS = ["pause", "resume", "end", "answer"];
  function _personPatch(history) {
    const f = H.fromHistory(history);
    return { history: f.history, status: f.status, start: f.start, pausedAt: f.pausedAt,
             answeredAt: f.answeredAt, closedAt: f.closedAt };
  }
  function _mustPerson(id) { const p = person(id); if (!p) throw new Error("사람을 찾을 수 없습니다"); return p; }
  function addPersonEvent(id, type, date, note) {
    if (!PERSON_EVENTS.includes(type)) throw new Error(`알 수 없는 이력 종류입니다: ${type}`);
    const d = date || today();
    if (!H.isDay(d)) throw new Error("날짜는 YYYY-MM-DD 꼴로 적어 주세요");
    const p = _mustPerson(id);
    return _patchPerson(id, _personPatch(H.place(p.history, null, H.ev(type, d, note))));
  }
  function editPersonEvent(id, index, patch) {
    const p = _mustPerson(id);
    const ev = p.history[index];
    if (!ev) throw new Error("이력을 찾을 수 없습니다");
    const d = patch && "date" in patch ? patch.date : ev.date;
    if (!H.isDay(d)) throw new Error("날짜는 YYYY-MM-DD 꼴로 적어 주세요");
    const fresh = H.ev(ev.type, d, patch && "note" in patch ? patch.note : ev.note);
    return _patchPerson(id, _personPatch(H.place(p.history, index, fresh)));
  }
  function removePersonEvent(id, index) {
    if (index === 0) throw new Error("시작 이력은 지울 수 없습니다(날짜를 고쳐 주세요)");
    const p = _mustPerson(id);
    if (!p.history[index]) throw new Error("이력을 찾을 수 없습니다");
    return _patchPerson(id, _personPatch(p.history.filter((_, i) => i !== index)));
  }
  // 매일기도(새벽·점심·저녁)로 넘기기 — 빈 배열이면 중보 탭에만 남는다
  function setPersonSlots(id, slots) {
    const ok = ["dawn", "noon", "eve"];
    _mustPerson(id);
    return _patchPerson(id, { slots: (Array.isArray(slots) ? slots : []).filter(s => ok.includes(s)) });
  }
  function personsInSlot(slot) {
    const hs = houses();
    return people().filter(p => !p.archivedAt && p.status === "open" && (p.slots || []).includes(slot)
      && hs.some(h => h.id === p.houseId && !h.archivedAt));
  }

  // ── 안식일: 마음에 남는 사람 ─────────────────────────────────────────
  function togglePick(id) {
    const p = _mustPerson(id);
    _patchPerson(id, { pick: !p.pick });
    return !p.pick;
  }
  // 옛 기도제목의 "대상자 이름"(person)과 같은 이름의 사람 — 옮기기 화면의 추천
  function findByName(name) {
    const n = String(name || "").trim();
    return n ? people().filter(p => p.name === n) : [];
  }
  function picks() {
    const hs = houses();
    const live = (p) => { const h = hs.find(x => x.id === p.houseId); return h && !h.archivedAt; };
    return people().filter(p => p.pick && !p.archivedAt && live(p));
  }

  function archivePerson(id, date) {
    const p = person(id);
    if (!p) return null;
    _handOverHead(p.houseId, id);
    return _patchPerson(id, { archivedAt: date || today() });
  }
  function restorePerson(id) {
    const p = _patchPerson(id, { archivedAt: null });
    if (p) { const h = house(p.houseId); if (h && !h.headId) _patchHouse(h.id, { headId: id }); }
    return p;
  }
  function _hasItems(ref) {
    const items = _load(K_ITEMS, []);
    return items.some(x => x && ((ref.personId && x.personId === ref.personId) || (ref.houseId && x.houseId === ref.houseId)));
  }
  // 기도제목이 붙은 사람은 지우지 않는다 — 응답의 기록이 사라지므로 보관을 권한다
  function removePerson(id) {
    const p = person(id);
    if (!p) return { ok: false, reason: "없는 사람입니다" };
    if (_hasItems({ personId: id })) return { ok: false, reason: "기도제목이 있습니다. 보관해 주세요" };
    _handOverHead(p.houseId, id);
    _save(K_PEOPLE, people().filter(x => x.id !== id));
    const l = log();
    const next = {};
    for (const [d, day] of Object.entries(l)) {
      const ps = (day.people || []).filter(x => x !== id);
      if (ps.length) next[d] = Object.assign({}, day, { people: ps });
    }
    _save(K_LOG, next);
    return { ok: true };
  }

  // ── 오늘의 분류 ───────────────────────────────────────────────────────
  function config() { return Object.assign({ mode: "weekday", slot: "eve" }, _load(K_CFG, {})); }
  function setConfig(patch) {
    const next = Object.assign({}, config(), patch);
    if (!MODES.includes(next.mode)) next.mode = "weekday";
    if (!SLOT_OK.includes(next.slot)) next.slot = "eve";
    _save(K_CFG, next);
    return next;
  }
  function _weekday(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
    if (!m) return new Date().getDay();
    return new Date(+m[1], +m[2] - 1, +m[3]).getDay();      // 로컬 날짜 — UTC 로 읽으면 하루 밀린다
  }
  function catsForDate(dateStr) {
    const tops = topCats();
    if (config().mode === "all") return tops;
    const wd = _weekday(dateStr);
    return tops.filter(c => c.daily || (c.days || []).includes(wd));
  }
  // 오늘 기도할 몫: 분류들 + (안식일이면) 고른 사람들
  function planForDate(dateStr) {
    const isSabbath = config().mode === "weekday" && _weekday(dateStr) === SABBATH;
    return { cats: catsForDate(dateStr), people: isSabbath ? picks() : [], sabbath: isSabbath };
  }

  // 그날 기도할 사람 — 오늘 분류의 사람 + (안식일) 고른 사람. 보관·종료는 빼고 한 사람은 한 번
  function _peopleUnder(top) {
    const catIds = [top.id].concat(subCats(top.id).map(c => c.id));
    return catIds.flatMap(id => housesIn(id)).flatMap(h => members(h.id));
  }
  function peopleForDate(dateStr) {
    const plan = planForDate(dateStr);
    const all = plan.cats.flatMap(_peopleUnder).concat(plan.people).filter(p => p.status !== "closed");
    const seen = new Set();
    return all.filter(p => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  }

  // 검색 — 이름·관계·가정 이름. 가정 이름이 맞으면 그 식구 모두. [{ house, people }]
  function search(q) {
    const t = String(q || "").trim().toLowerCase();
    if (!t) return [];
    const hit = (s) => String(s || "").toLowerCase().includes(t);
    const out = [];
    for (const top of topCats()) {
      const catIds = [top.id].concat(subCats(top.id).map(c => c.id));
      for (const h of catIds.flatMap(id => housesIn(id))) {
        const ms = members(h.id);
        const ps = hit(h.name) ? ms : ms.filter(p => hit(p.name) || hit(p.relation));
        if (ps.length || hit(h.name)) out.push({ house: h, people: ps });
      }
    }
    return out;
  }

  // ── 중보 기록 (사람마다 체크) ─────────────────────────────────────────
  //  { "2026-12-20": { people: [personId, …] } }
  function log() { return _load(K_LOG, {}); }
  function checked(date) { return ((log()[date] || {}).people || []).slice(); }
  function isChecked(date, personId) { return checked(date).includes(personId); }
  function _setDay(date, ids) {
    const l = log();
    const next = Object.assign({}, l);
    if (ids.length) next[date] = Object.assign({}, l[date] || {}, { people: ids });
    else delete next[date];
    _save(K_LOG, next);
  }
  function toggleCheck(date, personId) {
    const cur = checked(date);
    const on = !cur.includes(personId);
    _setDay(date, on ? cur.concat(personId) : cur.filter(x => x !== personId));
    return on;
  }
  function checkHouse(date, houseId, on) {
    const ids = members(houseId).map(p => p.id);
    const cur = checked(date).filter(x => !ids.includes(x));
    _setDay(date, on ? cur.concat(ids) : cur);
  }

  return {
    today, DEFAULT_CATS,
    cats, cat, topCats, subCats, addCat, renameCat, setCatDays, setCatDaily, moveCatOrder, removeCat,
    houses, house, housesIn, addHouse, renameHouse, moveHouse, setHead, archiveHouse, restoreHouse, removeHouse,
    people, person, members, addPerson, updatePerson, movePerson, archivePerson, restorePerson, removePerson,
    addPersonEvent, editPersonEvent, removePersonEvent, setPersonSlots, personsInSlot, togglePick, picks, findByName,
    config, setConfig, catsForDate, planForDate, peopleForDate, search,
    log, checked, isChecked, toggleCheck, checkHouse
  };
})();
