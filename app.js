import { split, decide, usd, reminder, readBankFile, sampleCsv, addDays, MAX_FILE, WATCH_DAYS, EXAMPLES, CASES, grade, parseCsv, readDate, readMoney } from "./core.js";
import { roll, rubOut, tearOff, onSight, openScene, still } from "./motion.js";

const $ = id => document.getElementById(id);
// Builds page elements from plain text only, so nothing a person types can run as code.
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
const nice = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

// One long bar in two pieces that stay in place, so it slides when the numbers change.
function bar(box, { ink, pencil, full }) {
  if (!box.children.length) box.append(el("i"), el("i"));
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", `${usd(ink)} is yours, ${usd(pencil)} is in pencil`);
  [["in", ink], ["pen", pencil]].forEach(([c, v], i) => {
    box.children[i].className = c + (v > 0 ? "" : " zero");
    box.children[i].style.setProperty("--part", Math.min(1, v / full));
  });
}

// ---------- The story. Every number comes from the same rules as the tool below. ----------
const OWN = 400, CHECK = 2000, ASK = 1700;
const start = { balance: OWN + CHECK, checks: [{ amount: CHECK, date: "2026-12-01" }], today: "2026-12-03" };
const s = split(start), d = decide({ ...start, amount: ASK, linked: true });
const story = [
  { when: "Wednesday", next: null,
    chat: [`You got the job! We mailed you a ${usd(CHECK)} check for equipment.`, ["me", "It’s in my account!"],
      `Great. Keep ${usd(CHECK - ASK)} and send ${usd(ASK)} to our supplier. We need it today.`],
    bank: start.balance, bankText: `You had ${usd(OWN)}. Then the ${usd(CHECK)} check landed, so it looks like you have ${usd(start.balance)}.`,
    ny: s.yours, pencil: s.inPencil, nyText: `Only ${usd(s.yours)} is yours. If the check is fake, the bank takes the other ${usd(CHECK)} back.` },
  { when: "You pressed send", next: "Skip three weeks", chat: [],
    bank: d.after, bankDid: "Sent", bankText: `The app lets the ${usd(ASK)} go.`,
    ny: s.yours, pencil: s.inPencil, nyDid: "Stopped",
    nyText: `This would spend money from the check. If the check is fake, you’d owe your bank ${usd(-d.ifBounces)}.` },
  { when: "Three weeks later: the check bounced", next: "Start over", chat: [["me", "Hey, my bank says the check was fake??"], ["me", "Hello?"]],
    bank: d.ifBounces, bankDid: "Bounced", bankText: `The bank takes back all ${usd(CHECK)}, but the ${usd(ASK)} you sent is gone.`,
    ny: s.yours, nyDid: "Stopped", nyText: `The payment never left, so you still have your ${usd(s.yours)}.` },
];
let step = 0, scene = null;
// Seconds into the 3D scene: the bank starts to pull the check away, and the check is gone.
const PULLED = 2.45, GONE = 4.1;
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
  // The words change at once for screen readers. On screen, both sides wait for the check to be pulled away.
  const bounced = now.bank < 0, wait = bounced && scene && !still(), hit = wait ? PULLED : 0;
  $("play").style.setProperty("--hit", hit + "s");
  $("play").style.setProperty("--gone", (wait ? GONE : 0) + "s");
  for (const id of ["bankSub", "nySub", "bankText", "nyText"]) $(id).dataset.was = wait ? $(id).textContent : "";
  $("play").dataset.step = step;
  roll($("bankNum"), usd(now.bank), { down: step > 0, delay: hit });
  $("bankSub").textContent = bounced ? "You owe the bank" : "Available";
  $("bankAcct").classList.toggle("broke", bounced);
  roll($("nyNum"), usd(now.ny));
  $("nySub").textContent = now.pencil ? `+ ${usd(now.pencil)} not yet` : "All yours";
  $("nySub").classList.toggle("pencil", !!now.pencil);
  for (const id of ["bankDid", "nyDid", "bankText", "nyText"]) $(id).textContent = now[id] ?? "";
  $("send").hidden = step !== 0;
  $("steps").hidden = step === 0;
  $("next").textContent = now.next ?? "";
}
// The button you pressed may be gone, so move focus to the one you need next and keep the scene in view.
function goTo(n) {
  step = n;
  showStory();
  if (step === 2) scene?.play(); else scene?.reset();
  $(step === 0 ? "send" : "next").focus({ preventScroll: true });
  $("play").scrollIntoView({ block: "nearest" });
}
$("send").textContent = `Send ${usd(ASK)}`;
// These buttons share one spot, so the second half of a double click must not skip a step.
$("send").addEventListener("click", e => { if (e.detail < 2) goTo(1); });
$("next").addEventListener("click", e => { if (e.detail < 2) goTo((step + 1) % story.length); });
$("back").addEventListener("click", () => goTo(step - 1));
showStory();

