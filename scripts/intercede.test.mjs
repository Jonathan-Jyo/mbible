// 중보기도 1단계 — 저장 구조(분류·가정·사람·중보 기록)와 기도제목 이력 — node --test scripts/intercede.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

function fakeStorage(init) {
  const m = new Map(Object.entries(init || {}));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k)
  };
}
let tick = 1_000_000;
class StepDate extends Date { static now() { return ++tick; } }
// 두 저장소를 한 맥락에 함께 올린다(앱에서도 pray.html 이 둘을 함께 싣는다)
function load(ls) {
  const ctx = { window: { addEventListener() {} }, console, localStorage: ls, Intl, Date: StepDate };
  const src = ["js/pray-store.js", "js/intercede-store.js"]
    .map(f => fs.readFileSync(new URL("../" + f, import.meta.url), "utf8")).join("\n;");
  vm.runInNewContext(src + "\n;globalThis.__x = { PrayStore, IntercedeStore };", ctx);
  return ctx.__x;
}
const plain = (x) => JSON.parse(JSON.stringify(x));

// ── 분류 ──
test("분류 — 처음 열면 대표가 준 목록으로 채워진다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const tops = I.topCats().map(c => c.name);
  assert.deepEqual(plain(tops), ["가족", "살렘", "홍동성경교실", "선교회", "아낙꾸", "특별"]);
  const sub = (n) => I.subCats(I.topCats().find(c => c.name === n).id).map(c => c.name);
  assert.deepEqual(plain(sub("가족")), ["친가", "처가", "친족"]);
  assert.deepEqual(plain(sub("살렘")), ["교회", "동네1", "동네2", "동네3", "동네4"]);
  assert.deepEqual(plain(sub("홍동성경교실")), ["교회", "약국", "동네"]);
  assert.deepEqual(plain(sub("선교회")), ["중국", "동남아", "터키", "한국"]);
  assert.deepEqual(plain(sub("아낙꾸")), ["소곡모", "호부통고", "마나도", "자야푸라", "한국"]);
  assert.deepEqual(plain(sub("특별")), []);
  // 일~금 하루씩(특별은 금요일), 안식일(6)은 분류 대신 고른 사람
  const days = Object.fromEntries(I.topCats().map(c => [c.name, c.days]));
  assert.deepEqual(plain(days), { 가족: [0], 살렘: [1], 홍동성경교실: [2], 선교회: [3], 아낙꾸: [4], 특별: [5] });
  assert.ok(I.topCats().every(c => !c.daily));
});

test("분류 — 추가·이름 바꾸기·순서 바꾸기", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const fam = I.topCats()[0];
  const c = I.addCat({ name: "외가", parent: fam.id });
  assert.deepEqual(plain(I.subCats(fam.id).map(x => x.name)), ["친가", "처가", "친족", "외가"]);
  I.renameCat(c.id, "  외갓집 ");
  assert.equal(I.cat(c.id).name, "외갓집");
  I.moveCatOrder(c.id, -1);
  assert.deepEqual(plain(I.subCats(fam.id).map(x => x.name)), ["친가", "처가", "외갓집", "친족"]);
  assert.throws(() => I.addCat({ name: "  " }), /이름/);
  // 세 단계는 만들지 않는다
  assert.throws(() => I.addCat({ name: "손자", parent: c.id }), /두 단계/);
});

test("분류 — 안에 가정이나 하위 분류가 있으면 지우지 않는다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const fam = I.topCats()[0];
  const chin = I.subCats(fam.id)[0];
  I.addHouse({ catId: chin.id, name: "아버지 가정" });
  assert.equal(I.removeCat(chin.id).ok, false);
  assert.equal(I.removeCat(fam.id).ok, false);
  const empty = I.subCats(fam.id)[2];
  assert.equal(I.removeCat(empty.id).ok, true);
  assert.equal(I.cat(empty.id), null);
});

