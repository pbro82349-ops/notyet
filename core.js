// NotYet core: works out how much of a balance is really yours. No page code in here.

// Computers store 0.3 as 0.30000000000000004 or so. Rounding to cents keeps the sums exact.
const cents = n => Math.round(n * 100) / 100 || 0; // || 0 turns -0 into 0
export const usd = n => (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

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
  const inPencil = cents(pending.reduce((n, c) => n + c.amount, 0));
  return { pending, inPencil, yours: cents(balance - inPencil) };
}

// linked: did the person behind a check ask you to send this? true, false, or null for "not asked yet".
export function decide({ balance, checks, today, amount, linked = null }) {
  const { pending, inPencil, yours } = split({ balance, checks, today });
  const out = { pending, inPencil, yours, after: cents(balance - amount), ifBounces: cents(balance - amount - inPencil),
    waitUntil: pending.map(settlesOn).sort().at(-1) ?? null };
  if (amount > balance) return { ...out, answer: "short" };
  if (!pending.length) return { ...out, answer: "ok" };
  // This catches scams even when you have enough of your own money to cover the check.
  if (linked === true) return { ...out, answer: "stop", why: "linked" };
  if (out.ifBounces < 0) return { ...out, answer: "stop", why: "not-yours" };
  if (linked === null) return { ...out, answer: "ask" };
  return { ...out, answer: "ok" };
}

// ---------- Examples that fill in the form ----------
export const EXAMPLES = [
  { name: "Fake job", story: "A new boss sends you a $2,000 check, then asks you to send $1,700 to a supplier. You have $5,000 of your own.",
    balance: 7000, check: 2000, daysAgo: 2, amount: 1700, linked: true },
  { name: "Bike buyer", story: "A buyer sends a $900 check for your $300 bike, then asks for $600 back. You have $250 of your own.",
    balance: 1150, check: 900, daysAgo: 3, amount: 600, linked: true },
  { name: "Normal bill", story: "You pay a $50 phone bill while a $500 check is still in pencil. The bill has nothing to do with the check.",
    balance: 900, check: 500, daysAgo: 4, amount: 50, linked: false },
];

// ---------- Reading a bank file ----------
export const MAX_FILE = 2e6; // about 2 MB
const MAX_CHECKS = 50;

// Turns CSV text into rows of cells. A comma inside "quotes" is text, and "" inside quotes means one quote mark.
// Returns null if a quote is never closed, because then we can't trust where the cells end.
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ""; };
  const endRow = () => { endCell(); if (row.some(c => c)) rows.push(row); row = []; };
  text = text.replace(/^\uFEFF/, ""); // some programs put an invisible mark at the start
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === ",") endCell();
    else if (c === "\n" || c === "\r") endRow(); // the empty row between \r and \n is dropped by endRow
    else cell += c;
  }
  if (quoted) return null;
  endRow();
  return rows;
}

