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
const { safeRel, resolveNfc } = require("./rules.js");

const KEY = "tojesus";
const NAME = "tojesus";
const MARKER = "tojesus.json";
const PART = ".praise-part";
const MAX_DEPTH = 8, MAX_FILES = 60000;      // 안드로이드와 같다
const MAX_CHUNK = 4 << 20;
const NOT_HERE = "데스크톱에서는 안 됩니다";
const WRITE_AREAS = new Set(["attach"]);
const LINKS_KEY = "fileLinks";
const LINK_NEXT = "nextLinkId";
const LINK_PREFIX = "_link_/";
const FLINK_KEY = "folderLinks";
const FLINK_NEXT = "nextFolderLinkId";

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch (e) { return false; } };
const fatSafe = (rel) => String(rel).replace(/[?:*"<>|\u0000-\u001f]/g, "_");
const reject = (msg) => Promise.reject(new Error(msg));
// 새 파일 이름으로 쓸 수 있나 — 폴더 구분·FAT(SD카드)에서 못 쓰는 글자·숨은 이름(.)·너무 긴 이름은 안 된다(안드로이드와 같다)
const okLeaf = (n) => typeof n === "string" && n.trim() === n && n.length > 0 && Buffer.byteLength(n) <= 255 &&
  !n.startsWith(".") && !/[\\/?:*"<>|\u0000-\u001f]/.test(n);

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
    return { ...base, ok: true, way: "auto", writable: canWrite(abs), sd: false, where: process.platform === "win32" ? "윈도우" : "맥",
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
    // 등록된 외부 파일도 포함 (루트 훑기일 때만)
    if (!sub) {
      const links = store.get(LINKS_KEY) || [];
      for (const l of links) {
        if (!isFile(l.abs)) continue;
        try {
          const st = await fsp.stat(l.abs);
          files.push({ path: LINK_PREFIX + l.id + "/" + l.name, size: st.size, mtime: st.mtimeMs });
        } catch (e) { /* 사라진 파일 */ }
      }
    }
    // 등록된 외부 폴더도 포함 (해당 target 하위 폴더에 매핑) — tojesus 폴더 내용과 겹치면 건너뛴다
    const flinks = store.get(FLINK_KEY) || [];
    if (flinks.length) {
      const existing = new Set(files.map(f => f.path.normalize("NFC").toLowerCase()));
      for (const fl of flinks) {
        if (cut) break;
        if (!isDir(fl.abs)) continue;
        if (sub) {
          const subTop = sub.split("/")[0].normalize("NFC").toLowerCase();
          if (subTop !== fl.target.normalize("NFC").toLowerCase()) continue;
        }
        const flQueue = [[fl.abs, "", 0]];
        while (flQueue.length && !cut) {
          const [d, rel, depth] = flQueue.shift();
          let kids;
          try { kids = await fsp.readdir(d, { withFileTypes: true }); } catch (e) { continue; }
          for (const k of kids) {
            if (k.name.startsWith(".")) continue;
            const name = k.name.normalize("NFC");
            const p = rel ? rel + "/" + name : name;
            const absFile = path.join(d, k.name);
            if (k.isDirectory()) { if (depth + 1 < MAX_DEPTH) flQueue.push([absFile, p, depth + 1]); continue; }
            if (files.length >= MAX_FILES) { cut = true; break; }
            const scanPath = fl.target + "/" + p;
            if (existing.has(scanPath.normalize("NFC").toLowerCase())) continue;
            try {
              const st = await fsp.stat(absFile);
              files.push({ path: scanPath, size: st.size, mtime: st.mtimeMs });
              existing.add(scanPath.normalize("NFC").toLowerCase());
            } catch (e) { /* 이름이 이상한 파일 */ }
          }
        }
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
    let abs;
    if (o.rel && o.rel.startsWith(LINK_PREFIX)) {
      const rest = o.rel.slice(LINK_PREFIX.length);
      const slash = rest.indexOf("/");
      const id = Number(slash >= 0 ? rest.slice(0, slash) : rest);
      const links = store.get(LINKS_KEY) || [];
      const link = links.find(l => l.id === id);
      if (!link) throw new Error("등록된 파일을 찾을 수 없습니다");
      if (!isFile(link.abs)) throw new Error("파일이 사라졌습니다: " + link.name);
      abs = link.abs;
    } else {
      abs = inside(o.rel);
      if (!isFile(abs)) {
        const seg = o.rel.split("/");
        // 맥에서 옮긴 자모 분리(NFD) 이름 — scan 이 돌려준 NFC 경로로는 윈도우에서 안 열린다
        const real = await resolveNfc(need(), seg);
        if (real && isFile(real)) abs = real;
        else if (seg.length >= 2) {
          const target = seg[0].normalize("NFC").toLowerCase();
          const rest = seg.slice(1);
          const flinks = store.get(FLINK_KEY) || [];
          for (const fl of flinks) {
            if (fl.target.normalize("NFC").toLowerCase() !== target) continue;
            const tryAbs = await resolveNfc(fl.abs, rest);
            if (tryAbs && isFile(tryAbs)) { abs = tryAbs; break; }
          }
        }
      }
    }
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

  // ── 파일 위치 등록 (외부 파일을 옮기지 않고 경로만 기억) ──
  async function addFileLinks(o = {}) {
    const paths = o.paths || [];
    const links = store.get(LINKS_KEY) || [];
    const added = [];
    for (const abs of paths) {
      if (!isFile(abs)) continue;
      if (links.some(l => l.abs === abs)) continue;
      const name = path.basename(abs);
      let st;
      try { st = await fsp.stat(abs); } catch (e) { continue; }
      const id = store.get(LINK_NEXT) || 1;
      store.set(LINK_NEXT, id + 1);
      links.push({ id, abs, name, size: st.size, mtime: st.mtimeMs });
      added.push({ id, name, abs });
    }
    store.set(LINKS_KEY, links);
    return { added, total: links.length };
  }
  async function removeFileLink(o = {}) {
    const links = store.get(LINKS_KEY) || [];
    const idx = o.id != null ? links.findIndex(l => l.id === o.id) : links.findIndex(l => l.abs === o.abs);
    if (idx < 0) return { removed: false };
    const removed = links.splice(idx, 1)[0];
    store.set(LINKS_KEY, links);
    return { removed: true, name: removed.name };
  }
  async function listFileLinks() {
    const links = store.get(LINKS_KEY) || [];
    return { links: links.map(l => ({ ...l, exists: isFile(l.abs) })) };
  }

  // ── 폴더별 연결 (외부 폴더를 tojesus 하위 구역에 매핑) ──
  async function addFolderLink(o = {}) {
    if (!o.abs || !o.target) return { added: false, reason: "missing" };
    if (!isDir(o.abs)) return { added: false, reason: "not_found" };
    const links = store.get(FLINK_KEY) || [];
    const tgt = o.target.normalize("NFC").toLowerCase();
    if (links.some(l => l.abs === o.abs && l.target.normalize("NFC").toLowerCase() === tgt))
      return { added: false, reason: "already" };
    const id = store.get(FLINK_NEXT) || 1;
    store.set(FLINK_NEXT, id + 1);
    links.push({ id, abs: o.abs, target: o.target, name: path.basename(o.abs) });
    store.set(FLINK_KEY, links);
    return { added: true, id, name: path.basename(o.abs), target: o.target };
  }
  async function removeFolderLink(o = {}) {
    const links = store.get(FLINK_KEY) || [];
    const idx = links.findIndex(l => l.id === o.id);
    if (idx < 0) return { removed: false };
    const removed = links.splice(idx, 1)[0];
    store.set(FLINK_KEY, links);
    return { removed: true, name: removed.name, target: removed.target };
  }
  async function listFolderLinks() {
    const links = store.get(FLINK_KEY) || [];
    return { links: links.map(l => ({ ...l, exists: isDir(l.abs) })) };
  }

  // ── 자료 넣기(파일 › tojesus로 자료 넣기) — 고른 파일을 tojesus 구역 폴더로 복사한다 ──
  //   행선지(dest)는 화면이 DatasetImport.placeEntry · destForAsk 로 정해 보낸다. 여기서는 안전하게 쓰기만 한다:
  //   임시 이름(…tj-part)으로 다 쓴 뒤 이름을 바꾸고(끊겨도 잘린 파일이 남지 않게), 원본의 수정 날짜를 지킨다
  //   (재등록이 날짜로 새것을 가린다). 같은 크기·날짜면 건너뛰고, 폴더 쪽이 더 새것이면 덮지 않는다
  const IMPORT_AREAS = new Set(["bethlehem", "a_bible", "e_books", "a_books", "mr_hymnal", "praise", "a_sermon", "_inbox"]);
  const IMPORT_PART = ".tj-part";
  const SKIP_NAME = (n) => n.startsWith(".") || n === "__MACOSX" || /^(thumbs\.db|desktop\.ini)$/i.test(n);
  let importCancel = false;

  /** 고른 폴더 아래 파일들 — rel 은 고른 폴더 기준(「/」) */
  async function importWalk(rootAbs) {
    const files = [];
    let cut = false;
    async function walk(abs, rel, depth) {
      if (depth > 16 || files.length >= 20000) { cut = true; return; }
      let ents;
      try { ents = await fsp.readdir(abs, { withFileTypes: true }); } catch (e) { return; }
      for (const d of ents) {
        if (SKIP_NAME(d.name)) continue;
        const a = path.join(abs, d.name), r = rel ? rel + "/" + d.name : d.name;
        if (d.isDirectory()) await walk(a, r, depth + 1);
        else if (d.isFile()) {
          try { const st = await fsp.stat(a); files.push({ abs: a, rel: r, size: st.size, mtime: Math.round(st.mtimeMs) }); } catch (e) { /* 읽지 못하는 파일 */ }
          if (files.length >= 20000) { cut = true; return; }
        }
      }
    }
    await walk(rootAbs, "", 0);
    return { root: rootAbs, rootName: path.basename(rootAbs), files, cut };
  }
  async function importFiles(absList) {
    const files = [];
    for (const a of absList) {
      try { const st = await fsp.stat(a); if (st.isFile()) files.push({ abs: a, rel: path.basename(a), size: st.size, mtime: Math.round(st.mtimeMs) }); } catch (e) { /* 사라진 파일 */ }
    }
    return { root: null, rootName: "", files, cut: false };
  }

  /** items: [{ abs, dest }] — dest 는 tojesus 안 상대 경로(맨 앞이 구역) · progress({ i, n, name, bytes, total }) */
  async function importCopy(o = {}, progress) {
    const root = need();
    if (!canWrite(root)) throw new Error("tojesus 폴더에 쓸 수 없습니다(읽기 전용)");
    const items = Array.isArray(o.items) ? o.items : [];
    const rep = { copied: 0, same: 0, newer: 0, failed: [], bytes: 0, cancelled: false };
    const total = items.reduce((a, x) => a + (Number(x.size) || 0), 0);
    importCancel = false;
    let i = 0;
    for (const it of items) {
      i++;
      if (importCancel) { rep.cancelled = true; break; }
      const dest = fatSafe(String(it.dest || "").normalize("NFC"));
      const leaf = dest.split("/").pop();
      if (progress) progress({ i, n: items.length, name: leaf, bytes: rep.bytes, total });
      try {
        if (!safeRel(dest) || !IMPORT_AREAS.has(dest.split("/")[0])) throw new Error("넣을 수 없는 자리입니다: " + dest);
        const src = String(it.abs || "");
        const sst = await fsp.stat(src);
        if (!sst.isFile()) throw new Error("파일이 아닙니다");
        const dst = path.join(root, ...dest.split("/"));
        if (path.resolve(dst).toLowerCase() === path.resolve(src).toLowerCase()) { rep.same++; continue; }
        let dstSt = null;
        try { dstSt = await fsp.stat(dst); } catch (e) { /* 없다 */ }
        if (dstSt) {
          if (dstSt.size === sst.size && Math.abs(dstSt.mtimeMs - sst.mtimeMs) < 2000) { rep.same++; rep.bytes += sst.size; continue; }
          if (dstSt.mtimeMs > sst.mtimeMs + 2000) { rep.newer++; rep.bytes += sst.size; continue; }
        }
        await fsp.mkdir(path.dirname(dst), { recursive: true });
        const tmp = dst + IMPORT_PART;
        await fsp.copyFile(src, tmp);
        await fsp.utimes(tmp, sst.atime, sst.mtime);
        await fsp.rename(tmp, dst);
        rep.copied++; rep.bytes += sst.size;
      } catch (e) {
        rep.failed.push(`${leaf} — ${(e && e.message) || e}`);
        try { await fsp.unlink(path.join(root, ...dest.split("/")) + IMPORT_PART); } catch (e2) { /* 임시 파일이 없다 */ }
      }
    }
    if (progress) progress({ i: items.length, n: items.length, name: "", bytes: rep.bytes, total, done: true });
    return rep;
  }
  async function importStop() { importCancel = true; return {}; }

  // ── 제자리로 옮기기(A1, v6.5.0) — 재등록이 묻고 부른다. 옮기기만 하고 이름은 그대로, 날짜도 그대로(다시 들이지 않게)
  //   { from, to }: tojesus 안 경로 → { ok } · { ok:false, why: "exists"(자리에 이미 있음 — 덮어쓰지 않는다) | "missing" | 까닭 }
  async function moveFile(o = {}) {
    let src = inside(o.from);
    const dst = inside(o.to);
    if (!isFile(src)) {                                  // 맥에서 옮긴 자모 분리(NFD) 이름
      const real = await resolveNfc(need(), String(o.from).split("/"));
      if (real && isFile(real)) src = real; else return { ok: false, why: "missing" };
    }
    if (fs.existsSync(dst)) return { ok: false, why: "exists" };
    try {
      await fsp.mkdir(path.dirname(dst), { recursive: true });
      try { await fsp.rename(src, dst); }
      catch (e) {
        if (e.code !== "EXDEV") throw e;                 // 다른 디스크면 복사 뒤 지우기(날짜는 옮겨 붙인다)
        const st = await fsp.stat(src);
        await fsp.copyFile(src, dst, fs.constants.COPYFILE_EXCL);
        await fsp.utimes(dst, st.atime, st.mtime);
        await fsp.unlink(src);
      }
      return { ok: true };
    } catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
  }

  // ── 파일 이름 바꾸기(v6.16.0 — 매일찬양 곡의 음원 파일 이름, 같은 폴더 안에서만) ──
  //   { rel, name }: tojesus 안 파일 경로와 새 파일 이름(폴더 없이) → { ok, rel: 새 경로 }
  //   · { ok:false, why: "badName"(쓸 수 없는 글자·빈 이름) | "missing" | "exists"(같은 이름이 이미 있다 — 덮어쓰지 않는다) | 까닭 }
  //   대소문자만 바꾸는 것(맥 디스크는 대소문자를 가리지 않는다)은 같은 파일이므로 그대로 바꾼다
  async function renameFile(o = {}) {
    const name = String(o.name || "").normalize("NFC");
    if (!okLeaf(name)) return { ok: false, why: "badName" };
    let src = inside(o.rel);
    if (!isFile(src)) {                                  // 맥에서 옮긴 자모 분리(NFD) 이름
      const real = await resolveNfc(need(), String(o.rel).split("/"));
      if (real && isFile(real)) src = real; else return { ok: false, why: "missing" };
    }
    const segs = String(o.rel).split("/");
    const rel = [...segs.slice(0, -1), name].join("/");
    const dst = path.join(path.dirname(src), name);
    if (path.basename(src) === name) return { ok: true, rel };
    try {
      if (fs.existsSync(dst)) {
        const a = fs.statSync(src), b = fs.statSync(dst);
        if (a.ino !== b.ino || a.dev !== b.dev) return { ok: false, why: "exists" };
      }
      await fsp.rename(src, dst);
      return { ok: true, rel };
    } catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
  }

  // ── 구역 폴더 이름 바꾸기(v6.14.0 — audiobible → a_bible 등, 재등록이 묻고 부른다) ──
  //   { from, to }: 맨 위 폴더 이름 → { ok } · { ok:false, why: "missing" | "exists"(새 이름에 파일이 있다 — 파일마다 옮긴다) | 까닭 }
  //   새 이름 폴더가 비어 있으면(파일 없이 빈 칸만) 지우고 바꾼다
  //   못 읽거나 너무 깊으면 「있다」로 본다 — 지우지 않게(v6.14.0 검토 M1)
  const hasFiles = (abs, depth = 0) => {
    if (depth > 16) return true;
    let kids;
    try { kids = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { return true; }
    return kids.some(k => (k.isDirectory() ? hasFiles(path.join(abs, k.name), depth + 1) : !k.name.startsWith(".")));
  };
  async function renameDir(o = {}) {
    if (!safeRel(o.from) || !safeRel(o.to) || String(o.from).includes("/") || String(o.to).includes("/")) return { ok: false, why: "경로가 올바르지 않습니다" };
    const src = inside(o.from), dst = inside(o.to);
    if (!isDir(src)) return { ok: false, why: "missing" };
    try {
      if (fs.existsSync(dst)) {
        if (!isDir(dst) || hasFiles(dst)) return { ok: false, why: "exists" };
        await fsp.rm(dst, { recursive: true, force: true });           // 파일 없는 빈 칸(.DS_Store 같은 숨은 파일뿐)
      }
      await fsp.rename(src, dst);
      return { ok: true };
    } catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
  }
  // { rel } 폴더에 파일이 하나도 없으면 지운다(빈 하위 칸까지) → { ok } · { ok:false, why: "missing" | "notEmpty" }
  async function dropEmptyDir(o = {}) {
    if (!safeRel(o.rel)) return { ok: false, why: "경로가 올바르지 않습니다" };
    const abs = inside(o.rel);
    if (!isDir(abs)) return { ok: false, why: "missing" };
    if (hasFiles(abs)) return { ok: false, why: "notEmpty" };
    try { await fsp.rm(abs, { recursive: true, force: true }); return { ok: true }; }
    catch (e) { return { ok: false, why: (e && e.message) || String(e) }; }
  }
  // 폴더 연결(외부 폴더 → 구역)의 옛 구역 이름을 새 이름으로 — js/tj-areas.js 의 LEGACY 와 같은 표
  const LEGACY = { audiobible: "a_bible", ebooks: "e_books", egwbooks: "e_books", audioegw: "a_books", audiosermon: "a_sermon", sdahymnal: "mr_hymnal" };
  (function renameLinkTargets() {
    const links = store.get(FLINK_KEY) || [];
    let changed = false;
    const out = links.map(l => {
      const k = String(l.target || "").normalize("NFC").toLowerCase(), nk = LEGACY[k];
      if (!nk) return l;
      changed = true;
      return { ...l, target: nk };
    });
    if (changed) store.set(FLINK_KEY, out);
  })();

  const notHere = () => reject(NOT_HERE);
  return {
    moveFile, renameFile, renameDir, dropEmptyDir,
    importWalk, importFiles, importCopy, importStop,
    dir, link, releaseOwner,
    status, findDefault, forget, scan, ensureDirs,
    allFilesStatus: async () => ({ granted: true }),
    requestAllFiles: async () => ({ granted: true }),
    openRead, readNext, closeRead,
    addFileLinks, removeFileLink, listFileLinks,
    addFolderLink, removeFolderLink, listFolderLinks,
    praiseWriteBegin, praiseWriteChunk, praiseWriteEnd, praiseWriteAbort,
    pickZip: notHere, zipList: notHere, zipExtract: notHere, cancelExtract: notHere,
    deleteDoc: notHere, praiseCopy: notHere, attachMigrate: notHere, praiseDropPart: notHere
  };
}

module.exports = { createTojesus };
