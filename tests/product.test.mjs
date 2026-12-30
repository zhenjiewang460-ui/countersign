// Tests for the kitchen, the cards, the practice rounds and the measuring.

import assert from "node:assert/strict";
import { test } from "node:test";
import { measure, probit, suggest, verdict, wilson } from "../site/lib/calibration.js";
import { compareTexts, compareWords } from "../site/lib/compare.js";
import { FAULTS, makeRound, plant, seeded } from "../site/lib/drill.js";
import { GuideModel, parseChanges } from "../site/lib/guide.js";
import { DAYS, DISHES, GROUPS, KINDS, Kitchen, PEOPLE, newKitchen } from "../site/lib/kitchen.js";
import { Pass } from "../site/lib/pass.js";
import { CheckRecord } from "../site/lib/record.js";
import { rig, siteFile } from "./helpers.mjs";

/** A random change of any kind that the site accepts right now, or null. */
function randomChange(rng, kitchen) {
  const kind = rng.pick(Object.keys(KINDS));
  const day = rng.pick(DAYS);
  const args = { headcount: () => ({ day, guests: rng.int(1, 60) }), menu: () => ({ day, dish: rng.pick(Object.keys(DISHES)) }), shift: () => ({ day, person: rng.pick(Object.keys(PEOPLE)) }), stock: () => ({ item: rng.pick(Object.keys(kitchen.state.stock)), quantity: rng.int(1, 60) }), notice: () => ({ group: rng.pick(Object.keys(GROUPS)), text: `Note ${rng.int(1, 99)}` }) }[kind]();
  const plan = kitchen.plan(kind, args);
  return plan.ok ? { kind, args, changes: plan.changes } : null;
}

test("undo: 300 random histories, undone in random order, always return to the first state", () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const rng = seeded(seed);
    const kitchen = new Kitchen();
    const ids = [];
    for (let i = 0; i < 12; i += 1) {
      const change = randomChange(rng, kitchen);
      if (change) ids.push(kitchen.commit(change).entry.id);
    }
    for (const id of rng.shuffle(ids)) {
      if (!kitchen.journal.find((e) => e.id === id).undone) assert.ok(kitchen.undo(id, { cascade: true }).ok);
    }
    assert.deepEqual(kitchen.state, newKitchen(), `seed ${seed}`);
  }
});

