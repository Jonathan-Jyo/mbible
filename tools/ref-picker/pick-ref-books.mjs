#!/usr/bin/env node
// ============================================================================
// 참고도서 고르기 — 책 묶음에서 「참고도서」로 넣을 수 있는 PDF·epub 만 골라 복사해 모은다 (v1.0.0, 2026-12-06)
// ----------------------------------------------------------------------------
// 앱(항상예수께로 5.47.1~)이 재등록 때 쓰는 판정과 **같은 코드**를 쓴다 — js/pdf-rdb.js 를 그대로 불러온다.
//   글자 PDF ✓            → 넣을 수 있음
//   스캔(기계 글자층)  ✗  → 스캔 그림 위에 OCR 글자를 보이지 않게 깐 PDF(오타가 많다) — 전용 리더기로
//   스캔(글자 없음)    ✗  → 그림뿐인 PDF
//   epub ✓                → 넣을 수 있음 · 그림 위주 epub·잠긴 epub(DRM) ✗
//
//   node tools/ref-picker/pick-ref-books.mjs <폴더나 파일 …> [--to <모을 폴더>] [--dry]
//     --to   고른 책을 복사해 모을 폴더. 없으면 고른 폴더 옆에 「<이름> (참고도서로 고른 것)」
//     --dry  고르기만 하고 복사하지 않는다(결과표만)
//     --open 끝나면 모은 폴더를 파인더로 연다(빠른 동작이 쓴다)
//   원본은 옮기거나 지우지 않는다. 복사는 APFS 복제(같은 디스크면 자리를 더 쓰지 않음).
//   모은 폴더에 「참고도서 고르기 결과_날짜.md」 를 남긴다. 마지막 줄에 한 줄 요약(빠른 동작 알림용)
// ============================================================================
import fs from "node:fs";
import path from "node:path";

const VERSION = "1.0.0";
import { judgePdf, judgeEpub } from "./judge.mjs";

// ── 훑기 ────────────────────────────────────────────────────────────────
function collect(inputs, skipDir) {
  const out = [];
  const walk = (p) => {
    let st; try { st = fs.statSync(p); } catch (e) { return; }
    const base = path.basename(p);
    if (base.startsWith(".") || base === "__MACOSX") return;
    if (st.isDirectory()) {
      if (skipDir && path.resolve(p) === path.resolve(skipDir)) return;   // 모으는 폴더는 다시 훑지 않는다
      for (const k of fs.readdirSync(p).sort()) walk(path.join(p, k));
    } else if (/\.(pdf|epub)$/i.test(base)) out.push(p);
  };
  inputs.forEach(walk);
  return out;
}
function freeName(dir, name) {
  let p = path.join(dir, name);
  if (!fs.existsSync(p)) return p;
  const ext = path.extname(name), stem = name.slice(0, name.length - ext.length);
  for (let i = 2; ; i++) { p = path.join(dir, `${stem} ${i}${ext}`); if (!fs.existsSync(p)) return p; }
}
const mb = (n) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + "MB";
const stamp = () => { const d = new Date(), z = (x) => String(x).padStart(2, "0"); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`; };

async function main(argv) {
  const args = argv.slice(2);
  const dry = args.includes("--dry"), openAfter = args.includes("--open");
  const ti = args.indexOf("--to");
  let to = ti >= 0 ? args[ti + 1] : null;
  const inputs = args.filter((a, i) => !a.startsWith("--") && !(ti >= 0 && i === ti + 1)).map(a => path.resolve(a));
  if (!inputs.length) { console.log(`참고도서 고르기 v${VERSION}\n사용: pick-ref-books.mjs <폴더나 파일 …> [--to <모을 폴더>] [--dry]`); return 2; }
  if (!to) {
    const first = inputs[0];
    const isDir = fs.existsSync(first) && fs.statSync(first).isDirectory();
    to = isDir && inputs.length === 1 ? path.join(path.dirname(first), `${path.basename(first)} (참고도서로 고른 것)`)
                                      : path.join(path.dirname(first), "참고도서로 고른 것");
  }
  to = path.resolve(to);
  const files = collect(inputs, to);
  if (!files.length) { console.log("PDF·epub 이 없습니다"); return 0; }
  const rows = [];
  for (const [i, f] of files.entries()) {
    process.stderr.write(`[${i + 1}/${files.length}] ${path.basename(f)}\n`);
    const size = fs.statSync(f).size;
    let r;
    try { r = /\.pdf$/i.test(f) ? await judgePdf(f) : await judgeEpub(f); }
    catch (e) { r = { ok: false, kind: "살피지 못함", why: String((e && e.message) || e).slice(0, 80) }; }
    rows.push(Object.assign({ file: f, size }, r));
  }
  const good = rows.filter(r => r.ok);
  if (!dry && good.length) {
    fs.mkdirSync(to, { recursive: true });
    for (const r of good) {
      const dest = freeName(to, path.basename(r.file));
      fs.copyFileSync(r.file, dest, fs.constants.COPYFILE_FICLONE);   // 같은 디스크면 APFS 복제
      r.copied = path.basename(dest);
    }
  }
  // 결과표
  const rel = (f) => { const base = inputs.length === 1 && fs.statSync(inputs[0]).isDirectory() ? inputs[0] : path.dirname(inputs[0]); return path.relative(base, f) || path.basename(f); };
  const md = [`# 참고도서 고르기 결과 — ${stamp()}`, "",
    `- 도구: 참고도서 고르기 v${VERSION} (항상예수께로 앱의 판정과 같다)`,
    `- 살핀 곳: ${inputs.join(" · ")}`,
    `- 모은 곳: ${dry ? "(고르기만 함 — 복사하지 않음)" : to}`,
    `- 결과: 넣을 수 있음 **${good.length}권** · 안 됨 ${rows.length - good.length}권 (모두 ${rows.length}권)`, "",
    "넣을 수 있는 책은 tojesus 폴더(또는 tojesus/ebooks/ref)에 넣고 앱에서 🔄 재등록하세요. 안 되는 책은 전용 리더기(PDF 앱·전자책 앱)로 읽으세요.", "",
    "| | 책 | 판정 | 까닭 | 크기 |", "|---|---|---|---|---|",
    ...rows.map(r => `| ${r.ok ? "✅" : "✗"} | ${rel(r.file).replace(/\|/g, "\\|")} | ${r.kind}${r.pages ? ` · ${r.pages}쪽` : ""} | ${r.why} | ${mb(r.size)} |`)];
  if (!dry && good.length) {
    fs.writeFileSync(path.join(to, `참고도서 고르기 결과_${stamp()}.md`), md.join("\n") + "\n");
    if (openAfter) { try { (await import("node:child_process")).execFileSync("open", [to]); } catch (e) { /* 파인더를 못 열어도 결과는 남는다 */ } }
  }
  console.log(md.join("\n"));
  console.log(`\n✓ 참고도서로 넣을 수 있는 책 ${good.length}권${dry || !good.length ? "" : ` → 「${path.basename(to)}」에 복사`} · 안 됨 ${rows.length - good.length}권 (참고도서 고르기 v${VERSION})`);
  return 0;
}

main(process.argv).then(code => process.exit(code), e => { console.error("✗ 실패 —", (e && e.message) || e); process.exit(1); });
