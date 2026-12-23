// 이 저장소는 공개다 — 비밀 값·개인 자료가 섞이면 여기서 멈춘다(2026-12-23) — node --test scripts/public-safe.test.mjs
// 깃이 담는 파일(스테이징 포함)만 본다. 걸리면 그 파일을 빼고, 이미 푸시했다면 열쇠부터 바꾼다
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT, maxBuffer: 1 << 26 }).toString("utf8").split("\0").filter(Boolean);

export const BAD_NAME = [
  /^Backup\//i, /(^|\/)\.env(\.|$)/, /\.(pem|jks|keystore|p12|pfx)$/i, /(^|\/)(key|keystore)\.properties$/,
  /client_secret.*\.json$/i, /google_oauth.*\.json$/i, /recovery-codes/i,
  /(성경절백업|내성경절|항상예수께로[_-]?백업).*\.(zip|json)$/, /(^|\/)backup\.json$/i, /\.(webm|m4a)$/i
];
export const BAD_TEXT = {
  "비밀 열쇠": /-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----\s*[A-Za-z0-9+/]/,
  "구글 비밀": /GOCSPX-[\w-]{20,}/, "구글 API 열쇠": /AIza[0-9A-Za-z_-]{35}/,
  "깃허브 토큰": /\bgh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{40}/, "AI 열쇠": /\bsk-(ant|proj)-[\w-]{32}/, "AWS 열쇠": /\bAKIA[0-9A-Z]{16}\b/,
  "휴대전화 번호": /(?<![\d.-])01[016789][- ]\d{3,4}[- ]\d{4}(?!\d)/,
  "앱 백업 자료": /"bible-pray-(items|people|houses)"\s*:\s*"\[\{/
};
const TEXT = /\.(js|mjs|cjs|ts|json|html|css|md|txt|sh|py|java|gradle|xml|properties|yml|yaml|toml)$/i;

test("비밀·개인 자료로 보이는 이름의 파일이 없다", () => {
  const hit = files.map(f => f.normalize("NFC")).filter(f => BAD_NAME.some(r => r.test(f)));
  assert.deepEqual(hit, []);
});
test("파일 안에 비밀 값·전화번호·백업 자료가 없다", () => {
  const hit = [];
  for (const f of files) {
    if (!TEXT.test(f) || /^(lib|data\/bible)/.test(f)) continue;
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    const s = fs.readFileSync(p, "utf8");
    for (const [k, r] of Object.entries(BAD_TEXT)) if (r.test(s)) hit.push(`${k}: ${f}`);   // 값은 찍지 않는다
  }
  assert.deepEqual(hit, []);
});
