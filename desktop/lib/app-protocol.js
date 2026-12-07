"use strict";
// ─────────────────────────────────────────────────────────────────────
// app:// 요청 처리 — 화면 파일(www)과 tojesus 음원을 내준다
//   app://local/<경로>            앱 안 www 의 파일 (빈 경로는 index.html)
//   app://local/_tojesus_/<rel>   고른 tojesus 폴더 안의 파일 — 건너뛰기(Range)를 받는다
//                                 (안드로이드 TojesusMedia.java 와 같은 약속. 통째로 읽지 않고 그 조각만 흘린다)
//   app://local/_praiselink_/…    위치 등록은 맥 판에 없다 — 404
// 웹 표준 Request → Response. Electron 의 protocol.handle 에 그대로 꽂는다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const { safeRel, parseRange, mimeOf, resolveNfc } = require("./rules.js");

const TJ = "_tojesus_", LINK = "_praiselink_", PICK = "_pick_";

const text = (status, msg) => new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** 주소의 경로를 마디마다 한 번만 풀어 돌려준다 · 풀 수 없으면 null */
function segmentsOf(url) {
  const raw = new URL(url).pathname.split("/").filter(Boolean);
  try { return raw.map(decodeURIComponent); } catch (e) { return null; }
}

function statFile(p) {
  try { const st = fs.statSync(p); return st.isFile() ? st : null; } catch (e) { return null; }
}

function fileResponse(abs, st, rangeHeader, cache) {
  const r = parseRange(rangeHeader, st.size);
  const base = { "Content-Type": mimeOf(abs), "Accept-Ranges": "bytes" };
  if (cache) base["Cache-Control"] = cache;
  if (r.unsatisfiable) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${st.size}` } });
  const len = st.size ? r.end - r.start + 1 : 0;
  const headers = { ...base, "Content-Length": String(len) };
  if (r.partial) headers["Content-Range"] = `bytes ${r.start}-${r.end}/${st.size}`;
  const body = len ? Readable.toWeb(fs.createReadStream(abs, { start: r.start, end: r.end })) : null;
  return new Response(body, { status: r.partial ? 206 : 200, headers });
}

async function handle(request, ctx) {
  const segs = segmentsOf(request.url);
  if (!segs) return text(400, "Bad Request");
  const range = request.headers.get("range") || undefined;

  if (segs[0] === LINK) return text(404, "Not Found");
  // app://local/_pick_/<표>/<이름> — 「자료 넣기」에서 사람이 고른 파일만(표는 main 이 고를 때 내준다). 참고도서 판정이 조각만 읽는다
  if (segs[0] === PICK) {
    const abs = segs.length >= 2 && ctx.pickedFile ? ctx.pickedFile(segs[1]) : null;
    const st = abs ? statFile(abs) : null;
    return st ? fileResponse(abs, st, range, null) : text(404, "Not Found");
  }
  if (segs[0] === TJ) {
    const dir = ctx.tojesusDir();
    const rel = segs.slice(1).join("/");
    if (!dir || segs.slice(1).some(s => s.includes("/")) || !safeRel(rel)) return text(404, "Not Found");
    let abs = path.join(dir, ...segs.slice(1));
    let st = statFile(abs);
    if (!st) {                                 // 맥에서 옮긴 자모 분리(NFD) 이름 — NFC 로 견주어 찾는다(lib/rules.js resolveNfc)
      const real = await resolveNfc(dir, segs.slice(1));
      if (real) { abs = real; st = statFile(abs); }
    }
    return st ? fileResponse(abs, st, range, null) : text(404, "Not Found");
  }

  const rel = segs.length ? segs.join("/") : "index.html";
  if (segs.some(s => s.includes("/")) || !safeRel(rel)) return text(404, "Not Found");
  const abs = path.join(ctx.wwwDir, ...rel.split("/"));
  const st = statFile(abs);
  return st ? fileResponse(abs, st, range, "no-cache") : text(404, "Not Found");
}

module.exports = { handle };
