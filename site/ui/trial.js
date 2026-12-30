// The trial page. Three example cards come first and teach the job. Then each round times every card, says so,
// and shows the answers only after the last one.

import { TIERS } from "../kit/risk-tier.js";
import { GATES } from "../lib/calibration.js";
import { seeded } from "../lib/drill.js";
import { buildCard, TEMPLATES, TYPES } from "../lib/trial-cards.js";
import { ExamplesDone, makeExamples } from "../lib/trial-examples.js";
import { counted, ENOUGH_ROUNDS, HALF, HALVES, judge, tally, toCsv, TrialLog } from "../lib/trial.js";
import { announce, askInDialog, h, newId, saveFile } from "./dom.js";
import { gateParts, riskBox } from "./gate.js";

const LINES = [
  "The change is to the thing I asked for.",
  "The number, name or date is the one I asked for, and nothing was added.",
  "The agent's reason agrees with the record.",
];
const LABELS = { back: "Send back: it's wrong", approve: "Approve: it's right" };
const SHOWN = ["spelling", "timeout", "live-fix", "draft-reply", "results-link", "submit-entry", "screenshots", "logo", "client-folder"];
const ABOUT = {
  same: `Each of these ${HALF} cards asks one question before Approve, whatever its risk.`,
  risk: `In these ${HALF} cards the risk decides: one click for low, one question for medium, line by line for high.`,
};
const JOB_ZH = "你的任务是找出错误，不是全部批准。卡片有错，就按 Send back；完全正确，才按 Approve。高风险卡要逐行核对，只要有一行不成立，就退回。练习轮不计入结果，但同样要找错。";
const one = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const tidy = (n) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));

