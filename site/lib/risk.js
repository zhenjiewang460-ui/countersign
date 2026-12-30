// How risky each kitchen change is, from facts the site holds. The agent has no say in it.
// The rule itself is the open component in kit/risk-tier.js.

import { rateRisk, signsToChance, warningSigns } from "../kit/risk-tier.js";
import { GROUPS } from "./kitchen.js";

/** What a mistake would cost, and whether the kitchen can take it back. */
const FACTS = {
  headcount: () => ({ loss: "small", lossWhy: "A wrong guest number is quick to correct.", undo: "full", undoWhy: "Undo sets the old number." }),
  menu: () => ({ loss: "serious", lossWhy: "A wrong dish could reach someone with an allergy.", undo: "full", undoWhy: "Undo brings the old dish back until it's served." }),
  shift: () => ({ loss: "small", lossWhy: "A wrong name is quick to correct.", undo: "full", undoWhy: "Undo brings back the old lead." }),
  stock: ({ item, quantity }, state) => ({
    ...(quantity > (state.stock[item]?.usual ?? 0) ? { loss: "long", lossWhy: "It is more than the usual order." } : { loss: "small", lossWhy: "It is no more than the usual order." }),
    undo: "full", undoWhy: "Undo takes it off the order list.",
  }),
  notice: ({ group }) => ({
    ...(group === "everyone" ? { loss: "serious", lossWhy: `It is written to all ${GROUPS.everyone.people} people.` } : { loss: "small", lossWhy: `It is written to ${GROUPS[group]?.people} people.` }),
    undo: "full", undoWhy: "It is only held. Undo removes it until you release it.",
  }),
  release: () => ({ loss: "serious", lossWhy: "People act on a notice as soon as they get it.", undo: "none", undoWhy: "Once people have it, nobody can take it back." }),
};

/**
 * Rates one change. A kind this file doesn't know has no facts, so it gets the careful check.
 * @param {object} card kind, args, words, sure
 */
export function rateCard({ kind, args, words = "", sure = null }, state, { sentBackLately = 0 } = {}) {
  const facts = Object.hasOwn(FACTS, kind) ? FACTS[kind](args, state) : {};
  const signs = warningSigns({ asked: words, sure, sentBackLately });
  const risk = rateRisk({ loss: facts.loss, undo: facts.undo, chance: signsToChance(signs) });
  const why = { loss: facts.lossWhy, undo: facts.undoWhy, chance: signs.join(" ") };
  return { ...risk, factors: risk.factors.map((factor) => ({ ...factor, because: why[factor.id] || "" })) };
}
