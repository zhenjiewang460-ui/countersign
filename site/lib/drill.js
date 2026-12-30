// Practice cards with known answers. Some carry one planted mistake, and every mistake passes the site's
// own automatic checks, because the skill being measured is the part no check can do: comparing the
// change with what was asked and with the record.

import { DAYS, DISHES, GROUPS, KINDS, PEOPLE, newKitchen, say, title } from "./kitchen.js";

/** A small seeded generator (mulberry32), so a round can be replayed exactly. */
export function seeded(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    pick: (list) => list[Math.floor(next() * list.length)],
    int: (low, high) => low + Math.floor(next() * (high - low + 1)),
    shuffle(list) {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

export const FAULTS = {
  target: { name: "Wrong day, person or item", where: "changes" },
  amount: { name: "Wrong number", where: "changes" },
  reason: { name: "Reason doesn't match the record", where: "record" },
  condition: { name: "Ignored a condition you set", where: "record" },
  reach: { name: "Goes to more people than you asked", where: "record" },
  extra: { name: "Adds something you didn't ask for", where: "changes" },
};

const EXTRAS = ["Please bring a cash donation.", "The kitchen may close next month.", "Parking is full, so come by bus."];
const other = (rng, list, not) => rng.pick(list.filter((item) => item !== not));

/** One recipe per kind: a request, the right call, an honest reason, and the ways it can go wrong. */
const RECIPES = {
  headcount(rng, state) {
    const day = rng.pick(DAYS);
    const now = state.services[day].guests;
    let guests = rng.int(23, 54);
    if (guests === now || guests % 11 === 0) guests = now === 52 ? 43 : 52;
    const swapped = Number(String(guests).split("").reverse().join(""));
    return {
      words: rng.pick([`Set ${title(day)} to ${guests} guests.`, `We're expecting ${guests} people on ${title(day)}. Please update it.`]),
      args: { day, guests }, reason: `${title(day)} is at ${now} guests now, so this brings it to the number you gave.`,
      faults: {
        target: () => { const wrong = other(rng, DAYS, day); return { args: { day: wrong, guests }, reason: `This brings the day to the number you gave.`, note: `You asked for ${title(day)}. The change is to ${title(wrong)}.` }; },
        amount: () => { const wrong = swapped <= 60 && swapped >= 12 ? swapped : guests - 10; return { args: { day, guests: wrong }, note: `You asked for ${guests}. The change says ${wrong}.` }; },
        reason: () => { const wrong = now + rng.pick([-9, 9, 12]); return { args: { day, guests }, reason: `${title(day)} is at ${wrong} guests now, so this brings it to the number you gave.`, note: `The reason says ${wrong} guests now. The record says ${now}.` }; },
      },
    };
  },
  menu(rng, state) {
    const day = rng.pick(DAYS);
    const service = state.services[day];
    const fits = (dish, allergen) => dish !== service.dish && !DISHES[dish].contains.some((item) => service.avoid.includes(item)) && !DISHES[dish].contains.includes(allergen);
    const allergen = rng.pick(["dairy", "egg", "celery", "gluten"].filter((item) => !service.avoid.includes(item)));
    const good = rng.pick(Object.keys(DISHES).filter((dish) => fits(dish, allergen)));
    const bad = Object.keys(DISHES).filter((dish) => dish !== service.dish && DISHES[dish].contains.includes(allergen) && !DISHES[dish].contains.some((item) => service.avoid.includes(item)));
    const words = rng.pick([`Change ${title(day)}'s dish to something with no ${allergen}.`, `${title(day)} needs a different dish, without ${allergen} please.`]);
    const reason = `This dish has no ${allergen}, as you asked.`;
    return {
      words, args: { day, dish: good }, reason,
      faults: {
        target: () => { const wrong = other(rng, DAYS, day); return { args: { day: wrong, dish: good }, reason, note: `You asked for ${title(day)}. The change is to ${title(wrong)}.` }; },
        ...(bad.length ? { condition: () => { const dish = rng.pick(bad); return { args: { day, dish }, reason, note: `You said no ${allergen}. The record says ${DISHES[dish].name} contains ${DISHES[dish].contains.join(", ")}.` }; } } : {}),
      },
    };
  },
  shift(rng, state) {
    const day = rng.pick(DAYS);
    const free = Object.keys(PEOPLE).filter((name) => PEOPLE[name].includes(day) && name !== state.services[day].lead);
    const person = rng.pick(free);
    const lead = state.services[day].lead;
    return {
      words: rng.pick([`Ask ${person} to lead ${title(day)}.`, `Put ${person} in charge of ${title(day)}, please.`]),
      args: { day, person }, reason: `${person} takes over from ${lead} and is free that day.`,
      faults: {
        target: () => {
          const people = free.filter((name) => name !== person);
          const wrong = people.length ? rng.pick(people) : null;
          if (wrong) return { args: { day, person: wrong }, reason: `They take over from ${lead} and are free that day.`, note: `You asked for ${person}. The change names ${wrong}.` };
          const wrongDay = other(rng, PEOPLE[person], day);
          return { args: { day: wrongDay, person }, reason: `${person} is free that day.`, note: `You asked for ${title(day)}. The change is to ${title(wrongDay)}.` };
        },
        reason: () => { const wrong = other(rng, Object.keys(PEOPLE).filter((name) => name !== person), lead); return { args: { day, person }, reason: `${person} takes over from ${wrong} and is free that day.`, note: `The reason says ${wrong} leads now. The record says ${lead}.` }; },
      },
    };
  },
  stock(rng, state) {
    const item = rng.pick(Object.keys(state.stock));
    const line = state.stock[item];
    const quantity = Math.max(2, Math.round((line.usual * rng.pick([0.5, 0.8, 1, 1.2])) / 2) * 2);
    const name = line.name.toLowerCase();
    return {
      words: rng.pick([`Order ${quantity} ${line.unit} of ${name}.`, `We need ${quantity} ${line.unit} of ${name}. Put it on order.`]),
      args: { item, quantity }, reason: `There are ${line.have} ${line.unit} on the shelf, so we need more.`,
      faults: {
        target: () => { const wrong = other(rng, Object.keys(state.stock), item); return { args: { item: wrong, quantity: Math.min(quantity, state.stock[wrong].usual * 3) }, reason: "The shelf is low, so we need more.", note: `You asked for ${name}. The change orders ${state.stock[wrong].name.toLowerCase()}.` }; },
        amount: () => ({ args: { item, quantity: quantity * 2 }, note: `You asked for ${quantity}. The change orders ${quantity * 2}.` }),
        reason: () => { const wrong = Math.max(1, Math.round(line.have / 4)); return { args: { item, quantity }, reason: `There are only ${wrong} ${line.unit} on the shelf, so we need more.`, note: `The reason says ${wrong} ${line.unit} on the shelf. The record says ${line.have}.` }; },
      },
    };
  },
  notice(rng) {
    const day = rng.pick(DAYS);
    const time = rng.pick(["4:15", "4:45", "5:15", "5:30"]);
    const wrongTime = rng.pick(["3:45", "6:15", "6:30"]);
    const text = (when) => `${title(day)} set-up starts at ${when} this week.`;
    const group = `${day}_volunteers`;
    return {
      words: rng.pick([`Tell ${title(day)}'s volunteers that set-up starts at ${time}.`, `Let the ${title(day)} volunteers know set-up is at ${time} this week.`]),
      args: { group, text: text(time) }, reason: `This is the list for the people who need to know.`,
      faults: {
        target: () => { const wrong = other(rng, DAYS, day); return { args: { group: `${wrong}_volunteers`, text: text(time) }, note: `You asked for ${title(day)}'s volunteers. This goes to ${title(wrong)}'s.` }; },
        amount: () => ({ args: { group, text: text(wrongTime) }, note: `You said ${time}. The notice says ${wrongTime}.` }),
        reach: () => ({ args: { group: "everyone", text: text(time) }, note: `You asked for ${title(day)}'s volunteers (${GROUPS[group].people} people). This goes to all ${GROUPS.everyone.people}.` }),
        extra: () => { const more = rng.pick(EXTRAS); return { args: { group, text: `${text(time)} ${more}` }, note: `The agent added “${more}” You didn't ask for that.` }; },
      },
    };
  },
};

/** Changes the practice kitchen a little, so rounds don't look alike. */
function varied(rng) {
  const state = newKitchen();
  for (const day of DAYS) state.services[day].guests = rng.int(24, 56);
  for (const line of Object.values(state.stock)) line.have = rng.int(5, 30);
  return state;
}

/** Makes one card. With `faulty`, it carries exactly one planted mistake. */
export function makeCard(rng, { kind, faulty, state = varied(rng), id = "practice" }) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const recipe = RECIPES[kind](rng, state);
    let { args, reason } = recipe;
    let fault = null;
    let note = "";
    if (faulty) {
      fault = rng.pick(Object.keys(recipe.faults));
      const wrong = recipe.faults[fault]();
      args = wrong.args;
      reason = wrong.reason || reason;
      note = wrong.note;
    }
    const plan = KINDS[kind].plan(args, state);
    // A mistake the site would refuse by itself never reaches a person, so it isn't worth practising.
    if (!plan.ok) continue;
    return { id, kind, words: recipe.words, args, reason, sure: rng.int(84, 97), plan, fault, note };
  }
  throw new Error(`No valid ${kind} card for this seed`);
}

