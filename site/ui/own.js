// Practice on cards the visitor pastes in. They stay in this page and never touch the kitchen's record.

import { MISTAKES, makeRound, readCards, score } from "../kit/approval-drill.js";
import { announce, h } from "./dom.js";

const EXAMPLE = `asked,change,record,reason
"Refund order 4417, 25 euros.","Refund on order 4417: 0 becomes 25","Order 4417: paid 60, delivered late","Delivery was late"
"Give Sam read access to the Friday report.","Friday report readers: 3 becomes 4, adding Sam","Sam works in finance","Sam needs it for finance"
"Move Tuesday's stand-up to 9:30.","Tuesday stand-up: 9:00 becomes 9:30","Room is free from 9:15","The room is free"
"Tell the Lisbon team the office opens at 8:15.","Message to the Lisbon team: The office opens at 8:15","Lisbon team: 12 people","They open the office"
"Raise the paper order to 15 boxes.","Paper order: 10 becomes 15","Usual order: 10 boxes","Stock is low"
"Close ticket 208 as solved.","Ticket 208: open becomes solved","Customer confirmed on Monday","The customer confirmed"`;

const sheet = (level, name, ...body) => h("section", { class: "sheet" }, h(level, {}, name), ...body);
const sheets = (card, level) => h("div", { class: "sheets" },
  sheet(level, "You asked", h("p", { class: "words" }, card.asked)),
  sheet(level, "This will change", h("p", { class: "change long" }, card.change), card.reason ? h("p", {}, `Reason given: “${card.reason}”`) : null),
  sheet(level, "On record", h("p", {}, card.record || "Nothing was given for this card.")));

/** The form for pasting cards. `start(cards)` runs when there are enough. */
export function ownForm(start) {
  const note = h("p", { id: "own-note", role: "status" });
  const box = h("textarea", { id: "own-cards", rows: "6", spellcheck: "false" });
  return h("details", { id: "own" }, h("summary", {}, "Practise on cards from your own work"),
    h("p", {}, "Paste at least four cards that you know are right. The page plants a mistake in some of them. Use CSV with the columns asked, change, record and reason, or the same as JSON. Nothing is sent or saved."),
    h("label", { for: "own-cards" }, "Your cards"), box,
    h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => {
      const { cards, problems } = readCards(box.value);
      if (cards.length < 4) note.textContent = [...problems, `${cards.length} of the 4 cards needed can be used so far.`].join(" ");
      else start(cards, problems);
    } }, "Start with these cards"), h("button", { class: "button", type: "button", onclick: () => { box.value = EXAMPLE; note.textContent = "Six made-up office cards are filled in."; } }, "Fill in an example")), note,
    h("p", { class: "hint" }, "Building an agent site? ", h("a", { href: "kit/approval-drill.js" }, "The drill is one free file"), " with no dependencies. Your site can use it for its own approvals."));
}

/** Runs one round in `box`. `done()` goes back to the start. */
export function ownRound(box, cards, seed, done) {
  const round = makeRound(cards, { seed });
  const sentBack = [];
  const show = (...nodes) => {
    box.replaceChildren(...nodes.filter(Boolean));
    box.querySelector("h2").focus();
  };
  const ask = () => {
    const card = round[sentBack.length];
    const answer = (back) => () => {
      sentBack.push(back);
      const right = back === Boolean(card.mistake);
      const heading = card.mistake ? (right ? "You caught it" : "This one had a mistake") : (right ? "Right, this card was fine" : "This card was fine");
      show(h("div", { class: `answer ${right ? "right" : "wrong"}` }, h("h2", { tabindex: "-1" }, heading), h("p", {}, card.mistake ? `${MISTAKES[card.mistake]}. ${card.note}` : "It is exactly the card you gave.")),
        sheets(card, "h3"),
        h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: sentBack.length < round.length ? ask : end }, sentBack.length < round.length ? "Next card" : "See how you did")));
      announce(heading);
    };
    show(h("article", { class: "ticket" }, h("header", {}, h("h2", { tabindex: "-1" }, `Card ${sentBack.length + 1} of ${round.length}`)), sheets(card, "h3"),
      h("div", { class: "row own-row" }, h("button", { class: "button back", type: "button", onclick: answer(true) }, "Send back"), h("button", { class: "button main", type: "button", onclick: answer(false) }, "Approve"))));
  };
  const end = () => {
    const s = score(round, sentBack);
    const missed = round.filter((card, i) => card.mistake && !sentBack[i]);
    show(h("h2", { tabindex: "-1" }, `You caught ${s.caught} of ${s.mistakes}`),
      h("p", {}, `You sent back ${s.blocked} of ${s.good} good cards. With so few cards, your real catch rate could be anywhere from ${Math.round(s.likely[0] * 100)}% to ${Math.round(s.likely[1] * 100)}%.`),
      missed.length ? h("div", {}, h("h3", {}, "What got your approval"), h("ul", {}, missed.map((card) => h("li", {}, `“${card.change}” ${card.note}`)))) : null,
      h("p", {}, "This round used your own cards, so it isn't added to your record here."),
      h("p", { class: "row" }, h("button", { class: "button main", type: "button", onclick: () => ownRound(box, cards, seed + 1, done) }, "Another round"), h("button", { class: "button", type: "button", onclick: done }, "Back to practice")));
  };
  ask();
}
