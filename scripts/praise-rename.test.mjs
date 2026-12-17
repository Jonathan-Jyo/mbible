// v6.16.0 — 매일찬양 곡의 음원 파일 이름 바꾸기 — node --test scripts/praise-rename.test.mjs
//   새 이름 다듬기(확장자 그대로 · 쓸 수 없는 글자) · 기기에 바꾸라고 부르기 · 곡 기록(src.path)이 새 이름을 따라가기
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const read = (rel) => fs.readFileSync(new URL("../" + rel, import.meta.url), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));

function load({ items = [], plugin = null } = {}) {
  let saved = items.map(x => Object.assign({}, x));
  const PraiseStore = {
    items: () => saved.map(x => Object.assign({}, x)),
    saveItems: (arr) => { saved = arr.map(x => Object.assign({}, x)); },
    srcOf: (it) => (it && it.src && (it.src.at === "tj" || it.src.at === "link") ? it.src : { at: "app" })
  };
  const window = { Capacitor: plugin ? { isNativePlatform: () => true, Plugins: { TojesusFolder: plugin } } : undefined };
  const ctx = { console, window, PraiseStore, TextEncoder };
  vm.runInNewContext(read("js/praise-rename.js") + "\n;globalThis.__r = PraiseRename;", ctx);
  return { R: ctx.__r, saved: () => saved };
}

test("split — 폴더 · 이름 · 확장자", () => {
  const { R } = load();
  assert.deepEqual(plain(R.split("앨범/01 주 품에.mp3")), { dir: "앨범", base: "01 주 품에", ext: ".mp3" });
  assert.deepEqual(plain(R.split("주 품에.m4a")), { dir: "", base: "주 품에", ext: ".m4a" });
  assert.deepEqual(plain(R.split("가/나/이름없는확장자")), { dir: "가/나", base: "이름없는확장자", ext: "" });
});

test("plan — 확장자는 그대로, 적어 넣은 확장자는 한 번 뗀다", () => {
  const { R } = load();
  assert.deepEqual(plain(R.plan("앨범/01 주 품에.mp3", "주 품에")), { ok: true, name: "주 품에.mp3", path: "앨범/주 품에.mp3" });
  assert.deepEqual(plain(R.plan("앨범/01 주 품에.mp3", "  주 품에.MP3 ")), { ok: true, name: "주 품에.mp3", path: "앨범/주 품에.mp3" });
  assert.equal(R.plan("a.mp3", "b.wav").name, "b.wav.mp3");          // 다른 확장자는 이름의 일부로 본다
});

test("plan — 빈 이름 · 점으로 시작 · 쓸 수 없는 글자 · 같은 이름 · 너무 긴 이름", () => {
  const { R } = load();
  assert.equal(R.plan("a.mp3", "   ").why, "empty");
  assert.equal(R.plan("a.mp3", ".mp3").why, "empty");
  assert.equal(R.plan("a.mp3", ".숨김").why, "dot");
  for (const bad of ["가/나", "가\\나", "가?", "가:나", "가*", "가\"나", "가<나>", "가|나"]) assert.equal(R.plan("a.mp3", bad).why, "badChar", bad);
  assert.equal(R.plan("앨범/a.mp3", "a").why, "same");
  assert.equal(R.plan("a.mp3", "가".repeat(90)).why, "tooLong");    // 한글 한 글자 3바이트 — 255바이트 넘음
  assert.equal(R.plan("a.mp3", "가".repeat(80)).ok, true);
});

test("can — tojesus/praise 곡이고 기기에 renameFile 이 있을 때만", () => {
  const tj = { src: { at: "tj", path: "a.mp3" } };
  assert.equal(load().R.can(tj), false);                                       // 웹 — 네이티브 없음
  assert.equal(load({ plugin: {} }).R.can(tj), false);                          // 옛 앱 — renameFile 없음
  const { R } = load({ plugin: { renameFile: async () => ({ ok: true }) } });
  assert.equal(R.can(tj), true);
  assert.equal(R.can({ src: { at: "link", loc: "L1", path: "a.mp3" } }), false);
  assert.equal(R.can({}), false);
});

test("run — praise/ 를 붙여 부르고, 같은 파일을 가리키는 곡 모두의 자리를 고친다", async () => {
  const calls = [];
  const plugin = { renameFile: async (o) => { calls.push(o); return { ok: true, rel: "praise/앨범/주 품에.mp3" }; } };
  const items = [
    { id: "s1", title: "주 품에", src: { at: "tj", path: "앨범/01 주 품에.mp3" }, hasAudio: true },
    { id: "s2", title: "주 품에(둘째)", src: { at: "tj", path: "앨범/01 주 품에.mp3" }, hasAudio: true },
    { id: "s3", title: "다른 곡", src: { at: "tj", path: "앨범/02 다른.mp3" }, hasAudio: true }
  ];
  const t = load({ items, plugin });
  const r = await t.R.run(items[0], "주 품에");
  assert.deepEqual(plain(r), { ok: true, path: "앨범/주 품에.mp3" });
  assert.deepEqual(plain(calls), [{ rel: "praise/앨범/01 주 품에.mp3", name: "주 품에.mp3" }]);
  const after = t.saved();
  assert.equal(after[0].src.path, "앨범/주 품에.mp3");
  assert.equal(after[1].src.path, "앨범/주 품에.mp3");
  assert.equal(after[2].src.path, "앨범/02 다른.mp3");
  assert.equal(after[0].title, "주 품에");                                     // 곡 제목은 건드리지 않는다
});

