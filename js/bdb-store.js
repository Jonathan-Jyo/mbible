// ============================================================================
// BdbStore - 사용자가 불러온 베들레헴 .bdb 파일을 IndexedDB에 보관
// ----------------------------------------------------------------------------
// · 원본 SQLite 바이트를 그대로 저장 (변환·재배포 없음, 사용자 기기 안에만)
// · 한 번 불러오면 이후 실행에서 자동 사용 (재선택 불필요)
// · list()는 메타(id·name·savedAt)만 localStorage에 캐시해 즉시 반환
//   (예전엔 openCursor가 거대한 bytes까지 매번 역직렬화 → 부팅 지연 원인)
// · 캐시가 없을 때도 열쇠만 읽어 만든다 · 불러오기·지우기는 캐시를 그 자리에서 고친다 (v4.33.9 — 소형폰에서 앱이 꺼지던 원인)
// ============================================================================

const BdbStore = {
  DB_NAME: "bible-bdb-store",
  STORE: "bdbs",
  META_KEY: "bible-bdb-meta",   // localStorage 메타 캐시
  _db: null,
  _meta: null,       // 메모리 캐시
  _rebuildP: null,   // 진행 중인 재구축(single-flight)

  async db() {
    if (this._db) return this._db;
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.DB_NAME, 1);
      req.onupgradeneeded = e =>
        e.target.result.createObjectStore(this.STORE, { keyPath: "id" });
      req.onsuccess = e => { this._db = e.target.result; resolve(this._db); };
      req.onerror = e => reject(e.target.error);
    });
  },

  // ── 메타 캐시 ──────────────────────────────────────────────────────────
  _loadMeta() {
    if (this._meta) return this._meta;
    try { const m = JSON.parse(localStorage.getItem(this.META_KEY) || "null"); if (Array.isArray(m)) { this._meta = m; return m; } } catch (e) {}
    return null;
  },
  _saveMeta(list) {
    this._meta = list;
    try { localStorage.setItem(this.META_KEY, JSON.stringify(list)); } catch (e) {}
  },
  _invalidateMeta() {
    this._meta = null; this._rebuildP = null;
    try { localStorage.removeItem(this.META_KEY); } catch (e) {}
  },
  // 캐시가 없을 때 — **열쇠(id)만** 읽어 메타를 만든다 (v4.33.9)
  // 예전에는 openCursor 로 값을 하나씩 읽었는데, 값에는 자료 바이트(찬미가 악보 묶음 등)가 통째로 들어 있어
  // 저장된 자료 전체(S45 Pro 는 261MB)가 한꺼번에 메모리에 올라왔다. 2GB 폰은 다 읽기 전에 꺼졌고,
  // 그래서 캐시가 끝내 저장되지 않아 성경읽기를 열 때마다 되풀이됐다(2026-11-26 기록판으로 찾음).
  // 이름은 id 에서 얻는다 — id 는 "종류:이름"(dataset-import 의 storeDb). 불러온 때는 모르므로 0
  async _rebuildMeta() {
    // 옛 판이 자모 풀린(NFD) 이름으로 들인 자료를 먼저 NFC 한 벌로 — 같은 이름이 두 번 보이던 것(v5.42.0, js/nfc-fix.js)
    if (window.NfcFix) { try { await window.NfcFix.dedupeBdb(this); } catch (e) { /* 못 고치면 있는 그대로 보인다 */ } }
    const db = await this.db();
    const keys = await new Promise((resolve, reject) => {
      const req = db.transaction(this.STORE).objectStore(this.STORE).getAllKeys();
      req.onsuccess = e => resolve(e.target.result || []);
      req.onerror = e => reject(e.target.error);
    });
    const out = keys.map(id => ({ id: String(id), name: this.nameOf(id), savedAt: 0 }));
    this._saveMeta(out);
    return out;
  },
  // id("종류:이름") → 이름
  nameOf(id) { const s = String(id); const i = s.indexOf(":"); return i >= 0 ? s.slice(i + 1) : s; },

  // id: "bdb:<slug>"  / name: 표시명  / bytes: Uint8Array | ArrayBuffer
  async save(id, name, bytes) {
    if (navigator.storage && navigator.storage.persist) {
      try { await navigator.storage.persist(); } catch (_) {}
    }
    let db = await this.db();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE, "readwrite");
        tx.objectStore(this.STORE).put({ id, name, bytes, savedAt: Date.now() });
        tx.oncomplete = () => resolve();
        tx.onerror = e => reject(e.target.error);
      });
    } catch (e) {
      if (/internal/i.test(String(e && e.message))) {
        // 1단계: 연결만 다시 열기 (기존 자료 보존)
        this._db = null;
        try {
          db = await this.db();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE, "readwrite");
            tx.objectStore(this.STORE).put({ id, name, bytes, savedAt: Date.now() });
            tx.oncomplete = () => resolve();
            tx.onerror = e2 => reject(e2.target.error);
          });
        } catch (e2) {
          // 2단계: DB 삭제 후 재생성 (최후 수단)
          this._db = null;
          await new Promise((resolve) => {
            const req = indexedDB.deleteDatabase(this.DB_NAME);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
          });
          this._invalidateMeta();
          db = await this.db();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE, "readwrite");
            tx.objectStore(this.STORE).put({ id, name, bytes, savedAt: Date.now() });
            tx.oncomplete = () => resolve();
            tx.onerror = e3 => reject(e3.target.error);
          });
        }
      } else throw e;
    }
    // 캐시를 지우지 않고 그 자리에서 고친다 — 지우면 다음 list() 가 다시 만들어야 한다(v4.33.9)
    this._patchMeta(id, { id, name, savedAt: Date.now() });
  },
  // 캐시에 한 줄을 넣거나 바꾸거나(item 이 null 이면) 뺀다. 캐시가 아직 없으면 그대로 둔다(list 가 열쇠만으로 만든다)
  _patchMeta(id, item) {
    const cur = this._loadMeta();
    if (!cur) return;
    const next = cur.filter(x => x.id !== id);
    if (item) next.push(item);
    this._saveMeta(next);
  },

  // 소형폰 판(mini, v4.34.0)은 불러온 자료(.bdb·주석·원어·사전·화잇·찬미가 가사·악보)를 쓰지 않는다 —
  // 열면 통째로 메모리에 올라가 2GB 폰이 꺼진다. 여기 한 곳에서 「없음」으로 답해 모든 화면의 길을 막는다
  mini() { return !!window.MINI_EDITION; },

  // 메타데이터만 (바이트 제외) — 드롭다운·칩 판정용. 캐시 우선.
  async list() {
    if (this.mini()) return [];
    const cached = this._loadMeta();
    const src = cached || await (this._rebuildP || (this._rebuildP = this._rebuildMeta()));
    return src.slice().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  },

  // 목록 기억(localStorage)을 실제 저장소의 열쇠와 맞춘다 — 열쇠만 읽어 가볍다(v5.44.0)
  // 저장소(IndexedDB)만 비워지고 기억이 남으면 목록에는 있는데 열면 「자료를 찾을 수 없습니다」가 된다
  // (2026-12-04 태블릿1, 백업 복원 뒤 찬미가). 바로잡은 목록을 돌려준다
  async verify() {
    if (this.mini()) return [];
    const db = await this.db();
    const keys = await new Promise((resolve, reject) => {
      const req = db.transaction(this.STORE).objectStore(this.STORE).getAllKeys();
      req.onsuccess = e => resolve((e.target.result || []).map(String));
      req.onerror = e => reject(e.target.error);
    });
    const have = new Set(keys);
    const cur = this._loadMeta() || [];
    const kept = cur.filter(x => have.has(x.id));
    const known = new Set(kept.map(x => x.id));
    const added = keys.filter(id => !known.has(id)).map(id => ({ id, name: this.nameOf(id), savedAt: 0 }));
    if (added.length || kept.length !== cur.length || !this._loadMeta()) this._saveMeta(kept.concat(added));
    return this._meta.slice().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  },

  // 바이트를 로드하지 않고 존재 여부만 (getKey)
  async has(id) {
    if (this.mini()) return false;
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const req = db.transaction(this.STORE).objectStore(this.STORE).getKey(id);
      req.onsuccess = e => resolve(e.target.result != null);
      req.onerror = e => reject(e.target.error);
    });
  },

  // 담긴 그대로(ArrayBuffer 또는 Blob) — 옮겨 담기(nfc-fix)처럼 내용을 보지 않는 곳이 쓴다
  async getRaw(id) {
    if (this.mini()) return null;
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const req = db.transaction(this.STORE).objectStore(this.STORE).get(id);
      req.onsuccess = e => resolve(e.target.result ? e.target.result.bytes : null);
      req.onerror = e => reject(e.target.error);
    });
  },

  // 바이트 통째(ArrayBuffer). 악보 묶음처럼 Blob 으로 담긴 것도 풀어서 준다
  async getBytes(id) {
    const raw = await this.getRaw(id);
    if (raw && typeof Blob !== "undefined" && raw instanceof Blob) return raw.arrayBuffer();
    return raw;
  },

  // Blob 으로 — 통째로 메모리에 올리지 않고 필요한 조각만 잘라 읽을 수 있다(v6.11.0, 2차 A2).
  // 옛 판이 ArrayBuffer 로 담은 것은 한 번만 Blob 으로 바꿔 다시 담는다. 다시 꺼낸 Blob 은
  // 브라우저가 디스크에 둔 것을 가리키므로, 그 뒤로는 통째로 읽지 않는다
  // raw: 이미 꺼낸 값이 있으면 넘긴다 — 다시 꺼내지 않는다(통째 읽기를 한 번으로)
  async getBlob(id, raw) {
    if (raw === undefined) raw = await this.getRaw(id);
    if (!raw) return null;
    if (raw instanceof Blob) return raw;
    const m = (this._loadMeta() || []).find(x => x.id === id);
    const name = (m && m.name) || this.nameOf(id);
    const savedAt = (m && m.savedAt) || Date.now();
    let blob = new Blob([raw]); raw = null;            // 옛 바이트는 곧바로 놓는다
    try {
      const db = await this.db();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(this.STORE, "readwrite");
        tx.objectStore(this.STORE).put({ id, name, bytes: blob, savedAt });   // 옛 기록을 다시 읽지 않고 덮는다
        tx.oncomplete = () => resolve();
        tx.onerror = e => reject(e.target.error);
      });
      blob = null;
      const again = await this.getRaw(id);
      return again instanceof Blob ? again : null;
    } catch (e) {
      return blob;        // 다시 담지 못해도 이번에는 메모리의 Blob 으로 본다
    }
  },

  async remove(id) {
    const db = await this.db();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(this.STORE, "readwrite");
      tx.objectStore(this.STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = e => reject(e.target.error);
    });
    this._patchMeta(id, null);
  },
};
