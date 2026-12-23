// 백업을 합쳐도 두 기기의 비밀기도가 모두 열린다(2026-12-23) — node --test scripts/pray-restore.test.mjs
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
    dump: () => Object.fromEntries(m)
  };
}
function load(ls) {
  const ctx = { window: {}, console, localStorage: ls, Date, crypto: webcrypto, btoa, atob, TextEncoder, TextDecoder, Uint8Array };
  const src = ["js/pray-store.js", "js/backup-core.js"].map(f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")).join("\n;");
  vm.runInNewContext(src + "\n;globalThis.__x = { P: PrayStore, C: PrayCrypt, B: BackupCore };", ctx);
  return ctx.__x;
}
async function device(pin, name) {
  const ls = fakeStorage(), x = load(ls);
  await x.C.setup(pin);
  const it = x.P.add({ title: name + " 제목", content: name + " 내용" });
  x.P.update(it.id, { secret: true, enc: (await x.C.encryptItem(it)).enc, content: "" });
  return Object.assign(x, { ls, id: it.id });
}
const read = async (d, id) => { const r = await d.C.decryptItem(d.P.items().find(x => x.id === id)); return r && r.content; };

test("PIN 이 같으면 — 합친 뒤 한 번 열면 두 기기 것이 모두 열린다", async () => {
  const phone = await device("1111", "폰"), mac = await device("1111", "맥");
  mac.B.mergeLocal(phone.ls.dump());
  const again = load(mac.ls);                                     // 복원 뒤 화면을 다시 읽는다
  await again.C.unlock("1111");
  assert.equal(await read(again, mac.id), "맥 내용");
  assert.equal(await read(again, phone.id), "폰 내용");
  assert.equal(again.C.hasOtherPins(), false);                    // 다 옮겼으면 보관한 것을 버린다
});

test("PIN 이 다르면 — 이 기기 것은 그대로, 다른 기기 것은 그 PIN 을 한 번 넣으면 열린다", async () => {
  const phone = await device("1111", "폰"), mac = await device("2222", "맥");
  mac.B.mergeLocal(phone.ls.dump());
  let d = load(mac.ls);
  await assert.rejects(() => d.C.unlock("1111"), /다른 기기/);     // 이 기기의 PIN 이 먼저
  await d.C.unlock("2222");
  assert.equal(await read(d, mac.id), "맥 내용");
  assert.equal(await read(d, phone.id), null);
  assert.equal(d.C.hasOtherPins(), true);
  await assert.rejects(() => d.C.openOther("9999"), /일치하지/);
  assert.equal(await d.C.openOther("1111"), 1);
  assert.equal(await read(d, phone.id), "폰 내용");
  d = load(mac.ls);                                               // 다음부터는 이 기기 PIN 하나로
  await d.C.unlock("2222");
  assert.equal(await read(d, phone.id), "폰 내용");
  assert.equal(await read(d, mac.id), "맥 내용");
  assert.ok(!JSON.stringify(mac.ls.dump()).includes("내용"));      // 평문을 남기지 않는다
});

test("PIN 을 바꾼 뒤 옛 백업을 합쳐도 그 뒤에 쓴 비밀기도가 열린다", async () => {
  const d = await device("1111", "옛");
  const backup = d.ls.dump();
  await d.C.changePin("3333");
  const it = d.P.add({ title: "새 제목", content: "새 내용" });
  d.P.update(it.id, { secret: true, enc: (await d.C.encryptItem(it)).enc, content: "" });
  d.B.mergeLocal(backup);
  const again = load(d.ls);
  await again.C.unlock("3333");
  assert.equal(await read(again, it.id), "새 내용");
  await again.C.openOther("1111");
  assert.equal(await read(again, d.id), "옛 내용");
});

test("아직 못 연 다른 기기 것이 있어도 PIN 을 바꿀 수 있고, 나중에 열 수 있다", async () => {
  const phone = await device("1111", "폰"), mac = await device("2222", "맥");
  mac.B.mergeLocal(phone.ls.dump());
  const d = load(mac.ls);
  await d.C.unlock("2222");
  assert.equal(await d.C.changePin("4444"), 1);
  assert.equal(await read(d, mac.id), "맥 내용");
  assert.equal(await d.C.openOther("1111"), 1);
  assert.equal(await read(d, phone.id), "폰 내용");
});

test("이 기기에 PIN 이 없으면 백업의 PIN 을 그대로 쓴다 · 같은 백업을 거듭 합쳐도 된다", async () => {
  const phone = await device("1111", "폰");
  const ls = fakeStorage(), empty = load(ls);
  empty.B.mergeLocal(phone.ls.dump()); empty.B.mergeLocal(phone.ls.dump());
  await empty.C.unlock("1111");
  assert.equal(await read(empty, phone.id), "폰 내용");
  assert.equal(empty.C.hasOtherPins(), false);
});

test("이미 PIN 정보가 덮인 기기 — 복원 전 백업을 합치면 되살아난다", async () => {
  const phone = await device("1111", "폰"), mac = await device("2222", "맥");
  const macBackup = mac.ls.dump();
  mac.ls.setItem("bible-pray-crypt", phone.ls.getItem("bible-pray-crypt"));   // 옛 판의 잘못: PIN 정보가 덮였다
  let d = load(mac.ls);
  await d.C.unlock("1111");
  assert.equal(await read(d, mac.id), null);
  d.B.mergeLocal(macBackup);
  d = load(mac.ls);
  await d.C.unlock("1111");
  await d.C.openOther("2222");
  assert.equal(await read(d, mac.id), "맥 내용");
});

test("PIN 을 잊어 초기화하면 보관한 다른 PIN 정보도 지운다", async () => {
  const phone = await device("1111", "폰"), mac = await device("2222", "맥");
  mac.B.mergeLocal(phone.ls.dump());
  mac.C.resetForgotten();
  assert.equal(mac.C.hasOtherPins(), false);
  assert.equal(mac.P.items().length, 0);
});
