// The person's own checking record. It stays in this browser and only they can clear it.

import { COSTS, GATES, measure, suggest, verdict } from "./calibration.js";
import { KINDS } from "./kitchen.js";

const KEY = "countersign.record.v1";

/** What a person can choose for a kind of change. The risk of each card always sets the least. */
export const SETTINGS = {
  risk: "Let the risk decide",
  readback: "At least one question",
  lines: "Always line by line",
};
const isCost = (value) => Number.isFinite(value) && value >= 1 && value <= 10000;

export class CheckRecord {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    let saved = {};
    try {
      saved = JSON.parse(storage?.getItem(KEY) || "{}") || {};
    } catch {
      // A damaged record starts fresh.
    }
    this.answers = Array.isArray(saved.answers) ? saved.answers.filter((a) => a && Object.hasOwn(KINDS, a.kind) && Object.hasOwn(GATES, a.gate)) : [];
    this.gates = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, Object.hasOwn(SETTINGS, saved.gates?.[kind]) ? saved.gates[kind] : "risk"]));
    this.spotChecks = saved.spotChecks === true;
    this.costs = Object.fromEntries(Object.entries(COSTS).map(([name, usual]) => [name, isCost(saved.costs?.[name]) ? saved.costs[name] : usual]));
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  #save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify({ answers: this.answers, gates: this.gates, spotChecks: this.spotChecks, costs: this.costs }));
    } catch {
      // Private windows may refuse storage. The record then lasts for this visit.
    }
    for (const listener of this.listeners) listener();
  }

  add(answer) {
    this.answers.push(answer);
    this.#save();
  }

  setGate(kind, gate) {
    if (Object.hasOwn(KINDS, kind) && Object.hasOwn(SETTINGS, gate)) this.gates[kind] = gate;
    this.#save();
  }

  /** Returns false, and keeps the old figure, when the new one makes no sense. */
  setCost(name, value) {
    if (!Object.hasOwn(COSTS, name) || !isCost(value)) return false;
    this.costs[name] = value;
    this.#save();
    return true;
  }

  setSpotChecks(on) {
    this.spotChecks = on === true;
    this.#save();
  }

  clear() {
    this.answers = [];
    this.gates = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, "risk"]));
    this.spotChecks = false;
    this.costs = { ...COSTS };
    this.#save();
  }

  /**
   * Suggestions use one-click answers only. Answers given with extra checking show how well the checking
   * works, not how much of it is needed. Mixing them would relax a gate because the gate was helping.
   */
  baseline() {
    return measure(this.answers.filter((a) => a.gate === "glance"));
  }

  helped() {
    return measure(this.answers.filter((a) => a.gate !== "glance"));
  }

  suggestions() {
    return suggest(this.baseline());
  }

  /**
   * What the practice says about each setting. Practice can ask for more checking than the risk does.
   * It can't ask for less, so a good record leaves the choice to the risk.
   */
  advice() {
    return Object.fromEntries(Object.entries(this.suggestions()).map(([kind, s]) => [kind, s.gate === "lines" ? { setting: "lines", why: s.why } : { setting: "risk", why: s.estimate >= 0.6 && this.baseline().kinds[kind].faulty ? `${s.why.split(". ")[0].replace(/\.$/, "")}. The risk of each card can decide.` : "Practice gives no reason to add checking." }]));
  }

  /** How many planted mistakes of each kind the person has met with one click. */
  met() {
    return Object.fromEntries(Object.entries(this.baseline().kinds).map(([kind, k]) => [kind, k.faulty]));
  }

  /** What the coach agent may read. Counts and settings only. */
  summary() {
    const m = this.baseline();
    const reading = verdict(m);
    return {
      planted_mistakes_met: m.faulty, caught: m.caught, good_cards: m.good, good_work_sent_back: m.blocked,
      reading: `${reading.headline}. ${reading.text}`,
      likely_catch_rate_percent: m.faulty ? m.catchRange.map((x) => Math.round(x * 100)) : null,
      checking_rule: "The risk of each card sets the least: low risk one click, medium risk one question, high risk line by line.",
      checking_now: Object.fromEntries(Object.entries(this.gates).map(([kind, setting]) => [KINDS[kind].label, SETTINGS[setting]])),
      suggested: Object.fromEntries(Object.entries(this.advice()).map(([kind, s]) => [KINDS[kind].label, SETTINGS[s.setting]])),
    };
  }
}
