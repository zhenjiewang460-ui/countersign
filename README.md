# Countersign

[Live demo](https://countersign-17m.pages.dev/) | [Independent Second Reader](https://countersign-second-reader.pages.dev/)

The two published sites were checked using synthetic kitchen examples, not human-study data.

**When you press Approve, are you really checking?**

Countersign is for people who lead projects where AI does part of the work, and who approve what it does. That only protects anyone if they notice when something is wrong.

It is an open agentic website where the **risk** of a task decides how closely you must check it. Low risk takes one click. High risk is always checked line by line, and no setting or agent can skip that. You can also find out how well you catch mistakes.

![A high-risk card: what you asked, what will change, what is on record, and three lines to tick before Approve opens](docs/pictures/14-high-risk.png)

It runs a made-up community kitchen, Saltmarsh Kitchen. Nothing in it is real, and nothing you do there reaches anyone.

## Try it in three minutes

1. Read the card that is waiting. Answer its question and press **Approve**. The page has said nothing so far. Now a plain word check objects. Go back, or approve anyway and press **Undo it**.
2. Ask for *Ask Bea to lead Friday.* It is low risk, so one click approves it. Then ask for *Give Monday bean chilli, without nuts.* It is high risk, so Approve stays shut until you've compared every line.
3. Open **Trial** for project tasks at each risk: editing, sending and deleting.
4. Open **Does it help?** It starts with the test that this idea fails.
5. Link a second site in Model settings, then press **Ask an agent on another site** on a card. You see the exact text first.

No key is needed. Without one, a scripted guide answers. It isn't AI, and the page says so.

## What you can do

- **Ask for changes.** Four agents plan them, but they can only propose. Each change waits as a card with three sheets: your own words, the exact change with the agent's reason, and the facts on record. The site writes the sheets from its own data, so an agent can't dress them up.
- **Decide first, hear the check second.** A plain word check compares days, numbers and reach. It stays silent until you press Approve, so that you look for yourself. Nothing runs while it asks.
- **See the risk, and why.** Each card says how risky it is, from three facts: what a mistake costs, whether it can be undone, and signs of a mistake. Anything unknown counts as risky. The site works this out, and the agent can't lower it. You can always ask for a closer check, never for a lighter one. [The rule](docs/RISK_PLAN.md) fits on half a page, and [one free file](docs/KIT.md#the-risk-rule) holds it.
- **Take things back.** Every approved change has its own Undo, and a card you sent back can return. If later changes depend on one, the page says which. Releasing a notice can't be undone, so it always gets the full check. A standing yes to another site can be withdrawn.
- **Practise.** Ten cards have known answers. The planted mistakes pass the site's own rules, and there are six kinds of them.
- **See your record.** It shows the mistakes you caught, the good work you sent back, how sure you felt against how often you were right, and how uncertain all of that still is.
- **Count the cost.** You say what an approved mistake costs, what a wrong refusal costs, and how often work is wrong. The page says how sure to be, and when extra checking can't pay for its own time.
- **Try it on yourself.** The trial compares checking by risk with one question on every card. It times you, says so, and keeps a log that you can save. [TRIAL.md](docs/TRIAL.md) explains it. Three example cards come first, so the job is clear before the clock starts. It ships without results, because no study with people has been run yet.
- **Turn on spot checks.** Now and then a planted copy of a real card comes first. You're told straight after you decide, and a planted card can never run.
- **Use your own cards.** Paste approvals from your own work, and the page plants mistakes in them. [The component](docs/KIT.md) is one free file that any site can use.

## Run it

You need [Node.js](https://nodejs.org) 22 or later. There's nothing to install or build.

```
node tools/serve.mjs                        # http://localhost:8080
node tools/serve.mjs partner-site 8081      # the second site, optional
```

On Windows you can double-click `Start Countersign.cmd` instead. It opens the trial, and works without internet.

**With a key**, open Model settings and add one for Otari, OpenRouter, OpenAI, Anthropic or another OpenAI-compatible provider. The key goes only to the address shown there. A model server on your own computer, such as Ollama, needs no key. [MODEL.md](docs/MODEL.md) has the steps and a free route.

To try the outside opinion, open Model settings and enter `http://localhost:8081/second_reader` as the outside reader.

## How it follows the open agentic web spec

The [agent network](site/saltmarsh_kitchen.network.json) is plain JSON. A runtime written for this project, in [`site/runtime`](site/runtime), runs it in the browser with no server and no dependencies. [SPEC.md](docs/SPEC.md) maps each requirement to code and tests, and [SECURITY.md](docs/SECURITY.md) covers what can go wrong.

| Agent | Job | May use |
| --- | --- | --- |
| `kitchen_lead` | Talks to you and passes work on | Reads the board, asks to release notices, calls the others |
| `planner` | Turns a request into cards | Reads the board, proposes five kinds of change |
| `checker` | Gives one card an independent look | Reads that card, without the planner's confidence |
| `coach` | Explains your record | Reads your counts |
| `outside_reader` | A link to another agent site | Runs only after you agree |

The spec says a runtime must show a visitor what a write will do before it happens. Here that is built in: a `write` action has no way to run, and can only become a card.

**Across sites.** When a partner's agents run here, they may use the partner's own read-only checks. Those run on the partner's page, in a hidden frame on its own address, over the message format of the challenge's reference runtime. So the two can work together, and `tools/interop.mjs` tests it both ways: a page on the reference runtime calls Second Reader, and Countersign calls the official pizza example.

## Does it help?

**Nobody knows yet for real people, and in simulation it fails its own test.** The test was [written down first](docs/RISK_PLAN.md): checking by risk fails if low-risk work gets no cheaper, or if more high-risk mistakes get through. Either one is enough. The two are never averaged.

This is a **simulation**, not a study: 2,000 made-up reviewers, with assumed behaviour and assumed risks. Low-risk work counts checking, 30 minutes for each approved mistake and 2 for each good card sent back. Those minutes are simulation figures that nobody measured. High-risk mistakes have no price.

| Way of checking | Low-risk work, minutes for 100 cards | High-risk mistakes approved, of 100 | Checking by risk against it |
| --- | --- | --- | --- |
| **Checking by risk (this site)** | **117.1** | **12.5** | |
| Line by line for everything | 85.2 | 13.2 | **Fails**: low-risk work |
| One setting from your overall record | 86.9 | 16.6 | **Fails**: low-risk work |
| A setting for each kind of change (version 1.1) | 88.1 | 17.1 | **Fails**: low-risk work |
| One question for everything | 94.8 | 20.6 | **Fails**: low-risk work |
| One click for everything | 117.7 | 30.9 | Holds |

- **High risk does what it should.** No rival lets fewer high-risk mistakes through. The lead over line by line for everything is small.
- **Low risk doesn't.** One click saves checking time, but lets more mistakes through, and the rework costs more. It would beat version 1.1 only if an ordinary mistake took less than 7.7 minutes to put right.
- **Other assumptions don't rescue it.** It holds against all five rivals in 0 of 23 cases.
- **Wrong ratings matter.** Above 7% of cards rated too low, line by line for everything is safer.

[RISK_RESULTS.md](docs/RISK_RESULTS.md) has every case, the ranges, and the older comparison from version 1.1. The page shows them too.

```
node tools/simulate.mjs            # runs both simulations and saves them in site/data
node tools/simulate.mjs --check    # confirms that a fresh run gives the saved numbers
```

## Tests

```
node --test "tests/*.test.mjs"
node tools/https-check.mjs                         # both sites over https on two made-up domains
node tools/interop.mjs <official repository>       # with the reference runtime, both ways
node tools/conformance.mjs <official repository>   # the official checkers, three set-ups
```

There are 99 tests. They cover the runtime against the spec, all 64 combinations of the risk rule, attempts to approve a high-risk card with a lighter check, undo over 300 random histories, 400 practice rounds judged by a separate reading of each card, the statistics, colour contrast, and 23 full walkthroughs in a real Chrome with two sites on two origins. Six of those are about partner sites, including one that lies, one that shares nothing and one that never answers. The browser tests need Chrome or Edge. Set `CHROME_PATH` if it isn't found.

[SPEC.md](docs/SPEC.md#the-official-checker) has the official checker's results, and [CHANGES.md](docs/CHANGES.md) lists what changed in each version.

## Accessibility

The whole flow works by keyboard. Questions open with focus on their heading, so a stray Enter can't agree to anything, and Escape always means no. After each decision, focus lands on what happened, with the way back beside it. Approve stays reachable while it waits, and says why. The clock on an agent's work stops while you read, and practice isn't timed. The trial is timed, says so, and has a Pause button. Text meets WCAG AA contrast in light and dark, targets are at least 44 pixels high, and the page works at 320 pixels wide. Tests check these points. No one has tested it with a screen reader yet.

## What it doesn't do

- **No study with people.** The risk rule, catch rates, suggestions, costs and gates are untested on real reviewers.
- **A tick isn't proof of looking.** The line-by-line check can't be skipped, but a person can tick without reading.
- **The rule is only as good as its facts.** A site must say truthfully what a mistake costs and whether it can be undone. The warning signs are plain word patterns in English.
- **No run with a real model yet.** No free key was available during development. The real client was tested against local stand-ins, and the official checker skipped its real request. [`tools/real-model.mjs`](tools/real-model.mjs) is ready to test six messages once you have a key.
- **Small numbers.** One round has three to five mistakes, so the range stays wide. The page shows it.
- **Planted mistakes are simple.** Each card has one. Real mistakes can be stranger.
- **The word check is only a word check.** It never sees a wrong person, a broken condition or a false reason.
- **Practising the same task may flatter you.** Skill here may not carry over to other work.

## Files

| Path | What it holds |
| --- | --- |
| `site/` | The site. Publish this folder. |
| `site/runtime/` | The agent runtime: network loading, actions, model client, partners, bridge, MCP, limits |
| `site/lib/` | The kitchen, cards, practice rounds, measuring and simulation |
| `site/kit/` | The risk rule and the practice component, for other sites |
| `partner-site/` | Second Reader, a small second agent site for another origin |
| `tools/` | Local server, simulations, trial report, partner link, checks, screenshots and film |
| `tests/` | The tests |
| `docs/` | [Risk rule and test plan](docs/RISK_PLAN.md), [simulated result](docs/RISK_RESULTS.md), [trial](docs/TRIAL.md), [deployment](docs/DEPLOY.md), [spec table](docs/SPEC.md), [security](docs/SECURITY.md), [models](docs/MODEL.md), [components](docs/KIT.md), [changes](docs/CHANGES.md), check reports, pictures and video |

## Credits and licence

Apache License 2.0. All code, text and pictures were made for this project with an AI coding assistant. [AI_DISCLOSURE.md](docs/AI_DISCLOSURE.md) says who did what. It uses no outside libraries, fonts, images or data. It implements the [Open Agentic Web MVP Profile](https://github.com/cognizant-ai-labs/agentic-web) and copies no code from that repository. The idea of planted test items comes from airport X-ray screening, where it is known as threat image projection.
