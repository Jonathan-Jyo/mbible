#!/usr/bin/env node
// ============================================================================
// tojesus로 보내기 — 고른 파일·폴더를 tojesus 의 제자리에 복사한다 (v1.0.0, 2026-12-06)
// ----------------------------------------------------------------------------
// 자리는 앱(항상예수께로)이 압축을 풀 때 쓰는 규칙과 **같은 코드**(js/dataset-import.js placeEntry)로 정한다.
//   zip → _inbox(앱이 재등록 때 풀지 묻는다) · 화잇 .wdb → e_books/<KR·EN…> · 참고도서 .rdb·.epub·.pdf → e_books 바로 아래 ·
//   성경·주석·원어·사전·찬미가 자료 → bethlehem · 주소록 .json → mr_hymnal · 구역 이름 폴더(praise/…)는 그 구역 그대로
//   PDF·epub 은 「참고도서 고르기」와 같은 판정으로 걸러 스캔본은 보내지 않는다
//   어느 구역인지 모르는 음원은 한 번 묻는다(찬양 · 설교·오디오북 · 성경 오디오 · 보내지 않음)
//
//   node tools/send-tojesus/send-to-tojesus.mjs <파일·폴더 …> [--to <tojesus 폴더>] [--audio praise|a_sermon|a_bible|a_books|skip] [--replace|--keep] [--open]
//     --to      보낼 tojesus. 없으면 찾아서(외장 디스크·SD카드의 tojesus, ~/tojesus) 하나면 그것, 여럿이면 묻는다
//     --audio   모르는 음원을 둘 구역. 없으면 묻는다
//     --replace 같은 이름의 다른 파일을 바꾼다 / --keep 두고 건너뛴다. 없으면 묻는다(크기가 같으면 늘 건너뜀)
//     --open    끝나면 tojesus 폴더를 연다
//   원본은 옮기거나 지우지 않는다(복사, 같은 디스크면 APFS 복제). 마지막 줄은 한 줄 요약(빠른 동작 알림용)
// ============================================================================
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { judgePdf, judgeEpub, loadAppScript } from "../ref-picker/judge.mjs";

const VERSION = "1.1.0";
// 구역 이름은 앱과 같은 곳(js/tj-areas.js)에서 — v6.14.0 새 이름(a_bible · e_books · a_books · a_sermon · mr_hymnal)
const D = loadAppScript("js/dataset-import.js", "DatasetImport", { TjAreas: loadAppScript("js/tj-areas.js", "TjAreas") });
const AUDIO_AREAS = { praise: "찬양 앨범(praise)", a_sermon: "오디오 설교(a_sermon)", a_bible: "오디오 성경(a_bible)", a_books: "오디오북(a_books)" };

