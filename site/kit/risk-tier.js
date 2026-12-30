// risk-tier: decides how carefully a person must check something an agent wants to do.
//
// Risk comes from three facts: what a mistake costs, whether it can be undone, and how likely it is. The rule
// is short, so you can show it to the person. Anything unknown counts against the task. One file, no
// dependencies, no network calls, Apache 2.0 licence. It runs in a browser or in Node.
//
//   import { rateRisk, warningSigns, signsToChance } from "https://<your copy>/kit/risk-tier.js";
//   const signs = warningSigns({ asked: "Send the report, but not the budget.", sure: 95 });
//   rateRisk({ loss: "serious", undo: "none", chance: signsToChance(signs) });
//   // { tier: "high", check: "lines", why: "It can't be undone.", factors: [...] }
//
// Set the facts yourself. Never let the agent whose work is being checked say what its risk is.

export const TIERS = {
  low: { name: "Low risk", check: "glance" },
  medium: { name: "Medium risk", check: "readback" },
  high: { name: "High risk", check: "lines" },
};

/** Lightest first. */
export const CHECK_ORDER = ["glance", "readback", "lines"];

/** Each factor from best to worst, in words a person can judge. */
export const FACTORS = {
  loss: { name: "What a mistake costs", levels: { small: "Little rework", long: "Long rework", serious: "More than rework can fix" } },
  undo: { name: "Can it be undone?", levels: { full: "Yes, fully", partly: "Only partly", none: "No" } },
  chance: { name: "Signs of a mistake", levels: { none: "None found", some: "One sign", many: "Two or more signs" } },
};

const known = (factor, level) => typeof level === "string" && Object.hasOwn(FACTORS[factor].levels, level);

/** Rates one task. Missing or misspelt facts are treated as unknown, which never makes the check lighter. */
export function rateRisk(facts) {
  const { loss, undo, chance } = facts || {};
  const factors = Object.entries(FACTORS).map(([id, { name, levels }]) => ({ id, name, level: known(id, facts?.[id]) ? facts[id] : "unknown", text: known(id, facts?.[id]) ? levels[facts[id]] : "Not known" }));
  const result = (tier, why) => ({ tier, check: TIERS[tier].check, why, factors });
  if (undo === "none") return result("high", "It can't be undone.");
  if (!known("undo", undo)) return result("high", "Nobody has said whether it can be undone, so it gets the careful check.");
  if (!known("loss", loss)) return result("high", "Nobody has said what a mistake costs, so it gets the careful check.");
  if (loss === "serious") {
    if (undo === "full" && chance === "none") return result("medium", "A mistake would be serious, but this can be fully undone and shows no warning sign.");
    return result("high", undo === "partly" ? "A mistake would be serious and could be undone only partly." : "A mistake would be serious, and there are signs of one.");
  }
  const reasons = [
    ...(loss === "long" ? ["putting a mistake right takes long"] : []),
    ...(undo === "partly" ? ["it can be undone only partly"] : []),
    ...(chance === "some" ? ["there is a warning sign"] : chance === "none" ? [] : [known("chance", chance) ? "there are several warning signs" : "nobody has said how likely a mistake is"]),
  ];
  const worries = reasons.length + (chance === "some" || chance === "none" ? 0 : 1);
  if (!worries) return result("low", "A mistake costs little, it can be fully undone, and there's no warning sign.");
  const [first, ...rest] = reasons;
  const text = `${first.charAt(0).toUpperCase()}${first.slice(1)}${rest.length > 1 ? `, ${rest.slice(0, -1).join(", ")}` : ""}${rest.length ? ` and ${rest.at(-1)}` : ""}.`;
  return result(worries >= 3 ? "high" : "medium", text);
}

/** The more careful of two checks. A name it doesn't know counts as the most careful one. */
export function atLeast(a, b) {
  const rank = (check) => (CHECK_ORDER.includes(check) ? CHECK_ORDER.indexOf(check) : CHECK_ORDER.length - 1);
  return CHECK_ORDER[Math.max(rank(a), rank(b))];
}

const SEVERAL = /\b(and|also|then|plus)\b|;/i;
const CONDITION = /\b(no|not|don't|without|except|unless|only|if|until|instead|but)\b/i;

/**
 * Signs that a mistake is more likely than usual. They can only add checking, so a false alarm costs a
 * little time. `sure` is the agent's own confidence: a low one is a sign, and a high one proves nothing.
 */
export function warningSigns({ asked = "", sure = null, sentBackLately = 0 } = {}) {
  return [
    ...(SEVERAL.test(asked) ? ["The request asks for several things."] : []),
    ...(CONDITION.test(asked) ? ["The request sets a condition."] : []),
    ...(sentBackLately > 0 ? ["You sent back this kind of change lately."] : []),
    ...(typeof sure === "number" && sure < 80 ? [`The agent itself says it's only ${sure}% sure.`] : []),
  ];
}

export const signsToChance = (signs) => ["none", "some"][signs.length] || "many";
