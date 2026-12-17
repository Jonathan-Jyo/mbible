// ============================================================================
// PraiseRename — 매일찬양 곡의 음원 파일 이름 바꾸기 (v6.16.0 대표 요청)
// ----------------------------------------------------------------------------
//   tojesus/praise 에 있는 곡(src.at === "tj")만 — 디스크의 파일 이름을 실제로 바꾸고,
//   곡에 적힌 자리(src.path)가 새 이름을 따라가게 한다. 같은 폴더 안에서만, 확장자는 그대로.
//   앱 안에 담긴 곡(app)·등록 위치 곡(link)은 tojesus 밖이라 다루지 않는다(단추도 보이지 않는다).
//
//   PraiseRename.can(item)          이 곡에 단추를 보일까 — tj 곡이고 이 기기에 renameFile 이 있을 때
//   PraiseRename.split(path)        { dir, base, ext } — "앨범/01 주 품에.mp3" → { dir:"앨범", base:"01 주 품에", ext:".mp3" }
//   PraiseRename.plan(path, input)  { ok, name, path } · { ok:false, why } — 입력(확장자 없이)을 새 파일 이름으로
//   PraiseRename.run(item, input)   파일을 바꾸고 곡 기록을 고친다 → { ok, path } · { ok:false, why }
//   PraiseRename.message(why)       까닭을 사람 말로
//   PraiseRename.followDone(list, oldPath, newPath)   재등록의 「이미 담은 곡」 목록(bible-praise-tojesus-done)을 새 이름으로
//                                   — 고치지 않으면 다음 재등록이 바꾼 곡을 「새 곡」으로 센다(에뮬레이터 시험에서 찾음)
// ============================================================================
const PraiseRename = (() => {
  const AREA = "praise/";
  const BAD = /[\\/?:*"<>|\u0000-\u001f]/;           // 안드로이드·데스크톱 okLeaf 와 같은 글자
  const MAX_BYTES = 255;

  function tf() {
    const C = window.Capacitor;
    const native = C && typeof C.isNativePlatform === "function" && C.isNativePlatform();
    const T = native && C.Plugins ? C.Plugins.TojesusFolder : null;
    return T && typeof T.renameFile === "function" ? T : null;
  }
  function can(it) {
    return !!(it && PraiseStore.srcOf(it).at === "tj" && tf());
  }
  function split(path) {
    const s = String(path || "");
    const cut = s.lastIndexOf("/");
    const dir = cut < 0 ? "" : s.slice(0, cut), leaf = s.slice(cut + 1);
    const m = /\.[A-Za-z0-9]{1,5}$/.exec(leaf);
    return { dir, base: m ? leaf.slice(0, m.index) : leaf, ext: m ? m[0] : "" };
  }
  const bytes = (s) => new TextEncoder().encode(s).length;
  function plan(path, input) {
    const p = split(path);
    let base = String(input == null ? "" : input).normalize("NFC").trim();
    // 확장자까지 적어 넣었으면 한 번만 뗀다(대소문자 무관) — 「주 품에.mp3」 → 「주 품에」
    if (p.ext && base.toLowerCase().endsWith(p.ext.toLowerCase())) base = base.slice(0, -p.ext.length).trim();
    if (!base) return { ok: false, why: "empty" };
    if (base.startsWith(".")) return { ok: false, why: "dot" };
    if (BAD.test(base)) return { ok: false, why: "badChar" };
    const name = base + p.ext;
    if (bytes(name) > MAX_BYTES) return { ok: false, why: "tooLong" };
    if (base === p.base) return { ok: false, why: "same" };
    return { ok: true, name, path: (p.dir ? p.dir + "/" : "") + name };
  }
  function message(why) {
    switch (why) {
      case "empty": return "새 이름을 적어 주세요";
      case "dot": return "이름을 점(.)으로 시작할 수 없습니다";
      case "badChar": case "badName": return '파일 이름에 쓸 수 없는 글자가 있습니다 — \\ / ? : * " < > |';
      case "tooLong": return "이름이 너무 깁니다";
      case "same": return "지금 이름과 같습니다";
      case "exists": return "같은 폴더에 같은 이름의 파일이 이미 있습니다 — 덮어쓰지 않았습니다";
      case "missing": return "원본 파일을 찾지 못했습니다 — 옮겼거나 지운 것 같습니다. 🔄 재등록을 먼저 해 주세요";
      case "noTj": return "tojesus/praise 에 있는 곡만 파일 이름을 바꿀 수 있습니다";
      default: return "파일 이름을 바꾸지 못했습니다" + (why ? " — " + why : "");
    }
  }
  // 같은 파일을 가리키는 곡이 여럿이면(같은 파일을 두 번 들인 경우) 모두 새 자리로 옮겨 적는다
  function follow(oldPath, newPath) {
    const next = PraiseStore.items().map(it => {
      const s = PraiseStore.srcOf(it);
      if (s.at !== "tj" || s.path !== oldPath) return it;
      return Object.assign({}, it, { src: Object.assign({}, s, { path: newPath }), hasAudio: true, updatedAt: Date.now() });
    });
    PraiseStore.saveItems(next);
  }
  async function run(it, input) {
    const s = PraiseStore.srcOf(it);
    if (s.at !== "tj") return { ok: false, why: "noTj" };
    const T = tf();
    if (!T) return { ok: false, why: "noTj" };
    const pl = plan(s.path, input);
    if (!pl.ok) return pl;
    let r;
    try { r = await T.renameFile({ rel: AREA + s.path, name: pl.name }); }
    catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
    if (!r || !r.ok) return { ok: false, why: r && r.why };
    // 기기가 실제로 붙인 이름(SAF 제공자가 고쳐 붙일 수 있다) — 돌려준 경로가 praise/ 안이면 그것을 쓴다
    const got = r.rel && String(r.rel).startsWith(AREA) ? String(r.rel).slice(AREA.length) : pl.path;
    follow(s.path, got);
    return { ok: true, path: got };
  }
  // 옛 경로는 대소문자·자모 모양과 상관없이 뺀다(재등록이 견주는 방식과 같다) → 새 배열
  const key = (p) => String(p || "").normalize("NFC").toLowerCase();
  function followDone(list, oldPath, newPath) {
    const arr = Array.isArray(list) ? list : [];
    if (!arr.some(p => key(p) === key(oldPath))) return arr.slice();
    return arr.filter(p => key(p) !== key(oldPath) && p !== newPath).concat(newPath);
  }
  return { can, split, plan, run, message, followDone };
})();
