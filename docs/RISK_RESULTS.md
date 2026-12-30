# Checking by risk: the simulated result

**It fails its own test.** The rule and the test were [written down first](RISK_PLAN.md). Checking by risk lets no more high-risk mistakes through than any rival, but it makes low-risk work dearer than four of the five.

This is a computer simulation with 2,000 made-up reviewers. Their behaviour and the risk of each card are assumed. No person took part, and it is no evidence about real people.

## The two measures

They are never averaged. Low-risk work counts checking, 30 minutes for each approved mistake and 2 for each good card sent back. High-risk mistakes are only counted. They have no price.

| Way of checking | Low-risk work, minutes for 100 cards | High-risk mistakes approved, of 100 | Checking by risk against it |
| --- | --- | --- | --- |
| **Checking by risk (this site)** | **117.1** | **12.5** | |
| Line by line for everything | 85.2 | 13.2 | **Fails**: low-risk work |
| One setting from your overall record | 86.9 | 16.6 | **Fails**: low-risk work |
| A setting for each kind of change (version 1.1) | 88.1 | 17.1 | **Fails**: low-risk work |
| One question for everything | 94.8 | 20.6 | **Fails**: low-risk work |
| One click for everything | 117.7 | 30.9 | Holds |

A rival is beaten only if low-risk work is cheaper **and** no more high-risk mistakes get through. The differences below are checking by risk minus the rival, with the 95% range.

| Against | Low-risk minutes | High-risk misses of 100 |
| --- | --- | --- |
| Line by line for everything | +31.9 (28.6 to 35.2) | -0.7 (-1.3 to -0.1) |
| One setting from your overall record | +30.2 (27.2 to 33.3) | -4 (-4.9 to -3.2) |
| A setting for each kind of change (version 1.1) | +29 (26 to 32) | -4.6 (-5.5 to -3.6) |
| One question for everything | +22.3 (19.7 to 24.8) | -8.1 (-9.3 to -6.9) |
| One click for everything | -0.7 (-2.3 to 1) | -18.4 (-20.2 to -16.7) |
| The same checks, dealt at random (control) | +12.8 (10.4 to 15.1) | -10.2 (-11.5 to -8.9) |
| Checking by risk, if every card were rated correctly (control) | -5.7 (-7.1 to -4.3) | +1 (0.6 to 1.4) |

## Why low risk fails

- One click lets 29.3 of 100 low-risk mistakes through. Version 1.1 let 16.4 through. Checking 100 low-risk cards takes 13.2 minutes instead of 23.1, but the rework costs more than that saves.
- The 30 minutes come from the older simulation. Nobody measured them. Checking by risk would be cheaper if an ordinary mistake took less than 5.8 minutes to put right against one question for everything, 7.7 against version 1.1, 7.8 against one setting, and 11 against line by line.
- Against one click for everything it is the other way round: it pays off only above 24.5 minutes. The careful rule sends 19.1% of low-risk cards to a closer check. **So no single length of rework passes against all five.** The win in the table is 0.7 minutes, and its range includes zero.

## What high risk shows

- 12.5 of 100 high-risk mistakes get through, against 17.1 in version 1.1 and 30.9 with one click.
- The lead over line by line for everything (13.2) is small, and comes only from the assumption that people tire. Without tiring, line by line for everything is better.
- Dealt at random, the same checks let 22.7 through. Placing them by risk moves attention from low to high risk. That is a trade, not a free gain.

## When the rule gets the risk wrong

| True risk | Rated low | Rated medium | Rated high |
| --- | --- | --- | --- |
| Low | 81% | 9.2% | 9.9% |
| Medium | 4.6% | 76.6% | 18.8% |
| High | 4.7% | 0% | 95.3% |

These rates are assumed. They let 1.0 more high-risk mistakes of 100 through than perfect rating would (11.5). High-risk misses stay no worse than the rival while cards rated too low are at most: 7% against line by line for everything; 22% against one setting from your overall record; 23% against a setting for each kind of change (version 1.1); 42% against one question for everything; 100% against one click for everything.

## Other assumptions

It holds against all five rivals in **0 of 23 cases**. "Low" means that low-risk work got no cheaper, and "high" that more high-risk mistakes got through. Each case uses 1,000 reviewers, so the first row differs slightly from the table above.

