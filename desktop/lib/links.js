"use strict";
// ─────────────────────────────────────────────────────────────────────
// 화면에서 연 주소를 어디로 보낼지 — 바깥 주소(유튜브·화잇 원문·메일)는 맥의 기본 브라우저로,
// 앱 화면 안 이동은 app:// 만. 그 밖(file:// · javascript: 등)은 막는다
// ─────────────────────────────────────────────────────────────────────
function linkTarget(url) {
  let u;
  try { u = new URL(String(url)); } catch (e) { return "deny"; }
  if (u.protocol === "app:") return "app";
  if (u.protocol === "https:" || u.protocol === "http:" || u.protocol === "mailto:") return "external";
  return "deny";
}
module.exports = { linkTarget };