// ── 가정·사람 ──
test("가정·사람 — 대표자와 구성원, 순서", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const dong1 = I.subCats(I.topCats()[1].id)[1];
  const h = I.addHouse({ catId: dong1.id, name: "김철수 가정" });
  const head = I.addPerson({ houseId: h.id, name: "김철수", relation: "본인", isHead: true });
  const wife = I.addPerson({ houseId: h.id, name: "이영희", relation: "아내" });
  I.addPerson({ houseId: h.id, name: "김하늘", relation: "딸" });
  assert.equal(I.house(h.id).headId, head.id);
  assert.deepEqual(plain(I.members(h.id).map(p => p.name)), ["김철수", "이영희", "김하늘"]);
  I.setHead(h.id, wife.id);                                   // 대표자는 늘 맨 앞
  assert.deepEqual(plain(I.members(h.id).map(p => p.name)), ["이영희", "김철수", "김하늘"]);
  assert.deepEqual(plain(I.housesIn(dong1.id).map(x => x.name)), ["김철수 가정"]);
  assert.throws(() => I.addPerson({ houseId: "없는집", name: "누구" }), /가정/);
  assert.throws(() => I.addHouse({ catId: "없는분류", name: "x" }), /분류/);
});

test("옮기기 — 가정 통째로, 한 사람만(기록이 남는다)", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const [chin, cheo] = I.subCats(I.topCats()[0].id);
  const h = I.addHouse({ catId: chin.id, name: "형님 가정" });
  const son = I.addPerson({ houseId: h.id, name: "조카", relation: "아들" });
  I.moveHouse(h.id, cheo.id);
  assert.equal(I.house(h.id).catId, cheo.id);
  assert.deepEqual(plain(I.housesIn(chin.id)), []);
  // 조카가 결혼해 살렘 동네2 에 새 가정을 꾸림
  const dong2 = I.subCats(I.topCats()[1].id)[2];
  const nh = I.addHouse({ catId: dong2.id, name: "조카 가정" });
  I.movePerson(son.id, nh.id, { asHead: true });
  assert.equal(I.person(son.id).houseId, nh.id);
  assert.equal(I.house(nh.id).headId, son.id);
  assert.deepEqual(plain(I.members(h.id)), []);
  const mv = I.person(son.id).moves;
  assert.equal(mv.length, 1);
  assert.equal(mv[0].from, h.id);
  assert.equal(mv[0].to, nh.id);
});

