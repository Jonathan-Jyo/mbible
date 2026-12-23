// ============================================================================
// PrayStore — 매일기도 데이터 (localStorage) + 비밀기도 암호화 (WebCrypto)
// ----------------------------------------------------------------------------
// · 기도제목/기도기록/감사노트는 텍스트라 localStorage로 충분 (수년치 ≒ 수 MB)
// · 🔒 비밀 기도제목: 제목·내용을 AES-GCM으로 암호화해 저장
//   - PIN은 어디에도 저장하지 않고 PBKDF2로 키만 유도 (PIN 분실 시 복구 불가)
//   - 대상·상태·시간대는 평문 유지 → 잠긴 상태에서도 목록·통계는 동작
// · pray.html과 reader.html(절→기도제목 보내기)이 함께 사용
// ============================================================================

const PrayStore = (() => {
  const K_ITEMS  = "bible-pray-items";
  const K_LOG    = "bible-pray-log";
  const K_THANKS = "bible-pray-thanks";

  const TARGETS = ["세계선교", "공동체", "VIP", "교인", "이웃", "가족", "개인"];   // 목록·선택 순서: 큰 것부터
  const ICP_TARGET = "중보";     // 중보 탭의 사람·가정에 붙은 기도제목 (TARGETS 목록·선택지에는 넣지 않는다)
  const TYPES   = ["간구", "회개", "도고", "감사", "찬양"];
  const SLOTS   = [["dawn", "새벽"], ["noon", "점심"], ["eve", "저녁/밤"]];
  const STATUS  = [["open", "기도중"], ["answered", "응답됨"], ["waiting", "기다림"], ["closed", "마침"],
                   ["paused", "중단"], ["moved", "전환"]];

  function _load(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key) || "null"); return v === null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function _save(key, v) { localStorage.setItem(key, JSON.stringify(v)); }
  function _id(prefix) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`; }
  // 로컬 기준 날짜 — toISOString(UTC)은 한국 새벽(0~9시)에 하루 전 날짜가 되므로 금지
  const _localDay = (d) => { const p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  function today() { return _localDay(new Date()); }

  // ── 기도제목 ──────────────────────────────────────────────────────────
  function items() {
    return _load(K_ITEMS, []).map(x => {
      if (!x) return x;
      let y = x;
      // 예전 이름 '구도자'로 저장된 항목은 읽을 때 VIP로 이행
      if (y.target === "구도자") y = Object.assign({}, y, { target: "VIP" });
      // person이 없던 시절 나눔앱이 만든 항목은 태그 ["VIP", 이름]에서 이름을 되살린다
      if (!y.person && Array.isArray(y.tags) && y.tags[0] === "VIP" && y.tags[1])
        y = Object.assign({}, y, { person: y.tags[1] });
      // 이력(history)이 없던 시절의 기도제목은 남아 있는 날짜 칸으로 이력을 만들어 보인다
      if (!Array.isArray(y.history)) y = Object.assign({}, y, { history: _legacyHistory(y) });
      return y;
    });
  }

  // ── 이력: 시작·멈춤·재개·종료·응답(+전환) — 몇 번이든 날짜를 남긴다 ───
  //  [{ type, date: "YYYY-MM-DD", note }] 날짜 순. 상태는 마지막 사건을 따른다.
  const EVENTS = ["start", "pause", "resume", "end", "answer", "move"];
  const EVENT_STATUS = { start: "open", resume: "open", pause: "paused", end: "closed", answer: "answered", move: "moved" };
  const _isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
  const _ev = (type, date, note) => ({ type, date, note: note || "" });

  function _legacyHistory(x) {
    const h = [_ev("start", x.start || today())];
    if (x.pausedAt) h.push(_ev("pause", x.pausedAt));
    if (x.movedAt) h.push(_ev("move", x.movedAt));
    if (x.answeredAt) h.push(_ev("answer", x.answeredAt));
    if (x.closedAt) h.push(_ev("end", x.closedAt));
    return h.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  // 이력에서 상태와 옛 날짜 칸(start·pausedAt·answeredAt·closedAt)을 다시 계산한다.
  // 옛 칸을 남겨 두는 까닭: 기존 화면·허브 달력·태그 검색이 그 칸을 읽는다.
  function _fromHistory(history) {
    const last = history[history.length - 1];
    const lastOf = (t) => { for (let i = history.length - 1; i >= 0; i--) if (history[i].type === t) return history[i].date; return null; };
    const status = EVENT_STATUS[last.type];
    return {
      history, status,
      start: history[0].date,
      pausedAt: status === "paused" ? last.date : null,
      answeredAt: lastOf("answer"),      // 응답 뒤에 종료·멈춤을 적어도 응답 날짜는 남긴다
      closedAt: status === "closed" ? last.date : null
    };
  }

  // 같은 날짜면 넣은 차례를 지킨다(정렬이 안정적이어야 '멈춤→재개' 같은 날 순서가 안 뒤집힌다)
  function _insertSorted(history, ev) {
    let i = history.length;
    while (i > 0 && history[i - 1].date > ev.date) i--;
    return history.slice(0, i).concat(ev, history.slice(i));
  }

  // 사건 하나를 이력에 놓는다(index 가 있으면 그 자리를 고친다). 시작은 늘 맨 앞:
  // 시작일보다 앞선 날짜는 받지 않고, 시작일을 고칠 때도 뒤 기록보다 늦어지지 않게.
  function _place(history, index, fresh) {
    if (index === 0) {
      const rest = history.slice(1);
      if (rest.length && fresh.date > rest[0].date) throw new Error(`시작일은 뒤 기록(${rest[0].date})보다 늦을 수 없습니다`);
      return [fresh].concat(rest);
    }
    // 날짜가 그대로면(메모만 고침) 제자리 — 빼고 다시 끼우면 같은 날 사건 순서가 뒤집힌다
    if (index != null && history[index] && history[index].date === fresh.date)
      return history.map((e, i) => (i === index ? fresh : e));
    const base = index == null ? history : history.filter((_, i) => i !== index);
    if (fresh.date < base[0].date) throw new Error(`시작일(${base[0].date})보다 앞선 날짜입니다`);
    return [base[0]].concat(_insertSorted(base.slice(1), fresh));
  }

  function _item(id) {
    const x = items().find(y => y.id === id);
    if (!x) throw new Error("기도제목을 찾을 수 없습니다");
    return x;
  }

  function addEvent(id, type, date, note) {
    if (!EVENTS.includes(type) || type === "start") throw new Error(`알 수 없는 이력 종류입니다: ${type}`);
    const d = date || today();
    if (!_isDay(d)) throw new Error("날짜는 YYYY-MM-DD 꼴로 적어 주세요");
    const x = _item(id);
    return _write(id, _fromHistory(_place(x.history, null, _ev(type, d, note))));
  }

  function editEvent(id, index, patch) {
    const x = _item(id);
    const ev = x.history[index];
    if (!ev) throw new Error("이력을 찾을 수 없습니다");
    const d = patch && "date" in patch ? patch.date : ev.date;
    if (!_isDay(d)) throw new Error("날짜는 YYYY-MM-DD 꼴로 적어 주세요");
    const fresh = _ev(ev.type, d, patch && "note" in patch ? patch.note : ev.note);
    return _write(id, _fromHistory(_place(x.history, index, fresh)));
  }

  function removeEvent(id, index) {
    if (index === 0) throw new Error("시작 이력은 지울 수 없습니다(날짜를 고쳐 주세요)");
    const x = _item(id);
    if (!x.history[index]) throw new Error("이력을 찾을 수 없습니다");
    return _write(id, _fromHistory(x.history.filter((_, i) => i !== index)));
  }

  // ── 옛 기도제목을 중보로 옮기기 (2026-12-20 대표 요청) ─────────────
  // 옮길 후보: 대상이 "가족"이고 아직 사람·가정에 붙지 않은 것(다른 대상도 넘길 수 있다)
  function icpCandidates(target) {
    const t = target || "가족";
    return items().filter(x => x && x.target === t && !x.personId && !x.houseId);
  }
  // 사람(personId)이나 가정(houseId)에 붙인다. 원래 대상·시간대는 prev 에 남겨 되돌릴 수 있게.
  // keepSlots: 새벽·점심·저녁 목록에도 계속 보이게 할지(기본: 아니오 → 중보 탭에서만)
  function attachToIcp(id, ref, opt) {
    const x = _item(id);
    if (!ref || (!ref.personId && !ref.houseId)) throw new Error("옮겨 갈 사람이나 가정을 골라 주세요");
    return _write(id, {
      target: ICP_TARGET, personId: ref.personId || null, houseId: ref.personId ? null : ref.houseId,
      slots: opt && opt.keepSlots ? x.slots : [],
      prev: x.prev || { target: x.target, slots: x.slots }
    });
  }
  function detachFromIcp(id) {
    const x = _item(id);
    const prev = x.prev || { target: "가족", slots: ["dawn"] };
    return _write(id, { target: prev.target, slots: prev.slots && prev.slots.length ? prev.slots : ["dawn"],
                        personId: null, houseId: null, prev: null });
  }

  function itemsFor(ref) {
    return items().filter(x => x && ((ref.personId && x.personId === ref.personId) || (ref.houseId && x.houseId === ref.houseId)));
  }
  function saveItems(arr) { _save(K_ITEMS, arr); }

  function add(data) {
    // 중보 기도제목: 사람(personId)이나 가정(houseId)에 붙는다. 시간대를 비워 두면
    // 새벽·점심·저녁 목록에 뜨지 않고 중보 탭에서만 보인다.
    const forIcp = !!(data.personId || data.houseId);
    const start = data.start || today();
    const item = {
      id: _id("pr"),
      target:  forIcp ? ICP_TARGET : (TARGETS.includes(data.target) ? data.target : "개인"),
      type:    TYPES.includes(data.type) ? data.type : "간구",
      title:   data.title || "",
      content: data.content || "",
      person:  data.person || "",     // 기도 대상자 이름 — 늘 평문 (비밀 기도라도 누구를 위한 기도인지는 보이게)
      promiseRef:  data.promiseRef  || "",   // 약속말씀 장절 (예: "요 15:7 (개역한글)")
      promiseText: data.promiseText || "",   // 약속말씀 본문
      tags:    Array.isArray(data.tags) ? data.tags : [],
      slots:   Array.isArray(data.slots) && (data.slots.length || forIcp) ? data.slots : ["dawn"],
      personId: data.personId || null,
      houseId:  data.houseId || null,
      status:  "open",
      start,
      history: [_ev("start", start)],
      answeredAt: null,
      answer:  "",
      pausedAt: null,          // 중단한 날 (되살리면 지운다)
      movedAt:  null,          // 전환한 날
      movedTo:  null,          // 넘어간 새 기도의 id — 되짚어 볼 수 있게
      movedFrom: data.movedFrom || null,   // 이 기도가 어느 기도에서 넘어왔나
      secret:  false,          // 암호화는 setSecret()을 통해서만 켠다
      enc:     null,           // 암호문 (secret일 때 title/content 대신)
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    const arr = items(); arr.push(item); saveItems(arr);
    return item;
  }

  // 기존 화면의 단추(중단·되살림·응답·전환)는 status 만 바꿔 부른다.
  // 상태가 바뀌면 그 사건을 이력에 저절로 덧붙여, 어느 길로 바꿔도 날짜가 남게 한다.
  const STATUS_EVENT = { paused: "pause", answered: "answer", closed: "end", moved: "move" };
  function update(id, patch) {
    const old = items().find(x => x.id === id);
    if (!old) return null;
    let extra = {};
    if (patch && patch.status && patch.status !== old.status && !patch.history) {
      const type = STATUS_EVENT[patch.status] || (patch.status === "open" && old.status !== "waiting" ? "resume" : null);
      if (type) {
        const date = patch.answeredAt || patch.pausedAt || patch.movedAt || patch.closedAt || today();
        // 기존 단추 길은 막지 않는다 — 시작보다 앞선 날짜여도 시작 뒤에 붙인다
        extra = { history: [old.history[0]].concat(_insertSorted(old.history.slice(1), _ev(type, date))) };
        if (type === "end" && !patch.closedAt) extra.closedAt = date;
      }
    }
    return _write(id, Object.assign({}, patch, extra));
  }
  // 이력 덧붙이기 없이 그대로 쓴다
  function _write(id, patch) {
    const arr = items();
    const i = arr.findIndex(x => x.id === id);
    if (i < 0) return null;
    const next = arr.slice();
    next[i] = Object.assign({}, arr[i], patch, { updatedAt: Date.now() });
    saveItems(next);
    return next[i];
  }

  // 기도제목을 지우면 그 제목의 기도기록(달력 재료)도 함께 지운다.
  // 예전에는 기록을 남겨 두어 달력 상세에 "(삭제된 기도제목)"이라는 유령 줄이
  // 계속 보였다. 지운 것은 흔적까지 지우는 편이 사용자가 기대하는 동작이다.
  function remove(id) {
    saveItems(items().filter(x => x.id !== id));
    const l = log();
    let touched = false;
    for (const date of Object.keys(l)) {
      const day = l[date];
      for (const slot of Object.keys(day)) {
        if (!day[slot].includes(id)) continue;
        const next = day[slot].filter(x => x !== id);
        if (next.length) day[slot] = next; else delete day[slot];
        touched = true;
      }
      if (!Object.keys(day).length) delete l[date];
    }
    if (touched) _save(K_LOG, l);
  }

  function markAnswered(id, answer) {
    return update(id, { status: "answered", answeredAt: today(), answer: answer || "" });
  }

  // 잠시 멈춤 — 지우는 것이 아니다. 언제든 되살린다.
  function pause(id)  { return update(id, { status: "paused", pausedAt: today() }); }
  function resume(id) { return update(id, { status: "open", pausedAt: null }); }

  // 전환 — 옛 기도는 '전환'으로 남기고, 그 내용을 이어받은 새 기도를 만든다.
  // 지우지 않는 까닭: 어떤 기도가 어떻게 달라졌는지가 나중에 회고의 재료가 된다.
  function moveTo(id, data) {
    const old = items().find(x => x.id === id);
    if (!old) return null;
    const fresh = add(Object.assign({
      target: old.target, type: old.type, person: old.person,
      personId: old.personId, houseId: old.houseId,
      slots: old.slots, tags: old.tags,
      promiseRef: old.promiseRef, promiseText: old.promiseText
    }, data, { movedFrom: id }));
    update(id, { status: "moved", movedAt: today(), movedTo: fresh.id });
    return fresh;
  }

  // ── 기도기록 (달력의 재료) ────────────────────────────────────────────
  //  { "2026-07-28": { dawn:[id,…], noon:[…], eve:[…] } }
  function log() { return _load(K_LOG, {}); }

  function toggleLog(date, slot, id) {
    const l = log();
    const day = l[date] || {};
    const list = day[slot] || [];
    const has = list.includes(id);
    const next = has ? list.filter(x => x !== id) : list.concat(id);
    const nextDay = Object.assign({}, day, { [slot]: next });
    if (!next.length) delete nextDay[slot];
    if (Object.keys(nextDay).length) l[date] = nextDay; else delete l[date];
    _save(K_LOG, l);
    return !has;
  }

  function loggedToday(slot, id) {
    const day = log()[today()] || {};
    return (day[slot] || []).includes(id);
  }

  // ── 감사노트 ──────────────────────────────────────────────────────────
  function thanks() { return _load(K_THANKS, []); }
  function addThanks(text) {
    const arr = thanks();
    arr.push({ id: _id("th"), date: today(), text: String(text || "").trim(), createdAt: Date.now() });
    _save(K_THANKS, arr);
    return arr[arr.length - 1];
  }
  function removeThanks(id) { _save(K_THANKS, thanks().filter(x => x.id !== id)); }

  return {
    TARGETS, TYPES, SLOTS, STATUS, ICP_TARGET, EVENTS, today,
    items, saveItems, add, update, remove, markAnswered,
    addEvent, editEvent, removeEvent, itemsFor, icpCandidates, attachToIcp, detachFromIcp,
    // 중보 저장소(사람 이력)도 같은 규칙을 쓰도록 내어 준다
    HISTORY: { ev: _ev, isDay: _isDay, insertSorted: _insertSorted, place: _place, fromHistory: _fromHistory },
    pause, resume, moveTo,
    log, toggleLog, loggedToday,
    thanks, addThanks, removeThanks
  };
})();

// ============================================================================
// PrayCrypt — PIN 기반 암호화 (AES-GCM 256 + PBKDF2 15만회)
// ============================================================================
const PrayCrypt = (() => {
  const K_META = "bible-pray-crypt";      // { salt, iter, check } — PIN 자체는 저장 안 함
  const CHECK_PLAIN = "pray-ok";
  let _key = null;                        // 세션 동안만 메모리에 유지

  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

  async function _derive(pin, saltB64, iter) {
    const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: unb64(saltB64), iterations: iter, hash: "SHA-256" },
      raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
    );
  }

  async function _enc(key, plain) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain));
    const out = new Uint8Array(iv.length + ct.byteLength);
    out.set(iv); out.set(new Uint8Array(ct), iv.length);
    return b64(out.buffer);
  }

  async function _dec(key, packed) {
    const buf = unb64(packed);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
    return new TextDecoder().decode(pt);
  }

  function meta() { try { return JSON.parse(localStorage.getItem(K_META) || "null"); } catch (e) { return null; } }
  function isSetup() { return !!meta(); }
  function isUnlocked() { return !!_key; }
  function lock() { _key = null; }

  async function setup(pin) {
    if (isSetup()) throw new Error("이미 PIN이 설정되어 있습니다.");
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)).buffer);
    const iter = 150000;
    const key = await _derive(pin, salt, iter);
    const check = await _enc(key, CHECK_PLAIN);
    localStorage.setItem(K_META, JSON.stringify({ salt, iter, check }));
    _key = key;
  }

  async function unlock(pin) {
    const m = meta();
    if (!m) throw new Error("PIN이 아직 설정되지 않았습니다.");
    const key = await _keyFor(m, pin);
    if (!key) {
      if (await _findOther(pin)) throw new Error("다른 기기에서 정한 PIN입니다. 이 기기의 PIN으로 먼저 열어 주세요.");
      throw new Error("PIN이 일치하지 않습니다.");
    }
    _key = key;
    await _migrateTitles();
    // 다른 기기의 PIN 이 이 기기와 같으면 묻지 않고 옮긴다. 못 옮겨도 이 기기 것은 이미 열렸다
    if (hasOtherPins()) { try { await _adoptOther(pin); } catch (e) { console.warn("[PrayCrypt] 다른 기기의 비밀기도를 옮기지 못했습니다", e); } }
  }

  // ── 다른 기기의 백업에서 온 비밀기도 (2026-12-23) ─────────────────────
  //  백업을 합치면 그 기기의 PIN 정보가 K_OTHERS 에 보관된다(backup-core _keepOwnPin).
  //  그 PIN 을 넣으면 그 기기의 비밀기도를 이 기기 열쇠로 다시 잠그고, 보관한 것은 버린다.
  const K_OTHERS = "bible-pray-crypt-others";
  function _others() { try { return JSON.parse(localStorage.getItem(K_OTHERS) || "[]") || []; } catch (e) { return []; } }
  function _saveOthers(arr) { if (arr.length) localStorage.setItem(K_OTHERS, JSON.stringify(arr)); else localStorage.removeItem(K_OTHERS); }
  function hasOtherPins() { return _others().length > 0; }

  // PIN 이 맞으면 열쇠, 틀리면 null
  async function _keyFor(m, pin) {
    const key = await _derive(pin, m.salt, m.iter);
    try { return (await _dec(key, m.check)) === CHECK_PLAIN ? key : null; } catch (e) { return null; }
  }
  async function _findOther(pin) {
    for (const m of _others()) { const key = await _keyFor(m, pin); if (key) return { m, key }; }
    return null;
  }
  // 맞는 PIN 이 있으면 옮긴 건수, 없으면 null
  async function _adoptOther(pin) {
    let n = null;
    for (const m of _others()) {
      const key = await _keyFor(m, pin);
      if (!key) continue;
      const moved = new Map();                                    // id → { from, to, title }
      for (const it of PrayStore.items()) {
        if (!it || !it.secret || !it.enc) continue;
        let plain;
        try { plain = JSON.parse(await _dec(key, it.enc)); } catch (e) { continue; }   // 이 PIN 의 것이 아니다
        const to = await _enc(_key, JSON.stringify({ content: plain.content || "", answer: plain.answer || "" }));
        moved.set(it.id, { from: it.enc, to, title: it.title || plain.title || "" });
      }
      // 옮기는 사이 고쳐진 항목은 덮지 않는다
      if (moved.size) PrayStore.saveItems(PrayStore.items().map(it => {
        const v = it && moved.get(it.id);
        return v && v.from === it.enc ? Object.assign({}, it, { enc: v.to, title: v.title }) : it;
      }));
      _saveOthers(_others().filter(x => x.salt !== m.salt));
      n = (n || 0) + moved.size;
    }
    return n;
  }
  // 이 기기 것이 열린 상태에서 다른 기기의 PIN 으로 연다 → 옮긴 건수
  async function openOther(pin) {
    if (!_key) throw new Error("먼저 이 기기의 PIN으로 열어 주세요.");
    const n = await _adoptOther(pin);
    if (n === null) throw new Error("PIN이 일치하지 않습니다.");
    return n;
  }

  // 항목의 제목·내용을 암호문으로 교체 / 복원 (PrayStore와 짝)
  async function encryptItem(item) {
    if (!_key) throw new Error("잠금 해제가 필요합니다.");
    // 잠그는 것은 내용·응답만 — 제목은 평문 그대로(2026-12-21 대표: 제목에는 민감한 것이 없다)
    const enc = await _enc(_key, JSON.stringify({ content: item.content || "", answer: item.answer || "" }));
    return Object.assign({}, item, { secret: true, enc, title: item.title || "", content: "", answer: "" });
  }

  // 옛 비밀 기도(제목까지 암호문 안)를 풀린 열쇠로 옮긴다 — 제목은 평문으로, 암호문에는 내용·응답만
  async function _migrateTitles() {
    const arr = PrayStore.items();
    let n = 0;
    const next = [];
    for (const it of arr) {
      if (it && it.secret && it.enc && !it.title) {
        try {
          const plain = JSON.parse(await _dec(_key, it.enc));
          if (plain.title) {
            const enc = await _enc(_key, JSON.stringify({ content: plain.content || "", answer: plain.answer || "" }));
            next.push(Object.assign({}, it, { title: plain.title, enc }));
            n++; continue;
          }
        } catch (e) { /* 다른 열쇠로 잠긴 것 — 그대로 둔다 */ }
      }
      next.push(it);
    }
    if (n) PrayStore.saveItems(next);
    return n;
  }

  async function decryptItem(item) {
    if (!item.secret || !item.enc) return item;
    if (!_key) return null;
    try {
      const plain = JSON.parse(await _dec(_key, item.enc));
      return Object.assign({}, item, plain);
    } catch (e) { return null; }
  }

  // PIN 변경 — 잠금 해제 상태에서 모든 비밀 기도를 새 키로 다시 암호화
  async function changePin(newPin) {
    if (!_key) throw new Error("먼저 현재 PIN으로 잠금을 해제해 주세요.");
    const oldKey = _key;
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)).buffer);
    const iter = 150000;
    const newKey = await _derive(newPin, salt, iter);
    const arr = PrayStore.items();
    let n = 0;
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      if (!it || !it.secret || !it.enc) continue;
      let plain;
      try { plain = JSON.parse(await _dec(oldKey, it.enc)); }
      catch (e) { continue; }                      // 아직 옮기지 않은 다른 기기의 것 — 그대로 둔다
      const reenc = await _enc(newKey, JSON.stringify(plain));
      arr[i] = Object.assign({}, it, { enc: reenc });
      n++;
    }
    PrayStore.saveItems(arr);
    const check = await _enc(newKey, CHECK_PLAIN);
    localStorage.setItem(K_META, JSON.stringify({ salt, iter, check }));
    _key = newKey;
    return n;
  }

  // PIN 분실 초기화 — 키가 없으면 복구 불가이므로 비밀 기도 자체를 삭제한다
  function resetForgotten() {
    const arr = PrayStore.items();
    const kept = arr.filter(x => !x.secret);
    const removed = arr.length - kept.length;
    PrayStore.saveItems(kept);
    localStorage.removeItem(K_META);
    localStorage.removeItem(K_OTHERS);
    _key = null;
    return removed;
  }

  // _encForTest: 시험에서 옛 방식 암호문을 만들 때만 쓴다
  return { isSetup, isUnlocked, setup, unlock, lock, encryptItem, decryptItem, changePin, resetForgotten,
           hasOtherPins, openOther,
           _encForTest: (plain) => _enc(_key, plain) };
})();