| Case | Low-risk minutes | High-risk misses | Line by line | One setting | Version 1.1 | One question | One click |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Main case | 116.1 | 11.8 | low | low | low | low | holds |
| An ordinary mistake takes 2 minutes to repair | 34.4 | 11.8 | holds | holds | holds | holds | low |
| An ordinary mistake takes 5 minutes to repair | 43.2 | 11.8 | holds | holds | holds | holds | low |
| An ordinary mistake takes 10 minutes to repair | 57.7 | 11.8 | holds | low | low | low | low |
| An ordinary mistake takes 60 minutes to repair | 203.7 | 11.8 | low | low | low | low | holds |
| 0% of cards rated too low | 116.2 | 10.8 | low | low | low | low | holds |
| 2% of cards rated too low | 116.1 | 11.6 | low | low | low | low | holds |
| 10% of cards rated too low | 115.9 | 12.5 | both | low | low | low | holds |
| 20% of cards rated too low | 115.6 | 15 | both | low | low | low | holds |
| 40% of cards rated too low | 114.9 | 19 | both | both | both | low | holds |
| 5% of cards are high risk | 113.4 | 12.8 | low | low | low | low | holds |
| 40% of cards are high risk | 117.3 | 11.5 | low | low | low | low | low |
| No facts missing | 119.7 | 11.7 | low | low | low | low | low |
| Facts missing on 30% of cards | 108.3 | 11.8 | low | low | low | low | holds |
| High-risk mistakes half as common | 116.1 | 12.5 | low | low | low | low | holds |
| High-risk mistakes twice as common | 116.1 | 12.7 | low | low | low | low | holds |
| Mistakes in 2% of work | 48.2 | 10.9 | high | holds | holds | low | low |
| Mistakes in 30% of work | 291.3 | 11.7 | low | low | low | low | holds |
| Checks don't help at all | 126.5 | 32 | holds | holds | holds | high | both |
| Checks help half as much | 120.8 | 22.9 | holds | low | low | low | low |
| No tiring | 102.1 | 9.7 | both | low | low | low | holds |
| Tiring three times faster | 132.1 | 16.3 | low | low | low | low | low |
| The word check finds nothing | 164.4 | 19.7 | low | low | low | low | holds |

## What we did with the result

Nothing was tuned after the run. The site keeps line by line for high risk, because that part holds against every rival. It keeps one click for low risk, because the entrant chose it and the answer turns on a number that nobody has measured. The trial measures it with each person's own minutes. If that fails too, low risk needs more than one click. A small step may not be enough: at 30 minutes of rework, even one question on every card costs more than version 1.1 did.

## The older comparison, from version 1.1

These numbers are unchanged, and a test compares the file with version 1.1. This comparison knows nothing about risk: every mistake counts the same, and all costs are added up. "This site" means version 1.1.

Nobody knows yet for real people. This is a **simulation**, not a study: 2,000 made-up reviewers, with assumed behaviour. All costs means checking time, 30 minutes for each approved mistake and 2 for each good card sent back.

| Checking 60 cards | Mistakes approved, of 100 | Checking, minutes | All costs, minutes |
| --- | --- | --- | --- |
| One click | 39.6 | 6.0 | 86.6 |
| One question | 25.7 | 11.0 | 66.5 |
| Line by line | 16.6 | 19.0 | 58.0 |
| Two people, one click each | 21.8 | 12.0 | 68.6 |
| One setting from your overall record | 20.7 | 14.1 | 60.7 |
| Suggested checks by kind of change | 21.5 | 13.8 | 61.7 |
| The same checks, dealt at random | 22.2 | 13.8 | 62.9 |
| The same checks, placed with perfect knowledge | 20.6 | 13.8 | 60.0 |
| One click, then the word check | 30.0 | 6.2 | 69.5 |
| One setting, then the word check | 15.8 | 14.2 | 51.9 |
| **Suggested checks, then the word check (this site)** | **16.2** | **13.9** | **52.3** |
| Line by line, then the word check | 12.5 | 19.1 | 50.7 |

**For the idea:** the person and the word check find different mistakes, so together they beat either one.

**Against it:**

- Fitting the checks to each kind of change saves only 0.7 mistakes per 100 over dealing them at random (95% range 0.3 to 1.0). Even perfect knowledge would save only 1.6.
- A simpler rule, one setting from the overall record, does as well or slightly better.
- Line by line with the word check costs least, if people have the patience. The simulation can't judge that.
- When mistakes are rare or cheap, one click with the word check costs least.
- If the extra questions don't help people at all, they do harm.
