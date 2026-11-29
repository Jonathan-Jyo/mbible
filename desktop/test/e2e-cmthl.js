"use strict";
// ─────────────────────────────────────────────────────────────────────
// 다른 기기 백업의 주석 형광펜이 맥 앱에서 보이는가 — 
//   `DESKTOP_E2E_CASE=cmthl DESKTOP_E2E_TJ=<tojesus(bethlehem/만나주석.cdb)> DESKTOP_E2E_ZIP=<웹 백업> npx electron . --e2e`
//   ① 재등록으로 만나주석을 들인다(이름 NFC) ② 웹 백업(주석 이름 NFD)을 합치기 복원 ③ 성경읽기 출 12:29 에서
//   그 주석의 형광펜을 찾는지(_cmtHlAt) · 본문 사이 주석에 칠한 낱말이 그려지는지
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin, tj, dir }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    await tj.link(dir);
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    await js("window.confirm = () => true; window.alert = () => {}; 1");
    const rep = await js("Tojesus.reregister().then(r => JSON.parse(JSON.stringify(r.db)))");
    out.rereg = rep;
    const b64 = fs.readFileSync(process.env.DESKTOP_E2E_ZIP).toString("base64");
    out.restore = await js(`(async () => {
      await BackupCore.ensureJSZip();
      const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      const r = await BackupCore.restore(new File([bin], "w.zip"), { mode: "merge" });
      localStorage.setItem("bible-reader-pos", JSON.stringify({ book: 1, chapter: 12, verse: 29 }));
      return r.scopes;
    })()`);
    await mainWin.loadURL("app://local/reader.html"); await sleep(3000);
    out.found = await js(`(async () => {
      const cmts = await listCommentaries();
      const m = cmts.find(x => _nfc(x.id) === "cmt:만나주석");
      if (!m) return { err: "만나주석 없음", ids: cmts.map(x => x.id) };
      return { id: m.id, idNfc: m.id === m.id.normalize("NFC"), at: _cmtHlAt(m.id, 2, 12, 29),
               keys: Object.keys(JSON.parse(localStorage.getItem("bible-reader-cmthl") || "{}")) .map(k => [k, k === k.normalize("NFC")]) };
    })()`);
    out.ok = !!(out.found && out.found.at && Object.keys(out.found.at).length && out.found.keys.every(([, n]) => n));
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
