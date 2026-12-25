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

## Run it

```
npx serve .        # open the site
node --test test.mjs    # run the tests
```

## Files

- `core.js`: the rules and the test cases
- `app.js`, `index.html`, `style.css`: the site
- `test.mjs`: tests

## Limits

- It isn't connected to a bank. A real version would need a bank to add it.
- It only looks at checks. Other payments can be reversed too.
- It misses scams if you answer the question wrong, mark a check as confirmed too soon, or the scammer waits more than 30 days.
- It also stops some honest payments, like spending a real paycheck early.
- 30 days is our own cautious choice, not a banking rule.

## Sources

- FTC, [How To Spot, Avoid, and Report Fake Check Scams](https://consumer.ftc.gov/fakechecks)
- FTC, [Income scams: big promises, big losses](https://www.ftc.gov/news-events/data-visualizations/data-spotlight/2020/12/income-scams-big-promises-big-losses) (December 2020)

## Credits

Built with help from Claude, an AI assistant by Anthropic. Fonts: Bricolage Grotesque and Kalam, both under the SIL Open Font License.
