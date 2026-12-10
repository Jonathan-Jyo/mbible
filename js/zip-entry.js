// ============================================================================
// ZipEntry — zip 안의 파일 하나만 꺼낸다 (v6.11.0, 2차 A2 「필요한 만큼 읽기」)
// ----------------------------------------------------------------------------
// 찬미가 악보(.cmp)는 110MB 짜리 zip 이다. 예전에는 한 장을 볼 때도 zip 을 통째로
// 메모리에 올려 JSZip 으로 풀었다. 이제는 Blob(디스크에 있는 파일 조각)에서
//   ① 끝의 목차(central directory)만 읽어 이름 → 자리 표를 만들고
//   ② 고른 파일의 자리만 잘라 읽어 푼다
// 그래서 한 장에 수백 KB 만 쓴다. 풀 수 없는 꼴(zip64·암호·모르는 압축)이면
// null 을 돌려주고, 부른 쪽이 예전 길(JSZip 통째)로 간다.
// ============================================================================
(function () {
  const SIG_EOCD = 0x06054b50, SIG_CEN = 0x02014b50, SIG_LOC = 0x04034b50;
  const EOCD_MIN = 22, TAIL_MAX = 22 + 65535;   // 끝 기록 + 꼬리말(주석) 최대 길이

  async function readRange(blob, start, end) {
    return new Uint8Array(await blob.slice(start, end).arrayBuffer());
  }
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  function decodeName(bytes, utf8) {
    try { return new TextDecoder(utf8 ? "utf-8" : "latin1").decode(bytes); }
    catch (e) { return String.fromCharCode(...bytes); }
  }

  // 목차를 읽어 Map(이름 → {method, csize, usize, lho}) 을 만든다. 못 읽으면 null
  async function index(blob) {
    if (!blob || blob.size < EOCD_MIN) return null;
    const tailStart = Math.max(0, blob.size - TAIL_MAX);
    const tail = await readRange(blob, tailStart, blob.size);
    let p = -1;
    for (let i = tail.length - EOCD_MIN; i >= 0; i--) { if (u32(tail, i) === SIG_EOCD) { p = i; break; } }
    if (p < 0) return null;
    const count = u16(tail, p + 10), cdSize = u32(tail, p + 12), cdOff = u32(tail, p + 16);
    if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) return null;   // zip64 — 예전 길로
    if (cdOff + cdSize > blob.size) return null;
    const cd = await readRange(blob, cdOff, cdOff + cdSize);
    const map = new Map();
    let o = 0;
    for (let n = 0; n < count; n++) {
      if (o + 46 > cd.length || u32(cd, o) !== SIG_CEN) return null;
      const flags = u16(cd, o + 8), method = u16(cd, o + 10);
      const csize = u32(cd, o + 20), usize = u32(cd, o + 24);
      const nl = u16(cd, o + 28), xl = u16(cd, o + 30), cl = u16(cd, o + 32);
      const lho = u32(cd, o + 42);
      const name = decodeName(cd.subarray(o + 46, o + 46 + nl), (flags & 0x800) !== 0);
      map.set(name, { method, csize, usize, lho, enc: (flags & 1) !== 0 });
      o += 46 + nl + xl + cl;
    }
    return map;
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") return null;
    try {
      const ds = new DecompressionStream("deflate-raw");
      const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
      return new Uint8Array(await out.arrayBuffer());
    } catch (e) { return null; }     // 이 기기가 deflate-raw 를 모른다 — 예전 길로
  }

  // 목차의 한 줄(ent)이 가리키는 파일을 꺼낸다. 못 꺼내면 null
  async function read(blob, ent) {
    if (!ent || ent.enc) return null;
    const head = await readRange(blob, ent.lho, ent.lho + 30);
    if (head.length < 30 || u32(head, 0) !== SIG_LOC) return null;
    const start = ent.lho + 30 + u16(head, 26) + u16(head, 28);
    const raw = await readRange(blob, start, start + ent.csize);
    if (ent.method === 0) return raw;
    if (ent.method === 8) return inflateRaw(raw);
    return null;
  }

  const api = { index, read };
  if (typeof window !== "undefined") window.ZipEntry = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