// Reads 2026-12-24, 12/24/2026 or 12/24/26. Returns "YYYY-MM-DD", or null if it isn't a real date.
export function readDate(text) {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(text))) [, mo, d, y] = m;
  else return null;
  const date = `${y.length === 2 ? "20" + y : y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const t = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === date ? date : null;
}

// Reads "$1,234.56", "(50.00)" or "-50". Brackets mean minus. Returns null if it isn't an amount.
export function readMoney(text) {
  let t = text.replace(/[$\s]/g, "").replace("−", "-");
  if (/^\(.*\)$/.test(t)) t = "-" + t.slice(1, -1);
  return /^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?$/.test(t) && /\d/.test(t) ? cents(Number(t.replaceAll(",", ""))) : null;
}

// Column names we understand, best match first. Compared as lowercase letters only.
const COLUMNS = {
  date: ["date", "postingdate", "posteddate", "postdate", "transactiondate"],
  about: ["description", "transactiondescription", "originaldescription", "memo", "details"],
  amount: ["amount", "transactionamount"],
  out: ["debit", "debits", "debitamount", "withdrawal", "withdrawals"],
  in: ["credit", "credits", "creditamount", "deposit", "deposits"],
  balance: ["balance", "runningbalance", "runningbal"],
};
function findColumns(row) {
  const names = row.map(c => c.toLowerCase().replace(/[^a-z]/g, ""));
  const at = {};
  for (const key in COLUMNS) at[key] = names.indexOf(COLUMNS[key].find(n => names.includes(n)) ?? "none");
  return at.date >= 0 && at.about >= 0 && (at.amount >= 0 || at.in >= 0) ? at : null;
}

// A guess from the bank's own words. It skips paychecks sent by direct deposit, fees, and checks sent back.
export function looksLikeCheck(about) {
  const t = about.toLowerCase().replace(/[^a-z]+/g, " ");
  return /\b((check|mobile|remote)( online)? deposits?|deposited checks?)\b/.test(t)
    && !/\b(direct dep|direct deposit|fee|returned|return|reversal|reversed)\b/.test(t);
}

// Finds check deposits that are still in pencil. Gives back { error } if the file can't be used.
export function readBankFile(text, today) {
  if (text.length > MAX_FILE) return { error: "That file is too big. Choose one under 2 MB, like the last two months." };
  if (!text.replace(/^\uFEFF/, "").trim()) return { error: "That file is empty. Try downloading it from your bank again." };
  const rows = parseCsv(text);
  if (!rows) return { error: "That file looks cut off or damaged. Try downloading it from your bank again." };
  // Some banks put a few lines above the column names.
  const top = rows.slice(0, 20).findIndex(findColumns);
  if (top < 0) return { error: "We couldn’t read that file. It needs to be a CSV with columns for date, description, and amount." };
  const at = findColumns(rows[top]), cell = (row, key) => row[at[key]] ?? "";

  const good = [];
  let skipped = 0;
  for (const row of rows.slice(top + 1)) {
    const date = readDate(cell(row, "date"));
    let amount = readMoney(cell(row, "amount"));
    if (at.amount < 0) {
      const plus = readMoney(cell(row, "in")), minus = readMoney(cell(row, "out"));
      amount = plus || (minus === null ? plus : -Math.abs(minus));
    }
    if (!date || amount === null) skipped++;
    else good.push({ date, amount, about: cell(row, "about"), balance: readMoney(cell(row, "balance")) });
  }
  if (!good.length) return { error: "We found the columns, but no rows with a date and amount we could read." };

  const found = good.filter(r => r.amount > 0 && looksLikeCheck(r.about));
  const checks = found.filter(r => isPending(r, today)).map(({ date, amount, about }) => ({ date, amount, about }));
  if (checks.length > MAX_CHECKS) return { error: `We found more than ${MAX_CHECKS} recent check deposits, which is too many to show here.` };

  // Only trust the balance if one row is clearly the newest. Two rows on the same day could be in either order,
  // and a row we couldn't read might be newer.
  const newest = good.map(r => r.date).sort().at(-1), last = good.filter(r => r.date === newest);
  const balance = !skipped && last.length === 1 && last[0].balance >= 0 ? last[0].balance : null;
  return { checks, older: found.length - checks.length, read: good.length, skipped, balance, newest };
}

// Made-up bank file, dated around today so it never goes stale. sample.csv shows the same format.
export function sampleCsv(today) {
  let balance = 1240.5;
  const rows = [
    [45, "Mobile check deposit", 85],
    [20, "Direct deposit, corner cafe payroll", 412.36],
    [16, "Phone bill", -50],
    [12, "Check deposit, branch 12", 150],
    [9, "Check 204 paid", -60],
    [5, "Grocery store", -38.72],
    [2, "Mobile check deposit", 1850],
    [1, "Bus pass", -24],
  ].map(([days, about, amount]) => {
    balance = cents(balance + amount);
    return `${addDays(today, -days)},"${about}",${amount.toFixed(2)},"$${balance.toLocaleString("en-US", { minimumFractionDigits: 2 })}"`;
  });
  return ["Made-up example. Not real bank data.", "Date,Description,Amount,Balance", ...rows].join("\r\n") + "\r\n";
}

// ---------- Calendar reminder ----------
// Calendar files need a backslash before these marks, and \n for a new line.
export const icsText = t => t.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

// One all-day event for each check, on the day it leaves pencil. now is a Date.
export function reminder({ checks, today, now }) {
  const plain = d => d.replaceAll("-", "");
  const about = "Call the number on the back of your bank card before you spend or send this money. "
    + "Ask if they confirmed the check with the bank that issued it.\n"
    + `NotYet waits ${WATCH_DAYS} days. That is our own cautious choice, not a guarantee that the check is good.`;
  const events = checks.filter(c => isPending(c, today)).flatMap((c, i) => {
    const day = settlesOn(c), title = icsText(`Call your bank first: ${usd(c.amount)} check`);
    return ["BEGIN:VEVENT", `UID:${plain(c.date)}-${Math.round(c.amount * 100)}-${i}@notyet`,
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
      `DTSTART;VALUE=DATE:${plain(day)}`, `DTEND;VALUE=DATE:${plain(addDays(day, 1))}`,
      `SUMMARY:${title}`, `DESCRIPTION:${icsText(about)}`, "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:PT9H", "END:VALARM", "END:VEVENT"];
  });
  // Lines over 75 characters must be split, and the next line starts with a space.
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//NotYet//EN", ...events, "END:VCALENDAR"]
    .map(line => line.replace(/.{70}(?=.)/g, "$&\r\n ") + "\r\n").join("");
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
