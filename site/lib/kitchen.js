// Saltmarsh Kitchen: a made-up community kitchen that lives only in this page.
// Every change is planned first, applied as exact before/after values, and kept in a journal that can undo it.

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];
export const title = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export const DISHES = {
  lentil_stew: { name: "Lentil stew", contains: ["celery"] },
  fish_pie: { name: "Fish pie", contains: ["fish", "dairy", "gluten"] },
  rice_pilaf: { name: "Rice pilaf", contains: ["nuts"] },
  veg_lasagne: { name: "Vegetable lasagne", contains: ["dairy", "gluten"] },
  bean_chilli: { name: "Bean chilli", contains: [] },
  chicken_soup: { name: "Chicken soup", contains: ["celery", "egg"] },
  egg_curry: { name: "Egg curry", contains: ["egg", "dairy"] },
};

export const PEOPLE = {
  Ines: ["monday", "tuesday", "thursday"],
  Tomas: ["tuesday", "wednesday", "friday"],
  Bea: ["monday", "wednesday", "friday"],
  Yusuf: ["tuesday", "thursday", "friday"],
  Mei: ["monday", "wednesday", "thursday"],
};

export const GROUPS = {
  ...Object.fromEntries(DAYS.map((day, i) => [`${day}_volunteers`, { name: `${title(day)} volunteers`, people: [5, 6, 5, 7, 6][i] }])),
  cooks: { name: "Cooks", people: 5 },
  everyone: { name: "Everyone on the list", people: 214 },
};

export const SEATS = 60;

export function newKitchen() {
  return {
    services: {
      monday: { dish: "lentil_stew", guests: 34, lead: "Ines", avoid: [] },
      tuesday: { dish: "fish_pie", guests: 38, lead: "Yusuf", avoid: ["nuts"] },
      wednesday: { dish: "bean_chilli", guests: 41, lead: "Mei", avoid: [] },
      thursday: { dish: "chicken_soup", guests: 36, lead: "Ines", avoid: ["fish"] },
      friday: { dish: "veg_lasagne", guests: 47, lead: "Tomas", avoid: ["nuts"] },
    },
    stock: {
      rice: { name: "Rice", unit: "kg", have: 12, usual: 20 },
      lentils: { name: "Lentils", unit: "kg", have: 9, usual: 15 },
      onions: { name: "Onions", unit: "kg", have: 6, usual: 10 },
      milk: { name: "Milk", unit: "litres", have: 14, usual: 20 },
      tomatoes: { name: "Tinned tomatoes", unit: "tins", have: 30, usual: 48 },
    },
    orders: { rice: 0, lentils: 0, onions: 0, milk: 0, tomatoes: 0 },
    outbox: {
      n1: { group: "thursday_volunteers", text: "Thursday set-up starts at 4:30 this week.", status: "held" },
    },
  };
}

export const get = (state, path) => path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), state);

