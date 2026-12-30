# Changes

## 1.2.1, 29 December 2026

**A small usability fix: the trial now says what the job is before it starts.** The first page didn't make it clear enough that some cards are wrong and must go back, in a practice round too.

- The trial opens with the job: find the mistakes, send back what is wrong, and approve only what is right. Ticking the lines on a high-risk card is a check, not a way to get every card approved.
- Three example cards come before the first round: two wrong and one right. You hear at once whether you were right, and why. They aren't timed or logged, and their tasks aren't in the trial. A round opens only when all three are right in one go, and you can repeat them.
- The buttons say what they mean: "Send back: it's wrong" and "Approve: it's right". A practice round says that its mistakes are real ones to find.
- A short note in Chinese can be opened beside the English text.

**Unchanged.** The risk rule, the trial's cards, its log and its test for failure, and both simulations with their results. A log from version 1.2.0 still opens and stays as it was.

**Tests.** 99, up from 95. Three older ones now do the example cards before they start a round. The test tool now lets the page finish each step before it clicks or reads. Before, a browser test could fail now and then on a busy computer, in version 1.2.0 too. The page itself was right each time.

## 1.2.0, 29 December 2026

**The risk of a task now decides how closely it must be checked.** Before, it followed your practice results.

**New**

- [A written rule](RISK_PLAN.md) rates each card low, medium or high, from what a mistake costs, whether it can be undone, and signs of one. The card shows why.
- High risk always needs the line-by-line check. The approval itself refuses anything less, so no setting, agent or shortcut gets around it. Releasing a notice needs it too.
- Low risk takes one click, with a button to check more closely.
- Your settings can only add checking. A one-click setting saved in version 1.1 is dropped.
- 30 kinds of made-up project task: editing, sending and deleting, at each risk.
- [A trial](TRIAL.md) that you can run on yourself, offline, with a full log. It ships without results.
- A second simulation of checking by risk, with the test for failure fixed first. [It fails](RISK_RESULTS.md) on low-risk work.
- The risk rule as a free file, and a tool that reads trial logs person by person.

**Unchanged.** The numbers of the 1.1 simulation, which a test compares with the old file. The runtime, the agent network and the partner site, apart from the version number.

**Tests.** 95, up from 78. All 78 are still there. Seven were adjusted:

- two expected one question as the starting setting, which is now "Let the risk decide"
- the release test ticks each line first
- the practice test expects the new setting, and waits for the record to be gone instead of reading at once. That early read was a fault in the test, and version 1.1 has it too.
- the simulation test repeats both simulations
- the two accessibility tests also cover the trial

## 1.1.0, 29 December 2026

**New**

- A partner's own read-only check runs on the partner's page, across origins. It works with the reference runtime in both directions.
- The word check speaks after you press Approve, never before.
- What a wrong decision costs: how sure to be, and when extra checking can't pay for itself.
- Confidence against results, level by level.
- An Undo beside every approval, a way back for cards you sent back, and a way to withdraw a standing yes.
- Practice on your own cards, and the same drill as a free component.
- A sixth kind of planted mistake: something added that you didn't ask for.
- Seven more rivals in the simulation, seven more sets of assumptions, and total cost.
- OpenRouter's free model, Anthropic and a local model server in Model settings, and one retry when a provider is busy.
- Tools for the official checkers, for calls to and from the reference runtime, for https on two domains, and for a real model.

**Fixed**

- The release action needed ids, so the official checker couldn't see the question before a release. Ids are now optional, and that check went from INFO to PASS.
- The partner site's headers would have stopped other sites from loading its shared check.
- The local server used headers of its own. It now sends those in `_headers`, so tests see what a host will send.
- A partner's page gets ten seconds to answer, up from six. On a busy computer six was once too short.
- Two texts joined with a stray full stop, and a page that printed "null" under Start.

**Numbers that changed.** The practice cards have a new kind of mistake and the simulation deals its luck differently, so its results differ slightly from 1.0. One click let 40.4 of 100 mistakes through before, and 39.6 now. Tailoring saved 1.1 before, and 0.7 now.

**Tests.** 78, up from 52. All 52 are still there. Five were adjusted, because the behaviour they describe changed on purpose:

- the separate reading of practice cards knows the new kind of mistake
- the partner test expects the partner's page to be loaded too
- the keyboard test passes through the word check's question
- the first approval test also checks that the word check stays quiet
- the accessibility test also looks at Practice before a round starts

## 1.0.0, 26 December 2026

First version.
