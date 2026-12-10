// sql.js 고침(v6.12.0, 2차 A2-③) — Database({lazyRead, size}): 필요한 쪽만 읽는 파일
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const initSqlJs = require("../lib/sqljs/sql-wasm.js");
const DIR = fileURLToPath(new URL("../lib/sqljs/", import.meta.url));
const SQLP = initSqlJs({ locateFile: f => DIR + f });

function makeDb(SQL, rows = 3000) {
  const db = new SQL.Database();
  db.run('CREATE TABLE "Bible"(book INTEGER, chapter INTEGER, verse INTEGER, btext TEXT)');
  const st = db.prepare('INSERT INTO "Bible" VALUES (?,?,?,?)');
  for (let i = 0; i < rows; i++) st.run([1 + (i % 66), 1 + (i % 50), 1 + (i % 30), `주석 ${i} ` + "가".repeat(200 + (i % 50))]);
  st.free();
  db.run('CREATE INDEX bi ON "Bible"(book, chapter, verse)');
  const bytes = db.export(); db.close();
  return bytes;
}
function lazyOf(bytes) {
  const log = { reads: 0, bytes: 0 };
  return { log, src: { size: bytes.length, lazyRead(pos, len) { log.reads++; log.bytes += len; return bytes.subarray(pos, pos + len); } } };
}

test("필요한 쪽만 읽어 메모리판과 같은 답을 낸다", async () => {
  const SQL = await SQLP;
  const bytes = makeDb(SQL);
  const mem = new SQL.Database(bytes);
  const { log, src } = lazyOf(bytes);
  const lz = new SQL.Database(src);
  const q = 'SELECT verse, btext FROM "Bible" WHERE book=43 AND chapter=3 ORDER BY verse';
  assert.deepEqual(lz.exec(q), mem.exec(q));
  assert.ok(log.bytes < bytes.length / 4, `색인으로 찾으면 일부만 읽는다 (${log.bytes} / ${bytes.length})`);
  const like = `SELECT count(*) FROM "Bible" WHERE btext LIKE '%주석 12%'`;
  assert.deepEqual(lz.exec(like), mem.exec(like));
  assert.deepEqual(lz.exec("SELECT name FROM sqlite_master WHERE type='table'"), [{ columns: ["name"], values: [["Bible"]] }]);
  assert.deepEqual(lz.exec('SELECT btext FROM "Bible" WHERE book=? LIMIT 1', [5]), mem.exec('SELECT btext FROM "Bible" WHERE book=? LIMIT 1', [5]));
  lz.close(); mem.close();
});

test("쓰기는 막힌다 — 원본을 건드리지 않는다", async () => {
  const SQL = await SQLP;
  const bytes = makeDb(SQL, 50);
  const before = Buffer.from(bytes);
  const lz = new SQL.Database(lazyOf(bytes).src);
  assert.throws(() => lz.run('INSERT INTO "Bible" VALUES (1,1,1,\'x\')'));
  lz.close();
  assert.ok(before.equals(Buffer.from(bytes)));
});

test("예전처럼 바이트를 주면 그대로 메모리판", async () => {
  const SQL = await SQLP;
  const db = new SQL.Database(makeDb(SQL, 10));
  assert.equal(db.exec('SELECT count(*) FROM "Bible"')[0].values[0][0], 10);
  db.close();
});

// 이 맥에 진짜 주석이 있으면 그것으로도(읽기만)
const BETH = join(homedir(), "tojesus", "bethlehem");
const big = existsSync(BETH) ? readdirSync(BETH).filter(f => /\.cdb$/i.test(f)).sort()[0] : null;
test("진짜 주석 파일에서 한 장만 읽는다", { skip: !big }, async () => {
  const SQL = await SQLP;
  const bytes = readFileSync(join(BETH, big));
  const { log, src } = lazyOf(bytes);
  const lz = new SQL.Database(src);
  const t = lz.exec("SELECT name FROM sqlite_master WHERE type='table' AND lower(name)='bible'")[0].values[0][0];
  const r = lz.exec(`SELECT verse, btext FROM "${t}" WHERE book=43 AND chapter=3 ORDER BY verse`);
  assert.ok(r.length && r[0].values.length > 0);
  assert.ok(log.bytes < bytes.length / 4, `${big}: ${log.bytes} / ${bytes.length}`);
  lz.close();
});
