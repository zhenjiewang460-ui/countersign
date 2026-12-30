// A computer simulation of reviewers, not a study of people.
//
// It asks: if a person's attention is limited, what is the best way to spend it? Simulated reviewers do a
// practice round, get the same suggestions the product would give, and then work through one queue under
// twelve policies. Several are strong, simpler rivals to this product's idea, and one is out of reach in real
// life. Every number about how people behave is an assumption listed in ASSUMPTIONS. Change them and run it
// again. How much the word check finds is not assumed: it is measured on this product's own practice cards.

import { DEFAULT_GATE, ENOUGH, measure, suggest } from "./calibration.js";
import { compareTexts } from "./compare.js";
import { makeCard, makeRound, seeded } from "./drill.js";
import { KINDS, tell } from "./kitchen.js";

export const ASSUMPTIONS = Object.freeze({
  // How much of the original chance of missing a mistake is left under each gate. 1 would mean no help at all.
  missLeft: { glance: 1, readback: 0.6, lines: 0.35 },
  // Seconds a card takes under each gate, and to read one objection from the word check.
  seconds: { glance: 6, readback: 11, lines: 19, objection: 8 },
  // Each ten minutes of work multiplies the chance of a miss by one plus this.
  tiring: 0.35,
  // People who know that something or someone else is checking too miss more. The chance is multiplied by this.
  leaning: 1.2,
  // Chance of going back to the card when the word check objects.
  heeds: 0.8,
  // Share of the word check's measured finds that it makes in real work.
  finds: 1,
  // Chance of a mistake in real work.
  mistakeRate: 0.1,
  // Minutes to repair an approved mistake, and minutes lost when good work goes back.
  repair: 30,
  redo: 2,
  queue: 60,
  practiceRounds: 2,
  reviewers: 2000,
  seed: 20270111,
});

export const POLICIES = {
  glance: "One click for everything",
  readback: "One question for everything",
  lines: "Line by line for everything",
  overall: "One setting from your overall record",
  countersign: "Suggested checks by kind of change",
  shuffled: "The same checks, dealt at random",
  best: "The same checks, placed with perfect knowledge",
  pair: "Two people, one click each",
  words: "One click, then the word check",
  overallWords: "One setting from your record, then the word check",
  shipped: "Suggested checks, then the word check",
  linesWords: "Line by line, then the word check",
};

const KIND_LIST = Object.keys(KINDS);
const GATE_ORDER = ["lines", "readback", "glance"];
export const same = (gate) => Object.fromEntries(KIND_LIST.map((kind) => [kind, gate]));

/** How often the word check objects to practice cards of each kind, with and without a planted mistake. */
export function wordCheckFinds({ cards = 400, seed = 11 } = {}) {
  const rng = seeded(seed);
  const share = (kind, faulty) => {
    let hits = 0;
    for (let i = 0; i < cards; i += 1) {
      const card = makeCard(rng, { kind, faulty });
      if (compareTexts(card.words, tell(card.plan.changes[0])).problems.length) hits += 1;
    }
    return hits / cards;
  };
  return Object.fromEntries(KIND_LIST.map((kind) => [kind, { faulty: share(kind, true), good: share(kind, false) }]));
}

/** A made-up reviewer: a general level, plus kinds of change they are blind to or good at. */
function makeReviewer(rng) {
  const level = 0.1 + 0.5 * rng.next();
  const miss = Object.fromEntries(KIND_LIST.map((kind) => [kind, Math.min(0.95, Math.max(0.03, level + (rng.next() - 0.5) * 0.7))]));
  return { miss, block: 0.02 + 0.13 * rng.next() };
}

/** One person's decision. `u` is the luck of this card. True means it is sent back. */
function review(u, reviewer, { kind, fault }, gate, seconds, a, leaning = 1) {
  if (!fault) return u < reviewer.block;
  const tired = 1 + a.tiring * (seconds / 600);
  return u >= Math.min(0.98, reviewer.miss[kind] * a.missLeft[gate] * tired * leaning);
}