// ---------- The sum that gets rubbed out ----------
$("sumOwn").textContent = usd(OWN);
$("sumYours").textContent = usd(s.yours);
document.querySelectorAll(".sumCheck").forEach(t => { t.textContent = "+ " + usd(s.inPencil); });
rubOut($("gap"), $("sum"));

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
// A typo like 70000000 stops at the highest amount the slip takes, where you can see it.
$("form").addEventListener("input", e => { if (e.target.type === "number" && Number(e.target.value) > 1000000) e.target.value = 1000000; }, true);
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
  $("form").classList.remove("filled");
  void $("form").offsetWidth; // makes the browser start the ink sweep over
  $("form").classList.add("filled");
}
// Edit an example and its story no longer fits, so take the story away.
function markExample(n) {
  if (n < 0 && $("examples").querySelector("[aria-pressed=true]")) $("note").hidden = true;
  [...$("examples").children].forEach((b, i) => b.setAttribute("aria-pressed", i === n));
}
function note(...kids) { $("note").replaceChildren(...kids); $("note").hidden = false; }

// Each example is a paper check tucked in a pocket. Pick one and it slides up.
const paperCheck = (x, go) => {
  const b = btn("", "paper", go);
  b.append(el("b", { textContent: x.name }), el("span", { className: "worth", textContent: usd(x.check) }),
    el("span", { className: "then", textContent: x.linked ? `Then they ask you to send ${usd(x.amount)}` : `Then you pay ${usd(x.amount)}` }));
  return b;
};
$("examples").append(...EXAMPLES.map((x, i) => paperCheck(x, () => {
  fill(x.balance, [{ amount: x.check, date: addDays(today, -x.daysAgo) }], x.amount);
  linked = x.linked;
  markExample(i);
  const { answer } = showTool();
  note(el("p", {}, x.story + " ", el("b", { textContent: answer === "stop" ? "NotYet stops it." : "NotYet lets it through." })));
})));

const many = (n, one, more) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
function useFile(text, madeUp) {
  const f = readBankFile(text, today), say = (...kids) => { $("fileNote").replaceChildren(...kids); $("fileNote").hidden = false; };
  if (f.error) { say(el("b", { textContent: f.error }), p("Your numbers haven’t changed.")); blankPaper(); }
  else {
    // Clear the old numbers too, so nothing from an example gets mixed in with the file.
    fill(f.balance ?? "", f.checks, "");
    say(el("b", { textContent: f.checks.length ? `We found ${many(f.checks.length, "check", "checks")} still in pencil.` : "We didn’t find any checks still in pencil." }),
      p((madeUp ? "This file is made up. " : "") + "We guess from the words in the file and can get it wrong, so compare it with your bank and fix anything in the slip."),
      p([`We read ${many(f.read, "row", "rows")}.`,
        f.skipped ? `We skipped ${many(f.skipped, "row", "rows")} we couldn’t read.` : "",
        f.older ? `We left out ${many(f.older, "check", "checks")} from ${WATCH_DAYS} or more days ago.` : "",
        f.balance === null ? "We couldn’t tell your balance, so type it in." : `The balance is from ${nice(f.newest)}.`].filter(Boolean).join(" ")),
      el("p", {}, el("a", { href: "#form", textContent: "See your filled-in slip" })));
    printOut(text, f);
  }
  $("fileNote").focus({ preventScroll: true });
  $("fileNote").scrollIntoView({ block: "nearest" });
}

