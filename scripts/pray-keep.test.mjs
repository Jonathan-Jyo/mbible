// 비밀기도 "기본은 풀림, 필요할 때만 잠금"(v6.21.0) — node --test scripts/pray-keep.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    _m: m
  };
}
// 안드로이드 부품 흉내 — Keystore 는 Map, 인증은 ok 값으로
function fakeNative(ok = true) {
  const store = new Map();
  return {
    store, calls: [],
    async isAvailable() { return { isAvailable: true }; },
    async verifyIdentity(o) { this.calls.push(o); if (!ok) throw new Error("cancel"); },
    async setCredentials(o) { store.set(o.server, o.password); },
    async getCredentials(o) { if (!store.has(o.server)) throw new Error("none"); return { username: "pin", password: store.get(o.server) }; },
    async deleteCredentials(o) { store.delete(o.server); }
  };
}
function load(ls, native) {
  const window = { addEventListener() {}, Capacitor: native ? { Plugins: { NativeBiometric: native } } : undefined };
  const ctx = { window, console, localStorage: ls, Intl, Date, crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array };
  const src = ["js/pray-store.js", "js/pray-keep.js"].map(f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")).join("\n;");
  vm.runInNewContext(src + "\n;globalThis.__x = { PrayStore, PrayCrypt, PrayKeep };", ctx);
  return ctx.__x;
}

test("웹 — PIN 으로 한 번 열면 기억하고, 다시 열 때 저절로 풀린다", async () => {
  const ls = fakeStorage();
  let { PrayCrypt: C, PrayKeep: K } = load(ls);
  await C.setup("1234");
  await K.afterPinUnlock("1234");
  ({ PrayCrypt: C, PrayKeep: K } = load(ls));          // 앱을 다시 연다(열쇠는 메모리에서 사라짐)
  assert.equal(C.isUnlocked(), false);
  assert.equal(await K.autoOpen(), true);
  assert.equal(C.isUnlocked(), true);
});

test("손으로 잠그면 다음에 열 때 저절로 풀리지 않는다 — PIN 으로 열면 다시 자동", async () => {
  const ls = fakeStorage();
  let { PrayCrypt: C, PrayKeep: K } = load(ls);
  await C.setup("1234"); await K.afterPinUnlock("1234");
  K.lockNow();
  assert.equal(C.isUnlocked(), false);
  ({ PrayCrypt: C, PrayKeep: K } = load(ls));
  assert.equal(await K.autoOpen(), false);
  assert.equal(K.isLockedByUser(), true);
  await C.unlock("1234"); await K.afterPinUnlock("1234");
  ({ PrayCrypt: C, PrayKeep: K } = load(ls));
  assert.equal(await K.autoOpen(), true);
});

test("늘 열어 두기를 끄면 기억을 지우고 저절로 풀리지 않는다", async () => {
  const ls = fakeStorage();
  let { PrayCrypt: C, PrayKeep: K } = load(ls);
  await C.setup("1234"); await K.afterPinUnlock("1234");
  await K.setKeep(false);
  assert.equal(ls.getItem("bible-devlock-pray-pin"), null);
  ({ PrayCrypt: C, PrayKeep: K } = load(ls));
  assert.equal(await K.autoOpen(), false);
  await K.afterPinUnlock("1234");                       // 꺼져 있으면 기억하지 않는다
  assert.equal(ls.getItem("bible-devlock-pray-pin"), null);
});

test("기억한 PIN 이 틀리면(다른 기기에서 PIN 을 바꿈) 조용히 잊는다", async () => {
  const ls = fakeStorage();
  let { PrayCrypt: C, PrayKeep: K } = load(ls);
  await C.setup("1234"); await K.remember("9999");
  ({ PrayCrypt: C, PrayKeep: K } = load(ls));
  assert.equal(await K.autoOpen(), false);
  assert.equal(ls.getItem("bible-devlock-pray-pin"), null);
});

test("기억·잠금 상태는 백업 접두어(bible-pray-) 밖에 있다", async () => {
  const ls = fakeStorage();
  const { PrayCrypt: C, PrayKeep: K } = load(ls);
  await C.setup("1234"); await K.afterPinUnlock("1234"); K.lockNow();
  const keys = [...ls._m.keys()].filter(k => k.includes("devlock"));
  assert.ok(keys.length >= 2);
  assert.ok(keys.every(k => !k.startsWith("bible-pray-")));
});

test("안드로이드 — PIN 은 Keystore 에, 잠근 뒤에는 기기 인증으로 연다", async () => {
  const ls = fakeStorage();
  const nb = fakeNative(true);
  let { PrayCrypt: C, PrayKeep: K } = load(ls, nb);
  await C.setup("1234"); await K.afterPinUnlock("1234");
  assert.equal(ls.getItem("bible-devlock-pray-pin"), null);      // 저장소에는 남기지 않는다
  assert.equal([...nb.store.values()][0], "1234");
  K.lockNow();
  ({ PrayCrypt: C, PrayKeep: K } = load(ls, nb));
  assert.equal(await K.autoOpen(), false);
  assert.equal(await K.deviceUnlock(), true);
  assert.equal(C.isUnlocked(), true);
  assert.equal(K.isLockedByUser(), false);
  assert.deepEqual(JSON.parse(JSON.stringify(nb.calls[0].allowedBiometryTypes)), [3, 4, 7]);  // 지문·얼굴·화면 잠금(PIN·패턴·비밀번호)
});

test("안드로이드 — 기기 인증을 취소하면 열지 않는다(PIN 칸으로)", async () => {
  const ls = fakeStorage();
  const nb = fakeNative(false);
  const { PrayCrypt: C, PrayKeep: K } = load(ls, nb);
  await C.setup("1234"); await K.afterPinUnlock("1234"); K.lockNow();
  assert.equal(await K.deviceUnlock(), false);
  assert.equal(C.isUnlocked(), false);
});

// ── 잠그는 것은 내용만(v6.22.0 대표 요청: 제목에는 민감한 것이 없다) ──
test("비밀 기도 — 제목은 평문 그대로, 내용·응답만 암호", async () => {
  const ls = fakeStorage();
  const { PrayStore: P, PrayCrypt: C } = load(ls);
  await C.setup("1234");
  const it = P.add({ title: "어머니 건강", content: "수술 날짜·병명" });
  const enc = await C.encryptItem(Object.assign({}, it, { answer: "" }));
  assert.equal(enc.title, "어머니 건강");
  assert.equal(enc.content, "");
  P.update(it.id, { secret: true, enc: enc.enc, title: enc.title, content: "" });   // 앱이 저장하는 그대로
  assert.ok(!ls.getItem("bible-pray-items").includes("수술"));
  assert.ok(ls.getItem("bible-pray-items").includes("어머니 건강"));
  C.lock();
  assert.equal(await C.decryptItem(enc), null);            // 잠겨 있으면 내용은 못 연다
  await C.unlock("1234");
  const dec = await C.decryptItem(enc);
  assert.equal(dec.title, "어머니 건강");
  assert.equal(dec.content, "수술 날짜·병명");
});

test("옛 비밀 기도(제목까지 암호) — 잠금이 풀리면 제목만 꺼내 평문으로 옮긴다", async () => {
  const ls = fakeStorage();
  let { PrayStore: P, PrayCrypt: C } = load(ls);
  await C.setup("1234");
  const it = P.add({ title: "", content: "" });
  // 옛 방식 암호문을 흉내 — { title, content, answer } 를 통째로
  const old = await C._encForTest(JSON.stringify({ title: "옛 제목", content: "옛 내용", answer: "" }));
  P.update(it.id, { secret: true, enc: old, title: "", content: "" });
  ({ PrayStore: P, PrayCrypt: C } = load(ls));
  assert.equal(P.items()[0].title, "");
  await C.unlock("1234");
  const x = P.items()[0];
  assert.equal(x.title, "옛 제목");
  assert.equal(x.content, "");
  assert.ok(!ls.getItem("bible-pray-items").includes("옛 내용"));
  const dec = await C.decryptItem(x);
  assert.equal(dec.content, "옛 내용");
  assert.equal(dec.title, "옛 제목");
});