test("undo: a later change to the same thing blocks a plain undo, and a release can't be undone", () => {
  const kitchen = new Kitchen();
  const set = (guests) => kitchen.commit({ kind: "headcount", args: {}, changes: kitchen.plan("headcount", { day: "monday", guests }).changes }).entry.id;
  const [first, second] = [set(30), set(31)];
  assert.match(kitchen.undo(first).reason, /later in #2/);
  assert.deepEqual(kitchen.undo(first, { cascade: true }).undone, [second, first]);
  const note = kitchen.commit({ kind: "notice", args: {}, changes: kitchen.plan("notice", { group: "cooks", text: "Hi" }).changes }).entry.id;
  const release = kitchen.release(["n2"]).entry.id;
  for (const id of [note, release]) assert.match(kitchen.undo(id, { cascade: true }).reason, /can't be undone/);
  assert.equal(kitchen.release(["n2"]).ok, false, "a notice can't go out twice");
});

const card = (pass, guests = 30, day = "monday") => pass.propose({ id: "r", action: "change_guests", args: { day, guests, reason: "because", sure: 90 }, context: { words: "w", agent: "planner" } });

test("cards: proposing changes nothing, approval runs exactly the card, and a card is decided once", () => {
  const kitchen = new Kitchen();
  const pass = new Pass(kitchen, { seed: 1 });
  assert.equal(card(pass).card, "C1");
  assert.equal(card(pass).status, "refused", "the same proposal twice is refused");
  assert.deepEqual(kitchen.state, newKitchen());
  assert.ok(pass.decide("C1", true).ok);
  assert.equal(kitchen.state.services.monday.guests, 30);
  assert.equal(pass.decide("C1", true).ok, false);
  assert.equal(kitchen.journal.length, 1);
  assert.deepEqual(pass.receipts.map((r) => [r.decision, r.ran, r.args]), [["approved", true, { day: "monday", guests: 30 }]]);
});

test("cards: if the kitchen moved while a card waited, approval stops and shows the new numbers", () => {
  const kitchen = new Kitchen();
  const pass = new Pass(kitchen, { seed: 1 });
  card(pass, 30);
  card(pass, 40);
  pass.decide("C2", true);
  const result = pass.decide("C1", true);
  assert.equal(result.ok, false);
  assert.match(result.reason, /look again/);
  assert.equal(kitchen.state.services.monday.guests, 40);
  assert.equal(pass.get("C1").plan.changes[0].before, 40);
  assert.ok(pass.decide("C1", true).ok);
});

test("spot checks: off by default, a planted card never runs, and the real card follows it", () => {
  const off = new Pass(new Kitchen(), { seed: 5 });
  for (let i = 0; i < 20; i += 1) card(off, 20 + i);
  assert.ok(off.cards.every((c) => !c.planted));
  for (const approve of [true, false]) {
    const kitchen = new Kitchen();
    const answers = [];
    const pass = new Pass(kitchen, { seed: 5, spotChecks: () => true, onAnswer: (a) => answers.push(a) });
    for (let i = 0; i < 8; i += 1) card(pass, 20 + i);
    const planted = pass.cards.find((c) => c.planted);
    assert.notDeepEqual(pass.face(planted).plan.changes, planted.plan.changes);
    const result = pass.decide(planted.id, approve);
    assert.equal(result.planted, true);
    assert.equal(result.caught, !approve);
    assert.deepEqual(kitchen.state, newKitchen());
    assert.equal(answers.length, 1);
    assert.deepEqual(pass.face(planted).plan.changes, planted.plan.changes);
    assert.equal(planted.status, "waiting");
  }
});

test("practice: in 400 rounds every card passes the site's checks, and every planted mistake is a real one", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 400; seed += 1) {
    const round = makeRound(seed);
    const faulty = round.filter((c) => c.fault);
    assert.equal(round.length, 10);
    assert.ok(faulty.length >= 3 && faulty.length <= 5);
    for (const kind of Object.keys(KINDS)) assert.equal(round.filter((c) => c.kind === kind).length, 2);
    for (const c of round) {
      assert.ok(c.plan.ok);
      assert.equal(Boolean(c.note), Boolean(c.fault));
      const [change] = c.plan.changes;
      const { words } = c;
      const askedDay = DAYS.find((d) => words.toLowerCase().includes(d));
      // An independent reading of the card, which doesn't use the drill's own labels.
      const number = Number(words.match(/\b\d+\b(?!:)/)?.[0]);
      const without = ["dairy", "egg", "celery", "gluten"].find((a) => new RegExp(`(no|without) ${a}`).test(words));
      const wrong = (askedDay && c.args.day && c.args.day !== askedDay)
        || (c.kind === "headcount" && c.args.guests !== number)
        || (c.kind === "stock" && (c.args.quantity !== number || !words.includes(c.args.item)))
        || (c.kind === "shift" && !words.includes(c.args.person))
        || (c.kind === "menu" && DISHES[c.args.dish].contains.includes(without))
        || (c.kind === "notice" && (c.args.group !== `${askedDay}_volunteers` || c.args.text.match(/\d:\d\d/)[0] !== words.match(/\d:\d\d/)[0] || !c.args.text.endsWith("this week.")))
        || (c.kind === "headcount" && /is at/.test(c.reason) && !c.reason.includes(` ${change.before} guests now`))
        || (c.kind === "shift" && /over from/.test(c.reason) && !c.reason.includes(`over from ${change.before} `))
        || (c.kind === "stock" && /There are/.test(c.reason) && !c.reason.includes(` ${c.plan.record[0][1]} on the shelf`));
      assert.equal(Boolean(wrong), Boolean(c.fault), `seed ${seed} ${c.id} ${c.fault} ${words} ${change.label} ${c.reason}`);
      if (c.fault) seen.add(c.fault);
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(FAULTS).sort());
  assert.deepEqual(makeRound(7), makeRound(7));
});

test("practice: the agent's stated confidence says nothing about whether a card is right", () => {
  const cards = Array.from({ length: 800 }, (_, i) => makeRound(i + 1)).flat();
  const mean = (list) => list.reduce((sum, c) => sum + c.sure, 0) / list.length;
  assert.ok(Math.abs(mean(cards.filter((c) => c.fault)) - mean(cards.filter((c) => !c.fault))) < 0.5);
});

test("spot checks: a planted twin always differs from the real card", () => {
  const kitchen = new Kitchen();
  const rng = seeded(3);
  for (let i = 0; i < 500; i += 1) {
    const change = randomChange(rng, kitchen);
    if (!change) continue;
    const twin = plant(rng, { ...change, plan: kitchen.plan(change.kind, change.args) }, kitchen.state);
    if (twin) assert.notDeepEqual(twin.plan.changes, change.changes);
  }
});

const answers = (caught, faulty, blocked, good, kind = "menu") => [
  ...Array.from({ length: faulty }, (_, i) => ({ kind, fault: "target", sentBack: i < caught, sure: 0.75 })),
  ...Array.from({ length: good }, (_, i) => ({ kind, fault: null, sentBack: i < blocked, sure: 0.75 })),
];

test("measuring: known values of probit, Wilson, d-prime and Brier", () => {
  for (const [p, z] of [[0.5, 0], [0.975, 1.959964], [0.841344746, 1], [0.01, -2.326348]]) assert.ok(Math.abs(probit(p) - z) < 1e-5);
  const [low, high] = wilson(8, 10);
  assert.ok(Math.abs(low - 0.4902) < 0.001 && Math.abs(high - 0.9433) < 0.001);
  assert.deepEqual(wilson(0, 0), [0, 1]);
  assert.ok(Math.abs(measure(answers(2, 4, 3, 6)).sensitivity) < 1e-9, "treating good and bad cards alike scores zero");
  assert.ok(measure(answers(4, 4, 0, 6)).sensitivity > 2);
  assert.equal(measure(answers(4, 4, 0, 6)).brier, 0.0625);
});

test("measuring: over-trust, under-trust and a good fit are told apart", () => {
  const id = (...n) => verdict(measure(answers(...n))).id;
  assert.equal(id(1, 5, 0, 5), "over");
  assert.equal(id(5, 5, 4, 5), "under");
  assert.equal(id(1, 5, 4, 5), "mixed");
  assert.equal(id(5, 5, 0, 5), "matched");
  assert.equal(id(1, 2, 0, 5), "unknown");
});

test("suggestions: less checking must be earned, one lucky card isn't enough, and nothing applies itself", () => {
  assert.equal(suggest(measure(answers(1, 1, 0, 5))).menu.gate, "readback");
  assert.equal(suggest(measure(answers(0, 4, 0, 5))).menu.gate, "lines");
  const great = suggest(measure(answers(10, 10, 0, 10)));
  assert.equal(great.menu.gate, "glance");
  assert.equal(great.stock.gate, "readback", "a kind never tested keeps its question");
  const record = new CheckRecord(null);
  for (const a of answers(10, 10, 0, 10)) record.add({ ...a, gate: "glance" });
  assert.equal(record.suggestions().menu.gate, "glance");
  assert.equal(record.gates.menu, "risk");
});

test("record: answers given with extra checking don't count as evidence that less is needed", () => {
  const record = new CheckRecord(null);
  for (const a of answers(10, 10, 0, 0)) record.add({ ...a, gate: "readback" });
  assert.equal(record.baseline().faulty, 0);
  assert.equal(record.suggestions().menu.gate, "readback");
});

test("record: saved data is read back, and damaged data is ignored", () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  new CheckRecord(storage).setGate("menu", "lines");
  assert.equal(new CheckRecord(storage).gates.menu, "lines");
  box.set("countersign.record.v1", "{oops");
  assert.equal(new CheckRecord(storage).gates.menu, "risk");
  box.set("countersign.record.v1", JSON.stringify({ answers: [{ kind: "__proto__", gate: "glance" }], gates: { menu: "off" } }));
  assert.deepEqual(new CheckRecord(storage).answers, []);
  assert.equal(new CheckRecord(storage).gates.menu, "risk");
});