test("대표자를 다른 가정으로 옮기면 남은 가정의 대표자 자리는 비거나 다음 사람이 맡는다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const chin = I.subCats(I.topCats()[0].id)[0];
  const h = I.addHouse({ catId: chin.id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑", isHead: true });
  const b = I.addPerson({ houseId: h.id, name: "을" });
  const h2 = I.addHouse({ catId: chin.id, name: "나" });
  I.movePerson(a.id, h2.id);
  assert.equal(I.house(h.id).headId, b.id);
  assert.equal(I.house(h2.id).headId, a.id);              // 빈 가정에 들어가면 대표자가 된다
});

test("보관 — 지우지 않고 물러나 있게, 날짜를 남긴다", () => {
  const { IntercedeStore: I, PrayStore: P } = load(fakeStorage());
  const chin = I.subCats(I.topCats()[0].id)[0];
  const h = I.addHouse({ catId: chin.id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑" });
  I.archivePerson(a.id, "2026-12-01");
  assert.equal(I.person(a.id).archivedAt, "2026-12-01");
  assert.deepEqual(plain(I.members(h.id)), []);
  assert.equal(I.members(h.id, { all: true }).length, 1);
  I.restorePerson(a.id);
  assert.equal(I.person(a.id).archivedAt, null);
  // 기도제목이 붙은 사람은 지울 수 없다(보관만)
  P.add({ title: "건강", personId: a.id });
  assert.equal(I.removePerson(a.id).ok, false);
  const b = I.addPerson({ houseId: h.id, name: "을" });
  assert.equal(I.removePerson(b.id).ok, true);
  assert.equal(I.person(b.id), null);
});

// ── 오늘의 분류 ──
test("오늘의 분류 — 요일 지정(특별은 금요일), 안식일은 고른 사람", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const names = (d) => I.catsForDate(d).map(c => c.name);
  assert.deepEqual(plain(names("2026-12-20")), ["가족"]);              // 일요일
  assert.deepEqual(plain(names("2026-12-21")), ["살렘"]);              // 월요일
  assert.deepEqual(plain(names("2026-12-25")), ["특별"]);              // 금요일
  assert.deepEqual(plain(names("2026-12-26")), []);                   // 안식일
  // 안식일: 여러 분류에서 "마음에 남는 사람"을 골라 둔다
  const h1 = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const h2 = I.addHouse({ catId: I.subCats(I.topCats()[3].id)[0].id, name: "나" });
  const a = I.addPerson({ houseId: h1.id, name: "갑" });
  const b = I.addPerson({ houseId: h2.id, name: "을" });
  I.addPerson({ houseId: h2.id, name: "병" });
  assert.equal(I.togglePick(a.id), true);
  I.togglePick(b.id);
  const sab = I.planForDate("2026-12-26");
  assert.equal(sab.sabbath, true);
  assert.deepEqual(plain(sab.people.map(p => p.name)), ["갑", "을"]);
  assert.equal(I.togglePick(b.id), false);
  assert.deepEqual(plain(I.planForDate("2026-12-26").people.map(p => p.name)), ["갑"]);
  assert.deepEqual(plain(I.planForDate("2026-12-21").people), []);    // 평일엔 고른 사람 몫 없음
  I.setConfig({ mode: "all" });
  assert.equal(I.catsForDate("2026-12-26").length, 6);
  assert.equal(I.planForDate("2026-12-26").sabbath, false);
  I.setConfig({ mode: "weekday" });
  const anak = I.topCats().find(c => c.name === "아낙꾸");
  I.setCatDays(anak.id, [4, 6]);
  assert.deepEqual(plain(names("2026-12-26")), ["아낙꾸"]);
});

test("사람 이력 — 사람마다도 다섯 날짜를 남기고, 매일기도 시간대로 넘길 수 있다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑", start: "2026-01-01" });
  assert.deepEqual(plain(a.history), [{ type: "start", date: "2026-01-01", note: "" }]);
  I.addPersonEvent(a.id, "pause", "2026-02-01");
  I.addPersonEvent(a.id, "resume", "2026-03-01");
  I.addPersonEvent(a.id, "answer", "2026-04-01", "구원");
  let p = I.person(a.id);
  assert.equal(p.status, "answered");
  assert.equal(p.answeredAt, "2026-04-01");
  assert.deepEqual(plain(p.history.map(e => e.type)), ["start", "pause", "resume", "answer"]);
  I.removePersonEvent(a.id, 3);
  I.editPersonEvent(a.id, 0, { date: "2025-12-01" });
  p = I.person(a.id);
  assert.equal(p.status, "open");
  assert.equal(p.start, "2025-12-01");
  assert.throws(() => I.addPersonEvent(a.id, "move", "2026-01-01"), /종류/);
  assert.throws(() => I.removePersonEvent(a.id, 0), /시작/);
  // 특별한 분은 매일기도(새벽·점심·저녁)로 넘긴다
  assert.deepEqual(plain(I.personsInSlot("dawn")), []);
  I.setPersonSlots(a.id, ["dawn", "밤중"]);
  assert.deepEqual(plain(I.person(a.id).slots), ["dawn"]);
  assert.deepEqual(plain(I.personsInSlot("dawn").map(x => x.name)), ["갑"]);
  I.addPersonEvent(a.id, "pause", "2026-05-01");                  // 멈추면 시간대 목록에서 빠진다
  assert.deepEqual(plain(I.personsInSlot("dawn")), []);
});