function practise(rng, reviewer, a) {
  const answers = [];
  const met = {};
  for (let round = 0; round < a.practiceRounds; round += 1) {
    for (const card of makeRound(Math.floor(rng.next() * 2 ** 31), { met })) {
      if (card.fault) met[card.kind] = (met[card.kind] || 0) + 1;
      answers.push({ kind: card.kind, fault: card.fault, sure: 0.75, sentBack: review(rng.next(), reviewer, card, "glance", 0, a) });
    }
  }
  return measure(answers);
}

/**
 * Works through a queue. `gates` names a check for each kind of change, or is a function that picks one for
 * each card. `each` hears about every card: whether it was sent back and the seconds it took.
 */
export function work({ reviewer, partner = null, gates, words = null }, queue, a, each = () => {}) {
  const leaning = partner || words ? a.leaning : 1;
  let seconds = 0;
  let missed = 0;
  let blocked = 0;
  for (const item of queue) {
    const before = seconds;
    const gate = typeof gates === "function" ? gates(item) : gates[item.kind];
    let sentBack = review(item.luck[0], reviewer, item, gate, seconds, a, leaning);
    if (partner && !sentBack) sentBack = review(item.luck[1], partner, item, gate, seconds, a, leaning);
    seconds += a.seconds[gate];
    if (words && !sentBack && item.luck[2] < (item.fault ? words[item.kind].faulty * a.finds : words[item.kind].good)) {
      seconds += a.seconds.objection;
      sentBack = item.luck[3] < a.heeds;
    }
    if (item.fault && !sentBack) missed += 1;
    if (!item.fault && sentBack) blocked += 1;
    each(item, sentBack, seconds - before);
  }
  // Two people both spend the time.
  return { missed, blocked, seconds: partner ? seconds * 2 : seconds };
}

/** The simplest use of the practice record: one gate for every kind, by the same rules. */
export function overallGate(m) {
  const rate = (m.caught + 1) / (m.faulty + 2);
  if (m.faulty < ENOUGH) return DEFAULT_GATE;
  if (rate < 0.6) return "lines";
  return rate >= 0.85 && m.catchRange[0] >= 0.5 ? "glance" : DEFAULT_GATE;
}

/** One made-up reviewer: who they are, what practice showed, and their queue. Every comparison meets the same ones. */
export function meet(i, a) {
  const rng = seeded(a.seed + i * 7919);
  const reviewer = makeReviewer(rng);
  const partner = makeReviewer(rng);
  const m = practise(rng, reviewer, a);
  const advice = suggest(m);
  // Every policy meets the same queue and the same luck, so only the policy differs.
  const queue = Array.from({ length: a.queue }, () => ({ kind: rng.pick(KIND_LIST), fault: rng.next() < a.mistakeRate, luck: [rng.next(), rng.next(), rng.next(), rng.next()] }));
  return { rng, reviewer, partner, m, queue, chosen: Object.fromEntries(KIND_LIST.map((kind) => [kind, advice[kind].gate])) };
}

