// A3 — 이름이 깨진(�) 폴더·파일 가려내기(v6.6.0). 깨진 까닭은 UTF-8 한글 이름을 다른 글자표(cp437·latin-1)로 읽은 것 —
//   그 글자표로 되돌렸을 때 올바른 UTF-8 이 되면 깨진 이름이다. 「�」가 든 이름도 깨진 것
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const ctx = { window: {}, console, TextDecoder, TextEncoder };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL("../js/broken-name.js", import.meta.url), "utf8"), ctx);
vm.runInContext(fs.readFileSync(new URL("../js/tj-areas.js", import.meta.url), "utf8") + "\n" + fs.readFileSync(new URL("../js/dataset-import.js", import.meta.url), "utf8") + ";window.DatasetImport = DatasetImport;", ctx);
const D = ctx.window.DatasetImport;
const mojibake = (s, enc) => Buffer.from(s, "utf8").toString(enc);   // 깨진 모양 만들기
const cp437 = (s) => { const t = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";
  return [...Buffer.from(s, "utf8")].map(b => b < 128 ? String.fromCharCode(b) : t[b - 128]).join(""); };

test("UTF-8 한글을 cp437 로 읽어 깨진 이름", () => {
  assert.equal(cp437("찬양(영어)"), "∞░¼∞ûæ(∞ÿü∞û┤)");
  assert.equal(D.brokenName(cp437("찬양(영어)")), true);
  assert.equal(D.brokenName(cp437("주 품에.mp3")), true);
});
test("latin-1 로 읽어 깨진 이름 · 「�」", () => {
  assert.equal(D.brokenName(mojibake("시대의 소망.epub", "latin1")), true);
  assert.equal(D.brokenName("찬양��"), true);
});
test("정상 이름은 깨진 것이 아니다", () => {
  for (const n of ["찬양(영어)", "Music", "01 주 품에.mp3", "Café del Mar.mp3", "Ñandú", "Señor — Hillsong.mp3", "ko_DA.wdb",
                   "Pokémon", "naïve", "über", "½ 박자", "°C", "aéb", "シャローム", "赞美诗", "Tôi yêu Chúa"])
    assert.equal(D.brokenName(n), false, n);
});
test("경로에서 깨진 곳까지 — 폴더 단위로 알린다", () => {
  const p = `찬양(영어)/${cp437("Music")}/${cp437("찬양")}/01.mp3`;
  assert.equal(D.brokenPath(p), `찬양(영어)/Music/${cp437("찬양")}`);
  assert.equal(D.brokenPath("praise/앨범/01.mp3"), null);
});
