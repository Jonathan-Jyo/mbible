"use strict";
// ─────────────────────────────────────────────────────────────────────
// 맥·데스크톱 판의 작은 규칙들 — 경로 · 건너뛰기(Range) · 파일 종류
//   안드로이드의 TojesusLink.safeRel · TojesusMedia 와 같은 약속을 지킨다(웹 쪽은 두 판을 가리지 않는다)
// ─────────────────────────────────────────────────────────────────────

const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|opus|wav|flac)$/i;   // js/tj-audio.js 와 같다
const SEG_MAX = 200;

/** tojesus 안을 가리키는 상대 경로인가 — 「/」로 시작하거나 「..」「.」·빈 마디·「\」·NUL 이 있으면 아니다 */
function safeRel(rel) {
  if (typeof rel !== "string" || !rel || rel.startsWith("/")) return false;
  return rel.split("/").every(s => s && s !== "." && s !== ".." && s.length <= SEG_MAX &&
    !s.includes("\\") && !s.includes("\0"));
}

/** Range 머리 → { start, end, partial } · 범위 밖이면 { unsatisfiable: true } */
function parseRange(header, size) {
  const whole = { start: 0, end: size - 1, partial: false };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || "").trim());
  if (!m || (!m[1] && !m[2])) return whole;
  let start, end;
  if (!m[1]) {                       // bytes=-n : 끝 n 바이트
    const n = Number(m[2]);
    if (!n) return { unsatisfiable: true };
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  if (start >= size || start > end) return { unsatisfiable: true };
  return { start, end, partial: true };
}

const MIME = {
  mp3: "audio/mpeg", m4a: "audio/mp4", m4b: "audio/mp4", aac: "audio/mp4",
  ogg: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac",
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json; charset=utf-8",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml",
  webp: "image/webp", ico: "image/x-icon", wasm: "application/wasm",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8"
};
function mimeOf(name) {
  const m = /\.([^./]+)$/.exec(String(name));
  return (m && MIME[m[1].toLowerCase()]) || "application/octet-stream";
}

module.exports = { safeRel, parseRange, mimeOf, AUDIO_EXT };
