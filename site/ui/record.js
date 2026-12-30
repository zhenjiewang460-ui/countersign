// Your record: what the practice shows, how sure that is, and how much checking each kind of change asks for.

import { EXTRA_SECONDS, GATES, byConfidence, mustStop, verdict, weigh } from "../lib/calibration.js";
import { KINDS } from "../lib/kitchen.js";
import { SETTINGS } from "../lib/record.js";
import { $, announce, askInDialog, h, saveFile } from "./dom.js";

const percent = (x) => `${Math.round(x * 100)}%`;

export function startRecord(app) {
  const { record } = app;
  const box = $("reading");

  const range = (m) => {
    const [low, high] = m.catchRange;
    return [
      h("h2", {}, "How often you'd catch a mistake"),
      h("p", {}, `With ${m.faulty} planted ${m.faulty === 1 ? "mistake" : "mistakes"} so far, your real rate is probably between ${percent(low)} and ${percent(high)}. More cards narrow it.`),
      h("div", { class: "range", "aria-hidden": "true" }, h("i", { style: { left: percent(low), width: percent(high - low) } }), h("b", { style: { left: percent(m.caught / m.faulty) } })),
      h("p", { class: "scale", "aria-hidden": "true" }, h("span", {}, "Catches none"), h("span", {}, "Catches all")),
    ];
  };

  const helped = () => {
    const m = record.helped();
    if (!m.faulty) return null;
    const base = record.baseline();
    return h("p", {}, `With extra checking you caught ${m.caught} of ${m.faulty}. With one click you caught ${base.caught} of ${base.faulty}. These are small numbers, so read them as a hint.`);
  };

  const FELT = { 0.95: "Certain", 0.75: "Fairly sure", 0.5: "Guessing" };

  /** Confidence against results, one row for each level. */
  const felt = () => {
    const rows = byConfidence(record.answers);
    if (!rows.some((row) => row.seen)) return null;
    const [certain, , guessing] = rows;
    const slips = certain.seen - certain.right;
    const words = !certain.seen ? "You haven't said “certain” yet."
      : slips ? `You were certain on ${certain.seen} ${certain.seen === 1 ? "card" : "cards"} and wrong on ${slips}. That's the feeling to double-check.` : `You were certain on ${certain.seen} ${certain.seen === 1 ? "card" : "cards"}, and right every time.`;
    return h("div", {}, h("h2", {}, "When you feel sure, are you right?"),
      h("p", {}, words, guessing.approved ? ` You approved ${guessing.approved} ${guessing.approved === 1 ? "card" : "cards"} on a guess. Sending back or asking is safer.` : ""),
      h("table", { class: "stack" }, h("thead", {}, h("tr", {}, ["You felt", "Cards", "You were right", "Likely range", "What that feeling should mean"].map((text) => h("th", { scope: "col" }, text)))),
        h("tbody", {}, rows.filter((row) => row.seen).map((row) => h("tr", {}, h("th", { scope: "row" }, FELT[row.level]), h("td", { "data-l": "Cards" }, String(row.seen)), h("td", { "data-l": "You were right" }, `${row.right} of ${row.seen}`),
          h("td", { "data-l": "Likely range" }, `${percent(row.range[0])} to ${percent(row.range[1])}`), h("td", { "data-l": "What that feeling should mean" }, `Right about ${percent(row.level)} of the time`))))));
  };

  /** The two ways to be wrong, in the person's own minutes. */
  const costs = () => {
    const results = h("div", { id: "weighed" });
    const show = () => {
      const m = record.baseline();
      const w = weigh(m, record.costs);
      const [, fairly] = byConfidence(record.answers);
      const choices = [["You, as measured here", w.you], ["Approve everything", w.approveAll], ["Send everything back", w.sendBackAll]].filter(([, minutes]) => minutes !== null);
      const [cheapest] = [...choices].sort((a, b) => a[1] - b[1]);
      const needs = Object.entries(EXTRA_SECONDS).map(([gate, seconds]) => {
        const share = mustStop(m, record.costs, seconds);
        if (share === null) return null;
        return h("li", {}, h("b", {}, GATES[gate].name), ` adds about ${seconds} seconds a card. That is an estimate. `, share > 1 ? "At these costs it can't pay for its own time, however well it works." : `It pays for itself if it stops at least ${percent(Math.max(share, 0.01))} of the mistakes you'd otherwise approve.`);
      }).filter(Boolean);
      results.replaceChildren(
        h("p", { class: "words" }, `Approve only when you're at least ${percent(w.sureEnough)} sure. Below that, sending back is the cheaper bet.`),
        ...(w.sureEnough > 0.75 && fairly.approved ? [h("p", {}, `“Fairly sure” means about 75%, so it isn't enough here. You approved ${fairly.approved} ${fairly.approved === 1 ? "card" : "cards"} while fairly sure, and ${fairly.approvedWrong || "none"} of them had a mistake.`)] : []),
        h("table", { class: "stack slim" }, h("caption", {}, "Minutes lost to wrong decisions in 100 real cards, without reading time"),
          h("thead", {}, h("tr", {}, h("th", { scope: "col" }, "Who decides"), h("th", { scope: "col", class: "number" }, "Minutes lost"))),
          h("tbody", {}, choices.map(([name, minutes]) => h("tr", {}, h("th", { scope: "row" }, name), h("td", { class: "number", "data-l": "Minutes lost" }, String(Math.round(minutes))))))),
        h("p", {}, `Checking is worth your time only if it loses less than ${Math.round(Math.min(w.approveAll, w.sendBackAll))} minutes, the better of the two lines without it. `,
          w.you === null ? "Your own line appears after a practice round."
            : m.faulty < 8 ? `Your line rests on only ${m.faulty} planted mistakes, so it can still move a lot.`
              : cheapest[0] === "Send everything back" ? "At these figures the agent isn't worth using for this work until it makes fewer mistakes."
                : cheapest[0] === "Approve everything" ? "At these figures your checking costs more than the mistakes do." : "Your checking does."),
        ...(needs.length ? [h("ul", {}, needs)] : []));
    };
    const field = (name, text) => {
      const problem = h("p", { class: "hint", id: `cost-${name}-hint` });
      return h("div", {}, h("label", { for: `cost-${name}` }, text), h("input", { id: `cost-${name}`, type: "number", min: "1", max: "10000", step: "any", inputmode: "decimal", value: String(record.costs[name]), "aria-describedby": `cost-${name}-hint`, oninput: (event) => {
        const ok = record.setCost(name, event.target.valueAsNumber);
        problem.textContent = ok ? "" : "Enter a number from 1 to 10,000.";
        if (ok) show();
      } }), problem);
    };
    show();
    return h("div", {}, h("h2", {}, "What a wrong decision costs you"),
      h("p", {}, "The two ways to be wrong rarely cost the same. The figures below come from the simulation and nobody measured them, so put in your own. They are for ordinary mistakes, which cost rework. Serious mistakes and steps that can't be undone have no price here. They always get the line-by-line check."),
      h("div", { class: "costs" }, field("missed", "Minutes to repair a mistake you approved"), field("returned", "Minutes lost when good work goes back"), field("oneIn", "In real work, one card in how many is wrong?")),
      results);
  };

  const gates = () => {
    const advice = record.advice();
    return h("div", {},
      h("h2", { id: "gates-title", tabindex: "-1" }, "How much checking you want"),
      h("p", {}, "The risk of each card sets the least: one click for low risk, one question for medium, line by line for high. You can ask for more on any kind of change. You can't ask for less."),
      h("table", { class: "stack" },
        h("thead", {}, h("tr", {}, ["Kind of change", "Suggested", "Why", "Your setting"].map((text) => h("th", { scope: "col" }, text)))),
        h("tbody", {}, Object.entries(KINDS).map(([kind, { label }]) => h("tr", {},
          h("th", { scope: "row" }, label), h("td", { "data-l": "Suggested" }, SETTINGS[advice[kind].setting]), h("td", { "data-l": "Why" }, advice[kind].why),
          h("td", { "data-l": "Your setting" }, h("select", { class: "small", id: `gate-${kind}`, "aria-label": `Checking for ${label.toLowerCase()}`, onchange: (event) => {
            record.setGate(kind, event.target.value);
            announce(`${label}: ${SETTINGS[record.gates[kind]]}.`);
          } }, Object.entries(SETTINGS).map(([id, name]) => h("option", { value: id, selected: record.gates[kind] === id }, name)))))))),
      h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => {
        for (const [kind, s] of Object.entries(advice)) record.setGate(kind, s.setting);
        draw();
        $("gates-title").focus();
        announce("Your settings now match the suggestions.");
      } }, "Use all suggestions")),
      h("dl", {}, Object.values(GATES).flatMap((gate) => [h("dt", {}, h("b", {}, gate.name)), h("dd", {}, gate.detail)])));
  };

  function draw() {
    const m = record.baseline();
    const reading = verdict(m);
    const parts = [];
    if (!record.answers.length) {
      parts.push(h("p", {}, "There's nothing here yet. Ten practice cards give a first picture."), h("p", {}, h("a", { class: "button main", href: "#practice" }, "Try 10 practice cards")));
    } else {
      parts.push(h("p", { class: "words" }, `${reading.headline}. ${reading.text}`));
      if (m.seen) {
        parts.push(h("div", { class: "figures" },
          h("div", { class: "figure" }, h("b", {}, `${m.caught} of ${m.faulty}`), h("span", {}, "planted mistakes caught with one click")),
          h("div", { class: "figure" }, h("b", {}, `${m.blocked} of ${m.good}`), h("span", {}, "good cards sent back")),
          ...(m.confidence === null || Number.isNaN(m.confidence) ? [] : [h("div", { class: "figure" }, h("b", {}, percent(m.accuracy)), h("span", {}, `right, while you felt ${percent(m.confidence)} sure`))])));
      }
      if (m.faulty) parts.push(...range(m));
      parts.push(helped(), felt());
    }
    parts.push(costs(), gates(),
      h("div", { class: "panel" }, h("h2", {}, "Spot checks in real work"),
        h("p", {}, "Airport X-ray machines sometimes show screeners a planted image to keep them alert. This borrows the idea: now and then a faulty copy of a card appears before the real one. You're told straight after you decide, and a planted card can never run."),
        h("label", { class: "tick" }, h("input", { type: "checkbox", id: "spot", checked: record.spotChecks, onchange: (event) => record.setSpotChecks(event.target.checked) }), "Plant a mistake in my queue now and then")),
      h("details", {}, h("summary", {}, "The measures behind this"),
        h("p", {}, `Sensitivity (d′): ${m.seen ? m.sensitivity.toFixed(2) : "none yet"}. Zero means good and faulty cards are treated alike. Lean (c): ${m.seen ? m.lean.toFixed(2) : "none yet"}. Above zero leans towards approving. Brier score: ${m.brier === null || Number.isNaN(m.brier) ? "none yet" : m.brier.toFixed(3)}. Lower means your confidence fits your accuracy. The likely range is a 95% Wilson interval.`)),
      h("h2", {}, "Your data"), h("p", {}, "This record stays in your browser. It goes to your model provider only if you ask the coach about it. It never goes to a partner site."),
      h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: () => saveFile("countersign-record.json", { answers: record.answers, settings: record.gates, costs: record.costs }) }, "Save a copy"),
        h("button", { class: "button back", type: "button", onclick: async () => {
          const yes = await askInDialog({ heading: "Delete your record?", body: [h("p", {}, "Your answers and settings are removed from this browser. This can't be undone.")], refuse: { label: "Keep it", value: false }, options: [{ label: "Delete it", value: true, look: "back" }] });
          if (!yes) return;
          record.clear();
          draw();
          $("record-title").focus();
        } }, "Delete my record")));
    box.replaceChildren(...parts.filter(Boolean));
  }

  return draw;
}
