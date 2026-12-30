// Does it help? Two simulations anyone can rerun here. The first says that the idea misses its own target.

import { RISK_ASSUMPTIONS, RISK_POLICIES, RIVALS, simulateRisk } from "../lib/risk-simulate.js";
import { ASSUMPTIONS, POLICIES, simulate } from "../lib/simulate.js";
import { KINDS } from "../lib/kitchen.js";
import { $, h } from "./dom.js";

const GROUPS = [
  ["The same for everyone", ["glance", "readback", "lines", "pair"]],
  ["Fitted to the person", ["overall", "countersign", "shuffled", "best"]],
  ["With a word check after Approve", ["words", "overallWords", "shipped", "linesWords"]],
];
const CONTROLS = ["riskShuffled", "riskPerfect"];
const BRIEF = { linesWords: "Line by line", overallWords: "One setting", shipped: "Version 1.1", readbackWords: "One question", words: "One click" };
const SWEEP = ["glance", "words", "pair", "overallWords", "shipped", "linesWords"];
const SHORT = { glance: "One click", words: "Click, word check", pair: "Two people", overallWords: "One setting, word check", shipped: "By kind of change", linesWords: "Line by line, word check" };

export function startEvidence() {
  const box = $("proof");
  let saved = null;
  let byRisk = null;

  const bars = (policies) => {
    const most = Math.max(...Object.values(policies).map((p) => p.missedPer100));
    return h("table", { class: "stack bars" },
      h("caption", {}, "Each line is one way to spend a person's attention on 60 cards. The last column adds checking time, 30 minutes for each approved mistake and 2 minutes for each good card sent back."),
      h("thead", {}, h("tr", {}, ["Way of checking", "Mistakes approved, of 100", "Checking, minutes", "All costs, minutes"].map((text, i) => h("th", { scope: "col", class: i > 1 ? "number" : null }, text)))),
      GROUPS.map(([group, ids]) => h("tbody", {}, h("tr", {}, h("th", { scope: "rowgroup", colspan: "4", class: "group" }, group)), ids.map((id) => {
        const p = policies[id];
        return h("tr", { class: id === "shipped" ? "ours" : null }, h("th", { scope: "row" }, POLICIES[id], id === "shipped" ? " (version 1.1)" : ""),
          h("td", { "data-l": "Mistakes approved, of 100" }, h("div", { class: "track" }, h("div", { class: `bar${id === "shipped" ? "" : " alt"}`, style: { width: `${(p.missedPer100 / most) * 70}%` }, "aria-hidden": "true" }), h("span", {}, p.missedPer100.toFixed(1)))),
          h("td", { class: "number", "data-l": "Checking, minutes" }, p.minutes.toFixed(1)), h("td", { class: "number", "data-l": "All costs, minutes" }, p.totalMinutes.toFixed(1)));
      }))));
  };

  const track = (value, most, ours) => h("div", { class: "track" }, h("div", { class: `bar${ours ? "" : " alt"}`, style: { width: `${(value / most) * 60}%` }, "aria-hidden": "true" }), h("span", {}, value.toFixed(1)));
  const signed = ([mean, low, high]) => `${mean > 0 ? "+" : ""}${mean} (${low} to ${high})`;
  const outcome = (g) => (g.fails ? `Fails: ${[g.lowFails ? "low-risk work" : "", g.highFails ? "high-risk misses" : ""].filter(Boolean).join(" and ")}` : "Holds");

  /** The button that repeats a simulation in the visitor's browser and compares it with the saved numbers. */
  const again = (run, expected) => {
    const status = h("p", { role: "status" });
    return h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: () => {
      status.textContent = `Running ${ASSUMPTIONS.reviewers.toLocaleString("en")} reviewers…`;
      setTimeout(() => {
        const started = performance.now();
        const same = JSON.stringify(run()) === JSON.stringify(expected);
        status.textContent = same ? `Done in ${((performance.now() - started) / 1000).toFixed(1)} seconds. Your browser got exactly the numbers above.` : "Your browser got different numbers. Please report this.";
      }, 50);
    } }, "Run this simulation here"), status);
  };

  const risk = () => {
    const { main, sweep, ratedTooLowUpTo: limits } = byRisk;
    const { policies: p, against, seen } = main;
    const a = RISK_ASSUMPTIONS;
    const most = (key) => Math.max(...Object.values(p).map((x) => x[key]));
    const line = (id) => h("tr", { class: id === "risk" ? "ours" : null }, h("th", { scope: "row" }, RISK_POLICIES[id]),
      h("td", { "data-l": "Low-risk work, minutes" }, track(p[id].lowMinutes, most("lowMinutes"), id === "risk")),
      h("td", { "data-l": "High-risk mistakes approved, of 100" }, track(p[id].highMissed, most("highMissed"), id === "risk")),
      h("td", { "data-l": "Checking by risk against it" }, id === "risk" ? "" : CONTROLS.includes(id) ? "For explanation only" : outcome(against[id]), id === "risk" ? null : h("div", { class: "hint" }, `Low ${signed(against[id].low)}, high ${signed(against[id].high)}`)));
    const lost = RIVALS.filter((id) => against[id].fails).length;
    const clean = sweep.filter((s) => !s.fails).length;
    const highLost = RIVALS.filter((id) => against[id].highFails).length;
    const { missing, shareHigh, shareLow, tooLow, tooHigh } = a;
    return [
      h("p", {}, h("b", {}, "This is a computer simulation, not a study of people."), ` ${ASSUMPTIONS.reviewers.toLocaleString("en")} made-up reviewers work through the same 60 cards in each way. How people behave, and how risky the cards are, is assumed.`),
      h("p", {}, "The rule was written down first: checking by risk fails if low-risk work gets no cheaper, or if more high-risk mistakes get through. Either one is enough."),
      h("div", { class: `answer ${main.fails ? "wrong" : "right"}` }, h("h2", {}, main.fails ? `It fails against ${lost} of ${RIVALS.length} rivals` : "It holds against every rival"),
        h("p", {}, `${highLost ? `More high-risk mistakes get through than with ${highLost} of them.` : "On high risk it does what it should: no rival lets fewer mistakes through."} On low risk it saves checking time but loses more to rework.`)),
      h("h2", {}, "Two measures, never averaged"),
      h("table", { class: "stack bars" },
        h("caption", {}, `Low-risk work counts checking, ${ASSUMPTIONS.repair} minutes for each approved mistake and ${ASSUMPTIONS.redo} for each good card sent back, for 100 cards. Shorter is better in both columns. The last column gives the verdict, then checking by risk minus that way, with its 95% range.`),
        h("thead", {}, h("tr", {}, ["Way of checking", "Low-risk work, minutes", "High-risk mistakes approved, of 100", "Checking by risk against it"].map((text) => h("th", { scope: "col" }, text)))),
        [["This site", ["risk"]], ["Rivals", RIVALS], ["Controls", CONTROLS]].map(([group, ids]) => h("tbody", {}, h("tr", {}, h("th", { scope: "rowgroup", colspan: "4", class: "group" }, group)), ids.map(line)))),
      h("h2", {}, "Why it fails"),
      h("ul", {},
        h("li", {}, `One click is quick, but it lets ${p.risk.lowMissed} of 100 low-risk mistakes through, against ${p.shipped.lowMissed} in version 1.1. Checking 100 low-risk cards takes ${p.risk.lowChecking} minutes instead of ${p.shipped.lowChecking}. The rework eats that up.`),
        h("li", {}, `It would pay off against version 1.1 if a small mistake took less than ${against.shipped.reworkBelow} minutes to put right, and against one question for everything below ${against.readbackWords.reworkBelow}. The ${ASSUMPTIONS.repair} minutes come from the older simulation. Nobody measured them.`),
        h("li", {}, `Against one click for everything it's the other way round. The careful rule sends ${(seen.low.medium + seen.low.high).toFixed(0)}% of low-risk cards to a closer check, which pays off only above ${against.words.reworkAbove} minutes. So no single length of rework passes against all five. In the table it holds by ${Math.abs(against.words.low[0])} minutes, which could be chance.`)),
      h("h2", {}, "What the risk rule does well"),
      h("ul", {},
        h("li", {}, `High-risk mistakes approved: ${p.risk.highMissed} of 100, against ${p.shipped.highMissed} in version 1.1 and ${p.words.highMissed} with one click. The lead over line by line for everything (${p.linesWords.highMissed}) is small. It comes only from the assumption that people tire.`),
        h("li", {}, `Where the checks go matters. The same checks dealt at random let ${p.riskShuffled.highMissed} high-risk mistakes through.`)),
      h("h2", {}, "When the rule gets the risk wrong"),
      h("table", { class: "stack slim" }, h("caption", {}, "What the rule saw, of 100 cards in each true risk"),
        h("thead", {}, h("tr", {}, ["True risk", "Rated low", "Rated medium", "Rated high"].map((text, i) => h("th", { scope: "col", class: i ? "number" : null }, text)))),
        h("tbody", {}, ["low", "medium", "high"].map((level) => h("tr", {}, h("th", { scope: "row" }, level[0].toUpperCase() + level.slice(1)), ["low", "medium", "high"].map((as) => h("td", { class: "number", "data-l": `Rated ${as}` }, seen[level][as].toFixed(1))))))),
      h("p", {}, `This lets ${(p.risk.highMissed - p.riskPerfect.highMissed).toFixed(1)} more high-risk mistakes of 100 through than perfect rating would. High-risk misses stay no worse than line by line for everything while up to ${limits.linesWords}% of cards are rated too low, and no worse than version 1.1 up to ${limits.shipped}%.`),
      h("h2", {}, "If the assumptions are wrong"),
      h("p", {}, clean ? `Checking by risk holds against all five rivals in ${clean} of ${sweep.length} cases.` : `In none of the ${sweep.length} cases does it hold against all five rivals.`),
      h("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": "Checking by risk under other assumptions" }, h("table", { class: "stack" },
        h("caption", {}, "The first two numbers are checking by risk. The rest say which measure fails against each rival. Each row uses 1,000 reviewers, so the first differs slightly from the table above."),
        h("thead", {}, h("tr", {}, ["Assumption", "Low-risk minutes", "High-risk misses", ...RIVALS.map((id) => BRIEF[id])].map((text, i) => h("th", { scope: "col", class: i === 1 || i === 2 ? "number" : null }, text)))),
        h("tbody", {}, sweep.map((s) => h("tr", {}, h("th", { scope: "row" }, s.name), h("td", { class: "number", "data-l": "Low-risk minutes" }, s.policies.risk.lowMinutes.toFixed(1)), h("td", { class: "number", "data-l": "High-risk misses" }, s.policies.risk.highMissed.toFixed(1)),
          RIVALS.map((id) => { const g = s.against[id]; return h("td", { "data-l": BRIEF[id] }, g.fails ? h("b", {}, g.lowFails && g.highFails ? "Fails both" : g.lowFails ? "Fails low" : "Fails high") : "Holds"); })))))),
      again(simulateRisk, main),
      h("details", {}, h("summary", {}, "What is assumed about risk"),
        h("ul", {},
          h("li", {}, `${shareHigh * 100}% of cards are truly high risk, ${Math.round((1 - shareHigh - shareLow) * 100)}% medium and ${shareLow * 100}% low.`),
          h("li", {}, `${missing * 100}% have a missing fact, so the rule rates them high. ${tooLow * 100}% of high and medium cards are wrongly rated low, and ${tooHigh * 100}% of low and medium cards one level too high.`),
          h("li", {}, "Mistakes are equally common at each risk."),
          h("li", {}, "The person using the site for real sets their own rework minutes under Your record. High-risk mistakes never get a price."))),
      h("h2", {}, "The older comparison, from version 1.1"),
      h("p", {}, "This came first and hasn't been changed. After seeing that fitted checks hardly help, the entrant chose checking by risk. It knows nothing about risk: every mistake counts the same, and all costs are added up."),
    ];
  };

  const draw = () => {
    const { main, sweep } = saved;
    const p = main.policies;
    const a = ASSUMPTIONS;
    const at = (name) => sweep.find((s) => s.name === name).policies;
    const rare = at("Mistakes in 2% of work");
    const useless = at("Gates don't help at all");
    const blind = at("The word check finds nothing");
    box.replaceChildren(
      ...risk(),
      h("p", {}, `${a.reviewers.toLocaleString("en")} made-up reviewers each do two practice rounds with the same cards and scoring you get. Then each works through the same 60 cards in twelve ways.`),
      h("h3", {}, "Twelve ways to check, side by side"),
      bars(p),
      h("h3", {}, "What that says for the idea"),
      h("ul", {},
        h("li", {}, `One click let ${p.glance.missedPer100} of 100 mistakes through. Version 1.1's way let ${p.shipped.missedPer100} through, for ${(p.shipped.minutes - p.glance.minutes).toFixed(1)} more minutes of checking.`),
        h("li", {}, `The person and the word check find different mistakes. Together they beat either one: ${p.shipped.missedPer100}, against ${p.countersign.missedPer100} and ${p.words.missedPer100}.`)),
      h("h3", {}, "What that says against it"),
      h("ul", {},
        h("li", {}, `Fitting the checks to each kind of change hardly matters. Dealt out at random, the same checks did nearly as well (${main.placement.saved} fewer mistakes per 100 with fitting, 95% range ${main.placement.low} to ${main.placement.high}). Even perfect knowledge would add only ${main.bestPlacement.saved}.`),
        h("li", {}, `A simpler rule did slightly better: one setting for everything, from your overall record (${p.overallWords.missedPer100}, against ${p.shipped.missedPer100}). The settings are there so that you can ask for more checking, not because they win here.`),
        h("li", {}, `Going line by line on every card, with the word check, let the fewest mistakes through and cost least overall (${p.linesWords.missedPer100}, ${p.linesWords.totalMinutes} minutes). It also asks for the most patience, which this simulation can't judge.`),
        h("li", {}, `When mistakes are rare, light checking wins. At 2 mistakes in 100 cards, one click and the word check cost ${rare.words.totalMinutes} minutes, and version 1.1's way ${rare.shipped.totalMinutes}. So put your own costs in Your record before you add checks.`)),
      h("h3", {}, "If those assumptions are wrong"),
      h("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": "Results under other assumptions" }, h("table", { class: "stack" },
        h("caption", {}, "Mistakes approved of 100, then all costs in minutes. Each row uses 1,000 reviewers, so the first row differs slightly from the table above."),
        h("thead", {}, h("tr", {}, ["Assumption", ...SWEEP.map((id) => SHORT[id])].map((text, i) => h("th", { scope: "col", class: i ? "number" : null }, text)))),
        h("tbody", {}, sweep.map((s) => h("tr", {}, h("th", { scope: "row" }, s.name),
          SWEEP.map((id) => h("td", { class: "number", "data-l": SHORT[id] }, `${s.policies[id].missedPer100.toFixed(1)}, ${s.policies[id].totalMinutes.toFixed(0)} min`))))))),
      h("p", {}, `If the extra questions don't help people at all, they do harm: version 1.1's way then lets ${useless.shipped.missedPer100} mistakes through, and one click with the word check ${useless.words.missedPer100}. A word check that finds nothing is worse than none (${blind.words.missedPer100}, against ${blind.glance.missedPer100}), because the simulation assumes that people lean on it. Only a study with real people can settle these points, and none has been done.`),
      again(simulate, main),
      h("details", {}, h("summary", {}, "What is measured, and what is assumed"),
        h("p", {}, `Measured: how often the word check objects to this site's own practice cards. With a planted mistake it objects to ${Object.entries(main.wordCheck).map(([kind, w]) => `${w.faulty}% for ${KINDS[kind].label.toLowerCase()}`).join(", ")}. Without one it never objected.`),
        h("p", {}, "Everything else is a guess, not a measurement:"),
        h("ul", {},
          h("li", {}, "A reviewer misses 3% to 95% of mistakes with one click, depending on the person and the kind of change."),
          h("li", {}, `One question leaves ${a.missLeft.readback * 100}% of those misses. Line by line leaves ${a.missLeft.lines * 100}%.`),
          h("li", {}, `A card takes ${a.seconds.glance}, ${a.seconds.readback} or ${a.seconds.lines} seconds, and an objection ${a.seconds.objection} more.`),
          h("li", {}, `Every ten minutes of work raises the chance of a miss by ${a.tiring * 100}%.`),
          h("li", {}, `People who know someone or something else checks too miss ${Math.round((a.leaning - 1) * 100)}% more. When the word check objects to a mistake, they go back ${a.heeds * 100}% of the time.`),
          h("li", {}, "One card in ten has a mistake. Reviewers send back 2% to 15% of good cards."),
          h("li", {}, "The second person in “Two people” is as good as the first, and makes separate mistakes. That is a kind assumption.")))
    );
  };

  return async () => {
    if (saved) return;
    try {
      const [older, newer] = await Promise.all(["simulation", "risk-simulation"].map(async (name) => {
        const response = await fetch(`data/${name}.json`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      }));
      byRisk = newer;
      saved = older;
      draw();
    } catch (error) {
      box.replaceChildren(h("p", { class: "answer wrong" }, `The saved results didn't load (${error.message}). Reload the page to try again.`));
    }
  };
}
