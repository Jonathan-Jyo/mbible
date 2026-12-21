// ============================================================================
// BibleTags — 해시태그 공용 모듈 (허브 검색 · 기도 · 암송 · 찬양 · 나눔)
// ----------------------------------------------------------------------------
// · parse():   "#믿음 #가족" 또는 본문 속 인라인 #태그 를 추출
// · auto():    제목·내용에서 핵심 단어를 골라 자동 태그 제안 (조사 제거 휴리스틱)
// · searchAll(): 모든 모듈의 localStorage 데이터를 한 번에 검색 (허브 검색창용)
//   - 🔒 비밀기도는 내용을 읽지 않고 건수만 알려 준다
// ============================================================================

// 안드로이드 상태바(시간·배터리) 아이콘 색을 화면 배경에 맞춘다 (APK 전용, 웹은 무시)
//  · 라이트 배경 → 어두운 아이콘 / 다크 배경 → 밝은 아이콘
//  · 무거운 페이지(성경읽기처럼 SQL WASM·큰 DB를 붙잡는 페이지)에서는 이 함수가
//    가장 먼저 불릴 때 Capacitor 네이티브 브리지가 아직 안 붙어 있을 수 있다.
//    그 순간 SB가 없으면 그냥 조용히 포기했는데, 재시도가 없어 검은 기본 상태바가
//    그대로 남는 경우가 있었다 — 브리지가 늦게 붙을 걸 대비해 몇 번 더 시도한다.
function syncStatusBar(effTheme, _tries) {
  try {
    const SB = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.StatusBar;
    if (!SB) {
      const left = _tries == null ? 6 : _tries;   // 최대 6번, 400ms 간격 ≈ 2.4초까지 기다림
      if (left > 0) setTimeout(() => syncStatusBar(effTheme, left - 1), 400);
      return;
    }
    // ── 상태바가 라이트 모드에서도 검게 남던 진짜 이유 ────────────────
    // 이 앱은 targetSdk 36이라 안드로이드가 edge-to-edge를 강제한다.
    // @capacitor/status-bar 소스를 보면 그 경우 setBackgroundColor()가
    // 아무 일도 하지 않고 그냥 빠져나간다(shouldSetStatusBarColor →
    // "app targets 16 - opt-out ignored" → false). 즉 상태바 배경색은
    // 더 이상 우리가 칠할 수 없고, "상태바 뒤에 무엇이 그려지느냐"가 색이 된다.
    //   · overlay:false → 웹 화면이 상태바 아래로 밀리고, 그 자리에 앱 테마의
    //     기본 배경(검정)이 드러난다  ← 지금까지 검게 보이던 상태
    //   · overlay:true  → 웹 화면이 상태바 뒤까지 그려진다. 각 페이지 헤더가
    //     이미 padding-top에 env(safe-area-inset-top)을 넣어 두었으므로
    //     헤더 배경색이 그대로 상태바 뒤를 칠한다 → 라이트면 밝게 보인다
    if (SB.setOverlaysWebView) SB.setOverlaysWebView({ overlay: true }).catch(() => {});
    // 아이콘(시간·배터리) 색은 여전히 우리가 정한다 — 밝은 배경엔 어두운 아이콘
    SB.setStyle({ style: effTheme === "light" ? "LIGHT" : "DARK" }).catch(() => {});
    // 구형 기기(Android 14 이하)에서는 아직 배경색 지정이 통하므로 남겨 둔다
    if (SB.setBackgroundColor) SB.setBackgroundColor({ color: effTheme === "light" ? "#f6f4ec" : "#0f1123" }).catch(() => {});

    // 무거운 페이지(성경읽기)에서는 우리가 칠한 뒤에도 늦게 뜬 다른 초기화가
    // 상태바를 되돌려 놓는 경우가 있었다 — 한 번 더 눌러 준다(1회만).
    if (_tries !== -1) setTimeout(() => syncStatusBar(effTheme, -1), 900);
  } catch (e) {}
}

