import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decide, split, settlesOn, isPending, addDays, usd, CASES, grade, EXAMPLES, MAX_FILE, parseCsv, readDate, readMoney,
  looksLikeCheck, readBankFile, sampleCsv, reminder, icsText } from "./core.js";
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
test("spending exactly your own money works with cents too", () => {
  const r = decide({ balance: 0.3, checks: [{ amount: 0.1, date: "2026-12-24" }], today, amount: 0.2, linked: false });
  assert.equal(r.answer, "ok");
  assert.equal(r.ifBounces, 0);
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

test("examples give stop, stop, allow", () =>
  assert.deepEqual(EXAMPLES.map(x => decide({ ...x, today, checks: [{ amount: x.check, date: addDays(today, -x.daysAgo) }] }).answer), ["stop", "stop", "ok"]));
test("the opening story: the check is still in pencil three weeks later", () =>
  assert.equal(isPending({ amount: 2000, date: "2026-12-01" }, "2026-12-24"), true));
test("writes dollars", () =>
  assert.deepEqual([usd(1700), usd(-1300), usd(1234.5), usd(0)], ["$1,700", "−$1,300", "$1,234.50", "$0"]));

// ---------- Bank files ----------
const file = (...lines) => readBankFile(lines.join("\n"), today);
const H = "Date,Description,Amount";

test("CSV: quotes, commas in quotes, new lines, and the invisible starting mark", () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b, c","say ""hi"""\r\n\r\n1,"two\nlines",\r\n'), [["a", "b, c", 'say "hi"'], ["1", "two\nlines", ""]]);
  assert.deepEqual(parseCsv('1, "a, b" ,3'), [["1", "a, b", "3"]]);
  assert.deepEqual(parseCsv('5" pipe,1'), [['5" pipe', "1"]]);
  assert.equal(parseCsv('a,"never closed'), null);
});
test("dates: three formats, and impossible dates are refused", () => {
  assert.deepEqual(["2026-12-04", "12/04/2026", "12/4/26"].map(readDate), Array(3).fill("2026-12-04"));
  assert.deepEqual(["2026-02-30", "24/12/2026", "12/4/126", "Dec 4", "Pending", ""].map(readDate), Array(6).fill(null));
});
test("amounts: symbols, commas, brackets, minus signs", () => {
  assert.deepEqual(["$1,234.56", "(50.00)", "-50", "-$50.00", "$-50", "($1,050.25)", "+7", ".5", "0.00"].map(readMoney),
    [1234.56, -50, -50, -50, -50, -1050.25, 7, 0.5, 0]);
  assert.deepEqual(["", "$", ".", "abc", "1.234,56", "1,23", "--5", "1e5"].map(readMoney), Array(8).fill(null));
});
test("spots check deposits, not paychecks, fees or returned checks", () => {
  for (const t of ["CHECK DEPOSIT", "Mobile Deposit 0042", "Remote deposit", "REMOTE ONLINE DEPOSIT # 1", "Deposited check", "MOBILE-CHECK-DEPOSIT", "Mobile deposit payroll check"])
    assert.equal(looksLikeCheck(t), true, t);
  for (const t of ["Direct deposit ACME payroll", "DIRECT DEP CHECK DEPOSIT", "Paycheck deposit", "Check 204 paid", "Checking deposit", "ATM cash deposit", "Deposited check returned", "Mobile deposit fee", "Transfer to savings", ""])
    assert.equal(looksLikeCheck(t), false, t);
});
test("keeps only money in that is still in pencil", () => {
  const f = file(H, "12/24/2026,Mobile deposit,900.00", "11/27/2026,Check deposit,20", "11/26/2026,Check deposit,30", "12/20/2026,Check deposit correction,-10", "12/23/2026,Direct deposit,400");
  assert.deepEqual(f.checks.map(c => c.amount), [900, 20]);
  assert.deepEqual([f.older, f.read, f.skipped, f.balance], [1, 5, 0, null]);
});
test("separate debit and credit columns, with lines above the column names", () => {
  const f = file("Account: 1234", "", "Transaction Date,Posting Date,Description,Debit,Credit",
    "12/22/26,12/23/26,Mobile deposit,,500.00", "12/22/26,12/22/26,Check deposit,20.00,", "12/21/26,12/21/26,Check deposit,0.00,75", "12/21/26,12/21/26,Check deposit,,");
  assert.deepEqual(f.checks, [{ date: "2026-12-23", amount: 500, about: "Mobile deposit" }, { date: "2026-12-21", amount: 75, about: "Check deposit" }]);
  assert.equal(f.skipped, 1);
});
test("Balance is optional, and only used when one row is clearly newest", () => {
  const B = H + ",Balance", old = "12/20/2026,Store,-5,95";
  assert.equal(file(B, "12/24/2026,Store,-5,\"$1,090.00\"", old).balance, 1090);
  assert.equal(file(B, old, "12/24/2026,Store,-5,90").balance, 90);
  assert.equal(file(B, "12/24/2026,A,-5,90", "12/24/2026,B,-5,85").balance, null, "two rows on the newest day");
  assert.equal(file(B, "Pending,A,-5,90", old).balance, null, "a row we could not read might be newer");
  assert.equal(file(B, "12/24/2026,Store,-5,", old).balance, null, "newest balance is blank");
  assert.equal(file(B, "12/24/2026,Store,-500,-20", old).balance, null, "overdrawn");
});
test("friendly errors for files we can't use", () => {
  assert.match(file("").error, /empty/);
  assert.match(file("\uFEFF \r\n").error, /empty/);
  assert.match(file("name,age", "Sam,15").error, /columns/);
  assert.match(file("PK\u0003\u0004\u0000junk").error, /columns/);
  assert.match(file(H).error, /no rows/);
  assert.match(file(H, 'x,"cut off').error, /damaged/);
  assert.match(readBankFile("x".repeat(MAX_FILE + 1), today).error, /too big/);
  assert.match(file(H, ...Array(51).fill("12/24/2026,Check deposit,5")).error, /too many/);
});
test("the made-up file works on any day, and sample.csv has the same format", () => {
  for (const day of [today, "2027-03-01", "2028-02-29"]) {
    const f = readBankFile(sampleCsv(day), day);
    assert.deepEqual([f.checks.map(c => c.amount), f.older, f.balance, f.skipped], [[150, 1850], 1, 3565.14, 0]);
  }
  assert.equal(readFileSync(new URL("sample.csv", import.meta.url), "utf8"), sampleCsv(today));
});

// ---------- Calendar reminder ----------
test("escapes calendar text", () => assert.equal(icsText("a,b;c\\d\ne"), "a\\,b\\;c\\\\d\\ne"));
test("makes one all-day event for each check in pencil", () => {
  const ics = reminder({ today, now: new Date("2026-12-26T10:20:30.456Z"),
    checks: [...checks, { amount: 1234.5, date: "2026-12-02" }, { amount: 5, date: "2026-10-01" }, { amount: 6, date: today, confirmed: true }] });
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DTSTAMP:20261226T102030Z\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270123\r\nDTEND;VALUE=DATE:20270124\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270101\r\nDTEND;VALUE=DATE:20270102\r\n/); // across the new year
  const lines = ics.split("\r\n");
  assert.ok(lines.every(l => Buffer.byteLength(l) <= 75 && !l.includes("\n")));
  const unfolded = ics.replaceAll("\r\n ", "");
  assert.match(unfolded, /SUMMARY:Call your bank first: \$1\\,234\.50 check\r\n/);
  assert.match(unfolded, /DESCRIPTION:Call the number on the back of your bank card before you spend/);
  assert.match(unfolded, /30 days\. That is our own cautious choice\\, not a guarantee/);
  assert.equal(new Set(ics.match(/UID:.*/g)).size, 2);
});