// The printout: the last rows of the file, with a pencil ring around each check that could still bounce.
const ROWS = 12;
function printOut(text, f) {
  const rows = parseCsv(text).filter(r => r.some(readDate)).slice(-ROWS), left = [...f.checks];
  const lines = rows.map(r => {
    const i = left.findIndex(c => r.includes(c.about) && r.some(x => readDate(x) === c.date));
    if (i >= 0) left.splice(i, 1);
    return el("tr", { className: i >= 0 ? "ring" : "" }, ...r.slice(0, 4).map(x =>
      el("td", { className: readMoney(x) === null ? "" : "amt", textContent: readDate(x) ? nice(readDate(x)) : x })),
      el("td", { className: "mark" }, i >= 0 ? pencilRing() : null, i >= 0 ? "not yet" : ""));
  });
  $("paper").replaceChildren(el("p", { className: "cap", textContent: rows.length < f.read + f.skipped ? `The last ${rows.length} rows of your file` : "Your bank history" }), el("table", {}, el("tbody", {}, ...lines)));
  $("paper").classList.remove("feed");
  void $("paper").offsetWidth; // makes the browser start the printing over
  $("paper").classList.add("feed");
}
function draw(d, box, cls) {
  const pic = document.createElementNS("http://www.w3.org/2000/svg", "svg"), line = document.createElementNS("http://www.w3.org/2000/svg", "path");
  pic.setAttribute("viewBox", box); pic.setAttribute("class", cls); pic.setAttribute("aria-hidden", "true"); line.setAttribute("pathLength", "1"); line.setAttribute("d", d);
  pic.append(line);
  return pic;
}
function pencilRing() {
  const pic = draw("M60 8C160-2 470 0 556 12s52 34-40 40S120 62 34 50-4 14 96 5 400 2 500 7", "0 0 600 60", "loop");
  pic.setAttribute("preserveAspectRatio", "none");
  return pic;
}
function blankPaper() {
  $("paper").classList.remove("feed");
  $("paper").replaceChildren(el("p", { className: "cap", textContent: "Your file needs these columns" }),
    el("table", {}, el("tbody", {}, el("tr", {}, ...["Date", "Description", "Amount"].map(textContent => el("td", { textContent }))), el("tr", {}, ...["12/24/2026", "Check deposit", "150.00"].map(textContent => el("td", { textContent }))))));
}
blankPaper();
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

