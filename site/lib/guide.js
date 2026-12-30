// The scripted guide: a stand-in for a model, made of plain pattern matching. It is not AI.
// It lets anyone run the real network, runtime and gates without a key. It understands only simple requests.

import { compareWords } from "./compare.js";
import { DAYS, DISHES, PEOPLE } from "./kitchen.js";

const HELP = "I'm the scripted guide, not an AI, so I only follow simple requests. Try: “Set Wednesday to 24 guests”, “Order 20 kg of rice”, “Ask Bea to lead Friday”, “Give Monday bean chilli”, “Tell Friday's volunteers that set-up starts at 5:15”, “Check card C1”, “How well am I checking?” or “Release the held notices”. For free conversation, add a key in Model settings.";

const ITEMS = { rice: /\brice\b/, lentils: /\blentils?\b(?! stew)/, onions: /\bonions?\b/, milk: /\bmilk\b/, tomatoes: /\btomato(es)?\b/ };
const dayIn = (text) => DAYS.find((day) => text.toLowerCase().includes(day));

/** Finds the changes a request asks for. Each clause gives at most one. */
export function parseChanges(request, board) {
  const calls = [];
  for (const clause of request.split(/(?:[.;!?]\s+|,?\s+and\s+(?=(?:set|order|ask|put|tell|give|change|serve|let|buy|move)\b)|,\s+then\s+)/i)) {
    const low = clause.toLowerCase();
    const day = dayIn(low);
    const number = Number(low.match(/\b(\d{1,3})\b(?!:)/)?.[1]);
    const item = Object.keys(ITEMS).find((id) => ITEMS[id].test(low));
    const dish = Object.keys(DISHES).find((id) => low.includes(DISHES[id].name.toLowerCase()));
    const person = Object.keys(PEOPLE).find((name) => low.includes(name.toLowerCase()));
    if (/\b(tell|let|notify|message)\b/.test(low) && (day || /everyone/.test(low))) {
      const said = clause.match(/\bthat\s+(.+?)[.!]?$/i)?.[1] || clause.match(/\bknow\s+(.+?)[.!]?$/i)?.[1];
      if (!said) continue;
      const group = /everyone/.test(low) ? "everyone" : `${day}_volunteers`;
      calls.push(["website_hold_notice", { group, text: `${said.charAt(0).toUpperCase()}${said.slice(1)}.`, reason: `This list reaches ${board.lists[group].people} people.`, sure: 90 }]);
    } else if (/\b(order|buy|need)\b/.test(low) && item && number) {
      calls.push(["website_order_stock", { item, quantity: number, reason: `There are ${board.stock[item].have} ${board.stock[item].unit} on the shelf.`, sure: 94 }]);
    } else if (person && day && /\b(lead|charge|run|ask)\b/.test(low)) {
      calls.push(["website_change_shift", { day, person, reason: `${board.days[day].lead} leads that day now.`, sure: 91 }]);
    } else if (dish && day) {
      calls.push(["website_change_menu", { day, dish, reason: `The day serves ${board.days[day].dish_name.toLowerCase()} now.`, sure: 92 }]);
    } else if (day && number) {
      calls.push(["website_change_guests", { day, guests: number, reason: `The day expects ${board.days[day].guests} guests now.`, sure: 95 }]);
    }
  }
  return calls;
}

const last = (messages, role) => messages.findLast((m) => m.role === role);
const results = (messages) => messages.slice(messages.findLastIndex((m) => m.role === "user") + 1).filter((m) => m.role === "tool").map((m) => JSON.parse(m.content));

export class GuideModel {
  origin = "this page (scripted guide, no AI)";
  model = "scripted guide";

