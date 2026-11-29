"use strict";
// 창 크기·자리 기억 실물 시험 — `DESKTOP_E2E_CASE=window DESKTOP_E2E_PHASE=set|check DESKTOP_USER_DATA=<빈 폴더> npx electron . --e2e`
//   set: 창을 옮기고 크기를 바꾼 뒤 창을 닫는다(앱이 끝난다) · check: 다시 켜서 같은 자리·크기로 열렸는지
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const WANT = { x: 140, y: 90, width: 610, height: 880 };
module.exports = async function e2e({ app, mainWin }) {
  const out = {};
  if (process.env.DESKTOP_E2E_PHASE === "set") {
    mainWin.setBounds(WANT); await sleep(1200);
    out.set = mainWin.getBounds();
    process.stdout.write(JSON.stringify(out) + "\n");
    return mainWin.close();
  }
  out.got = mainWin.getBounds();
  out.ok = ["x", "y", "width", "height"].every(k => Math.abs(out.got[k] - WANT[k]) <= 2);
  process.stdout.write(JSON.stringify(out) + "\n");
  app.exit(out.ok ? 0 : 1);
};