test("옛 사람 자료(이력 없음)는 읽을 때 시작 이력을 만든다", () => {
  const ls = fakeStorage({ "bible-pray-people": JSON.stringify([{ id: "ip-x", houseId: "ih-x", name: "옛분", order: 0 }]) });
  const { IntercedeStore: I } = load(ls);
  const p = I.person("ip-x");
  assert.equal(p.status, "open");
  assert.equal(p.history[0].type, "start");
  assert.deepEqual(plain(p.slots), []);
});

// ── 중보 기록 ──
test("중보 기록 — 사람마다 체크, 가정 한꺼번에", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const chin = I.subCats(I.topCats()[0].id)[0];
  const h = I.addHouse({ catId: chin.id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑" });
  const b = I.addPerson({ houseId: h.id, name: "을" });
  const D = "2026-12-20";
  assert.equal(I.toggleCheck(D, a.id), true);
  assert.equal(I.isChecked(D, a.id), true);
  assert.equal(I.toggleCheck(D, a.id), false);
  I.checkHouse(D, h.id, true);
  assert.deepEqual(plain(I.checked(D).sort()), [a.id, b.id].sort());
  I.checkHouse(D, h.id, false);
  assert.deepEqual(plain(I.checked(D)), []);
  assert.equal(I.log()[D], undefined);                     // 빈 날은 남기지 않는다
});

test("사람을 지우면 그 사람의 중보 기록도 지운다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const chin = I.subCats(I.topCats()[0].id)[0];
  const h = I.addHouse({ catId: chin.id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑" });
  I.toggleCheck("2026-12-20", a.id);
  I.removePerson(a.id);
  assert.deepEqual(plain(I.log()), {});
});

// ── 기도제목 이력 (기존 PrayStore 확장) ──
test("기도제목 — 새로 담으면 시작 이력이 생긴다", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "취업", start: "2026-01-05" });
  assert.deepEqual(plain(it.history), [{ type: "start", date: "2026-01-05", note: "" }]);
});

test("기도제목 — 멈춤·재개를 여러 번 해도 날짜가 모두 남는다", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "건강", start: "2026-01-01" });
  P.addEvent(it.id, "pause", "2026-02-01");
  P.addEvent(it.id, "resume", "2026-03-01");
  P.addEvent(it.id, "pause", "2026-04-01", "이사");
  let x = P.items().find(y => y.id === it.id);
  assert.equal(x.status, "paused");
  assert.equal(x.pausedAt, "2026-04-01");
  P.addEvent(it.id, "resume", "2026-05-01");
  P.addEvent(it.id, "answer", "2026-06-01", "회복");
  x = P.items().find(y => y.id === it.id);
  assert.equal(x.status, "answered");
  assert.equal(x.answeredAt, "2026-06-01");
  assert.equal(x.pausedAt, null);
  assert.deepEqual(plain(x.history.map(e => e.type)), ["start", "pause", "resume", "pause", "resume", "answer"]);
  assert.equal(x.history[3].note, "이사");
});

test("기도제목 — 지난 날짜를 넣으면 날짜 순 자리에 끼고, 상태는 마지막 사건을 따른다", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-01-01" });
  P.addEvent(it.id, "end", "2026-09-01");
  P.addEvent(it.id, "pause", "2026-03-01");               // 나중에 생각나서 넣은 지난 날짜
  const x = P.items().find(y => y.id === it.id);
  assert.deepEqual(plain(x.history.map(e => e.type)), ["start", "pause", "end"]);
  assert.equal(x.status, "closed");
  assert.equal(x.closedAt, "2026-09-01");
  assert.throws(() => P.addEvent(it.id, "fly", "2026-01-01"), /종류/);
  assert.throws(() => P.addEvent(it.id, "pause", "2026/01/01"), /날짜/);
});

