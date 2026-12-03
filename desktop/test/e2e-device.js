"use strict";
// ─────────────────────────────────────────────────────────────────────
// 기기 사이 백업 옮기기(v5.42.0, 2026-12-03 대표 피드백 1~4) 실물 시험 —
//   `DESKTOP_E2E_CASE=device DESKTOP_E2E_TJ=<빈 폴더> DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   ① 같은 자료가 NFD·NFC 두 벌로 저장돼 있어도 자료 목록에는 한 번만(NFC) 나온다
//   ② 다른 기기 백업을 합치기 복원해도 그 기기의 찬미가 음원 목록은 따라오지 않고, 같은 제목의 찬양은 한 줄이다
//   ③ 「Praise」처럼 대문자로 적은 구역 폴더도 재등록이 읽는다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.confirm = () => false; window.alert = () => {}; 1");
    // ① NFD 두 벌
    await js(`(async () => {
      const N = (s) => s.normalize("NFD");
      const b = new Uint8Array([1, 2, 3]);
      await BdbStore.save(N("cmt:만나주석"), N("만나주석"), b);
      await BdbStore.save("cmt:만나주석", "만나주석", b);
      await BdbStore.save(N("bdb:개역한글"), N("개역한글"), b);
      localStorage.setItem("bible-bdb-meta", JSON.stringify([{ id: N("cmt:만나주석") }, { id: "cmt:만나주석" }, { id: N("bdb:개역한글") }]));
      return 1;
    })()`);
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    out.list = await js(`BdbStore.list().then(l => l.map(x => [x.id, x.id === x.id.normalize("NFC")]))`);
    out.bytes = await js(`BdbStore.getBytes("bdb:개역한글").then(b => b ? b.byteLength || b.length : 0)`);
    const ids = out.list.map(([id]) => id);
    const ok1 = out.list.every(([, n]) => n) && new Set(ids).size === ids.length && ids.length === 2 && out.bytes === 3;
    // ② 다른 기기의 백업
    out.restore = await js(`(async () => {
      if (!(await BackupCore.ensureJSZip())) return { err: "JSZip 없음" };
      localStorage.setItem("bible-hymn-folder-idx2", JSON.stringify({ mr: { 1: { a: 1 } }, song: {} }));
      localStorage.setItem("bible-praise-items", JSON.stringify([{ id: "old1", title: "주 하나님 지으신 모든 세계", hasAudio: false, src: { at: "tj", path: "옛앨범/곡.mp3" }, favorite: true }]));
      const zip = await BackupCore.create(BackupCore.ALL_SCOPES, { includeHeavy: false });
      const blob = await zip.generateAsync({ type: "blob" });
      localStorage.removeItem("bible-hymn-folder-idx2");
      localStorage.setItem("bible-praise-items", JSON.stringify([{ id: "new1", title: "주 하나님 지으신 모든 세계", hasAudio: true, src: { at: "tj", path: "앨범/곡.mp3" } }]));
      await BackupCore.restore(new File([blob], "다른기기.zip", { type: "application/zip" }), { mode: "merge" });
      const items = JSON.parse(localStorage.getItem("bible-praise-items") || "[]");
      return { hymnIdx: localStorage.getItem("bible-hymn-folder-idx2"), items: items.map(x => [x.id, !!x.favorite]) };
    })()`);
    const ok2 = out.restore.hymnIdx == null && out.restore.items.length === 1 && out.restore.items[0][0] === "new1" && out.restore.items[0][1] === true;
    // ③ 대문자 구역
    fs.mkdirSync(path.join(dir, "Tojesus", "Praise", "앨범"), { recursive: true });
    fs.writeFileSync(path.join(dir, "Tojesus", "Praise", "앨범", "곡.mp3"), "x");
    await tj.link(path.join(dir, "Tojesus"));
    out.rereg = await js("Tojesus.reregister().then(r => ({ counts: r.counts, stray: r.stray, praise: { total: r.praise.total, gone: r.praise.gone } }))");
    const ok3 = out.rereg.counts.praise === 1 && out.rereg.stray.length === 0 && out.rereg.praise.gone === 0;
    out.checks = { nfd: ok1, restore: ok2, upper: ok3 };
    out.ok = ok1 && ok2 && ok3;
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
