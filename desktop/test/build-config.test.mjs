import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));

// 맥 설치본이 시작하자마자 꺼지던 것(2026-11-30): 앱 이름이 한글이면 보조 프로그램(… Helper.app)의 파일 이름이
// 디스크에 자모가 풀린 꼴(NFD)로 남고, Electron 은 모은 꼴(NFC)의 CFBundleName 으로 찾다가 「Unable to find helper app」.
// 그래서 안 이름(productName · CFBundleName)은 영문, 보이는 이름만 CFBundleDisplayName 으로 한글
test("안 이름(productName)은 영문 글자만", () => {
  assert.match(pkg.build.productName, /^[\x20-\x7e]+$/);
});
test("CFBundleName 을 한글로 덮지 않는다", () => {
  const info = (pkg.build.mac && pkg.build.mac.extendInfo) || {};
  assert.ok(!info.CFBundleName || /^[\x20-\x7e]+$/.test(info.CFBundleName));
});
test("보이는 이름은 항상예수께로", () => {
  assert.equal(pkg.build.mac.extendInfo.CFBundleDisplayName, "항상예수께로");
});
