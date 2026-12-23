// ============================================================================
// pray-app — 매일기도 UI (pray.html 전용)
// 화면: 오늘의 기도 · 기도제목 · 감사노트 · 달력  +  🔒 비밀기도 잠금
// ============================================================================

(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const SLOT_ICON = { dawn: "🌅", noon: "☀️", eve: "🌙" };
  const STATUS_LABEL = Object.fromEntries(PrayStore.STATUS);
  let tab = "today";
  let calBase = new Date();          // 달력 표시 기준 월
  let editingId = null;              // 폼이 수정 모드일 때 대상 id
  // 중보 탭 스크립트(js/intercede-app.js)가 실렸나 — const 로 만든 이름은 window 에 붙지 않아 typeof 로 본다
  const HAS_ICP = () => typeof IcpUI !== "undefined";
  let formIcp = null;
  // 비밀기도 "기본은 풀림"(js/pray-keep.js) — 실리지 않은 화면에서도 깨지지 않게
  const KEEP = () => (typeof PrayKeep !== "undefined" ? PrayKeep : null);                // 중보 기도제목 폼일 때 { personId } 또는 { houseId }
  let showAnsweredOnly = false;

  // ── 테마 (암송앱과 공유: bible-color-scheme = light | dark | system) ──
  function applyScheme() {
    let s = "dark";
    try { s = localStorage.getItem("bible-color-scheme") || "light"; } catch (e) {}
    const eff = s === "system" ? (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : s;
    document.documentElement.dataset.theme = eff;
    syncStatusBar(eff);
  }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }

  // ── 비밀 항목 표시용: 잠금 상태별 제목 얻기 ──────────────────────────
  async function displayItem(item) {
    if (!item.secret) return item;
    const dec = await PrayCrypt.decryptItem(item);
    if (dec) return dec;
    // 잠긴 상태 — 제목은 평문(내용만 잠금, 2026-12-21). 제목까지 잠겼던 옛 것은 풀릴 때 옮겨진다
    return Object.assign({}, item, {
      title: item.title || (item.person ? `🔒 ${item.person} 님을 위한 기도` : "🔒 은밀한 기도"),
      content: "", answer: "", _locked: true
    });
  }

  // ── 탭 전환 ──────────────────────────────────────────────────────────
  function setTab(t) {
    tab = t;
    document.querySelectorAll(".tabbar button[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
    document.querySelectorAll(".page").forEach(p => p.classList.toggle("show", p.id === "page-" + t));
    render();
    // 탭은 늘 맨 위부터 — 화면 전체가 한 덩이로 스크롤되어, 앞 탭을 내려 둔 깊이에서 새 탭이 열리곤 했다
    window.scrollTo(0, 0);
  }

  // 감사노트는 앱 밖에 다녀와도 맨 위 기록란부터 보인다(다른 탭은 보던 자리 그대로 —
  // 긴 목록을 보다 잠깐 나갔다 오면 그 자리에서 이어 보게).
  function _thanksToTop() {
    if (tab === "thanks") window.scrollTo(0, 0);
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") _thanksToTop(); });
  window.addEventListener("pageshow", _thanksToTop);   // 뒤로 가기로 다시 열린 화면(되살린 페이지)

  function render() {
    if (tab === "today") renderToday();
    else if (tab === "list") renderList();
    else if (tab === "thanks") renderThanks();
    else if (tab === "cal") renderCal();
    else if (tab === "prayers") renderPrayerTexts();
    else if (tab === "icp" && HAS_ICP()) IcpUI.render();
  }

  // ── ① 오늘의 기도 ────────────────────────────────────────────────────
  async function renderToday() {
    const box = $("#today-body");
    const all = PrayStore.items().filter(x => x.status === "open" || x.status === "waiting");
    let html = "";
    // 시간대 안에서는 기도의 대상(세계선교→공동체→…→개인) 차례로 세운다.
    // 저장된 차례(기록순)대로 두면 볼 때마다 순서가 뒤죽박죽이었다.
    const targetRank = new Map(PrayStore.TARGETS.map((t, i) => [t, i]));
    const byTarget = (a, b) => {
      const d = (targetRank.has(a.target) ? targetRank.get(a.target) : 99)
              - (targetRank.has(b.target) ? targetRank.get(b.target) : 99);
      return d !== 0 ? d : (a.createdAt || 0) - (b.createdAt || 0);   // 같은 분류면 먼저 담은 것부터
    };
    for (const [slot, label] of PrayStore.SLOTS) {
      const list = all.filter(x => (x.slots || []).includes(slot)).sort(byTarget);
      // 중보 탭에서 이 시간대로 올린 사람 — 체크는 중보 기록(하루에 한 번)과 같은 것
      const persons = typeof IntercedeStore !== "undefined" ? IntercedeStore.personsInSlot(slot) : [];
      const icpDone = new Set(persons.length ? IntercedeStore.checked(PrayStore.today()) : []);
      // 「🤲 중보 — 오늘: 가족 3/12명」 한 줄(설정한 시간대에만). 오늘 몫을 다 하면 마친 것으로 센다
      const icpLine = icpLineFor(slot);
      const doneN = list.filter(x => PrayStore.loggedToday(slot, x.id)).length + persons.filter(p => icpDone.has(p.id)).length
        + (icpLine && icpLine.done ? 1 : 0);
      const total = list.length + persons.length + (icpLine && icpLine.count ? 1 : 0);
      const allDone = total > 0 && doneN === total;
      const folded = isFolded(slot, allDone);
      html += `<div class="slot-sec${folded ? " folded" : ""}" data-sec="${slot}">
        <div class="slot-head" data-fold="${slot}">
          <span class="fold-tri">▼</span> ${SLOT_ICON[slot]} ${label}기도
          <span class="slot-cnt">${allDone ? "✓ 마침" : `${doneN}/${total}`}</span>
        </div><div class="slot-items">`;
      if (!total && !icpLine) html += `<div class="empty-line">이 시간에 배정된 기도제목이 없습니다</div>`;
      if (icpLine) html += `<div class="pray-row icp-line${icpLine.done ? " done" : ""}" data-goicp="1">
          <span class="icp-line-ico">🤲</span>
          <div class="pray-main"><div class="pray-title">중보 — 오늘: ${esc(icpLine.what)}</div>
            <div class="pray-sub">${icpLine.count ? (icpLine.done ? "✓ 마침" : `${icpLine.n}/${icpLine.count}명`) : "오늘 몫에 사람이 없습니다"} · 눌러서 중보 탭으로</div></div></div>`;
      for (const p of persons) {
        const on = icpDone.has(p.id);
        const its = PrayStore.itemsFor({ personId: p.id }).filter(x => x.status === "open" || x.status === "waiting");
        const tl = its.slice(0, 3).map(x => esc(x.title || "비밀 기도")).join(" · ") + (its.length > 3 ? ` 외 ${its.length - 3}` : "");
        html += `<div class="pray-row${on ? " done" : ""}" data-pid="${p.id}">
          <button class="chk" aria-label="${esc(p.name)} 기도 체크">${on ? "✓" : ""}</button>
          <div class="pray-main" data-person="${p.id}">
            <div class="pray-title">🤲 ${esc(p.name)}<span class="tag">중보</span></div>
            <div class="pray-sub">${tl || "기도제목 없음"}</div>
          </div></div>`;
      }
      for (const raw of list) {
        const it = await displayItem(raw);
        const done = PrayStore.loggedToday(slot, raw.id);
        html += `<div class="pray-row${done ? " done" : ""}" data-id="${raw.id}" data-slot="${slot}">
          <button class="chk" aria-label="기도 체크">${done ? "✓" : ""}</button>
          <div class="pray-main" data-open="${raw.id}">
            <div class="pray-title">${esc(it.title)}<span class="tag tag-${raw.target}">${raw.target}</span></div>
            ${it.promiseRef ? `<div class="pray-promise">📖 ${esc(it.promiseRef)}${it.promiseText ? ` — ${esc(it.promiseText.slice(0, 46))}${it.promiseText.length > 46 ? "…" : ""}` : ""}</div>` : ""}
          </div></div>`;
      }
      html += `</div></div>`;
    }
    box.innerHTML = html;
    box.querySelectorAll(".chk").forEach(b => b.addEventListener("click", (e) => {
      const row = e.target.closest(".pray-row");
      if (row.dataset.pid) { IntercedeStore.toggleCheck(PrayStore.today(), row.dataset.pid); renderToday(); return; }
      const on = PrayStore.toggleLog(PrayStore.today(), row.dataset.slot, row.dataset.id);
      row.classList.toggle("done", on);
      e.target.textContent = on ? "✓" : "";
      renderToday();                       // 머릿줄의 진행 수(0/3 · ✓ 마침)를 바로 반영
    }));
    box.querySelectorAll("[data-fold]").forEach(h => h.addEventListener("click", (e) => {
      if (e.target.closest(".pray-row")) return;
      setFolded(h.dataset.fold, !h.closest(".slot-sec").classList.contains("folded"));
      h.closest(".slot-sec").classList.toggle("folded");
    }));
    box.querySelectorAll("[data-open]").forEach(el => el.addEventListener("click", () => openDetail(el.dataset.open)));
    box.querySelectorAll("[data-person]").forEach(el => el.addEventListener("click", () => { if (HAS_ICP()) IcpUI.openPerson(el.dataset.person); }));
    box.querySelectorAll("[data-goicp]").forEach(el => el.addEventListener("click", () => setTab("icp")));
  }

  // 오늘의 기도에 둘 중보 한 줄 — 설정한 시간대가 아니면 null
  function icpLineFor(slot) {
    if (typeof IntercedeStore === "undefined") return null;
    const I = IntercedeStore;
    if (I.config().slot !== slot) return null;
    const D = PrayStore.today();
    const plan = I.planForDate(D);
    const ppl = I.peopleForDate(D);
    const done = new Set(I.checked(D));
    const n = ppl.filter(p => done.has(p.id)).length;
    const what = plan.sabbath ? "💛 마음에 남는 사람" : (plan.cats.map(c => c.name).join(" · ") || "정한 분류 없음");
    return { what, count: ppl.length, n, done: ppl.length > 0 && n === ppl.length };
  }

  // 접기 상태 — 손으로 접은 것은 그대로 기억하고, 손대지 않은 시간대는
  // 그 시간의 기도를 다 마쳤을 때 저절로 접힌다(마친 것은 눈에서 비켜 주도록).
  const FOLD_KEY = "bible-pray-fold";
  function foldMap() { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function isFolded(slot, allDone) {
    const m = foldMap()[slot];
    if (!m || m.day !== PrayStore.today()) return allDone;   // 날이 바뀌면 손댄 기록은 무효
    return !!m.folded;
  }
  function setFolded(slot, folded) {
    const m = foldMap();
    m[slot] = { day: PrayStore.today(), folded: !!folded };
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(m)); } catch (e) {}
  }

  // ── ② 기도제목 목록 (대상별 그룹) ────────────────────────────────────
  async function renderList() {
    const box = $("#list-body");
    let arr = PrayStore.items();
    if (showAnsweredOnly) arr = arr.filter(x => x.status === "answered");
    $("#answered-filter").classList.toggle("on", showAnsweredOnly);
    // 중단·전환한 기도는 대상별 묶음에서 빼고 아래에 따로 모은다.
    // 지운 것이 아니라 물러나 있는 것이라, 눈에는 띄되 오늘의 기도를 가리지 않게.
    const RESTED = ["paused", "moved"];
    const rest = arr.filter(x => RESTED.includes(x.status));
    arr = arr.filter(x => !RESTED.includes(x.status));

    let html = "";
    // 중보 탭의 사람·가정에 붙은 제목은 맨 아래 「중보」 묶음에(누구를 위한 것인지 함께)
    for (const target of PrayStore.TARGETS.concat(PrayStore.ICP_TARGET)) {
      const list = arr.filter(x => x.target === target);
      if (!list.length) continue;
      html += `<div class="grp"><div class="grp-head">${esc(target)} <span class="slot-cnt">${list.length}</span></div>`;
      for (const raw of list) {
        const it = await displayItem(raw);
        const who = icpWho(raw);
        html += `<div class="pray-row st-${raw.status}" data-open="${raw.id}">
          <div class="pray-main">
            <div class="pray-title">${esc(it.title)}${who ? `<span class="tag">${esc(who)}</span>` : ""}
              <span class="tag">${esc(raw.type)}</span>
              <span class="tag st st-${raw.status}">${STATUS_LABEL[raw.status]}</span></div>
            <div class="pray-sub">${esc(raw.start)} 시작${raw.answeredAt ? ` · ${esc(raw.answeredAt)} 응답 ✓` : ""}</div>
          </div></div>`;
      }
      html += `</div>`;
    }
    for (const [st, label] of [["paused", "⏸ 중단한 기도"], ["moved", "↪ 전환한 기도"]]) {
      const list = rest.filter(x => x.status === st);
      if (!list.length) continue;
      html += `<div class="grp grp-rest"><div class="grp-head">${label} <span class="slot-cnt">${list.length}</span></div>`;
      for (const raw of list) {
        const it = await displayItem(raw);
        const when = st === "paused" ? raw.pausedAt : raw.movedAt;
        html += `<div class="pray-row st-${raw.status}" data-open="${raw.id}">
          <div class="pray-main">
            <div class="pray-title">${esc(it.title)}
              <span class="tag st st-${raw.status}">${STATUS_LABEL[raw.status]}</span></div>
            <div class="pray-sub">${esc(raw.start)} 시작${when ? ` · ${esc(when)} ${st === "paused" ? "중단" : "전환"}` : ""}</div>
          </div></div>`;
      }
      html += `</div>`;
    }
    box.innerHTML = html || `<div class="empty-line" style="margin-top:40px">${showAnsweredOnly ? "아직 응답으로 기록된 기도가 없습니다" : "＋ 버튼으로 첫 기도제목을 추가해 보세요"}</div>`;
    box.querySelectorAll("[data-open]").forEach(el => el.addEventListener("click", () => openDetail(el.dataset.open)));
  }

  // 중보 제목의 대상 이름 — 사람이면 이름, 가정이면 가정 이름
  function icpWho(raw) {
    if (typeof IntercedeStore === "undefined") return "";
    if (raw.personId) { const p = IntercedeStore.person(raw.personId); return p ? p.name : ""; }
    if (raw.houseId) { const h = IntercedeStore.house(raw.houseId); return h ? h.name : ""; }
    return "";
  }

  // ── 상세 보기 ────────────────────────────────────────────────────────
  async function openDetail(id) {
    const raw = PrayStore.items().find(x => x.id === id);
    if (!raw) return;
    // 잠겨 있어도 상세는 연다 — 제목은 평문, 내용 자리에만 「🔒 내용 열기」(2026-12-21 대표)
    const it = await displayItem(raw);
    $("#d-title").textContent = it.title;
    const who = icpWho(raw);
    $("#d-meta").innerHTML = `<span class="tag">${esc(raw.target)}${who ? " · " + esc(who) : ""}</span><span class="tag">${esc(raw.type)}</span>` +
      `<span class="tag st st-${raw.status}">${STATUS_LABEL[raw.status]}</span>` +
      (raw.slots || []).map(s => `<span class="tag">${SLOT_ICON[s]}</span>`).join("") +
      (raw.secret ? `<span class="tag">🔒</span>` : "");
    if (it._locked) {
      $("#d-content").innerHTML = `<button type="button" class="btn-ghost w100 d-unlock" id="d-unlock">🔒 내용은 잠겨 있습니다 — 눌러서 열기</button>`;
      $("#d-unlock").addEventListener("click", () => { closeDetail(); openPin(() => openDetail(id)); });
    } else $("#d-content").textContent = it.content || "";
    $("#d-promise").innerHTML = it.promiseRef
      ? `<div class="promise-box">📖 <b>${esc(it.promiseRef)}</b>${it.promiseText ? `<div class="promise-text">${esc(it.promiseText)}</div>` : ""}</div>` : "";
    // 날짜 이력(시작·멈춤·재개·종료·응답) — 누르면 날짜를 고친다
    $("#d-dates").innerHTML = `<div class="item-tags">${(raw.tags || []).map(t => `<span class="htag">#${esc(t)}</span>`).join("")}</div>` +
      (HAS_ICP() ? `<div class="icp-hist">${IcpUI.histHtml(raw.history, "item")}</div>`
        : `${esc(raw.start)} 시작` + (raw.answeredAt ? ` · ${esc(raw.answeredAt)} 응답` : ""));
    $("#d-unicp-btn").style.display = raw.target === PrayStore.ICP_TARGET && raw.prev ? "" : "none";
    const atts = await AttachStore.list("pray:" + id);
    $("#d-content").insertAdjacentHTML("afterend", "");
    $("#d-attach").innerHTML = atts.map(a =>
      `<div class="attach-row"><span class="an" data-aopen="${a.id}">📎 ${esc(a.name)}</span><span class="as">${AttachStore.fmtSize(a.size)}</span>${a.drive ? "<span class='drive-ok'>☁️✓</span>" : ""}</div>`).join("");
    $("#d-attach").querySelectorAll("[data-aopen]").forEach(el => el.addEventListener("click", () => AttachStore.open(el.dataset.aopen)));
    $("#d-answer").innerHTML = raw.status === "answered" && it.answer
      ? `<div class="answer-box">🎉 ${esc(it.answer)}</div>` : "";
    $("#detail-overlay").dataset.id = id;
    $("#d-answer-btn").style.display = raw.status === "answered" ? "none" : "";
    // 중단한 기도는 [▶ 다시 시작]으로 바뀐다. 전환한 기도는 이미 지나간 것이라 둘 다 감춘다.
    const pb = $("#d-pause-btn"), mb = $("#d-move-btn");
    if (raw.status === "moved") { pb.style.display = "none"; mb.style.display = "none"; }
    else {
      pb.style.display = ""; mb.style.display = raw.status === "answered" ? "none" : "";
      pb.textContent = raw.status === "paused" ? "▶ 다시 시작" : "⏸ 중단";
    }
    $("#detail-overlay").classList.add("show");
  }
  function closeDetail() { $("#detail-overlay").classList.remove("show"); }

  async function answerFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    const raw = PrayStore.items().find(x => x.id === id);
    if (!raw) return;
    const text = prompt("응답의 내용을 기록해 주세요 🎉", "");
    if (text === null) return;
    if (raw.secret) {
      // 비밀 항목: 응답도 암호문 안에 함께 저장
      const dec = await PrayCrypt.decryptItem(raw);
      if (!dec) { openPin(() => answerFromDetail()); return; }
      const enc = await PrayCrypt.encryptItem(Object.assign({}, dec, { answer: text }));
      PrayStore.update(id, { enc: enc.enc, status: "answered", answeredAt: PrayStore.today() });
    } else {
      PrayStore.markAnswered(id, text);
    }
    toast("응답으로 기록되었습니다 🙏");
    closeDetail(); render();
  }

  async function editFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    closeDetail(); openForm(id);
  }

  // ⏸ 중단 / ▶ 다시 시작 — 지우는 것이 아니라 잠시 물러나 있는 것
  function pauseFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    const raw = PrayStore.items().find(x => x.id === id);
    if (!raw) return;
    if (raw.status === "paused") {
      PrayStore.resume(id);
      toast("다시 기도합니다");
    } else {
      PrayStore.pause(id);
      toast("기도를 잠시 중단했습니다 — 목록 아래 [⏸ 중단한 기도]에 있습니다");
    }
    closeDetail(); renderList(); renderToday();
  }

  // ↪ 전환 — 옛 기도는 남겨 두고 새 기도를 시작한다
  function openMoveSheet() {
    const id = $("#detail-overlay").dataset.id;
    const raw = PrayStore.items().find(x => x.id === id);
    if (!raw) return;
    $("#move-overlay").dataset.id = id;
    $("#mv-title").value = ""; $("#mv-content").value = "";
    $("#move-overlay").classList.add("show");
    setTimeout(() => $("#mv-title").focus(), 60);
  }
  function doMove() {
    const id = $("#move-overlay").dataset.id;
    const title = $("#mv-title").value.trim();
    if (!title) { toast("새 기도제목을 적어 주세요"); return; }
    const fresh = PrayStore.moveTo(id, { title, content: $("#mv-content").value.trim() });
    if (!fresh) { toast("전환하지 못했습니다"); return; }
    $("#move-overlay").classList.remove("show");
    closeDetail(); renderList(); renderToday();
    toast("새 기도로 전환했습니다");
  }

  function deleteFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    if (!confirm("이 기도제목을 삭제할까요?\n달력에 남은 이 제목의 기도 기록도 함께 지워집니다.")) return;
    PrayStore.remove(id);
    AttachStore.removeByOwner("pray:" + id).catch(() => {});
    closeDetail(); render(); toast("삭제되었습니다");
  }

  // ── 추가/수정 폼 ─────────────────────────────────────────────────────
  //  icpRef: 중보 탭에서 { personId } · { houseId } 로 부르면 그 사람(가정)의 기도제목이 된다
  async function openForm(id, icpRef) {
    editingId = id || null;
    formIcp = icpRef || null;
    $("#form-title").textContent = id ? "기도제목 수정" : "기도제목 추가";
    $("#f-target").innerHTML = PrayStore.TARGETS.map(t => `<option>${t}</option>`).join("");
    $("#f-type").innerHTML = PrayStore.TYPES.map(t => `<option>${t}</option>`).join("");
    let it = { target: "개인", type: "간구", title: "", content: "", promiseRef: "", promiseText: "", slots: ["dawn"], secret: false };
    if (id) {
      const raw = PrayStore.items().find(x => x.id === id);
      if (raw) { const dec = await displayItem(raw); if (dec._locked) { openPin(() => openForm(id)); return; } it = dec; }
    }
    if (id && it.target === PrayStore.ICP_TARGET) formIcp = it.personId ? { personId: it.personId } : { houseId: it.houseId };
    // 중보 제목은 대상 칸 대신 「누구를 위한」 이름을 보인다. 시간대는 비워 두면 중보 탭에서만
    const isIcp = !!formIcp;
    $("#f-target").closest("div").style.display = isIcp ? "none" : "";
    $("#f-icp-who").style.display = isIcp ? "" : "none";
    if (isIcp) {
      $("#f-icp-who").textContent = "🤲 " + (icpWho(formIcp) || "중보") + " 님을 위한 기도";
      if (!id) it = Object.assign({}, it, { slots: [] });
    }
    $("#f-slots-hint").style.display = isIcp ? "" : "none";
    if (!isIcp) $("#f-target").value = it.target;
    $("#f-type").value = it.type;
    // 칸이 없는 옛 자료·받은 카드도 "undefined" 가 찍히지 않게
    $("#f-title").value = it.title || ""; $("#f-content").value = it.content || "";
    $("#f-pref").value = it.promiseRef || ""; $("#f-ptext").value = it.promiseText || "";
    document.querySelectorAll("#f-slots button").forEach(b => b.classList.toggle("on", (it.slots || []).includes(b.dataset.slot)));
    $("#f-secret").checked = !!it.secret; syncSecretBtn();
    $("#f-tags").value = BibleTags.toInput(it.tags || []);
    _pendingFiles = [];
    await renderAttach(id);
    $("#form-overlay").classList.add("show");
    // 자동 포커스 없음 — 시트가 뜨는 중의 강제 포커스가 안드로이드 IME를 불안정하게 만든다
  }
  function closeForm() { $("#form-overlay").classList.remove("show"); editingId = null; formIcp = null; _pendingFiles = []; }

  // ── 첨부파일 ─────────────────────────────────────────────────────────
  //  · 기존 항목: AttachStore에 바로 저장 / 새 항목: 저장 시점까지 _pendingFiles에 보관
  let _pendingFiles = [];
  async function renderAttach(itemId) {
    const box = $("#f-attach-list");
    const saved = itemId ? await AttachStore.list("pray:" + itemId) : [];
    box.innerHTML =
      saved.map(a => `<div class="attach-row" data-att="${a.id}">
        <span class="an">📎 ${a.name}</span><span class="as">${AttachStore.fmtSize(a.size)}</span>
        ${a.drive ? `<span class="drive-ok" title="드라이브에 복사됨">☁️✓</span>` : ""}
        <button class="mini-x" data-adel="${a.id}">✕</button></div>`).join("") +
      _pendingFiles.map((f, i) => `<div class="attach-row">
        <span class="an">📎 ${f.name}</span><span class="as">${AttachStore.fmtSize(f.size)} · 저장 시 첨부</span>
        <button class="mini-x" data-pdel="${i}">✕</button></div>`).join("");
    box.querySelectorAll("[data-att] .an").forEach(el => el.addEventListener("click", () => AttachStore.open(el.closest("[data-att]").dataset.att)));
    box.querySelectorAll("[data-adel]").forEach(b => b.addEventListener("click", async () => { await AttachStore.remove(b.dataset.adel); renderAttach(editingId); }));
    box.querySelectorAll("[data-pdel]").forEach(b => b.addEventListener("click", () => { _pendingFiles.splice(+b.dataset.pdel, 1); renderAttach(editingId); }));
  }

  async function saveForm() {
    const title = $("#f-title").value.trim();
    if (!title) { toast("제목을 입력해 주세요"); return; }
    const slots = Array.from(document.querySelectorAll("#f-slots button.on")).map(b => b.dataset.slot);
    const userTags = BibleTags.fromInput($("#f-tags").value);
    const data = {
      target: $("#f-target").value, type: $("#f-type").value,
      title, content: $("#f-content").value.trim(),
      promiseRef: $("#f-pref").value.trim(), promiseText: $("#f-ptext").value.trim(),
      // 태그를 비워 두면 제목·내용의 핵심 단어로 자동 채움 (사용자 입력이 있으면 그대로)
      tags: userTags.length ? userTags : BibleTags.auto([title, $("#f-content").value]),
      slots: slots.length ? slots : (formIcp ? [] : ["dawn"])
    };
    if (formIcp) Object.assign(data, { target: PrayStore.ICP_TARGET, personId: formIcp.personId || null, houseId: formIcp.houseId || null });
    const wantSecret = $("#f-secret").checked;

    if (wantSecret && !PrayCrypt.isSetup()) {
      const pin = prompt("비밀기도용 PIN(4자리 이상)을 처음 설정합니다.\n⚠️ PIN을 잊으면 비밀 기도는 복구할 수 없습니다.");
      if (!pin || pin.length < 4) { toast("PIN 설정이 취소되었습니다 — 일반기도로 저장하려면 스위치를 왼쪽으로 꺼 주세요"); return; }
      await PrayCrypt.setup(pin);
      if (KEEP()) await KEEP().afterPinUnlock(pin);   // 이 기기에서는 늘 열려 있게
      toast("PIN이 설정되었습니다 🔒");
    }
    if (wantSecret && !PrayCrypt.isUnlocked()) { openPin(() => saveForm()); return; }

    let item;
    if (editingId) item = PrayStore.update(editingId, data);
    else item = PrayStore.add(data);

    for (const f of _pendingFiles) await AttachStore.add("pray:" + item.id, f);
    _pendingFiles = [];

    if (wantSecret) {
      const enc = await PrayCrypt.encryptItem(Object.assign({}, item, data));
      PrayStore.update(item.id, { secret: true, enc: enc.enc, title: data.title, content: "", answer: "" });
    } else if (item.secret) {
      PrayStore.update(item.id, { secret: false, enc: null, title: data.title, content: data.content });
    }
    closeForm(); render(); toast(editingId ? "수정되었습니다" : "기도제목이 추가되었습니다 🙏");
  }

  // ── ③ 감사노트 ───────────────────────────────────────────────────────
  function renderThanks() {
    const box = $("#thanks-list");
    const arr = PrayStore.thanks().slice().reverse();
    const byDate = {};
    arr.forEach(t => { (byDate[t.date] = byDate[t.date] || []).push(t); });
    box.innerHTML = Object.keys(byDate).map(d =>
      `<div class="grp"><div class="grp-head">${esc(d)}</div>` +
      byDate[d].map(t => `<div class="thanks-row"><span>🧡 ${esc(t.text)}</span><button class="mini-x" data-del="${t.id}">✕</button></div>`).join("") +
      `</div>`).join("") || `<div class="empty-line" style="margin-top:40px">오늘의 감사를 한 줄 남겨 보세요</div>`;
    box.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => {
      PrayStore.removeThanks(b.dataset.del); renderThanks();
    }));
  }

  function submitThanks() {
    const v = $("#thanks-input").value.trim();
    if (!v) return;
    PrayStore.addThanks(v);
    $("#thanks-input").value = "";
    renderThanks(); toast("감사가 기록되었습니다 🧡");
  }

  // ── 📤 텍스트 공유 (기도제목·기도문 공통) ────────────────────────────
  //  카카오톡·문자 등 아무 앱으로나 보낼 수 있게 일반 텍스트로 만든다.
  //  공유 시트가 없는 환경(웹)에서는 클립보드로 대신 복사한다.
  async function _shareText(title, text) {
    try {
      if (navigator.share) await navigator.share({ title, text });
      else { await navigator.clipboard.writeText(text); toast("복사했습니다 — 붙여넣어 보내세요"); return; }
      toast("공유했습니다 📤");
    } catch (e) { if (e && e.name !== "AbortError") toast("공유에 실패했습니다"); }
  }

  // ── 📜 기도문 모음 ───────────────────────────────────────────────────
  //  개인 기도제목과 달리 "누가 쓴 기도문을 그대로 옮겨 담아 두는" 곳.
  let _ptEditingId = null;
  function renderPrayerTexts() {
    const box = $("#prayers-body");
    const arr = PrayerTextManager.getSorted();
    box.innerHTML = arr.length
      ? arr.map(p => `<div class="pray-row" data-open="${p.id}">
          <div class="pray-main">
            <div class="pray-title">📜 ${esc(p.title || "(제목 없음)")}</div>
            ${p.author ? `<div class="pray-sub">${esc(p.author)}</div>` : ""}
          </div></div>`).join("")
      : `<div class="empty-line" style="margin-top:40px">＋ 버튼으로 평화의 기도 같은 기도문을 담아 보세요</div>`;
    box.querySelectorAll("[data-open]").forEach(el => el.addEventListener("click", () => openPtDetail(el.dataset.open)));
  }

  function openPtDetail(id) {
    const p = PrayerTextManager.load().find(x => x.id === id); if (!p) return;
    $("#pt-d-title").textContent = p.title || "(제목 없음)";
    $("#pt-d-author").textContent = p.author ? `— ${p.author}` : "";
    $("#pt-d-content").textContent = p.content || "";
    $("#pt-d-description").textContent = p.description || "";
    $("#pt-detail-overlay").dataset.id = id;
    $("#pt-detail-overlay").classList.add("show");
  }
  function closePtDetail() { $("#pt-detail-overlay").classList.remove("show"); }

  function openPtForm(id) {
    _ptEditingId = id || null;
    const p = id ? PrayerTextManager.load().find(x => x.id === id) : null;
    $("#pt-form-title").textContent = id ? "기도문 수정" : "기도문 추가";
    $("#pt-title").value = p ? p.title : "";
    $("#pt-author").value = p ? p.author : "";
    $("#pt-content").value = p ? p.content : "";
    $("#pt-description").value = p ? p.description : "";
    $("#pt-form-overlay").classList.add("show");
  }
  function closePtForm() { $("#pt-form-overlay").classList.remove("show"); _ptEditingId = null; }

  function savePtForm() {
    const title = $("#pt-title").value.trim();
    if (!title) { toast("제목을 입력해 주세요"); return; }
    const data = { title, author: $("#pt-author").value.trim(), content: $("#pt-content").value, description: $("#pt-description").value };
    if (_ptEditingId) PrayerTextManager.update(_ptEditingId, data);
    else PrayerTextManager.add(data);
    closePtForm(); renderPrayerTexts(); toast(_ptEditingId ? "수정되었습니다" : "기도문이 저장되었습니다 📜");
  }

  function editPtFromDetail() { const id = $("#pt-detail-overlay").dataset.id; closePtDetail(); openPtForm(id); }
  function deletePtFromDetail() {
    const id = $("#pt-detail-overlay").dataset.id;
    const p = PrayerTextManager.load().find(x => x.id === id); if (!p) return;
    if (!confirm(`"${p.title}" 기도문을 삭제할까요?`)) return;
    PrayerTextManager.remove(id);
    closePtDetail(); renderPrayerTexts(); toast("삭제되었습니다");
  }
  function sharePtFromDetail() {
    const id = $("#pt-detail-overlay").dataset.id;
    const p = PrayerTextManager.load().find(x => x.id === id); if (!p) return;
    const text = [p.title, p.author ? `— ${p.author}` : "", "", p.content].filter(Boolean).join("\n");
    _shareText(p.title || "기도문", text);
  }

  // ── ④ 달력 ───────────────────────────────────────────────────────────
  let _calPicked = null;   // 선택한 날짜 (상세 표시)
  function renderCal() {
    const y = calBase.getFullYear(), m = calBase.getMonth();
    $("#cal-title").textContent = `${y}년 ${m + 1}월`;
    const log = PrayStore.log();
    const ilog = typeof IntercedeStore !== "undefined" ? IntercedeStore.log() : {};
    const answered = {};
    PrayStore.items().forEach(x => { if (x.answeredAt) answered[x.answeredAt] = (answered[x.answeredAt] || 0) + 1; });
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    let html = ["일", "월", "화", "수", "목", "금", "토"].map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < first; i++) html += `<div></div>`;
    const todayStr = PrayStore.today();
    for (let d = 1; d <= days; d++) {
      const key = `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const slots = Object.keys(log[key] || {});
      const dots = slots.map(() => `<i class="cd cd-pray"></i>`).join("")
        + ((ilog[key] && (ilog[key].people || []).length) ? `<i class="cd cd-icp"></i>` : "")
        + (answered[key] ? `<i class="cd cd-ans"></i>` : "");
      html += `<div class="cal-cell${key === todayStr ? " today" : ""}${_calPicked === key ? " picked" : ""}" data-day="${key}"><span>${d}</span><div class="cds">${dots}</div></div>`;
    }
    $("#cal-grid").innerHTML = html;
    $("#cal-grid").querySelectorAll("[data-day]").forEach(c => c.addEventListener("click", () => {
      _calPicked = _calPicked === c.dataset.day ? null : c.dataset.day;
      renderCal();
    }));
    renderCalDetail();
    const monthPrayDays = Object.keys(log).filter(k => k.startsWith(`${y}-${String(m + 1).padStart(2, "0")}`)).length;
    const monthAns = Object.keys(answered).filter(k => k.startsWith(`${y}-${String(m + 1).padStart(2, "0")}`)).reduce((a, k) => a + answered[k], 0);
    const ym = `${y}-${String(m + 1).padStart(2, "0")}`;
    const monthIcpDays = Object.keys(ilog).filter(k => k.startsWith(ym) && (ilog[k].people || []).length).length;
    $("#cal-sum").textContent = `이 달에 ${monthPrayDays}일 기도${monthIcpDays ? ` · 중보 ${monthIcpDays}일` : ""} · 응답 ${monthAns}건`;
  }

  // 선택한 날의 상세: 시간대별로 기도한 제목·응답·감사를 모두 보여준다 (이 앱의 몫)
  async function renderCalDetail() {
    const box = $("#cal-detail");
    if (!_calPicked) { box.innerHTML = ""; return; }
    const day = PrayStore.log()[_calPicked] || {};
    const items = PrayStore.items();
    const byId = Object.fromEntries(items.map(x => [x.id, x]));
    let html = `<div class="cd-date">${_calPicked.replace(/-/g, ".")}</div>`;
    let any = false;
    for (const [slot, label] of PrayStore.SLOTS) {
      const ids = day[slot] || [];
      if (!ids.length) continue;
      any = true;
      const names = [];
      for (const id of ids) {
        const raw = byId[id];
        if (!raw) { names.push("(삭제된 기도제목)"); continue; }
        const it = await displayItem(raw);
        names.push(esc(it.title));
      }
      html += `<div class="cd-slot"><b>${SLOT_ICON[slot]} ${label}</b> ${names.join(", ")}</div>`;
    }
    // 🤲 이날 중보한 사람
    if (typeof IntercedeStore !== "undefined") {
      const ids = IntercedeStore.checked(_calPicked);
      if (ids.length) {
        any = true;
        const names = ids.map(id => { const p = IntercedeStore.person(id); return p ? esc(p.name) : "(지운 사람)"; });
        html += `<div class="cd-slot cd-icp-line"><b>🤲 중보</b> ${names.join(", ")}</div>`;
      }
    }
    const answeredToday = items.filter(x => x.answeredAt === _calPicked);
    for (const raw of answeredToday) {
      any = true;
      const it = await displayItem(raw);
      html += `<div class="cd-slot cd-ans-line">🎉 <b>응답</b> ${esc(it.title)}</div>`;
    }
    const thanksToday = PrayStore.thanks().filter(t => t.date === _calPicked);
    for (const t of thanksToday) { any = true; html += `<div class="cd-slot">🧡 ${esc(t.text)}</div>`; }
    if (!any) html += `<div class="cd-slot" style="color:var(--dim)">이날은 기록이 없습니다</div>`;
    box.innerHTML = html;
  }

  // ── 🔒 PIN 잠금 ──────────────────────────────────────────────────────
  let _pinNext = null;
  async function openPin(next) {
    // 이미 열려 있는데 못 읽는 항목 = 다른 기기의 백업에서 온 것. 그 기기의 PIN 을 한 번 묻는다
    const other = PrayCrypt.isUnlocked();
    if (other && !PrayCrypt.hasOtherPins()) {
      alert("이 내용은 지금 PIN으로 열 수 없습니다.\n예전 판에서 다른 기기의 백업을 합칠 때 PIN 정보가 바뀐 것일 수 있습니다.\n그 복원 전에 만든 백업을 「합치기」로 복원하면 열 수 있습니다.");
      return;
    }
    _pinNext = next || null;
    $("#pin-msg").textContent = PrayCrypt.isSetup() ? "비밀기도 열람을 위해 PIN을 입력해 주세요" : "비밀기도용 PIN을 먼저 설정해 주세요 (기도제목에서 🔒를 켜면 설정됩니다)";
    if (other) $("#pin-msg").textContent = "다른 기기의 백업에서 온 비밀기도입니다. 그 기기에서 정한 PIN을 넣어 주세요 (한 번만 — 다음부터는 이 기기의 PIN으로 열립니다)";
    $("#pin-input").value = "";
    const devBtn = $("#pin-device");
    devBtn.style.display = "none";
    $("#pin-overlay").classList.add("show");
    if (other) return;
    // 안드로이드: 기억한 PIN 이 있으면 지문·화면 잠금으로 먼저 열어 본다(취소하면 PIN 칸 그대로)
    if (KEEP() && PrayCrypt.isSetup() && await KEEP().deviceAvailable()) {
      devBtn.style.display = "";
      tryDeviceUnlock();
    }
  }
  async function tryDeviceUnlock() {
    if (!(await KEEP().deviceUnlock())) return;
    $("#pin-overlay").classList.remove("show");
    toast("잠금이 해제되었습니다 🔓");
    const next = _pinNext; _pinNext = null;
    if (next) next(); else render();
  }
  function closePin() { $("#pin-overlay").classList.remove("show"); _pinNext = null; }
  async function submitPin() {
    try {
      const pin = $("#pin-input").value;
      if (PrayCrypt.isUnlocked()) {                   // 다른 기기의 PIN — 이 기기가 기억하는 PIN 은 바꾸지 않는다
        const n = await PrayCrypt.openOther(pin);
        const then = _pinNext; closePin();
        toast(`다른 기기의 비밀기도 ${n}건을 이 기기의 PIN으로 옮겼습니다 🔓`);
        if (then) then(); else render();
        return;
      }
      await PrayCrypt.unlock(pin);
      if (KEEP()) await KEEP().afterPinUnlock(pin);   // 기억하고, 손으로 잠근 표시를 푼다
      $("#pin-overlay").classList.remove("show");
      toast("잠금이 해제되었습니다 🔓");
      const next = _pinNext; _pinNext = null;
      if (next) next(); else render();
    } catch (e) { toast(e.message); $("#pin-input").value = ""; $("#pin-input").focus(); }
  }

  // 앱을 벗어나면 자동 잠금 — "은밀한 기도"가 열린 채 방치되지 않도록
  document.addEventListener("visibilitychange", () => {
    // 「늘 열어 두기」를 끈 기기에서만(기본은 켜짐 — 2026-12-20 대표 결정: 기본은 풀림)
    if (document.visibilityState === "hidden" && PrayCrypt.isUnlocked() && !(KEEP() && KEEP().keepOn())) {
      PrayCrypt.lock(); render();
    }
  });

  // 기도제목 하나를 카카오톡·문자 등으로 바로 보낼 수 있는 텍스트로 공유
  //  (카드 전달은 이 앱 사용자끼리 .json 주고받기 — 이건 그냥 평범한 텍스트)
  async function shareTextFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    const raw = PrayStore.items().find(x => x.id === id); if (!raw) return;
    if (raw.secret && !PrayCrypt.isUnlocked()) { openPin(() => shareTextFromDetail()); return; }
    const it = await displayItem(raw);
    if (it._locked) { toast("잠금을 해제한 뒤 공유할 수 있습니다"); return; }
    const lines = [`🙏 ${it.title}`, `${raw.target} · ${raw.type}`];
    if (it.content) lines.push("", it.content);
    if (it.promiseRef) lines.push("", `📖 ${it.promiseRef}${it.promiseText ? ` — ${it.promiseText}` : ""}`);
    _shareText(it.title || "기도제목", lines.join("\n"));
  }

  // ── 💌 기도카드 전달·받기 (신뢰하는 분과) ───────────────────────────
  //  일반 카드: 비밀번호 없이 그대로 전달 (숨길 것이 없는데 번거롭게 하지 않는다)
  //  🔒 비밀 카드: 내 PIN 승인 → 전달용 비밀번호로 잠근 파일 → 공유시트
  //  받기: 잠긴 파일일 때만 비밀번호를 묻고, 비밀 카드면 "내" PIN으로 다시 잠가 저장
  async function shareCardFromDetail() {
    const id = $("#detail-overlay").dataset.id;
    const raw = PrayStore.items().find(x => x.id === id); if (!raw) return;
    let it = raw;
    let pass = "";                       // 일반 카드는 잠그지 않는다
    if (raw.secret) {
      if (!PrayCrypt.isUnlocked()) { openPin(() => shareCardFromDetail()); return; }   // 내 PIN 승인
      it = await PrayCrypt.decryptItem(raw);
      if (!it) { openPin(() => shareCardFromDetail()); return; }   // 다른 기기의 PIN 으로 잠긴 것
      pass = prompt("🔒 비밀 기도카드입니다.\n전달용 비밀번호를 정해 주세요 (4자리 이상).\n받는 분께는 파일과 다른 길(전화·말)로 알려 주세요.");
      if (pass === null) return;
      if (!pass || pass.length < 4) { toast("전달용 비밀번호는 4자리 이상이어야 합니다"); return; }
    }
    const payload = { target: it.target, type: it.type, title: it.title, content: it.content,
      promiseRef: it.promiseRef, promiseText: it.promiseText, tags: it.tags || [], slots: it.slots || ["dawn"], secret: !!raw.secret };
    try {
      const json = await CardExchange.pack("pray", payload, pass);
      const how = await CardExchange.shareFile(`기도카드_${CardExchange.safeName(it.title)}.json`, json, "기도카드");
      const lockNote = pass ? " (전달용 비밀번호를 따로 알려 주세요)" : "";
      toast(how === "shared" ? `기도카드를 전달했습니다 💌${lockNote}` : `기도카드 파일을 내려받았습니다 — 전달해 주세요${lockNote}`);
    } catch (e) { toast("전달 실패: " + e.message); }
  }

  let _pendingImport = null;
  async function importCardFile(file) {
    let parsed;
    try {
      const text = await file.text();
      let pass = "";
      if (CardExchange.isLocked(text)) {     // 잠긴 카드일 때만 비밀번호를 묻는다
        pass = prompt("🔒 잠긴 기도카드입니다.\n보낸 분께 들은 전달용 비밀번호를 입력해 주세요.");
        if (pass === null) return;
      }
      parsed = await CardExchange.unpack(text, pass);
    } catch (e) { toast(e.message); return; }
    if (parsed.kind !== "pray") { toast("이 파일은 VIP카드입니다 — 매일나눔의 [📥 카드 받기]에서 열어 주세요"); return; }
    const p = parsed.payload;
    if (!confirm(`「${p.title}」 기도카드를 내 기도제목에 추가할까요?${p.secret ? "\n(비밀 카드 — 내 PIN으로 잠가 저장됩니다)" : ""}`)) return;
    _pendingImport = p;
    finishImport();
  }
  async function finishImport() {
    const p = _pendingImport; if (!p) return;
    if (p.secret && !PrayCrypt.isSetup()) {
      const pin = prompt("비밀 카드를 잠글 내 PIN(4자리 이상)을 처음 설정합니다.\n⚠️ PIN을 잊으면 복구할 수 없습니다.");
      if (!pin || pin.length < 4) { toast("PIN 설정이 취소되어 카드를 저장하지 않았습니다"); _pendingImport = null; return; }
      await PrayCrypt.setup(pin);
      if (KEEP()) await KEEP().afterPinUnlock(pin);
    }
    if (p.secret && !PrayCrypt.isUnlocked()) { openPin(() => finishImport()); return; }
    const item = PrayStore.add({ target: p.target, type: p.type, title: p.title, content: p.content,
      promiseRef: p.promiseRef, promiseText: p.promiseText, tags: p.tags, slots: p.slots });
    if (p.secret) {
      const enc = await PrayCrypt.encryptItem(Object.assign({}, item, { title: p.title, content: p.content }));
      PrayStore.update(item.id, { secret: true, enc: enc.enc, title: p.title, content: "", answer: "" });
    }
    _pendingImport = null;
    render();
    toast(`기도카드가 추가되었습니다 🙏${p.secret ? " (내 PIN으로 잠금)" : ""}`);
  }

  // ── ⏰ 기도시간 알림 (APK 전용 — Capacitor LocalNotifications) ────────
  //  새벽·점심·저녁/밤 각각 시각을 정해 두면 매일 그 시각에 알려 준다.
  //  알림 id는 930000번대만 쓴다 — 매일찬양(900000번대·날짜번호)과 겹치지 않게.
  const PRAY_ALARM_KEY = "bible-pray-alarm";
  const PRAY_ALARM_BASE = 930000;
  const ALARM_DEFAULT_TIME = { dawn: "05:00", noon: "12:00", eve: "21:00" };
  const _LN = () => (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications) || null;
  function prayAlarmCfg() {
    let c = {};
    try { c = JSON.parse(localStorage.getItem(PRAY_ALARM_KEY) || "{}") || {}; } catch (e) {}
    for (const [slot] of PrayStore.SLOTS)
      if (!c[slot]) c[slot] = { on: false, time: ALARM_DEFAULT_TIME[slot] || "06:00" };
    // 요일 — [0(일)…6(토)]. 5.24 까지는 없었다(날마다)
    const D = (typeof AlarmSync !== "undefined") ? AlarmSync.days : null;
    for (const [slot] of PrayStore.SLOTS) c[slot] = Object.assign({}, c[slot], { days: D ? D.normalize(c[slot].days) : [0, 1, 2, 3, 4, 5, 6] });
    return c;
  }
  // 기도시간 — 안드로이드 앱에서는 그 시각에 기도찬양('기도' 채널, 앞의 10곡)이 저절로 울린다(js/alarm-sync.js).
  //  알림을 누르면 매일기도가 열리며 기도찬양을 이어 튼다. 기도찬양이 없으면 기기의 기본 알람 소리로 울린다.
  //  그 밖(브라우저 등)에서는 예전처럼 그 시각에 알림만 띄운다.
  const _prayAlarmNative = () => typeof AlarmSync !== "undefined" && AlarmSync.available();
  function _prayAlarmPlan() {
    const cc = prayAlarmCfg();
    const open = PrayStore.items().filter(x => x.status === "open" || x.status === "waiting");
    const songs = (typeof PraiseStore !== "undefined")
      ? PraiseStore.sortSongs(PraiseStore.channelSongs("기도")).filter(x => x.hasAudio).slice(0, typeof AlarmSync !== "undefined" ? AlarmSync.SONGS_MAX : 10).map(x => x.id)
      : [];
    const plan = [];
    PrayStore.SLOTS.forEach(([slot, label], i) => {
      const c = cc[slot];
      if (!c || !c.on) return;
      const n = open.filter(x => (x.slots || []).includes(slot)).length;
      const [hh, mm] = (c.time || "06:00").split(":").map(Number);
      plan.push({
        id: PRAY_ALARM_BASE + i, daily: true, hour: hh, minute: mm, days: c.days, slot,
        title: `${SLOT_ICON[slot]} ${label}기도 시간입니다`,
        body: n ? `기도제목 ${n}개가 기다리고 있습니다` : "잠시 주님 앞에 나아가 보세요",
        songs, open: "pray.html?autoplay=pray"
      });
    });
    return plan;
  }
  async function syncPrayAlarms() {
    let plan = _prayAlarmPlan();
    const LN = _LN();
    // 내가 건 알림만 거둔다(예전 판이 건 것 포함)
    if (LN) {
      try {
        const isMine = (id) => id >= PRAY_ALARM_BASE && id <= PRAY_ALARM_BASE + 999;
        const mine = ((await LN.getPending()).notifications || []).filter(x => isMine(x.id));
        if (mine.length) await LN.cancel({ notifications: mine.map(x => ({ id: x.id })) });
      } catch (e) { console.warn("[기도 알람] 예전 알림을 거두지 못했습니다", e); }
    }
    if (_prayAlarmNative()) {
      try {
        const r = await AlarmSync.sync("pray", plan, (n) => toast(`기도찬양을 알람에 담는 중… (${n}곡)`));
        if (r && r.skipped && r.skipped.length) toast(`🚫 원본이 없어 알람에서 뺀 기도찬양 ${r.skipped.length}곡`);
        return;
      }
      catch (e) { console.warn("[기도 알람] 찬양 알람을 걸지 못해 알림으로 대신합니다", e); }
    }
    if (!LN || !plan.length) return;
    try {
      // 요일을 고른 알람은 요일마다 한 개씩 주간 반복으로(번호 930100 + 순번×7 + 요일)
      const weekly = plan.filter(p => p.days && p.days.length < 7);
      plan = plan.filter(p => !weekly.includes(p));
      if (weekly.length) await LN.schedule({ notifications: weekly.flatMap(p => p.days.map(d => ({
        id: PRAY_ALARM_BASE + 100 + (p.id - PRAY_ALARM_BASE) * 7 + d, title: p.title, body: p.body,
        schedule: { on: { weekday: d + 1, hour: p.hour, minute: p.minute }, repeats: true },   // weekday: 일요일=1
        extra: { praySlot: p.slot }
      }))) });
      if (!plan.length) return;
      await LN.schedule({ notifications: plan.map(p => {
        const at = new Date(); at.setHours(p.hour, p.minute, 0, 0);
        if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);   // 오늘 시각이 지났으면 내일부터
        return { id: p.id, title: p.title, body: p.body, schedule: { at, repeats: true, every: "day" }, extra: { praySlot: p.slot } };
      }) });
    } catch (e) { console.warn("[기도 알람] 알림을 걸지 못했습니다", e); }
  }
  // 요일은 줄마다 고르고 「저장」 때 함께 저장한다 — 고르는 동안은 이 초안에만 둔다
  let _prayDays = {};
  function openAlarmSheet() {
    const cc = prayAlarmCfg();
    const open = PrayStore.items().filter(x => x.status === "open" || x.status === "waiting");
    const D = (typeof AlarmSync !== "undefined") ? AlarmSync.days : null;
    _prayDays = {};
    PrayStore.SLOTS.forEach(([slot]) => { _prayDays[slot] = cc[slot].days; });
    $("#alarm-list").innerHTML = PrayStore.SLOTS.map(([slot, label]) => {
      const n = open.filter(x => (x.slots || []).includes(slot)).length;
      return `<div class="alarm-slot">
        <div class="alarm-row">
          <input type="checkbox" data-on="${slot}" ${cc[slot].on ? "checked" : ""}>
          <span class="an">${SLOT_ICON[slot]} ${label}기도 <span style="font-weight:400;color:var(--dim);font-size:var(--fs-hint)">${n}개</span></span>
          <input type="time" data-time="${slot}" value="${cc[slot].time}">
        </div>
        ${D ? `<div class="day-pick" data-days="${slot}"></div>` : ""}
      </div>`;
    }).join("");
    if (D) $("#alarm-list").querySelectorAll("[data-days]").forEach(box => {
      const slot = box.dataset.days;
      const draw = () => {
        box.innerHTML = D.pickerHtml(_prayDays[slot]);
        D.bindPicker(box, () => _prayDays[slot], (d) => { _prayDays = Object.assign({}, _prayDays, { [slot]: d }); draw(); });
      };
      draw();
    });
    const nSongs = (typeof PraiseStore !== "undefined") ? PraiseStore.channelSongs("기도").filter(x => x.hasAudio).length : 0;
    $("#alarm-status").textContent = !_LN() ? "⚠️ 지금은 웹 브라우저 — 알람은 앱(APK)에서 동작합니다"
      : !_prayAlarmNative() ? ""
      : nSongs ? `🎵 기도찬양 ${Math.min(nSongs, AlarmSync.SONGS_MAX)}곡이 울립니다(매일찬양의 '기도' 채널)`
      : "기도찬양이 없어 기기의 기본 알람 소리로 울립니다 — 매일찬양에서 #기도 태그를 붙이면 그 찬양이 울립니다";
    $("#alarm-overlay").classList.add("show");
  }
  async function savePrayAlarm() {
    const cc = prayAlarmCfg();
    $("#alarm-list").querySelectorAll("[data-on]").forEach(el => { cc[el.dataset.on].on = el.checked; });
    $("#alarm-list").querySelectorAll("[data-time]").forEach(el => { cc[el.dataset.time].time = el.value || "06:00"; });
    for (const [slot] of PrayStore.SLOTS) if (_prayDays[slot]) cc[slot] = Object.assign({}, cc[slot], { days: _prayDays[slot] });
    try { localStorage.setItem(PRAY_ALARM_KEY, JSON.stringify(cc)); } catch (e) {}
    const on = PrayStore.SLOTS.filter(([s]) => cc[s].on);
    const LN = _LN();
    if (on.length && LN) {
      try { const p = await LN.requestPermissions(); if (p.display !== "granted") toast("알림 권한이 거부되었습니다 — 설정에서 허용해 주세요"); } catch (e) {}
    }
    await syncPrayAlarms();
    $("#alarm-overlay").classList.remove("show");
    const native = _prayAlarmNative();
    toast(on.length ? `기도시간 ${native ? "알람" : "알림"} ${on.length}개 설정됨 ⏰ — 고른 요일 그 시각에 ${native ? "기도찬양이 울립니다" : "알립니다"}`
      : `기도시간 ${native ? "알람" : "알림"}이 꺼졌습니다`);
    // 알람이 제대로 울리고 끌 수 있는지 — 안 되면 까닭을 알린다
    if (native && on.length) {
      const st = await AlarmSync.status();
      if (st && !st.notify) alert("알림이 꺼져 있습니다.\n\n알람은 울리지만, 끄기·10분 뒤 다시 단추가 있는 알림이 보이지 않습니다.\n휴대폰 설정 › 앱 › 이 앱 › 알림에서 허용해 주세요.");
      else if (st && !st.exact) alert("이 기기에서 정확한 알람 권한이 꺼져 있어 몇 분 늦게 울릴 수 있습니다.\n\n휴대폰 설정 › 앱 › 이 앱 › 알람 및 리마인더를 허용하면 제시각에 울립니다.");
    }
  }

  // ── 🎵 기도찬양: 기도 화면에서 '기도' 채널을 이어 재생 ─────────────────
  //  소리는 재생 엔진이 낸다(js/play-engine.js) — 안드로이드 앱에서는 화면을 옮겨도 끊기지 않는다.
  //  한 곡이 끝나면 다음 곡, 목록이 끝나면 처음부터(전체반복). 화면 맨 아래 미니 플레이어는
  //  지금 도는 찬양을 비춘다 — 기도찬양이든, 매일찬양에서 틀어 두고 넘어온 것이든.
  const E = (typeof PlayEngine !== "undefined") ? PlayEngine : null;

  function _pmRenderBar() {
    const bar = $("#pm-bar"); if (!bar || !E) return;
    const st = E.state, on = st.ids.length > 0;
    bar.classList.toggle("show", on);
    document.body.classList.toggle("pm-on", on);
    // 헤더 버튼은 플레이어를 껐을 때도 갱신해야 한다 —
    // 아래 early return 뒤에 두었더니 ✕로 끈 뒤에도 ⏸ 인 채로 굳어 있었다.
    const hb = $("#praymusic-btn");
    if (hb) hb.textContent = (on && !st.paused) ? "⏸" : "▶";
    if (!on) return;
    $("#pm-title").textContent = st.title;
    $("#pm-sub").textContent = `${st.source === "pray" ? "기도찬양" : "찬양"} ${st.idx + 1}/${st.ids.length}`;
    $("#pm-play").textContent = st.paused ? "▶" : "⏸";
  }
  if (E) E.subscribe((st) => {
    if (st.ev === "time") return;
    _pmRenderBar();
    if (st.ev === "blocked") toast("▶ 버튼을 한 번 더 눌러 주세요");
  });

  function _pmStep(d) { if (E) E.cmd(d > 0 ? "next" : "prev"); }
  function _pmStop() {
    if (!E) return;
    E.cmd("stop");
    toast("기도찬양을 껐습니다");
  }
  function togglePrayMusic() {
    if (!E || typeof PraiseStore === "undefined") { toast("찬양 모듈을 불러오지 못했습니다"); return; }
    if (E.state.ids.length) { E.cmd("toggle"); return; }   // 이미 켜져 있으면 재생/일시정지만
    startPrayMusic();
  }
  // 기도찬양을 처음부터 — 기도시간 알람을 눌러 들어왔을 때도 이것으로 이어 튼다
  function startPrayMusic() {
    if (!E || typeof PraiseStore === "undefined") return;
    const songs = PraiseStore.sortSongs(PraiseStore.channelSongs("기도")).filter(x => x.hasAudio);   // 매일찬양 목록과 같은 순서
    if (!songs.length) { toast("기도찬양이 없습니다 — 매일찬양에서 #기도 태그를 붙이거나 '기도찬양' 폴더로 담아 주세요"); return; }
    toast(`기도찬양 ${songs.length}곡을 이어서 틀어 드립니다 🎵`);
    E.cmd("playList", { list: songs.map(x => x.id), mode: "repeatAll", source: "pray" });
  }

  // 기도제목마다 일반기도(왼쪽·꺼짐) ↔ 비밀기도(오른쪽·켜짐) 스위치. 기본은 일반 —
  // 대부분의 기도는 숨길 것이 없고, 숨기고 싶을 때만 켠다.
  function syncSecretBtn() {
    const on = $("#f-secret").checked;
    const b = $("#f-secret-btn");
    b.setAttribute("aria-checked", on ? "true" : "false");
    b.querySelectorAll(".side").forEach(el => el.classList.toggle("now", (el.dataset.side === "secret") === on));
    $("#f-secret-hint").textContent = on
      ? "지금 비밀기도 — 내용은 PIN으로만 열립니다 (제목은 보입니다)"
      : "지금 일반기도 — 잠그지 않습니다";
  }

  // 앱별 백업 패널은 설정창을 처음 열 때 한 번만 심는다
  let _bkMounted = false;
  function _mountBackup() {
    if (_bkMounted || typeof BackupUI === "undefined") return;
    BackupUI.injectCSS();
    BackupUI.mount($("#pray-backup-ui"), { scopes: ["pray"], title: "매일기도" });
    _bkMounted = true;
  }
  function openSettings() {
    _mountBackup();
    const setup = PrayCrypt.isSetup(), open = PrayCrypt.isUnlocked();
    const keep = KEEP() ? KEEP().keepOn() : false;
    $("#set-lockrow").innerHTML = setup
      ? `<button class="btn-ghost w100" id="set-lock-toggle">${open ? "🔓 지금 열려 있음 — 🔒 지금 잠그기" : "🔒 잠겨 있음 — 눌러서 열기"}</button>
         ${KEEP() ? `<button class="btn-ghost w100" id="set-keep-toggle" style="margin-top:6px">${keep ? "✅ 이 기기에서 늘 열어 두기 — 켜짐" : "⬜ 이 기기에서 늘 열어 두기 — 꺼짐(앱을 벗어나면 잠김)"}</button>
         <div style="font-size:12px;color:var(--dim);line-height:1.5;margin-top:4px">켜 두면 앱을 열 때 저절로 열립니다. 손으로 잠근 뒤에는 지문·화면 잠금(안드로이드 앱) 또는 PIN으로 엽니다. 백업 파일 안의 비밀기도는 늘 암호로 남습니다.</div>` : ""}`
      : `<div style="font-size:12.5px;color:var(--dim)">아직 PIN이 없습니다 — 기도제목을 🔒 로 저장할 때 정합니다</div>`;
    const t = $("#set-lock-toggle");
    if (t) t.addEventListener("click", () => {
      $("#settings-overlay").classList.remove("show");
      if (PrayCrypt.isUnlocked()) {
        if (KEEP()) KEEP().lockNow(); else PrayCrypt.lock();
        render(); toast("잠금되었습니다 🔒 — 다음에 열 때 인증합니다");
      }
      else openPin(null);
    });
    const kt = $("#set-keep-toggle");
    if (kt) kt.addEventListener("click", async () => {
      const on = !KEEP().keepOn();
      await KEEP().setKeep(on);
      toast(on ? "늘 열어 두기를 켰습니다 — 다음에 PIN 으로 한 번 열면 기억합니다" : "늘 열어 두기를 껐습니다 — 기억한 PIN 을 지웠습니다");
      openSettings();
    });
    $("#settings-overlay").classList.add("show");
  }

  // ── 초기화 ───────────────────────────────────────────────────────────
  function init() {
    applyScheme();
    // 기도찬양도 「음원 있음」 표시로 고른다 — 실제 음원과 먼저 맞춰 둔다(안내는 매일찬양에서 한다)
    if (typeof PraiseAudio !== "undefined") PraiseAudio.reconcile();
    matchMedia("(prefers-color-scheme: light)").addEventListener("change", applyScheme);
    document.querySelectorAll(".tabbar button[data-tab]").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
    // ＋ 버튼은 지금 보고 있는 탭에 맞는 걸 새로 만든다
    $("#add-btn").addEventListener("click", () => {
      if (tab === "prayers") openPtForm(null);
      else if (tab === "icp" && HAS_ICP()) IcpUI.onAdd();
      else openForm(null);
    });
    // 중보 탭(js/intercede-app.js)이 기도제목 상세·폼을 그대로 쓰도록 내어 준다
    window.PrayUI = { openDetail, openForm, render, toast, displayItem };
    $("#d-dates").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ev]");
      if (!b || !HAS_ICP()) return;
      const id = $("#detail-overlay").dataset.id;
      closeDetail(); IcpUI.openEvent({ kind: "item", id, index: +b.dataset.ev });
    });
    $("#d-date-btn").addEventListener("click", () => {
      const id = $("#detail-overlay").dataset.id;
      closeDetail(); if (HAS_ICP()) IcpUI.openEvent({ kind: "item", id });
    });
    $("#d-unicp-btn").addEventListener("click", () => {
      const id = $("#detail-overlay").dataset.id;
      if (!confirm("이 기도제목을 원래 대상(매일기도)으로 되돌릴까요?")) return;
      PrayStore.detachFromIcp(id); closeDetail(); render(); toast("원래 대상으로 되돌렸습니다");
    });
    BibleTags.attachAutoHash($("#f-tags"));
    BibleTags.hardenInputs();
    attachSheetCloseButtons();   // 모든 보조창 오른쪽 위에 ✕
    HelpTip.init();              // 긴 설명문은 [?] 뒤로 접어 둔다
    // 🎙 말로 입력 — 기도제목(제목·내용)·감사노트·달라진 기도. 기기가 못 하면 단추가 안 보인다
    if (window.Dictation) {
      Dictation.attach($("#thanks-input"), { inline: true });
      ["#f-title", "#f-content", "#mv-title", "#mv-content"].forEach(id => { const el = $(id); if (el) Dictation.attach(el); });
    }
    applySuiteDisplay();         // 허브 전체 설정의 글꼴·글자 크기 적용
    $("#f-secret-btn").addEventListener("click", () => {
      const c = $("#f-secret"); c.checked = !c.checked; syncSecretBtn();
    });
    $("#form-save").addEventListener("click", saveForm);
    $("#form-cancel").addEventListener("click", closeForm);
    $("#d-close").addEventListener("click", closeDetail);
    $("#d-answer-btn").addEventListener("click", answerFromDetail);
    $("#d-edit-btn").addEventListener("click", editFromDetail);
    $("#d-del-btn").addEventListener("click", deleteFromDetail);
    $("#d-pause-btn").addEventListener("click", pauseFromDetail);
    $("#d-move-btn").addEventListener("click", openMoveSheet);
    $("#mv-cancel").addEventListener("click", () => $("#move-overlay").classList.remove("show"));
    $("#mv-go").addEventListener("click", doMove);
    $("#thanks-add").addEventListener("click", submitThanks);
    $("#thanks-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitThanks(); });
    $("#cal-prev").addEventListener("click", () => { calBase = new Date(calBase.getFullYear(), calBase.getMonth() - 1, 1); renderCal(); });
    $("#cal-next").addEventListener("click", () => { calBase = new Date(calBase.getFullYear(), calBase.getMonth() + 1, 1); renderCal(); });
    $("#praymusic-btn").addEventListener("click", togglePrayMusic);
    $("#pm-play").addEventListener("click", togglePrayMusic);
    $("#pm-prev").addEventListener("click", () => _pmStep(-1));
    $("#pm-next").addEventListener("click", () => _pmStep(1));
    $("#pm-close").addEventListener("click", _pmStop);
    // ⏰ 기도시간 알림
    $("#settings-btn").addEventListener("click", openSettings);
    $("#settings-close").addEventListener("click", () => $("#settings-overlay").classList.remove("show"));
    $("#set-alarm-btn").addEventListener("click", () => { $("#settings-overlay").classList.remove("show"); openAlarmSheet(); });
    $("#alarm-save").addEventListener("click", savePrayAlarm);
    $("#alarm-cancel").addEventListener("click", () => $("#alarm-overlay").classList.remove("show"));
    syncPrayAlarms();   // 기도제목 개수가 바뀌었을 수 있으니 열 때마다 다시 건다
    _pmRenderBar();          // 엔진의 첫 상태가 이 스크립트보다 먼저 왔을 수 있다 — 받아 둔 것으로 그린다
    // 기도시간 알람을 눌러 들어왔으면 기도찬양을 이어 튼다. 아니면 브라우저에서 앞 화면이 넘겨준 재생을 이어받는다
    if (new URLSearchParams(location.search).get("autoplay") === "pray") startPrayMusic();
    else if (E) E.adoptRelay();
    $("#d-sharecard").addEventListener("click", shareCardFromDetail);
    $("#d-share-text").addEventListener("click", shareTextFromDetail);
    // 📜 기도문 모음
    $("#pt-form-cancel").addEventListener("click", closePtForm);
    $("#pt-form-save").addEventListener("click", savePtForm);
    $("#pt-d-close").addEventListener("click", closePtDetail);
    $("#pt-d-edit-btn").addEventListener("click", editPtFromDetail);
    $("#pt-d-del-btn").addEventListener("click", deletePtFromDetail);
    $("#pt-d-share-btn").addEventListener("click", sharePtFromDetail);
    $("#import-card-btn").addEventListener("click", () => $("#import-card-file").click());
    $("#import-card-file").addEventListener("change", (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importCardFile(f);
      e.target.value = "";
    });
    $("#pin-ok").addEventListener("click", submitPin);
    $("#pin-device").addEventListener("click", tryDeviceUnlock);
    // PIN 변경: 현재 PIN 확인 → 새 PIN 두 번 → 비밀 기도 전체 재암호화
    $("#set-pin-change").addEventListener("click", async () => {
      if (!PrayCrypt.isSetup()) { toast("아직 PIN이 설정되지 않았습니다"); return; }
      try {
        if (!PrayCrypt.isUnlocked()) {
          const cur = prompt("현재 PIN을 입력해 주세요"); if (cur === null) return;
          await PrayCrypt.unlock(cur);
        }
        const p1 = prompt("새 PIN (4자리 이상)"); if (p1 === null) return;
        if (!p1 || p1.length < 4) { toast("PIN은 4자리 이상이어야 합니다"); return; }
        const p2 = prompt("새 PIN을 한 번 더"); if (p2 === null) return;
        if (p1 !== p2) { toast("두 입력이 서로 다릅니다"); return; }
        const n = await PrayCrypt.changePin(p1);
        if (KEEP()) await KEEP().remember(p1);
        closePin(); render();
        toast(`PIN이 변경되었습니다 (비밀 기도 ${n}건 다시 잠금) 🔒`);
      } catch (e) { toast(e.message); }
    });
    // PIN 분실: 키가 없으면 복구 불가 — 비밀 기도를 삭제하고 처음부터
    $("#set-pin-forgot").addEventListener("click", () => {
      if (!PrayCrypt.isSetup()) { toast("아직 PIN이 설정되지 않았습니다"); return; }
      const secretN = PrayStore.items().filter(x => x.secret).length;
      if (!confirm(`PIN 없이는 비밀 기도의 내용을 복구할 방법이 없습니다.\n초기화하면 비밀 기도 ${secretN}건이 영구 삭제되고, 새 PIN을 다시 설정할 수 있습니다.\n계속할까요?`)) return;
      if (!confirm("정말 삭제할까요? 이 작업은 되돌릴 수 없습니다.")) return;
      const n = PrayCrypt.resetForgotten();
      if (KEEP()) KEEP().forget();
      closePin(); render();
      toast(`초기화되었습니다 — 비밀 기도 ${n}건 삭제, 다음 🔒 저장 때 새 PIN을 정합니다`);
    });
    $("#pin-cancel").addEventListener("click", closePin);
    $("#pin-input").addEventListener("keydown", (e) => { if (e.key === "Enter") submitPin(); });
    $("#answered-filter").addEventListener("click", () => { showAnsweredOnly = !showAnsweredOnly; renderList(); });
    document.querySelectorAll("#f-slots button").forEach(b => b.addEventListener("click", () => b.classList.toggle("on")));
    $("#f-files").addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (editingId) { for (const f of files) await AttachStore.add("pray:" + editingId, f); }
      else _pendingFiles.push(...files);
      e.target.value = "";
      renderAttach(editingId);
    });
    ["detail-overlay", "form-overlay", "pin-overlay", "pt-form-overlay", "pt-detail-overlay"].forEach(id => {
      const el = document.getElementById(id);
      el.addEventListener("click", (e) => { if (e.target === el) el.classList.remove("show"); });
    });

    // 저장소 영구 보관 요청 — 브라우저 임의 삭제(eviction) 방지
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

    // 읽기앱에서 "🙏 기도제목에"로 넘어온 경우: 약속말씀이 미리 채워진 폼 열기
    try {
      const draft = JSON.parse(sessionStorage.getItem("bible-pray-draft") || "null");
      if (draft) {
        sessionStorage.removeItem("bible-pray-draft");
        openForm(null).then(() => {
          $("#f-pref").value = draft.ref || "";
          $("#f-ptext").value = draft.text || "";
        });
      }
    } catch (e) {}

    setTab("today");
    // 비밀기도: 손으로 잠그지 않았으면 기억한 PIN 으로 저절로 연다(열리면 다시 그린다)
    if (KEEP()) KEEP().autoOpen().then(ok => { if (ok) render(); }).catch(() => {});
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
