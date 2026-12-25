import { split, decide, usd, reminder, readBankFile, sampleCsv, addDays, MAX_FILE, WATCH_DAYS, EXAMPLES, CASES, grade } from "./core.js";

const $ = id => document.getElementById(id);
// Builds page elements from plain text only, so nothing a person types can run as code.
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
const nice = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

// Three pieces that stay in place, so the bar slides when the numbers change.
function bar(box, { ink = 0, pencil = 0, owe = 0, full }) {
  if (!box.children.length) box.append(el("i"), el("i"), el("i"));
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", owe ? `You owe ${usd(owe)}` : `${usd(ink)} is yours, ${usd(pencil)} is in pencil`);
  [["in", ink], ["pen", pencil], ["owe", owe]].forEach(([c, v], i) => {
    box.children[i].className = c + (v > 0 ? "" : " zero");
    box.children[i].style.flexBasis = `calc(${Math.min(100, v / full * 100)}% - ${v > 0 ? 4 : 0}px)`;
  });
}

// ---------- The story. Every number comes from the same rules as the tool below. ----------
const OWN = 400, CHECK = 2000, ASK = 1700;
const start = { balance: OWN + CHECK, checks: [{ amount: CHECK, date: "2026-12-01" }], today: "2026-12-03" };
const s = split(start), d = decide({ ...start, amount: ASK, linked: true });
const FULL = start.balance, pencilBar = { ink: s.yours, pencil: s.inPencil };
const story = [
  { when: "Wednesday: your boss asks", next: null,
    chat: [`You got the job! We mailed you a ${usd(CHECK)} check for equipment.`, ["me", "It’s in my account!"],
      `Great. Keep ${usd(CHECK - ASK)} and send ${usd(ASK)} to our supplier. We need it today.`],
    bank: FULL, bankBar: { ink: FULL }, bankText: `You had ${usd(OWN)}. The check landed, so it looks like ${usd(FULL)} to spend.`,
    ny: s.yours, pencil: s.inPencil, nyBar: pencilBar, nyText: `Only ${usd(s.yours)} is yours. The check can still bounce, so it stays in pencil.` },
  { when: "Wednesday: you press send", next: "Skip three weeks", chat: [],
    bank: d.after, bankBar: { ink: d.after }, bankDid: "Sent", bankText: `The app lets the ${usd(ASK)} go.`,
    ny: s.yours, pencil: s.inPencil, nyBar: pencilBar, nyDid: "Stopped",
    nyText: `Same payment, but it needs money from a check that could bounce. If it does, you’d owe ${usd(-d.ifBounces)}.` },
  { when: "Three weeks later: it was fake", next: "Start over", chat: [["me", "Hey, my bank says the check was fake??"], ["me", "Hello?"]],
    bank: d.ifBounces, bankBar: { owe: -d.ifBounces }, bankText: `The bank takes back all ${usd(CHECK)}. The ${usd(ASK)} is gone, and you owe ${usd(-d.ifBounces)}.`,
    ny: s.yours, nyBar: { ink: s.yours }, nyText: `The pencil gets rubbed out. You still have your ${usd(s.yours)}.` },
];
let step = 0;
function showStory() {
  const now = story[step], chat = $("chat");
  $("when").textContent = now.when;
  // Only add or remove what changed, so a screen reader doesn't read old messages again.
  const messages = story.slice(0, step + 1).flatMap(x => x.chat);
  while (chat.children.length > messages.length) chat.lastChild.remove();
  messages.slice(chat.children.length).forEach(m =>
    chat.append(Array.isArray(m) ? el("p", { className: "me", textContent: m[1] }) : el("p", { textContent: m })));
  // Phones hide old messages so the whole scene fits on the screen.
  [...chat.children].forEach((m, i) => m.classList.toggle("old", now.chat.length > 0 && i < messages.length - now.chat.length));
  $("bankNum").textContent = usd(now.bank);
  $("bankSub").textContent = now.bank < 0 ? "You owe the bank" : "Available";
  $("bankAcct").classList.toggle("broke", now.bank < 0);
  $("nyNum").textContent = usd(now.ny);
  $("nySub").textContent = now.pencil ? `+ ${usd(now.pencil)} not yet` : "All yours";
  $("nySub").classList.toggle("pencil", !!now.pencil);
  bar($("bankBar"), { ...now.bankBar, full: FULL });
  bar($("nyBar"), { ...now.nyBar, full: FULL });
  for (const id of ["bankDid", "nyDid", "bankText", "nyText"]) $(id).textContent = now[id] ?? "";
  $("send").hidden = step !== 0;
  $("steps").hidden = step === 0;
  $("next").textContent = now.next ?? "";
}
// The button you pressed may be gone, so move focus to the one you need next and keep the scene in view.
function goTo(n) {
  step = n;
  showStory();
  $(step === 0 ? "send" : "next").focus({ preventScroll: true });
  $("play").scrollIntoView({ block: "nearest" });
}
$("send").textContent = `Send ${usd(ASK)}`;
$("send").addEventListener("click", () => goTo(1));
$("next").addEventListener("click", () => goTo((step + 1) % story.length));
$("back").addEventListener("click", () => goTo(step - 1));
showStory();

