#!/usr/bin/env node
// ============================================================================
// update-key — 윈도우 업데이트 서명 열쇠 만들기·서명·확인 (v6.14.0) — 윈도우 PC 에서 쓴다
// ----------------------------------------------------------------------------
//   node desktop/scripts/update-key.mjs init            비밀 열쇠를 처음 한 번 만들고, 공개 열쇠를 lib/update-pubkey.js 에 넣는다
//   node desktop/scripts/update-key.mjs sign <설치.exe>  <설치.exe>.sig 를 만든다(build-desktop.mjs 가 윈도우 빌드 끝에 부른다)
//   node desktop/scripts/update-key.mjs verify <설치.exe> 앱이 하는 것과 같은 확인(지문까지)
//
// 비밀 열쇠 자리: 환경 변수 ATJ_UPDATE_KEY 가 있으면 그 파일, 없으면 %USERPROFILE%\.alwaystojesus\update-key.pem
//   ⚠ 이 파일은 저장소·구글 드라이브·최종본 폴더에 두지 않는다. 대표가 USB·비밀번호 관리 앱에 따로 백업한다.
//     잃어버리면 그 뒤 판은 앱 안 업데이트로 받을 수 없다 — 새 열쇠를 만들고 그 판을 한 번 손으로 설치한다
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const S = require("../lib/update-sign.js");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBKEY_FILE = path.join(HERE, "..", "lib", "update-pubkey.js");

export function keyPath() {
  return process.env.ATJ_UPDATE_KEY || path.join(os.homedir(), ".alwaystojesus", "update-key.pem");
}
export function loadPublicKeys() {
  delete require.cache[require.resolve(PUBKEY_FILE)];
  return require(PUBKEY_FILE);
}

/** 공개 열쇠 하나를 update-pubkey.js 목록에 더한 글 */
export function addPublicKey(src, pem, note) {
  const mark = "  // update-key.mjs init 이 이 줄 위에 공개 열쇠(PEM)를 더한다";
  if (!src.includes(mark)) throw new Error("update-pubkey.js 의 표시 줄을 찾지 못했습니다");
  const entry = `  // ${note}\n  ${JSON.stringify(pem.trim() + "\n")},\n`;
  return src.replace(mark, entry + mark);
}

function init() {
  const kp = keyPath();
  if (fs.existsSync(kp)) { console.error(`이미 열쇠가 있습니다: ${kp}\n바꾸려면 그 파일을 옮겨 둔 뒤 다시 하세요(옛 판이 다 바뀌기 전에는 옛 공개 열쇠를 남겨 두세요).`); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const priv = privateKey.export({ type: "pkcs8", format: "pem" });
  const pub = publicKey.export({ type: "spki", format: "pem" });
  fs.mkdirSync(path.dirname(kp), { recursive: true });
  fs.writeFileSync(kp, priv, { mode: 0o600 });
  const id = S.keyIdOf(pub);
  const src = fs.readFileSync(PUBKEY_FILE, "utf8");
  fs.writeFileSync(PUBKEY_FILE, addPublicKey(src, pub, `열쇠 ${id} — ${new Date().toISOString().slice(0, 10)} ${os.hostname()} 에서 만듦`));
  console.log(`✓ 비밀 열쇠: ${kp}  (저장소·드라이브에 두지 말 것 — 따로 백업)`);
  console.log(`✓ 공개 열쇠 ${id} 를 desktop/lib/update-pubkey.js 에 넣었습니다 → 커밋하세요`);
}

async function sign(exe) {
  const kp = keyPath();
  if (!fs.existsSync(kp)) { console.error(`비밀 열쇠가 없습니다: ${kp} — 먼저 init`); process.exit(1); }
  const m = /-(\d+\.\d+\.\d+)-x64\.exe$/.exec(path.basename(exe));
  const text = await S.signInstaller(exe, fs.readFileSync(kp, "utf8"), { version: m ? m[1] : "" });
  fs.writeFileSync(exe + S.SIG_EXT, text);
  const keys = loadPublicKeys();
  const pre = await S.precheck(exe, keys);
  if (!pre.ok || pre.unsigned) { console.error(`✗ 만든 서명을 앱의 공개 열쇠로 확인하지 못했습니다 — ${pre.why || "update-pubkey.js 가 비어 있음"}`); process.exit(1); }
  console.log(`  서명 ${path.basename(exe)}${S.SIG_EXT}  (열쇠 ${JSON.parse(text).keyId})`);
}

async function verify(exe) {
  const keys = loadPublicKeys();
  const pre = await S.precheck(exe, keys);
  if (pre.unsigned) { console.log("update-pubkey.js 가 비어 있어 서명을 보지 않습니다(넘어가는 기간)"); return; }
  if (!pre.ok) { console.error("✗ " + pre.why); process.exit(1); }
  const fin = await S.verifyStaged(exe, pre);
  if (!fin.ok) { console.error("✗ " + fin.why); process.exit(1); }
  console.log(`✓ 서명·지문 맞음 — ${path.basename(exe)} (열쇠 ${pre.sig.keyId})`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "init") init();
  else if (cmd === "sign" && arg) await sign(arg);
  else if (cmd === "verify" && arg) await verify(arg);
  else { console.error("쓰기: update-key.mjs init | sign <설치.exe> | verify <설치.exe>"); process.exit(2); }
}
