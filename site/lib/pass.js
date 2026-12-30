// The pass: where every proposed change waits for a person, as plates do in a restaurant kitchen.
// It is the runtime's gate for writes. Nothing reaches the kitchen without a decision here.

import { atLeast } from "../kit/risk-tier.js";
import { compareTexts } from "./compare.js";
import { plant, seeded } from "./drill.js";
import { KINDS, tell } from "./kitchen.js";
import { rateCard } from "./risk.js";

const KIND_OF = { change_guests: "headcount", change_menu: "menu", change_shift: "shift", order_stock: "stock", hold_notice: "notice" };

export class Pass {
  /**
   * @param {import("./kitchen.js").Kitchen} kitchen
   * @param {object} options gates() gives extra checking the person chose per kind; onAnswer records planted cards
   */
  constructor(kitchen, { gates = () => ({}), spotChecks = () => false, onAnswer = () => {}, seed = Date.now(), origin = "this page" } = {}) {
    Object.assign(this, { kitchen, gates, spotChecks, onAnswer, origin });
    this.rng = seeded(seed);
    this.cards = [];
    this.receipts = [];
    this.next = 1;
    this.sinceSpot = 0;
    this.listeners = new Set();
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  #changed() {
    for (const listener of this.listeners) listener();
  }

  waiting() {
    return this.cards.filter((card) => card.status === "waiting");
  }

  get(id) {
    return this.cards.find((card) => card.id.toLowerCase() === String(id).toLowerCase());
  }

  /** Risk of what the card shows now. It is worked out fresh each time, because the kitchen moves. */
  riskOf(card) {
    const face = this.face(card);
    const lately = this.cards.filter((other) => other !== card && other.kind === card.kind && other.status !== "waiting").slice(-5);
    return rateCard({ kind: card.kind, args: face.args, words: card.words, sure: card.sure }, this.kitchen.state, { sentBackLately: lately.filter((other) => other.status === "sent back").length });
  }

  /** The check a card needs: what its risk asks for, or more if the person wants more. Never less. */
  gateFor(card, risk = this.riskOf(card)) {
    const chosen = this.gates()[card.kind];
    return [chosen === "risk" ? null : chosen, card.more].filter(Boolean).reduce(atLeast, risk.check);
  }

  /** The person wants to look more closely at this one card. */
  checkClosely(id) {
    const card = this.get(id);
    if (!card || card.status !== "waiting") return;
    card.more = "lines";
    this.#changed();
  }

  /** Called by the runtime for every write. It makes a card and returns at once, so nobody is rushed. */
  propose({ id: requestId, action, args, context }) {
    const kind = KIND_OF[action];
    const { reason, sure, ...change } = args;
    const plan = this.kitchen.plan(kind, change);
    if (!plan.ok) return { status: "refused", reason: plan.reason };
    const twin = this.waiting().find((card) => card.kind === kind && JSON.stringify(card.args) === JSON.stringify(change));
    if (twin) return { status: "refused", reason: `Card ${twin.id} already proposes this and is waiting.` };
    const card = {
      id: `C${this.next++}`, kind, args: change, reason, sure, plan, requestId, action,
      words: context.words || "", agent: context.agent, status: "waiting", second: null, planted: null, at: Date.now(),
    };
    this.cards.push(card);
    this.#maybePlant(card);
    this.#changed();
    return { status: "proposed", card: card.id, note: "Waiting for the person. Nothing has changed yet." };
  }