test("기도제목 — 이력 날짜 고치기·지우기(시작은 지우지 않는다)", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-01-01" });
  P.addEvent(it.id, "pause", "2026-02-01");
  P.editEvent(it.id, 0, { date: "2025-12-25" });
  let x = P.items().find(y => y.id === it.id);
  assert.equal(x.start, "2025-12-25");
  P.removeEvent(it.id, 1);
  x = P.items().find(y => y.id === it.id);
  assert.equal(x.status, "open");
  assert.equal(x.pausedAt, null);
  assert.throws(() => P.removeEvent(it.id, 0), /시작/);
});

test("기존 화면의 단추(pause·resume·markAnswered·update)도 이력을 남긴다", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-01-01" });
  P.pause(it.id); P.resume(it.id); P.markAnswered(it.id, "감사");
  const it2 = P.add({ title: "b", start: "2026-01-01" });
  P.update(it2.id, { status: "answered", answeredAt: "2026-07-07" });   // 비밀기도 응답 경로
  const items = P.items();
  assert.deepEqual(plain(items.find(y => y.id === it.id).history.map(e => e.type)), ["start", "pause", "resume", "answer"]);
  assert.deepEqual(plain(items.find(y => y.id === it2.id).history.at(-1)), { type: "answer", date: "2026-07-07", note: "" });
});

test("옛 기도제목(이력 없음)은 읽을 때 날짜 칸으로 이력을 만든다", () => {
  const ls = fakeStorage({ "bible-pray-items": JSON.stringify([
    { id: "old", target: "가족", title: "x", status: "answered", start: "2025-01-01", answeredAt: "2025-05-05", slots: ["dawn"] },
    { id: "old2", target: "가족", title: "y", status: "paused", start: "2025-02-02", pausedAt: "2025-03-03", slots: ["eve"] }
  ]) });
  const { PrayStore: P } = load(ls);
  const [a, b] = P.items();
  assert.deepEqual(plain(a.history.map(e => [e.type, e.date])), [["start", "2025-01-01"], ["answer", "2025-05-05"]]);
  assert.deepEqual(plain(b.history.map(e => [e.type, e.date])), [["start", "2025-02-02"], ["pause", "2025-03-03"]]);
});

test("중보 기도제목 — 대상자가 있으면 시간대를 비워 둘 수 있다(새벽·점심·저녁 목록에 뜨지 않게)", () => {
  const { PrayStore: P } = load(fakeStorage());
  const a = P.add({ title: "x", personId: "ip-1", slots: [] });
  assert.deepEqual(plain(a.slots), []);
  assert.equal(a.target, "중보");
  assert.equal(a.personId, "ip-1");
  const h = P.add({ title: "가정 화목", houseId: "ih-1", slots: [] });
  assert.equal(h.houseId, "ih-1");
  const b = P.add({ title: "y", slots: [] });                  // 일반 제목은 예전대로 새벽
  assert.deepEqual(plain(b.slots), ["dawn"]);
  assert.equal(b.target, "개인");
  assert.deepEqual(plain(P.itemsFor({ personId: "ip-1" }).map(x => x.id)), [a.id]);
});

