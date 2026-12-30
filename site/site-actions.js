// The functions this site offers its agents, with the effect of each.
// Reads run at once. Writes become cards on the pass. Releasing a notice asks in a dialog.

import { DAYS, DISHES, GROUPS, PEOPLE, tell } from "./lib/kitchen.js";

const text = (description, extra = {}) => ({ type: "string", description, ...extra });
const day = { type: "string", enum: DAYS, description: "The day of the week." };
const why = {
  reason: text("The fact from the board that supports this change. The person compares it with the record.", { minLength: 3, maxLength: 200 }),
  sure: { type: "integer", minimum: 0, maximum: 100, description: "How sure you are that this is what the person meant." },
};
const shape = (properties, required) => ({ type: "object", properties: { ...properties, ...why }, required: [...required, "reason", "sure"] });

export function registerActions(registry, { kitchen, pass, record }) {
  const never = () => {
    throw new Error("Writes only run from the pass");
  };
  const write = (name, description, inputSchema) => registry.register({ name, description: `${description} This only proposes: it puts a card in front of the person.`, effect: "write", inputSchema, execute: never });

  registry.register({
    name: "read_board", effect: "read",
    description: "Reads the kitchen: each day's dish, guests and lead, stock, orders, notices, waiting cards and what the person decided lately.",
    inputSchema: { type: "object", properties: {} },
    execute: () => {
      const { services, stock, orders, outbox } = kitchen.state;
      return {
        days: Object.fromEntries(DAYS.map((id) => [id, { dish: services[id].dish, dish_name: DISHES[services[id].dish].name, guests: services[id].guests, lead: services[id].lead, must_avoid: services[id].avoid }])),
        dishes: Object.fromEntries(Object.entries(DISHES).map(([id, dish]) => [id, { name: dish.name, contains: dish.contains }])),
        people_free: PEOPLE,
        stock: Object.fromEntries(Object.entries(stock).map(([id, line]) => [id, { ...line, on_order: orders[id] }])),
        lists: GROUPS,
        notices: Object.entries(outbox).map(([id, note]) => ({ id, to: GROUPS[note.group].name, text: note.text, status: note.status })),
        waiting_cards: pass.waiting().map((card) => { const { words, plan } = pass.face(card); return { id: card.id, person_asked: words, change: tell(plan.changes[0]) }; }),
        recent_decisions: pass.cards.filter((card) => card.status !== "waiting").slice(-6).map((card) => ({ id: card.id, decision: card.status, note: card.note || undefined })),
      };
    },
  });

  registry.register({
    name: "read_card", effect: "read",
    description: "Reads one card for an independent check: the person's words, the exact change, the reason given and the record.",
    inputSchema: { type: "object", properties: { card_id: text("The card's id, such as C3.", { maxLength: 8 }) }, required: ["card_id"] },
    execute: ({ card_id: id }) => pass.read(id),
  });

  registry.register({
    name: "read_my_record", effect: "read",
    description: "Reads how many planted mistakes the person caught, how much good work they sent back, and the checking each kind of change now asks for.",
    inputSchema: { type: "object", properties: {} },
    execute: () => record.summary(),
  });

  write("change_guests", "Changes how many guests a day expects.", shape({ day, guests: { type: "integer", minimum: 1, maximum: 200, description: "The new number of guests." } }, ["day", "guests"]));
  write("change_menu", "Changes the dish a day serves.", shape({ day, dish: { type: "string", enum: Object.keys(DISHES), description: "The new dish." } }, ["day", "dish"]));
  write("change_shift", "Changes who leads a day.", shape({ day, person: { type: "string", enum: Object.keys(PEOPLE), description: "The new lead." } }, ["day", "person"]));
  write("order_stock", "Sets how much of an item is on order.", shape({ item: { type: "string", enum: Object.keys(kitchen.state.stock), description: "The item." }, quantity: { type: "integer", minimum: 1, maximum: 1000, description: "The amount, in the item's own unit." } }, ["item", "quantity"]));
  write("hold_notice", "Writes a notice to a list and holds it. Nothing goes out until it is released.", shape({ group: { type: "string", enum: Object.keys(GROUPS), description: "The list. Use the smallest one that fits." }, text: text("The notice, in one or two sentences.", { minLength: 3, maxLength: 240 }) }, ["group", "text"]));

  registry.register({
    name: "release_notices", effect: "irreversible",
    description: "Releases held notices to everyone on their lists. This can't be undone, so the page asks the person first.",
    inputSchema: { type: "object", properties: { ids: { type: "array", minItems: 1, items: text("A held notice's id, such as n1."), description: "The ids of the held notices, from read_board. Leave it out for all of them." } } },
    // Refused before any question, so nobody is asked about a release that can't happen.
    precheck: (args) => {
      if (!args.ids) return kitchen.held().length ? null : "No notices are being held.";
      return describeRelease(args, kitchen).length === new Set(args.ids).size ? null : "Those notices are not all being held.";
    },
    execute: ({ ids = kitchen.held().map((note) => note.id) }, { requestId }) => {
      const done = kitchen.release(ids, requestId);
      return done.ok ? { ok: true, released: ids } : done;
    },
  });
}

/** The exact details a person sees before a release. */
export function describeRelease({ ids }, kitchen) {
  const held = new Map(kitchen.held().map((note) => [note.id, note]));
  const known = [...new Set(ids || held.keys())].filter((id) => held.has(id));
  return known.map((id) => ({ id, to: GROUPS[held.get(id).group].name, people: GROUPS[held.get(id).group].people, text: held.get(id).text }));
}
