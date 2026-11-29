import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { safeRel, parseRange, mimeOf, AUDIO_EXT } = createRequire(import.meta.url)("../lib/rules.js");

test("safeRel 은 tojesus 안의 경로만 받는다", () => {
  assert.equal(safeRel("audiobible/개역한글/01_창세기/001.mp3"), true);
  assert.equal(safeRel("../x"), false);
  assert.equal(safeRel("/etc"), false);
  assert.equal(safeRel("a//b"), false);
  assert.equal(safeRel("a\\b"), false);
  assert.equal(safeRel(""), false);
  assert.equal(safeRel("a/./b"), false);
  assert.equal(safeRel("x".repeat(201)), false);
});

test("parseRange 는 바이트 범위를 푼다", () => {
  assert.deepEqual(parseRange(undefined, 100), { start: 0, end: 99, partial: false });
  assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, end: 19, partial: true });
  assert.deepEqual(parseRange("bytes=90-", 100), { start: 90, end: 99, partial: true });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99, partial: true });
  assert.deepEqual(parseRange("bytes=100-", 100), { unsatisfiable: true });
  assert.equal(parseRange("bytes=50-500", 100).end, 99);
});

test("mimeOf 는 확장자 대소문자를 가리지 않는다", () => {
  assert.equal(mimeOf("003_시대의 소망.MP3"), "audio/mpeg");
  assert.equal(mimeOf("a.m4b"), "audio/mp4");
  assert.equal(mimeOf("index.html"), "text/html; charset=utf-8");
  assert.equal(mimeOf("x.bin"), "application/octet-stream");
  assert.ok(AUDIO_EXT.test("a.flac"));
});
