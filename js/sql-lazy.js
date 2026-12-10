// ============================================================================
// SqlLazy — 큰 자료를 필요한 쪽만 읽는 DB (v6.12.0, 2차 A2-③)
// ----------------------------------------------------------------------------
// 예전에는 주석(70MB)·원어(55MB)를 열 때 파일 전체를 메모리(sql.js)에 올렸다.
// 이제 기억이 넉넉하지 않은 기기에서 큰 자료는 작업자(js/sql-lazy-worker.js)가 앱 안 저장소의
// Blob 에서 질의에 필요한 쪽만 읽는다. 자료 하나에 조각 기억 8MB 정도.
//
// 돌려주는 LazyDb 는 sql.js Database 와 비슷하지만 exec 가 Promise 다 — 부르는 곳은 늘
// `await db.exec(…)` 로 쓴다(메모리판 Database 의 exec 에 await 를 붙여도 그대로 된다).
// ============================================================================
(function () {
  const LAZY_MIN = 16 * 1048576;          // 이보다 작은 자료는 예전처럼 메모리에(빠르다)
  const FORCE_KEY = "bible-db-lazy";      // "1" 늘 · "0" 안 함 — 시험·문제 풀 때

  let _worker = null, _n = 0;
  const _wait = new Map();

  function supported() {
    return typeof Worker !== "undefined" && typeof Blob !== "undefined";
  }
  // 이 크기의 자료를 필요한 쪽만 읽을까
  function wanted(size) {
    if (!supported()) return false;
    let f = null; try { f = localStorage.getItem(FORCE_KEY); } catch (e) { /* 못 읽으면 기본값 */ }
    if (f === "1") return true;
    if (f === "0") return false;
    const gb = Number(navigator.deviceMemory) || 0;   // 8GB 넘는 기기(맥·윈도우·큰 폰)는 예전처럼 메모리에 — 더 빠르다
    return size >= LAZY_MIN && gb < 8;
  }
  function worker() {
    if (_worker) return _worker;
    _worker = new Worker("js/sql-lazy-worker.js?v=2");
    _worker.onmessage = (e) => {
      const { n, res, err } = e.data || {};
      const w = _wait.get(n); if (!w) return;
      _wait.delete(n);
      err ? w.reject(new Error(err)) : w.resolve(res);
    };
    _worker.onerror = (e) => {
      const msg = (e && e.message) || "작업자 오류";
      for (const w of _wait.values()) w.reject(new Error(msg));
      _wait.clear();
    };
    return _worker;
  }
  function call(msg) {
    return new Promise((resolve, reject) => {
      const n = ++_n;
      _wait.set(n, { resolve, reject });
      worker().postMessage(Object.assign({ n }, msg));
    });
  }

  class LazyDb {
    constructor(id) { this.id = id; this.lazy = true; this.table = null; this.closed = false; }
    exec(sql, params) {
      if (this.closed) return Promise.reject(new Error("자료가 닫혔습니다"));
      return call({ op: "exec", id: this.id, sql, params });
    }
    close() { if (this.closed) return; this.closed = true; call({ op: "close", id: this.id }).catch(() => {}); }
  }

  // blob 을 열고, 성경 꼴 자료면 표 이름(Bible/bible…)도 미리 알아 둔다(bdbTable 이 기다리지 않게)
  async function open(id, blob) {
    await call({ op: "open", id, blob });
    const db = new LazyDb(id);
    try {
      const r = await db.exec("SELECT name FROM sqlite_master WHERE type='table' AND lower(name)='bible' LIMIT 1");
      db.table = (r.length && r[0].values.length) ? r[0].values[0][0] : "Bible";
    } catch (e) { db.table = "Bible"; }
    return db;
  }

  window.SqlLazy = { supported, wanted, open, LAZY_MIN, CACHE_MB: 8 };
})();
