"use strict";
// ─────────────────────────────────────────────────────────────────────
// Tojesus — 자료 폴더 tojesus/ 의 재등록 · 압축 넣기 (안드로이드 앱)
//
// 설계: docs/tojesus-자료폴더-설계.md
// 폴더를 다루는 손발은 안드로이드 부품(TojesusFolder), 구역·행선지 규칙은 DatasetImport,
// 여기는 둘을 이어 흐름을 이끌고 첫화면 설정에 카드를 그린다.
//
//   재등록 — 연결 확인 → 빠진 구역 폴더 만들기 → 훑기 → 구역마다
//            자료(bethlehem·e_books)는 앱 안으로(새것만) · 찬미가(mr_hymnal)는 음원 폴더로 연결 ·
//            찬양(praise)은 새 곡을 세어 매일찬양에서 담게 · 오디오는 세어 둔다 · _inbox 의 압축은 풀지 묻는다
//   압축 넣기 — 목차만 읽어 행선지를 정해 보이고 → 안드로이드가 흘려 풀고 → 원본을 지울지 묻고 → 재등록
// ─────────────────────────────────────────────────────────────────────
const Tojesus = (() => {
  const plugin = () => {
    const C = window.Capacitor;
    return (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.TojesusFolder) || null;
  };
  const tree = () => (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.HymnTree) || null;
  const SUMMARY_KEY = "bible-tojesus-summary";
  const PRAISE_DONE_KEY = "bible-praise-tojesus-done";
  const PART_STALE_MS = 10 * 60 * 1000;   // 모으기의 임시 파일 — 이만큼 그대로면 잘린 것으로 보고 치운다   // 매일찬양이 tojesus/praise 에서 담은 곡(경로)
  const CHUNK = 1024 * 1024;
  const D = () => DatasetImport;
  const isAudio = (p) => D().AUDIO_EXT.test(p);
  const leafOf = (p) => String(p).split("/").pop();

  const available = () => !!plugin();
  const status = async () => (plugin() ? plugin().status() : { linked: false });
  function summary() { try { return JSON.parse(localStorage.getItem(SUMMARY_KEY) || "null"); } catch (e) { return null; } }
  // 경로를 견줄 때는 대소문자·자모 꼴을 가리지 않는다(v5.42.0, 대표 피드백 4) — 「Praise/앨범」과 「praise/앨범」은 같은 자리
  const pathKey = (p) => String(p || "").normalize("NFC").toLowerCase();
  function praiseDone() { try { return new Set(JSON.parse(localStorage.getItem(PRAISE_DONE_KEY) || "[]").map(pathKey)); } catch (e) { return new Set(); } }

  // 연결이 없거나 끊겼으면 — 먼저 「모든 파일 접근」으로 알아서 찾고(기본), 안 되면 폴더를 고르게 한다 (설계 11항)
  async function ensureLinked() {
    let st = await status();
    if (st.linked && st.ok) return st;
    const auto = await linkAuto(st);
    if (auto === "cancel") return null;
    if (auto) return auto;
    return pickFolder(st);
  }

  // 자동 찾기 — 연결되면 상태를, 사람이 폴더 고르기를 바라면 null, 그만두면 "cancel"
  async function linkAuto(st) {
    const P = plugin();
    if (!P.requestAllFiles) return null;                 // 옛 앱
    let acc = await P.allFilesStatus().catch(() => ({ granted: false }));
    if (!acc.granted) {
      const ask = (st && st.linked ? "tojesus 폴더에 닿지 않습니다(SD카드가 빠졌거나 권한이 거둬졌습니다).\n\n" : "") +
        "자료 폴더 tojesus 를 앱이 알아서 찾게 할까요?\n\n" +
        "· [확인] — 설정 창에서 「모든 파일 접근 허용」 스위치를 켜고 돌아오세요. 내장 저장소·SD카드 맨 위의 tojesus 를 찾아 연결합니다\n" +
        "· [취소] — 폴더를 직접 한 번 고릅니다";
      if (!confirm(ask)) return null;
      acc = await P.requestAllFiles().catch(() => ({ granted: false }));
      if (!acc.granted) { alert("허락하지 않으셨습니다 — 폴더를 직접 고르겠습니다."); return null; }
    }
    let r = await P.findDefault({}).catch(() => null);
    if (r && !r.found) {
      if (!confirm("내장 저장소와 SD카드 맨 위에 tojesus 폴더가 없습니다.\n\n[확인] 내장 저장소 맨 위에 새로 만듭니다\n[취소] 다른 곳의 폴더를 직접 고릅니다")) return null;
      r = await P.findDefault({ create: true }).catch((e) => { alert((e && e.message) || String(e)); return null; });
    }
    return r && r.ok ? r : null;
  }

  async function pickFolder(st) {
    const msg = st.linked
      ? "tojesus 폴더에 닿지 않습니다(SD카드가 빠졌거나 권한이 거둬졌습니다).\n\n폴더를 다시 골라 주세요."
      : "자료 폴더 tojesus 를 한 번 골라 주세요.\n\n" +
        "· 휴대폰 저장공간이나 SD카드의 맨 위에서 「새 폴더 → tojesus」를 만들어 고르세요\n" +
        "· 이미 있으면 그 폴더를 고르시면 됩니다\n" +
        "· 그 위 폴더를 고르면 안에 tojesus 를 찾거나 만듭니다\n\n" +
        "한 번 고르면 다시 묻지 않습니다. 앱을 지워도 폴더는 남습니다.";
    if (!confirm(msg)) return null;
    const r = await plugin().pick();
    if (!r || !r.ok) return null;
    st = await status();
    return st.ok ? st : null;
  }

  // tojesus 안의 파일 하나를 조각으로 받아 File 로 — 자료를 앱 안으로 옮길 때
  // tojesus 안 파일의 주소 — 앱이 조각(Range)으로 읽어 준다(안드로이드 TojesusMedia · 맥 app:// · 말씀듣기와 같은 길)
  const tjUrl = (rel) => "/_tojesus_/" + String(rel).split("/").map(encodeURIComponent).join("/");
  // name — 앱 안에 들일 이름(e_books/KR/DA.wdb → ko_DA.wdb, v6.14.0). 없으면 파일 이름 그대로
  async function readAsFile(rel, mtime, name) {
    const P = plugin();
    const o = await P.openRead({ rel });
    const parts = [];
    try {
      for (;;) {
        const r = await P.readNext({ handle: o.handle, length: CHUNK });
        if (r.data) {
          const raw = atob(r.data), u8 = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
          parts.push(new Blob([u8]));
        }
        if (r.eof) break;
      }
    } catch (e) {
      P.closeRead({ handle: o.handle }).catch(() => {});
      throw e;
    }
    return new File(parts, name || leafOf(rel), { lastModified: mtime || 0 });
  }

  // 책(예언의신·참고도서)에 칠한 형광펜 — 성경읽기가 쓰는 열쇠(reader.html LS_EGWHL · LS_HLTIME)
  //   bible-reader-egwhl { "egw:ko_DA": { 쪽: { 문단: {낱말: 색} } } } · bible-reader-hl-times { "egw|egw:ko_DA|쪽|문단": … }
  const LS_BOOK_HL = "bible-reader-egwhl", LS_HL_TIME = "bible-reader-hl-times";
  function bookHl() { try { return JSON.parse(localStorage.getItem(LS_BOOK_HL) || "{}") || {}; } catch (e) { return {}; } }
  function hlCount(id) {
    const pages = bookHl()[id] || {};
    return Object.values(pages).reduce((a, paras) => a + Object.keys(paras || {}).length, 0);
  }
  function dropHl(id) {
    const all = bookHl();
    if (all[id]) { delete all[id]; try { localStorage.setItem(LS_BOOK_HL, JSON.stringify(all)); } catch (e) {} }
    try {
      const t = JSON.parse(localStorage.getItem(LS_HL_TIME) || "{}") || {};
      let changed = false;
      for (const k of Object.keys(t)) if (k.startsWith(`egw|${id}|`)) { delete t[k]; changed = true; }
      if (changed) localStorage.setItem(LS_HL_TIME, JSON.stringify(t));
    } catch (e) { /* 시각 기록은 없어도 된다 */ }
  }

  function marker() {
    const V = window.APP_VERSION || {};
    return JSON.stringify({
      tojesus: 1, by: "항상 예수께로 " + (V.name || ""), made: new Date().toISOString().slice(0, 10),
      areas: D().AREAS.map(a => ({ dir: a.key, what: a.label, how: a.note })),
      rule: "Gospel_Harmony/EGW/tojesus-데이터셋-설계.md 덧붙임 5"
    }, null, 2);
  }

  // 매일찬양에 tj(tojesus/praise 그 자리)로 담은 곡 중 원본이 없어진 것을 세고 🚫 를 맞춘다(v5.30.0).
  // 다시 넣은 곡은 🚫 를 거둔다. 훑기가 잘렸으면(sc.cut) 부르지 않는다 — 멀쩡한 곡을 🚫 로 만들지 않게
  //   경로는 대소문자를 가리지 않는다(v5.42.0). 돌려줌: 원본이 없어진 tj 곡 수
  function praiseGone(have) {
    if (typeof PraiseStore === "undefined") return 0;
    let gone = 0, changed = false;
    const arr = PraiseStore.items().map(it => {
      const s = PraiseStore.srcOf(it);
      if (s.at !== "tj") return it;
      const real = have.has(pathKey(s.path));
      if (!real) gone++;
      if (!!it.hasAudio === real) return it;
      changed = true;
      return Object.assign({}, it, { hasAudio: real });
    });
    if (changed) PraiseStore.saveItems(arr);
    return gone;
  }

  // 앱 안(app)·고른 폴더(link) 곡의 🚫 도 이 기기에 맞춘다(v5.42.1, 대표 피드백 — 태블릿2).
  //   다른 기기 백업에서 온 곡은 음원(mp3)이 백업에 없거나, 그 기기에서 고른 폴더를 가리켜 이 기기에는 없다.
  //   5.42.0 은 tj 곡만 보아 이런 🚫 가 목록에 남았다. 확인하지 못하면(null·모름) 표시를 그대로 둔다
  async function syncOtherPraise() {
    try { if (typeof PraiseAudio !== "undefined" && PraiseAudio.reconcile) await PraiseAudio.reconcile(); }
    catch (e) { console.warn("[재등록] 앱 안 찬양 음원을 확인하지 못했습니다", e); }
    try { if (typeof PraiseSrc !== "undefined" && PraiseSrc.check) await PraiseSrc.check(); }
    catch (e) { console.warn("[재등록] 고른 폴더의 찬양 원본을 확인하지 못했습니다", e); }
  }

  // 들을 수 없는 곡(🚫 — 음원 없음, 유튜브 링크도 없음)을 고른다(v5.42.1)
  //   twinIds: 같은 제목의 들을 수 있는 곡이 따로 있는 것(다른 기기 백업을 합치며 생긴 두 벌)
  //   goneIds: 그 밖의 들을 수 없는 곡 — tj 곡은 이 기기 praise 칸에 곡이 있을 때만(tjSure).
  //            칸이 비었으면 SD카드가 빠졌을 수 있다 — 그때 tj 곡을 지우면 안 된다
  //   gone: 🚫 곡 수(보고용)
  function deadPraise(tjSure) {
    const out = { gone: 0, goneIds: [], twinIds: [] };
    if (typeof PraiseStore === "undefined") return out;
    const arr = PraiseStore.items();
    const titleKey = (it) => String(it.title || "").normalize("NFC").trim().toLowerCase();
    const hasYt = (it) => !!(PraiseStore.youtubeId && PraiseStore.youtubeId(it.youtube));
    const dead = arr.filter(it => !it.hasAudio && !hasYt(it));
    const playable = new Set(arr.filter(it => it.hasAudio).map(titleKey));
    out.gone = dead.length;
    dead.forEach(it => {
      if (titleKey(it) && playable.has(titleKey(it))) out.twinIds.push(it.id);
      else if (PraiseStore.srcOf(it).at !== "tj" || tjSure) out.goneIds.push(it.id);
    });
    return out;
  }

  // ── 재등록 ─────────────────────────────────────────────────────────
  // ── 제자리로 옮기기(A1, v6.5.0 대표 요청) ─────────────────────────────
  //   e_books 안 옛 칸(egw/·ref/)의 책과 구역 폴더 밖 자료 파일을 한 번 묻고 제자리로 옮긴다. 옮기기만 하고 파일 이름은 그대로(대표 결정).
  //   「그대로 두기」를 고르면 그 파일들은 다시 묻지 않는다 — 새로 생긴 파일만 묻는다(bible-tj-tidy-skip).
  //   자리에 같은 이름이 이미 있으면 덮어쓰지 않고 남긴다. 앱 안 이름은 그대로라 형광펜·기록이 이어진다(bookFileName)
  const TIDY_SKIP_KEY = "bible-tj-tidy-skip";
  function tidySkip() { try { return JSON.parse(localStorage.getItem(TIDY_SKIP_KEY) || "[]") || []; } catch (e) { return []; } }
  function addTidySkip(paths) {
    const all = new Set(tidySkip()); paths.forEach(p => all.add(p));
    try { localStorage.setItem(TIDY_SKIP_KEY, JSON.stringify([...all].slice(-500))); } catch (e) {}
  }
  async function tidyUp(P, sc, say) {
    const out = { moved: 0, kept: [], failed: [], declined: 0 };
    if (!P.moveFile || !D().tidyPlan) return out;
    const plan = D().tidyPlan(sc.files || [], tidySkip());
    if (!plan.length) return out;
    const dirOf = (p) => p.split("/").slice(0, -1).join("/") + "/";
    const lines = plan.slice(0, 8).map(x => `· ${x.from}\n    → ${dirOf(x.to)}`).join("\n") + (plan.length > 8 ? `\n… 외 ${plan.length - 8}개` : "");
    if (!confirm(`제자리가 아닌 곳에 둔 자료 파일이 ${plan.length}개 있습니다:\n\n${lines}\n\n제자리로 옮길까요? 이름은 그대로이고, 형광펜·기록도 그대로 이어집니다.\n\n[취소]를 누르면 그대로 두고, 이 파일들은 다시 묻지 않습니다(지금처럼 읽습니다).`)) {
      addTidySkip(plan.map(x => x.from)); out.declined = plan.length;
      return out;
    }
    let i = 0;
    for (const x of plan) {
      i++; say(`제자리로 옮기는 중… ${i}/${plan.length} — ${leafOf(x.from)}`);
      try {
        const r = await P.moveFile({ from: x.from, to: x.to });
        if (r && r.ok) out.moved++;
        else if (r && r.why === "exists") out.kept.push(x.from);
        else if (!(r && r.why === "missing")) out.failed.push(`${x.from} — ${(r && r.why) || "옮기지 못함"}`);
      } catch (e) {
        out.failed.push(`${x.from} — ${(e && e.message) || e}`);
        if (e && e.code === "READ_ONLY") break;                        // 이 기기에서는 SD카드에 쓸 수 없다 — 나머지도 같다
      }
    }
    if (out.kept.length) addTidySkip(out.kept);                         // 자리에 같은 이름이 있는 것은 다시 묻지 않는다
    return out;
  }

  // ── 옛 이름 폴더 → 새 이름(v6.14.0 대표 결정) ─────────────────────────
  //   audiobible → a_bible · ebooks·egwbooks → e_books · audioegw → a_books · audiosermon → a_sermon · sdahymnal → mr_hymnal.
  //   한 번 묻고 폴더째 이름을 바꾼다(빠르다). 새 이름에 이미 파일이 있으면 파일마다 옮기고 옛 폴더는 비면 치운다.
  //   「그대로 두기」를 고르면 다시 묻지 않는다 — 옛 이름도 계속 읽는다. 들은 자리·이어 듣기 기록도 새 이름으로 옮긴다
  const RENAME_SKIP_KEY = "bible-tj-rename-skip";
  async function renameAreas(P, sc, say) {
    const out = { renamed: [], whole: [], moved: 0, kept: [], failed: [], declined: false };
    if (!P.renameDir || !D().renamePlan) return out;
    const plan = D().renamePlan(sc.files || []);
    if (!plan.length) return out;
    // 「그대로 두기」를 고른(또는 이 기기에서 바꿀 수 없던) 옛 폴더 묶음 — 같은 묶음이면 다시 묻지 않는다. 옛 폴더가 새로 생기면 묻는다
    const sig = plan.map(x => x.from.toLowerCase()).sort().join(",");
    const remember = () => { try { localStorage.setItem(RENAME_SKIP_KEY, sig); } catch (e) { /* 다음에 또 묻는다 */ } };
    let skipped = "";
    try { skipped = localStorage.getItem(RENAME_SKIP_KEY) || ""; } catch (e) { /* 묻는다 */ }
    if (skipped && (skipped === "1" || sig.split(",").every(x => skipped.split(",").includes(x)))) { out.declined = true; return out; }
    const lines = plan.map(x => `· ${x.from}/ → ${x.to}/  (파일 ${x.files}개)`).join("\n");
    if (!confirm(`tojesus 폴더 이름이 새 약속으로 바뀌었습니다(v6.14.0):\n\n${lines}\n\n지금 바꿀까요? 파일은 그대로이고, 들은 자리·형광펜·기록도 이어집니다.\n\n[취소]를 누르면 옛 이름 그대로 두고 다시 묻지 않습니다(지금처럼 읽습니다).`)) {
      remember();
      out.declined = true;
      return out;
    }
    for (const x of plan) {
      say(`폴더 이름을 바꾸는 중… ${x.from} → ${x.to}`);
      let r;
      try { r = await P.renameDir({ from: x.from, to: x.to }); }
      catch (e) {
        out.failed.push(`${x.from} — ${(e && e.message) || e}`);
        if (e && e.code === "READ_ONLY") { remember(); break; }       // 이 기기(안드로이드 10 이하 SD카드)에서는 바꿀 수 없다 — 다시 묻지 않는다
        continue;
      }
      if (r && r.ok) { out.renamed.push(x); out.whole.push(x.from); continue; }
      if (!(r && r.why === "exists")) { out.failed.push(`${x.from} — ${(r && r.why) || "바꾸지 못함"}`); continue; }
      // 새 이름 폴더에 이미 파일이 있다 — 파일마다 옮긴다(같은 이름이 있으면 남긴다)
      const files = (sc.files || []).filter(f => f.path.split("/")[0] === x.from);
      const before = out.kept.length + out.failed.length;
      let i = 0;
      for (const f of files) {
        i++; say(`${x.from} → ${x.to} 옮기는 중… ${i}/${files.length}`);
        const to = x.to + f.path.slice(x.from.length);
        try {
          const m = await P.moveFile({ from: f.path, to });
          if (m && m.ok) out.moved++;
          else if (m && m.why === "exists") out.kept.push(f.path);
          else if (!(m && m.why === "missing")) out.failed.push(`${f.path} — ${(m && m.why) || "옮기지 못함"}`);
        } catch (e) { out.failed.push(`${f.path} — ${(e && e.message) || e}`); }
      }
      out.renamed.push(x);
      if (out.kept.length + out.failed.length === before) out.whole.push(x.from);   // 모두 옮겨졌다 — 기록도 새 이름으로
    }
    // 파일 없이 남은 옛 이름 폴더(빈 칸만 있던 것 포함)는 치운다 — 파일이 든 것은 지우지 않는다
    if (P.dropEmptyDir) for (const old of D().LEGACY_KEYS) await P.dropEmptyDir({ rel: old }).catch(() => {});
    // 이어 듣기·재생 기록의 경로도 새 이름으로 — 다 옮겨진 폴더만(일부가 남은 폴더의 기록은 그대로, 검토 M5)
    if (out.whole.length && typeof TjAreas !== "undefined") TjAreas.migrateSaved(null, null, out.whole);
    return out;
  }

  async function reregister(say) {
    say = say || (() => {});
    let st = await ensureLinked();
    if (!st) return null;
    const P = plugin();
    say("tojesus 폴더를 훑는 중…");
    let sc = await P.scan();
    // 알아서 찾은 tojesus 가 비어 있으면 다른 저장소(SD카드 등)의 자료 든 tojesus 를 다시 찾는다(v5.42.0, 대표 피드백 3).
    //   예전에는 처음 잡은 내장 tojesus 에 빈 구역 폴더만 만들고 그대로 썼다
    const hasData = (x) => (x.files || []).some(f => f.path.includes("/"));
    if (!hasData(sc) && st.way === "auto" && P.findDefault) {
      const again = await P.findDefault({}).catch(() => null);
      if (again && again.found && again.path !== st.path) {
        const st2 = await status();
        if (st2.ok) { st = st2; sc = await P.scan(); }
      }
    }
    const renamed = await renameAreas(P, sc, say);                      // 옛 이름 폴더 → 새 이름(v6.14.0) — 빈 새 폴더를 만들기 전에
    if (renamed.renamed.length) sc = await P.scan();
    say("구역 폴더를 맞추는 중…");
    await P.ensureDirs({ names: D().DIR_KEYS || D().AREA_KEYS, marker: marker() });   // 새 이름만 만든다(옛 이름은 읽기만)
    const tidy = await tidyUp(P, sc, say);                              // e_books 안 옛 칸·구역 밖 자료 → 제자리(A1, v6.5.0 · v6.14.0)
    if (tidy.moved) {
      if (P.dropEmptyDir) for (const d of ["e_books/egw", "e_books/ref"]) await P.dropEmptyDir({ rel: d }).catch(() => {});
      sc = await P.scan();                                              // 옮긴 자리로 다시 훑는다
    }
    const by = {};
    D().AREA_KEYS.forEach(k => { by[k] = []; });
    const stray = [];
    // 구역 폴더 밖에 둔 것(v5.47.0) — tojesus 에 다 넣기만 해도 쓰게. 자료 파일은 확장자로 알아 들이고,
    //   압축은 받은 압축처럼 풀지 묻고(풀면 제자리로 나뉜다), 음원은 어느 구역인지 알 수 없어 알리기만 한다
    const loose = { db: [], zip: [], audio: [] };
    const broken = new Map();                      // 이름이 깨진 폴더(A3, v6.6.0) → 그 안 파일 수 — 들이지도 담지도 않고 알리기만
    for (const f of sc.files || []) {
      const bp = D().brokenPath ? D().brokenPath(f.path) : null;
      if (bp) { broken.set(bp, (broken.get(bp) || 0) + 1); continue; }
      const seg = f.path.split("/");
      const area = D().areaOf(seg[0]);             // 「Bethlehem」「PRAISE」도 그 구역(v5.42.0) · 옛 이름(audiobible…)은 새 구역으로(v6.14.0)
      if (seg.length >= 2 && by[area]) { by[area].push(f); continue; }
      const k = D().looseKind ? D().looseKind(f.path) : (/\.(md|txt|json)$/i.test(f.path) && seg.length === 1 ? null : "other");
      if (k && loose[k]) loose[k].push(f);
      else if (k) stray.push(f.path);              // 맨 위 안내(00_읽어주세요.md)·표지(tojesus.json)는 말하지 않는다
    }
    const rep = { at: Date.now(), where: st.where, path: st.path, way: st.way, cut: !!sc.cut, stray, tidy, renamed,
      broken: [...broken].map(([path, n]) => ({ path, n })),
      db: { added: 0, same: 0, failed: [], gone: [], epubs: 0, pdfs: 0, scans: [] }, packs: 0, hymn: null, praise: {}, audio: {}, inbox: [], quota: false };

    // ① 자료 → 앱 안으로(새것만). 날짜로 먼저 견주어 같은 것은 읽지도 않는다
    // 소형폰 판(mini)은 이 단계를 건너뛴다 — 성경·찬미가 자료를 쓰지 않고, 들일 때 파일 전체를 읽는다(v4.34.0)
    // 책(화잇저서·참고도서)은 e_books/ 와 옛 ebooks/·egwbooks/ 를 함께 읽는다(by.e_books 에 모인다). 앱 안 이름은 폴더에서 정한다(bookFileName)
    const dbFiles = (window.MINI_EDITION ? [] : [...(by.bethlehem || []), ...(by.e_books || []), ...loose.db].filter(f => D().DB_EXT.test(f.path)))
      .map(f => Object.assign({}, f, { name: D().bookFileName ? D().bookFileName(f.path) : leafOf(f.path) }));
    rep.legacyDirs = renamed.declined ? D().renamePlan(sc.files || []) : [];   // 그대로 두기로 고른 옛 이름 폴더
    rep.loose = { db: window.MINI_EDITION ? 0 : loose.db.length, audio: loose.audio.map(f => f.path) };
    let i = 0;
    for (const f of dbFiles) {
      i++;
      const leaf = f.name;
      if (await D().isUpToDate(leaf, f.mtime)) { rep.db.same++; continue; }
      say(`자료를 들이는 중… ${i}/${dbFiles.length} — ${leaf}`);
      try {
        // PDF 는 통째로 읽지 않고 주소로 — pdf.js 가 글자 조각만 읽어 큰 스캔 PDF 의 그림은 건너뛴다(v5.47.0)
        const r = /\.pdf$/i.test(leaf)
          ? await D().storePdf({ url: tjUrl(f.path) }, leaf.replace(/\.pdf$/i, ""), f.mtime,
              (p, n) => say(`PDF 를 읽는 중… ${i}/${dbFiles.length} — ${leaf} (${p}/${n}쪽)`))
          : await D().storeDb(await readAsFile(f.path, f.mtime, f.name));
        if (r.scan) { rep.db.scans.push(leaf + (r.ocr ? " — 스캔에 기계로 읽은 글자층" : " — 글자 없음")); continue; }
        if (r.ok) { rep.db.added++; if (/\.epub$/i.test(leaf)) rep.db.epubs++; if (/\.pdf$/i.test(leaf)) rep.db.pdfs++; }
        else if (r.older) rep.db.same++;
        else rep.db.failed.push(`${leaf} — ${r.error || "모르는 형식"}`);
      } catch (e) {
        const m = String((e && (e.name + " " + e.message)) || e);
        if (/quota|exceeded|space/i.test(m)) rep.quota = true;
        rep.db.failed.push(`${leaf} — ${(e && e.message) || e}`);
      }
    }
    // ①-2 폴더에서 사라진 자료 — 앱 안에만 남은 것을 고른다(뺄지는 다 끝난 뒤 묻는다, v5.44.1).
    //   폴더에 자료 파일이 하나도 없으면 고르지 않는다 — SD카드가 빠졌거나 다른 tojesus 를 잡은 것일 수 있다(찬양 🚫 과 같은 조심)
    if (!window.MINI_EDITION && !sc.cut && dbFiles.length && typeof BdbStore !== "undefined") {
      try {
        const appList = BdbStore.verify ? await BdbStore.verify() : await BdbStore.list();
        rep.db.gone = D().goneDatasets(appList.map(x => x.id), dbFiles.map(f => f.name));
        // 이 기기에 없는 책에 칠한 형광펜(다른 기기의 백업에서 온 것) — 함께 지울지 묻는다(v5.46.0 대표 결정)
        const have = new Set(appList.map(x => x.id).filter(id => !rep.db.gone.includes(id)));
        rep.db.hlOrphans = Object.keys(bookHl()).filter(id => !have.has(id) && !rep.db.gone.includes(id));
      } catch (e) { console.warn("[재등록] 사라진 자료를 고르지 못했습니다", e); }
    }
    // ② 찬미가 — 주소록은 앱 안으로, 음원은 폴더째 연결
    for (const f of by.mr_hymnal.filter(x => /\.json$/i.test(x.path))) {
      try { const r = await D().addPack(await readAsFile(f.path, f.mtime)); if (r.ok) rep.packs++; } catch (e) { /* 주소록이 아닌 json */ }
    }
    const hymnAudio = by.mr_hymnal.filter(x => isAudio(x.path));
    // 음원이 든 실제 폴더(이름을 아직 안 바꿨으면 옛 sdahymnal) — 둘 다 있으면 곡이 많은 쪽(검토 M7)
    const hymnDir = (() => {
      const n = {};
      hymnAudio.forEach(x => { const d = x.path.split("/")[0]; n[d] = (n[d] || 0) + 1; });
      return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || "mr_hymnal";
    })();
    const T = tree();
    const had = T && T.saved ? await T.saved({}).catch(() => ({ ok: false })) : { ok: false };
    // 사람이 직접 고른 찬미가 폴더가 따로 있으면 묻고 바꾼다(SD카드의 7GB 폴더 등을 몰래 갈아치우지 않는다)
    const takeOver = hymnAudio.length && T && T.adopt && (!had.ok || had.tojesus ||
      confirm(`찬미가 음원 폴더를 tojesus/${hymnDir} 로 바꿀까요?\n\n지금은 「${had.name || "고른 폴더"}」를 쓰고 있습니다.\n[취소]를 누르면 지금 폴더를 그대로 씁니다.`));
    if (!hymnAudio.length && had.ok && had.tojesus && had.uri !== st.tree && T.forget) {
      await T.forget({}).catch(() => {});   // 예전 tojesus 자리의 찬미가 칸 — 연결을 옮겼으니 놓는다
    }
    if (!hymnAudio.length && !had.ok && typeof HymnFolder !== "undefined" && HymnFolder.isLinked()) {
      HymnFolder.clear();          // 이 기기에 없는 음원 목록 — 다른 기기 백업에서 따라온 것(v5.42.0, 대표 피드백 2·3)
      rep.hymnCleared = true;
    }
    if (takeOver) {
      say("찬미가 음원 폴더를 연결하는 중…");
      try {
        await T.adopt({ slot: "hymn", uri: st.tree, root: st.root, sub: hymnDir });
        if (typeof HymnFolder !== "undefined") {
          await HymnFolder.scan();
          rep.hymn = { mr: HymnFolder.count("mr"), song: HymnFolder.count("song"), files: hymnAudio.length };
        } else rep.hymn = { files: hymnAudio.length };
      } catch (e) { rep.hymn = { files: hymnAudio.length, error: (e && e.message) || String(e) }; }
    }
    // ③-0 매일찬양 [모으기] 도중 앱이 꺼져 남은 임시 파일(….praise-part)을 치운다(v5.31.1).
    //   곡은 임시 이름으로 쓰고 다 쓴 뒤에만 진짜 이름이 되므로, 남은 임시 파일은 잘린 것이다.
    //   지금 쓰고 있는 것을 건드리지 않게 10분 넘게 그대로인 것만
    rep.praiseParts = 0;
    for (const f of by.praise.filter(x => /\.praise-part$/.test(x.path) && Date.now() - (x.mtime || 0) > PART_STALE_MS)) {
      try { if ((await P.praiseDropPart({ rel: f.path })).ok) rep.praiseParts++; }
      catch (e) { console.warn("[재등록] 남은 임시 파일을 치우지 못했습니다", f.path, e); }
    }
    // ③-1 기록 첨부의 예전 자리(문서/항상예수께로)에 남은 파일을 tojesus/attach 로 옮긴다(v5.33.0)
    if (P.attachMigrate && st.writable && !window.DESKTOP_EDITION) {   // 맥 판에는 옛 첨부 자리가 없다
      try {
        const m = await P.attachMigrate();
        if (m && !m.none) rep.attach = m;
      } catch (e) { console.warn("[재등록] 옛 첨부 폴더를 옮기지 못했습니다", e); }
    }
    // ③ 찬양 — 새 곡만 센다. 담기는 매일찬양의 담기 화면(분류·채널·태그 확인)에서
    const praiseAudio = by.praise.filter(x => isAudio(x.path));
    const done = praiseDone();
    rep.praise = {
      total: praiseAudio.length,
      albums: new Set(praiseAudio.map(x => x.path.split("/")[1])).size,
      fresh: praiseAudio.filter(x => !done.has(pathKey(x.path.slice("praise/".length)))).length,
      gone: 0, goneIds: [], twinIds: []
    };
    if (!sc.cut) {
      praiseGone(new Set(praiseAudio.map(x => pathKey(x.path.slice("praise/".length)))));
      await syncOtherPraise();
      Object.assign(rep.praise, deadPraise(praiseAudio.length > 0));
    }
    // ④ 오디오 — 지금은 세어 두기만(재생 화면은 다음 단계)
    for (const k of ["a_bible", "a_books", "a_sermon"]) {
      const a = by[k].filter(x => isAudio(x.path));
      rep.audio[k] = { files: a.length, groups: [...new Set(a.map(x => x.path.split("/")[1]))].sort() };
    }
    // ⑤ 받은 압축
    rep.inbox = by._inbox.concat(loose.zip).filter(x => /\.zip$/i.test(x.path)).map(x => ({ rel: x.path, name: leafOf(x.path), size: x.size }));
    rep.counts = Object.fromEntries(D().AREA_KEYS.map(k => [k, by[k].length]));
    try { localStorage.setItem(SUMMARY_KEY, JSON.stringify(rep)); } catch (e) { /* 요약은 다시 만들 수 있다 */ }
    try { window.dispatchEvent(new Event("tj-summary")); } catch (e) { /* 첫화면 👂 는 다음에 열 때 맞는다 */ }
    return rep;
  }

  // ── 압축 넣기 ──────────────────────────────────────────────────────
  //   srcs: [{ uri, name, size }](고른 것) 또는 [{ rel, name, size }](_inbox 의 것)
  //   ui: { say, preview(info) → { askArea } | null, progress(ev) }
  async function importZips(srcs, ui) {
    const st = await ensureLinked();
    if (!st) return false;
    if (!st.writable) {
      alert(st.way === "auto" && st.sd
        ? "이 기기에서는 SD카드의 tojesus 에 앱이 바로 쓸 수 없습니다(안드로이드 10 이하).\n\n아래 「다른 폴더 고르기」로 그 tojesus 를 한 번 골라 주세요 — 고른 폴더에는 압축을 풀 수 있습니다. 듣기·재등록은 지금도 됩니다."
        : "tojesus 폴더에 쓸 허락이 없습니다 — 아래 「다른 폴더 고르기」로 한 번 더 골라 주세요.");
      return false;
    }
    const P = plugin();
    let any = false;
    for (const src of srcs) {
      const ref = src.uri ? { uri: src.uri } : { rel: src.rel };
      ui.say(`«${src.name}» 안을 살펴보는 중…`);
      let L;
      try { L = await P.zipList(ref); }
      catch (e) { alert(`«${src.name}» 을(를) 열지 못했습니다.\n\n${(e && e.message) || e}`); continue; }
      const base = String(src.name || "받은 음원").replace(/\.zip$/i, "");
      const placed = [], asks = [], skipped = { junk: 0, other: 0 };
      // 맥 파인더 압축은 모든 것이 폴더 하나(압축한 폴더 이름)에 싸여 있다 — 그 껍질은 떼고 본다.
      // 단, 그 껍질이 구역 이름이거나 tojesus 면 그대로 둔다(그 자체가 행선지다)
      const real = (L.entries || []).filter(e => !e.dir && !D().isJunk(D().fixName(e.name)));
      const tops = new Set(real.map(e => D().fixName(e.name).split("/")[0]));
      const shell = (tops.size === 1 && real.every(e => D().fixName(e.name).includes("/"))) ? [...tops][0] : "";
      const strip = shell && !D().AREA_KEYS.includes(shell.toLowerCase()) && shell.toLowerCase() !== "tojesus" ? shell + "/" : "";
      for (const e of L.entries || []) {
        if (e.dir) continue;
        const nm = D().fixName(e.name);
        const r = D().placeEntry(strip && nm.startsWith(strip) ? nm.slice(strip.length) : nm);
        if (r.skip) skipped[r.skip] = (skipped[r.skip] || 0) + 1;
        else if (r.ask) asks.push({ i: e.i, rel: r.rel, size: e.size });
        else placed.push({ i: e.i, dest: r.dest, area: r.area, size: e.size });
      }
      if (!placed.length && !asks.length) { alert(`«${src.name}» 에는 풀어 넣을 자료가 없습니다.`); continue; }
      const choice = await ui.preview({ name: src.name, size: src.size, placed, asks, skipped, base });
      if (!choice) continue;
      const items = placed.map(x => ({ i: x.i, dest: x.dest }))
        .concat(choice.askArea ? asks.map(a => ({ i: a.i, dest: D().destForAsk(choice.askArea, a.rel, base) })) : []);
      // 풀지 않고 남는 것 — 문서·그림 등과 「풀지 않음」으로 둔 음원(맥 찌꺼기는 빼고 센다)
      const leftOut = (skipped.other || 0) + (choice.askArea ? 0 : asks.length);
      const h = await P.addListener("zipProgress", ui.progress);
      let res;
      try { res = await P.zipExtract(Object.assign({ items }, ref)); }
      catch (e) { alert(`풀지 못했습니다.\n\n${(e && e.message) || e}`); continue; }
      finally { h.remove(); }
      if (res.wrote) any = true;   // 모두 이미 있던 것이면 다시 훑을 까닭이 없다
      ui.say(`✓ «${src.name}» — 새로 ${res.wrote}개` + (res.same ? ` · 이미 있던 ${res.same}개` : "") +
        (res.failed ? ` · 못 푼 ${res.failed}개` : "") + (res.cancelled ? " · 그만둠" : ""));
      if (res.cancelled) break;
      const mb = src.size > 0 ? ` (${Math.round(src.size / 1048576)}MB)` : "";
      const warns = [];
      if (res.failed) warns.push(`못 푼 파일 ${res.failed}개`);
      if (leftOut) warns.push(`풀지 않은 파일 ${leftOut}개(문서·그림이나 「풀지 않음」으로 둔 음원 — 원본에만 있습니다)`);
      const head = warns.length ? `«${src.name}» 을(를) 풀었습니다 — 다만 ${warns.join(", ")}.\n\n⚠ 원본을 지우면 그 파일은 사라집니다. 남겨 두기를 권합니다.`
        : `«${src.name}» 을(를) 다 풀었습니다.`;
      if (confirm(`${head}\n\n원본 압축파일${mb}을 지울까요?\n\n[취소]를 누르면 그대로 둡니다.`)) {
        try { await P.deleteDoc(ref); }
        catch (e) { alert(`원본을 지우지 못했습니다 — 파일 관리자에서 지워 주세요.\n\n${(e && e.message) || e}`); }
      }
    }
    return any;
  }

  // 자동 연결로 — 허락·찾기가 된 뒤에야 고른 폴더를 놓는다(고른 것이 먼저이므로). 실패하면 고른 연결은 그대로
  async function useAuto() {
    const P = plugin();
    const st = await status();
    const r = await linkAuto(st);
    if (!r || r === "cancel") { if (st.picked) alert("자동으로 연결하지 못했습니다 — 지금 고른 폴더를 그대로 씁니다."); return null; }
    if (st.picked) await P.forget({ picked: true });
    return status();
  }

  return { available, status, ensureLinked, reregister, importZips, summary, praiseDone, useAuto, hlCount, dropHl,
           pickZip: () => plugin().pickZip(), cancel: () => plugin() && plugin().cancelExtract(),
           relink: () => plugin().pick(), canAuto: () => !!(plugin() && plugin().requestAllFiles), PRAISE_DONE_KEY };
})();