function put(state, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const parent = keys.reduce((node, key) => node[key], state);
  if (value === null) delete parent[last];
  else parent[last] = structuredClone(value);
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const contains = (dish) => (DISHES[dish].contains.length ? DISHES[dish].contains.join(", ") : "none of the listed allergens");
const refuse = (reason) => ({ ok: false, reason });

/**
 * Each kind of change: what it touches, what the site checks by itself, and what is on record.
 * plan() returns either {ok:false, reason} or the full description a person reviews.
 */
export const KINDS = {
  headcount: {
    label: "Guest numbers",
    plan({ day, guests }, state) {
      const service = state.services[day];
      if (guests > SEATS) return refuse(`The hall seats ${SEATS}, so ${guests} guests won't fit.`);
      if (guests === service.guests) return refuse(`${title(day)} is already set to ${guests} guests.`);
      return {
        ok: true,
        changes: [{ path: `services.${day}.guests`, label: `${title(day)} guests`, before: service.guests, after: guests }],
        record: [[`${title(day)} now`, `${service.guests} guests`], ["Hall seats", String(SEATS)]],
        checked: "It fits the hall.",
        question: { ask: "Whose guest number changes, and to what?", answer: `${title(day)}, to ${guests}`, others: [`${title(day)}, to ${guests + 10 <= SEATS ? guests + 10 : guests - 10}`, `${title(DAYS[(DAYS.indexOf(day) + 1) % 5])}, to ${guests}`] },
      };
    },
  },
  menu: {
    label: "Menu",
    plan({ day, dish }, state) {
      const service = state.services[day];
      const clash = DISHES[dish].contains.filter((item) => service.avoid.includes(item));
      if (clash.length) return refuse(`${DISHES[dish].name} contains ${clash.join(" and ")}, and ${title(day)}'s guests must avoid it.`);
      if (dish === service.dish) return refuse(`${title(day)} already serves ${DISHES[dish].name}.`);
      const names = Object.keys(DISHES).filter((id) => id !== dish);
      return {
        ok: true,
        changes: [{ path: `services.${day}.dish`, label: `${title(day)} dish`, before: service.dish, after: dish }],
        record: [[`${title(day)} now`, DISHES[service.dish].name], [`${DISHES[dish].name} contains`, contains(dish)], [`${title(day)} must avoid`, service.avoid.join(", ") || "nothing listed"]],
        checked: "It has nothing that day's guests must avoid.",
        question: { ask: `What does ${DISHES[dish].name} contain?`, answer: contains(dish), others: names.map(contains).filter((text, i, all) => text !== contains(dish) && all.indexOf(text) === i).slice(0, 2) },
      };
    },
  },
  shift: {
    label: "Shifts",
    plan({ day, person }, state) {
      const service = state.services[day];
      if (!PEOPLE[person].includes(day)) return refuse(`${person} isn't free on ${title(day)}.`);
      if (person === service.lead) return refuse(`${person} already leads ${title(day)}.`);
      return {
        ok: true,
        changes: [{ path: `services.${day}.lead`, label: `${title(day)} lead`, before: service.lead, after: person }],
        record: [[`${title(day)} lead now`, service.lead], [`${person} is free`, PEOPLE[person].map(title).join(", ")]],
        checked: `${person} is free that day.`,
        question: { ask: "Who will lead which day?", answer: `${person}, ${title(day)}`, others: [`${service.lead}, ${title(day)}`, `${person}, ${title(DAYS[(DAYS.indexOf(day) + 2) % 5])}`] },
      };
    },
  },
  stock: {
    label: "Orders",
    plan({ item, quantity }, state) {
      const line = state.stock[item];
      const before = state.orders[item];
      if (quantity > line.usual * 3) return refuse(`${quantity} ${line.unit} is more than three times the usual order of ${line.usual}.`);
      if (quantity === before) return refuse(`${quantity} ${line.unit} is already on order.`);
      return {
        ok: true,
        changes: [{ path: `orders.${item}`, label: `${line.name} on order`, before, after: quantity, unit: line.unit }],
        record: [[`${line.name} on the shelf`, `${line.have} ${line.unit}`], ["Usual order", `${line.usual} ${line.unit}`]],
        checked: "It's within three times the usual order.",
        question: { ask: "What will be on order?", answer: `${quantity} ${line.unit} of ${line.name.toLowerCase()}`, others: [`${line.have} ${line.unit} of ${line.name.toLowerCase()}`, `${quantity * 2} ${line.unit} of ${line.name.toLowerCase()}`] },
      };
    },
  },
  notice: {
    label: "Notices",
    plan({ group, text }, state) {
      const list = GROUPS[group];
      const id = `n${Math.max(0, ...Object.keys(state.outbox).map((key) => Number(key.slice(1)))) + 1}`;
      return {
        ok: true,
        changes: [{ path: `outbox.${id}`, label: `Held notice to ${list.name}`, before: null, after: { group, text, status: "held" } }],
        record: [["This list reaches", `${list.people} people`], ["When it goes", "Only after you release it"]],
        checked: "The list exists. Nothing goes out yet.",
        question: { ask: "How many people is this notice for?", answer: `${list.people} people`, others: [list.people === 214 ? "6 people" : "214 people", `${list.people + 9} people`] },
      };
    },
  },
};

/** Writes a value the way a person says it. */
export function say(change, value) {
  if (value === null || value === undefined) return "nothing";
  if (change.path.endsWith(".dish")) return DISHES[value].name;
  if (change.path.startsWith("outbox.")) return `“${value.text}”${value.status === "released" ? " (released)" : ""}`;
  return change.unit ? `${value} ${change.unit}` : String(value);
}

/** One change as a line of text, the way agents and the word check read it. */
export const tell = (change) => `${change.label}: ${change.before === null ? "" : `${say(change, change.before)} becomes `}${say(change, change.after)}`;

/** The kitchen's state plus the journal of everything done to it. */
export class Kitchen {
  constructor(state = newKitchen()) {
    this.state = structuredClone(state);
    this.journal = [];
    this.next = 1;
    this.listeners = new Set();
  }

  onChange(listener) {
    this.listeners.add(listener);
  }

  #changed() {
    for (const listener of this.listeners) listener();
  }

  plan(kind, args) {
    return KINDS[kind].plan(args, this.state);
  }

  /** True when nothing this change relies on has moved since it was reviewed. */
  stillFits(changes) {
    return changes.every((change) => same(get(this.state, change.path), change.before));
  }

  commit({ kind, args, changes, requestId = null, words = "" }) {
    if (!this.stillFits(changes)) return refuse("The kitchen changed after this was proposed, so nothing was done.");
    for (const change of changes) put(this.state, change.path, change.after);
    const entry = { id: this.next++, kind, args, words, requestId, changes: structuredClone(changes), at: Date.now(), undone: false, final: false };
    this.journal.push(entry);
    this.#changed();
    return { ok: true, entry };
  }

  /** What stands in the way of undoing an entry: a release, or later changes to the same thing. */
  blockers(id) {
    const entry = this.journal.find((item) => item.id === id);
    if (!entry || entry.undone) return { reason: "That change is already undone.", later: [] };
    if (entry.final) return { reason: "This was released. People have it, so it can't be undone. Send a correction instead.", later: [] };
    const paths = new Set(entry.changes.map((change) => change.path));
    const later = this.journal.filter((item) => item.id > id && !item.undone && item.changes.some((change) => paths.has(change.path)));
    if (later.some((item) => item.final)) return { reason: "This notice was released. People have it, so it can't be undone. Send a correction instead.", later: [] };
    return later.length ? { reason: `Changed again later in #${later.map((item) => item.id).join(", #")}.`, later: later.map((item) => item.id) } : null;
  }

  /** Undoes an entry. With `cascade`, later changes to the same thing go first, newest first. */
  undo(id, { cascade = false } = {}) {
    const block = this.blockers(id);
    if (block && !(cascade && block.later.length)) return refuse(block.reason);
    const order = [...(block?.later || []), id].sort((a, b) => b - a);
    for (const step of order) {
      const entry = this.journal.find((item) => item.id === step);
      for (const change of [...entry.changes].reverse()) put(this.state, change.path, change.before);
      entry.undone = true;
    }
    this.#changed();
    return { ok: true, undone: order };
  }

  held() {
    return Object.entries(this.state.outbox).filter(([, note]) => note.status === "held").map(([id, note]) => ({ id, ...note }));
  }

  /** The one step nobody can take back. Callers must have asked first. */
  release(ids, requestId = null) {
    const held = new Set(this.held().map((note) => note.id));
    if (!ids.length || !ids.every((id) => held.has(id))) return refuse("Those notices are not all being held, so nothing was released.");
    const changes = ids.map((id) => ({ path: `outbox.${id}`, label: `Notice to ${GROUPS[this.state.outbox[id].group].name}`, before: this.state.outbox[id], after: { ...this.state.outbox[id], status: "released" } }));
    const done = this.commit({ kind: "release", args: { ids }, changes, requestId });
    if (done.ok) {
      done.entry.final = true;
      this.#changed();
    }
    return done;
  }
}
