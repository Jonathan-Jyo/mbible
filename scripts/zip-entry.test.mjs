// ZipEntry — zip 안의 파일 하나만 잘라 읽기(v6.11.0, 2차 A2)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { deflateRawSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const ZipEntry = require("../js/zip-entry.js");

// 시험용 zip 을 손으로 짠다(CRC 는 읽는 쪽이 보지 않으므로 0)
function makeZip(files) {
  const locals = [], cens = [];
  let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const data = f.deflate ? deflateRawSync(f.data) : f.data;
    const loc = Buffer.alloc(30);
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x800, 6);
    loc.writeUInt16LE(f.deflate ? 8 : 0, 8);
    loc.writeUInt32LE(data.length, 18); loc.writeUInt32LE(f.data.length, 22);
    loc.writeUInt16LE(name.length, 26); loc.writeUInt16LE(0, 28);
    locals.push(loc, name, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x800, 8); cen.writeUInt16LE(f.deflate ? 8 : 0, 10);
    cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(f.data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(off, 42);
    cens.push(cen, name);
    off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(cens);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

test("목차를 읽고 저장(0)·압축(8) 파일을 하나씩 꺼낸다", async () => {
  const a = Buffer.from("첫 장 그림".repeat(50)), b = Buffer.from("둘째 장".repeat(300));
  const blob = new Blob([makeZip([{ name: "1.png", data: a }, { name: "2.png", data: b, deflate: true }])]);
  const ix = await ZipEntry.index(blob);
  assert.deepEqual([...ix.keys()], ["1.png", "2.png"]);
  assert.deepEqual(Buffer.from(await ZipEntry.read(blob, ix.get("1.png"))), a);
  assert.deepEqual(Buffer.from(await ZipEntry.read(blob, ix.get("2.png"))), b);
});

test("zip 이 아니면 null — 부른 쪽이 예전 길로 간다", async () => {
  assert.equal(await ZipEntry.index(new Blob([Buffer.from("SQLite format 3\0 그냥 자료")])), null);
  assert.equal(await ZipEntry.index(new Blob([])), null);
  assert.equal(await ZipEntry.read(new Blob([]), null), null);
});

test("암호 걸린 파일은 꺼내지 않는다", async () => {
  assert.equal(await ZipEntry.read(new Blob([]), { enc: true, method: 0, lho: 0, csize: 0 }), null);
});

// 이 맥에 진짜 찬미가 악보 묶음이 있으면 그것으로도 확인한다(읽기만)
const REAL = join(homedir(), "tojesus", "bethlehem", "찬미가.cmp");
test("진짜 악보 묶음에서 한 장만 꺼내면 PNG 다", { skip: !existsSync(REAL) }, async () => {
  const blob = new Blob([readFileSync(REAL)]);
  const ix = await ZipEntry.index(blob);
  assert.ok(ix.size > 700);
  const ent = ix.get("1.png");
  const u8 = await ZipEntry.read(blob, ent);
  assert.equal(u8.length, ent.usize);
  assert.deepEqual([...u8.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
});
