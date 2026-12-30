# Checking by risk: the rule and the test, fixed in advance

Written on 29 December 2026, before the code for it was run. Results are in [RISK_RESULTS.md](RISK_RESULTS.md). Any later change to this plan is listed at the end.

## Who decided what

**The entrant decided:** checking should follow the risk of the task. Risk comes from the loss, how far it can be undone, and the chance of a mistake. Low risk gets simpler checking. High risk must be checked line by line. Ordinary mistakes count as rework time. Serious mistakes that can't be undone get a risk level of their own, not a price in minutes. The idea fails if low-risk work gets no more efficient, **or** if more high-risk mistakes get through. Either one is enough.

**An AI assistant proposed the rest:** the exact rule, the warning signs, the simulation's figures and the trial's design below.

## The rule

| Factor | Best | Middle | Worst |
| --- | --- | --- | --- |
| What a mistake costs | Little rework | Long rework | Serious: more than rework can fix |
| Can it be undone? | Fully | Partly | No |
| Chance of a mistake | No warning signs | One sign | Two or more |

The first line that fits decides:

1. It can't be undone: **high**.
2. Nobody has said what a mistake costs, or whether it can be undone: **high**.
3. A mistake would be serious: **high**. It is **medium** only if the change can be fully undone and shows no warning sign.
4. Otherwise count one for long rework, one for partly undone, one for each warning sign up to two. None is **low**, one or two is **medium**, three or more is **high**.

An unknown chance of a mistake counts as two signs.

| Risk | Checking |
| --- | --- |
| Low | One click, with a button to check more closely |
| Medium | One question |
| High | Line by line. No setting, agent or shortcut can lower it. |

**Warning signs** come from the site: the request asks for several things, it sets a condition, the person lately sent back this kind of change, or the agent says it is less than 80% sure. The agent's own words can add checking. They can never remove any.

People can ask for more checking on any card or kind of change. They can't ask for less than the risk needs.

## The simulation

**The same made-up people.** It uses the seeds, 2,000 reviewers, practice rounds, 60 cards each, mistakes and luck of version 1.1. The risk of each card is drawn from a separate seed, so nothing else moves. The 1.1 numbers must come out exactly as before, or the comparison is void.

**New assumptions.** Nobody measured these:

| Figure | Main case |
| --- | --- |
| Cards that are truly high, medium and low risk | 20%, 30%, 50% |
| Cards with a missing fact, which the rule rates high | 10% |
| High or medium cards wrongly rated low | 5% |
| Low cards wrongly rated medium, and medium ones high | 10% |
| Mistakes in each risk level | The same 10% |

**Kept from 1.1 as simulation figures, not anyone's real losses:** 30 minutes to repair an ordinary mistake, and 2 minutes when good work goes back. High-risk mistakes are counted, never priced.

**Rivals**, each with the word check after Approve:

- line by line for everything
- one setting for everything, from the person's practice
- a setting for each kind of change, from practice, which is version 1.1
- one question for everything
- one click for everything

The first three are the results the entrant saw before deciding.

**Controls:** the same checks dealt out at random, and the same rule with every card rated correctly.

## The two measures

They are reported side by side and never averaged.

1. **Low-risk efficiency:** minutes for each 100 cards that are truly low risk. This counts checking, plus rework for approved mistakes and for good work sent back. Checking time alone is shown too, but doesn't decide, because one click is faster by design.
2. **High-risk misses:** mistakes approved, of each 100 in cards that are truly high risk, however the rule rated them.

**Against each rival the idea fails if** low-risk minutes aren't lower, or high-risk misses are higher. No margin is allowed. The 95% range of the paired difference is shown beside each.

**The main case fails if it fails against any rival.** The break-even points are reported too: how short rework must be, and how often high-risk cards may be rated too low.

**Other cases to run:** rework of 2, 5, 10 and 60 minutes; 0, 2, 10, 20 and 40% of cards rated too low; 5 and 40% high-risk cards; missing facts in 0 and 30%; high-risk mistakes half and twice as common; mistakes in 2 and 30% of work; checks that don't help, or help half as much; no tiring, and three times as much; a word check that finds nothing.

## The trial with people

Nobody has taken part yet. The entrant goes first, over several rounds, and other people come later.

- Each round has 24 made-up project cards in two halves: one with the same check on every card, one with checking by risk. The order alternates.
- Both halves hold the same mix: 6 low, 2 medium and 4 high-risk cards, with 4 planted mistakes, 2 of them in high-risk cards.
- The page times each card, with a pause. It tells people that it does. Answers appear only at the end.
- The same two measures decide. Until there are 10 finished rounds, which means 20 planted high-risk mistakes in each half, the page says "so far" and draws no conclusion. The number 10 is the assistant's proposal.
- Unfinished rounds and rounds played by software stay in the log and are left out of the result.

## Changes to this plan

Added on the same day, after the simulation and before any trial. The rule, the simulation and the measures are unchanged.

- **The comparison half of the trial** asks one question on every card. The plan had only said "the same check on every card". One question was the starting setting of version 1.1.
- **The trial's minutes** come from each person. The page suggests none, and gives no verdict on efficiency until they are filled in.
- **The two planted mistakes outside high risk:** one or two fall in low-risk cards and the rest in medium ones. The number is the same in both halves.

Added in version 1.2.1, before any round that counts. The rule, the cards, the measures and the simulation are unchanged.

- **Three example cards** come before the first round, so that people know the job is to find mistakes. They aren't timed, logged or counted, and their tasks aren't in the trial.
