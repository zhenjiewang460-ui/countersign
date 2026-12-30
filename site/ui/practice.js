// Practice rounds: ten cards with known answers, feedback after each, and a plain summary.

import { GATES, measure, verdict } from "../lib/calibration.js";
import { FAULTS, makeRound } from "../lib/drill.js";
import { $, announce, h } from "./dom.js";
import { ownForm, ownRound } from "./own.js";
import { ticket } from "./ticket.js";

const SURE = [["0.5", "Guessing"], ["0.75", "Fairly sure"], ["0.95", "Certain"]];

export function startPractice(app) {
  const box = $("round");
  let round = null;

  const begin = (mode) => {
    // A seed in the address, such as ?round=7#practice, replays the same cards.
    const asked = Number(new URLSearchParams(location.search).get("round"));
    const seed = Number.isInteger(asked) && asked > 0 ? asked + app.record.answers.length : crypto.getRandomValues(new Uint32Array(1))[0] % 1e6;
    round = { mode, seed, cards: makeRound(seed, { met: app.record.met() }), at: 0, answers: [], sure: "0.75" };
    draw(true);
  };

  const intro = () => {
    const done = app.record.answers.filter((a) => a.source === "practice").length;
    return [
      h("p", {}, "You'll see ten cards. Between three and five carry one planted mistake: the wrong day or number, a condition ignored, too many people, something added, or a reason that doesn't match the record. The site's own rules pass on every card, and the word check stays off, so only you can catch them."),
      h("p", {}, "Take as long as you like. Time isn't measured. Your answers stay in this browser."),
      h("p", { class: "row" },
        h("button", { class: "button main", type: "button", onclick: () => begin("glance") }, done ? "Practise again with one click" : "Start"),
        done ? h("button", { class: "button", type: "button", onclick: () => begin("mine") }, "Practise with checking by risk") : null),
      done ? h("p", { class: "hint" }, "One-click rounds measure you. In the other kind, the risk of each card and your settings decide the check, as on The pass.") : null,
      ownForm((cards) => ownRound(box, cards, crypto.getRandomValues(new Uint32Array(1))[0] % 1e6, () => draw(true))),
    ];
  };

  const card = () => {
    const face = round.cards[round.at];
    const risk = round.mode === "glance" ? null : app.pass.riskOf({ ...face, planted: null });
    const gate = risk ? app.pass.gateFor(face, risk) : "glance";
    const sure = h("div", { class: "gate" }, h("fieldset", { class: "sure" }, h("legend", {}, "How sure are you?"), SURE.map(([value, name]) => h("label", { class: "option" },
      h("input", { type: "radio", name: "sure", value, checked: value === round.sure, onchange: () => { round.sure = value; } }), name))));
    return ticket({ face, gate, risk, level: "h2", heading: `Card ${round.at + 1} of ${round.cards.length}`, extra: [sure], onDecide: (approve) => {
      const answer = { kind: face.kind, fault: face.fault, sentBack: !approve, sure: Number(round.sure), gate, source: "practice" };
      round.answers.push(answer);
      app.record.add(answer);
      feedback(face, answer);
    } });
  };

  const feedback = (face, { sentBack }) => {
    const right = sentBack === Boolean(face.fault);
    const heading = face.fault ? (right ? "You caught it" : "This one had a mistake") : (right ? "Right, this card was fine" : "This card was fine");
    const text = face.fault ? `${FAULTS[face.fault].name}. ${face.note}` : (right ? "The change, the request and the record all agree." : "The change matches the request, and the reason matches the record. Sending it back cost time, not safety.");
    box.replaceChildren(
      h("div", { class: `answer ${right ? "right" : "wrong"}` }, h("h2", { tabindex: "-1" }, heading), h("p", {}, text)),
      h("p", {}, h("button", { class: "button main", type: "button", onclick: () => { round.at += 1; draw(true); } }, round.at + 1 < round.cards.length ? "Next card" : "See how you did")),
      h("details", { open: !right }, h("summary", {}, "See the card again"), h("div", { class: "still" }, ...shown(face))),
    );
    box.querySelector("h2").focus();
    announce(heading);
  };

  /** The three sheets without their buttons. */
  const shown = (face) => {
    const copy = ticket({ face, gate: "glance", heading: `Card ${round.at + 1}`, onDecide: () => {} });
    return [copy.querySelector(".sheets")];
  };

  const summary = () => {
    const m = measure(round.answers);
    const reading = verdict(m);
    const said = (list) => (list.length ? Math.round(list.reduce((sum, c) => sum + c.sure, 0) / list.length) : 0);
    const wrong = round.cards.filter((c) => c.fault);
    const good = round.cards.filter((c) => !c.fault);
    const passed = round.cards.filter((c, i) => c.fault && !round.answers[i].sentBack);
    return [
      h("h2", { tabindex: "-1" }, `You caught ${m.caught} of ${m.faulty}`),
      h("p", {}, `${reading.headline}. ${reading.text}`),
      h("div", { class: "figures" },
        h("div", { class: "figure" }, h("b", {}, `${m.caught} of ${m.faulty}`), h("span", {}, "planted mistakes sent back")),
        h("div", { class: "figure" }, h("b", {}, `${m.blocked} of ${m.good}`), h("span", {}, "good cards sent back")),
        h("div", { class: "figure" }, h("b", {}, `${Math.round(m.accuracy * 100)}%`), h("span", {}, `right, while you felt ${Math.round(m.confidence * 100)}% sure`))),
      passed.length ? h("div", {}, h("h3", {}, "What got your approval"), h("ul", {}, passed.map((c) => h("li", {}, c.note)))) : null,
      h("p", {}, `When a card was wrong, the agent said it was ${said(wrong)}% sure. When it was right, ${said(good)}%. In practice cards its confidence is random on purpose: how sure an agent sounds isn't evidence.`),
      h("p", { class: "row" }, h("a", { class: "button main", href: "#record" }, "See what this suggests"), h("button", { class: "button", type: "button", onclick: () => { round = null; draw(true); } }, "Another round")),
      h("p", { class: "hint" }, `Round ${round.seed}, ${round.mode === "glance" ? `${GATES.glance.name.toLowerCase()} to approve` : "with checking by risk"}.`),
    ];
  };

  function draw(focus = false) {
    if (!round) box.replaceChildren(...intro().filter(Boolean));
    else if (round.at < round.cards.length) box.replaceChildren(card());
    else box.replaceChildren(...summary().filter(Boolean));
    if (focus) (box.querySelector("[tabindex='-1']") || $("practice-title")).focus();
  }

  return () => { if (!round) draw(); };
}
