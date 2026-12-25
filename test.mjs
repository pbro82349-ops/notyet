import test from "node:test";
import assert from "node:assert/strict";
import { decide, split, settlesOn, isPending, CASES, grade } from "./core.js";
const today = "2026-12-26", checks = [{ amount: 2000, date: "2026-12-24" }];

test("splits the balance into yours and in pencil", () => {
  const s = split({ balance: 2400, checks, today });
  assert.deepEqual([s.yours, s.inPencil], [400, 2000]);
});
test("shows what you'd owe if the check bounces", () =>
  assert.equal(decide({ balance: 2400, checks, today, amount: 1700 }).ifBounces, -1300));
test("stops money that isn't yours yet, without needing the question", () =>
  assert.equal(decide({ balance: 2400, checks, today, amount: 1700 }).answer, "stop"));
test("asks when your own money would cover it", () =>
  assert.equal(decide({ balance: 7000, checks, today, amount: 1700 }).answer, "ask"));
test("stops when the check sender asked for it, even with savings", () =>
  assert.equal(decide({ balance: 7000, checks, today, amount: 1700, linked: true }).answer, "stop"));
test("lets ordinary spending through", () =>
  assert.equal(decide({ balance: 7000, checks, today, amount: 1700, linked: false }).answer, "ok"));
test("exactly your own money is fine, one cent more is not", () => {
  assert.equal(decide({ balance: 2400, checks, today, amount: 400, linked: false }).answer, "ok");
  assert.equal(decide({ balance: 2400, checks, today, amount: 400.01, linked: false }).answer, "stop");
});
test("can't send more than the balance", () =>
  assert.equal(decide({ balance: 100, checks: [], today, amount: 200 }).answer, "short"));
test("a check settles after 30 days, across a year end", () => {
  assert.equal(settlesOn(checks[0]), "2027-01-23");
  assert.equal(isPending(checks[0], "2027-01-22"), true);
  assert.equal(isPending(checks[0], "2027-01-23"), false);
});
test("waits for the latest check", () =>
  assert.equal(decide({ balance: 2400, today, amount: 2300, checks: [...checks, { amount: 100, date: "2026-12-20" }] }).waitUntil, "2027-01-23"));
test("test cases: 3 of 6 scams stopped, 2 of 5 normal payments stopped", () => {
  const g = CASES.map(c => ({ ...c, ...grade(c) }));
  assert.equal(g.filter(c => c.scam && c.stopped).length, 3);
  assert.equal(g.filter(c => !c.scam && c.stopped).length, 2);
});