test("run — 기기가 고쳐 붙인 이름을 따른다", async () => {
  const plugin = { renameFile: async () => ({ ok: true, rel: "praise/앨범/주 품에 (1).mp3" }) };
  const it = { id: "s1", src: { at: "tj", path: "앨범/a.mp3" }, hasAudio: true };
  const t = load({ items: [it], plugin });
  assert.equal((await t.R.run(it, "주 품에")).path, "앨범/주 품에 (1).mp3");
  assert.equal(t.saved()[0].src.path, "앨범/주 품에 (1).mp3");
});

test("run — 기기가 거절하면 곡 기록을 그대로 둔다", async () => {
  for (const res of [{ ok: false, why: "exists" }, { ok: false, why: "missing" }]) {
    const it = { id: "s1", src: { at: "tj", path: "앨범/a.mp3" }, hasAudio: true };
    const t = load({ items: [it], plugin: { renameFile: async () => res } });
    const r = await t.R.run(it, "b");
    assert.equal(r.ok, false); assert.equal(r.why, res.why);
    assert.equal(t.saved()[0].src.path, "앨범/a.mp3");
  }
  const it = { id: "s1", src: { at: "tj", path: "a.mp3" } };
  const t = load({ items: [it], plugin: { renameFile: async () => { throw new Error("READ_ONLY"); } } });
  assert.equal((await t.R.run(it, "b")).why, "READ_ONLY");
  assert.equal(t.saved()[0].src.path, "a.mp3");
});

test("run — tojesus 밖 곡(app · link)은 부르지 않는다", async () => {
  let called = false;
  const plugin = { renameFile: async () => { called = true; return { ok: true }; } };
  const { R } = load({ plugin });
  assert.equal((await R.run({ id: "a" }, "b")).why, "noTj");
  assert.equal((await R.run({ id: "l", src: { at: "link", loc: "L1", path: "a.mp3" } }, "b")).why, "noTj");
  assert.equal(called, false);
});

test("followDone — 재등록의 「이미 담은 곡」 목록에서 옛 경로를 빼고 새 경로를 넣는다", () => {
  const { R } = load();
  assert.deepEqual(plain(R.followDone(["앨범/01 주 품에.mp3", "앨범/b.mp3"], "앨범/01 주 품에.mp3", "앨범/주 품에.mp3")), ["앨범/b.mp3", "앨범/주 품에.mp3"]);
  assert.deepEqual(plain(R.followDone(["앨범/SONG.mp3"], "앨범/song.mp3", "앨범/Song.mp3")), ["앨범/Song.mp3"]);      // 대소문자 무관
  assert.deepEqual(plain(R.followDone(["앨범/b.mp3"], "앨범/a.mp3", "앨범/c.mp3")), ["앨범/b.mp3"]);              // 담지 않은 곡이면 그대로
  assert.deepEqual(plain(R.followDone(null, "a", "b")), []);
  const nfd = "앨범/주.mp3".normalize("NFD");
  assert.deepEqual(plain(R.followDone([nfd], "앨범/주.mp3", "앨범/새.mp3")), ["앨범/새.mp3"]);                    // 자모 분리 모양도
});

test("화면 — 이름을 바꾸면 담은 곡 목록도 고친다", () => {
  const app = read("js/praise-app.js");
  const fn = app.slice(app.indexOf("async function renameAudioFile"), app.indexOf("function closeDetail"));
  assert.match(fn, /PraiseRename\.followDone\(/);
  assert.match(fn, /_saveTojesusDone\(\)/);
});

test("message — 까닭마다 사람 말이 있다", () => {
  const { R } = load();
  for (const w of ["empty", "dot", "badChar", "badName", "tooLong", "same", "exists", "missing", "noTj"]) assert.ok(!R.message(w).startsWith("파일 이름을 바꾸지 못했습니다"), w);
  assert.match(R.message("디스크 오류"), /디스크 오류/);
});

test("화면 — 상세 창에 단추를 이어 두고 praise.html 이 새 파일을 읽는다", () => {
  const app = read("js/praise-app.js"), html = read("praise.html"), sw = read("sw.js");
  assert.match(app, /PraiseRename\.can\(it\)/);
  assert.match(app, /function renameAudioFile\(id\)/);
  const at = (f) => html.indexOf(`<script src="${f}`);
  assert.ok(at("js/praise-rename.js") > 0 && at("js/praise-rename.js") < at("js/praise-app.js"));
  assert.match(sw, /\.\/js\/praise-rename\.js/);
  for (const f of ["desktop/preload-app.js", "desktop/main.js"]) assert.match(read(f), /"renameFile"/, f);
  assert.match(read("android/app/src/main/java/com/jonathan/biblemem/TojesusFolderPlugin.java"), /public void renameFile\(PluginCall call\)/);
});
