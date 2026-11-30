"use strict";
// ─────────────────────────────────────────────────────────────────────
// TojesusFolder 맥·데스크톱 판 — 자료 폴더 tojesus/ 하나를 앱에 잇는다
//   이름과 결과 모양은 안드로이드 TojesusFolderPlugin.java 머리 주석과 같다(웹 쪽은 두 판을 가리지 않는다).
//   맥에는 「모든 파일 접근」이 따로 없다 — 늘 허락된 것으로 답한다. 길은 하나(auto, 파일 길)뿐.
//   쓰기는 구역 폴더 · 표지(tojesus.json) · attach 구역만(설계 7-3). 그 밖의 쓰기·압축은 「맥에서는 안 됩니다」.
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { safeRel } = require("./rules.js");

const KEY = "tojesus";
const NAME = "tojesus";
const MARKER = "tojesus.json";
const PART = ".praise-part";
const MAX_DEPTH = 8, MAX_FILES = 60000;      // 안드로이드와 같다
const MAX_CHUNK = 4 << 20;
const NOT_HERE = "맥에서는 안 됩니다";
const WRITE_AREAS = new Set(["attach"]);

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
const fatSafe = (rel) => String(rel).replace(/[?:*"<>|\u0000-\u001f]/g, "_");
const reject = (msg) => Promise.reject(new Error(msg));

function canWrite(dir) {
  try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch (e) { return false; }
}

function createTojesus({ store, candidates }) {
  const streams = new Map();       // 조각 읽기 handle → { fd, pos }
  const outs = new Map();          // 쓰기 handle → { fd, tmp, dst, path, size, wrote }
  let nextHandle = 1;

  const saved = () => store.get(KEY) || null;
  /** 연결되고 지금 닿는 tojesus 절대 경로 · 아니면 null */
  const dir = () => { const p = saved(); return p && isDir(p) ? p : null; };

  function statusObj() {
    const abs = saved();
    const base = { allFiles: true, picked: false, auto: !!abs, linked: !!abs };
    if (!abs) return { ...base, ok: false };
    if (!isDir(abs)) return { ...base, ok: false, way: "auto", abs };
    return { ...base, ok: true, way: "auto", writable: canWrite(abs), sd: false, where: "맥",
      path: path.basename(abs), tree: "file:" + abs, root: "", abs };
  }
  const need = () => { const d = dir(); if (!d) throw new Error("tojesus 폴더가 연결되어 있지 않습니다"); return d; };
  const inside = (rel) => { if (!safeRel(rel)) throw new Error("경로가 올바르지 않습니다"); return path.join(need(), ...rel.split("/")); };

  // ── 연결 ──
  async function status() { return statusObj(); }
  async function findDefault(o = {}) {
    const roots = candidates();
    const hit = roots.map(r => path.join(r, NAME)).find(isDir);
    if (hit) { store.set(KEY, hit); return { ...statusObj(), found: true }; }
    if (o.create && roots.length) {
      const made = path.join(roots[0], NAME);
      fs.mkdirSync(made, { recursive: true });
      store.set(KEY, made);
      return { ...statusObj(), found: true };
    }
    return { ...statusObj(), found: false, roots };
  }
  /** 고르기 창에서 고른 폴더 — 이름이 tojesus 면 그것, 아니면 그 안의 tojesus(없으면 만든다).
   *  대소문자는 가리지 않는다 — 「Tojesus」를 고르면 그 폴더를 쓴다(안에 tojesus 를 또 만들지 않는다, 최종 검토 M-7) */
  async function link(absDir) {
    const same = (n) => n.normalize("NFC").toLowerCase() === NAME;
    let target;
    if (same(path.basename(absDir))) target = absDir;
    else {
      let kids = [];
      try { kids = fs.readdirSync(absDir, { withFileTypes: true }); } catch (e) { kids = []; }
      const hit = kids.find(k => k.isDirectory() && same(k.name));
      target = path.join(absDir, hit ? hit.name : NAME);
    }
    fs.mkdirSync(target, { recursive: true });
    store.set(KEY, target);
    return { ...statusObj(), ok: true };
  }
  async function forget() { store.set(KEY, null); return { ok: true }; }

  // ── 훑기 ──
  // 기다리는 읽기(readdirSync·statSync)를 쓰지 않는다 — 구글 드라이브가 받아 오는 동안 앱 전체가 멈췄다(최종 검토 I-2)
  // 이름은 모은 꼴(NFC)로 — 맥 Finder·압축 풀기는 한글을 자모로 풀어(NFD) 둔다. 맥 저장소는 찾을 때 두 꼴을 가리지 않아
  // 돌려준 NFC 경로로 그대로 열린다(최종 검토 I-1, js/dataset-import.js 56~62 와 같은 까닭)
  async function scan(o = {}) {
    const sub = o.sub || "";
    if (sub && !safeRel(sub)) throw new Error("경로가 올바르지 않습니다");
    const rootDir = need();
    const files = [];
    let cut = false;
    const queue = [[sub ? path.join(rootDir, ...sub.split("/")) : rootDir, sub, 0]];
    while (queue.length && !cut) {
      const [d, rel, depth] = queue.shift();
      let kids;
      try { kids = await fsp.readdir(d, { withFileTypes: true }); } catch (e) { continue; }   // 못 읽는 칸은 건너뛴다
      for (const k of kids) {
        if (k.name.startsWith(".")) continue;
        const name = k.name.normalize("NFC");
        const p = rel ? rel + "/" + name : name;
        const abs = path.join(d, k.name);
        if (k.isDirectory()) { if (depth + 1 < MAX_DEPTH) queue.push([abs, p, depth + 1]); continue; }
        if (files.length >= MAX_FILES) { cut = true; break; }
        try { const st = await fsp.stat(abs); files.push({ path: p, size: st.size, mtime: st.mtimeMs }); }
        catch (e) { /* 이름이 이상한 파일 하나 */ }
      }
    }
    return { files, cut };
  }

  async function ensureDirs(o = {}) {
    const rootDir = need();
    if (!canWrite(rootDir)) return { made: [], readOnly: true };
    const made = [];
    for (const n of o.names || []) {
      if (!safeRel(n) || n.includes("/")) continue;
      const d = path.join(rootDir, n);
      if (!fs.existsSync(d)) { fs.mkdirSync(d); made.push(n); }
    }
    const mk = path.join(rootDir, MARKER);
    if (typeof o.marker === "string" && !fs.existsSync(mk)) fs.writeFileSync(mk, o.marker, "utf8");
    return { made };
  }

  // ── 조각 읽기 ──
  // owner: 연 화면(webContents id) — 그 화면이 바뀌거나 닫히면 releaseOwner 로 닫는다(최종 검토 M-4)
  async function openRead(o = {}, owner) {
    const abs = inside(o.rel);
    const fh = await fsp.open(abs, "r");
    let size;
    try { size = (await fh.stat()).size; } catch (e) { await fh.close().catch(() => {}); throw e; }
    const h = nextHandle++;
    streams.set(h, { fh, pos: 0, owner });
    return { handle: h, size };
  }
  function closeStream(h) {
    const s = streams.get(h); if (!s) return;
    streams.delete(h);
    s.fh.close().catch(() => { /* 닫기 실패는 할 일이 없다 */ });
  }
  async function readNext(o = {}) {
    const s = streams.get(o.handle);
    if (!s) throw new Error("열린 파일이 없습니다");
    const len = Math.max(1, Math.min(Number(o.length) || (1 << 20), MAX_CHUNK));
    const buf = Buffer.alloc(len);
    let off = 0;
    try {
      for (;;) {
        const { bytesRead } = await s.fh.read(buf, off, len - off, s.pos);
        if (!bytesRead) break;
        off += bytesRead; s.pos += bytesRead;
        if (off >= len) break;
      }
    } catch (e) { closeStream(o.handle); throw new Error("읽지 못했습니다: " + e.message); }
    const eof = off < len;
    if (eof) closeStream(o.handle);
    return { data: buf.subarray(0, off).toString("base64"), eof };
  }
  async function closeRead(o = {}) { closeStream(o.handle); }

  // ── attach 쓰기 ──
  function place(area, dest, size) {
    const rel = fatSafe(dest);
    const slash = rel.lastIndexOf("/");
    const subDir = slash < 0 ? "" : rel.slice(0, slash), leaf = rel.slice(slash + 1);
    const dirAbs = path.join(need(), area, ...(subDir ? subDir.split("/") : []));
    const relOf = (name) => (subDir ? subDir + "/" : "") + name;
    const sameSize = (p) => size >= 0 && isFile(p) && fs.statSync(p).size === size;
    const dot = leaf.lastIndexOf(".");
    const base = dot > 0 ? leaf.slice(0, dot) : leaf, ext = dot > 0 ? leaf.slice(dot) : "";
    for (let n = 1; n < 100; n++) {
      const name = n === 1 ? leaf : `${base} (${n})${ext}`;
      const abs = path.join(dirAbs, name);
      if (!fs.existsSync(abs)) return { dirAbs, abs, rel: relOf(name), same: false };
      if (sameSize(abs)) return { dirAbs, abs, rel: relOf(name), same: true };
    }
    throw new Error("같은 이름의 파일이 너무 많습니다: " + leaf);
  }
  // 쓰기도 기다리지 않는 쓰기(FileHandle) — 구글 드라이브 폴더에서 앱이 멈추지 않게
  async function praiseWriteBegin(o = {}, owner) {
    const area = o.area || "praise";
    if (!WRITE_AREAS.has(area)) return reject(NOT_HERE);
    if (!safeRel(o.dest)) throw new Error("경로가 올바르지 않습니다");
    const size = o.size == null ? -1 : Number(o.size);
    const at = place(area, o.dest, size);
    if (at.same) return { same: true, path: at.rel };
    await fsp.mkdir(at.dirAbs, { recursive: true });
    const tmp = at.abs + PART;
    const fh = await fsp.open(tmp, "w");
    const h = nextHandle++;
    outs.set(h, { fh, tmp, dst: at.abs, path: at.rel, size, wrote: 0, owner });
    return { handle: h, path: at.rel };
  }
  async function dropOut(h) {
    const w = outs.get(h); if (!w) return null;
    outs.delete(h);
    await w.fh.close().catch(() => { /* 이미 닫혔다 */ });
    return w;
  }
  async function praiseWriteChunk(o = {}) {
    const w = outs.get(o.handle);
    if (!w) throw new Error("열린 파일이 없습니다");
    const b = Buffer.from(String(o.data || ""), "base64");
    try { await w.fh.write(b); w.wrote += b.length; }
    catch (e) { const d = await dropOut(o.handle); if (d) await fsp.rm(d.tmp, { force: true }); throw new Error("쓰지 못했습니다: " + e.message); }
    return {};
  }
  async function praiseWriteEnd(o = {}) {
    const w = await dropOut(o.handle);
    if (!w) throw new Error("열린 파일이 없습니다");
    if (w.size >= 0 && w.wrote !== w.size) {
      await fsp.rm(w.tmp, { force: true });
      throw new Error(`크기가 맞지 않습니다(${w.wrote}/${w.size})`);
    }
    await fsp.rename(w.tmp, w.dst);
    return { path: w.path };
  }
  async function praiseWriteAbort(o = {}) {
    const w = await dropOut(o.handle);
    if (w) await fsp.rm(w.tmp, { force: true });
    return {};
  }

  /** 그 화면(owner)이 열어 둔 조각 읽기·쓰기를 모두 닫는다 — 쓰던 임시 파일은 지운다. 돌려줌: 닫은 수 */
  async function releaseOwner(owner) {
    let n = 0;
    for (const [h, s] of [...streams]) if (s.owner === owner) { closeStream(h); n++; }
    for (const [h, w] of [...outs]) if (w.owner === owner) { await dropOut(h); await fsp.rm(w.tmp, { force: true }); n++; }
    return n;
  }

  const notHere = () => reject(NOT_HERE);
  return {
    dir, link, releaseOwner,
    status, findDefault, forget, scan, ensureDirs,
    allFilesStatus: async () => ({ granted: true }),
    requestAllFiles: async () => ({ granted: true }),
    openRead, readNext, closeRead,
    praiseWriteBegin, praiseWriteChunk, praiseWriteEnd, praiseWriteAbort,
    pickZip: notHere, zipList: notHere, zipExtract: notHere, cancelExtract: notHere,
    deleteDoc: notHere, praiseCopy: notHere, attachMigrate: notHere, praiseDropPart: notHere
  };
}

module.exports = { createTojesus };