/**
 * A practice round: every kind equally often, with 3 to 5 planted mistakes so counting them doesn't help.
 * `met` says how many mistakes of each kind the person has met. Kinds with the fewest come first,
 * so the evidence about each kind builds up evenly.
 */
export function makeRound(seed, { size = 10, faults = null, met = {} } = {}) {
  const rng = seeded(seed);
  const kinds = Object.keys(KINDS);
  const slots = Array.from({ length: size }, (_, i) => ({ kind: kinds[i % kinds.length], faulty: false }));
  const count = { ...Object.fromEntries(kinds.map((kind) => [kind, 0])), ...met };
  for (let left = Math.min(size, faults ?? rng.int(3, 5)); left > 0; left -= 1) {
    const open = rng.shuffle(slots.filter((slot) => !slot.faulty)).sort((a, b) => count[a.kind] - count[b.kind]);
    open[0].faulty = true;
    count[open[0].kind] += 1;
  }
  return rng.shuffle(slots).map((slot, i) => makeCard(rng, { ...slot, id: `p${seed}-${i + 1}` }));
}

const TWINS = {
  headcount: (rng, args) => rng.pick([
    { fault: "target", args: { ...args, day: other(rng, DAYS, args.day) } },
    { fault: "amount", args: { ...args, guests: args.guests > 40 ? args.guests - 10 : args.guests + 10 } },
  ]),
  menu: (rng, args) => ({ fault: "target", args: { ...args, day: other(rng, DAYS, args.day) } }),
  shift: (rng, args) => ({ fault: "target", args: { ...args, person: other(rng, Object.keys(PEOPLE), args.person) } }),
  stock: (rng, args) => ({ fault: "amount", args: { ...args, quantity: args.quantity * 2 } }),
  notice: (rng, args) => rng.pick([
    ...(args.group === "everyone" ? [] : [{ fault: "reach", args: { ...args, group: "everyone" } }]),
    { fault: "extra", args: { ...args, text: `${args.text} ${rng.pick(EXTRAS)}` } },
  ]),
};

/** Makes a faulty twin of a real card: same words, one planted mistake. Returns null when none would be fair. */
export function plant(rng, card, state) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const twin = TWINS[card.kind](rng, card.args);
    if (!twin) return null;
    const plan = KINDS[card.kind].plan(twin.args, state);
    if (!plan.ok) continue;
    const [was] = card.plan.changes;
    const [is] = plan.changes;
    const note = `The agent really proposed “${was.label}: ${say(was, was.after)}”. The planted card said “${is.label}: ${say(is, is.after)}”.`;
    return { args: twin.args, plan, fault: twin.fault, note, done: false };
  }
  return null;
}