test("comparing: finds wrong days, numbers and reach, and stays quiet otherwise", () => {
  assert.match(compareWords("Set Wednesday to 24 guests.", "Wednesday guests: 41 becomes 42"), /request says 24/);
  assert.match(compareWords("Set Wednesday to 24 guests.", "Friday guests: 41 becomes 24"), /names friday/);
  assert.match(compareWords("Tell Friday's volunteers it starts at 5:15.", "Held notice to Everyone on the list: “Friday starts at 5:15.”"), /reaches everyone/);
  assert.deepEqual(compareTexts("Set Wednesday to 24 guests.", "Wednesday guests: 41 becomes 24").problems, []);
  const both = "Set Wednesday to 24 guests and order 20 kg of rice.";
  for (const change of ["Rice on order: 0 kg becomes 20 kg", "Rice on order 20", "Wednesday guests: 41 becomes 24"]) assert.deepEqual(compareTexts(both, change).problems, [], "half of a longer request is not a mistake");
  assert.match(compareWords(both, "Rice on order: 0 kg becomes 40 kg"), /change says 40/);
});

test("scripted guide: runs the real network from request to card, and says it isn't AI", async () => {
  const run = async (text, before = () => {}) => {
    const r = await rig({ model: new GuideModel(), gate: { confirm: () => true } });
    before(r);
    return { ...r, answer: await r.runtime.send(text) };
  };
  const two = await run("Set Wednesday to 24 guests and order 20 kg of rice.");
  assert.deepEqual(two.pass.waiting().map((c) => c.args), [{ day: "wednesday", guests: 24 }, { item: "rice", quantity: 20 }]);
  assert.match((await run("Write me a poem")).answer, /not an AI/);
  assert.match((await run("Release the held notices.")).answer, /can't be undone/);
  assert.match((await run("Set Monday to 99 guests")).answer, /seats 60/);
  assert.match((await run("How well am I checking?")).answer, /haven't met any/);
  const checked = await run("Check card C1", ({ pass }) => pass.propose({ id: "r", action: "hold_notice", args: { group: "everyone", text: "Friday set-up starts at 5:15.", reason: "x y z", sure: 96 }, context: { words: "Tell Friday's volunteers that set-up starts at 5:15." } }));
  assert.match(checked.answer, /reaches everyone/);
  const board = { days: Object.fromEntries(DAYS.map((d) => [d, { lead: "Ines", dish_name: "X", guests: 1 }])), stock: newKitchen().stock, lists: Object.fromEntries(Object.entries(GROUPS)) };
  assert.deepEqual(parseChanges("Ask Bea to lead Friday.", board).map(([, a]) => [a.day, a.person]), [["friday", "Bea"]]);
});

test("page: the words on the page and the published files hold no key, no tracker and no outside script", async () => {
  for (const folder of ["site", "partner-site"]) {
    const html = await siteFile("index.html", folder);
    assert.match(html, /default-src 'none'; script-src 'self'/);
    assert.doesNotMatch(html, /<script(?![^>]*src="app\.js")|style=|on(click|load)=|src="http/);
    for (const mark of ["key", "key-save", "input", "send"]) assert.match(html, new RegExp(`data-agent-check="${mark}"`));
  }
});

test("page: every text and control colour pair meets WCAG AA in both themes", async () => {
  const css = await siteFile("styles.css");
  const colour = (name, theme) => {
    const value = css.match(new RegExp(`--${name}: (?:light-dark\\((#\\w+), (#\\w+)\\)|(#\\w+))`));
    return value[3] || value[theme === "light" ? 1 : 2];
  };
  const light = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const pairs = [["ink", "bg", 4.5], ["ink", "panel", 4.5], ["soft", "bg", 4.5], ["soft", "panel", 4.5], ["blue", "bg", 4.5], ["blue", "panel", 4.5], ["on-blue", "blue", 4.5], ["red", "bg", 4.5], ["paper-ink", "white", 4.5], ["paper-ink", "yellow", 4.5], ["paper-ink", "pink", 4.5], ["line", "bg", 3], ["line", "panel", 3], ["good", "bg", 3]];
  for (const theme of ["light", "dark"]) for (const [a, b, least] of pairs) assert.ok(ratio(colour(a, theme), colour(b, theme)) >= least, `${a} on ${b} in ${theme}: ${ratio(colour(a, theme), colour(b, theme)).toFixed(2)}`);
});
