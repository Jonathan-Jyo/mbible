// ============================================================================
// broken-name.js — 이름이 깨진(�) 폴더·파일 가려내기 (A3, v6.6.0)
// ----------------------------------------------------------------------------
// 재등록(js/dataset-import.js · js/tojesus-folder.js)과 매일찬양 「tojesus 에서 담기」(js/praise-app.js)가 함께 쓴다.
//   BrokenName.brokenName("∞░¼∞ûæ") → true   ·   BrokenName.brokenPath("찬양/∞░¼/01.mp3") → "찬양/∞░¼"
// 옛 WebView(크롬 74)에서도 돌게 옛 문법만 쓴다.
// ============================================================================
var BrokenName = (function () {
  // 이름이 깨진(�) 폴더·파일(A3, v6.6.0) — 맥에서 만든 압축(UTF-8 표시 없음)을 태블릿 「내 파일」로 풀면 한글 이름이
  //   다른 글자표(cp437 등)로 읽혀 「찬양」이 「∞░¼∞ûæ」처럼 생긴다(12-05 태블릿1). 그 글자표로 되돌려 올바른 UTF-8 이 되면 깨진 것.
  //   「�」가 든 이름도 깨진 것. 정상 이름(Café · Ñandú · 한글 · 일본어)은 되돌려도 UTF-8 이 되지 않아 걸리지 않는다
  var CP437_HI = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0";
  var backBytes = {
    cp437: function (s) { var out = []; for (var ch of s) { var c = ch.charCodeAt(0); if (c < 128) out.push(c); else { var i = CP437_HI.indexOf(ch); if (i < 0) return null; out.push(128 + i); } } return out; },
    latin1: function (s) { var out = []; for (var ch of s) { var c = ch.charCodeAt(0); if (c > 255) return null; out.push(c); } return out; }
  };
  function brokenName(seg) {
    var s = String(seg || "");
    if (s.indexOf("\uFFFD") >= 0) return true;
    if (!/[^\x00-\x7f]/.test(s) || typeof TextDecoder === "undefined") return false;
    for (var k of ["cp437", "latin1"]) {
      var b = backBytes[k](s); if (!b) continue;
      try {
        var t = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(b));
        if (t !== s && /[^\x00-\x7f]/.test(t)) return true;          // 되돌려 보니 멀쩡한 UTF-8 글자 — 잘못 읽힌 이름
      } catch (e) { /* UTF-8 이 아니다 — 정상 이름 */ }
    }
    return false;
  }
  // 경로에서 처음 깨진 칸까지 — 폴더 단위로 알리려고. 깨진 곳이 없으면 null
  function brokenPath(path) {
    var segs = String(path || "").split("/");
    var i = segs.findIndex(brokenName);
    return i < 0 ? null : segs.slice(0, i + 1).join("/");
  }

  return { brokenName: brokenName, brokenPath: brokenPath };
})();
if (typeof window !== "undefined") window.BrokenName = BrokenName;
