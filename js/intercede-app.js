// ============================================================================
// intercede-app — 🤲 중보기도 탭 (pray.html 전용)
// 화면: 분류 → 가정 → 사람(체크) · 사람 상세(이력·기도제목) · 가정/사람 추가·수정
//       · 날짜 기록(멈춤·재개·종료·응답) · 옛 "가족" 기도제목 옮기기
// 저장은 IntercedeStore(사람) + PrayStore(기도제목). 기도제목 상세·폼은
// pray-app 의 것을 그대로 쓴다(window.PrayUI) — 같은 화면을 두 벌 만들지 않는다.
// ============================================================================

const IcpUI = (() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const I = IntercedeStore;
  const UI = () => window.PrayUI;
  const DOW = ["일", "월", "화", "수", "목", "금", "안식일"];
  const EV_LABEL = { start: "시작", pause: "멈춤", resume: "재개", end: "종료", answer: "응답", move: "전환" };
  const ST_LABEL = { open: "기도중", paused: "멈춤", closed: "종료", answered: "응답됨", moved: "전환", waiting: "기다림" };
  const SLOT_ICON = { dawn: "🌅", noon: "☀️", eve: "🌙" };
  const FOLD_KEY = "bible-pray-icp-fold";       // { catId: true(접음) | false(펼침) } — 손댄 것만
  let query = "";                                // 🔍 찾기 칸(화면에만, 저장하지 않음)

  const today = () => PrayStore.today();
  const toast = (m) => UI().toast(m);
  const show = (id) => document.getElementById(id).classList.add("show");
  const hide = (id) => document.getElementById(id).classList.remove("show");

  // ── 접기 ──────────────────────────────────────────────────────────────
  function foldMap() { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function isFolded(catId, isToday) { const m = foldMap(); return catId in m ? !!m[catId] : !isToday; }
  function setFolded(catId, v) { const m = Object.assign({}, foldMap(), { [catId]: !!v }); try { localStorage.setItem(FOLD_KEY, JSON.stringify(m)); } catch (e) {} }

  // 사람 한 명에 붙은 기도제목 중 기도중인 것의 수
  function openCount(pid) { return PrayStore.itemsFor({ personId: pid }).filter(x => x.status === "open" || x.status === "waiting").length; }
  function catPath(catId) {
    const c = I.cat(catId); if (!c) return "";
    const p = c.parent ? I.cat(c.parent) : null;
    return p ? `${p.name} › ${c.name}` : c.name;
  }
  function allHousesUnder(top) {
    return I.housesIn(top.id).concat(...I.subCats(top.id).map(s => I.housesIn(s.id)));
  }

  // 자료가 바뀐 뒤: 지금 보고 있는 탭을 다시 그린다(중보 탭이면 render, 오늘의 기도면 그 탭)
  const refresh = () => UI().render();

  // ── ① 탭 그리기 ──────────────────────────────────────────────────────
  function render() {
    const box = $("#icp-body");
    const D = today();
    const plan = I.planForDate(D);
    const todayIds = new Set(plan.cats.map(c => c.id));
    const done = new Set(I.checked(D));
    const wd = DOW[new Date(+D.slice(0, 4), +D.slice(5, 7) - 1, +D.slice(8, 10)).getDay()];

    // 찾기 중이면 맞는 가정·사람만 모아 보인다(분류 묶음은 접어 둔다)
    if (query.trim()) { box.innerHTML = searchHtml(done); return; }

    // 오늘의 몫 — 오늘 분류의 사람 + 안식일이면 고른 사람
    const uniq = I.peopleForDate(D);
    const doneN = uniq.filter(p => done.has(p.id)).length;
    const what = plan.sabbath ? "마음에 남는 사람" : (plan.cats.map(c => c.name).join(" · ") || "정한 분류 없음");
    let html = `<div class="icp-band"><div><b>오늘(${wd})</b> · ${esc(what)}</div>
      <span class="icp-band-n">${uniq.length ? (doneN === uniq.length ? "✓ 마침" : `${doneN}/${uniq.length}명`) : ""}</span></div>`;

    const cands = PrayStore.icpCandidates();
    if (cands.length) html += `<button class="icp-migrate-btn" data-act="migrate">🗂 매일기도의 「가족」 기도제목 ${cands.length}개를 사람에게 옮기기</button>`;

    if (plan.sabbath) {
      html += `<section class="slot-sec icp-sec"><div class="slot-head">💛 안식일 — 마음에 남는 사람 <span class="slot-cnt">${plan.people.length}</span></div>`;
      html += plan.people.length ? plan.people.map(p => personRow(p, done)).join("")
        : `<div class="empty-line">사람을 눌러 「💛 안식일에 기도」를 켜 두면 여기에 모입니다</div>`;
      html += `</section>`;
    }

    for (const top of I.topCats()) {
      const isToday = todayIds.has(top.id);
      const folded = isFolded(top.id, isToday);
      const people = allHousesUnder(top).flatMap(h => I.members(h.id));
      const n = people.filter(p => done.has(p.id)).length;
      const days = (top.days || []).map(d => DOW[d]).join("·");
      html += `<section class="slot-sec icp-sec${folded ? " folded" : ""}${isToday ? " icp-today" : ""}">
        <div class="slot-head" data-fold="${top.id}"><span class="fold-tri">▼</span> ${esc(top.name)}
          ${days ? `<span class="icp-days">${esc(days)}</span>` : ""}
          <span class="slot-cnt">${people.length ? `${n}/${people.length}` : ""}</span></div>
        <div class="slot-items">`;
      const subs = I.subCats(top.id);
      html += housesHtml(top.id, done, !subs.length);
      // 중분류(친가·처가…)도 ▼ 로 접는다(2026-12-21 대표). 기본은 펼침, 손으로 접은 것은 기억
      for (const s of subs) {
        const sf = foldMap()[s.id] === true;
        const sp = I.housesIn(s.id).flatMap(h => I.members(h.id));
        const sn = sp.filter(p => done.has(p.id)).length;
        html += `<div class="icp-sub${sf ? " folded" : ""}">
          <div class="icp-sub-head" data-fold-sub="${s.id}"><span class="fold-tri">▼</span> ${esc(s.name)}
            <span class="slot-cnt">${sp.length ? `${sn}/${sp.length}` : ""}</span>
            <button class="icp-link" data-act="add-house" data-cat="${s.id}">＋ 가정</button></div>
          <div class="icp-sub-body">${housesHtml(s.id, done, true)}</div></div>`;
      }
      if (!subs.length) html += `<button class="icp-link icp-link-solo" data-act="add-house" data-cat="${top.id}">＋ 가정</button>`;
      html += `</div></section>`;
    }
    box.innerHTML = html;
  }

  function searchHtml(done) {
    const res = I.search(query);
    if (!res.length) return `<div class="empty-line" style="margin-top:24px">「${esc(query.trim())}」에 맞는 사람·가정이 없습니다</div>`;
    const n = res.reduce((a, r) => a + r.people.length, 0);
    return `<div class="icp-band"><div>🔍 <b>${esc(query.trim())}</b> — 가정 ${res.length} · 사람 ${n}</div></div>` +
      res.map(r => `<div class="icp-where icp-path">${esc(catPath(r.house.catId))}</div>` + houseCard(r.house, r.people, done)).join("");
  }

  function housesHtml(catId, done, showEmpty) {
    const hs = I.housesIn(catId);
    if (!hs.length) return showEmpty ? `<div class="icp-empty">아직 가정이 없습니다</div>` : "";
    return hs.map(h => houseCard(h, I.members(h.id), done)).join("");
  }

  // 가정 카드 하나 — 머리줄(이름·모두·＋사람) + 보일 사람들(검색 때는 맞는 사람만)
  function houseCard(h, shown, done) {
    const ms = shown;
    const all = ms.length && ms.every(p => done.has(p.id));
    const hn = PrayStore.itemsFor({ houseId: h.id }).filter(x => x.status === "open" || x.status === "waiting").length;
    return `<div class="icp-house">
      <div class="icp-house-head">
        <span class="icp-house-name" data-act="edit-house" data-id="${h.id}">${esc(h.name)}${hn ? ` <span class="tag">가정 제목 ${hn}</span>` : ""}</span>
        ${ms.length ? `<button class="icp-all${all ? " on" : ""}" data-act="check-house" data-id="${h.id}">${all ? "✓ 모두" : "모두"}</button>` : ""}
        <button class="icp-link" data-act="add-person" data-id="${h.id}">＋ 사람</button>
      </div>
      ${ms.map(p => personRow(p, done, h.headId === p.id)).join("") || `<div class="icp-empty">＋ 사람으로 가족을 넣어 주세요</div>`}
    </div>`;
  }

  function personRow(p, done, isHead) {
    const on = done.has(p.id);
    // 기도중인 제목을 그대로 보인다(비밀 기도도 제목은 평문 — 내용만 잠김). 많으면 셋까지 + 「외 n」
    const items = PrayStore.itemsFor({ personId: p.id }).filter(x => x.status === "open" || x.status === "waiting");
    const MAX = 3;
    const titles = items.slice(0, MAX).map(x => `<div class="icp-item-t">${x.secret ? "🔒 " : "· "}${esc(x.title || "비밀 기도(잠금을 열면 제목이 보입니다)")}</div>`).join("")
      + (items.length > MAX ? `<div class="icp-item-t icp-item-more">외 ${items.length - MAX}개</div>` : "");
    const st = p.status && p.status !== "open" ? `<span class="tag st-${esc(p.status)}">${esc(ST_LABEL[p.status] || p.status)}</span>` : "";
    return `<div class="pray-row icp-person${on ? " done" : ""}" data-pid="${p.id}">
      <button class="chk" data-act="check" data-id="${p.id}" aria-label="${esc(p.name)} 기도 체크">${on ? "✓" : ""}</button>
      <div class="pray-main" data-act="person" data-id="${p.id}">
        <div class="pray-title">${isHead ? "👤 " : ""}${esc(p.name)}${p.relation ? `<span class="icp-rel">${esc(p.relation)}</span>` : ""}${st}${p.pick ? ` <span title="안식일에 기도">💛</span>` : ""}</div>
        ${titles || `<div class="pray-sub">기도제목 없음</div>`}
        ${(p.slots || []).length ? `<div class="pray-sub">매일기도 ${p.slots.map(s => SLOT_ICON[s]).join("")}</div>` : ""}
      </div></div>`;
  }

  function onBodyClick(e) {
    const el = e.target.closest("[data-act], [data-fold], [data-fold-sub]");
    if (!el) return;
    if (el.dataset.foldSub) {
      const sub = el.closest(".icp-sub");
      const v = !sub.classList.contains("folded");
      setFolded(el.dataset.foldSub, v); sub.classList.toggle("folded", v);
      return;
    }
    if (el.dataset.fold) {
      const sec = el.closest(".icp-sec");
      const v = !sec.classList.contains("folded");
      setFolded(el.dataset.fold, v); sec.classList.toggle("folded", v);
      return;
    }
    const id = el.dataset.id;
    switch (el.dataset.act) {
      case "check": I.toggleCheck(today(), id); refresh(); break;
      case "check-house": {
        const ms = I.members(id); const done = new Set(I.checked(today()));
        I.checkHouse(today(), id, !(ms.length && ms.every(p => done.has(p.id)))); refresh(); break;
      }
      case "person": openPerson(id); break;
      case "add-house": openHouseForm(null, el.dataset.cat); break;
      case "edit-house": openHouseForm(id); break;
      case "add-person": openPersonForm(null, id); break;
      case "migrate": openMigrate(); break;
    }
  }

  // ＋ 단추: 중보 탭에서는 가정 추가(분류를 고르는 칸이 함께 뜬다)
  function onAdd() { openHouseForm(null, null); }

  // ── 분류 고르기 목록 (가정 폼·사람 옮기기에 쓰임) ───────────────────
  function catOptions(sel) {
    return I.topCats().map(t => {
      const subs = I.subCats(t.id);
      if (!subs.length) return `<option value="${t.id}"${t.id === sel ? " selected" : ""}>${esc(t.name)}</option>`;
      return `<optgroup label="${esc(t.name)}">` + subs.map(s =>
        `<option value="${s.id}"${s.id === sel ? " selected" : ""}>${esc(t.name)} › ${esc(s.name)}</option>`).join("") + `</optgroup>`;
    }).join("");
  }
  // 지금 가정은 보관돼 있어도 늘 넣는다 — 빠지면 첫 가정이 골라져 저장할 때 엉뚱하게 옮겨진다
  function houseOptions(sel) {
    const cur = sel ? I.house(sel) : null;
    return I.topCats().map(t => {
      let hs = allHousesUnder(t);
      if (cur && cur.archivedAt && topOf(cur.catId) === t.id) hs = hs.concat(cur);
      if (!hs.length) return "";
      return `<optgroup label="${esc(t.name)}">` + hs.map(h =>
        `<option value="${h.id}"${h.id === sel ? " selected" : ""}>${esc(catPath(h.catId))} › ${esc(h.name)}</option>`).join("") + `</optgroup>`;
    }).join("");
  }

  // ── ② 가정 추가·수정 ────────────────────────────────────────────────
  function openHouseForm(id, catId) {
    const h = id ? I.house(id) : null;
    $("#icp-house-title").textContent = h ? "가정 수정" : "가정 추가";
    $("#icp-h-name").value = h ? h.name : "";
    $("#icp-h-cat").innerHTML = catOptions(h ? h.catId : catId);
    $("#icp-h-head").value = "";
    $("#icp-h-headrow").style.display = h ? "none" : "";
    $("#icp-h-extra").style.display = h ? "" : "none";
    $("#icp-house-overlay").dataset.id = id || "";
    show("icp-house-overlay");
  }
  function saveHouse() {
    const id = $("#icp-house-overlay").dataset.id;
    const name = $("#icp-h-name").value.trim();
    const catId = $("#icp-h-cat").value;
    try {
      if (id) {
        I.renameHouse(id, name);
        if (I.house(id).catId !== catId) { I.moveHouse(id, catId); toast(`${catPath(catId)}(으)로 옮겼습니다`); }
      } else {
        const h = I.addHouse({ catId, name });
        const head = $("#icp-h-head").value.trim();
        if (head) I.addPerson({ houseId: h.id, name: head, relation: "대표", isHead: true });
        setFolded(topOf(catId), false);
      }
    } catch (e) { toast(e.message); return; }
    hide("icp-house-overlay"); refresh();
  }
  function topOf(catId) { const c = I.cat(catId); return c && c.parent ? c.parent : catId; }
  function houseAddItem() {
    const id = $("#icp-house-overlay").dataset.id;
    hide("icp-house-overlay");
    UI().openForm(null, { houseId: id });
  }
  function archiveHouse() {
    const id = $("#icp-house-overlay").dataset.id;
    if (!confirm("이 가정을 보관할까요?\n목록에서 빠지고, 기록은 그대로 남습니다.")) return;
    I.archiveHouse(id); hide("icp-house-overlay"); refresh(); toast("보관했습니다");
  }
  function deleteHouse() {
    const id = $("#icp-house-overlay").dataset.id;
    if (!confirm("이 가정을 지울까요?")) return;
    const r = I.removeHouse(id);
    if (!r.ok) { toast(r.reason); return; }
    hide("icp-house-overlay"); refresh(); toast("지웠습니다");
  }

  // ── ③ 사람 추가·수정 ────────────────────────────────────────────────
  function openPersonForm(id, houseId) {
    const p = id ? I.person(id) : null;
    const hid = p ? p.houseId : houseId;
    $("#icp-pform-title").textContent = p ? "사람 수정" : "사람 추가";
    $("#icp-p-name").value = p ? p.name : "";
    $("#icp-p-rel").value = p ? p.relation : "";
    $("#icp-p-house").innerHTML = houseOptions(hid);
    $("#icp-p-head").checked = p ? I.house(hid).headId === p.id : !I.house(hid).headId;
    $("#icp-p-start").value = p ? p.start : today();
    $("#icp-p-startrow").style.display = p ? "none" : "";
    $("#icp-pform-overlay").dataset.id = id || "";
    show("icp-pform-overlay");
  }
  function savePerson() {
    const id = $("#icp-pform-overlay").dataset.id;
    const houseId = $("#icp-p-house").value;
    const isHead = $("#icp-p-head").checked;
    try {
      if (id) {
        I.updatePerson(id, { name: $("#icp-p-name").value, relation: $("#icp-p-rel").value });
        if (I.person(id).houseId !== houseId) { I.movePerson(id, houseId, { asHead: isHead }); toast("다른 가정으로 옮겼습니다"); }
        else if (isHead) I.setHead(houseId, id);
      } else {
        I.addPerson({ houseId, name: $("#icp-p-name").value, relation: $("#icp-p-rel").value, isHead,
                      start: $("#icp-p-start").value || today() });
      }
    } catch (e) { toast(e.message); return; }
    hide("icp-pform-overlay"); refresh();
    if (id && $("#icp-person-overlay").classList.contains("show")) openPerson(id);
  }

  // ── ④ 사람 상세 ─────────────────────────────────────────────────────
  async function openPerson(id) {
    const p = I.person(id);
    if (!p) return;
    const h = I.house(p.houseId);
    $("#icp-person-overlay").dataset.id = id;
    $("#icp-ps-name").innerHTML = `${esc(p.name)}${p.relation ? ` <span class="icp-rel">${esc(p.relation)}</span>` : ""}`;
    $("#icp-ps-where").textContent = h ? `${catPath(h.catId)} › ${h.name}${h.headId === id ? " (대표)" : ""}` : "";
    $("#icp-ps-status").innerHTML = `<span class="tag st-${esc(p.status)}">${esc(ST_LABEL[p.status] || p.status)}</span>` + (p.archivedAt ? `<span class="tag">보관 ${esc(p.archivedAt)}</span>` : "");
    $("#icp-ps-pick").classList.toggle("on", !!p.pick);
    $("#icp-ps-pick").textContent = p.pick ? "💛 안식일에 기도함" : "🤍 안식일에 기도";
    document.querySelectorAll("#icp-ps-slots button").forEach(b => b.classList.toggle("on", (p.slots || []).includes(b.dataset.slot)));
    $("#icp-ps-hist").innerHTML = histHtml(p.history, "person");
    // 기도제목 — 비밀 제목은 잠긴 이름으로
    const items = PrayStore.itemsFor({ personId: id });
    const rows = [];
    for (const raw of items) {
      const it = await UI().displayItem(raw);
      rows.push(`<div class="pray-row" data-item="${raw.id}"><div class="pray-main">
        <div class="pray-title">${esc(it.title)}<span class="tag st-${esc(raw.status)}">${esc(ST_LABEL[raw.status] || raw.status)}</span></div>
        <div class="pray-sub">${esc(raw.start)} 시작${raw.answeredAt ? ` · ${esc(raw.answeredAt)} 응답 ✓` : ""}${(raw.slots || []).length ? " · " + raw.slots.map(s => SLOT_ICON[s]).join("") : ""}</div>
      </div></div>`);
    }
    $("#icp-ps-items").innerHTML = rows.join("") || `<div class="empty-line">아직 기도제목이 없습니다</div>`;
    $("#icp-ps-archive").textContent = p.archivedAt ? "보관 풀기" : "보관";
    show("icp-person-overlay");
  }
  function histHtml(history, kind) {
    return (history || []).map((e, i) =>
      `<button class="icp-ev ev-${esc(e.type)}" data-ev="${i}" data-kind="${kind}">
        <span class="icp-ev-t">${esc(EV_LABEL[e.type] || e.type)}</span><span class="icp-ev-d">${esc(e.date)}</span>${e.note ? `<span class="icp-ev-n">${esc(e.note)}</span>` : ""}
      </button>`).join("");
  }
  function onPersonClick(e) {
    const id = $("#icp-person-overlay").dataset.id;
    const it = e.target.closest("[data-item]");
    if (it) { hide("icp-person-overlay"); UI().openDetail(it.dataset.item); return; }
    const ev = e.target.closest("[data-ev]");
    if (ev) { openEvent({ kind: "person", id, index: +ev.dataset.ev }); return; }
    const sl = e.target.closest("#icp-ps-slots button");
    if (sl) {
      const p = I.person(id);
      const cur = p.slots || [];
      const next = cur.includes(sl.dataset.slot) ? cur.filter(s => s !== sl.dataset.slot) : cur.concat(sl.dataset.slot);
      I.setPersonSlots(id, next);
      toast(next.length ? "오늘의 기도에도 보입니다" : "중보 탭에서만 보입니다");
      openPerson(id); refresh();
    }
  }
  function togglePick() {
    const id = $("#icp-person-overlay").dataset.id;
    const on = I.togglePick(id);
    toast(on ? "안식일에 이분을 위해 기도합니다 💛" : "안식일 목록에서 뺐습니다");
    openPerson(id); refresh();
  }
  function personArchive() {
    const id = $("#icp-person-overlay").dataset.id;
    const p = I.person(id);
    if (p.archivedAt) I.restorePerson(id);
    else { if (!confirm(`${p.name} 님을 보관할까요?\n목록에서 빠지고, 기도제목과 기록은 그대로 남습니다.`)) return; I.archivePerson(id); }
    hide("icp-person-overlay"); refresh();
  }
  function personDelete() {
    const id = $("#icp-person-overlay").dataset.id;
    if (!confirm("이 사람을 지울까요?")) return;
    const r = I.removePerson(id);
    if (!r.ok) { toast(r.reason); return; }
    hide("icp-person-overlay"); refresh(); toast("지웠습니다");
  }

  // ── ⑤ 날짜 기록 (사람·기도제목 공용) ────────────────────────────────
  //  ctx = { kind: "person" | "item", id, index? }  index 가 있으면 그 이력 고치기
  function openEvent(ctx) {
    const ov = $("#icp-event-overlay");
    ov.dataset.ctx = JSON.stringify(ctx);
    const hist = ctx.kind === "person" ? I.person(ctx.id).history : PrayStore.items().find(x => x.id === ctx.id).history;
    const ev = ctx.index != null ? hist[ctx.index] : null;
    $("#icp-ev-title").textContent = ev ? `${EV_LABEL[ev.type]} 날짜 고치기` : "날짜 기록";
    $("#icp-ev-type").innerHTML = ["pause", "resume", "end", "answer"].map(t => `<option value="${t}">${EV_LABEL[t]}</option>`).join("");
    $("#icp-ev-typerow").style.display = ev ? "none" : "";
    $("#icp-ev-date").value = ev ? ev.date : today();
    $("#icp-ev-note").value = ev ? ev.note : "";
    $("#icp-ev-del").style.display = ev && ctx.index > 0 ? "" : "none";
    // 지금 상태에 맞는 다음 사건을 먼저 골라 둔다(멈춘 것이면 재개)
    if (!ev) {
      const last = hist[hist.length - 1];
      $("#icp-ev-type").value = last && last.type === "pause" ? "resume" : "pause";
    }
    show("icp-event-overlay");
  }
  function saveEvent() {
    const ctx = JSON.parse($("#icp-event-overlay").dataset.ctx);
    const date = $("#icp-ev-date").value, note = $("#icp-ev-note").value.trim();
    try {
      if (ctx.kind === "person") {
        if (ctx.index != null) I.editPersonEvent(ctx.id, ctx.index, { date, note });
        else I.addPersonEvent(ctx.id, $("#icp-ev-type").value, date, note);
      } else {
        if (ctx.index != null) PrayStore.editEvent(ctx.id, ctx.index, { date, note });
        else PrayStore.addEvent(ctx.id, $("#icp-ev-type").value, date, note);
      }
    } catch (e) { toast(e.message); return; }
    hide("icp-event-overlay"); afterEvent(ctx);
  }
  function deleteEvent() {
    const ctx = JSON.parse($("#icp-event-overlay").dataset.ctx);
    if (!confirm("이 날짜 기록을 지울까요?")) return;
    try {
      if (ctx.kind === "person") I.removePersonEvent(ctx.id, ctx.index);
      else PrayStore.removeEvent(ctx.id, ctx.index);
    } catch (e) { toast(e.message); return; }
    hide("icp-event-overlay"); afterEvent(ctx);
  }
  function afterEvent(ctx) {
    if (ctx.kind === "person") openPerson(ctx.id);
    else UI().openDetail(ctx.id);
    refresh();
  }

  // ── ⑥ 옛 「가족」 기도제목 옮기기 ───────────────────────────────────
  async function openMigrate() {
    const cands = PrayStore.icpCandidates();
    const people = I.people().filter(p => !p.archivedAt);
    if (!people.length) { toast("먼저 가정과 사람을 넣어 주세요"); return; }
    const opts = (sel) => `<option value="">— 받을 사람 고르기 —</option>` + I.topCats().map(t => {
      const hs = allHousesUnder(t);
      const inner = hs.map(h => `<option value="h:${h.id}">${esc(h.name)} (가정 전체)</option>` +
        I.members(h.id).map(p => `<option value="p:${p.id}"${p.id === sel ? " selected" : ""}>${esc(h.name)} › ${esc(p.name)}</option>`).join("")).join("");
      return inner ? `<optgroup label="${esc(t.name)}">${inner}</optgroup>` : "";
    }).join("");
    const rows = [];
    for (const raw of cands) {
      const it = await UI().displayItem(raw);
      const match = I.findByName(raw.person)[0];
      rows.push(`<div class="icp-mig-row" data-id="${raw.id}">
        <div class="pray-title">${esc(it.title)}${raw.person ? `<span class="icp-rel">${esc(raw.person)}</span>` : ""}</div>
        <div class="pray-sub">${esc(raw.start)} 시작 · ${(raw.slots || []).map(s => SLOT_ICON[s]).join("")}</div>
        <div class="icp-mig-ctl"><select>${opts(match && match.id)}</select><button class="btn-gold" data-mig="${raw.id}">옮기기</button></div>
      </div>`);
    }
    $("#icp-mig-list").innerHTML = rows.join("") || `<div class="empty-line">옮길 기도제목이 없습니다</div>`;
    show("icp-migrate-overlay");
  }
  function onMigrateClick(e) {
    const b = e.target.closest("[data-mig]");
    if (!b) return;
    const v = b.parentElement.querySelector("select").value;
    if (!v) { toast("받을 사람을 골라 주세요"); return; }
    const ref = v.startsWith("p:") ? { personId: v.slice(2) } : { houseId: v.slice(2) };
    PrayStore.attachToIcp(b.dataset.mig, ref, { keepSlots: $("#icp-mig-keep").checked });
    b.closest(".icp-mig-row").remove();
    toast("옮겼습니다 — 기도제목 상세에서 되돌릴 수 있습니다");
    refresh();
    if (!document.querySelector("#icp-mig-list .icp-mig-row")) hide("icp-migrate-overlay");
  }

  // ── ⑦ 분류·요일 고치기 ──────────────────────────────────────────────
  const SLOT_NAMES = [["dawn", "🌅 새벽"], ["noon", "☀️ 점심"], ["eve", "🌙 저녁"], ["none", "두지 않음"]];
  function openCats() { renderCats(); show("icp-cat-overlay"); }
  function renderCats() {
    const cfg = I.config();
    const ctl = (id, extra) => `<span class="icp-ce-ctl">
        <button data-ce="up" data-id="${id}" aria-label="위로">▲</button><button data-ce="down" data-id="${id}" aria-label="아래로">▼</button>
        <button data-ce="rename" data-id="${id}" aria-label="이름 고치기">✏</button><button data-ce="del" data-id="${id}" aria-label="지우기">🗑</button>${extra || ""}</span>`;
    let html = `<label class="f-label">하루 몫</label>
      <div class="icp-seg">${[["weekday", "요일마다 한 분류"], ["all", "날마다 전체"]].map(([v, l]) =>
        `<button data-ce="mode" data-v="${v}" class="${cfg.mode === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <label class="f-label">오늘의 기도 탭에 「🤲 중보」 줄을 둘 시간</label>
      <div class="icp-seg">${SLOT_NAMES.map(([v, l]) =>
        `<button data-ce="slot" data-v="${v}" class="${cfg.slot === v ? "on" : ""}">${l}</button>`).join("")}</div>
      <label class="f-label">분류 · 요일 <span style="font-size:var(--fs-hint)">(안식일에는 💛 고른 사람이 함께 모입니다)</span></label>`;
    for (const t of I.topCats()) {
      const days = t.days || [];
      html += `<div class="icp-ce-top">
        <div class="icp-ce-head"><b>${esc(t.name)}</b>${ctl(t.id)}</div>
        <div class="icp-ce-days">${DOW.map((d, i) =>
          `<button data-ce="day" data-id="${t.id}" data-v="${i}" class="${days.includes(i) ? "on" : ""}${i === 0 ? " sun" : i === 6 ? " sat" : ""}">${i === 6 ? "안" : d}</button>`).join("")}</div>
        ${I.subCats(t.id).map(c => `<div class="icp-ce-sub"><span>${esc(c.name)}</span>${ctl(c.id)}</div>`).join("")}
        <button class="icp-link" data-ce="add-sub" data-id="${t.id}">＋ 중분류</button>
      </div>`;
    }
    html += `<button class="icp-link icp-link-solo" data-ce="add-top">＋ 대분류</button>`;
    $("#icp-cat-body").innerHTML = html;
  }
  function onCatsClick(e) {
    const b = e.target.closest("[data-ce]");
    if (!b) return;
    const id = b.dataset.id, v = b.dataset.v;
    try {
      switch (b.dataset.ce) {
        case "mode": I.setConfig({ mode: v }); break;
        case "slot": I.setConfig({ slot: v }); break;
        case "up": I.moveCatOrder(id, -1); break;
        case "down": I.moveCatOrder(id, 1); break;
        case "day": {
          const days = I.cat(id).days || [];
          const d = +v;
          I.setCatDays(id, days.includes(d) ? days.filter(x => x !== d) : days.concat(d));
          break;
        }
        case "rename": {
          const name = prompt("새 이름", I.cat(id).name);
          if (name === null) return;
          I.renameCat(id, name); break;
        }
        case "del": {
          if (!confirm(`「${I.cat(id).name}」 분류를 지울까요?`)) return;
          const r = I.removeCat(id);
          if (!r.ok) { toast(r.reason); return; }
          break;
        }
        case "add-sub": case "add-top": {
          const name = prompt(b.dataset.ce === "add-sub" ? "새 중분류 이름" : "새 대분류 이름");
          if (name === null) return;
          I.addCat({ name, parent: b.dataset.ce === "add-sub" ? id : null }); break;
        }
      }
    } catch (err) { toast(err.message); return; }
    renderCats(); refresh();
  }

  // ── 초기화 ───────────────────────────────────────────────────────────
  function init() {
    $("#icp-body").addEventListener("click", onBodyClick);
    $("#icp-search").addEventListener("input", (e) => { query = e.target.value; render(); });
    $("#icp-cat-btn").addEventListener("click", openCats);
    $("#icp-cat-body").addEventListener("click", onCatsClick);
    $("#icp-cat-close").addEventListener("click", () => hide("icp-cat-overlay"));
    $("#icp-h-save").addEventListener("click", saveHouse);
    $("#icp-h-cancel").addEventListener("click", () => hide("icp-house-overlay"));
    $("#icp-h-additem").addEventListener("click", houseAddItem);
    $("#icp-h-archive").addEventListener("click", archiveHouse);
    $("#icp-h-del").addEventListener("click", deleteHouse);
    $("#icp-p-save").addEventListener("click", savePerson);
    $("#icp-p-cancel").addEventListener("click", () => hide("icp-pform-overlay"));
    $("#icp-person-overlay").addEventListener("click", onPersonClick);
    $("#icp-ps-pick").addEventListener("click", togglePick);
    $("#icp-ps-edit").addEventListener("click", () => openPersonForm($("#icp-person-overlay").dataset.id));
    $("#icp-ps-additem").addEventListener("click", () => { const id = $("#icp-person-overlay").dataset.id; hide("icp-person-overlay"); UI().openForm(null, { personId: id }); });
    $("#icp-ps-addev").addEventListener("click", () => openEvent({ kind: "person", id: $("#icp-person-overlay").dataset.id }));
    $("#icp-ps-archive").addEventListener("click", personArchive);
    $("#icp-ps-del").addEventListener("click", personDelete);
    $("#icp-ps-close").addEventListener("click", () => hide("icp-person-overlay"));
    $("#icp-ev-save").addEventListener("click", saveEvent);
    $("#icp-ev-cancel").addEventListener("click", () => hide("icp-event-overlay"));
    $("#icp-ev-del").addEventListener("click", deleteEvent);
    $("#icp-mig-list").addEventListener("click", onMigrateClick);
    $("#icp-mig-close").addEventListener("click", () => hide("icp-migrate-overlay"));
    ["icp-cat-overlay", "icp-house-overlay", "icp-pform-overlay", "icp-person-overlay", "icp-event-overlay", "icp-migrate-overlay"].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener("click", (e) => { if (e.target === el) el.classList.remove("show"); });
    });
  }
  document.addEventListener("DOMContentLoaded", init);

  return { render, onAdd, openEvent, openPerson, histHtml, catPath, DOW };
})();
