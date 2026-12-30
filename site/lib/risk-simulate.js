// A computer simulation of checking by risk, not a study of people. Its design, its rivals and what counts as
// failure were written down in docs/RISK_PLAN.md before it was first run.
//
// It meets the same made-up reviewers, queues and luck as simulate.js. The risk of each card comes from a
// separate seed, so the older results stay exactly as they were. Low-risk effort and high-risk misses are
// reported side by side and never averaged.

import { TIERS } from "../kit/risk-tier.js";
import { seeded } from "./drill.js";
import { ASSUMPTIONS, meet, overallGate, same, wordCheckFinds, work } from "./simulate.js";

export const RISK_ASSUMPTIONS = Object.freeze({
  // Share of cards that are truly high and low risk. The rest are medium.
  shareHigh: 0.2,
  shareLow: 0.5,
  // Share of cards with a missing fact. The rule rates those high.
  missing: 0.1,
  // Share of high and medium cards wrongly rated low, and of low and medium cards wrongly rated one level up.
  tooLow: 0.05,
  tooHigh: 0.1,
  // How often high-risk cards hold a mistake, compared with the rest.
  highMistakes: 1,
  riskSeed: 20261229,
});

export const RISK_POLICIES = {
  risk: "Checking by risk (this site)",
  linesWords: "Line by line for everything",
  overallWords: "One setting from your overall record",
  shipped: "A setting for each kind of change (version 1.1)",
  readbackWords: "One question for everything",
  words: "One click for everything",
  riskShuffled: "The same checks, dealt at random",
  riskPerfect: "Checking by risk, if every card were rated correctly",
};

/** Every rival must be beaten on both measures. The controls explain the result and don't decide it. */
export const RIVALS = ["linesWords", "overallWords", "shipped", "readbackWords", "words"];

const UP = { low: "medium", medium: "high" };

/** Gives each card a true risk and the risk the rule would see, without touching the reviewer's own luck. */
function rate(rng, item, a) {
  const [where, gap, slip, extra] = [rng.next(), rng.next(), rng.next(), rng.next()];
  const truth = where < a.shareHigh ? "high" : where < a.shareHigh + a.shareLow ? "low" : "medium";
  let { fault } = item;
  if (truth === "high" && a.highMistakes > 1 && !fault) fault = extra < (a.mistakeRate * (a.highMistakes - 1)) / (1 - a.mistakeRate);
  if (truth === "high" && a.highMistakes < 1 && fault) fault = extra < a.highMistakes;
  let seen = truth;
  if (gap < a.missing) seen = "high";
  else if (truth !== "low" && slip < a.tooLow) seen = "low";
  else if (truth !== "high" && slip > 1 - a.tooHigh) seen = UP[truth];
  return { ...item, fault, truth, seen };
}

const blank = () => ({ cards: 0, faults: 0, missed: 0, blocked: 0, seconds: 0 });
const LEVELS = ["low", "medium", "high"];
const round = (x, places = 1) => Math.round(x * 10 ** places) / 10 ** places;

