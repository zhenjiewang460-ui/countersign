// A trial that a person can run on their own computer: does checking by risk work better for them?
// Each round has two halves with the same mix of cards. One asks the same question on every card. In the
// other, the risk of each card decides. Order alternates. The rule for failure comes from the entrant and was
// written down in docs/RISK_PLAN.md before anyone took part. This file ships without any results.

import { seeded } from "./drill.js";
import { buildCard, TEMPLATES } from "./trial-cards.js";

const KEY = "countersign.trial.v1";
/** Cards of each risk in one half, and planted mistakes in the high-risk ones. Two more go in the others. */
export const MIX = { low: 6, medium: 2, high: 4, highMistakes: 2, otherMistakes: 2 };
export const HALF = MIX.low + MIX.medium + MIX.high;
/** Finished rounds before the page draws a conclusion. */
export const ENOUGH_ROUNDS = 10;
export const HALVES = { same: "The same question on every card", risk: "Checking by risk" };

/** Builds a round. The same seed gives the same cards. `first` names the half that comes first. */
export function makeTrial(seed, first = "same") {
  const rng = seeded(seed);
  const stock = Object.fromEntries(["low", "medium", "high"].map((level) => [level, rng.shuffle(TEMPLATES.filter((t) => t.level === level))]));
  // Both halves hold equally many planted mistakes of each risk, so neither has easier work.
  const lowMistakes = rng.int(1, MIX.otherMistakes);
  const planted = { low: lowMistakes, medium: MIX.otherMistakes - lowMistakes, high: MIX.highMistakes };
  const deal = () => rng.shuffle(Object.keys(stock).flatMap((level) => stock[level].splice(0, MIX[level]).map((template, i) => buildCard(rng, template, i < planted[level]))));
  const halves = { same: deal(), risk: deal() };
  const order = first === "risk" ? ["risk", "same"] : ["same", "risk"];
  return order.flatMap((half) => halves[half].map((card, i) => ({ ...card, half, place: i + 1, gate: half === "same" ? "readback" : card.risk.check })));
}

const blank = () => ({ cards: 0, mistakes: 0, missed: 0, good: 0, blocked: 0, seconds: 0 });

/** Adds up the answers of some rounds: for each half and each risk. */
export function tally(rounds) {
  const out = Object.fromEntries(Object.keys(HALVES).map((half) => [half, { low: blank(), medium: blank(), high: blank() }]));
  for (const { answers } of rounds) {
    for (const a of answers) {
      const t = out[a.half][a.level];
      t.cards += 1;
      t.seconds += a.seconds;
      t[a.mistake ? "mistakes" : "good"] += 1;
      if (a.mistake && a.approved) t.missed += 1;
      if (!a.mistake && !a.approved) t.blocked += 1;
    }
  }
  return out;
}

/** Minutes for each 100 cards: checking, putting approved mistakes right, and redoing good work sent back. */
export const per100 = (t, costs) => ((t.seconds / 60 + t.missed * costs.repair + t.blocked * costs.redo) * 100) / t.cards;

/** Rounds that count: finished, played by a person, and not marked as a try-out before they began. */
export const counted = (rounds) => rounds.filter((r) => r.finished && r.played === "person" && !r.tryout && r.answers.length === 2 * HALF);

/**
 * Applies the entrant's rule: it fails if low-risk work gets no more efficient, or if more high-risk mistakes
 * get through. One is enough. Without the person's own costs, or with too few rounds, there's no verdict.
 */
export function judge(all, costs) {
  const rounds = counted(all);
  const totals = tally(rounds);
  const out = { rounds: rounds.length, needed: ENOUGH_ROUNDS, totals };
  if (!rounds.length) return { ...out, state: "none" };
  const { same, risk } = totals;
  out.high = { same: same.high.missed, risk: risk.high.missed, of: risk.high.mistakes };
  out.highFails = risk.high.missed > same.high.missed;
  out.checking = { same: (same.low.seconds / same.low.cards), risk: (risk.low.seconds / risk.low.cards) };
  const priced = [costs?.repair, costs?.redo].every((x) => Number.isFinite(x) && x >= 0);
  if (priced) {
    out.low = { same: per100(same.low, costs), risk: per100(risk.low, costs) };
    out.lowFails = out.low.risk >= out.low.same;
    out.quicker = rounds.filter((r) => { const t = tally([r]); return per100(t.risk.low, costs) < per100(t.same.low, costs); }).length;
  }
  if (rounds.length < ENOUGH_ROUNDS) return { ...out, state: "so far" };
  // A failure on high risk needs no prices, so missing ones can't hide it.
  if (out.highFails || out.lowFails) return { ...out, state: "fails" };
  return { ...out, state: priced ? "holds" : "no prices" };
}

