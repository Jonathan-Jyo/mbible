// ============================================================================
// tojesus-help.js — 「도움말」은 tojesus 폴더 맨 위의 help.html 이 있을 때만 (v6.1.0 대표 요청)
// ----------------------------------------------------------------------------
// 넣는 자료마다 맞는 도움말이 달라, 앱에 붙박이 도움말을 두지 않는다. tojesus/help.html 이 있으면
//   · 맥·윈도우: 메뉴 「도움말 › 사용 설명서」(desktop/main.js 가 파일을 직접 본다)
//   · 안드로이드: 첫화면 ⚙ › 앱 안내의 「📘 도움말」 단추
// 가 나타나고, help.html(보기 틀)이 그 파일을 읽어 보인다. 없으면 메뉴·단추가 없다.
// 읽어 온 파일의 스크립트는 돌리지 않는다 — 남이 만든 자료 묶음에 들어 있을 수 있어서.
// ============================================================================
(function () {
  var FILE = "help.html";
  var URL_ = "/_tojesus_/" + FILE;
  function plugin() { var C = window.Capacitor; return C && C.Plugins && C.Plugins.TojesusFolder; }

  // 파일이 있나 — 플러그인으로 열어 보고 바로 닫는다(없는 주소를 불러 오류가 찍히지 않게)
  async function exists() {
    var P = plugin();
    if (!P || !P.openRead) return false;
    try {
      var r = await P.openRead({ rel: FILE });
      try { if (r && r.handle != null) await P.closeRead({ handle: r.handle }); } catch (e) { /* 닫기 실패는 무시해도 된다 */ }
      return true;
    } catch (e) { return false; }
  }
  async function load() {
    if (!(await exists())) return null;
    try { var res = await fetch(URL_, { cache: "no-store" }); return res.ok ? await res.text() : null; }
    catch (e) { return null; }
  }
  // 돌아가는 것은 모두 걷는다 — script·iframe·object·embed·base·meta refresh·on…= ·javascript: 주소
  function clean(doc) {
    Array.prototype.forEach.call(doc.querySelectorAll("script, iframe, object, embed, base, meta[http-equiv], link"), function (n) { n.remove(); });
    Array.prototype.forEach.call(doc.querySelectorAll("*"), function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        var nm = a.name.toLowerCase();
        if (nm.indexOf("on") === 0) el.removeAttribute(a.name);
        else if ((nm === "href" || nm === "src" || nm === "action" || nm === "formaction" || nm === "xlink:href") && /^\s*javascript:/i.test(a.value)) el.removeAttribute(a.name);
      });
    });
    return doc;
  }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // 앱이 채워 주는 자리
  function fill(root) {
    var t = root.getElementById("areas");
    if (t && typeof DatasetImport !== "undefined") t.insertAdjacentHTML("beforeend", DatasetImport.AREAS.filter(function (a) { return !a.legacy; }).map(function (a) {
      return "<tr><td><code>" + esc(a.key) + "/</code></td><td>" + a.ico + " " + esc(a.label) + "</td><td>" + esc(a.note) + "</td></tr>";
    }).join(""));
    var V = window.APP_VERSION;
    if (V) Array.prototype.forEach.call(root.querySelectorAll("[data-app-ver]"), function (el) { el.textContent = "v" + V.name; });
    if (/Mac/i.test(navigator.platform || "")) {
      root.body.classList.add("mac");
      Array.prototype.forEach.call(root.querySelectorAll("kbd"), function (k) { if (k.textContent === "Ctrl") k.textContent = "⌘"; });
    }
  }
  window.TojesusHelp = { FILE: FILE, exists: exists, load: load, clean: clean, fill: fill };
})();
