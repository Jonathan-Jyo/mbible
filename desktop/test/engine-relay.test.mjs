import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { createRelay } = createRequire(import.meta.url)("../lib/engine-relay.js");

const JS = (j) => "window.__engineCmd&&window.__engineCmd(" + j + ")";

test("준비 전 명령은 모았다가 준비되면 차례로 보낸다", () => {
  const sent = []; const R = createRelay(js => sent.push(js));
  R.command('{"cmd":"play"}'); R.command('{"cmd":"next"}');
  assert.equal(sent.length, 0);
  R.ready();
  assert.deepEqual(sent, [JS('{"cmd":"play"}'), JS('{"cmd":"next"}')]);
});
test("준비 뒤에는 곧바로 보낸다", () => {
  const sent = []; const R = createRelay(js => sent.push(js));
  R.ready(); R.command('{"cmd":"pause"}');
  assert.deepEqual(sent, [JS('{"cmd":"pause"}')]);
});
test("다시 실리면(reset) 준비 전으로 돌아가 모은다", () => {
  const sent = []; const R = createRelay(js => sent.push(js));
  R.ready(); R.reset(); R.command('{"cmd":"hello"}');
  assert.equal(sent.length, 0);
  R.ready();
  assert.equal(sent.length, 1);
});
test("두 번 ready 해도 같은 명령을 두 번 보내지 않는다", () => {
  const sent = []; const R = createRelay(js => sent.push(js));
  R.command('{"cmd":"play"}'); R.ready(); R.ready();
  assert.equal(sent.length, 1);
});
