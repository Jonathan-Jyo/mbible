// ============================================================================
// OrgSplit — 원어 성경 아래(옆)에 「원어해설 | 성구사전」 나란히 보기 (v6.13.0, 대표 요청 12-07·12-10)
// ----------------------------------------------------------------------------
// 원어 성경(본문창 「원」)에서 「⧉ 나란히」를 켜면 새 창 대신 칸을 나눠 원어해설(원어사전)과
// 성구사전을 함께 보인다. 단어를 누를 때마다 두 칸이 함께 바뀐다.
// 배치는 기기 종류가 아니라 화면 폭으로 정한다 — 폰을 눕히거나 태블릿을 세워도 저절로 맞다.
//   stack  폰 세로(폭 600 아래)          원어 성경 / 원어해설 / 성구사전  — 위아래
//   row    태블릿 세로(폭 600~999)        원어 성경 / [원어해설 | 성구사전]
//   side   폭 1000 이상 · 폰 가로(높이 520 아래·폭 700 이상)  원어 성경 | 원어해설 | 성구사전
// 칸 크기는 손잡이로 바꾸고 기억한다(bible-org-split-size). 맥·윈도우 앱은 자기 칸(desktop-panels)을 쓴다.
//
// reader.html 은 데스크톱 칸과 같은 모양의 부품(getConcBody·getDictBody·setConcInput…)으로 이 칸을 쓴다
// (_panelHost). 그래서 성구사전·원어사전을 그리는 코드는 하나다.
// ============================================================================
(function () {
  const ON_KEY = "bible-org-split";
  const SIZE_KEY = "bible-org-split-size";
  const MIN_FRAC = 0.22, MAX_FRAC = 0.8;

  let _el = null, _on = false, _size = { h: 0.5, w: 0.64, s: 0.5 }, _code = "";
  try { _on = localStorage.getItem(ON_KEY) === "1"; } catch (e) { /* 못 읽으면 꺼짐 */ }
  try { Object.assign(_size, JSON.parse(localStorage.getItem(SIZE_KEY) || "{}")); } catch (e) { /* 기본 크기 */ }

  const clamp = (x) => Math.min(MAX_FRAC, Math.max(MIN_FRAC, Number(x) || 0.5));
  function saveSize() { try { localStorage.setItem(SIZE_KEY, JSON.stringify(_size)); } catch (e) { /* 그만 */ } }

  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    if (w >= 1000 || (h <= 520 && w >= 700)) return "side";
    if (w >= 600) return "row";
    return "stack";
  }
  // 쓸 수 있는 판인가 — 맥·윈도우는 자기 칸, 미니는 원어가 없다
  function usable() { return !window.DESKTOP_EDITION && !window.MINI_EDITION; }
  function active() {
    return _on && usable() && typeof state !== "undefined" && !!state.orgMode;
  }

  const CSS = `
  #osp { position: fixed; z-index: 9; display: none; background: var(--bg); border-top: 1px solid var(--line);
         box-shadow: 0 -6px 18px rgba(0,0,0,.10); flex-direction: column; }
  body.osp-on #osp { display: flex; }
  body.osp-stack #osp, body.osp-row #osp { left: 0; right: 0; bottom: var(--foot-h, 64px); height: var(--osp-h, 50vh); }
  body.osp-side #osp { top: var(--hdr-h, 52px); right: 0; bottom: var(--foot-h, 64px); width: var(--osp-w, 64vw);
         border-top: none; border-left: 1px solid var(--line); box-shadow: -6px 0 18px rgba(0,0,0,.10); flex-direction: row; }
  body.osp-on.osp-stack main, body.osp-on.osp-row main { padding-bottom: calc(var(--osp-h, 50vh) + var(--foot-h, 64px) + 12px); }
  body.osp-on.osp-side main { padding-left: 12px; padding-right: calc(var(--osp-w, 64vw) + 12px); }
  .osp-grip { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; touch-action: none; cursor: row-resize; height: 14px; }
  .osp-grip::before { content: ""; width: 44px; height: 4px; border-radius: 2px; background: var(--line); }
  body.osp-side .osp-grip { width: 14px; height: auto; cursor: col-resize; }
  body.osp-side .osp-grip::before { width: 4px; height: 44px; }
  .osp-panes { flex: 1; min-height: 0; min-width: 0; display: flex; flex-direction: column; }
  body.osp-row .osp-panes, body.osp-side .osp-panes { flex-direction: row; }
  .osp-pane { min-height: 0; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
  .osp-dict { flex: 0 0 calc(var(--osp-s, 50%) - 7px); }
  .osp-conc { flex: 1 1 0; }
  .osp-mid { flex: 0 0 14px; display: flex; align-items: center; justify-content: center; touch-action: none; cursor: row-resize; }
  .osp-mid::before { content: ""; width: 36px; height: 3px; border-radius: 2px; background: var(--line); }
  body.osp-row .osp-mid, body.osp-side .osp-mid { cursor: col-resize; }
  body.osp-row .osp-mid::before, body.osp-side .osp-mid::before { width: 3px; height: 36px; }
  .osp-head { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; padding: 2px 12px 6px; font-size: 12px; font-weight: 700; color: var(--gold); }
  .osp-head .osp-code { color: var(--dim); font-weight: 600; }
  .osp-head .osp-x { margin-left: auto; background: none; border: none; color: var(--dim); font-size: 16px; cursor: pointer; padding: 0 4px; font-family: inherit; }
  .osp-body { flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 0 12px 12px; font-size: 14px; }
  .osp-empty { color: var(--dim); font-size: 13px; padding: 10px 2px; line-height: 1.6; }
  .osp-verse { margin: 4px 0 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--bg2); font-size: 14px; line-height: 1.6; }
  .osp-verse select { font-family: inherit; font-size: 12px; margin-bottom: 6px; max-width: 100%; }
  .osp-verse .osp-go { display: block; margin-top: 8px; margin-left: auto; background: none; border: 1px solid var(--gold); color: var(--gold);
         border-radius: 999px; padding: 4px 12px; font-family: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
  .conc-item.osp-open { background: rgba(201,168,76,0.10); }
  `;

  function mount() {
    if (_el) return _el;
    const st = document.createElement("style"); st.id = "osp-style"; st.textContent = CSS;
    document.head.appendChild(st);
    _el = document.createElement("section");
    _el.id = "osp";
    _el.setAttribute("aria-label", "원어해설과 성구사전");
    _el.innerHTML =
      `<div class="osp-grip" data-grip="outer" title="끌어서 크기 바꾸기"></div>` +
      `<div class="osp-panes">` +
        `<div class="osp-pane osp-dict"><div class="osp-head">📖 원어해설 <span class="osp-code" id="osp-dict-code"></span><button class="osp-x" onclick="OrgSplit.toggle(false)" title="나란히 보기 끄기" aria-label="나란히 보기 끄기">✕</button></div>` +
          `<div class="osp-body" id="osp-dict-body"></div></div>` +
        `<div class="osp-mid" data-grip="mid" title="끌어서 두 칸 나누기"></div>` +
        `<div class="osp-pane osp-conc"><div class="osp-head">📚 성구사전 <span class="osp-code" id="osp-conc-code"></span></div>` +
          `<div class="osp-body" id="osp-conc-body"></div></div>` +
      `</div>`;
    document.body.appendChild(_el);
    empty();
    bindGrips();
    window.addEventListener("resize", () => { if (_el) applyLayout(); });
    return _el;
  }
  function empty() {
    const msg = `<div class="osp-empty">원어 단어를 누르면 여기에 원어해설과 성구가 함께 나옵니다.</div>`;
    const d = document.getElementById("osp-dict-body"), c = document.getElementById("osp-conc-body");
    if (d && !d.firstElementChild) d.innerHTML = msg;
    if (c && !c.firstElementChild) c.innerHTML = msg;
  }

  function setFootH() {
    const f = document.getElementById("foot");
    const h = f ? Math.round(f.getBoundingClientRect().height) : 64;
    document.documentElement.style.setProperty("--foot-h", (h || 64) + "px");
  }
  function applyLayout() {
    const L = layout();
    document.body.classList.remove("osp-stack", "osp-row", "osp-side");
    document.body.classList.add("osp-" + L);
    setFootH();
    const root = document.documentElement.style;
    root.setProperty("--osp-h", Math.round(clamp(_size.h) * window.innerHeight) + "px");
    root.setProperty("--osp-w", Math.round(clamp(_size.w) * window.innerWidth) + "px");
    root.setProperty("--osp-s", (clamp(_size.s) * 100).toFixed(1) + "%");
  }

  // 손잡이 — 바깥(칸 전체 크기) · 가운데(원어해설과 성구사전 나누기)
  function bindGrips() {
    _el.querySelectorAll("[data-grip]").forEach(g => {
      g.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        const kind = g.dataset.grip, L = layout();
        const panes = _el.querySelector(".osp-panes");
        try { g.setPointerCapture(e.pointerId); } catch (_) { /* 그만 */ }
        const move = (ev) => {
          if (kind === "outer") {
            if (L === "side") _size.w = clamp((window.innerWidth - ev.clientX) / window.innerWidth);
            else {
              const footH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--foot-h")) || 64;
              _size.h = clamp((window.innerHeight - footH - ev.clientY) / window.innerHeight);
            }
          } else {
            const r = panes.getBoundingClientRect();
            _size.s = clamp(L === "stack" ? (ev.clientY - r.top) / r.height : (ev.clientX - r.left) / r.width);
          }
          applyLayout();
        };
        const up = () => {
          g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up);
          saveSize();
        };
        g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
      });
    });
  }

  // 켜고 끄기 · 화면에 맞추기(원어 보기를 열고 닫을 때 reader 가 부른다)
  function sync() {
    const on = active();
    if (on) { mount(); applyLayout(); }
    document.body.classList.toggle("osp-on", on);
    const b = document.getElementById("osp-btn"); if (b) b.classList.toggle("on", _on);
    const cb = document.getElementById("conc-btn"); if (cb) cb.style.display = on ? "none" : "";
  }
  function toggle(want) {
    _on = typeof want === "boolean" ? want : !_on;
    try { localStorage.setItem(ON_KEY, _on ? "1" : "0"); } catch (e) { /* 그만 */ }
    if (_on && typeof state !== "undefined" && state.concMode) state.concMode = false;   // 새 창 성구사전 모드는 나란히가 대신한다
    // 새 창 쪽에 남은 성구 목록은 비운다 — 같은 id(conc-list)가 두 곳에 있지 않게
    const ob = document.getElementById("conc-body"); if (ob && _on) ob.innerHTML = "";
    if (!_on && _el) { _el.querySelector("#osp-dict-body").innerHTML = ""; _el.querySelector("#osp-conc-body").innerHTML = ""; empty(); }
    sync();
    if (typeof showToast === "function") showToast(_on ? "⧉ 나란히 — 원어 단어를 누르면 원어해설·성구사전이 함께 나옵니다" : "나란히 보기 끔");
  }

  // ── reader.html 의 성구사전·원어사전 그리기가 쓰는 부품(데스크톱 칸과 같은 모양) ──
  const host = {
    getConcBody() { mount(); return document.getElementById("osp-conc-body"); },
    getConcTitle() { mount(); return document.getElementById("osp-conc-code"); },
    isConcOpen() { return active(); },
    openConcordancePanel() { sync(); },
    closeConcPanel() { toggle(false); },
    setConcInput(code) { _code = code || ""; const c = document.getElementById("osp-conc-code"); if (c) c.textContent = _code; const d = document.getElementById("osp-dict-code"); if (d) d.textContent = _code; },
    openDictPanel() { sync(); },
    getDictBody() { mount(); return document.getElementById("osp-dict-body"); },
  };

  window.OrgSplit = Object.assign({ active, usable, toggle, sync, layout }, host);
})();