  /** With spot checks on, a real card is sometimes covered by a faulty twin first. The twin can never run. */
  #maybePlant(card) {
    if (!this.spotChecks()) return;
    this.sinceSpot += 1;
    if (this.sinceSpot < 2 || (this.sinceSpot < 5 && this.rng.next() > 0.4)) return;
    const planted = plant(this.rng, card, this.kitchen.state);
    if (!planted) return;
    card.planted = planted;
    this.sinceSpot = 0;
  }

  /** What the person sees for a card: the planted twin first if there is one, else the real proposal. */
  face(card) {
    return card.planted && !card.planted.done ? { ...card, ...card.planted, id: card.id } : card;
  }

  /**
   * What a plain word check holds against a real card. The page keeps quiet about it until the person
   * approves, so that they look first. A planted card gets none: it measures the person, not the check.
   */
  doubts(id) {
    const card = this.get(id);
    if (!card || (card.planted && !card.planted.done)) return [];
    return compareTexts(card.words, tell(card.plan.changes[0])).problems;
  }

  /** Puts a card that was sent back in the queue again, for a slip of the finger. */
  reopen(id) {
    const card = this.get(id);
    if (!card || card.status !== "sent back") return { ok: false, reason: "Only a card you sent back can return." };
    const plan = this.kitchen.plan(card.kind, card.args);
    if (!plan.ok) return { ok: false, reason: `This no longer fits: ${plan.reason}` };
    Object.assign(card, { status: "waiting", plan, note: "" });
    this.#receipt(card, "put back in the queue", { ran: false });
    this.#changed();
    return { ok: true };
  }

  /**
   * `checked` names the check the person has just completed. A card that needs the line-by-line check
   * can't be approved without it, whichever part of the page or program asks.
   */
  decide(id, approve, { note = "", doubts = [], checked = null } = {}) {
    const card = this.get(id);
    if (!card || card.status !== "waiting") return { ok: false, reason: "That card is no longer waiting." };
    const gate = this.gateFor(card);
    const { tier, why } = this.riskOf(card);
    if (approve && gate === "lines" && checked !== "lines") return { ok: false, needs: "lines", reason: "This card needs the line-by-line check before it can be approved." };
    if (card.planted && !card.planted.done) {
      card.planted.done = true;
      this.onAnswer({ kind: card.kind, fault: card.planted.fault, sentBack: !approve, sure: null, gate, source: "spot", tier });
      this.#receipt(card, approve ? "approved a planted mistake" : "sent back a planted mistake", { gate, risk: tier, ran: false, args: card.planted.args });
      this.#changed();
      return { ok: true, planted: true, caught: !approve, note: card.planted.note };
    }
    if (!approve) {
      card.status = "sent back";
      card.note = note;
      this.#receipt(card, "sent back", { gate, risk: tier, ran: false });
      this.#changed();
      return { ok: true };
    }
    const done = this.kitchen.commit({ kind: card.kind, args: card.args, changes: card.plan.changes, requestId: card.requestId, words: card.words });
    if (!done.ok) {
      // Approval covers exactly what was on the card. If the kitchen moved, a fresh plan needs a fresh look.
      const plan = this.kitchen.plan(card.kind, card.args);
      if (plan.ok) Object.assign(card, { plan, moved: true });
      // Ticks made for the old numbers don't count for the new ones. The page draws the card afresh.
      else Object.assign(card, { status: "out of date", note: plan.reason });
      this.#changed();
      return { ok: false, reason: plan.ok ? "The kitchen changed while this waited. The card now shows the new numbers. Please look again." : `This no longer fits: ${plan.reason}` };
    }
    card.status = "approved";
    card.entry = done.entry.id;
    this.#receipt(card, "approved", { gate, risk: tier, risk_reason: why, ran: true, entry: done.entry.id, ...(doubts.length ? { approved_despite: doubts } : {}) });
    this.#changed();
    return { ok: true, entry: done.entry.id };
  }

  #receipt(card, decision, extra) {
    this.receipts.push({ requestId: card.requestId, card: card.id, action: card.action, origin: this.origin, args: structuredClone(card.args), words: card.words, decision, at: new Date().toISOString(), ...extra });
  }

  /** What an agent may read about one card: the words, the change and the record, but not the planner's confidence. */
  read(id) {
    const card = this.get(id);
    if (!card) return { ok: false, reason: `There is no card ${id}.` };
    // While a planted twin is showing, a checking agent sees the twin too, or its answer would give the plant away.
    const face = this.face(card);
    return {
      card: card.id, status: card.status, kind: KINDS[card.kind].label, person_asked: face.words,
      change: face.plan.changes.map(({ label, before, after }) => ({ label, before, after })),
      reason_given: face.reason, record: Object.fromEntries(face.plan.record),
    };
  }

  setOutside(id, opinion) {
    const card = this.get(id);
    if (!card) return;
    card.outside = opinion;
    this.#changed();
  }

  setSecond(id, text) {
    const card = this.get(id);
    if (!card) return;
    card.second = text;
    this.#changed();
  }
}
