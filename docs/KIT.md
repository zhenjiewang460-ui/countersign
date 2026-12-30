# Two free files for any agent site

## The risk rule

[`risk-tier.js`](../site/kit/risk-tier.js) decides how closely a person must check a task. It has no dependencies and makes no network calls. The licence is Apache 2.0.

```js
import { rateRisk, warningSigns, signsToChance } from "./risk-tier.js";

const signs = warningSigns({ asked: "Send the report, but not the budget.", sure: 95 });
rateRisk({ loss: "serious", undo: "none", chance: signsToChance(signs) });
// { tier: "high", check: "lines", why: "It can't be undone.", factors: [...] }
```

| Fact | Values | Who sets it |
| --- | --- | --- |
| `loss` | `small`, `long` (rework takes long), `serious` (more than rework can fix) | Your site |
| `undo` | `full`, `partly`, `none` | Your site |
| `chance` | `none`, `some`, `many` warning signs | `warningSigns`, or your own evidence |

A missing or misspelt fact counts as unknown, which never makes the check lighter. [RISK_PLAN.md](RISK_PLAN.md) has the whole rule.

**Two things to get right.** Never let the agent supply these facts about its own work. And check the tier again where the change runs, not only on the screen: refuse a high-risk approval that doesn't come with the full check, as `Pass.decide` does in [`pass.js`](../site/lib/pass.js).

## The approval drill

[`approval-drill.js`](../site/kit/approval-drill.js) turns approvals that you know are right into a practice round. It plants one known mistake in some of them, then scores how many a reviewer catches. It has no dependencies and makes no network calls. The licence is Apache 2.0.

Copy either file, or import it from a published Countersign, which allows other sites to load them.

```js
import { readCards, makeRound, score } from "./approval-drill.js";

const { cards, problems } = readCards(`asked,change,record,reason
"Refund order 4417, 25 euros.","Refund on order 4417: 0 becomes 25","Paid 60","Delivered late"
...`);

const round = makeRound(cards, { seed: 7 });      // the same seed gives the same round
const sentBack = [];
for (const card of round) sentBack.push(await askYourReviewer(card));   // show asked, change, record, reason
console.log(score(round, sentBack));
// { mistakes: 4, caught: 3, good: 6, blocked: 0, likely: [0.30, 0.95] }
```

| Name | What it does |
| --- | --- |
| `readCards(text)` | Reads CSV with a header row, or a JSON list. Each card needs `asked` and `change`. It says what it left out. |
| `makeRound(cards, { seed, size })` | Deals up to `size` cards. A third to a half get one mistake, with its kind in `mistake` and an explanation in `note`. It needs at least four cards. |
| `score(round, sentBack)` | Counts what was caught and what good work went back. `likely` is the 95% range for the real catch rate. |
| `MISTAKES` | The four kinds: a wrong number, a wrong day, too wide a reach, and something added. |

Don't show `mistake` or `note` until the person has decided. Never let a planted card run. Give it no action at all, as Countersign does.

**Limits.** The mistakes come from patterns in English text, so check that they make sense for your work. Practice cards are more often wrong than real ones, so don't read the score as a real-life rate.