// ── 5 옛 "가족" 기도제목을 중보로 옮기기 ──
test("옮기기 — 가족 대상 제목을 사람·가정에 붙이고, 되돌릴 수 있다", () => {
  const ls = fakeStorage({ "bible-pray-items": JSON.stringify([
    { id: "f1", target: "가족", title: "어머니 건강", person: "어머니", status: "open", start: "2025-01-01", slots: ["dawn", "eve"] },
    { id: "f2", target: "가족", title: "형님 가정", status: "open", start: "2025-01-01", slots: ["eve"] },
    { id: "v1", target: "VIP", title: "x", status: "open", start: "2025-01-01", slots: ["dawn"] }
  ]) });
  const { IntercedeStore: I, PrayStore: P } = load(ls);
  assert.deepEqual(plain(P.icpCandidates().map(x => x.id)), ["f1", "f2"]);
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "본가" });
  const mom = I.addPerson({ houseId: h.id, name: "어머니" });
  assert.deepEqual(plain(I.findByName("어머니").map(p => p.id)), [mom.id]);   // 이름으로 추천
  P.attachToIcp("f1", { personId: mom.id });
  P.attachToIcp("f2", { houseId: h.id }, { keepSlots: true });
  let f1 = P.items().find(x => x.id === "f1");
  assert.equal(f1.target, "중보");
  assert.equal(f1.personId, mom.id);
  assert.deepEqual(plain(f1.slots), []);                    // 기본: 중보 탭에서만
  assert.deepEqual(plain(P.items().find(x => x.id === "f2").slots), ["eve"]);
  assert.deepEqual(plain(P.icpCandidates()), []);
  assert.deepEqual(plain(P.itemsFor({ personId: mom.id }).map(x => x.id)), ["f1"]);
  assert.equal(I.removePerson(mom.id).ok, false);            // 제목이 붙었으니 지우지 않는다
  P.detachFromIcp("f1");
  f1 = P.items().find(x => x.id === "f1");
  assert.equal(f1.target, "가족");
  assert.deepEqual(plain(f1.slots), ["dawn", "eve"]);
  assert.equal(f1.personId, null);
  assert.throws(() => P.attachToIcp("f1", {}), /사람이나 가정/);
});

// ── 2단계에서 찾은 것: 시작일보다 앞선 날짜 ──
test("이력 — 시작일보다 앞선 날짜는 받지 않는다(시작이 늘 맨 앞)", () => {
  const { PrayStore: P, IntercedeStore: I } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-12-20" });
  assert.throws(() => P.addEvent(it.id, "pause", "2026-12-10"), /시작일/);
  P.addEvent(it.id, "pause", "2026-12-21");
  assert.throws(() => P.editEvent(it.id, 0, { date: "2026-12-25" }), /뒤/);   // 시작을 뒤 기록보다 늦게
  assert.throws(() => P.editEvent(it.id, 1, { date: "2026-12-01" }), /시작일/);
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const p = I.addPerson({ houseId: h.id, name: "갑", start: "2026-12-20" });
  assert.throws(() => I.addPersonEvent(p.id, "pause", "2026-12-10"), /시작일/);
  I.addPersonEvent(p.id, "pause", "2026-12-20");                               // 같은 날은 된다
  assert.deepEqual(plain(I.person(p.id).history.map(e => e.type)), ["start", "pause"]);
  assert.throws(() => I.editPersonEvent(p.id, 0, { date: "2026-12-30" }), /뒤/);
});

// ── 검토에서 찾은 것 ──
test("이력 — 메모만 고치면 제자리(같은 날 멈춤·재개 순서가 뒤집히지 않는다)", () => {
  const { PrayStore: P, IntercedeStore: I } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-12-01" });
  P.addEvent(it.id, "pause", "2026-12-05");
  P.addEvent(it.id, "resume", "2026-12-05");
  P.editEvent(it.id, 1, { note: "출장" });
  const x = P.items().find(y => y.id === it.id);
  assert.deepEqual(plain(x.history.map(e => e.type)), ["start", "pause", "resume"]);
  assert.equal(x.status, "open");
  assert.equal(x.history[1].note, "출장");
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const p = I.addPerson({ houseId: h.id, name: "갑", start: "2026-12-01" });
  I.addPersonEvent(p.id, "pause", "2026-12-05");
  I.addPersonEvent(p.id, "resume", "2026-12-05");
  I.editPersonEvent(p.id, 1, { note: "메모" });
  assert.equal(I.person(p.id).status, "open");
});

test("이력 — 응답 뒤에 종료를 적어도 응답 날짜는 남는다", () => {
  const { PrayStore: P } = load(fakeStorage());
  const it = P.add({ title: "a", start: "2026-01-01" });
  P.addEvent(it.id, "answer", "2026-03-01");
  P.addEvent(it.id, "end", "2026-04-01");
  const x = P.items().find(y => y.id === it.id);
  assert.equal(x.status, "closed");
  assert.equal(x.answeredAt, "2026-03-01");
});

