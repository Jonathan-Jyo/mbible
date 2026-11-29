import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { createTojesus } = req("../lib/tojesus.js");
const { createHymnTree } = req("../lib/hymn-tree.js");
const { linkTarget } = req("../lib/links.js");

const memStore = () => { const m = {}; return { get: k => m[k], set: (k, v) => { if (v == null) delete m[k]; else m[k] = v; } }; };
function tmpTj() {
  const tj = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "desk-rv-")), "tojesus");
  const nfd = "개역한글".normalize("NFD");
  fs.mkdirSync(path.join(tj, "audiobible", nfd), { recursive: true });
  fs.writeFileSync(path.join(tj, "audiobible", nfd, "001.mp3"), Buffer.alloc(5000, 1));
  fs.mkdirSync(path.join(tj, "sdahymnal", "반주".normalize("NFD")), { recursive: true });
  fs.writeFileSync(path.join(tj, "sdahymnal", "반주".normalize("NFD"), "001.mp3"), "a");
  return tj;
}

// I-1 맥 Finder·압축 풀기가 만든 자모 분리(NFD) 이름은 모은 꼴(NFC)로 넘긴다 — 역본 가리기·들은 자리 열쇠가 폰과 같게
test("scan 은 NFD 이름을 NFC 로 돌려준다", async () => {
  const tj = tmpTj(); const T = createTojesus({ store: memStore(), candidates: () => [] });
  await T.link(tj);
  const p = (await T.scan({ sub: "audiobible" })).files[0].path;
  assert.equal(p, "audiobible/개역한글/001.mp3");
  assert.ok(p.normalize("NFC") === p);
  const o = await T.openRead({ rel: p });          // 돌려준 NFC 경로로 다시 열 수 있다
  assert.equal(o.size, 5000); await T.closeRead({ handle: o.handle });
});
test("HymnTree.list 도 NFC", async () => {
  const tj = tmpTj(); const H = createHymnTree({ store: memStore(), tojesusDir: () => tj });
  await H.adopt({ sub: "sdahymnal" });
  assert.deepEqual((await H.list({})).files, ["반주/001.mp3"]);
});

// I-2 메인 프로세스를 막지 않는다 — 구글 드라이브가 파일을 받아 오는 동안에도 다른 일(IPC·재생 흘림)이 돈다
const yieldsBefore = async (p) => { let ticked = false; setImmediate(() => { ticked = true; }); await p; return ticked; };
test("scan · readNext · openRead 는 기다리는 동안 다른 일을 막지 않는다", async () => {
  const tj = tmpTj(); const T = createTojesus({ store: memStore(), candidates: () => [] });
  await T.link(tj);
  assert.ok(await yieldsBefore(T.scan({})), "scan");
  const op = T.openRead({ rel: "audiobible/개역한글/001.mp3" });
  assert.ok(await yieldsBefore(op), "openRead");
  const o = await op;
  assert.ok(await yieldsBefore(T.readNext({ handle: o.handle, length: 1000 })), "readNext");
  await T.closeRead({ handle: o.handle });
  const H = createHymnTree({ store: memStore(), tojesusDir: () => tj });
  await H.adopt({ sub: "sdahymnal" });
  assert.ok(await yieldsBefore(H.list({})), "list");
});

// I-3 맥 판에서는 🎙 를 보이지 않는다(Electron 에 webkitSpeechRecognition 은 있으나 쓸 수 없다)
function loadDictation(win) {
  const src = fs.readFileSync(new URL("../../js/dictation.js", import.meta.url), "utf8");
  const ctx = { window: win, localStorage: { getItem: () => null, setItem() {} }, document: { addEventListener() {}, createElement: () => ({}), head: { appendChild() {} }, body: { contains: () => false } }, console };
  vm.runInNewContext(src, ctx);
  return win.Dictation;
}
test("맥 판에서 Dictation.available 은 false", async () => {
  const D = loadDictation({ DESKTOP_EDITION: true, webkitSpeechRecognition: function () {} });
  assert.equal(await D.available(), false);
});
test("브라우저에서는 그대로 true", async () => {
  const D = loadDictation({ webkitSpeechRecognition: function () {} });
  assert.equal(await D.available(), true);
});

// M-1(→ 고침) 바깥 주소는 기본 브라우저로, 앱 화면 안 이동은 app:// 만
test("linkTarget — 바깥 주소는 external, 앱 주소는 app, 그 밖은 deny", () => {
  assert.equal(linkTarget("https://www.youtube.com/watch?v=x"), "external");
  assert.equal(linkTarget("http://adventech.io/x"), "external");
  assert.equal(linkTarget("mailto:a@b.c"), "external");
  assert.equal(linkTarget("app://local/reader.html"), "app");
  assert.equal(linkTarget("file:///etc/passwd"), "deny");
  assert.equal(linkTarget("javascript:alert(1)"), "deny");
  assert.equal(linkTarget("not a url"), "deny");
});
