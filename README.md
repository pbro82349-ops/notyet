# NotYet

See which money in your account is really yours.

When you deposit a check, your bank shows the money within days. If the check is fake, it can take weeks to find out, and then you have to pay it back. Scammers use that gap: they send you a check, ask you to forward part of it, and disappear.

NotYet splits your balance into money that's yours (ink) and money that can still be taken back (pencil). If you try to send money that isn't yours yet, it stops you and shows what you'd owe.

## How it decides

1. **Yours = balance minus every check that could still bounce.** The bank takes back the full check, even if you already spent it.
2. If a payment is bigger than what's yours, NotYet stops it.
3. If you have enough of your own money, it asks one question: did the person who gave you the check ask you to send this? If yes, it stops you, because you'd lose your own savings instead.
4. You always make the final choice.

A check stays in pencil for 30 days, or until your bank confirms it with the bank that issued it.

## What you can do on the page

- **Play the story.** You press send in a made-up bank app and see NotYet stop the same payment. Then it skips three weeks and the check bounces. With reduced motion set on your device, the words change with no movement.
- **Scroll the sum.** The check is written in pencil, and scrolling rubs it out.
- **Try an example.** Three paper checks fill in the slip: a fake job, a bike buyer who overpays, and a normal bill.
- **Open a bank file (CSV).** The browser reads it and it isn't sent anywhere. NotYet looks for check deposits that are still in pencil and fills them in for you to check. The last rows of the file print out with a pencil ring around each one.
- **Save a calendar reminder.** You get a calendar file (.ics) with an all-day event for each check, on the day it leaves pencil. It tells you to call your bank first.

## Bank files

The file needs columns for the date, the description, and either one amount or separate debit and credit amounts. A balance column is optional. `sample.csv` shows the format. It's made up, and its dates are fixed, so the "Try a made-up file" button builds the same file with fresh dates.

- Dates: `2026-12-24`, `12/24/2026` or `12/24/26`. Month comes first.
- Amounts: `$1,234.56`, `(50.00)` or `-50`.
- If there are two date columns, it uses the posting date, because that's usually later and so more careful.
- It counts a row as a check deposit if money came in and the description says "check deposit", "mobile deposit", "remote deposit" or "deposited check". It skips direct deposits, fees and returned checks.
- It fills in the balance only if one row is clearly the newest and every row could be read.
- Files over 2 MB, or with more than 50 recent check deposits, are refused.

## Run it

```
npx serve .        # open the site
node --test test.mjs    # run the tests
```

## Files

- `core.js`: the rules, the bank file reader, the calendar reminder, the examples and the test cases
- `index.html`, `style.css`: the page and how it looks
- `app.js`: the story, the slip, the answer and the bank file
- `motion.js`: the moving parts (rolling numbers, the eraser, the calendar page) and the link to the 3D desk
- `scene.js`: the 3D desk, using `objects.js` (the things on it), `paper.js` (how the check bends) and `print.js` (what's printed on them). If it can't load, the page shows `still.svg` instead
- `print.svg`: the thin security lines on the paper checks
- `sample.csv`: a made-up bank file that shows the format
- `_headers`: security settings for the web host
- `test.mjs`: tests

## Limits

- It isn't connected to a bank. A real version would need a bank to add it.
- It only looks at checks. Other payments can be reversed too.
- It misses scams if you answer the question wrong, mark a check as confirmed too soon, or the scammer waits more than 30 days.
- It also stops some honest payments, like spending a real paycheck early.
- Finding checks in a bank file is a guess from the words. Banks word things differently, so it can miss a check or pick a wrong one. We've only tested it on files we made up.
- Files with the day before the month can be read wrong.
- 30 days is our own cautious choice, not a banking rule.

## Sources

- FTC, [How To Spot, Avoid, and Report Fake Check Scams](https://consumer.ftc.gov/fakechecks)
- FTC, [Income scams: big promises, big losses](https://www.ftc.gov/news-events/data-visualizations/data-spotlight/2020/12/income-scams-big-promises-big-losses) (December 2020)

## Credits

Built with help from Claude, an AI assistant by Anthropic. Fonts: Alfa Slab One, Bricolage Grotesque, Kalam, Diplomata SC, Old Standard TT and La Belle Aurore, all under the SIL Open Font License 1.1. 3D: three.js, under the MIT License (`vendor/LICENSE`).