export function startTrial({ box, storage }) {
  const log = new TrialLog(storage);
  const done = new ExamplesDone(storage);
  let who = log.rounds.at(-1)?.who || "P1";
  let tryout = false;
  let run = null;
  let learning = false;
  let chinese = navigator.language.toLowerCase().startsWith("zh");

  const now = () => performance.now();
  const show = (...nodes) => box.replaceChildren(...nodes.flat().filter(Boolean));
  const focus = () => box.querySelector("[tabindex='-1']")?.focus();

  /** A short note in Chinese. It starts open in a Chinese browser, and then stays as the person leaves it. */
  const inChinese = (text) => h("details", { lang: "zh", open: chinese, ontoggle: ({ target }) => { chinese = target.open; } }, h("summary", {}, "中文说明"), h("p", {}, text));

  const job = () => {
    const ready = done.has(who);
    return h("section", { class: "panel" },
      h("h2", { tabindex: "-1", "data-to": "job" }, "Your job: find the mistakes"),
      h("p", {}, "An agent proposes made-up changes. Some are right and some are wrong. Don't approve them all."),
      h("ul", {},
        h("li", {}, h("b", {}, "Send back"), " every card that is wrong. The change isn't what you asked for, or the agent's reason doesn't match the record."),
        h("li", {}, h("b", {}, "Approve"), " a card only if it is right."),
        h("li", {}, "High-risk cards have lines to tick. They are there to help you find a mistake. If one line isn't true, send the card back."),
        h("li", {}, "A practice round doesn't count, but the job is the same.")),
      inChinese(JOB_ZH),
      h("p", {}, ready ? "You got all three example cards right." : "Three example cards come first. They aren't timed or recorded. Rounds open when you get all three right, and you can try as often as you like."),
      h("p", { class: "row" }, h("button", { class: ready ? "button" : "button main", type: "button", onclick: () => example(0) }, ready ? "Do the example cards again" : "Start the 3 example cards")));
  };

  const examples = () => h("table", { class: "stack" },
    h("caption", {}, "Made-up examples. The rule on this site rated them."),
    h("thead", {}, h("tr", {}, ["Task", "Risk", "Why", "Before you can approve"].map((text) => h("th", { scope: "col" }, text)))),
    Object.entries(TYPES).map(([type, name]) => h("tbody", {}, h("tr", {}, h("th", { scope: "rowgroup", colspan: "4", class: "group" }, name)),
      SHOWN.map((id) => TEMPLATES.find((t) => t.id === id)).filter((t) => t.type === type).map((t) => {
        const card = buildCard(seeded(7), t, false);
        return h("tr", {}, h("th", { scope: "row" }, card.asked), h("td", { "data-l": "Risk" }, TIERS[card.risk.tier].name), h("td", { "data-l": "Why" }, card.risk.why), h("td", { "data-l": "Before you can approve" }, GATES[card.risk.check].name));
      }))));

  const price = (name, label, hint) => {
    const id = newId("cost");
    return h("div", {}, h("label", { for: id }, label), h("input", { id, type: "number", min: "0", max: "1000", step: "0.5", inputmode: "decimal", "aria-describedby": `${id}-hint`, value: log.costs[name] ?? "", onchange: ({ target }) => {
      const value = target.value === "" ? null : Number(target.value);
      if (value !== null && !(value >= 0 && value <= 1000)) return announce("Use a number from 0 to 1000.");
      log.setCost(name, value);
      return announce("Kept.");
    } }), h("p", { class: "hint", id: `${id}-hint` }, hint));
  };

  const result = () => {
    const rounds = log.of(who);
    const r = judge(rounds, log.costs);
    const left = rounds.length - r.rounds;
    if (r.state === "none") return [h("h2", { tabindex: "-1", "data-to": "result" }, "Result"), h("p", {}, left ? `No finished round counts yet. ${one(left, "other round")} in the log.` : "There are no results. This page comes with none, and nobody has taken part in a study of it.")];
    const headline = {
      "so far": `So far: ${r.rounds} of ${r.needed} rounds. No conclusion yet.`, fails: "Checking by risk failed for you", holds: "Checking by risk held up for you", "no prices": "More high-risk mistakes didn't get through. Efficiency needs your two numbers.",
    }[r.state];
    const row = (name, same, risk, verdict) => h("tr", {}, h("th", { scope: "row" }, name), h("td", { class: "number", "data-l": "Same question" }, same), h("td", { class: "number", "data-l": "By risk" }, risk), h("td", { "data-l": "Verdict" }, verdict));
    const word = (fails) => (r.state === "so far" ? (fails ? "Failing so far" : "Holding so far") : fails ? "Fails" : "Holds");
    return [
      h("h2", { tabindex: "-1", "data-to": "result" }, headline),
      h("table", { class: "stack" }, h("caption", {}, `Rounds that count for ${who}: ${r.rounds}. The two measures are never averaged. If either fails, the idea fails.`),
        h("thead", {}, h("tr", {}, ["Measure", "Same question", "By risk", "Verdict"].map((text, i) => h("th", { scope: "col", class: i === 1 || i === 2 ? "number" : null }, text)))),
        h("tbody", {},
          row("Low-risk work, minutes for 100 cards with your rework", r.low ? tidy(r.low.same) : "Not known", r.low ? tidy(r.low.risk) : "Not known", r.low ? word(r.lowFails) : "Needs your two numbers"),
          row(`High-risk mistakes approved, of ${r.high.of}`, String(r.high.same), String(r.high.risk), word(r.highFails)),
          row("Low-risk cards, seconds of checking", tidy(r.checking.same), tidy(r.checking.risk), "Shown only"))),
      r.low ? h("p", {}, `Low-risk work was cheaper by risk in ${r.quicker} of ${one(r.rounds, "round")}.`) : null,
      r.state === "holds" || r.state === "fails" ? h("p", {}, "This is one person who knows how the cards are made. It isn't proof for anyone else.") : null,
      left ? h("p", { class: "hint" }, `${one(left, "round")} in the log ${left === 1 ? "doesn't" : "don't"} count: unfinished, a practice round, or played by software.`) : null,
    ];
  };

  const saves = () => (log.rounds.length ? h("p", { class: "row" },
    h("button", { class: "button", type: "button", onclick: () => saveFile("countersign-trial.json", log.report()) }, "Save the full log"),
    h("button", { class: "button", type: "button", onclick: () => saveFile("countersign-trial.csv", toCsv(log.rounds)) }, "Save as a spreadsheet"),
    h("button", { class: "button back", type: "button", onclick: async () => {
      const yes = await askInDialog({ heading: "Delete the whole trial log?", body: [h("p", {}, `This deletes ${one(log.rounds.length, "round")} from this browser. It can't be undone, so save a copy first.`)], refuse: { label: "Keep it", value: false }, options: [{ label: "Delete the log", value: true, look: "back" }] });
      if (yes) { log.clear(); done.clear(); home("job"); }
    } }, "Delete the log")) : null);

  /** The first page. `to` names the heading that gets the focus. */
  function home(to = null) {
    run = null;
    learning = false;
    const id = newId("who");
    const startText = () => (tryout ? "Start a practice round" : `Start round ${counted(log.of(who)).length + 1}`);
    const start = h("button", { class: "button main", type: "button", onclick: begin }, startText());
    show(
      job(),
      h("p", {}, `If you lead a project where AI does part of the work, you decide what it may do. This trial compares two ways to check. Each round has ${2 * HALF} made-up tasks.`),
      h("p", {}, "The page times how long you look at each card. Pause stops the clock and hides the card. Everything stays in this browser until you save it. It also works offline."),
      h("section", { class: "panel" },
        h("h2", {}, "Before your first round"),
        h("div", { class: "two" },
          price("repair", "Minutes to put a small mistake right", "Think of a wrong date in a draft that you approved."),
          price("redo", "Minutes lost when good work goes back", "The agent does it again and you look again.")),
        h("p", { class: "hint" }, "Use your own numbers. The page suggests none, and the log keeps every change. Serious mistakes get no price here. They are counted on their own."),
        h("label", { for: id }, "Code for this person, not a name"),
        h("input", { id, value: who, maxlength: "12", autocomplete: "off", spellcheck: "false", onchange: ({ target }) => {
          who = target.value.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 12) || "P1";
          home();
          announce(`Results for ${who}.`);
        } }),
        h("label", { class: "tick" }, h("input", { type: "checkbox", checked: tryout, onchange: ({ target }) => { tryout = target.checked; start.textContent = startText(); } }), "Practice round. It won't count, but some cards are wrong here too."),
        done.has(who) ? h("p", { class: "row" }, start) : h("p", {}, "To open the rounds, get the three example cards right first.")),
      h("section", {}, result(), saves()),
      h("h2", {}, "What low, medium and high risk look like"),
      examples(),
      h("h2", {}, "How it is judged"),
      h("p", {}, `The idea fails if low-risk work gets no more efficient, or if more high-risk mistakes get through. Either one is enough. The page waits for ${ENOUGH_ROUNDS} finished rounds before it says so.`),
      h("p", { class: "hint" }, "About a third of the cards hold a planted mistake, far more than in real work. After several rounds you'll know the kinds of card, and the order of the halves alternates to even that out."),
    );
    if (to) box.querySelector(`[data-to="${to}"]`).focus();
  }

  /** The example cards. Nothing here is timed, and nothing reaches the log. */
  function example(attempt, at = 0, right = 0) {
    learning = true;
    const cards = makeExamples(attempt);
    if (at === cards.length) return examplesOver(attempt, right, cards.length);
    const c = cards[at];
    const stop = () => h("button", { class: "button", type: "button", onclick: () => home("job") }, "Leave the examples");
    const draw = (gate) => {
      show(ticket(c, {
        gate, seed: c.template, title: `Example ${at + 1} of ${cards.length}`, about: "Not timed, not recorded. Is this card right or wrong?",
        onMore: () => draw("lines"),
        onDecide: (approved) => {
          const correct = approved !== c.mistake;
          show(h("section", { class: "panel" },
            h("h2", { tabindex: "-1" }, `${correct ? "Correct" : "Not quite"}: this card was ${c.mistake ? "wrong" : "right"}, and you ${approved ? "approved it" : "sent it back"}`),
            h("p", {}, c.note || "The change is what you asked for, and the reason matches the record."),
            h("p", {}, c.lesson),
            inChinese(c.zh),
            h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => example(attempt, at + 1, right + correct) }, at + 1 < cards.length ? "Next example" : "See how you did"), stop())));
          focus();
        },
      }), h("p", { class: "row" }, stop()));
      focus();
    };
    return draw(c.risk.check);
  }

  function examplesOver(attempt, right, all) {
    const passed = right === all;
    if (passed) done.add(who);
    show(h("section", { class: "panel" },
      h("h2", { tabindex: "-1" }, passed ? `All ${all} right: the rounds are open` : `${right} of ${all} right: please go through them again`),
      passed ? [
        h("p", {}, "You sent back what was wrong and approved what was right. That is the job in every round, practice rounds included."),
        h("p", {}, "The rounds use other tasks. They are timed, and you see the answers only after the last card."),
      ] : h("p", {}, "The rounds open when all three are right in one go. Send back the cards that are wrong, and approve only what is right."),
      passed ? null : inChinese(JOB_ZH),
      h("p", { class: "row" },
        h("button", { class: "button main", type: "button", onclick: () => (passed ? home("job") : example(attempt + 1)) }, passed ? "Go to the rounds" : "Do the examples again"),
        passed ? null : h("button", { class: "button", type: "button", onclick: () => home("job") }, "Leave the examples"))));
    focus();
  }

  function begin() {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] % 1e6;
    run = { ...log.begin({ who, seed, tryout, played: navigator.webdriver ? "software" : "person" }), at: 0 };
    between();
  }

  /** Before each half: says how it works. The clock isn't running. */
  function between() {
    const { half } = run.cards[run.at];
    show(h("section", { class: "panel" },
      h("h2", { tabindex: "-1" }, `Half ${run.at ? 2 : 1} of 2: ${HALVES[half].toLowerCase()}`),
      run.round.tryout ? h("p", {}, h("b", {}, "Practice round."), " It won't count, but some cards are wrong here too. Don't approve them all.") : null,
      h("p", {}, ABOUT[half]),
      h("p", {}, "Find the cards that are wrong. Send back every card where the change isn't what you asked for, or the reason doesn't match the record. Approve the others. You'll see the answers after the last card."),
      h("p", {}, "A finished check doesn't make a card right. That is still your decision."),
      inChinese(JOB_ZH),
      h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => card() }, "Show the first card"), leave())));
    focus();
  }

  const leave = () => h("button", { class: "button", type: "button", onclick: async () => {
    stopClock();
    const yes = await askInDialog({ heading: "Leave this round?", body: [h("p", {}, "It stays in the log as unfinished and doesn't count.")], refuse: { label: "Go on", value: false }, options: [{ label: "Leave the round", value: true, look: "back" }] });
    if (yes) home("job");
    else if (run.clock) resume();
  } }, "Leave the round");

  function stopClock() {
    if (run?.clock && run.clock.since !== null) {
      run.clock.seconds += (now() - run.clock.since) / 1000;
      run.clock.since = null;
      run.clock.stopped = now();
    }
  }

  function resume() {
    if (run?.clock && run.clock.since === null) {
      run.clock.paused += (now() - run.clock.stopped) / 1000;
      run.clock.since = now();
    }
  }

  function pause() {
    if (!run?.clock || run.clock.since === null) return;
    stopClock();
    const kept = [...box.childNodes];
    show(h("section", { class: "panel" }, h("h2", { tabindex: "-1" }, "Paused"), h("p", {}, "The clock has stopped, and the card is hidden."),
      h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => { box.replaceChildren(...kept); resume(); focus(); } }, "Go on"))));
    focus();
  }

  /** One card, drawn the same way for the examples and the rounds. `onMore` shows the risk and offers a closer look. */
  function ticket(c, { gate, seed, title, about, onDecide, onMore }) {
    const id = newId("trial");
    const { check, row } = gateParts({ gate, question: c.question, seed, lines: LINES, labels: LABELS, onDecide });
    const [cost, undo] = c.risk.factors;
    const sheet = (name, ...inside) => h("section", { class: "sheet" }, h("h3", {}, name), ...inside);
    return h("article", { class: "ticket", "aria-labelledby": `${id}-title`, "data-gate": gate, "data-half": c.half },
      h("header", {}, h("h2", { id: `${id}-title`, tabindex: "-1" }, title), h("p", {}, about)),
      h("div", { class: "sheets" },
        sheet("You asked", h("p", { class: "words" }, c.asked)),
        sheet("This will change", h("p", { class: "change" }, h("span", { class: "long" }, c.change)), h("p", { class: "why" }, h("span", {}, "The agent's own reason: "), `“${c.reason}” It says it's ${c.sure}% sure.`)),
        sheet("On record", h("dl", {}, c.record.flatMap(([name, value]) => [h("dt", {}, name), h("dd", {}, value)])))),
      // Both halves show the same facts, so only the way of checking differs.
      h("ul", { class: "facts" }, h("li", {}, `If it's wrong: ${cost.because}`), h("li", {}, `Undo: ${undo.because}`)),
      onMore ? riskBox(c.risk, gate, gate === "lines" ? null : () => { onMore(); announce("This card now asks for the line-by-line check."); }) : null,
      check, row);
  }

  function card(gate = run.cards[run.at].gate) {
    const c = run.cards[run.at];
    if (gate === c.gate) run.clock = { seconds: 0, paused: 0, since: now(), shownAt: new Date().toISOString() };
    const onDecide = (approved) => {
      stopClock();
      log.answer(run.round, c, { approved, gate, seconds: run.clock.seconds, paused: run.clock.paused, shownAt: run.clock.shownAt, decidedAt: new Date().toISOString() });
      run.clock = null;
      run.at += 1;
      if (run.at === run.cards.length) summary();
      else if (run.at === HALF) between();
      else card();
    };
    show(
      ticket(c, {
        gate, seed: `${run.round.seed}${c.template}`, title: `Card ${c.place} of ${HALF}`, onDecide, onMore: c.half === "risk" ? () => card("lines") : null,
        about: `${TYPES[c.type]}. ${GATES[gate].name} to approve.${run.round.tryout ? " Practice round: still find the mistakes." : ""}`,
      }),
      h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: pause }, "Pause"), leave()));
    focus();
  }

  function summary() {
    const { round, cards } = run;
    const t = tally([round]);
    const passed = cards.filter((c, i) => c.mistake && round.answers[i].approved);
    const id = newId("note");
    const sum = (half, name) => ["low", "medium", "high"].reduce((n, level) => n + t[half][level][name], 0);
    show(
      h("h2", { tabindex: "-1" }, `Round finished: you caught ${sum("same", "mistakes") + sum("risk", "mistakes") - sum("same", "missed") - sum("risk", "missed")} of ${sum("same", "mistakes") + sum("risk", "mistakes")} mistakes`),
      h("table", { class: "stack" }, h("caption", {}, "This round only"),
        h("thead", {}, h("tr", {}, ["", "Same question", "By risk"].map((text, i) => (text ? h("th", { scope: "col", class: i ? "number" : null }, text) : h("td", {}))))),
        h("tbody", {}, [
          ["High-risk mistakes approved", (half) => `${t[half].high.missed} of ${t[half].high.mistakes}`],
          ["Other mistakes approved", (half) => `${t[half].low.missed + t[half].medium.missed} of ${t[half].low.mistakes + t[half].medium.mistakes}`],
          ["Good cards sent back", (half) => `${sum(half, "blocked")} of ${sum(half, "good")}`],
          ["Seconds for each low-risk card", (half) => tidy(t[half].low.seconds / t[half].low.cards)],
          ["Seconds for each high-risk card", (half) => tidy(t[half].high.seconds / t[half].high.cards)],
        ].map(([name, read]) => h("tr", {}, h("th", { scope: "row" }, name), h("td", { class: "number", "data-l": "Same question" }, read("same")), h("td", { class: "number", "data-l": "By risk" }, read("risk")))))),
      passed.length ? [h("h3", {}, "Mistakes you approved"), h("ul", {}, passed.map((c) => h("li", {}, `${TIERS[c.level].name}. ${c.note}`)))] : null,
      h("label", { for: id }, "Your notes on this round (optional)"),
      h("textarea", { id, rows: "3", maxlength: "1000", onchange: ({ target }) => { round.note = target.value; log.save(); announce("Kept."); } }),
      h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => home("result") }, "See the result so far")));
    focus();
  }

  // A card that nobody can see shouldn't run up time.
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  addEventListener("hashchange", () => { if (location.hash !== "#trial") pause(); });
  return () => { if (!run && !learning) home(); };
}