const COLUMNS = {
  who: (r) => r.who, round: (r) => r.id, seed: (r) => r.seed, played_by: (r) => r.played, tryout: (r) => (r.tryout ? "yes" : "no"), finished: (r) => (r.finished ? "yes" : "no"), first_half: (r) => HALVES[r.first],
  half: (r, a) => HALVES[a.half], place: (r, a) => a.place, card: (r, a) => a.template, kind: (r, a) => a.type, risk: (r, a) => a.level, check: (r, a) => a.gate,
  mistake_planted: (r, a) => (a.mistake ? "yes" : "no"), decision: (r, a) => (a.approved ? "approved" : "sent back"), right: (r, a) => (a.approved === a.mistake ? "no" : "yes"), seconds: (r, a) => a.seconds, paused_seconds: (r, a) => a.paused, shown_at: (r, a) => a.shownAt, decided_at: (r, a) => a.decidedAt,
};

/** One line for each decision, for a spreadsheet. */
export function toCsv(rounds) {
  const cell = (value) => `"${String(value).replaceAll("\"", "\"\"")}"`;
  return [Object.keys(COLUMNS), ...rounds.flatMap((r) => r.answers.map((a) => Object.values(COLUMNS).map((read) => read(r, a))))].map((row) => row.map(cell).join(",")).join("\r\n");
}

/** Every round ever started on this browser, finished or not. Nothing leaves it unless the person saves a file. */
export class TrialLog {
  constructor(storage) {
    this.storage = storage;
    this.rounds = [];
    this.costs = { repair: null, redo: null };
    this.costChanges = [];
    let text = null;
    try {
      text = storage?.getItem(KEY);
      const saved = JSON.parse(text || "{}");
      if (Array.isArray(saved.rounds)) this.rounds = saved.rounds.filter((r) => Array.isArray(r?.answers));
      if (Array.isArray(saved.costChanges)) for (const { name, value, at } of saved.costChanges) this.#price(name, value, at);
    } catch {
      // The damaged log is set aside, not thrown away.
      try { storage?.setItem(`${KEY}.damaged`, text); } catch { /* storage is off */ }
    }
  }

  save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify({ rounds: this.rounds, costChanges: this.costChanges }));
      return true;
    } catch {
      return false;
    }
  }

  #price(name, value, at) {
    if (!Object.hasOwn(this.costs, name) || (value !== null && !(Number.isFinite(value) && value >= 0 && value <= 1000))) return;
    this.costs[name] = value;
    this.costChanges.push({ name, value, at, finishedRounds: counted(this.rounds).length });
  }

  /** The person's own minutes. Every change stays in the log, with the number of rounds done before it. */
  setCost(name, value, at = new Date().toISOString()) {
    if (this.costs[name] === value) return;
    this.#price(name, value, at);
    this.save();
  }

  of(who) {
    return this.rounds.filter((r) => r.who === who);
  }

  /** Starts a round. The order alternates with each finished round of the same person. */
  begin({ who, seed, played, tryout = false, at = new Date().toISOString() }) {
    const first = counted(this.of(who)).length % 2 ? "risk" : "same";
    const round = { id: this.rounds.length + 1, who, seed, first, played, tryout, started: at, finished: null, note: "", answers: [] };
    this.rounds.push(round);
    this.save();
    return { round, cards: makeTrial(seed, first) };
  }

  answer(round, card, { approved, gate, seconds, paused, shownAt, decidedAt }) {
    const { half, place, template, type, level, mistake } = card;
    round.answers.push({ half, place, template, type, level, mistake, gate, approved, seconds: Math.round(seconds * 10) / 10, paused: Math.round(paused * 10) / 10, shownAt, decidedAt });
    if (round.answers.length === 2 * HALF) round.finished = decidedAt;
    this.save();
  }

  report() {
    return {
      note: "Log of a Countersign trial. All tasks are made up. Rounds marked as try-outs, unfinished, or played by software are listed but don't count.",
      rule: "It fails if low-risk work gets no more efficient, or if more high-risk mistakes get through. Either one is enough.",
      costs: this.costs, cost_changes: this.costChanges, rounds: this.rounds,
      results: Object.fromEntries([...new Set(this.rounds.map((r) => r.who))].map((who) => [who, judge(this.of(who), this.costs)])),
    };
  }

  clear() {
    this.rounds = [];
    this.costs = { repair: null, redo: null };
    this.costChanges = [];
    this.save();
  }
}
