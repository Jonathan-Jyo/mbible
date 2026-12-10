"use strict";
// ─────────────────────────────────────────────────────────────────────
// 윈도우 업데이트 설치 파일의 서명(ed25519) — 만들기·확인 (v6.14.0, 대표 결정 「(나) 서명 목록」 12-10)
//   · 윈도우 PC 에서 빌드할 때 비밀 열쇠로 「파일 이름 · 크기 · SHA-256」 에 서명해 설치 파일 옆에 <설치 파일>.sig 를 둔다
//   · 앱에는 공개 열쇠만 들어 있다(lib/update-pubkey.js). 서명이 맞아야만 관리자 권한으로 설치한다
//   · 비밀 열쇠는 윈도우 PC 의 %USERPROFILE%\.alwaystojesus\update-key.pem — 저장소·드라이브에 두지 않는다
// .sig 는 JSON: { v:1, name, version, size, sha256, keyId, sig(base64) }
// ─────────────────────────────────────────────────────────────────────
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const crypto = require("node:crypto");
const path = require("node:path");

const SIG_EXT = ".sig";
const SIG_MAX = 16 * 1024;   // 서명 파일이 이보다 크면 서명 파일이 아니다

/** 서명하는 글 — 이름은 NFC 로(드라이브·맥을 거치며 자모가 풀려도 같은 글이 되게) */
function message({ name, size, sha256 }) {
  return Buffer.from(`AlwaysToJesus-update/1\n${String(name).normalize("NFC")}\n${size}\n${String(sha256).toLowerCase()}\n`, "utf8");
}
/** 공개 열쇠의 짧은 이름 — 어느 열쇠로 서명했는지(열쇠를 바꿀 때 구분) */
function keyIdOf(publicKeyPem) {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: "spki", format: "der" });
  return crypto.createHash("sha256").update(der).digest("hex").slice(0, 16);
}
function sha256File(abs) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(abs).on("error", reject).on("data", (c) => h.update(c)).on("end", () => resolve(h.digest("hex")));
  });
}

/** 설치 파일 하나에 서명 — .sig 의 글(JSON) 을 돌려준다 */
async function signInstaller(abs, privateKeyPem, { version = "" } = {}) {
  const st = await fsp.stat(abs);
  const name = path.basename(abs).normalize("NFC");
  const sha256 = await sha256File(abs);
  const key = crypto.createPrivateKey(privateKeyPem);
  const pub = crypto.createPublicKey(key).export({ type: "spki", format: "pem" });
  const sig = crypto.sign(null, message({ name, size: st.size, sha256 }), key).toString("base64");
  return JSON.stringify({ v: 1, name, version, size: st.size, sha256, keyId: keyIdOf(pub), sig }, null, 2) + "\n";
}

/** .sig 글을 풀어 본다 — 꼴이 틀리면 null */
function parseSig(text) {
  try {
    const o = JSON.parse(String(text));
    if (o && o.v === 1 && typeof o.name === "string" && Number.isFinite(o.size) && /^[0-9a-f]{64}$/i.test(o.sha256) && typeof o.sig === "string") return o;
  } catch (e) { /* 꼴이 틀림 */ }
  return null;
}

/**
 * 미리 보기 — 설치 파일 옆 .sig 가 있고, 이름·크기가 맞고, 서명이 맞는 열쇠가 있나(지문은 아직 안 본다 — 통째로 읽기 전에)
 * keys: 공개 열쇠 PEM 들. 비어 있으면 { ok:true, unsigned:true } — 아직 열쇠를 넣지 않은 판(넘어가는 기간)
 */
async function precheck(abs, keys) {
  if (!keys || !keys.length) return { ok: true, unsigned: true };
  let text;
  try {
    const st = await fsp.stat(abs + SIG_EXT);
    if (st.size > SIG_MAX) return { ok: false, why: "서명 파일이 서명 파일 꼴이 아닙니다" };
    text = await fsp.readFile(abs + SIG_EXT, "utf8");
  } catch (e) { return { ok: false, why: `서명 파일(${path.basename(abs)}${SIG_EXT})이 설치 파일 옆에 없습니다` }; }
  const s = parseSig(text);
  if (!s) return { ok: false, why: "서명 파일을 읽을 수 없습니다" };
  if (s.name.normalize("NFC") !== path.basename(abs).normalize("NFC")) return { ok: false, why: "서명 파일이 다른 설치 파일의 것입니다" };
  let st; try { st = await fsp.stat(abs); } catch (e) { return { ok: false, why: "설치 파일을 열 수 없습니다" }; }
  if (st.size !== s.size) return { ok: false, why: "설치 파일 크기가 서명과 다릅니다(받다 끊겼거나 바뀐 파일)" };
  const msg = message(s), sig = Buffer.from(s.sig, "base64");
  const good = keys.some((k) => { try { return crypto.verify(null, msg, crypto.createPublicKey(k), sig); } catch (e) { return false; } });
  if (!good) return { ok: false, why: "서명이 맞지 않습니다 — 이 앱을 만든 곳에서 서명한 설치 파일이 아닙니다" };
  return { ok: true, sig: s };
}

/** 마지막 확인 — 임시 폴더로 옮긴(staged) 파일의 지문이 서명한 지문과 같은가 */
async function verifyStaged(staged, pre) {
  if (!pre || pre.unsigned) return { ok: true, unsigned: !!(pre && pre.unsigned) };
  if (!pre.ok || !pre.sig) return { ok: false, why: (pre && pre.why) || "서명을 확인하지 못했습니다" };
  let st; try { st = await fsp.stat(staged); } catch (e) { return { ok: false, why: "옮긴 설치 파일을 열 수 없습니다" }; }
  if (st.size !== pre.sig.size) return { ok: false, why: "옮긴 설치 파일 크기가 서명과 다릅니다" };
  const h = await sha256File(staged);
  if (h !== pre.sig.sha256.toLowerCase()) return { ok: false, why: "설치 파일 내용이 서명과 다릅니다(바뀐 파일)" };
  return { ok: true };
}

module.exports = { SIG_EXT, message, keyIdOf, sha256File, signInstaller, parseSig, precheck, verifyStaged };