// ---------- Try your own numbers ----------
const local = new Date();
const today = [local.getFullYear(), String(local.getMonth() + 1).padStart(2, "0"), String(local.getDate()).padStart(2, "0")].join("-");
let checks = [{ amount: 2000, date: addDays(today, -2), confirmed: false }];
let linked = null, sentAnyway = false;

const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0; };
function drawChecks() {
  $("checks").replaceChildren(...checks.map((c, i) => {
    const amount = el("input", { type: "number", min: 0, max: 1000000, step: 0.01, value: c.amount || "" });
    amount.inputMode = "decimal";
    amount.addEventListener("input", () => { c.amount = num(amount.value); changed(); });
    const date = el("input", { type: "date", value: c.date, max: today });
    date.addEventListener("change", () => { if (date.value) { c.date = date.value; changed(); } });
    const ok = el("input", { type: "checkbox", checked: c.confirmed });
    ok.addEventListener("change", () => { c.confirmed = ok.checked; changed(); });
    const gone = el("button", { type: "button", textContent: "Remove this check" });
    gone.addEventListener("click", () => {
      checks.splice(i, 1); drawChecks(); changed();
      ($("checks").querySelectorAll(".check button")[i] ?? $("add")).focus();
    });
    return el("div", { className: "check" },
      c.about ? el("p", { textContent: `In your file: ${c.about}` }) : null,
      el("label", {}, "Amount", el("span", { className: "money" }, amount)),
      el("label", {}, "Date deposited", date),
      el("label", { className: "tick" }, ok, "My bank called the bank that issued it and confirmed it’s real"),
      gone);
  }));
}
$("add").addEventListener("click", () => { checks.push({ amount: 0, date: today, confirmed: false }); drawChecks(); changed(); $("checks").lastChild.querySelector("input").focus(); });

function changed() { linked = null; sentAnyway = false; markExample(-1); showTool(); }
$("balance").addEventListener("input", changed);
$("amount").addEventListener("input", changed);
$("form").addEventListener("submit", e => e.preventDefault());

const btn = (text, cls, go) => { const b = el("button", { type: "button", className: cls, textContent: text }); b.addEventListener("click", go); return b; };
const p = text => el("p", { textContent: text });

// ---------- Fill the form from an example or a bank file ----------
function fill(balance, newChecks, amount) {
  $("balance").value = balance;
  $("amount").value = amount;
  checks = newChecks.map(c => ({ ...c, confirmed: false }));
  drawChecks();
  changed();
}
// Edit an example and its story no longer fits, so take the story away.
function markExample(n) {
  if (n < 0 && $("examples").querySelector("[aria-pressed=true]")) $("note").hidden = true;
  [...$("examples").children].forEach((b, i) => b.setAttribute("aria-pressed", i === n));
}
function note(...kids) { $("note").replaceChildren(...kids); $("note").hidden = false; }

$("examples").append(...EXAMPLES.map((x, i) => btn(x.name, "quiet", () => {
  fill(x.balance, [{ amount: x.check, date: addDays(today, -x.daysAgo) }], x.amount);
  linked = x.linked;
  markExample(i);
  const { answer } = showTool();
  note(el("p", {}, x.story + " ", el("b", { textContent: answer === "stop" ? "NotYet stops it." : "NotYet lets it through." })));
})));

const many = (n, one, more) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
function useFile(text, madeUp) {
  const f = readBankFile(text, today);
  if (f.error) note(el("b", { textContent: f.error }), p("Your numbers below haven’t changed."));
  else {
    // Clear the old numbers too, so nothing from an example gets mixed in with the file.
    fill(f.balance ?? "", f.checks, "");
    note(el("b", { textContent: f.checks.length ? `We found ${many(f.checks.length, "check", "checks")} still in pencil.` : "We didn’t find any checks still in pencil." }),
      p((madeUp ? "This file is made up. " : "") + "We guess from the words in the file and can get it wrong, so compare it with your bank and fix anything below."),
      p([`We read ${many(f.read, "row", "rows")}.`,
        f.skipped ? `We skipped ${many(f.skipped, "row", "rows")} we couldn’t read.` : "",
        f.older ? `We left out ${many(f.older, "check", "checks")} from ${WATCH_DAYS} or more days ago.` : "",
        f.balance === null ? "We couldn’t tell your balance, so type it in." : `The balance is from ${nice(f.newest)}.`].filter(Boolean).join(" ")));
  }
  $("note").focus();
}
$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  if (!file) return;
  // Stop before reading a huge file, which could freeze the page.
  const text = file.size > MAX_FILE ? "x".repeat(MAX_FILE + 1) : await file.text().catch(() => "");
  $("file").value = ""; // so you can pick the same file again
  useFile(text, false);
});
$("sample").addEventListener("click", () => useFile(sampleCsv(today), true));