// ─────────────────────────────────────────────────────────────────────
// 첫화면 ⚙ 설정 › 파일관리 의 카드
// ─────────────────────────────────────────────────────────────────────
const TojesusUI = (() => {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mb = (n) => (n > 0 ? (n >= 1073741824 ? (n / 1073741824).toFixed(1) + "GB" : Math.max(1, Math.round(n / 1048576)) + "MB") : "");
  const plugin = () => {
    const C = window.Capacitor;
    return (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.TojesusFolder) || null;
  };
  let busy = false;

  function say(m) { const el = $("tj-status"); if (el) el.textContent = m; }

  function progress(ev) {
    const bar = $("tj-bar"), fill = $("tj-bar-fill");
    if (!bar) return;
    bar.hidden = false;
    const pct = ev.totalBytes > 0 ? Math.min(100, Math.round(ev.bytes / ev.totalBytes * 100)) : Math.round(ev.done / Math.max(1, ev.total) * 100);
    fill.style.transform = `scaleX(${pct / 100})`;
    say(`푸는 중… ${ev.done + 1}/${ev.total} (${pct}%) — ${ev.name}`);
  }

  function renderAreas() {
    const s = Tojesus.summary();
    const box = $("tj-areas");
    if (!box) return;
    const flinkBtn = (a) => window.DESKTOP_EDITION && !a.legacy
      ? ` <button class="tj-link tj-flink-btn" data-target="${a.key}" style="font-size:11px;margin-left:4px">📂 폴더 연결</button>` : "";
    const row = (a, num, extra) => `<div class="tj-area"><span class="tj-ico">${a.ico}</span>
      <span class="tj-name">${esc(a.label)}<small>${esc(a.key)}/</small>${flinkBtn(a)}</span>
      <span class="tj-num">${num}</span>${extra ? `<div class="tj-extra">${extra}</div>` : ""}
      <div class="tj-flinks-area" data-area="${a.key}"></div></div>`;
    box.innerHTML = DatasetImport.AREAS.filter(a => a.key !== "_inbox").map(a => {
      if (a.legacy && !(s && (s.counts || {})[a.key])) return "";
      if (!s) return row(a, "—");
      const c = (s.counts || {})[a.key] || 0;
      if (a.key === "mr_hymnal" && s.hymn) return row(a, s.hymn.files || c, s.hymn.mr != null ? `반주 ${s.hymn.mr}곡 · 찬양 ${s.hymn.song}곡 — 찬미가 음원 폴더로 연결됨` : "");
      if (a.key === "praise") {
        const p = s.praise || {};
        const gone = p.gone ? ` · 🚫 매일찬양 곡 ${p.gone}곡의 원본이 없습니다` : "";
        return row(a, p.total || 0, (p.fresh ? `새 곡 ${p.fresh} · <a href="praise.html?collect=tojesus">🎵 매일찬양에서 담기</a>` : p.total ? `앨범 ${p.albums} — 모두 담겨 있습니다` : "") + gone);
      }
      if (s.audio && s.audio[a.key]) {
        const au = s.audio[a.key];
        const tabOf = { a_bible: "bible", a_books: "egw", a_sermon: "sermon" }[a.key];
        return row(a, au.files, au.files ? esc(au.groups.slice(0, 6).join(" · ")) + (au.groups.length > 6 ? " …" : "") +
          ` · <a href="listen.html?tab=${tabOf}">👂 말씀듣기</a>` : "");
      }
      return row(a, c);
    }).join("");
    // 폴더 연결 버튼 이벤트
    if (window.DESKTOP_EDITION) {
      for (const btn of box.querySelectorAll(".tj-flink-btn")) {
        btn.addEventListener("click", () => pickFolderLinkIdx(btn.dataset.target));
      }
      renderFolderLinksIdx();
    }
  }

  async function renderStatus() {
    const st = await Tojesus.status();
    const s = Tojesus.summary();
    const el = $("tj-where");
    if (!el) return;
    if (!st.linked) el.innerHTML = "아직 연결하지 않았습니다 — <b>재등록</b>을 누르면 tojesus 폴더를 알아서 찾습니다(모든 파일 접근 허락).";
    else if (!st.ok) el.innerHTML = "⚠ <b>tojesus 폴더에 닿지 않습니다</b> — SD카드가 빠졌거나 허락이 거둬졌습니다. 재등록을 눌러 다시 연결하세요.";
    else el.innerHTML = `연결: <b>${esc(st.where)} › ${esc(st.path)}</b> <small>(${st.way === "auto" ? "자동으로 찾음" : "직접 고른 폴더"})</small>` +
      (s ? ` · 마지막 재등록 ${new Date(s.at).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}` : "") +
      (st.writable ? "" : " · ⚠ 쓰기 허락 없음");
    // 직접 고른 폴더를 쓰는 중이면 「자동으로 찾기」로 돌아갈 길을 보인다
    $("tj-auto").hidden = !Tojesus.canAuto() || (st.ok && st.way === "auto");
  }

  function reportText(r) {
    const bits = [];
    bits.push(`자료 ${r.db.added ? `새로 ${r.db.added}` : "새것 없음"}${r.db.same ? ` · 이미 최신 ${r.db.same}` : ""}`);
    if (r.packs) bits.push(`주소록 ${r.packs}`);
    if (r.hymn && r.hymn.mr != null) bits.push(`찬미가 반주 ${r.hymn.mr} · 찬양 ${r.hymn.song}`);
    if (r.praise.fresh) bits.push(`찬양 새 곡 ${r.praise.fresh}`);
    if (r.praise.gone) bits.push(`🚫 찬양 원본 없음 ${r.praise.gone}`);
    if (r.db.gone && r.db.gone.length) bits.push(`폴더에 없는 자료 ${r.db.gone.length}`);
    if (r.loose && r.loose.db) bits.push(`구역 폴더 밖에 둔 자료 ${r.loose.db}개도 살펴봄`);
    if (r.broken && r.broken.length) bits.push(`⚠ 이름이 깨진 폴더 ${r.broken.length}곳 — 읽지 않음`);
    if (r.tidy && r.tidy.moved) bits.push(`제자리로 옮김 ${r.tidy.moved}개`);
    if (r.tidy && r.tidy.kept && r.tidy.kept.length) bits.push(`자리에 같은 이름이 있어 옮기지 않음 ${r.tidy.kept.length}개`);
    if (r.renamed && r.renamed.renamed && r.renamed.renamed.length) bits.push(`폴더 이름을 새 약속으로 ${r.renamed.renamed.map(x => `${x.from}→${x.to}`).join(" · ")}`);
    if (r.renamed && r.renamed.kept && r.renamed.kept.length) bits.push(`새 이름 폴더에 같은 이름이 있어 옛 폴더에 남긴 파일 ${r.renamed.kept.length}개`);
    if (r.renamed && r.renamed.failed && r.renamed.failed.length) bits.push(`⚠ 이름을 바꾸지 못함 ${r.renamed.failed.length}건`);
    if (r.legacyDirs && r.legacyDirs.length) bits.push(`옛 이름 폴더 ${r.legacyDirs.map(x => x.from).join("·")} — 지금도 읽습니다(그대로 두기로 고르심)`);
    if (r.hymnCleared) bits.push("이 기기에 없는 찬미가 음원 목록을 비움");
    if (r.praiseParts) bits.push(`모으다 끊긴 임시 파일 ${r.praiseParts}개 치움`);
    if (r.attach) bits.push(r.attach.noAccess ? "옛 첨부 폴더(문서/항상예수께로)는 「모든 파일 접근」이 없어 못 옮김"
      : `옛 첨부 ${r.attach.moved + r.attach.same}건 → attach${r.attach.failed ? `(못 옮김 ${r.attach.failed})` : ""}`);
    let t = "✓ " + bits.join(" · ");
    if (r.db.failed.length) t += ` · ⚠ 못 들인 자료 ${r.db.failed.length}`;
    if (r.quota) t += " — 저장 공간이 모자랍니다";
    return t;
  }

  async function doReregister(opt) {
    const afterZips = !!(opt && opt.afterZips);   // 압축을 막 풀고 이어 부른 것 — 남겨 둔 받은 압축을 또 묻지 않는다
    if (busy) return;
    busy = true;
    try {
      const r = await Tojesus.reregister(say);
      if (!r) { say("그만두었습니다"); return; }
      say(reportText(r));
      renderAreas();
      const notes = [];
      if (r.db.failed.length) notes.push("들이지 못한 자료:\n" + r.db.failed.slice(0, 8).map(x => "· " + x).join("\n"));
      // epub 을 참고도서로 바꿔 담은 때 — 앱 안은 글자만, 원본은 폴더에 두어야 한다(v5.47.0 대표 요청)
      if (r.db.scans && r.db.scans.length) notes.push(`스캔한 PDF ${r.db.scans.length}권은 넣지 않았습니다 — 전용 리더기(PDF 앱)에서 읽으세요:\n` +
        r.db.scans.slice(0, 6).map(x => "· " + x).join("\n") + (r.db.scans.length > 6 ? `\n… 외 ${r.db.scans.length - 6}권` : "") +
        "\n\n스캔 그림 위에 기계로 읽은 글자층(OCR)이 덧붙은 PDF 도 오타가 많아 넣지 않습니다. 앱에는 글자로 만든 PDF·epub 만 담깁니다.");
      const conv = [r.db.epubs ? `epub ${r.db.epubs}권` : "", r.db.pdfs ? `PDF ${r.db.pdfs}권` : ""].filter(Boolean).join(" · ");
      if (conv) notes.push(`${conv}을 참고도서로 바꿔 앱에 담았습니다.\n\n` +
        "· 앱 안에는 글자만 담깁니다 — 그림·표·글꼴 모양은 빠집니다. 그런 책은 전용 리더기로 읽으세요.\n" +
        "· 원본(epub·PDF)은 tojesus 안 지금 자리에 그대로 두세요. 지우면 다음 재등록 때 앱에서도 빼자고 묻습니다.\n" +
        "· 원본이 따로 필요하면 다른 곳에도 보관해 두세요.");
      const la = (r.loose && r.loose.audio) || [];
      if (la.length) notes.push(`어느 구역인지 알 수 없는 음원 ${la.length}개 — 읽지 않았습니다:\n` + la.slice(0, 5).map(x => "· " + x).join("\n") +
        "\n\n찬양이면 praise/, 설교면 a_sermon/, 오디오북이면 a_books/, 성경 오디오면 a_bible/ 에 넣고 재등록하세요.");
      if (r.stray.length) notes.push(`읽지 않은 파일 ${r.stray.length}개(자료·음원·압축이 아님):\n` + r.stray.slice(0, 5).map(x => "· " + x).join("\n"));
      if (r.broken && r.broken.length) notes.push(`이름이 깨진 폴더·파일 ${r.broken.length}곳(안의 파일 ${r.broken.reduce((a, b) => a + b.n, 0)}개)은 읽지도 담지도 않았습니다:\n` +
        r.broken.slice(0, 5).map(x => `· ${x.path} (${x.n}개)`).join("\n") + (r.broken.length > 5 ? `\n… 외 ${r.broken.length - 5}곳` : "") +
        "\n\n맥에서 만든 압축을 태블릿 「내 파일」로 풀면 한글 이름이 이렇게 깨집니다. 깨진 폴더를 지우고, 바른 폴더를 그대로 복사하거나 앱의 🗜 압축파일 넣기로 푸세요.");
      if (r.tidy && r.tidy.failed && r.tidy.failed.length) notes.push(`제자리로 옮기지 못한 파일 ${r.tidy.failed.length}개(지금 자리에서 그대로 읽습니다):\n` + r.tidy.failed.slice(0, 5).map(x => "· " + x).join("\n"));
      if (r.cut) notes.push("파일이 너무 많아 앞부분만 훑었습니다.");
      if (notes.length) alert(notes.join("\n\n"));
      await askDropDb(r);
      await askDropPraise(r);
      if (r.inbox.length && !afterZips && confirm(`풀지 않은 압축이 ${r.inbox.length}개 있습니다:\n\n` +
          r.inbox.map(z => `· ${z.name} ${mb(z.size)}`).join("\n") + "\n\n지금 풀어 넣을까요?")) {
        busy = false;
        await doZips(r.inbox);
        return;
      }
      if (r.praise.fresh && confirm(`찬양 앨범에 새 곡이 ${r.praise.fresh}곡 있습니다.\n\n매일찬양에서 분류·채널을 확인하고 담을까요?`)) {
        location.href = "praise.html?collect=tojesus";
      }
    } catch (e) {
      say("재등록하지 못했습니다: " + ((e && e.message) || e));
    } finally { busy = false; renderStatus(); }
  }

  // 원본 없는 찬양을 목록에서 뺄지 묻는다(v5.42.0, 대표 피드백 2) — 음원(앱 안 사본)·기록 첨부는 그대로, 목록 줄만
  //   ① 같은 제목의 들을 수 있는 곡이 따로 있는 🚫 줄(다른 기기 백업을 합치며 생긴 두 벌) — 늘 묻는다
  //   ② 그 밖의 원본 없는 곡 — 이 기기 praise 칸에 곡이 있을 때만 묻는다.
  //      칸이 비었으면 SD카드가 빠졌거나 다른 폴더를 잡은 것일 수 있다 — 그때 1511곡을 지우면 안 된다
  // 폴더에서 사라진 자료(성경·주석·찬미가 가사·악보·화잇 등)를 앱에서도 뺄지 묻는다(v5.44.1, 대표 지시).
  //   찬양 🚫 처럼 이름을 보이고 묻는다 — tojesus 폴더의 파일은 건드리지 않는다. 뺀 자료는 그 파일을 다시 넣고 재등록하면 돌아온다
  async function askDropDb(r) {
    const gone = (r.db && r.db.gone) || [];
    const orphans = (r.db && r.db.hlOrphans) || [];
    if (orphans.length) {
      const n = orphans.reduce((a, id) => a + Tojesus.hlCount(id), 0);
      if (n && confirm(`이 기기에 없는 책에 칠한 형광펜이 ${n}곳 있습니다(다른 기기의 백업에서 온 것):\n\n` +
          orphans.slice(0, 8).map(id => "· " + String(id).replace(/^(egw|ref):/, "")).join("\n") +
          "\n\n지울까요? 그 책을 tojesus 에 넣고 재등록할 생각이면 [취소]를 누르세요.")) {
        orphans.forEach(id => Tojesus.dropHl(id));
        say(`없는 책의 형광펜 ${n}곳을 지웠습니다`);
      }
    }
    if (!gone.length || typeof BdbStore === "undefined") return;
    const LIST_MAX = 12;
    const names = gone.map(id => {
      const s = String(id), i = s.indexOf(":");
      const kind = { "bdb:": "성경", "cmt:": "주석", "org:": "원어", "dct:": "사전", "hym:": "찬송 가사", "hymimg:": "찬송 악보", "egw:": "예언의신", "ref:": "참고도서" }[s.slice(0, i + 1)] || "";
      return `· ${s.slice(i + 1)}${kind ? ` (${kind})` : ""}`;
    });
    const hlN = gone.reduce((a, id) => a + Tojesus.hlCount(id), 0);
    if (!confirm(`tojesus 폴더에는 없고 앱 안에만 남은 자료가 ${gone.length}개 있습니다:\n\n` +
        names.slice(0, LIST_MAX).join("\n") + (gone.length > LIST_MAX ? `\n… 외 ${gone.length - LIST_MAX}개` : "") +
        (hlN ? `\n\n이 책들에 칠한 형광펜 ${hlN}곳도 함께 지워집니다.` : "") +
        "\n\n폴더에서 지웠거나 바꾼 자료입니다. 앱에서도 뺄까요?\n(폴더의 파일은 건드리지 않습니다 — 다시 넣고 재등록하면 돌아옵니다)\n\n[취소]를 누르면 그대로 둡니다.")) return;
    let n = 0;
    for (const id of gone) {
      try { await BdbStore.remove(id); DatasetImport.forgetMtime(id); if (DatasetImport.forgetTitle) DatasetImport.forgetTitle(id); Tojesus.dropHl(id); n++; }
      catch (e) { console.warn("[재등록] 자료를 빼지 못했습니다", id, e); }
    }
    say(`폴더에 없는 자료 ${n}개를 앱에서 뺐습니다`);
  }

  async function askDropPraise(r) {
    if (typeof PraiseStore === "undefined" || !r.praise) return;
    const twins = r.praise.twinIds || [];
    const twinSet = new Set(twins);
    const rest = (r.praise.goneIds || []).filter(id => !twinSet.has(id));
    const drop = (ids) => PraiseStore.removeMany(ids);
    if (twins.length && confirm(`같은 제목의 들을 수 있는 곡이 따로 있는데 원본이 없는(🚫) 줄이 ${twins.length}개 있습니다.\n` +
        "다른 기기의 백업을 합치며 두 번 들어온 것입니다.\n\n🚫 줄을 목록에서 뺄까요? (즐겨찾기·음원 파일은 건드리지 않습니다)")) {
      drop(twins);
      say(`🚫 두 벌 ${twins.length}줄을 뺐습니다`);
    }
    if (rest.length && confirm(`이 기기에서 들을 수 없는 곡(🚫)이 ${rest.length}곡 매일찬양 목록에 있습니다.\n` +
        "음원이 이 기기에 없고 유튜브 링크도 없는 곡입니다 — 다른 기기의 백업에서 곡 정보만 넘어온 것일 수 있습니다.\n\n" +
        "목록(음원창고)에서 뺄까요? [취소]를 누르면 🚫 표시로 그대로 둡니다.")) {
      drop(rest);
      say(`원본 없는 곡 ${rest.length}곡을 목록에서 뺐습니다`);
    }
  }

  async function doZips(srcs) {
    if (busy) return;
    busy = true;
    $("tj-cancel").hidden = false;
    try {
      const any = await Tojesus.importZips(srcs, { say, preview, progress });
      $("tj-bar").hidden = true;
      if (any) { busy = false; await doReregister({ afterZips: true }); }
    } catch (e) {
      say("풀지 못했습니다: " + ((e && e.message) || e));
    } finally { busy = false; $("tj-cancel").hidden = true; $("tj-bar").hidden = true; }
  }

  async function pickAndImport() {
    if (busy) return;
    let r;
    try { r = await Tojesus.pickZip(); } catch (e) { say("압축파일을 고르지 못했습니다: " + ((e && e.message) || e)); return; }
    if (r && r.ok && r.files.length) await doZips(r.files);
  }

  // ── 미리보기 — 어디에 풀지 보여 주고, 모르는 음원의 자리를 고르게 한다 ──
  function preview(info) {
    return new Promise((resolve) => {
      const groups = {};
      for (const x of info.placed) {
        const g = groups[x.area] || (groups[x.area] = { n: 0, bytes: 0 });
        g.n++; g.bytes += Math.max(0, x.size || 0);
      }
      const askBytes = info.asks.reduce((a, x) => a + Math.max(0, x.size || 0), 0);
      const A = DatasetImport.AREAS;
      const rows = A.filter(a => groups[a.key]).map(a => `<div class="tj-area"><span class="tj-ico">${a.ico}</span>
        <span class="tj-name">${esc(a.label)}<small>${esc(a.key)}/</small></span>
        <span class="tj-num">${groups[a.key].n}<small>${mb(groups[a.key].bytes)}</small></span></div>`).join("");
      const opts = [["praise", "🎵 찬양 앨범 — praise/"], ["a_sermon", "📻 오디오 설교 — a_sermon/"],
        ["a_bible", "🎧 오디오 성경 — a_bible/"],
        ...DatasetImport.EGW_LANGS.map(l => [`a_books/${l}`, `🎙 오디오북 ${l} — a_books/${l}/`]),
        ["a_books", "🎙 오디오북(그 밖) — a_books/"],
        ["mr_hymnal", "🎹 반주용 찬미가 — mr_hymnal/"], ["", "풀지 않음"]];
      const ask = info.asks.length ? `<div class="tj-ask">
          <b>어디에 둘지 모르는 음원 ${info.asks.length}개</b> ${mb(askBytes)}
          <div class="tj-asklist">${info.asks.slice(0, 4).map(a => esc(a.rel)).join("<br>")}${info.asks.length > 4 ? "<br>…" : ""}</div>
          <select id="tj-ask-area">${opts.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>
          <div class="tj-hint">폴더 없이 들어 있던 곡은 「${esc(info.base)}」 칸으로 묶습니다</div></div>` : "";
      const skipN = (info.skipped.other || 0) + (info.skipped.junk || 0);
      const ov = document.createElement("div");
      ov.className = "tj-sheet";
      ov.innerHTML = `<div class="box">
        <h3>🗜 ${esc(info.name)} ${mb(info.size)}</h3>
        <div class="desc">tojesus 폴더에 이렇게 풀어 넣습니다. 같은 크기의 파일이 이미 있으면 건너뜁니다.</div>
        ${rows}${ask}
        ${skipN ? `<div class="tj-hint">그 밖의 파일 ${skipN}개(맥 찌꺼기·문서 등)는 풀지 않습니다</div>` : ""}
        <div class="acts"><button class="b-ghost" data-x="no">취소</button><button class="b-gold" data-x="ok">풀기</button></div>
      </div>`;
      document.body.appendChild(ov);
      const close = (v) => { ov.remove(); resolve(v); };
      ov.addEventListener("click", (e) => {
        if (e.target === ov) return close(null);
        const x = e.target.dataset && e.target.dataset.x;
        if (x === "no") close(null);
        if (x === "ok") { const sel = ov.querySelector("#tj-ask-area"); close({ askArea: sel ? sel.value : "" }); }
      });
    });
  }

  function mount() {
    const host = $("tojesus-card");
    if (!host || !Tojesus.available()) return false;
    host.hidden = false;
    host.innerHTML = `
      <div class="hset-sub">📂 tojesus 자료 폴더</div>
      <div class="desc">성경·예언의신·찬미가·찬양·설교 자료를 <b>tojesus 폴더 하나</b>에 모아 둡니다.
        내장 저장소나 SD카드 맨 위에 두세요. 앱을 지워도 폴더는 남습니다.<br>
        <b>처음에는 tojesus 에 그냥 넣어도 됩니다</b> — 재등록이 파일 종류(성경·주석·찬미가·예언의신·참고도서·epub)를 보고 알아서 읽고,
        압축은 풀어서 제자리로 나눠 넣습니다. 음원만은 찬양·설교·성경 오디오를 가릴 수 없어 구역 폴더에 넣어야 합니다.
        익숙해지면 아래 구역 폴더로 나눠 두세요.</div>
      <div class="desc" id="tj-where"></div>
      <div class="acts" style="margin-top:6px">
        <button class="b-gold" id="tj-rereg">🔄 재등록</button>
        ${window.DESKTOP_EDITION ? `<button class="b-ghost" id="tj-import" onclick="location.href='tojesus-import.html'">📥 자료 넣기</button><button class="b-ghost" id="tj-pickfiles">📌 파일 위치 등록</button>` : `<button class="b-ghost" id="tj-zip">🗜 압축파일 넣기</button>`}
      </div>
      <div class="tj-bar" id="tj-bar" hidden><i id="tj-bar-fill"></i></div>
      <div class="desc" id="tj-status" style="margin:8px 0 0"></div>
      <button class="tj-link" id="tj-cancel" hidden>■ 그만두기</button>
      <div id="tj-areas" class="tj-areas"></div>
      ${window.DESKTOP_EDITION ? `<div id="tj-flinks" style="margin-top:8px"></div>` : ""}
      <div class="tj-links">
        <button class="tj-link" id="tj-relink">다른 폴더 고르기</button>
        <button class="tj-link" id="tj-auto" hidden>자동으로 찾기</button>
        <button class="tj-link" id="tj-guide-btn">폴더 배치 안내</button>
      </div>
      <pre class="tj-guide" id="tj-guide" hidden>tojesus/
${DatasetImport.AREAS.filter(a => !a.legacy).map(a => `├─ ${(a.key + "/").padEnd(13)} ${a.label} — ${a.note}`).join("\n")}</pre>`;
    $("tj-rereg").addEventListener("click", () => doReregister());
    if ($("tj-zip")) $("tj-zip").addEventListener("click", pickAndImport);   // 맥 판에는 없다
    if ($("tj-pickfiles")) $("tj-pickfiles").addEventListener("click", pickFileLinksIdx);
    $("tj-cancel").addEventListener("click", () => { Tojesus.cancel(); say("그만두는 중…"); });
    $("tj-relink").addEventListener("click", async () => {
      if (busy) return;
      try { const r = await Tojesus.relink(); if (r && r.ok) { await renderStatus(); doReregister(); } }
      catch (e) { say((e && e.message) || String(e)); }
    });
    $("tj-auto").addEventListener("click", async () => {
      if (busy) return;
      try { const r = await Tojesus.useAuto(); await renderStatus(); if (r) doReregister(); }
      catch (e) { say((e && e.message) || String(e)); }
    });
    $("tj-guide-btn").addEventListener("click", () => { $("tj-guide").hidden = !$("tj-guide").hidden; });
    renderStatus();
    renderAreas();
    if (window.DESKTOP_EDITION) renderFileLinksIdx();
    return true;
  }

  async function renderFileLinksIdx() {
    const P = plugin();
    if (!P.listFileLinks) return;
    try {
      const r = await P.listFileLinks();
      const el = $("tj-flinks");
      if (!el) return;
      if (!r.links || !r.links.length) { el.innerHTML = ""; return; }
      el.innerHTML = `<div style="font-size:12px;color:var(--dim);margin-bottom:4px">📌 등록된 파일 위치 (${r.links.length}개)</div>` +
        r.links.map(l => `<div style="display:flex;align-items:center;gap:6px;padding:4px 0;font-size:12px"><span style="font-weight:600;color:${l.exists ? "var(--text)" : "#e05555"}">${esc(l.name)}</span><span style="flex:1;min-width:0;color:var(--dim);font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left">${esc(l.abs)}</span><button style="background:none;border:none;color:#e05555;font-size:11px;cursor:pointer" onclick="TojesusUI.unlinkFile(${l.id})">해제</button></div>`).join("");
    } catch (e) {}
  }
  async function pickFileLinksIdx() {
    const P = plugin();
    if (!P.pickFiles) return;
    const r = await P.pickFiles();
    if (!r || r.ok === false) return;
    if (r.added && r.added.length) {
      say(`${r.added.length}개 파일 위치를 등록했습니다 — 🔄 재등록하면 불러옵니다`);
      renderFileLinksIdx();
    } else {
      say("새로 등록된 파일이 없습니다 (이미 등록되었거나 지원하지 않는 파일)");
    }
  }
  async function unlinkFileIdx(id) {
    const P = plugin();
    if (!P.removeFileLink) return;
    const r = await P.removeFileLink({ id });
    if (r.removed) { say(`${r.name} 등록을 해제했습니다`); renderFileLinksIdx(); }
  }

  async function renderFolderLinksIdx() {
    const P = plugin();
    if (!P.listFolderLinks) return;
    try {
      const r = await P.listFolderLinks();
      const all = r.links || [];
      for (const el of document.querySelectorAll(".tj-flinks-area")) {
        const area = el.dataset.area;
        const links = all.filter(l => l.target === area);
        if (!links.length) { el.innerHTML = ""; continue; }
        el.innerHTML = links.map(l =>
          `<div style="display:flex;align-items:center;gap:6px;padding:2px 0 2px 24px;font-size:11px">` +
          `<span style="color:${l.exists ? "var(--dim)" : "#e05555"}">📂 ${esc(l.name)}</span>` +
          `<span style="flex:1;min-width:0;color:var(--dim);font-size:10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:rtl;text-align:left">${esc(l.abs)}</span>` +
          `<button style="background:none;border:none;color:#e05555;font-size:10px;cursor:pointer" onclick="TojesusUI.unlinkFolder(${l.id})">해제</button></div>`
        ).join("");
      }
    } catch (e) {}
  }
  async function pickFolderLinkIdx(target) {
    const P = plugin();
    if (!P.pickFolderLink) return;
    const r = await P.pickFolderLink({ target });
    if (!r || r.ok === false) return;
    if (r.added) {
      say(`${r.name} 폴더를 ${target}/ 구역에 연결했습니다 — 🔄 재등록하면 반영됩니다`);
      renderFolderLinksIdx();
    } else if (r.reason === "already") {
      say("이미 연결된 폴더입니다");
    }
  }
  async function unlinkFolderIdx(id) {
    const P = plugin();
    if (!P.removeFolderLink) return;
    const r = await P.removeFolderLink({ id });
    if (r.removed) { say(`${r.name} 폴더 연결을 해제했습니다`); renderFolderLinksIdx(); }
  }

  return { mount, renderStatus, unlinkFile: unlinkFileIdx, unlinkFolder: unlinkFolderIdx };
})();