// ── 묻기 — 맥 기본 대화창(osascript). 못 띄우면 null(정해진 기본값으로 간다) ──
const q = (s) => `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
function osa(script) {
  try { return execFileSync("osascript", ["-e", script], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); }
  catch (e) { return null; }                                   // 취소를 눌러도 여기로 온다
}
function chooseList(items, prompt) {
  const r = osa(`choose from list {${items.map(q).join(", ")}} with title "tojesus로 보내기" with prompt ${q(prompt)} default items {${q(items[0])}}`);
  return !r || r === "false" ? null : r;
}
function askYesNo(prompt, yes, no) {
  const r = osa(`button returned of (display dialog ${q(prompt)} with title "tojesus로 보내기" buttons {${q(no)}, ${q(yes)}} default button ${q(yes)})`);
  return r === yes;
}
function chooseFolder() {
  const r = osa(`POSIX path of (choose folder with prompt "보낼 tojesus 폴더를 고르세요")`);
  return r ? r.replace(/\/$/, "") : null;
}

// ── tojesus 찾기 — 외장 디스크·SD카드 맨 위, 내 폴더 ──
function findTojesus() {
  const out = [];
  const look = (dir) => { try { for (const k of fs.readdirSync(dir)) if (/^tojesus$/i.test(k) && fs.statSync(path.join(dir, k)).isDirectory()) out.push(path.join(dir, k)); } catch (e) { /* 못 읽는 자리 */ } };
  try { for (const v of fs.readdirSync("/Volumes")) if (!/^Macintosh HD/.test(v)) look(path.join("/Volumes", v)); } catch (e) {}
  look(os.homedir());
  return out;
}

// ── 고른 것 펼치기 — 폴더는 그 이름부터의 상대 경로로(앱의 압축 풀기와 같은 꼴) ──
function expand(inputs) {
  const out = [];
  for (const inp of inputs) {
    let st; try { st = fs.statSync(inp); } catch (e) { continue; }
    if (!st.isDirectory()) { out.push({ abs: inp, rel: path.basename(inp) }); continue; }
    const base = path.dirname(inp);
    const walk = (d) => {
      for (const k of fs.readdirSync(d).sort()) {
        if (k.startsWith(".") || k === "__MACOSX") continue;
        const p = path.join(d, k);
        if (fs.statSync(p).isDirectory()) walk(p);
        else out.push({ abs: p, rel: path.relative(base, p) });
      }
    };
    walk(inp);
  }
  return out;
}

async function main(argv) {
  const args = argv.slice(2);
  const val = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
  const flags = new Set(args.filter(a => a.startsWith("--")));
  const inputs = args.filter((a, i) => !a.startsWith("--") && !["--to", "--audio"].includes(args[i - 1])).map(a => path.resolve(a));
  if (!inputs.length) { console.log(`tojesus로 보내기 v${VERSION}\n사용: send-to-tojesus.mjs <파일·폴더 …> [--to <tojesus>] [--audio praise|a_sermon|a_bible|a_books|skip] [--replace|--keep] [--open]`); return 2; }

  // 1) 보낼 tojesus
  let to = val("--to");
  if (!to) {
    const found = findTojesus();
    if (found.length === 1) to = found[0];
    else {
      const OTHER = "다른 폴더 고르기…";
      const pick = chooseList([...found, OTHER], found.length ? "어느 tojesus 로 보낼까요?" : "tojesus 폴더를 찾지 못했습니다. 고르세요.");
      to = pick === OTHER || (!pick && !found.length) ? chooseFolder() : pick;
    }
  }
  if (!to) { console.log("✗ 보낼 tojesus 를 정하지 않았습니다 — 그만둡니다"); return 1; }
  to = path.resolve(to);
  if (!/^tojesus$/i.test(path.basename(to)) && !fs.existsSync(path.join(to, "tojesus.json")) && !flags.has("--to-anyway")) {
    if (!askYesNo(`「${path.basename(to)}」는 tojesus 폴더가 아닌 것 같습니다. 그래도 이 안에 구역 폴더를 만들어 보낼까요?`, "보내기", "그만두기")) { console.log("✗ 그만두었습니다"); return 1; }
  }

  // 2) 자리 정하기 — 앱과 같은 규칙
  const items = expand(inputs);
  const plan = [], skipped = [], askAudio = [];
  for (const it of items) {
    const r = D.placeEntry(it.rel);
    if (r.skip) { if (r.skip !== "junk") skipped.push([it.rel, "자료·음원·압축이 아님"]); continue; }
    // 음원은 곡이 든 폴더(앨범) 이름만 남긴다 — 고른 겉 폴더(「보낼것」)가 praise/보낼것/앨범A 처럼 끼지 않게
    if (r.ask) { const segs = it.rel.split("/"); askAudio.push(Object.assign({}, it, { relAsk: segs.slice(-2).join("/") })); continue; }
    plan.push(Object.assign({}, it, { dest: r.dest }));
  }
  if (askAudio.length) {
    let area = val("--audio");
    if (!area) {
      const labels = [...Object.values(AUDIO_AREAS), "보내지 않음"];
      const pick = chooseList(labels, `어느 구역인지 모르는 음원 ${askAudio.length}개 — 어디에 둘까요?`);
      area = Object.keys(AUDIO_AREAS).find(k => AUDIO_AREAS[k] === pick) || "skip";
    }
    if (area === "skip" || !AUDIO_AREAS[area]) askAudio.forEach(it => skipped.push([it.rel, "음원 — 보내지 않음으로 고름"]));
    else askAudio.forEach(it => plan.push(Object.assign({}, it, { dest: D.destForAsk(area, it.relAsk, path.basename(path.dirname(it.abs))) })));
  }

  // 3) PDF·epub 판정 — 스캔본은 보내지 않는다
  const send = [];
  for (const it of plan) {
    if (/\.(pdf|epub)$/i.test(it.abs)) {
      process.stderr.write(`살피는 중 — ${path.basename(it.abs)}\n`);
      const j = /\.pdf$/i.test(it.abs) ? await judgePdf(it.abs) : await judgeEpub(it.abs);
      if (!j.ok) { skipped.push([it.rel, `${j.kind} — 전용 리더기로`]); continue; }
    }
    send.push(it);
  }

  // 4) 같은 이름 — 크기가 같으면 건너뛰고, 다르면 한 번 묻는다
  const same = [], clash = [];
  for (const it of send) {
    const d = path.join(to, it.dest);
    if (!fs.existsSync(d)) continue;
    if (fs.statSync(d).size === fs.statSync(it.abs).size) same.push(it); else clash.push(it);
  }
  let replace = flags.has("--replace") ? true : flags.has("--keep") ? false : null;
  if (clash.length && replace === null) replace = askYesNo(`tojesus 에 같은 이름의 다른 파일이 ${clash.length}개 있습니다:\n${clash.slice(0, 5).map(x => "· " + x.dest).join("\n")}${clash.length > 5 ? `\n… 외 ${clash.length - 5}개` : ""}\n\n새 것으로 바꿀까요?`, "바꾸기", "두기");
  const sameSet = new Set(same), clashSet = new Set(clash);
  let copied = 0, replaced = 0;
  for (const it of send) {
    if (sameSet.has(it)) continue;
    if (clashSet.has(it) && !replace) { skipped.push([it.rel, "같은 이름의 다른 파일이 있어 둠"]); continue; }
    const d = path.join(to, it.dest);
    fs.mkdirSync(path.dirname(d), { recursive: true });
    if (clashSet.has(it)) { fs.rmSync(d); replaced++; }
    fs.copyFileSync(it.abs, d, fs.constants.COPYFILE_FICLONE);
    copied++;
  }

  // 5) 보고
  const byArea = {};
  send.filter(it => !sameSet.has(it) && !(clashSet.has(it) && !replace)).forEach(it => { const a = it.dest.split("/").slice(0, /^e_books\/(KR|EN|CN|JP|ID)\//.test(it.dest) ? 2 : 1).join("/"); byArea[a] = (byArea[a] || 0) + 1; });
  console.log(`tojesus로 보내기 v${VERSION} — ${to}`);
  Object.entries(byArea).forEach(([a, n]) => console.log(`  ${a}/ ← ${n}개`));
  if (same.length) console.log(`  이미 같은 파일 ${same.length}개 — 건너뜀`);
  skipped.forEach(([f, why]) => console.log(`  ✗ ${f} — ${why}`));
  if (flags.has("--open")) { try { execFileSync("open", [to]); } catch (e) { /* 열지 못해도 복사는 끝났다 */ } }
  const parts = [`${copied}개 보냄${replaced ? `(바꿈 ${replaced})` : ""}`];
  if (same.length) parts.push(`이미 있음 ${same.length}`);
  if (skipped.length) parts.push(`안 보냄 ${skipped.length}`);
  console.log(`\n✓ tojesus 에 ${parts.join(" · ")} — 앱에서 🔄 재등록하세요 (tojesus로 보내기 v${VERSION})`);
  return 0;
}

main(process.argv).then(code => process.exit(code), e => { console.error("✗ 실패 —", (e && e.message) || e); console.log(`✗ 보내지 못했습니다 — ${(e && e.message) || e}`); process.exit(1); });