/** Runs the whole comparison. The same settings always give the same result. */
export function simulate(changes = {}) {
  const a = { ...ASSUMPTIONS, ...changes };
  const words = wordCheckFinds();
  const ids = Object.keys(POLICIES);
  const totals = Object.fromEntries(ids.map((id) => [id, { missed: 0, blocked: 0, seconds: 0 }]));
  const placed = { countersign: [], best: [] };
  const gateCounts = { glance: 0, readback: 0, lines: 0 };
  let mistakes = 0;
  for (let i = 0; i < a.reviewers; i += 1) {
    const { rng, reviewer, partner, m, queue, chosen } = meet(i, a);
    mistakes += queue.filter((item) => item.fault).length;
    for (const gate of Object.values(chosen)) gateCounts[gate] += 1;
    const dealt = rng.shuffle(Object.values(chosen));
    // The most careful gate goes to the kind this reviewer really misses most. Nobody could know that.
    const byGate = Object.values(chosen).sort((x, y) => GATE_ORDER.indexOf(x) - GATE_ORDER.indexOf(y));
    const byNeed = [...KIND_LIST].sort((x, y) => reviewer.miss[y] - reviewer.miss[x]);
    const plans = {
      glance: { gates: same("glance") }, readback: { gates: same("readback") }, lines: { gates: same("lines") },
      words: { gates: same("glance"), words }, linesWords: { gates: same("lines"), words }, pair: { gates: same("glance"), partner },
      overall: { gates: same(overallGate(m)) }, overallWords: { gates: same(overallGate(m)), words },
      shuffled: { gates: Object.fromEntries(KIND_LIST.map((kind, k) => [kind, dealt[k]])) },
      countersign: { gates: chosen },
      best: { gates: Object.fromEntries(byNeed.map((kind, k) => [kind, byGate[k]])) },
      shipped: { gates: chosen, words },
    };
    const mine = {};
    for (const id of ids) {
      mine[id] = work({ reviewer, ...plans[id] }, queue, a);
      for (const key of ["missed", "blocked", "seconds"]) totals[id][key] += mine[id][key];
    }
    for (const id of ["countersign", "best"]) placed[id].push(mine.shuffled.missed - mine[id].missed);
  }
  const per100 = 100 / mistakes;
  const saved = (list) => {
    const mean = list.reduce((sum, x) => sum + x, 0) / list.length;
    const spread = Math.sqrt(list.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (list.length - 1) / list.length);
    const of = (x) => round(x * a.reviewers * per100);
    return { saved: of(mean), low: of(mean - 1.96 * spread), high: of(mean + 1.96 * spread) };
  };
  return {
    policies: Object.fromEntries(Object.entries(totals).map(([id, t]) => {
      const minutes = t.seconds / 60 / a.reviewers;
      return [id, {
        missedPer100: round(t.missed * per100), minutes: round(minutes), blockedPer100: round((t.blocked * 100) / (a.reviewers * a.queue - mistakes)),
        // Checking, plus repairing what got through, plus redoing good work that went back, for one queue.
        totalMinutes: round(minutes + (t.missed * a.repair + t.blocked * a.redo) / a.reviewers),
      }];
    })),
    // Mistakes per 100 that placement alone saves, against the same gates dealt at random, with a 95% range.
    placement: saved(placed.countersign),
    bestPlacement: saved(placed.best),
    gates: Object.fromEntries(Object.entries(gateCounts).map(([id, n]) => [id, round((100 * n) / (a.reviewers * KIND_LIST.length))])),
    wordCheck: Object.fromEntries(Object.entries(words).map(([kind, w]) => [kind, { faulty: round(w.faulty * 100), good: round(w.good * 100) }])),
    mistakes,
  };
}

const round = (x) => Math.round(x * 10) / 10;

/** The same comparison under kinder and harsher assumptions, including ones where the idea should fail. */
export function sweep({ reviewers = 1000 } = {}) {
  const { seconds } = ASSUMPTIONS;
  const cases = [
    ["Main assumptions", {}],
    ["Gates don't help at all", { missLeft: { glance: 1, readback: 1, lines: 1 } }],
    ["Gates help half as much", { missLeft: { glance: 1, readback: 0.8, lines: 0.68 } }],
    ["No tiring", { tiring: 0 }],
    ["Tiring three times faster", { tiring: 1.05 }],
    ["Only one practice round", { practiceRounds: 1 }],
    ["Four practice rounds", { practiceRounds: 4 }],
    ["Mistakes in 2% of work", { mistakeRate: 0.02 }],
    ["Mistakes in 30% of work", { mistakeRate: 0.3 }],
    ["The word check finds half as much", { finds: 0.5 }],
    ["The word check finds nothing", { finds: 0 }],
    ["Nobody leans on a second check", { leaning: 1 }],
    ["People lean on it much more", { leaning: 1.6 }],
    ["Objections are mostly clicked away", { heeds: 0.3 }],
    ["A mistake costs only 5 minutes", { repair: 5 }],
    ["Extra checking takes twice as long", { seconds: { ...seconds, readback: 16, lines: 32 } }],
  ];
  return cases.map(([name, changes]) => ({ name, ...simulate({ ...changes, reviewers }) }));
}