// 보조창(시트) 오른쪽 위에 ✕ 닫기 버튼을 자동으로 달아 준다.
//  · 기도·찬양·나눔 앱의 모든 .overlay > .sheet 에 한꺼번에 적용
//  · 이미 있는 [닫기]·[취소] 버튼을 대신 눌러 주므로 각 앱의 뒷정리 코드가 그대로 돈다
//    (예: 상세창의 유튜브 iframe 비우기, PIN창의 대기 상태 지우기)
// 허브 ⚙ 전체 설정에서 정한 글꼴·글자 크기를 기도·찬양·나눔 앱에 입힌다.
//  (읽기·암송은 본문 글꼴을 자기 설정에서 더 세밀하게 다루므로 제외)
function applySuiteDisplay() {
  try {
    const font = localStorage.getItem("bible-suite-font") || "system";
    const scale = parseInt(localStorage.getItem("bible-suite-scale") || "100", 10);
    const fam = font === "gothic" ? '"Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif'
      : font === "myeongjo" ? '"Noto Serif KR", "Nanum Myeongjo", serif' : "";
    document.body.style.fontFamily = fam;                     // ""면 앱 기본 글꼴
    document.body.style.zoom = (scale && scale !== 100) ? String(scale / 100) : "";
  } catch (e) {}
}

function attachSheetCloseButtons(root) {
  (root || document).querySelectorAll(".overlay > .sheet").forEach(sheet => {
    // 이미 자기 ✕를 가진 시트(예: 제목줄에 ▶·🔀와 나란히 둔 곳)는 건드리지 않는다
    if (sheet.querySelector(".sheet-x")) return;
    const ov = sheet.parentElement;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sheet-x";
    btn.setAttribute("aria-label", "닫기");
    btn.title = "닫기";
    btn.textContent = "✕";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const existing = sheet.querySelector('[id$="-close"], [id$="-cancel"]');
      if (existing) existing.click(); else ov.classList.remove("show");
    });
    sheet.insertBefore(btn, sheet.firstChild);
    sheet.classList.add("has-sheet-x");
  });
}

