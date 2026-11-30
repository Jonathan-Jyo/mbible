// ============================================================================
// BackupUI — 백업/복원 UI를 각 앱 설정창에 한 줄로 심는 공용 위젯
// ----------------------------------------------------------------------------
// 같은 화면을 앱마다 손으로 만들지 않도록, 컨테이너 하나만 주면 안에
// [백업 만들기] [백업에서 복원] 과 옵션을 채워 준다.
//   BackupUI.mount(el, { scopes:["pray"], title:"매일기도 데이터" })
//   BackupUI.mount(el, { scopes: BackupCore.ALL_SCOPES, title:"전체 백업", all:true })
// ============================================================================
const BackupUI = (() => {

  function _fmtDate(ts) {
    const d = new Date(ts), p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  }

  // 복원 방식 고르기 — [합치기] [덮어쓰기] [그만두기] 를 이름 그대로. 돌려줌: "merge" | "overwrite" | null
  function chooseRestore(fileName, info) {
    injectCSS();
    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "bk-modal";
      ov.setAttribute("role", "dialog");
      ov.setAttribute("aria-modal", "true");
      const box = document.createElement("div");
      box.className = "bk-card";
      const head = document.createElement("div");
      head.className = "bk-mhead";
      head.textContent = "백업에서 복원";
      const desc = document.createElement("div");
      desc.className = "bk-mdesc";
      const nm = document.createElement("div"); nm.className = "bk-file"; nm.textContent = fileName;   // 파일 이름은 글로만(꾸밈 없이)
      const meta = document.createElement("div");
      meta.textContent = `${info.when}에 만든 ${info.what === "전체" ? "전체" : info.what} 백업입니다` +
        (info.heavy ? " (찬양 음원 포함)" : "");
      desc.append(nm, meta);
      const acts = document.createElement("div");
      acts.className = "bk-macts";
      const mk = (cls, title, sub, val) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "bk-mbtn " + cls; b.dataset.mode = val || "";
        const t = document.createElement("b"); t.textContent = title;
        const u = document.createElement("span"); u.textContent = sub;
        b.append(t, u);
        b.addEventListener("click", () => done(val));
        return b;
      };
      acts.append(
        mk("bk-merge", "합치기 (권장)", "지금 기록은 두고 백업 내용을 더합니다", "merge"),
        mk("bk-over", "덮어쓰기", "지금 기록을 지우고 백업 내용으로 바꿉니다", "overwrite"),
        mk("bk-stop", "그만두기", "아무것도 바꾸지 않습니다", null));
      box.append(head, desc, acts);
      ov.appendChild(box);
      const onKey = (e) => { if (e.key === "Escape") done(null); };
      function done(v) { document.removeEventListener("keydown", onKey); ov.remove(); resolve(v); }
      ov.addEventListener("click", (e) => { if (e.target === ov) done(null); });   // 바깥을 누르면 그만두기
      document.addEventListener("keydown", onKey);
      document.body.appendChild(ov);
      acts.querySelector(".bk-merge").focus();
    });
  }

  function mount(el, opts) {
    if (!el) return;
    const scopes = opts.scopes;
    const all = !!opts.all;
    const label = opts.title || "데이터";
    // 찬양 음원(mp3)이 포함될 수 있는 범위일 때만 음원 옵션을 보여 준다
    const canHeavy = scopes.includes("praise");
    const uid = "bk-" + Math.random().toString(36).slice(2, 7);

    el.innerHTML = `
      <div class="bk-box">
        <div class="bk-desc">${all
          ? "모든 앱의 데이터를 하나의 .zip 파일로 담습니다."
          : `${label}만 .zip 파일로 담습니다. 전체 백업은 첫화면 ⚙ 설정에 있습니다.`}</div>
        ${canHeavy ? `<label class="bk-opt"><input type="checkbox" id="${uid}-heavy"><span>찬양 음원(mp3) 파일도 함께 담기
          <span class="bk-hint">— 끄면 곡 목록만(작음), 켜면 음원까지(수백 MB일 수 있음)</span></span></label>` : ""}
        <div class="bk-row">
          <button class="bk-btn bk-go" id="${uid}-export">📤 백업 만들기</button>
          <button class="bk-btn" id="${uid}-import">📥 백업에서 복원</button>
        </div>
        <input type="file" id="${uid}-file" accept=".zip" hidden>
        <div class="bk-status" id="${uid}-status"></div>
      </div>`;

    const $ = (s) => el.querySelector(s);
    const status = $(`#${uid}-status`);
    const say = (m) => { status.textContent = m; };
    // **어디에 두었는지 반드시 말한다.** 예전에는 "완료" 만 알리고 자리를 안 알려
    // 주어, 만들어 놓고도 못 찾는 일이 있었다(제작자 지적 2026-08-30).
    // 문서 폴더를 못 찾겠다는 분을 위해 다른 앱으로 바로 보내는 길을 함께 둔다.
    const showSaved = (saved) => {
      const where = (saved && saved.label) || "다운로드 폴더";
      status.innerHTML = `✓ 백업 완료 — <b>${where}</b>에 두었습니다` +
        (saved && saved.filename ? `<span class="bk-file">${saved.filename}</span>` : "");
      const btn = document.createElement("button");
      btn.className = "bk-share"; btn.type = "button";
      btn.textContent = "다른 앱으로 보내기";
      btn.onclick = async () => {
        try {
          if (!(await BackupCore.shareBackup(saved)))
            alert(`이 기기에서는 바로 보내기가 안 됩니다.\n\n${where}에서 «${saved.filename}» 을 찾아 주세요.`);
        } catch (e) { if (e && e.name !== "AbortError") alert("보내지 못했습니다.\n\n" + (e.message || e)); }
      };
      status.appendChild(btn);
    };

    if (all) {
      const d = BackupCore.daysSinceBackup();
      const t = BackupCore.lastBackupAt();
      say(t ? `마지막 백업: ${_fmtDate(t)} (${d === 0 ? "오늘" : d + "일 전"})` : "아직 백업한 적이 없습니다");
    }

    $(`#${uid}-export`).addEventListener("click", async () => {
      if (!(await BackupCore.ensureJSZip())) { say("백업 도구를 불러오지 못했습니다"); return; }
      const heavy = canHeavy && $(`#${uid}-heavy`).checked;
      say("백업 만드는 중…" + (heavy ? " (음원 포함 — 시간이 걸립니다)" : ""));
      try {
        const zip = await BackupCore.create(scopes, { includeHeavy: heavy });
        const name = all ? `항상예수께로_전체백업_${BackupCore.dateStr()}.zip`
                         : `${label.replace(/\s+/g, "")}_백업_${BackupCore.dateStr()}.zip`;
        const saved = await BackupCore.download(zip, name);
        if (saved && saved.where === "cancel") { say("백업을 그만두었습니다"); return; }
        if (all) BackupCore.markBackedUp();   // 리마인더 기준은 '전체 백업'만
        // **어디에 두었는지 반드시 말한다.** 예전에는 "완료" 만 알리고 자리를 안
        // 알려 주어, 만들어 놓고도 못 찾는 일이 있었다(제작자 지적 2026-08-30).
        showSaved(saved);
      } catch (e) { say("백업 실패: " + e.message); }
    });

    $(`#${uid}-import`).addEventListener("click", () => $(`#${uid}-file`).click());
    $(`#${uid}-file`).addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (!(await BackupCore.ensureJSZip())) { say("복원 도구를 불러오지 못했습니다"); return; }
      let info;
      try { info = await BackupCore.peek(file); }
      catch (e) { say("복원할 수 없습니다: " + e.message); return; }
      // 단추마다 하는 일을 그대로 적는다(v5.38.0) — 예전 창은 [확인]=덮어쓰기 · [취소]=합치기라 잘못 누르기 쉬웠고,
      // 그만둘 길이 없었다(2026-11-30 대표). 덮어쓰기만 한 번 더 묻는다
      const mode = await chooseRestore(file.name, info);
      if (!mode) { say("복원을 그만두었습니다"); return; }
      if (mode === "overwrite" && !confirm(
        `정말 덮어쓸까요?\n\n지금 기기의 ${info.what} 기록을 지우고 ${info.when} 백업으로 바꿉니다.\n` +
        "지금 기기에만 있는 내용은 사라지고, 되돌릴 수 없습니다.\n\n[확인] 덮어쓰기  ·  [취소] 그만두기")) {
        say("복원을 그만두었습니다"); return;
      }
      say("복원 중…");
      try {
        await BackupCore.restore(file, { mode });
        say(`✓ ${info.whenShort} 백업(${info.what})을 ${mode === "overwrite" ? "덮어썼습니다" : "합쳤습니다"} — 곧 화면을 새로 불러옵니다`);
        setTimeout(() => location.reload(), 2500);   // 무엇을 넣었는지 읽을 틈
      } catch (e) { say("복원 실패: " + e.message); }
    });
  }

  // 공용 스타일 — 각 앱 CSS를 건드리지 않도록 한 번만 주입
  function injectCSS() {
    if (document.getElementById("bk-css")) return;
    const s = document.createElement("style");
    s.id = "bk-css";
    s.textContent =
      ".bk-box{font-size:13px}" +
      ".bk-desc{color:var(--dim,var(--text-dim,#8b90a8));line-height:1.6;margin-bottom:8px}" +
      // 체크박스와 글이 한 줄에서 시작하도록 (허브 설정처럼 input이 100% 폭인
      // 화면에서도 어긋나지 않게 width를 명시)
      ".bk-opt{display:flex;align-items:flex-start;gap:7px;margin:6px 0 10px;cursor:pointer;line-height:1.5}" +
      // 각 페이지의 폼 CSS(예: 허브의 "#hub-set input{width:100%}")가 우선순위로
      // 이겨서 체크박스가 한 줄을 통째로 차지하던 문제 — 여기서만 확실히 눌러 둔다
      ".bk-opt input{width:16px!important;height:16px!important;flex:0 0 auto;margin:2px 0 0!important;padding:0!important}" +
      ".bk-opt>span{flex:1}" +
      ".bk-hint{color:var(--dim,var(--text-dim,#8b90a8));font-size:11.5px}" +
      ".bk-row{display:flex;gap:8px}" +
      ".bk-btn{flex:1;padding:10px 0;border-radius:10px;cursor:pointer;font-size:13px;font-weight:700;" +
      "background:var(--surface,var(--card,rgba(127,127,127,.12)));color:var(--text,#e8e9f0);" +
      "border:1px solid var(--line,rgba(127,127,127,.25));font-family:inherit}" +
      ".bk-btn.bk-go{background:var(--gold,#c9a84c);color:#1c1608;border-color:transparent}" +
      ".bk-status{margin-top:8px;font-size:12px;color:var(--dim,var(--text-dim,#8b90a8));line-height:1.5}" +
      /* 백업이 어디에 떨어졌는지 — 파일 이름은 줄을 바꿔 또렷이 */
      ".bk-file{display:block;margin-top:3px;font-size:11.5px;word-break:break-all;color:var(--text,#e8e8ef)}" +
      ".bk-share{display:inline-block;margin-top:7px;padding:6px 11px;font:inherit;font-size:12px;cursor:pointer;" +
      "border:1px solid var(--line,#333);border-radius:8px;background:var(--card,#1b1b24);color:var(--text,#e8e8ef)}" +
      /* 복원 방식 고르기 창(v5.38.0) — 단추 이름이 곧 하는 일 */
      /* 소형폰 판(WebView 74)도 알아듣게 inset·flex gap 대신 top/left·margin */
      ".bk-modal{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}" +
      ".bk-card{width:100%;max-width:380px;background:var(--bg,var(--surface,#1b1b24));color:var(--text,#e8e8ef);" +
      "border:1px solid var(--line,rgba(127,127,127,.3));border-radius:14px;padding:16px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:13px}" +
      ".bk-mhead{font-size:15px;font-weight:800;margin-bottom:8px}" +
      ".bk-mdesc{color:var(--dim,var(--text-dim,#8b90a8));line-height:1.55;margin-bottom:12px}" +
      ".bk-mdesc .bk-file{margin:0 0 3px}" +
      ".bk-macts{display:flex;flex-direction:column}.bk-macts>.bk-mbtn+.bk-mbtn{margin-top:8px}" +
      ".bk-mbtn{display:block;width:100%;padding:10px 12px;border-radius:10px;cursor:pointer;" +
      "font:inherit;text-align:left;background:var(--surface,var(--card,rgba(127,127,127,.12)));color:var(--text,#e8e9f0);border:1px solid var(--line,rgba(127,127,127,.25))}" +
      ".bk-mbtn b{display:block;font-size:14px}.bk-mbtn span{display:block;margin-top:2px;font-size:12px;opacity:.8}" +
      ".bk-mbtn.bk-merge{background:var(--gold,#c9a84c);color:#1c1608;border-color:transparent}" +
      ".bk-mbtn.bk-over{border-color:#d9534f;color:#d9534f}" +
      ".bk-mbtn:focus-visible{outline:2px solid var(--gold,#c9a84c);outline-offset:2px}";
    document.head.appendChild(s);
  }

  return { mount, injectCSS, chooseRestore };
})();
