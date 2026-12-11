"use strict";
// ─────────────────────────────────────────────────────────────────────
// HymnTree 맥·데스크톱 판(일부) — tojesus 안의 한 칸을 찬미가 음원(slot "hymn") ·
// 매일찬양 모으기(slot "music") 자리로 삼는다. 그 자리에서 읽기만 한다(설계 7-2).
//   안드로이드 HymnTreePlugin 의 파일 길(adopt 로 넘겨받은 칸)과 같은 결과를 준다.
//   소리는 /_tojesus_/<칸>/<경로> 로 — app:// 처리기가 건너뛰기까지 받아 흘려 준다.
//   폴더를 따로 고르는 일(pick)·알맹이 읽기(read·openRead…)는 맥에서는 하지 않는다 —
//   hymn-folder.js 는 read 가 실패하면 null 로 넘어간다.
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { safeRel, AUDIO_EXT } = require("./rules.js");

const MAX_DEPTH = 6, MAX_FILES = 40000;
const NOT_HERE = "데스크톱에서는 안 됩니다";
const NO_PICK = "데스크톱에서는 안 됩니다 — 찬미가 음원은 tojesus/mr_hymnal 에 두고 첫화면 ⚙ 설정 › 파일관리 › 🔄 재등록을 하세요";
const keyOf = (o) => "hymntree." + ((o && o.slot) || "hymn");
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } };

function createHymnTree({ store, tojesusDir }) {
  /** 그 칸의 { tj, sub, abs } · 칸이 없거나 닿지 않으면 null */
  function place(o) {
    const sub = store.get(keyOf(o));
    const tj = tojesusDir();
    if (!sub || !tj) return null;
    const abs = path.join(tj, ...sub.split("/"));
    return isDir(abs) ? { tj, sub, abs } : null;
  }
  const need = (o) => { const p = place(o); if (!p) throw new Error("고른 폴더가 없습니다"); return p; };

  async function adopt(o = {}) {
    if (!safeRel(o.sub)) throw new Error("자리가 올바르지 않습니다");
    store.set(keyOf(o), o.sub);
    return { ok: true, name: o.sub };
  }
  async function saved(o = {}) {
    const p = place(o);
    if (!p) return { ok: false };
    return { ok: true, uri: "file:" + p.tj, name: p.sub.split("/").pop(), tojesus: true, local: true };
  }
  async function forget(o = {}) { store.set(keyOf(o), null); return { ok: true }; }

  async function list(o = {}) {
    const p = need(o);
    const files = [];
    let cut = false;
    const queue = [[p.abs, "", 0]];
    while (queue.length && !cut) {
      const [d, rel, depth] = queue.shift();
      let kids;
      try { kids = await fsp.readdir(d, { withFileTypes: true }); } catch (e) { continue; }   // 기다리는 읽기 쓰지 않음(검토 I-2)
      for (const k of kids) {
        if (k.name.startsWith(".")) continue;
        const r = rel ? rel + "/" + k.name.normalize("NFC") : k.name.normalize("NFC");   // 자모 분리 이름도 NFC 로(검토 I-1)
        if (k.isDirectory()) { if (depth + 1 < MAX_DEPTH) queue.push([path.join(d, k.name), r, depth + 1]); continue; }
        if (!AUDIO_EXT.test(k.name)) continue;
        if (files.length >= MAX_FILES) { cut = true; break; }
        files.push(r);
      }
    }
    return { files, count: files.length, cut, slow: false, local: true, name: p.sub.split("/").pop() };
  }

  async function uri(o = {}) {
    const p = need(o);
    if (!safeRel(o.rel)) throw new Error("고른 폴더가 없습니다");
    return { uri: "/_tojesus_/" + (p.sub + "/" + o.rel).split("/").map(encodeURIComponent).join("/") };
  }

  const notHere = () => Promise.reject(new Error(NOT_HERE));
  return { adopt, saved, forget, list, uri, pick: () => Promise.reject(new Error(NO_PICK)), read: notHere, openRead: notHere, readNext: notHere, closeRead: notHere };
}

module.exports = { createHymnTree };
