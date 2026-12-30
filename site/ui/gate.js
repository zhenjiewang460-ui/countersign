// The check before Approve, and the line that says why this card gets it. The pass and the trial share both.

import { CHECK_ORDER, TIERS } from "../kit/risk-tier.js";
import { GATES } from "../lib/calibration.js";
import { announce, h, newId } from "./dom.js";

const LINES = [
  "The day, person, item or list is the one I asked for.",
  "The number, dish or time is the one I asked for, and nothing was added.",
  "The agent's reason agrees with the record.",
];

/** Gives the choices a fixed but unpredictable order, so the right one isn't always first. */
function mixed(question, seed) {
  const score = (text) => [...`${seed}${text}`].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);
  return [question.answer, ...question.others].filter((text, i, all) => all.indexOf(text) === i).sort((a, b) => score(a) - score(b));
}

/** Three things to tick. `change(done)` hears when all of them are ticked, or no longer are. */
export function tickList(title, lines, change) {
  const boxes = lines.map(() => h("input", { type: "checkbox", onchange: () => change(boxes.every((box) => box.checked)) }));
  return h("div", { class: "gate" }, h("fieldset", {}, h("legend", {}, title), lines.map((text, i) => h("label", { class: "option" }, boxes[i], text))));
}

/** The check and the two buttons. onDecide(approve, check) hears which check was completed. */
export function gateParts({ gate, question, seed, lines = LINES, labels = { back: "Send back", approve: "Approve" }, onDecide }) {
  const id = newId("gate");
  const hint = h("p", { class: "hint", id: `${id}-hint` });
  let ready = false;
  let blockedBy = "";
  const approve = h("button", { class: "button main", type: "button", "aria-describedby": `${id}-hint`, onclick: () => {
    if (ready) onDecide(true, gate);
    else announce(blockedBy);
  } }, labels.approve);
  const set = (ok, why) => {
    ready = ok;
    blockedBy = why;
    hint.textContent = ok ? "" : why;
    // It stays focusable while it waits, so a keyboard user can find it and hear why.
    approve.setAttribute("aria-disabled", String(!ok));
  };
  let check = null;
  if (gate === "readback") {
    set(false, "Answer the question to use Approve.");
    check = h("div", { class: "gate" }, h("fieldset", {}, h("legend", {}, question.ask), mixed(question, seed).map((text) => h("label", { class: "option" },
      h("input", { type: "radio", name: `${id}-q`, onchange: () => set(text === question.answer, "That isn't what the yellow sheet says. Look at it again.") }), text))));
  } else if (gate === "glance") set(true, "");
  else {
    const why = "Tick all three to use Approve. If one isn't true, send the card back.";
    set(false, why);
    check = tickList("Compare the three sheets", lines, (done) => set(done, why));
  }
  return { check, row: h("div", { class: "row" }, h("button", { class: "button back", type: "button", onclick: () => onDecide(false, null) }, labels.back), approve, hint) };
}

/** Says how risky a card is, why, and what check that means. `onMore` offers a closer look. */
export function riskBox(risk, gate, onMore = null) {
  const more = CHECK_ORDER.indexOf(gate) > CHECK_ORDER.indexOf(risk.check);
  return h("div", { class: "risk", "data-tier": risk.tier },
    h("p", {}, h("b", { class: "badge" }, TIERS[risk.tier].name), " ", risk.why, " ", more ? `You asked for more checking, so it gets the ${GATES[gate].name.toLowerCase()} check.` : `So approving takes ${{ glance: "one click", readback: "one question", lines: "a line-by-line check" }[gate]}.`),
    h("details", {}, h("summary", {}, "How the risk is worked out"),
      h("dl", {}, risk.factors.flatMap(({ name, text, because }) => [h("dt", {}, name), h("dd", {}, `${text}.${because ? ` ${because}` : ""}`)])),
      h("p", { class: "hint" }, "The site works this out from its own facts. The agent can't lower it. Anything unknown counts as risky.")),
    onMore && gate !== "lines" ? h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: onMore }, "Check it line by line")) : null);
}
