# Trying it on yourself

**There are no results from people.** The trial ships empty, and no study has been run yet. Rounds that software plays during tests are marked as such and never count.

The trial asks one thing: does checking by risk work better for you than one question on every card? The test for failure is in [RISK_PLAN.md](RISK_PLAN.md) and was fixed before anyone took part.

**The job is to find mistakes.** Some cards are wrong. Send those back, and approve only the ones that are right. That holds in a practice round too.

## Start

You need Node.js 22 or later. No internet is needed.

- On Windows, double-click `Start Countersign.cmd`.
- Elsewhere, run `node tools/serve.mjs` and open `http://localhost:8080/#trial`.

Always use the same browser and the same address, because the log is kept there.

## Before the first round

1. Fill in your two numbers: the minutes to put a small mistake right, and the minutes lost when good work goes back. Use real cases from your own work. Set them now, not after you've seen results. The log keeps every change.
2. Pick a code for yourself, such as P1. Don't use a name.
3. Do the three example cards. They aren't timed or logged, and they tell you at once whether you were right. The rounds open when all three are right in one go. Each new code does them once, and you can repeat them.
4. If you like, tick "Practice round" for the first one. It won't count, but it has mistakes to find like any other.

## Each round

- 24 made-up tasks come in two halves. One half asks one question on every card. In the other, the risk decides. Which comes first alternates.
- Both halves hold the same mix of risks and the same number of planted mistakes.
- Work as you would on a normal day. A card is wrong if the change isn't what you asked for, or if the agent's reason doesn't match the record. Send it back.
- The question or the lines to tick help you look. Finishing them doesn't make a card right.
- The page times each card. **Pause** stops the clock and hides the card. Switching to another tab pauses too.
- You see the answers after the last card. Add a note about anything odd.

Leaving a round keeps it in the log as unfinished. Spread the rounds over several days if you can.

## After ten rounds

The page applies the rule. Checking by risk **fails** if low-risk work gets no cheaper, or if more high-risk mistakes get through. Either one is enough. The two measures are never averaged, and before ten rounds the page draws no conclusion.

## Keep the log

**Save the full log** writes every round, every decision, your numbers and each change to them as JSON. **Save as a spreadsheet** writes one line for each decision as CSV. Do this after each session, because clearing the browser's data deletes the log.

## More people

Ask people for their agreement first, and tell them that the page times them. Each person needs a code and saves a log. Then:

```
node tools/trial-report.mjs person1.json person2.json
```

It applies the rule to each person separately and shows who failed. It never averages them.

## What it can't show

- You know how the cards are made, so your own result isn't proof for anyone else.
- About a third of the cards hold a mistake. Real work has far fewer, and people find rare mistakes harder to notice.
- There are 30 kinds of card. After a few rounds you'll recognise them.
- 20 planted high-risk mistakes in each half is still a small number. One slip can change the result.
- The rework is your estimate, not a measurement.
