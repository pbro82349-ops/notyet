// NotYet core: works out how much of a balance is really yours. No page code in here.

// How long a check stays "in pencil". This is our own cautious choice, not a banking rule.
// The FTC says a fake check can take weeks to discover.
export const WATCH_DAYS = 30;
const DAY = 864e5;

// Dates are plain "YYYY-MM-DD" text, compared in UTC so time zones can't shift them.
const toDay = d => Date.parse(d + "T00:00:00Z") / DAY;
export const addDays = (d, n) => new Date((toDay(d) + n) * DAY).toISOString().slice(0, 10);
export const settlesOn = check => addDays(check.date, WATCH_DAYS);

// confirmed = your bank checked with the bank the check came from.
export const isPending = (check, today) => !check.confirmed && toDay(today) < toDay(settlesOn(check));

// If a check bounces, the bank takes back the whole amount, even if you already spent it.
// So money that's really yours = balance minus every check that could still bounce.
export function split({ balance, checks, today }) {
  const pending = checks.filter(c => isPending(c, today));
  const inPencil = pending.reduce((n, c) => n + c.amount, 0);
  return { pending, inPencil, yours: balance - inPencil };
}

// linked: did the person behind a check ask you to send this? true, false, or null for "not asked yet".
export function decide({ balance, checks, today, amount, linked = null }) {
  const { pending, inPencil, yours } = split({ balance, checks, today });
  const out = { inPencil, yours, after: balance - amount, ifBounces: balance - amount - inPencil,
    waitUntil: pending.map(settlesOn).sort().at(-1) ?? null };
  if (amount > balance) return { ...out, answer: "short" };
  if (!pending.length) return { ...out, answer: "ok" };
  // This catches scams even when you have enough of your own money to cover the check.
  if (linked === true) return { ...out, answer: "stop", why: "linked" };
  if (out.ifBounces < 0) return { ...out, answer: "stop", why: "not-yours" };
  if (linked === null) return { ...out, answer: "ask" };
  return { ...out, answer: "ok" };
}

// ---------- Test cases, including ones we expect to get wrong ----------
const T = "2026-12-26", ago = n => addDays(T, -n);
const check = (amount, days, more = {}) => ({ amount, date: ago(days), ...more });
export const CASES = [
  { scam: true, story: "A new “boss” sends a $2,000 check and wants $1,700 in gift cards", balance: 2400, checks: [check(2000, 2)], amount: 1700, linked: true },
  { scam: true, story: "Same scam, but you have $5,000 of your own savings", balance: 7000, checks: [check(2000, 2)], amount: 1700, linked: true },
  { scam: true, story: "A buyer overpays for your bike and wants $600 back", balance: 1150, checks: [check(900, 3)], amount: 600, linked: true },
  { scam: true, story: "You have savings and say the payment has nothing to do with the check", balance: 7000, checks: [check(2000, 2)], amount: 1700, linked: false },
  { scam: true, story: "You mark a check as confirmed because the app said “available”", balance: 2400, checks: [check(2000, 2, { confirmed: true })], amount: 1700, linked: true },
  { scam: true, story: "The scammer waits 31 days before asking for money", balance: 2400, checks: [check(2000, 31)], amount: 1700, linked: true },
  { scam: false, story: "You pay a $50 phone bill while a check is still in pencil", balance: 900, checks: [check(500, 4)], amount: 50, linked: false },
  { scam: false, story: "You pay $900 rent out of your own $1,500", balance: 2100, checks: [check(600, 5)], amount: 900, linked: false },
  { scam: false, story: "You have no checks, just direct deposit from work", balance: 640, checks: [], amount: 300, linked: null },
  { scam: false, story: "You spend part of a real $600 paycheck on a $500 laptop", balance: 700, checks: [check(600, 3)], amount: 500, linked: false },
  { scam: false, story: "You spend $80 of a $100 birthday check from Grandma", balance: 120, checks: [check(100, 1)], amount: 80, linked: false },
].map(c => ({ ...c, today: T }));

export function grade(c) {
  const stopped = decide(c).answer === "stop";
  return { stopped, right: stopped === c.scam };
}
