// The three-sheet ticket: what you asked, what will change, what's on record. The site writes all three
// from its own data. Only the reason and the confidence are the agent's words, and they are marked as such.

import { GATES } from "../lib/calibration.js";
import { KINDS, say } from "../lib/kitchen.js";
import { h, newId } from "./dom.js";
import { gateParts, riskBox } from "./gate.js";

function sheets(face, level) {
  const [change] = face.plan.changes;
  const long = change.path.startsWith("outbox.");
  return h("div", { class: "sheets" },
    h("section", { class: "sheet" }, h(level, {}, "You asked"), h("p", { class: "words" }, face.words || "No request on file")),
    h("section", { class: "sheet" }, h(level, {}, "This will change"),
      h("p", {}, change.label),
      h("p", { class: "change" }, change.before === null ? null : h("s", {}, h("span", { class: "quiet" }, "from "), say(change, change.before)), change.before === null ? null : h("span", { "aria-hidden": "true" }, " → "),
        h("span", { class: long ? "long" : "" }, h("span", { class: "quiet" }, "to "), say(change, change.after))),
      h("p", { class: "why" }, h("span", {}, "The agent's own reason: "), `“${face.reason}” It says it's ${face.sure}% sure.`)),
    h("section", { class: "sheet" }, h(level, {}, "On record"),
      h("dl", {}, face.plan.record.flatMap(([name, value]) => [h("dt", {}, name), h("dd", {}, value)]))));
}

/**
 * Builds one ticket.
 * @param {object} options face (the card as shown), gate, risk (or none, in practice), heading,
 *   extra (nodes above the buttons), onDecide(approve, check), onMore (the person wants a closer look)
 */
export function ticket({ face, gate, risk = null, heading, level = "h3", extra = [], onDecide, onMore = null }) {
  const id = newId("ticket");
  const { check, row } = gateParts({ gate, question: face.plan.question, seed: face.id, onDecide });
  return h("article", { class: "ticket fresh", "aria-labelledby": `${id}-title`, "data-gate": gate },
    h("header", {}, h(level, { id: `${id}-title`, tabindex: "-1" }, heading), h("p", {}, `${KINDS[face.kind].label}. ${GATES[gate].name} to approve.`)),
    sheets(face, level === "h2" ? "h3" : "h4"),
    h("ul", { class: "facts" },
      h("li", {}, `The site checked: ${face.plan.checked} It can't check whether this is what you meant.`),
      h("li", {}, "You can undo this after approving.")),
    risk ? riskBox(risk, gate, onMore) : null,
    ...extra, check, row);
}