$("save").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([reminder({ checks: checks.filter(c => c.amount > 0), today, now: new Date() })], { type: "text/calendar" }));
  el("a", { href: url, download: "notyet-reminder.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});

// ---------- The answer ----------
// After you press a button in the answer, that button is gone. Move focus to the new heading.
function reply(change) { change(); showTool(); $("answer").querySelector("h3").focus(); }

function showTool() {
  const balance = num($("balance").value), amount = num($("amount").value);
  const used = checks.filter(c => c.amount > 0);
  const r = decide({ balance, checks: used, today, amount, linked });
  const ink = Math.max(0, r.yours), pencil = Math.min(balance, r.inPencil);
  bar($("myBar"), { ink, pencil, full: Math.max(balance, 1) });
  const noBalance = $("balance").value === "";
  $("myBar").hidden = $("legend").hidden = noBalance;
  $("legend").replaceChildren(
    el("div", {}, el("b", { textContent: usd(ink) }), "yours"),
    r.inPencil ? el("div", { className: "p" }, el("b", { textContent: usd(pencil) }), `not yet, until ${nice(r.waitUntil)}`) : "");
  $("remind").hidden = !r.inPencil;
  if (r.inPencil) $("remindText").textContent = `${r.pending.length > 1 ? "One for each check, the last on" : "For"} ${nice(r.waitUntil)}. Still call your bank first: ${WATCH_DAYS} days is our own cautious wait, not a guarantee.`;

  const box = $("answer"), title = t => el("h3", { textContent: t, tabIndex: -1 });
  let kids;
  box.className = "answer" + (r.answer === "stop" ? " stop" : "");
  if (noBalance) kids = [title("Type the balance your bank shows"), p("Then NotYet can work out how much of it is yours.")];
  else if (!amount) kids = [title("Enter an amount to send"), p("NotYet will check whether that money is really yours.")];
  else if (r.answer === "short") kids = [title("You don’t have that much"), p(`Your bank shows ${usd(balance)}.`)];
  else if (r.answer === "ask") kids = [
    title("Did the person who gave you a check ask you to send this?"),
    p("That includes a boss, a buyer, or anyone they told you to pay."),
    el("div", { className: "row" },
      btn("Yes, they did", "main", () => reply(() => { linked = true; })),
      btn("No, it’s unrelated", "quiet", () => reply(() => { linked = false; })))];
  else if (r.answer === "ok") kids = [
    title("This money is yours to send"),
    p(r.inPencil ? `Even if every check bounced, you’d still have ${usd(r.ifBounces)}.` : `You’d have ${usd(r.after)} left.`),
    p("NotYet only looks at checks. It can’t tell if the person you’re paying is honest.")];
  else if (sentAnyway) kids = [
    title("It’s your call"),
    p(`If a check bounces, you’d be out the ${usd(amount)}, and your balance would be ${usd(r.ifBounces)}. If that happens, call your bank right away.`),
    el("div", { className: "row" }, btn("Go back", "quiet", () => reply(() => { sentAnyway = false; })))];
  else kids = [
    title(r.why === "linked" ? "Stop. This is how fake check scams work." : "Not yet. Part of this money can still be taken back."),
    p(r.why === "linked"
      ? `Someone sends you a check, then asks you to send money on. If the check bounces, you lose the ${usd(amount)}, and your balance would be ${usd(r.ifBounces)}.`
      : `If ${r.pending.length > 1 ? "those checks bounce" : "the check bounces"}, your balance would be ${usd(r.ifBounces)}, and you’d owe that to your bank.`),
    p("You could text them this instead. Someone honest can wait:"),
    el("blockquote", { textContent: "I can’t send anything until my bank confirms the check is real." }),
    p("To find out sooner, call the number on the back of your bank card. Ask them to confirm the check with the bank that issued it, not just whether the money is available."),
    el("div", { className: "row" }, btn("Send it anyway", "quiet", () => reply(() => { sentAnyway = true; })))];
  // Show the answer this depends on, and let people change it.
  if (linked !== null && !sentAnyway && (r.answer === "ok" || r.why === "linked") && r.inPencil) kids.push(
    el("p", { className: "said" }, `Did the person who gave you a check ask for this? You said ${linked ? "yes" : "no"}. `,
      btn("Change", "link", () => reply(() => { linked = null; markExample(-1); }))));
  box.replaceChildren(...kids);
  return r;
}
drawChecks();
showTool();

// ---------- Right and wrong ----------
$("cases").replaceChildren(...CASES.map(c => {
  const g = grade(c);
  const verdict = g.right ? "Yes" : c.scam ? "No, it missed a scam" : "No, the check was real";
  return el("tr", {}, el("td", { textContent: c.story }), el("td", { textContent: g.stopped ? "Stops it" : "Lets it through" }),
    el("td", { className: g.right ? "" : "no", textContent: verdict }));
}));
