"use strict";
// ─────────────────────────────────────────────────────────────────────
// 실제 백업 파일 복원 재현 — `DESKTOP_E2E_CASE=restorefile DESKTOP_E2E_ZIP=<백업.zip> npx electron . --e2e`
//   화면의 「복원」(backup-ui) 과 같은 BackupCore.restore(합치기)를 부르고, 다시 읽은 뒤에도 열쇠가 남는지 본다
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const KEYS = ["bible-reader-marks", "bible-reader-cmthl", "bible-reader-egwhl", "bible-pray-items", "bible-user-verses", "bible-praise-items"];
module.exports = async function e2e({ app, mainWin }) {
  const out = {};
  const js = (code) => mainWin.webContents.executeJavaScript(code);
  const lens = () => js(`(${JSON.stringify(KEYS)}).map(k => [k, (localStorage.getItem(k) || "").length])`);
  try {
    if (process.env.DESKTOP_E2E_PHASE === "check") {          // 다시 켠 뒤 — 디스크에 남았는가
      await mainWin.loadURL("app://local/index.html"); await sleep(1500);
      out.afterRelaunch = await lens();
      out.allKeys = await js("Object.keys(localStorage).sort().map(k => k + ':' + localStorage.getItem(k).length)");
      out.ok = out.afterRelaunch.every(([k, n]) => n > 2);
      process.stdout.write(JSON.stringify(out) + "\n");
      return app.exit(out.ok ? 0 : 1);
    }
    const b64 = fs.readFileSync(process.env.DESKTOP_E2E_ZIP).toString("base64");
    if (process.env.DESKTOP_E2E_PHASE === "ui") {             // 화면 그대로 — 첫화면 전체 백업의 「📥 백업에서 복원」 → 파일 → [합치기] → 다시 읽기
      await mainWin.loadURL("app://local/index.html"); await sleep(1500);
      out.before = await lens();
      out.ui = await js(`(async () => {
        window.confirm = () => false; window.alert = () => {};
        const box = document.getElementById("hub-backup-ui");
        const input = box && box.querySelector('input[type=file]');
        if (!input) return { err: "복원 칸을 찾지 못함" };
        const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
        const dt = new DataTransfer(); dt.items.add(new File([bin], "b.zip", { type: "application/zip" }));
        input.files = dt.files; input.dispatchEvent(new Event("change"));
        await new Promise(r => setTimeout(r, 800));
        const m = document.querySelector(".bk-modal");               // v5.38.0 세 단추 창 — [합치기]
        const shown = m ? m.innerText.split(String.fromCharCode(10)).slice(0, 3).join(" / ") : "";
        if (m) m.querySelector('button[data-mode="merge"]').click();
        await new Promise(r => setTimeout(r, 600));
        return { modal: shown, status: box.querySelector(".bk-status").textContent };
      })()`);
      await sleep(4000);                                       // 900ms 뒤 화면을 다시 읽는다
      out.afterUi = await lens();
      out.url = mainWin.webContents.getURL();
      out.ok = out.afterUi.every(([k, n]) => n > 2);
      process.stdout.write(JSON.stringify(out) + "\n");
      return app.exit(out.ok ? 0 : 1);
    }
    await mainWin.loadURL("app://local/index.html"); await sleep(1500);
    out.before = await lens();
    out.restore = await js(`(async () => {
      if (!(await BackupCore.ensureJSZip())) return { err: "JSZip 없음" };
      const bin = Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0));
      try { const r = await BackupCore.restore(new File([bin], "b.zip", { type: "application/zip" }), { mode: "merge" }); return JSON.parse(JSON.stringify(r)); }
      catch (e) { return { err: String(e && e.stack || e) }; }
    })()`);
    out.afterRestore = await lens();
    if (process.env.DESKTOP_E2E_PHASE === "restore-quit") {   // 복원하자마자 창을 닫아 앱을 끝낸다(사람이 복원 뒤 바로 끄는 것과 같다)
      process.stdout.write(JSON.stringify(out) + "\n");
      await sleep(1000);
      return mainWin.close();
    }
    await mainWin.loadURL("app://local/index.html"); await sleep(2000);
    out.afterReload = await lens();
    await mainWin.loadURL("app://local/reader.html"); await sleep(3000);
    out.afterReader = await lens();
    out.ok = out.afterReader.every(([k, n]) => n > 2);
  } catch (e) { out.ok = false; out.error = String(e && e.stack || e); }
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
