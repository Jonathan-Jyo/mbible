"use strict";
// ─────────────────────────────────────────────────────────────────────
// 맥 판 백업 복원 실물 시험 — `DESKTOP_E2E_CASE=backup npx electron . --e2e`
//   기록을 하나 두고 → 전체 백업 압축을 만들고 → 기록을 모두 지운 뒤(새로 깐 맥 앱과 같다)
//   → 그 압축을 「복원」 하면 기록이 돌아온다. 백업 형식은 안드로이드·브라우저와 같은 BackupCore
// ─────────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
module.exports = async function e2e({ app, mainWin }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  try {
    await mainWin.loadURL("app://local/pray.html"); await sleep(1500);
    out.result = await js(`(async () => {
      const KEY = "bible-pray-items";
      const mark = [{ id: "e2e-" + Date.now(), title: "맥 판 복원 시험 기도", createdAt: Date.now() }];
      localStorage.setItem(KEY, JSON.stringify(mark));
      if (!(await BackupCore.ensureJSZip())) return { err: "JSZip 없음" };
      const zip = await BackupCore.create(BackupCore.ALL_SCOPES, { includeHeavy: false });
      const blob = await zip.generateAsync({ type: "blob" });
      localStorage.clear();
      const gone = localStorage.getItem(KEY) == null;
      const r = await BackupCore.restore(new File([blob], "시험백업.zip", { type: "application/zip" }), { mode: "merge" });
      const back = JSON.parse(localStorage.getItem(KEY) || "[]");
      return { size: blob.size, gone, restored: back.some(x => x.id === mark[0].id), r: JSON.parse(JSON.stringify(r || {})) };
    })()`);
    out.ok = !!(out.result && out.result.gone && out.result.restored);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