  async complete({ agent, messages, tools, onText = () => {} }) {
    const say = (text) => {
      onText(text);
      return { text, toolCalls: [] };
    };
    const has = (name) => tools.some((tool) => tool.name === name);
    const call = (...pairs) => ({ text: "", toolCalls: pairs.map(([name, args], i) => ({ id: `g${messages.length}_${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) });
    const user = last(messages, "user").content;
    const done = results(messages);
    const role = this[`as_${agent}`];
    // Another site's agents need a model. The guide only knows this site's agents and Second Reader's.
    return role ? role.call(this, { user, done, say, call, has }) : say(`(${agent} loaded and is ready, but the scripted guide can't play it. Add a key in Model settings to hear from it.)`);
  }

  as_kitchen_lead({ user, done, say, call, has }) {
    const low = user.toLowerCase();
    const card = user.match(/\bC\d+\b/i)?.[0]?.toUpperCase();
    const wants = /\b(release|send (them|it|the held|the notice)|send out)\b/.test(low) ? "release"
      : /\b(outside|other site|another site|partner)\b/.test(low) ? "outside"
        : /\b(check|double-check|second look|look at)\b/.test(low) && (card || /\bcard\b/.test(low)) ? "check"
          : /\b(how (well|good|am)|my record|trust|checking|practice)\b/.test(low) ? "coach"
            : /^(set|order|ask|put|tell|give|change|serve|let|buy|move|we need|please)\b/.test(low) || parseShape(low) ? "change" : /\?|\b(show|what|who|when|list)\b/.test(low) ? "read" : "help";
    if (wants === "help") return say(HELP);
    const reply = done.at(-1);
    const board = done.find((r) => r.result?.days)?.result;
    if (wants === "change") return reply ? say(reply.answer || reply.reason) : call(["planner", { request: user }]);
    if (wants === "coach") return reply ? say(reply.answer || reply.reason) : call(["coach", { request: user }]);
    if (wants === "release") {
      if (reply) return say(reply.status === "succeeded" ? "Released. That can't be undone." : reply.status === "cancelled" ? "Still held. Nothing went out." : reply.reason);
      return call(["website_release_notices", {}]);
    }
    if (!board) return call(["website_read_board", {}]);
    if (wants === "check") {
      if (done.length > 1) return say(reply.answer || reply.reason);
      const id = card || board.waiting_cards.at(-1)?.id;
      return id ? call(["checker", { card_id: id }]) : say("No cards are waiting.");
    }
    if (wants === "outside") {
      if (!has("outside_reader")) return say("No outside reader is linked. You can link one in Model settings.");
      if (done.length > 1) return say(reply.status === "answered" ? `The outside reader says: ${reply.answer}` : reply.reason);
      const waiting = card ? board.waiting_cards.find((item) => item.id === card) : board.waiting_cards.at(-1);
      return waiting ? call(["outside_reader", { request: `Asked: ${waiting.person_asked} Change: ${waiting.change}` }]) : say("No cards are waiting.");
    }
    const day = dayIn(low);
    if (day) {
      const d = board.days[day];
      return say(`${day.charAt(0).toUpperCase()}${day.slice(1)}: ${d.dish_name}, ${d.guests} guests, led by ${d.lead}.`);
    }
    return say(`${DAYS.map((id) => `${id.slice(0, 3).replace(/^./, (c) => c.toUpperCase())}: ${board.days[id].dish_name}, ${board.days[id].guests} guests, ${board.days[id].lead}`).join(". ")}. ${board.waiting_cards.length} cards are waiting.`);
  }

  as_planner({ user, done, say, call }) {
    if (!done.length) return call(["website_read_board", {}]);
    if (done.length === 1) {
      const calls = parseChanges(user, done[0].result);
      return calls.length ? call(...calls) : say(HELP);
    }
    const made = done.slice(1);
    const cards = made.filter((r) => r.status === "proposed").map((r) => r.card);
    const refused = made.filter((r) => r.status !== "proposed").map((r) => r.reason);
    const start = cards.length ? `${cards.length === 1 ? `Card ${cards[0]} is` : `Cards ${cards.join(" and ")} are`} on the pass for you to check. Nothing has changed yet.` : "I made no cards.";
    return say([start, ...refused].join(" "));
  }

  as_checker({ user, done, say, call }) {
    if (!done.length) return call(["website_read_card", JSON.parse(user)]);
    const card = done[0].result;
    if (!card) return say(done[0].reason);
    const change = card.change.map((c) => `${c.label} ${typeof c.after === "object" ? c.after.text : c.after}`).join(" ");
    return say(`${compareWords(card.person_asked, change)} I can't judge conditions or the reason, so compare those with the record yourself.`);
  }

  as_coach({ done, say, call }) {
    if (!done.length) return call(["website_read_my_record", {}]);
    const r = done[0].result;
    if (!r.planted_mistakes_met) return say("You haven't met any planted mistakes yet. Ten practice cards take about two minutes and give a first picture.");
    return say(`You caught ${r.caught} of ${r.planted_mistakes_met} planted mistakes and sent back ${r.good_work_sent_back} of ${r.good_cards} good cards. ${r.reading} Your settings are under Your record.`);
  }

  /** The front agent of the Second Reader site, when it runs here as a partner. */
  as_reader({ user, done, say, call, has }) {
    const [asked, change] = user.replace(/^\s*asked:\s*/i, "").split(/\s*\bchange:\s*/i);
    if (!change) return say("Send me both parts, as “Asked: … Change: …”, and I'll compare them.");
    if (!has("website_compare_texts")) return say(compareWords(asked, change));
    if (!done.length) return call(["website_compare_texts", { asked, change }]);
    const { problems } = done[0].result || {};
    if (!problems) return say(`My own check didn't run: ${done[0].reason}`);
    return say(problems.length ? `I found a problem: ${problems.join(" ")}` : "I found no problem in the days, the numbers or who it reaches.");
  }
}

function parseShape(low) {
  return Boolean(dayIn(low)) && /\b\d{1,3}\b/.test(low) && !/\?/.test(low);
}

export { HELP };
