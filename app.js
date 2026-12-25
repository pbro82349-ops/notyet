import { split, decide, CASES, grade } from "./core.js";

const $ = id => document.getElementById(id);
// Builds page elements from plain text only, so nothing a person types can run as code.
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k != null));
  return n;
};
const usd = n => (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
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
const FULL = OWN + CHECK;
const story = [
  { when: "Monday", chat: ["You got the job! We’re mailing you a $2,000 check for equipment."],
    bank: OWN, bankBar: { ink: OWN }, bankText: "You have $400 before the check arrives.",
    ny: OWN, nyBar: { ink: OWN }, nyText: "All of it is yours." },
  { when: "Wednesday: the money shows up", chat: ["Did the check go through?", ["me", "Yep, it’s in my account!"]],
    bank: FULL, bankBar: { ink: FULL }, bankText: "It looks like $2,400 to spend.",
    ny: s.yours, pencil: s.inPencil, nyBar: { ink: s.yours, pencil: s.inPencil }, nyText: "The check can still bounce, so it stays in pencil." },
  { when: "Wednesday: the ask", chat: [`Great. Keep $300 and send ${usd(ASK)} to our supplier. We need it today.`],
    bank: d.after, bankBar: { ink: d.after }, bankText: `You send the ${usd(ASK)}. The app lets you.`,
    ny: s.yours, pencil: s.inPencil, nyBar: { ink: s.yours, pencil: s.inPencil },
    nyText: `Stopped. This payment depends on a check that could still bounce. If it does, you’d owe ${usd(-d.ifBounces)}.` },
  { when: "Three weeks later: the check bounces", chat: [["me", "Hey, my bank says the check was fake??"], ["me", "Hello?"]],
    bank: d.ifBounces, bankBar: { owe: -d.ifBounces }, bankText: `The bank takes back all $2,000. The ${usd(ASK)} is gone, and you owe ${usd(-d.ifBounces)}.`,
    ny: OWN, nyBar: { ink: OWN }, nyText: "The pencil gets rubbed out. You still have your $400." },
];
let step = 0;
function showStory() {
  const now = story[step];
  $("when").textContent = now.when;
  $("chat").replaceChildren(...story.slice(0, step + 1).flatMap(x => x.chat).map(m =>
    Array.isArray(m) ? el("p", { className: "me", textContent: m[1] }) : el("p", { textContent: m })));
  $("bankNum").textContent = usd(now.bank);
  $("bankNum").className = "num" + (now.bank < 0 ? " minus" : "");
  $("nyNum").replaceChildren(usd(now.ny), now.pencil ? el("span", { className: "pencil", textContent: `+ ${usd(now.pencil)} not yet` }) : "");
  bar($("bankBar"), { ...now.bankBar, full: FULL });
  bar($("nyBar"), { ...now.nyBar, full: FULL });
  $("bankText").textContent = now.bankText;
  $("nyText").textContent = now.nyText;
  $("back").disabled = step === 0;
  $("next").textContent = step === story.length - 1 ? "Start over" : "Next";
}
$("next").addEventListener("click", () => { step = (step + 1) % story.length; showStory(); });
$("back").addEventListener("click", () => { step = Math.max(0, step - 1); showStory(); });
showStory();

// ---------- Try your own numbers ----------
const local = new Date();
const today = [local.getFullYear(), String(local.getMonth() + 1).padStart(2, "0"), String(local.getDate()).padStart(2, "0")].join("-");
const twoDaysAgo = new Date(Date.parse(today) - 2 * 864e5).toISOString().slice(0, 10);
const checks = [{ amount: 2000, date: twoDaysAgo, confirmed: false }];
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
    gone.addEventListener("click", () => { checks.splice(i, 1); drawChecks(); changed(); });
    return el("div", { className: "check" },
      el("label", {}, "Amount", el("span", { className: "money" }, amount)),
      el("label", {}, "Date deposited", date),
      el("label", { className: "tick" }, ok, "My bank called the bank that issued it and confirmed it’s real"),
      gone);
  }));
}
$("add").addEventListener("click", () => { checks.push({ amount: 0, date: today, confirmed: false }); drawChecks(); changed(); });

function changed() { linked = null; sentAnyway = false; showTool(); }
$("balance").addEventListener("input", changed);
$("amount").addEventListener("input", changed);
$("form").addEventListener("submit", e => e.preventDefault());

const btn = (text, cls, go) => { const b = el("button", { type: "button", className: cls, textContent: text }); b.addEventListener("click", go); return b; };
const p = text => el("p", { textContent: text });

function showTool() {
  const balance = num($("balance").value), amount = num($("amount").value);
  const used = checks.filter(c => c.amount > 0);
  const r = decide({ balance, checks: used, today, amount, linked });
  const ink = Math.max(0, r.yours), pencil = Math.min(balance, r.inPencil);
  bar($("myBar"), { ink, pencil, full: Math.max(balance, 1) });
  $("legend").replaceChildren(
    el("div", {}, el("b", { textContent: usd(ink) }), "yours"),
    r.inPencil ? el("div", { className: "p" }, el("b", { textContent: usd(pencil) }), `not yet, until ${nice(r.waitUntil)}`) : null || "");

  const box = $("answer"), title = t => el("h3", { textContent: t });
  let kids;
  box.className = "answer" + (r.answer === "stop" ? " stop" : "");
  if (!amount) kids = [title("Enter an amount to send"), p("NotYet will check whether that money is really yours.")];
  else if (r.answer === "short") kids = [title("You don’t have that much"), p(`Your bank shows ${usd(balance)}.`)];
  else if (r.answer === "ask") kids = [
    title("Did the person who gave you a check ask you to send this?"),
    p("That includes a boss, a buyer, or anyone they told you to pay."),
    el("div", { className: "row" },
      btn("Yes, they did", "main", () => { linked = true; showTool(); }),
      btn("No, it’s unrelated", "quiet", () => { linked = false; showTool(); }))];
  else if (r.answer === "ok") kids = [
    title("This money is yours to send"),
    p(r.inPencil ? `Even if every check bounced, you’d still have ${usd(r.ifBounces)}.` : `You’d have ${usd(r.after)} left.`),
    p("NotYet only looks at checks. It can’t tell if the person you’re paying is honest.")];
  else if (sentAnyway) kids = [
    title("It’s your call"),
    p(`If a check bounces, you’d be out the ${usd(amount)}, and your balance would be ${usd(r.ifBounces)}. If that happens, call your bank right away.`),
    el("div", { className: "row" }, btn("Go back", "quiet", () => { sentAnyway = false; showTool(); }))];
  else kids = [
    title(r.why === "linked" ? "Stop. This is how fake check scams work." : "Not yet. Part of this money can still be taken back."),
    p(r.why === "linked"
      ? `Someone sends you a check, then asks you to send money on. If the check bounces, you lose the ${usd(amount)}, and your balance would be ${usd(r.ifBounces)}.`
      : `If the check bounces, your balance would be ${usd(r.ifBounces)}, and you’d owe that to your bank.`),
    p("You could text them this instead. Someone honest can wait:"),
    el("blockquote", { textContent: "I can’t send anything until my bank confirms the check is real." }),
    p("To find out sooner, call the number on the back of your bank card. Ask them to confirm the check with the bank that issued it, not just whether the money is available."),
    el("div", { className: "row" }, btn("Send it anyway", "quiet", () => { sentAnyway = true; showTool(); }))];
  box.replaceChildren(...kids);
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