// ---------- The wait ----------
let shownDay = "";
function showWait(r) {
  const until = r.waitUntil, day = until ?? today;
  $("save").hidden = !until;
  $("waitTitle").textContent = until ? `Wait until ${nice(until)}` : "No checks to wait for";
  $("remindText").textContent = until
    ? `${r.pending.length > 1 ? "The calendar file has one reminder for each check, the last on" : "The calendar file has a reminder for"} ${nice(until)}. Still call your bank first: ${WATCH_DAYS} days is our own cautious wait, not a guarantee.`
    : "None of the checks in your slip are still in pencil, so there’s nothing to remind you about.";
  // One box for each day of the wait. The days already gone are crossed out.
  const from = addDays(day, -WATCH_DAYS);
  $("days").hidden = !until;
  $("days").replaceChildren(...Array.from({ length: WATCH_DAYS }, (_, i) => {
    const d = addDays(from, i), box = el("i", { textContent: Number(d.slice(8)) });
    if (d < today) { box.className = "past"; box.append(draw("M4 5C14 14 22 24 34 35M35 4C24 14 14 25 4 34", "0 0 40 40", "cross")); }
    return box;
  }));
  if (day === shownDay) return;
  shownDay = day;
  const part = o => new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  tearOff($("page"), () => $("page").replaceChildren(el("span", { textContent: part({ month: "long" }) }), el("b", { textContent: part({ day: "numeric" }) }), el("span", { textContent: part({ weekday: "long" }) })));
}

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
  showWait(r);

  const box = $("answer"), title = t => el("h3", { textContent: t, tabIndex: -1 });
  let kids;
  // The whole panel changes colour with the answer, and a stamp lands on it.
  const mood = noBalance || !amount || r.answer === "short" ? "blank" : sentAnyway ? "stop" : r.answer;
  $("result").className = "result " + mood;
  const stamp = mood === "stop" && !sentAnyway ? "Stopped" : mood === "ok" ? "Yours" : "";
  if (noBalance) kids = [title("Type the balance your bank shows"), p("Then NotYet can work out how much of it is yours.")];
  else if (!amount) kids = [title("Enter an amount to send"), p("NotYet will check whether that money is really yours.")];
  else if (r.answer === "short") kids = [title("You don’t have that much"), p(`Your bank shows ${usd(balance)}.`)];
  else if (r.answer === "ask") kids = [
    title("Did the person who gave you a check ask you to send this?"),
    p("That includes a boss, a buyer, or anyone they told you to pay."),
    el("div", { className: "choice" },
      btn("Yes, they did", "main", () => reply(() => { linked = true; })),
      btn("No, it’s unrelated", "main", () => reply(() => { linked = false; })))];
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
  // The stamp is only put down again when the answer changes, not on every key you press.
  if (stamp) kids.unshift(box.dataset.stamp === stamp ? box.firstChild : el("p", { className: "stamp", textContent: stamp }));
  box.dataset.stamp = stamp;
  box.replaceChildren(...kids);
  return r;
}
drawChecks();
showTool();
onSight($("remind"), () => $("days").classList.add("on"));

// ---------- Right and wrong ----------
const marked = CASES.map(c => ({ ...c, ...grade(c) }));
const TICK = "M6 30C11 34 15 40 18 45C26 28 38 12 56 4", CROSS = "M8 6C22 18 38 34 52 46M52 5C38 18 22 34 9 47";
const sheet = (title, score, list) => {
  const lines = el("ol", {}, ...list.map(c => el("li", { className: c.right ? "" : "no" },
    draw(c.right ? TICK : CROSS, "0 0 60 50", "tick"),
    el("p", { textContent: c.story }),
    el("p", { className: "verdict" }, c.stopped ? "Stops it. " : "Lets it through. ",
      el("b", { textContent: c.right ? "Right." : c.scam ? "Wrong, it missed a scam." : "Wrong, the check was real." })))));
  const page = el("article", { className: "sheet" }, el("h3", { textContent: title }), el("p", { className: "score" }, el("b", { textContent: `${score} of ${list.length}` })), lines);
  onSight(page, () => page.classList.add("marked"), .15);
  return page;
};
const scams = marked.filter(c => c.scam), honest = marked.filter(c => !c.scam);
$("cases").replaceChildren(
  sheet("Scams it stopped", scams.filter(c => c.right).length, scams),
  sheet("Honest payments it let through", honest.filter(c => c.right).length, honest));

// ---------- The 3D desk, last, once everything above works ----------
const later = window.requestIdleCallback ?? (go => setTimeout(go, 200));
const wake = () => later(async () => {
  scene = await openScene($("play"));
  if (step === 2) scene?.seek(scene.duration);
});
if (document.readyState === "complete") wake(); else addEventListener("load", wake);