/** Runs the comparison. The same settings always give the same result. */
export function simulateRisk(changes = {}) {
  const a = { ...ASSUMPTIONS, ...RISK_ASSUMPTIONS, ...changes };
  const words = wordCheckFinds();
  const ids = Object.keys(RISK_POLICIES);
  const totals = Object.fromEntries(ids.map((id) => [id, Object.fromEntries(LEVELS.map((level) => [level, blank()]))]));
  const gaps = Object.fromEntries(ids.map((id) => [id, { low: [], high: [] }]));
  const seen = Object.fromEntries(LEVELS.map((truth) => [truth, { low: 0, medium: 0, high: 0 }]));
  // Minutes on ordinary cards: checking, repairing approved mistakes, and redoing good work that went back.
  const minutes = (t) => t.seconds / 60 + t.missed * a.repair + t.blocked * a.redo;
  for (let i = 0; i < a.reviewers; i += 1) {
    const { reviewer, m, chosen, queue: plain } = meet(i, a);
    const rng = seeded(a.riskSeed + i * 104729);
    const queue = plain.map((item, n) => ({ ...rate(rng, item, a), n }));
    for (const item of queue) seen[item.truth][item.seen] += 1;
    const checks = queue.map((item) => TIERS[item.seen].check);
    const dealt = rng.shuffle(checks);
    const gates = {
      risk: (item) => checks[item.n], riskShuffled: (item) => dealt[item.n], riskPerfect: (item) => TIERS[item.truth].check,
      linesWords: same("lines"), readbackWords: same("readback"), words: same("glance"), overallWords: same(overallGate(m)), shipped: chosen,
    };
    const mine = {};
    for (const id of ids) {
      const t = Object.fromEntries(LEVELS.map((level) => [level, blank()]));
      work({ reviewer, gates: gates[id], words }, queue, a, (item, sentBack, seconds) => {
        const at = t[item.truth];
        at.cards += 1;
        at.seconds += seconds;
        if (item.fault) at.faults += 1;
        if (item.fault && !sentBack) at.missed += 1;
        if (!item.fault && sentBack) at.blocked += 1;
      });
      for (const level of LEVELS) for (const key of Object.keys(t.low)) totals[id][level][key] += t[level][key];
      mine[id] = t;
    }
    for (const id of ids) {
      gaps[id].low.push(minutes(mine.risk.low) - minutes(mine[id].low));
      gaps[id].high.push(mine.risk.high.missed - mine[id].high.missed);
    }
  }
  const cards = totals.risk;
  /** The mean difference for each reviewer with its 95% range, turned into the unit of the measure. */
  const gap = (list, unit) => {
    const mean = list.reduce((sum, x) => sum + x, 0) / list.length;
    const spread = Math.sqrt(list.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (list.length - 1) / list.length);
    return [mean, mean - 1.96 * spread, mean + 1.96 * spread].map((x) => round((x * a.reviewers * 100) / unit));
  };
  return {
    policies: Object.fromEntries(ids.map((id) => {
      const { low, medium, high } = totals[id];
      return [id, {
        lowMinutes: round((minutes(low) * 100) / low.cards), lowChecking: round((low.seconds / 60) * 100 / low.cards), lowMissed: round((low.missed * 100) / low.faults), lowBlocked: round((low.blocked * 100) / (low.cards - low.faults)),
        mediumMissed: round((medium.missed * 100) / medium.faults), mediumMinutes: round((minutes(medium) * 100) / medium.cards),
        highMissed: round((high.missed * 100) / high.faults), highChecking: round((high.seconds / 60) * 100 / high.cards), highBlocked: round((high.blocked * 100) / (high.cards - high.faults)),
        queueMinutes: round((low.seconds + medium.seconds + high.seconds) / 60 / a.reviewers),
      }];
    })),
    against: Object.fromEntries(ids.filter((id) => id !== "risk").map((id) => {
      const ours = totals.risk.low;
      const theirs = totals[id].low;
      const [low, high] = [gap(gaps[id].low, cards.low.cards), gap(gaps[id].high, cards.high.faults)];
      // The exact sums decide, not the rounded ones shown.
      const lowFails = minutes(ours) >= minutes(theirs);
      const highFails = totals.risk.high.missed > totals[id].high.missed;
      const saved = (theirs.seconds - ours.seconds) / 60 + (theirs.blocked - ours.blocked) * a.redo;
      const more = ours.missed - theirs.missed;
      return [id, {
        low, high, lowFails, highFails, fails: lowFails || highFails,
        // Checking by risk is cheaper on low-risk cards when a mistake takes less, or more, than this many
        // minutes to put right. Null: no such point.
        reworkBelow: more > 0 && saved > 0 ? round(saved / more) : null,
        reworkAbove: more < 0 && saved < 0 ? round(saved / more) : null,
      }];
    })),
    seen: Object.fromEntries(LEVELS.map((truth) => [truth, Object.fromEntries(LEVELS.map((level) => [level, round((seen[truth][level] * 100) / LEVELS.reduce((sum, l) => sum + seen[truth][l], 0))]))])),
    counts: { cards: Object.fromEntries(LEVELS.map((l) => [l, cards[l].cards])), mistakes: Object.fromEntries(LEVELS.map((l) => [l, cards[l].faults])) },
    fails: RIVALS.some((id) => totals.risk.high.missed > totals[id].high.missed || minutes(totals.risk.low) >= minutes(totals[id].low)),
  };
}

/** The largest whole percentage of cards rated too low at which no more high-risk mistakes get through. */
export function ratingLimits({ reviewers = 1000 } = {}) {
  const runs = new Map();
  const at = (percent) => {
    if (!runs.has(percent)) runs.set(percent, simulateRisk({ reviewers, tooLow: percent / 100 }).against);
    return runs.get(percent);
  };
  return Object.fromEntries(RIVALS.map((id) => {
    if (at(0)[id].highFails) return [id, null];
    let [holds, fails] = [0, 101];
    while (fails - holds > 1) {
      const middle = (holds + fails) >> 1;
      if (at(middle)[id].highFails) fails = middle;
      else holds = middle;
    }
    return [id, holds];
  }));
}

/** The cases named in the plan, in its order. */
export function sweepRisk({ reviewers = 1000 } = {}) {
  const cases = [
    ["Main case", {}],
    ...[2, 5, 10, 60].map((repair) => [`An ordinary mistake takes ${repair} minutes to repair`, { repair }]),
    ...[0, 0.02, 0.1, 0.2, 0.4].map((tooLow) => [`${tooLow * 100}% of cards rated too low`, { tooLow }]),
    ["5% of cards are high risk", { shareHigh: 0.05, shareLow: 0.65 }],
    ["40% of cards are high risk", { shareHigh: 0.4, shareLow: 0.4 }],
    ["No facts missing", { missing: 0 }],
    ["Facts missing on 30% of cards", { missing: 0.3 }],
    ["High-risk mistakes half as common", { highMistakes: 0.5 }],
    ["High-risk mistakes twice as common", { highMistakes: 2 }],
    ["Mistakes in 2% of work", { mistakeRate: 0.02 }],
    ["Mistakes in 30% of work", { mistakeRate: 0.3 }],
    ["Checks don't help at all", { missLeft: { glance: 1, readback: 1, lines: 1 } }],
    ["Checks help half as much", { missLeft: { glance: 1, readback: 0.8, lines: 0.68 } }],
    ["No tiring", { tiring: 0 }],
    ["Tiring three times faster", { tiring: 1.05 }],
    ["The word check finds nothing", { finds: 0 }],
  ];
  return cases.map(([name, changes]) => ({ name, ...simulateRisk({ ...changes, reviewers }) }));
}