test("안식일 고른 사람 — 보관한 가정의 사람은 빠진다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const p = I.addPerson({ houseId: h.id, name: "갑" });
  I.togglePick(p.id);
  assert.equal(I.picks().length, 1);
  I.archiveHouse(h.id);
  assert.equal(I.picks().length, 0);
});

test("시간대 여럿에 올린 사람도 체크는 하루 한 번(대표 요청 1)", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const h = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "가" });
  const p = I.addPerson({ houseId: h.id, name: "갑" });
  I.setPersonSlots(p.id, ["dawn", "eve"]);
  assert.equal(I.personsInSlot("dawn").length, 1);
  assert.equal(I.personsInSlot("eve").length, 1);
  I.toggleCheck("2026-12-20", p.id);                     // 새벽에서 체크
  assert.equal(I.isChecked("2026-12-20", p.id), true);    // 저녁 줄도 같은 기록을 본다
  assert.deepEqual(plain(I.checked("2026-12-20")), [p.id]);
});

// ── 3·4단계 ──
test("그날 기도할 사람 — 오늘 분류의 사람 + (안식일) 고른 사람, 보관·종료한 사람은 빼고 한 번씩", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const fam = I.topCats()[0];
  const h = I.addHouse({ catId: I.subCats(fam.id)[0].id, name: "가" });
  const a = I.addPerson({ houseId: h.id, name: "갑" });
  const b = I.addPerson({ houseId: h.id, name: "을" });
  const c = I.addPerson({ houseId: h.id, name: "병" });
  I.archivePerson(b.id);
  I.addPersonEvent(c.id, "end", I.today());
  assert.deepEqual(plain(I.peopleForDate("2026-12-20").map(p => p.name)), ["갑"]);   // 일요일 = 가족
  assert.deepEqual(plain(I.peopleForDate("2026-12-21")), []);
  I.togglePick(a.id);
  assert.deepEqual(plain(I.peopleForDate("2026-12-26").map(p => p.name)), ["갑"]);   // 안식일
  I.setCatDays(fam.id, [0, 6]);
  assert.equal(I.peopleForDate("2026-12-26").length, 1);                            // 겹쳐도 한 번
});

test("설정 — 오늘의 기도에 중보 줄을 둘 시간대(없음 포함)", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  assert.equal(I.config().slot, "eve");
  I.setConfig({ slot: "dawn" });
  assert.equal(I.config().slot, "dawn");
  I.setConfig({ slot: "none" });
  assert.equal(I.config().slot, "none");
  I.setConfig({ slot: "밤중" });
  assert.equal(I.config().slot, "eve");
});

test("검색 — 이름·관계·가정 이름으로 찾는다(가정 이름이 맞으면 식구 모두)", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const h = I.addHouse({ catId: I.subCats(I.topCats()[1].id)[1].id, name: "김철수 집사 가정" });
  I.addPerson({ houseId: h.id, name: "김철수", relation: "본인" });
  I.addPerson({ houseId: h.id, name: "이영희", relation: "아내" });
  const h2 = I.addHouse({ catId: I.subCats(I.topCats()[0].id)[0].id, name: "본가" });
  I.addPerson({ houseId: h2.id, name: "어머니", relation: "어머니" });
  const names = (q) => I.search(q).flatMap(r => r.people.map(p => p.name));
  assert.deepEqual(plain(names("영희")), ["이영희"]);
  assert.deepEqual(plain(names("철수")), ["김철수", "이영희"]);      // 가정 이름에 맞으니 식구 모두
  assert.deepEqual(plain(names("아내")), ["이영희"]);
  assert.deepEqual(plain(names("  ")), []);
  assert.equal(I.search("본가")[0].house.name, "본가");
});

