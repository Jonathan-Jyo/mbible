"use strict";
// ──────────────────────────────────────────────────────────────────
// desktop-panels.js — 데스크톱 병렬 패널 레이아웃 엔진
//   DESKTOP_EDITION 에서만 로드. reader.html 의 본문 영역을 감싸서
//   최대 N개 패널을 좌우로 배치하고, 절 단위 양방향 연동 스크롤한다.
//   역본대조는 최대 4역본, 보조 패널(주석·원어·사전·콘코던스 등)은 무제한.
// ──────────────────────────────────────────────────────────────────

(function () {
  if (typeof window.DESKTOP_EDITION === "undefined") return;

  const LS_LAYOUTS = "desktop-panel-layouts";
  const MAX_BIBLE_PANELS = 4;
  const SYNC_LOCK_MS = 200;

  // ── 상태 ──
  let panels = [];          // { id, type, el, body, version?, source?, widthPct }
  let bottomPanels = [];
  let splitRatio = 100;     // 상단 비율 (100 = 하단 없음)
  let nextId = 1;
  let lockUntil = 0;

  // ── DOM 뼈대 ──
  const root = document.createElement("div");
  root.className = "dp-root";
  root.style.display = "none";

  const topRow = document.createElement("div");
  topRow.className = "dp-top";

  const hSplit = document.createElement("div");
  hSplit.className = "dp-hsplit";

  const bottomRow = document.createElement("div");
  bottomRow.className = "dp-bottom collapsed";

  root.appendChild(topRow);
  root.appendChild(hSplit);
  root.appendChild(bottomRow);

  // ── 도구 모음 버튼 (header 에 삽입) ──
  function injectToolbar() {
    const header = document.querySelector("header");
    if (!header || document.getElementById("dp-toolbar")) return;
    const bar = document.createElement("span");
    bar.id = "dp-toolbar";
    bar.className = "dp-toolbar";
    bar.style.display = "flex";
    bar.innerHTML = [
      '<button class="dp-btn dp-btn-conc" onclick="DeskPanels.openConcordancePanel()" title="Ctrl+G" style="display:none">📖 원어 콘코던스</button>',
      '<button class="dp-btn" onclick="DeskPanels.saveLayoutPrompt()" title="창 설정 저장 (Ctrl+Shift+S)">💾</button>',
      '<button class="dp-btn" onclick="DeskPanels.toggleLayoutMenu()" title="창 설정 불러오기 (Ctrl+Shift+O)">📂</button>',
    ].join("");
    header.appendChild(bar);

    // 레이아웃 메뉴 — header 안에 두면 본문 패널 뒤로 가려진다. body 맨 위층에 띄운다
    const menu = document.createElement("div");
    menu.id = "dp-layout-menu";
    menu.className = "dp-layout-menu";
    document.body.appendChild(menu);
  }

  // ── 패널 DOM 생성 ──
  function createPanelEl(cfg) {
    const id = nextId++;
    const panel = document.createElement("div");
    panel.className = "dp-panel";
    panel.dataset.panelId = id;
    panel.style.width = (cfg.width || 25) + "%";

    const header = document.createElement("div");
    header.className = "dp-panel-header";
    const label = document.createElement("span");
    label.className = "dp-ver-label";
    label.textContent = cfg.label || cfg.type;
    header.appendChild(label);
    const close = document.createElement("span");
    close.className = "dp-close";
    close.textContent = "×";
    close.onclick = () => removePanel(id);
    header.appendChild(close);

    const body = document.createElement("div");
    body.className = "dp-panel-body";

    panel.appendChild(header);
    panel.appendChild(body);

    return { id, type: cfg.type, el: panel, body, header, label,
      version: cfg.version || null, source: cfg.source || null,
      widthPct: cfg.width || 25 };
  }

  function createDivider() {
    const d = document.createElement("div");
    d.className = "dp-vsplit";
    return d;
  }

  // ── 패널 추가·제거 ──
  function addPanel(cfg, row) {
    const target = row === "bottom" ? bottomPanels : panels;
    const container = row === "bottom" ? bottomRow : topRow;

    if (cfg.type === "bible") {
      const bibleCount = target.filter(p => p.type === "bible").length;
      if (bibleCount >= MAX_BIBLE_PANELS) {
        if (typeof showToast === "function") showToast("역본은 최대 " + MAX_BIBLE_PANELS + "개까지입니다");
        return null;
      }
    }

    const p = createPanelEl(cfg);
    if (target.length > 0) container.appendChild(createDivider());
    container.appendChild(p.el);
    target.push(p);
    rebindScroll(row === "bottom" ? bottomPanels : panels);
    return p;
  }

  function removePanel(id) {
    for (const [arr, container] of [[panels, topRow], [bottomPanels, bottomRow]]) {
      const idx = arr.findIndex(p => p.id === id);
      if (idx < 0) continue;
      arr.splice(idx, 1);
      rebuildRow(arr, container);
      if (arr === bottomPanels && arr.length === 0) {
        bottomRow.classList.add("collapsed");
        splitRatio = 100;
        applySplitRatio();
      }
      rebindScroll(arr);
      return;
    }
  }

  function rebuildRow(arr, container) {
    container.innerHTML = "";
    arr.forEach((p, i) => {
      if (i > 0) container.appendChild(createDivider());
      container.appendChild(p.el);
    });
  }

  // ── 연동 스크롤 ──
  function rebindScroll(arr) {
    for (const p of arr) {
      if (p._scrollBound) p.body.removeEventListener("scroll", p._scrollBound);
      const handler = () => {
        if (Date.now() < lockUntil) return;
        requestAnimationFrame(() => followAll(p, arr));
      };
      p.body.addEventListener("scroll", handler, { passive: true });
      p._scrollBound = handler;
    }
  }

  function visibleVerse(el) {
    const mid = el.getBoundingClientRect().top + el.clientHeight * 0.35;
    for (const v of el.querySelectorAll("[data-verse]")) {
      const r = v.getBoundingClientRect();
      if (r.top <= mid && r.bottom > mid) return v.dataset.verse;
    }
    return null;
  }

  function followAll(leader, arr) {
    const vid = visibleVerse(leader.body);
    if (!vid) return;
    lockUntil = Date.now() + SYNC_LOCK_MS;
    for (const p of arr) {
      if (p === leader) continue;
      const target = p.body.querySelector('[data-verse="' + vid + '"]');
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  // ── 경계선 드래그 (좌우) ──
  function initVDrag() {
    for (const container of [topRow, bottomRow]) {
      container.addEventListener("mousedown", (e) => {
        if (!e.target.classList.contains("dp-vsplit")) return;
        const divider = e.target;
        const prev = divider.previousElementSibling;
        const next = divider.nextElementSibling;
        if (!prev || !next) return;

        const containerW = container.clientWidth;
        const startX = e.clientX;
        const prevW = prev.clientWidth;
        const nextW = next.clientWidth;

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const newPrev = Math.max(150, prevW + dx);
          const newNext = Math.max(150, nextW - dx);
          prev.style.width = (newPrev / containerW * 100) + "%";
          next.style.width = (newNext / containerW * 100) + "%";
        };
        const onUp = () => {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          document.body.style.cursor = "";
          document.body.style.userSelect = "";
        };
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
        document.body.style.cursor = "col-resize";
        document.body.style.userSelect = "none";
        e.preventDefault();
      });
    }
  }

  // ── 경계선 드래그 (상하) ──
  function initHDrag() {
    hSplit.addEventListener("mousedown", (e) => {
      const rootH = root.clientHeight;
      const startY = e.clientY;
      const startRatio = splitRatio;

      const onMove = (ev) => {
        const dy = ev.clientY - startY;
        splitRatio = Math.max(30, Math.min(90, startRatio + (dy / rootH * 100)));
        applySplitRatio();
      };
      const onUp = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
      document.body.style.cursor = "row-resize";
      document.body.style.userSelect = "none";
      e.preventDefault();
    });
  }

  function applySplitRatio() {
    if (splitRatio >= 100) {
      topRow.style.flex = "1 1 auto";
      hSplit.style.display = "none";
      bottomRow.style.display = "none";
    } else {
      topRow.style.flex = "0 0 " + splitRatio + "%";
      hSplit.style.display = "";
      bottomRow.style.display = "flex";
      bottomRow.classList.remove("collapsed");
      bottomRow.style.flex = "0 0 " + (100 - splitRatio - 1) + "%";
    }
  }

  // ── 레이아웃 저장·불러오기 ──
  // 배치 = 읽기 상태(reader.html captureReadLayout: 역본·대조·원어·절 사이 주석) + 아래 패널(콘코던스·원어사전)
  //   기본 배치는 일부 칸만 적는다 — 나머지는 지금 상태를 그대로 둔다
  function getDefaultLayouts() {
    return {
      "단일 화면": { read: { parallel: false, orgMode: false }, conc: false, dict: false },
      "한영 대조": { read: { parallel: true, parMode: "vert", parVersions: ["@base", "en_nkjv"] }, conc: false, dict: false },
      "원어 연구": { read: { orgMode: true }, conc: true, dict: true, splitRatio: 60 }
    };
  }

  function loadAllLayouts() {
    try {
      const raw = localStorage.getItem(LS_LAYOUTS);
      const data = raw ? JSON.parse(raw) : {};
      const defaults = getDefaultLayouts();
      return { layouts: { ...defaults, ...(data.layouts || {}) }, lastUsed: data.lastUsed || null };
    } catch (e) { return { layouts: getDefaultLayouts(), lastUsed: null }; }
  }

  // 사용자가 저장한 배치만 localStorage 에 둔다(기본 배치는 코드에서)
  function storeUserLayouts(data) {
    const defaults = getDefaultLayouts();
    const user = {};
    for (const [k, v] of Object.entries(data.layouts)) if (!defaults[k] && v && v.read) user[k] = v;
    localStorage.setItem(LS_LAYOUTS, JSON.stringify({ layouts: user, lastUsed: data.lastUsed || null }));
  }

  function saveCurrentLayout(name) {
    if (typeof captureReadLayout !== "function") return;
    const data = loadAllLayouts();
    data.layouts[name] = {
      read: captureReadLayout(),
      conc: isConcOpen(), dict: isDictOpen(),
      splitRatio: bottomPanels.length ? splitRatio : 100
    };
    data.lastUsed = name;
    storeUserLayouts(data);
    if (typeof showToast === "function") showToast("창 설정 저장: " + name);
  }

  function deleteLayout(name) {
    const data = loadAllLayouts();
    if (getDefaultLayouts()[name] || !data.layouts[name]) return;
    if (!confirm(`「${name}」 창 설정을 지울까요?`)) return;
    delete data.layouts[name];
    if (data.lastUsed === name) data.lastUsed = null;
    storeUserLayouts(data);
    const menu = document.getElementById("dp-layout-menu");
    if (menu && menu.classList.contains("show")) renderLayoutMenu(menu);
    if (typeof showToast === "function") showToast("창 설정 삭제: " + name);
  }

  async function applyLayout(name) {
    const data = loadAllLayouts();
    const layout = data.layouts[name];
    if (!layout || !layout.read) return;
    data.lastUsed = name;
    storeUserLayouts(data);
    if (typeof applyReadLayout === "function") await applyReadLayout(layout.read);
    // 아래 패널 — 콘코던스·원어사전
    if (layout.conc && !isConcOpen()) openConcordancePanel();
    if (!layout.conc && isConcOpen()) closeConcPanel();
    if (layout.dict && !isDictOpen()) {
      const p = openDictPanel();
      const b = getDictBody();
      if (p && b && !b.innerHTML.trim()) b.innerHTML = '<div style="color:var(--dim);font-size:13px">원어 단어(스트롱코드)를 누르면 여기에 원어사전이 나옵니다.</div>';
    }
    if (!layout.dict && isDictOpen()) closeDictPanel();
    if (bottomPanels.length && layout.splitRatio && layout.splitRatio < 100) { splitRatio = layout.splitRatio; applySplitRatio(); }
    if (!bottomPanels.length && active && panels.length === 0) deactivate();
    if (typeof showToast === "function") showToast("창 설정: " + name);
  }

  function panelLabel(cfg) {
    if (cfg.type === "bible") return versionName(cfg.version) || cfg.version || "성경";
    if (cfg.type === "commentary") return "주석" + (cfg.source ? " · " + cfg.source : "");
    if (cfg.type === "original") return "원어 (인터리니어)";
    if (cfg.type === "concordance") return "📚 원어 성구 콘코던스";
    if (cfg.type === "dictionary") return "📖 성경사전";
    if (cfg.type === "note") return "묵상노트";
    if (cfg.type === "egw") return "화잇 저서";
    return cfg.type;
  }

  function versionName(id) {
    if (!id) return "";
    if (typeof VERSIONS !== "undefined") {
      const v = VERSIONS.find(v => v[0] === id);
      if (v) return v[1];
    }
    const names = {
      ko_han: "개역개정", ko_gae: "개역한글", ko_han_s: "개역개정S", ko_gae_s: "개역한글S",
      en_nkjv: "NKJV", en_kjvs: "KJVs", en_kjv: "KJV", zh: "和合本"
    };
    return names[id] || id;
  }

  // ── 활성화·비활성화 ──
  let active = false;
  const originalParent = { el: null, before: null };

  function activate() {
    if (active) return;
    active = true;
    const content = document.querySelector("main");
    if (content && content.parentNode) {
      originalParent.el = content.parentNode;
      originalParent.before = content.nextSibling;
      originalParent.el.insertBefore(root, content);
      content.style.flex = "1 1 auto";
      content.style.minWidth = "0";
      content.style.height = "";
      topRow.appendChild(content);
      root.style.display = "flex";
    }
  }

  function deactivate() {
    active = false;
    const content = topRow.querySelector("main");
    if (content && originalParent.el) {
      content.style.flex = "";
      content.style.minWidth = "";
      if (originalParent.before && originalParent.before.parentNode === originalParent.el) {
        originalParent.el.insertBefore(content, originalParent.before);
      } else {
        originalParent.el.appendChild(content);
      }
    }
    root.style.display = "none";
    panels = [];
    bottomPanels = [];
    topRow.innerHTML = "";
    bottomRow.innerHTML = "";
    bottomRow.classList.add("collapsed");
    splitRatio = 100;
  }

  // ── 콘코던스 패널 열기 (토글) ──
  // 원어 자료가 있나(v6.14.0 대표 원칙 「폴더에 없는 자료는 기능 단추를 보이지 않는다」) — 원어 성경(org:)·원어사전(dct:)
  const feat = { org: false, dct: false };
  async function checkFeatures() {
    let list = [];
    try { list = await BdbStore.list(); } catch (e) { /* 없는 것으로 */ }
    feat.org = list.some(x => x.id.startsWith("org:"));
    feat.dct = list.some(x => x.id.startsWith("dct:"));
    const b = document.querySelector("#dp-toolbar .dp-btn-conc");
    if (b) b.style.display = feat.org ? "" : "none";
    try { if (window.desktopFeatures) window.desktopFeatures({ org: feat.org, dict: feat.org || feat.dct }); } catch (e) { /* 메뉴는 그대로 */ }
  }
  const noOrg = () => { if (typeof showToast === "function") showToast("원어 자료가 없습니다 — tojesus/bethlehem 에 원어 성경(.sdb)을 넣고 재등록하세요"); };
  function openConcordancePanel() {
    if (!feat.org) { noOrg(); return; }
    const existing = [...panels, ...bottomPanels].find(p => p.type === "concordance");
    if (existing) {
      // 토글: 이미 열려 있으면 닫고 원래 화면으로 복원
      closeConcPanel();
      closeDictPanel();
      return;
    }

    if (bottomPanels.length === 0 && splitRatio >= 100) {
      splitRatio = 60;
    }
    if (!active) activate();

    const p = addPanel({
      type: "concordance", label: "📚 원어 성구 콘코던스", width: 50
    }, "bottom");
    if (!p) return;

    p.body.innerHTML = [
      '<div class="dp-conc-search">',
      '  <input type="text" id="dp-conc-input" placeholder="스트롱 번호 (예: H1254, G3056)" />',
      '  <button onclick="DeskPanels.searchConc()">검색</button>',
      '</div>',
      '<div id="dp-conc-result" style="overflow-y:auto;flex:1"></div>'
    ].join("");

    const input = p.body.querySelector("#dp-conc-input");
    if (input) input.addEventListener("keydown", (e) => { if (e.key === "Enter") DeskPanels.searchConc(); });

    applySplitRatio();
  }

  function searchConc() {
    const input = document.getElementById("dp-conc-input");
    if (!input) return;
    const q = input.value.trim().toUpperCase();
    if (!q) return;

    const result = document.getElementById("dp-conc-result");
    if (!result) return;
    result.innerHTML = '<div style="padding:12px;font-size:13px;color:var(--dim)">찾는 중…</div>';

    // 기존 openConc 로직을 활용: 스트롱 번호로 BDB 검색
    if (typeof state !== "undefined" && typeof openBdb === "function" && typeof bdbTable === "function") {
      (async () => {
        try {
          const db = await openBdb(state.activeOrg);
          const t = bdbTable(db);
          const r = await db.exec('SELECT book, chapter, verse, btext FROM "' + t + '" WHERE btext LIKE \'%<W' + q + '>%\' ORDER BY book, chapter, verse');
          const rows = r.length ? r[0].values : [];
          if (rows.length === 0) {
            result.innerHTML = '<div style="padding:12px;font-size:13px;color:var(--dim)">성구를 찾지 못했습니다: ' + q + '</div>';
            return;
          }
          // 원어사전 표제 정보
          const lang = q.charAt(0), code = q.slice(1);
          let headHtml = '<b>' + q + '</b>';
          if (typeof _dictHeadInfo === "function") {
            const di = await _dictHeadInfo(lang, code);
            if (di) {
              headHtml = (di.orig ? '<b dir="auto">' + di.orig + '</b> ' : '') +
                (di.translit ? di.translit + ' · ' : '') +
                (di.meaning ? di.meaning + ' · ' : '') + q;
            }
          }
          const verLabel = (typeof _concTextVersion === "function" && typeof verNameShort === "function") ? ' <span class="conc-ver">· ' + verNameShort(_concTextVersion(state.activeOrg)) + ' 본문</span>' : '';
          let html = '<div class="dp-conc-head">' + headHtml + ' — 총 <b>' + rows.length + '</b>회' + verLabel + '</div>';
          const PAGE = 50;
          const allHits = rows.map(x => ({ b: +x[0], c: +x[1], v: +x[2], bt: x[3] }));
          const show = allHits.slice(0, PAGE);
          // 한글 뜻 후보 추출
          let concTerms = [];
          if (typeof _koTerms === "function" && typeof _dictHeadInfo === "function") {
            const di2 = await _dictHeadInfo(lang, code);
            if (di2 && di2.meaning) concTerms = _koTerms(di2.meaning);
          }
          // 역본 본문 미리 로드
          const ver = typeof _concTextVersion === "function" ? _concTextVersion(state.activeOrg) : state.version;   // 원어 자료와 짝인 역본(v6.13.1)
          if (typeof _concChapText === "function") {
            const needs = new Set();
            show.forEach(h => needs.add(h.b + '|' + h.c));
            await Promise.all([...needs].map(k => { const [b, c] = k.split('|').map(Number); return _concChapText(ver, b, c); }));
          }
          const esc = typeof escapeHtml === "function" ? escapeHtml : (s => s);
          for (const h of show) {
            const ab = (typeof IDX_ABBR !== "undefined" && IDX_ABBR[h.b - 1]) || (typeof BOOKS !== "undefined" && BOOKS[h.b - 1] && BOOKS[h.b - 1][1]) || "";
            let bodyText = '…';
            if (typeof _concChapText === "function") {
              const map = await _concChapText(ver, h.b, h.c);
              const raw = map[h.v] || '';
              if (raw && typeof _boldMatch === "function" && typeof parseOrgVerse === "function") {
                bodyText = _concSnippetHTML(raw, _concMarks(raw, h.bt, lang, code, concTerms));   // reader.html — 한 절 여러 곳(v6.1.2)
              } else if (raw) bodyText = esc(raw);
            }
            html += '<div class="dp-conc-item" onclick="DeskPanels.gotoVerse(' + h.b + ',' + h.c + ',' + h.v + ')">'
              + '<span class="dp-conc-ref">' + ab + ' ' + h.c + ':' + h.v + '</span>'
              + '<span class="dp-conc-txt">' + bodyText + '</span></div>';
          }
          if (rows.length > PAGE) html += '<div class="dp-conc-more">' + (rows.length - PAGE) + '개 더 있음</div>';
          result.innerHTML = html;
        } catch (e) {
          result.innerHTML = '<div style="padding:12px;font-size:13px;color:var(--dim)">검색 오류: ' + e.message + '</div>';
        }
      })();
    }
  }

  // 검색칸으로 찾은 목록의 한 줄 → 그 절로. 예전에는 reader.html 에 없는 gotoBookChapter 를 불러 아무 일도 없었다(6.3.1)
  //   스트롱코드를 눌러 연 목록과 같은 길(openConcVerse — 패널 모드면 본문을 그 절로 옮긴다)
  function gotoVerse(b, c, v) {
    if (typeof openConcVerse === "function") openConcVerse(b, c, v);
    else if (typeof applyGoto === "function") applyGoto(b - 1, c, v, { atTop: true });
  }

  // ── 레이아웃 메뉴 ──
  // 바깥 클릭으로 닫는 감시는 하나만 — 남은 감시가 다음에 연 메뉴를 바로 닫던 문제
  let _menuCloser = null;
  function closeLayoutMenu() {
    const menu = document.getElementById("dp-layout-menu");
    if (menu) menu.classList.remove("show");
    if (_menuCloser) { document.removeEventListener("click", _menuCloser); _menuCloser = null; }
  }
  function renderLayoutMenu(menu) {
    const data = loadAllLayouts();
    const defaults = getDefaultLayouts();
    let html = "";
    for (const name of Object.keys(data.layouts)) {
      if (!data.layouts[name] || !data.layouts[name].read) continue;
      if (!feat.org && (data.layouts[name].conc || data.layouts[name].read.orgMode)) continue;   // 원어 자료가 없으면 원어 배치도 숨긴다
      const cls = name === data.lastUsed ? " active" : "";
      const esc = String(name).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
      const js = String(name).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
      const del = defaults[name] ? "" : '<span class="dp-layout-del" title="지우기" data-del="1" onclick="DeskPanels.deleteLayout(\'' + js + '\')">✕</span>';
      html += '<div class="dp-layout-item' + cls + '" onclick="if(!event.target.dataset.del){DeskPanels.closeLayoutMenu();DeskPanels.applyLayout(\'' + js + '\')}"><span style="flex:1">' + esc + '</span>' + del + '</div>';
    }
    html += '<div class="dp-layout-sep"></div>';
    html += '<div class="dp-layout-item" onclick="DeskPanels.closeLayoutMenu();DeskPanels.saveLayoutPrompt()">💾 창 설정 저장…</div>';
    menu.innerHTML = html;
  }
  function toggleLayoutMenu() {
    const menu = document.getElementById("dp-layout-menu");
    if (!menu) return;
    if (menu.classList.contains("show")) { closeLayoutMenu(); return; }
    renderLayoutMenu(menu);
    const btn = document.querySelector('#dp-toolbar [onclick*="toggleLayoutMenu"]');
    if (btn) {
      const r = btn.getBoundingClientRect();
      menu.style.top = (r.bottom + 4) + "px";
      menu.style.right = Math.max(4, window.innerWidth - r.right) + "px";
    }
    menu.classList.add("show");
    if (_menuCloser) document.removeEventListener("click", _menuCloser);
    _menuCloser = (e) => {
      if (menu.contains(e.target)) return;   // 메뉴 안(✕ 등)은 항목이 알아서 닫는다
      if (btn && btn.contains(e.target)) return;   // 단추는 toggle 이 닫는다
      closeLayoutMenu();
    };
    setTimeout(() => { if (_menuCloser) document.addEventListener("click", _menuCloser); }, 0);
  }

  // Electron 은 prompt() 를 지원하지 않는다 — 화면 안에 이름 입력창을 띄운다
  function saveLayoutPrompt() {
    const old = document.getElementById("dp-save-dlg"); if (old) old.remove();
    const data = loadAllLayouts();
    const dlg = document.createElement("div");
    dlg.id = "dp-save-dlg";
    dlg.className = "dp-save-overlay";
    dlg.innerHTML =
      '<div class="dp-save-box">' +
      '<div class="dp-save-title">창 설정 저장</div>' +
      '<input type="text" class="dp-save-input" placeholder="이름 (예: 원어 공부)" maxlength="40">' +
      '<div class="dp-save-hint"></div>' +
      '<div class="dp-save-btns"><button class="dp-save-cancel">취소</button><button class="dp-save-ok">저장</button></div>' +
      '</div>';
    document.body.appendChild(dlg);
    const input = dlg.querySelector(".dp-save-input");
    const hint = dlg.querySelector(".dp-save-hint");
    if (data.lastUsed && !getDefaultLayouts()[data.lastUsed]) input.value = data.lastUsed;
    const close = () => dlg.remove();
    const ok = () => {
      const name = input.value.trim();
      if (!name) { hint.textContent = "이름을 입력하세요"; input.focus(); return; }
      if (getDefaultLayouts()[name]) { hint.textContent = "기본 배치 이름은 쓸 수 없습니다"; input.focus(); return; }
      close();
      saveCurrentLayout(name);
    };
    dlg.querySelector(".dp-save-ok").onclick = ok;
    dlg.querySelector(".dp-save-cancel").onclick = close;
    dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); ok(); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
      else hint.textContent = (data.layouts[input.value.trim()] ? "같은 이름이 있습니다 — 저장하면 덮어씁니다" : "");
    });
    setTimeout(() => { input.focus(); input.select(); }, 0);
  }

  // ── 키보드 단축키 ──
  //   Ctrl+G · Ctrl+Shift+G · Ctrl+P 는 앱 메뉴(main.js)의 단축키가 맡는다 — 여기서도 실행하면 한 번 눌러 두 번 돌아
  //   토글(콘코던스)이 열렸다 바로 닫힌다. 여기서는 브라우저 기본 동작(인쇄 등)만 막는다
  function initKeyboard() {
    document.addEventListener("keydown", (e) => {
      if (!window.DESKTOP_EDITION) return;
      const ctrl = e.ctrlKey || e.metaKey, k = (e.key || "").toLowerCase();
      if (ctrl && (k === "g" || k === "p")) e.preventDefault();
    });
  }
  function openDictOnly() {
    if (!feat.org && !feat.dct) { noOrg(); return; }
    const p = openDictPanel();
    const b = getDictBody();
    if (p && b && !b.innerHTML.trim()) b.innerHTML = '<div style="color:var(--dim);font-size:13px">원어 단어(스트롱코드)를 누르면 여기에 원어사전이 나옵니다.</div>';
  }

  // ── 초기화 ──
  function init() {
    injectToolbar();
    checkFeatures();
    initVDrag();
    initHDrag();
    initKeyboard();

    // 메뉴 명령 수신
    try {
      if (window.desktopMenu) {
        window.desktopMenu.on("open-concordance", () => openConcordancePanel());
        window.desktopMenu.on("open-parallel", () => {
          if (typeof openParallelPanel === "function") openParallelPanel();
        });
        window.desktopMenu.on("open-search", () => {
          if (typeof openSearch === "function") openSearch();
        });
        window.desktopMenu.on("open-strong-dict", () => { if (isDictOpen()) closeDictPanel(); else openDictOnly(); });
        window.desktopMenu.on("layout-save", () => saveLayoutPrompt());
        window.desktopMenu.on("layout-open", () => toggleLayoutMenu());
      }
    } catch (e) {
      console.warn("desktopMenu 이벤트 등록 실패:", e.message);
    }

    // 시작할 때 배치를 자동으로 되살리지 않는다 — 역본·대조·원어 상태는 이미 따로 기억되고,
    // 마지막에 고른 배치로 되돌리면 그 뒤에 바꾼 것을 덮어쓴다
  }

  function getConcBody() {
    const p = [...panels, ...bottomPanels].find(p => p.type === "concordance");
    if (!p) return null;
    return p.body.querySelector("#dp-conc-result") || p.body;
  }

  function setConcInput(code) {
    const input = document.getElementById("dp-conc-input");
    if (input) input.value = code;
  }

  function closeConcPanel() {
    const p = [...panels, ...bottomPanels].find(p => p.type === "concordance");
    if (p) removePanel(p.id);
  }

  function isConcOpen() {
    return [...panels, ...bottomPanels].some(p => p.type === "concordance");
  }

  // ── 원어사전 패널 ──
  function openDictPanel() {
    const existing = [...panels, ...bottomPanels].find(p => p.type === "dictionary");
    if (existing) return existing;

    if (bottomPanels.length === 0 && splitRatio >= 100) {
      splitRatio = 60;
    }
    if (!active) activate();

    const p = addPanel({
      type: "dictionary", label: "📖 원어사전", width: 50
    }, "bottom");
    if (!p) return null;

    p.body.innerHTML = '<div class="dp-dict-content" style="padding:12px 16px;overflow-y:auto;flex:1;line-height:1.8"></div>';
    applySplitRatio();
    return p;
  }

  function getDictBody() {
    const p = [...panels, ...bottomPanels].find(p => p.type === "dictionary");
    return p ? p.body.querySelector(".dp-dict-content") || p.body : null;
  }

  function closeDictPanel() {
    const p = [...panels, ...bottomPanels].find(p => p.type === "dictionary");
    if (p) removePanel(p.id);
  }

  function isDictOpen() {
    return [...panels, ...bottomPanels].some(p => p.type === "dictionary");
  }

  // ── 공개 API ──
  window.DeskPanels = {
    init,
    addPanel,
    removePanel,
    openConcordancePanel,
    openDictPanel,
    searchConc,
    gotoVerse,
    applyLayout,
    saveCurrentLayout,
    saveLayoutPrompt,
    toggleLayoutMenu,
    closeLayoutMenu,
    deleteLayout,
    getConcBody,
    getDictBody,
    setConcInput,
    closeConcPanel,
    closeDictPanel,
    isConcOpen,
    isDictOpen,
    get panels() { return panels; },
    get bottomPanels() { return bottomPanels; },
    get active() { return active; }
  };
})();
