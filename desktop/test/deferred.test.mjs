// 맥 판 미뤄 둔 것들(2026-11-30 최종 검토 M-2·M-4·M-5·M-7, 대표 「지금 구현」)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { createRelay } = req("../lib/engine-relay.js");
const { createTojesus } = req("../lib/tojesus.js");
const { handle } = req("../lib/app-protocol.js");

const memStore = () => { const m = {}; return { get: k => m[k], set: (k, v) => { if (v == null) delete m[k]; else m[k] = v; } }; };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "desk-df-"));

// M-2 숨은 창에 넣는 명령은 JSON 으로 한 번 거른다 — 코드가 섞여 들어가지 못하게
test("relay.command 는 JSON 이 아니면 거절하고, JSON 은 다시 만들어 보낸다", () => {
  const sent = []; const R = createRelay(js => sent.push(js)); R.ready();
  assert.throws(() => R.command('{"cmd":"play"});alert(1);//'));
  assert.throws(() => R.command("not json"));
  R.command(' { "cmd" : "play" } ');
  assert.deepEqual(sent, ['window.__engineCmd&&window.__engineCmd({"cmd":"play"})']);
});

// M-7 「Tojesus」(대문자)를 고르면 그 폴더를 쓴다 — 안에 tojesus 를 또 만들지 않는다
test("link 는 이름의 대소문자를 가리지 않는다", async () => {
  const root = tmp();
  const T = createTojesus({ store: memStore(), candidates: () => [] });
  const up = path.join(root, "Tojesus"); fs.mkdirSync(up);
  assert.equal((await T.link(up)).abs, up);
  assert.deepEqual(fs.readdirSync(up), []);
  const parent = path.join(root, "p"); fs.mkdirSync(path.join(parent, "TOJESUS"), { recursive: true });
  assert.equal((await T.link(parent)).abs, path.join(parent, "TOJESUS"));
  assert.deepEqual(fs.readdirSync(parent), ["TOJESUS"]);
});

// M-4 화면이 바뀌거나 닫히면 그 화면이 열어 둔 조각 읽기·쓰기를 닫는다(쓰던 임시 파일은 지운다)
test("releaseOwner 는 그 화면의 손잡이만 닫고 임시 파일을 지운다", async () => {
  const tj = path.join(tmp(), "tojesus"); fs.mkdirSync(tj);
  fs.writeFileSync(path.join(tj, "a.bin"), Buffer.alloc(3000, 1));
  const T = createTojesus({ store: memStore(), candidates: () => [] });
  await T.link(tj);
  const r1 = await T.openRead({ rel: "a.bin" }, 1);
  const r2 = await T.openRead({ rel: "a.bin" }, 2);
  const w1 = await T.praiseWriteBegin({ area: "attach", dest: "x.jpg", size: 10 }, 1);
  assert.ok(fs.existsSync(path.join(tj, "attach", "x.jpg.praise-part")));
  const n = await T.releaseOwner(1);
  assert.equal(n, 2);
  await assert.rejects(T.readNext({ handle: r1.handle }), /열린 파일이 없습니다/);
  assert.equal((await T.readNext({ handle: r2.handle, length: 10 })).eof, false);   // 다른 화면 것은 그대로
  await assert.rejects(T.praiseWriteChunk({ handle: w1.handle, data: "AA==" }));
  assert.deepEqual(fs.readdirSync(path.join(tj, "attach")), []);
  await T.closeRead({ handle: r2.handle });
});

// 쓰기도 기다리지 않는다(구글 드라이브 폴더에서 앱이 멈추지 않게)
test("attach 쓰기는 기다리는 동안 다른 일을 막지 않는다", async () => {
  const tj = path.join(tmp(), "tojesus"); fs.mkdirSync(tj);
  const T = createTojesus({ store: memStore(), candidates: () => [] });
  await T.link(tj);
  const yields = async (p) => { let t = false; setImmediate(() => { t = true; }); const v = await p; return [t, v]; };
  const [t1, b] = await yields(T.praiseWriteBegin({ area: "attach", dest: "y.txt", size: 3 }));
  const [t2] = await yields(T.praiseWriteChunk({ handle: b.handle, data: Buffer.from("abc").toString("base64") }));
  const [t3, e] = await yields(T.praiseWriteEnd({ handle: b.handle }));
  assert.ok(t1 && t2 && t3);
  assert.deepEqual(e, { path: "y.txt" });
  assert.equal(fs.readFileSync(path.join(tj, "attach", "y.txt"), "utf8"), "abc");
});

// M-5 「%」가 든 파일 이름 — 퍼센트를 한 번만 푼다
test("app:// 는 % 가 든 이름을 한 번만 풀어 찾는다", async () => {
  const tj = path.join(tmp(), "tojesus"); fs.mkdirSync(tj);
  fs.writeFileSync(path.join(tj, "100%.mp3"), "x"); fs.writeFileSync(path.join(tj, "100.mp3"), "y");
  const r = await handle(new Request("app://local/_tojesus_/100%25.mp3"), { wwwDir: tj, tojesusDir: () => tj });
  assert.equal(r.status, 200); assert.equal(await r.text(), "x");
});