// ── 백업 복원 뒤 분류가 두 벌(2026-12-23 대표) ──
// 앱이 쓰는 진짜 복원 규칙(BackupCore 의 합치기)과 같게: 아이디가 같으면 백업 것, 다르면 덧붙임
function mergeById(ls, key, incoming) {
  const map = new Map(JSON.parse(ls.getItem(key) || "[]").map(x => [x.id, x]));
  incoming.forEach(x => map.set(x.id, x));
  ls.setItem(key, JSON.stringify([...map.values()]));
}
const KEYS = ["bible-pray-icats", "bible-pray-houses", "bible-pray-people"];

test("다른 기기의 백업을 합쳐도 분류는 한 벌, 가정·사람은 그대로", () => {
  // 폰: 가정을 넣고 요일을 바꾸고 새 중분류를 더했다
  const phone = fakeStorage();
  const { IntercedeStore: A } = load(phone);
  const mission = A.topCats()[3], china = A.subCats(mission.id)[0];
  A.setCatDays(mission.id, [3, 6]);
  const mongol = A.addCat({ name: "몽골", parent: mission.id });
  const h = A.addHouse({ catId: china.id, name: "김 형님" });
  const p = A.addPerson({ houseId: h.id, name: "김", isHead: true });
  A.addHouse({ catId: mongol.id, name: "몽골 가정" });
  // 맥: 한 번 열어 기본 분류만 생긴 상태 + 이 기기에서 넣은 가정 하나
  const mac = fakeStorage();
  const { IntercedeStore: B } = load(mac);
  const fam = B.topCats()[0];
  B.addHouse({ catId: B.subCats(fam.id)[0].id, name: "맥에서 넣은 가정" });
  KEYS.forEach(k => mergeById(mac, k, JSON.parse(phone.getItem(k) || "[]")));

  assert.deepEqual(plain(B.topCats().map(c => c.name)), ["가족", "살렘", "홍동성경교실", "선교회", "아낙꾸", "특별"]);
  const m = B.topCats().find(c => c.name === "선교회");
  assert.deepEqual(plain(B.subCats(m.id).map(c => c.name)), ["중국", "동남아", "터키", "한국", "몽골"]);
  assert.deepEqual(plain(m.days), [3, 6]);                         // 가정이 든 쪽의 설정을 남긴다
  const cn = B.subCats(m.id)[0];
  assert.deepEqual(plain(B.housesIn(cn.id).map(x => x.name)), ["김 형님"]);
  assert.equal(B.members(h.id)[0].id, p.id);
  assert.equal(B.search("맥에서").length, 1);
  assert.equal(B.search("몽골").length, 1);
  assert.equal(B.houses().length, 3);
  // 모든 가정이 실제로 있는 분류에 속한다
  assert.ok(B.houses().every(x => B.cat(x.catId)));
  // 같은 백업을 또 합쳐도 그대로
  KEYS.forEach(k => mergeById(mac, k, JSON.parse(phone.getItem(k) || "[]")));
  assert.equal(B.topCats().length, 6);
  assert.equal(B.cats().length, 27);                               // 기본 26 + 몽골
  assert.equal(B.houses().length, 3);
  assert.ok(B.houses().every(x => B.cat(x.catId)));
});

test("다른 대분류 아래의 같은 이름(교회·한국)은 합치지 않는다", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  assert.equal(I.cats().filter(c => c.name === "교회").length, 2);
  assert.equal(I.cats().filter(c => c.name === "한국").length, 2);
});

test("같은 자리에 같은 이름의 분류는 만들거나 고치지 못한다(한글 꼴이 달라도)", () => {
  const { IntercedeStore: I } = load(fakeStorage());
  const fam = I.topCats()[0];
  assert.throws(() => I.addCat({ name: "친가", parent: fam.id }), /이미/);
  assert.throws(() => I.addCat({ name: "살렘".normalize("NFD") }), /이미/);
  assert.throws(() => I.renameCat(I.subCats(fam.id)[1].id, "친가"), /이미/);
  I.renameCat(I.subCats(fam.id)[0].id, "친가");                     // 자기 이름 그대로는 된다
});
