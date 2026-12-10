// ============================================================================
// sql-lazy-worker — 큰 자료(주석·원어·사전·화잇 책)를 필요한 쪽만 읽는 작업자 (v6.12.0, 2차 A2-③)
// ----------------------------------------------------------------------------
// 앱 안 저장소의 Blob(브라우저가 디스크에 둔 파일)을 FileReaderSync 로 조각조각 읽는다.
// FileReaderSync 는 작업자 안에서만 된다 — 그래서 따로 돈다. 화면 쪽은 js/sql-lazy.js.
// 받는 말: { n, op: "open"|"exec"|"close", id, blob, sql, params }  · 돌려주는 말: { n, res } 또는 { n, err }
// ============================================================================
/* global initSqlJs, FileReaderSync */
importScripts("../lib/sqljs/sql-wasm.js?v=2");   // 「항상예수께로 고침」이 든 판 — 주소를 바꿔야 캐시의 옛 판을 읽지 않는다

const CHUNK = 256 * 1024;                 // 한 번에 읽는 조각
const CACHE_BYTES = 8 * 1048576;          // 자료 하나가 기억해 두는 조각의 합
const _sqlP = initSqlJs({ locateFile: f => "../lib/sqljs/" + f });
const _dbs = {};

// Blob 을 조각 단위로 읽고, 최근 조각 몇 개를 기억한다(넣은 차례 = 쓴 차례)
function makeReader(blob) {
  const fr = new FileReaderSync();
  const cache = new Map();
  const maxChunks = Math.max(4, Math.floor(CACHE_BYTES / CHUNK));
  function chunk(i) {
    let c = cache.get(i);
    if (c) { cache.delete(i); cache.set(i, c); return c; }
    c = new Uint8Array(fr.readAsArrayBuffer(blob.slice(i * CHUNK, Math.min(blob.size, (i + 1) * CHUNK))));
    cache.set(i, c);
    while (cache.size > maxChunks) cache.delete(cache.keys().next().value);
    return c;
  }
  return function read(pos, len) {
    const first = Math.floor(pos / CHUNK), last = Math.floor((pos + len - 1) / CHUNK);
    if (first === last) { const c = chunk(first), o = pos - first * CHUNK; return c.subarray(o, o + len); }
    const out = new Uint8Array(len);
    let w = 0;
    for (let i = first; i <= last; i++) {
      const c = chunk(i), o = i === first ? pos - first * CHUNK : 0;
      const n = Math.min(c.length - o, len - w);
      out.set(c.subarray(o, o + n), w); w += n;
    }
    return out;
  };
}

async function handle(m) {
  const SQL = await _sqlP;
  if (m.op === "open") {
    if (_dbs[m.id]) return true;
    const db = new SQL.Database({ size: m.blob.size, lazyRead: makeReader(m.blob) });
    // 고침이 빠진 sql.js(캐시의 옛 판)면 빈 DB 로 열린다 — 그러면 알리고 화면 쪽이 예전 길(통째)로 간다
    let n = 0; try { n = db.exec("SELECT count(*) FROM sqlite_master")[0].values[0][0]; } catch (e) { n = 0; }
    if (!n) { try { db.close(); } catch (e) { /* 그만 */ } throw new Error("필요한 쪽만 읽기가 되지 않는 sql.js 입니다"); }
    _dbs[m.id] = db;
    return true;
  }
  const db = _dbs[m.id];
  if (m.op === "close") { if (db) { try { db.close(); } catch (e) { /* 이미 닫힘 */ } delete _dbs[m.id]; } return true; }
  if (!db) throw new Error("자료가 열려 있지 않습니다: " + m.id);
  if (m.op === "exec") return db.exec(m.sql, m.params || undefined);
  throw new Error("모르는 일: " + m.op);
}

self.onmessage = (e) => {
  const m = e.data || {};
  handle(m).then(
    res => self.postMessage({ n: m.n, res }),
    err => self.postMessage({ n: m.n, err: String((err && err.message) || err) })
  );
};
