"use strict";
// ─────────────────────────────────────────────────────────────────────
// 윈도우 업데이트 서명의 공개 열쇠 (v6.14.0) — lib/update-sign.js 가 쓴다
//   · 비어 있으면 서명을 보지 않는다(넘어가는 기간 — 아직 윈도우 PC 에서 열쇠를 만들지 않음)
//   · 윈도우 PC 에서 `node desktop/scripts/update-key.mjs init` 을 한 번 돌리면 비밀 열쇠를
//     %USERPROFILE%\.alwaystojesus\update-key.pem 에 만들고, 여기 목록에 공개 열쇠를 넣는다 → 커밋
//   · 열쇠를 바꿀 때는 새 것을 더하고, 옛 판이 다 바뀐 뒤 옛 것을 뺀다(여러 개면 하나만 맞으면 된다)
//   · 공개 열쇠는 비밀이 아니다 — 저장소에 두어도 된다. 비밀 열쇠(update-key.pem)는 절대 넣지 않는다
// ─────────────────────────────────────────────────────────────────────
module.exports = [
  // 열쇠 0a2ab79977b7d23e — 2026-12-10 Chambit-HPz800 에서 만듦
  "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAQ85vpRHmUhj5RzG4u4OyptW9q8xk2PlgOlL3KHCjtJw=\n-----END PUBLIC KEY-----\n",
  // update-key.mjs init 이 이 줄 위에 공개 열쇠(PEM)를 더한다
];