const BibleTags = (() => {
  // 자동 태그에서 걸러낼 흔한 말 (조사·접속어·일반어)
  const STOP = new Set([
    "그리고", "그러나", "그런데", "하지만", "위해", "위하여", "대한", "대하여", "함께",
    "있는", "있다", "없는", "없다", "하는", "하다", "되다", "되는", "것", "수", "때",
    "오늘", "내일", "매일", "기도", "감사", "주님", "하나님", "예수님"
  ]);
  const JOSA = /(에게서|으로서|으로써|에서|에게|께서|까지|부터|보다|처럼|으로|라서|이며|이고|와|과|의|가|이|을|를|은|는|로|에|도|만|께)$/;

  // 66권 한국어 책이름 (허브에서 묵상노트 주소 표시용)
  const BOOK_KO = ["창세기","출애굽기","레위기","민수기","신명기","여호수아","사사기","룻기",
    "사무엘상","사무엘하","열왕기상","열왕기하","역대상","역대하","에스라","느헤미야","에스더",
    "욥기","시편","잠언","전도서","아가","이사야","예레미야","예레미야애가","에스겔","다니엘",
    "호세아","요엘","아모스","오바댜","요나","미가","나훔","하박국","스바냐","학개","스가랴","말라기",
    "마태복음","마가복음","누가복음","요한복음","사도행전","로마서","고린도전서","고린도후서",
    "갈라디아서","에베소서","빌립보서","골로새서","데살로니가전서","데살로니가후서","디모데전서",
    "디모데후서","디도서","빌레몬서","히브리서","야고보서","베드로전서","베드로후서",
    "요한일서","요한이서","요한삼서","유다서","요한계시록"];

  function normalize(t) {
    return String(t || "").replace(/^#/, "").trim().replace(/\s+/g, "");
  }

  // 문자열(입력란 값 또는 본문)에서 #태그 추출
  function parse(text) {
    const out = [];
    const re = /#([^\s#,]+)/g;
    let m;
    while ((m = re.exec(String(text || "")))) { const t = normalize(m[1]); if (t && !out.includes(t)) out.push(t); }
    return out;
  }

  // 제목·내용에서 핵심 단어 자동 추출 (최대 max개)
  function auto(texts, max) {
    const limit = max || 4;
    const words = String(Array.isArray(texts) ? texts.join(" ") : texts || "")
      .replace(/[^가-힣a-zA-Z0-9\s]/g, " ")
      .split(/\s+/).filter(Boolean);
    const out = [];
    for (let w of words) {
      if (w.length < 2) continue;
      if (/^\d{1,3}$/.test(w)) continue;   // 맨숫자(트랙 번호·「시편 23」의 23)는 태그로 쓸모가 없다. 「3장」「2026년」은 남는다
      const stripped = w.length > 2 ? w.replace(JOSA, "") : w;   // 조사 제거
      if (stripped.length < 2 || STOP.has(stripped) || STOP.has(w)) continue;
      if (!out.includes(stripped)) out.push(stripped);
      if (out.length >= limit) break;
    }
    return out;
  }

  // 입력란 값 → 최종 태그 배열 (# 있어도 없어도, 쉼표·공백 구분 허용)
  function fromInput(value) {
    const out = [];
    String(value || "").split(/[\s,]+/).forEach(tok => {
      const t = normalize(tok);
      if (t && !out.includes(t)) out.push(t);
    });
    return out;
  }

  function toInput(tags) { return (tags || []).map(t => "#" + t).join(" "); }

  const _get = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };

  // ── 통합 검색 (허브) ──────────────────────────────────────────────────
  // q: 검색어 (#으로 시작하면 태그 우선). 반환: [{app, icon, title, sub, href}]
  function searchAll(q) {
    const query = String(q || "").trim();
    if (!query) return [];
    const isTag = query.startsWith("#");
    const needle = normalize(query).toLowerCase();
    if (!needle) return [];
    const hit = (text) => String(text || "").toLowerCase().includes(needle);
    const hitTags = (tags) => (tags || []).some(t => t.toLowerCase().includes(needle));
    const results = [];

    // ① 성경암송 — 사용자 성경절 (주제·본문·장절·태그)
    for (const v of _get("bible-user-verses", [])) {
      const inlineTags = parse(v.topic + " " + (v.verse || ""));
      const tags = (v.tags || []).concat(inlineTags);
      if (isTag ? hitTags(tags) : (hit(v.topic) || hit(v.verse) || hit(v.reference) || hitTags(tags)))
        results.push({ app: "암송", icon: "✦", title: v.topic || v.reference,
          sub: `${v.reference || ""} ${(v.verse || "").slice(0, 40)}`, tags, href: "key.html" });
    }

    // ② 성경읽기 — 묵상노트 (본문 + 인라인 #태그)
    const marks = _get("bible-reader-marks", {});
    for (const key in marks) {
      const memo = marks[key] && marks[key].memo;
      if (!memo) continue;
      const tags = parse(memo);
      if (isTag ? hitTags(tags) : (hit(memo) || hitTags(tags))) {
        const [b, c, v] = key.split("|").map(Number);
        results.push({ app: "읽기", icon: "📖", title: `${BOOK_KO[b - 1] || "?"} ${c}:${v} 묵상노트`,
          sub: memo.slice(0, 60), tags, href: "reader.html" });
      }
    }

    // ③ 매일기도 — 기도제목·감사노트
    //  🔒 비밀 항목: 암호화된 제목·내용은 절대 읽지 않지만, 평문인 태그·대상으로는
    //  찾아지게 한다 (제목 대신 "🔒 비밀 기도제목"으로만 표시)
    let secretHits = 0;
    for (const p of _get("bible-pray-items", [])) {
      if (!p) continue;
      // 대상자 이름(person)은 평문이라 비밀 기도라도 이름으로 찾고, 결과에도 이름을 보여 준다
      // 비밀 기도는 내용만 잠긴다(v6.22.0) — 제목·이름·태그로 찾고 제목을 보인다. 제목까지 잠겼던 옛 것은 이름으로
      if (p.secret) {
        if (hitTags(p.tags) || (!isTag && (hit(p.title) || hit(p.person) || hit(p.target))))
          results.push({ app: "기도", icon: "🔒",
            title: p.title || (p.person ? `${p.person} 님을 위한 기도` : "비밀 기도제목"),
            sub: `${p.target} · ${p.type} — 내용은 PIN으로 열람`, tags: p.tags, href: "pray.html" });
        else secretHits++;                 // 이름·태그로도 못 찾은 비밀 항목만 안내 대상
        continue;
      }
      const tags = (p.tags || []).concat(parse(p.title + " " + p.content));
      if (isTag ? hitTags(tags) : (hit(p.title) || hit(p.content) || hit(p.person) || hit(p.target) || hitTags(tags)))
        results.push({ app: "기도", icon: "🙏", title: p.title,
          sub: `${p.target} · ${p.type}${p.promiseRef ? " · 📖" + p.promiseRef : ""}`, tags: p.tags, href: "pray.html" });
    }
    for (const t of _get("bible-pray-thanks", [])) {
      const tags = parse(t.text);
      if (isTag ? hitTags(tags) : (hit(t.text) || hitTags(tags)))
        results.push({ app: "감사", icon: "🧡", title: t.text.slice(0, 40), sub: t.date, tags, href: "pray.html" });
    }
    if (secretHits && !isTag) results.push({ app: "기도", icon: "🔒", title: "비밀기도의 내용은 검색되지 않습니다 (태그로는 검색 가능)",
      sub: "매일기도 앱에서 PIN으로 열람해 주세요", tags: [], href: "pray.html", muted: true });

    // ④ 매일찬양 — 제목·작곡·작사·연주자·주제성경절·가사·태그
    for (const s of _get("bible-praise-items", [])) {
      if (!s) continue;
      const tags = (s.tags || []).concat(parse(s.lyrics || ""));
      const fields = [s.title, s.composer, s.lyricist, s.performer, s.verseRef, s.lyrics];
      if (isTag ? hitTags(tags) : (fields.some(hit) || hitTags(tags)))
        results.push({ app: "찬양", icon: "🎵", title: s.title,
          sub: [s.category, s.performer, s.verseRef && "📖" + s.verseRef].filter(Boolean).join(" · "), tags: s.tags, href: "praise.html" });
    }

    // ⑤ 매일나눔 — VIP 이름(평문)·단계·태그 (연락처·메모는 암호화라 검색하지 않음)
    for (const v of _get("bible-share-vips", [])) {
      if (!v) continue;
      if (isTag ? hitTags(v.tags) : (hit(v.name) || hit(v.stage) || hitTags(v.tags)))
        results.push({ app: "나눔", icon: "💝", title: v.name,
          sub: `${v.stage}${v.prayId ? " · 🙏 기도 연결됨" : ""}${v.start ? " · " + v.start + " 시작" : ""}`,
          tags: v.tags, href: "share.html" });
    }

    return results;
  }

  // ── 태그 입력란에 # 자동 부착 ─────────────────────────────────────────
  //  "기도 응답" 처럼 띄어쓰기로만 쳐도 "#기도 #응답"으로 보이게.
  //  한글 조합(IME) 중에는 값을 건드리면 글자가 깨지므로 조합이 끝난 뒤에만 정리한다.
  function attachAutoHash(el) {
    if (!el) return;
    const fmt = (force) => {
      const v = el.value;
      if (!v.trim()) return;
      const endSp = /\s$/.test(v);
      // 단어를 "치는 중"에는 절대 값을 건드리지 않는다 — 일부 안드로이드 키보드가
      // isComposing을 제대로 알려주지 않아 조합 중 값 수정 시 글자가 끊긴다.
      // 띄어쓰기로 단어가 끝났을 때(또는 입력란을 떠날 때)만 #을 붙인다.
      if (!endSp && !force) return;
      const nv = v.split(/\s+/).filter(Boolean).map(t => "#" + t.replace(/^#+/, "")).join(" ") + (endSp ? " " : "");
      if (nv !== v) {
        el.value = nv;
        try { el.setSelectionRange(nv.length, nv.length); } catch (e) {}
      }
    };
    el.addEventListener("input", (e) => { if (e.isComposing) return; fmt(false); });
    el.addEventListener("blur", () => fmt(true));
  }

  // 안드로이드 키보드(삼성 등)의 예측·자동수정이 한글 조합에 끼어들지 않도록
  // 모든 텍스트 입력란에 힌트를 끈다 — 각 앱 초기화 때 한 번 호출
  function hardenInputs(root) {
    (root || document).querySelectorAll('input[type="text"], input:not([type]), textarea').forEach(el => {
      el.setAttribute("autocomplete", "off");
      el.setAttribute("autocorrect", "off");
      el.setAttribute("autocapitalize", "none");
      el.setAttribute("spellcheck", "false");
    });
  }

  return { parse, auto, fromInput, toInput, normalize, searchAll, attachAutoHash, hardenInputs, BOOK_KO };
})();

// ============================================================================
// HelpTip — 긴 설명문을 작은 [?] 버튼 뒤로 숨긴다
// ----------------------------------------------------------------------------
// 설명문이 화면을 차지하면 정작 봐야 할 목록이 한두 줄밖에 안 보인다.
// 그렇다고 설명을 지우면 처음 쓰는 사람이 헤맨다. 그래서 글은 그대로 두고
// 평소엔 접어 두었다가 [?]를 누를 때만 띄운다.
//
// 쓰는 법 — 설명문에 id와 class="help-note"를 주고, 설명이 붙을 버튼 옆에
// [?]를 놓는다. 글을 두 벌 적지 않아도 되도록 원래 설명문을 그대로 띄운다.
//
//   <button>내보내기</button>
//   <button class="help-q" data-help="#uv-io-note" aria-label="도움말">?</button>
//   <p class="help-note" id="uv-io-note">지금 고른 모음만 …</p>
//
// 서식은 이 파일이 직접 넣는다 — 앱마다 style이 흩어져 있어서, 한 군데서
// 넣어야 여섯 앱이 같은 모습이 된다.
// ============================================================================
const HelpTip = (() => {
  let _built = false;

  function _build() {
    if (_built) return; _built = true;
    const css = document.createElement("style");
    css.textContent = `
      .help-note.help-folded { display: none !important; }
      .help-q {
        display: inline-flex; align-items: center; justify-content: center;
        width: 20px; height: 20px; flex: 0 0 auto; padding: 0; margin-left: 6px;
        border-radius: 50%; border: 1px solid currentColor; background: none;
        color: currentColor; opacity: 0.55; font-family: inherit; font-size: 12px;
        font-weight: 700; line-height: 1; cursor: pointer;
        vertical-align: middle;
      }
      .help-q:active { opacity: 1; }
      .helptip-ov {
        position: fixed; top: 0; right: 0; bottom: 0; left: 0; z-index: 9000; display: none;
        align-items: center; justify-content: center;
        background: rgba(0,0,0,0.5); padding: 24px 18px;
      }
      .helptip-ov.show { display: flex; }
      .helptip-ov {
        --ht-bg: #181c33; --ht-fg: #e8e9f0; --ht-dim: #8b90a8;
        --ht-line: rgba(255,255,255,0.14); --ht-key: #d9b45b;
      }
      :root[data-theme="light"] .helptip-ov {
        --ht-bg: #fffdf6; --ht-fg: #22242b; --ht-dim: #6b7080;
        --ht-line: rgba(0,0,0,0.14); --ht-key: #a9852f;
      }
      .helptip-box {
        width: 100%; max-width: 420px; max-height: 70vh; max-height: 70dvh; overflow-y: auto;
        background: var(--ht-bg); color: var(--ht-fg);
        border: 1px solid var(--ht-line);
        border-radius: 14px; padding: 16px 16px 14px;
        box-shadow: 0 12px 40px rgba(0,0,0,0.4);
      }
      .helptip-head { display: flex; align-items: center; margin-bottom: 10px; }
      .helptip-head b { flex: 1; font-size: 14px; color: var(--ht-key); }
      .helptip-x {
        background: none; border: none; color: var(--ht-dim);
        font-size: 17px; line-height: 1; cursor: pointer; padding: 2px 4px;
      }
      .helptip-body { font-size: 13.5px; line-height: 1.75; word-break: keep-all; color: var(--ht-fg); }
      .helptip-body b { color: var(--ht-key); }
      .helptip-body a { color: var(--ht-key); }
      .helptip-body p { margin: 0 0 8px; }
      .helptip-body p:last-child { margin-bottom: 0; }
    `;
    document.head.appendChild(css);

    const ov = document.createElement("div");
    ov.className = "helptip-ov";
    ov.id = "helptip-ov";
    ov.innerHTML = `<div class="helptip-box">
      <div class="helptip-head"><b id="helptip-title">안내</b><button class="helptip-x" aria-label="닫기">✕</button></div>
      <div class="helptip-body" id="helptip-body"></div></div>`;
    ov.addEventListener("click", (e) => { if (e.target === ov) hide(); });
    ov.querySelector(".helptip-x").addEventListener("click", hide);
    document.body.appendChild(ov);
  }

  function show(html, title) {
    _build();
    document.getElementById("helptip-title").textContent = title || "안내";
    document.getElementById("helptip-body").innerHTML = html || "";
    document.getElementById("helptip-ov").classList.add("show");
  }
  function hide() {
    const ov = document.getElementById("helptip-ov");
    if (ov) ov.classList.remove("show");
  }

  // [?] 버튼을 모두 이어 준다. 나중에 그려진 화면에도 다시 부를 수 있다.
  function init(root) {
    _build();
    (root || document).querySelectorAll(".help-q[data-help]").forEach(btn => {
      if (btn.dataset.helpWired) return;
      btn.dataset.helpWired = "1";
      if (!btn.getAttribute("aria-label")) btn.setAttribute("aria-label", "도움말");
      if (!btn.textContent.trim()) btn.textContent = "?";
      btn.type = "button";
      const note = document.querySelector(btn.dataset.help);
      if (note) note.classList.add("help-note", "help-folded");
      btn.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        const n = document.querySelector(btn.dataset.help);
        show(n ? n.innerHTML : "", btn.dataset.helpTitle || "안내");
      });
    });
  }

  return { init, show, hide };
})();
