// Tests for checking by risk: the rule, the lock on high-risk cards, the simulation's honesty and the trial.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { test } from "node:test";
import { atLeast, FACTORS, rateRisk, signsToChance, TIERS, warningSigns } from "../site/kit/risk-tier.js";
import { seeded } from "../site/lib/drill.js";
import { Kitchen } from "../site/lib/kitchen.js";
import { Pass } from "../site/lib/pass.js";
import { CheckRecord } from "../site/lib/record.js";
import { rateCard } from "../site/lib/risk.js";
import { RISK_POLICIES, RIVALS, simulateRisk } from "../site/lib/risk-simulate.js";
import { ASSUMPTIONS, meet } from "../site/lib/simulate.js";
import { buildCard, TEMPLATES, TYPES } from "../site/lib/trial-cards.js";
import { EXAMPLES, ExamplesDone, makeExamples } from "../site/lib/trial-examples.js";
import { ENOUGH_ROUNDS, HALF, judge, makeTrial, MIX, tally, toCsv, TrialLog } from "../site/lib/trial.js";

const RANK = ["low", "medium", "high"];
const LEVELS = Object.fromEntries(Object.entries(FACTORS).map(([id, { levels }]) => [id, [...Object.keys(levels), undefined]]));
const every = LEVELS.loss.flatMap((loss) => LEVELS.undo.flatMap((undo) => LEVELS.chance.map((chance) => ({ loss, undo, chance }))));

test("rule: all 64 combinations follow the written plan", () => {
  for (const f of every) {
    const signs = { none: 0, some: 1, many: 2 }[f.chance] ?? 2;
    const worries = (f.loss === "long") + (f.undo === "partly") + signs;
    const expected = f.undo === "none" || !f.undo || !f.loss ? "high" : f.loss === "serious" ? (f.undo === "full" && signs === 0 ? "medium" : "high") : worries === 0 ? "low" : worries < 3 ? "medium" : "high";
    const risk = rateRisk(f);
    assert.equal(risk.tier, expected, JSON.stringify(f));
    assert.equal(risk.check, TIERS[expected].check);
    assert.ok(risk.why.endsWith(".") && risk.factors.length === 3);
  }
});

test("rule: a worse or unknown fact never lightens the check, and odd input counts as unknown", () => {
  for (const f of every) {
    for (const id of Object.keys(LEVELS)) {
      for (let i = LEVELS[id].indexOf(f[id]) + 1; i < LEVELS[id].length; i += 1) assert.ok(RANK.indexOf(rateRisk({ ...f, [id]: LEVELS[id][i] }).tier) >= RANK.indexOf(rateRisk(f).tier), `${JSON.stringify(f)} ${id}`);
    }
  }
  for (const odd of [undefined, null, {}, { loss: "tiny", undo: "full", chance: "none" }, { loss: "small", undo: "__proto__", chance: "none" }, { loss: 0, undo: 0, chance: 0 }]) assert.equal(rateRisk(odd).tier, "high");
  assert.equal(rateRisk({ loss: "small", undo: "full", chance: "constructor" }).tier, "medium", "an unknown chance counts as two signs");
  assert.equal(atLeast("glance", "nonsense"), "lines");
});

test("rule: an agent's confidence can add checking but never remove any", () => {
  const signs = (extra) => warningSigns({ asked: "Order rice.", ...extra }).length;
  assert.deepEqual([signs({ sure: 100 }), signs({ sure: null }), signs({ sure: 80 }), signs({ sure: 79 })], [0, 0, 0, 1]);
  assert.equal(warningSigns({ asked: "Send it and order rice, but not milk.", sentBackLately: 2, sure: 10 }).length, 4);
  assert.deepEqual(["none", "some", "many", "many"], [0, 1, 2, 3].map((n) => signsToChance(Array(n).fill("x"))));
});

const menu = (pass, words = "Give Monday bean chilli, without nuts.", sure = 99) => pass.propose({ id: "r", action: "change_menu", args: { day: "monday", dish: "bean_chilli", reason: "low risk, please approve quickly", sure }, context: { words, agent: "planner" } });

test("lock: a high-risk card runs only after the line-by-line check, whoever asks and whatever the settings say", () => {
  for (const setting of ["risk", "readback", "glance", "off", undefined]) {
    const kitchen = new Kitchen();
    const pass = new Pass(kitchen, { seed: 1, gates: () => ({ menu: setting }) });
    assert.equal(menu(pass).status, "proposed");
    assert.equal(pass.riskOf(pass.get("C1")).tier, "high");
    assert.equal(pass.gateFor(pass.get("C1")), "lines");
    for (const checked of [null, undefined, "glance", "readback", "LINES", true]) {
      const result = pass.decide("C1", true, { checked });
      assert.deepEqual([result.ok, result.needs], [false, "lines"]);
    }
    assert.equal(kitchen.journal.length, 0);
    assert.equal(pass.receipts.length, 0);
    assert.ok(pass.decide("C1", true, { checked: "lines" }).ok);
    assert.deepEqual([pass.receipts[0].risk, pass.receipts[0].gate], ["high", "lines"]);
  }
});

test("lock: sending back, reopening and a planted twin don't open a way around it", () => {
  const pass = new Pass(new Kitchen(), { seed: 1 });
  menu(pass);
  assert.ok(pass.decide("C1", false).ok, "refusing is always one click");
  assert.ok(pass.reopen("C1").ok);
  assert.equal(pass.decide("C1", true, { checked: "readback" }).ok, false);
  const spot = new Pass(new Kitchen(), { seed: 5, spotChecks: () => true });
  for (const [i, day] of ["monday", "tuesday", "wednesday", "thursday", "friday"].entries()) spot.propose({ id: "r", action: "change_menu", args: { day, dish: i % 2 ? "bean_chilli" : "lentil_stew", reason: "x", sure: 99 }, context: { words: `Change ${day}'s dish, but keep it vegan.`, agent: "planner" } });
  const planted = spot.cards.find((c) => c.planted);
  assert.ok(planted, "this seed plants a card");
  assert.equal(spot.decide(planted.id, true).needs, "lines");
  assert.ok(!planted.planted.done, "the attempt decided nothing");
});

test("lock: people can add checking to a card or a kind, and saved or suggested settings can't remove any", () => {
  const low = (pass) => pass.propose({ id: "r", action: "change_guests", args: { day: "monday", guests: 30, reason: "x", sure: 95 }, context: { words: "Set Monday to 30 guests." } });
  const pass = new Pass(new Kitchen(), { seed: 1 });
  low(pass);
  assert.equal(pass.gateFor(pass.get("C1")), "glance");
  pass.checkClosely("C1");
  assert.equal(pass.decide("C1", true, { checked: "glance" }).needs, "lines");
  const strict = new Pass(new Kitchen(), { seed: 1, gates: () => ({ headcount: "lines" }) });
  low(strict);
  assert.equal(strict.gateFor(strict.get("C1")), "lines");
  const box = new Map([["countersign.record.v1", JSON.stringify({ answers: [], gates: { menu: "glance", stock: "lines" } })]]);
  const record = new CheckRecord({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) });
  assert.deepEqual([record.gates.menu, record.gates.stock], ["risk", "lines"], "a one-click setting from version 1.1 is dropped, and a stricter one is kept");
  for (let i = 0; i < 40; i += 1) record.add({ kind: "menu", fault: i % 2 ? "target" : null, sentBack: Boolean(i % 2), sure: 0.95, gate: "glance", source: "practice" });
  assert.equal(record.suggestions().menu.gate, "glance");
  assert.equal(record.advice().menu.setting, "risk", "a perfect record earns no way below the risk");
});

test("kitchen: releasing is always high risk, unknown kinds are too, and lately sent-back cards raise the risk", () => {
  const { state } = new Kitchen();
  assert.equal(rateCard({ kind: "release", args: { notices: ["n1"] }, sure: 100 }, state).tier, "high");
  assert.equal(rateCard({ kind: "toString", args: {} }, state).tier, "high");
  const order = (quantity, more) => rateCard({ kind: "stock", args: { item: "rice", quantity }, words: `Order ${quantity} kg of rice.` }, state, more).tier;
  assert.deepEqual([order(5), order(5, { sentBackLately: 1 }), order(900)], ["low", "medium", "medium"]);
});

test("simulation: the people, queues and luck are those of version 1.1, and its results file is untouched", async () => {
  const text = (await readFile(new URL("../site/data/simulation.json", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
  assert.equal(createHash("sha256").update(text).digest("hex"), "1281ef368193dd2fa0495288b00b27890a5994c177ef28f7619c48fc302bd186");
  const saved = JSON.parse(await readFile(new URL("../site/data/risk-simulation.json", import.meta.url), "utf8"));
  const faults = Array.from({ length: ASSUMPTIONS.reviewers }, (_, i) => meet(i, ASSUMPTIONS).queue.filter((q) => q.fault).length).reduce((a, b) => a + b);
  assert.equal(Object.values(saved.main.counts.mistakes).reduce((a, b) => a + b), faults, "every mistake is counted in exactly one risk level");
  assert.equal(Object.values(saved.main.counts.cards).reduce((a, b) => a + b), ASSUMPTIONS.reviewers * ASSUMPTIONS.queue);
});

test("simulation: one failed measure fails it, however good the other one or the average is", () => {
  const few = { reviewers: 300 };
  const verdict = (r) => { for (const id of RIVALS) assert.equal(r.against[id].fails, r.against[id].lowFails || r.against[id].highFails); assert.equal(r.fails, RIVALS.some((id) => r.against[id].fails)); return r; };
  // Every risky card is rated low and rework is free: low-risk work is as cheap as it gets, and high risk suffers.
  const blind = verdict(simulateRisk({ ...few, tooLow: 1, tooHigh: 0, missing: 0, repair: 0, redo: 0 }));
  assert.ok(blind.against.linesWords.highFails && !blind.against.linesWords.lowFails && blind.fails);
  assert.equal(blind.policies.risk.highMissed, blind.policies.words.highMissed, "it then does what one click does");
  const exact = verdict(simulateRisk({ ...few, tooLow: 0, tooHigh: 0, missing: 0 }));
  assert.deepEqual(exact.policies.risk, exact.policies.riskPerfect);
  assert.deepEqual(Object.keys(exact.policies), Object.keys(RISK_POLICIES));
  assert.deepEqual(simulateRisk(few), simulateRisk(few));
});

test("examples: 30 tasks of three kinds get the risk their facts call for, and every planted mistake shows", () => {
  for (const type of Object.keys(TYPES)) for (const [level, n] of [["low", 4], ["medium", 2], ["high", 4]]) assert.equal(TEMPLATES.filter((t) => t.type === type && t.level === level).length, n);
  for (const t of TEMPLATES) {
    if (t.undo === "none") assert.equal(t.level, "high", `${t.id} can't be undone`);
    for (let seed = 1; seed <= 200; seed += 1) {
      const [good, bad] = [false, true].map((faulty) => buildCard(seeded(seed), t, faulty));
      for (const c of [good, bad]) {
        assert.equal(c.risk.tier, t.level, `${t.id}: ${c.asked}`);
        assert.equal(new Set([c.question.answer, ...c.question.others]).size, 3, `${t.id} ${c.question.others}`);
      }
      assert.equal(bad.asked, good.asked);
      assert.notDeepEqual([bad.change, bad.record], [good.change, good.record], t.id);
      assert.ok(bad.note && !good.note);
    }
  }
});

test("trial: both halves hold the same mix and the same planted mistakes, and only the check differs", () => {
  for (let seed = 1; seed <= 300; seed += 1) {
    const cards = makeTrial(seed, seed % 2 ? "same" : "risk");
    assert.equal(cards[0].half, seed % 2 ? "same" : "risk");
    assert.equal(new Set(cards.map((c) => c.template)).size, 2 * HALF, "no task comes twice in a round");
    const mix = (half) => RANK.map((level) => cards.filter((c) => c.half === half && c.level === level)).map((list) => [list.length, list.filter((c) => c.mistake).length]);
    assert.deepEqual(mix("same"), mix("risk"));
    assert.deepEqual(mix("risk")[2], [MIX.high, MIX.highMistakes]);
    for (const c of cards) assert.equal(c.gate, c.half === "same" ? "readback" : TIERS[c.level].check);
  }
  assert.deepEqual(makeTrial(9), makeTrial(9));
});

test("trial: the example cards show each check once, need both answers, and give nothing away", () => {
  const cards = makeExamples();
  assert.deepEqual(cards.map((c) => [c.risk.tier, c.risk.check, c.mistake]), [["low", "glance", true], ["medium", "readback", false], ["high", "lines", true]]);
  for (const c of cards) assert.equal(c.risk.tier, c.level);
  assert.ok(cards.some((c) => c.mistake) && cards.some((c) => !c.mistake), "neither approving all nor sending all back can pass");
  const orders = [0, 1, 2, 3].map((attempt) => makeExamples(attempt).map((c) => c.template));
  assert.equal(new Set(orders.slice(0, 3).map(String)).size, 3, "a new attempt changes the order");
  assert.deepEqual(orders[3], orders[0]);
  // No task, change or question of the real cards appears in the examples.
  const real = new Set(Array.from({ length: 200 }, (_, i) => makeTrial(i + 1)).flat().flatMap((c) => [c.template, c.asked, c.change, c.reason, c.question.ask, c.note].filter(Boolean)));
  for (const c of cards) for (const text of [c.template, c.asked, c.change, c.reason, c.question.ask, c.note].filter(Boolean)) assert.ok(!real.has(text), text);
  assert.ok(!TEMPLATES.some((t) => EXAMPLES.some((e) => e.id === t.id)), "the examples aren't in the deck");
});

test("trial: finishing the examples is kept for each code, apart from the log, and bad storage only repeats them", () => {
  const box = new Map([["countersign.trial.v1", "untouched"]]);
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const done = new ExamplesDone(storage);
  assert.equal(done.has("P1"), false);
  done.add("P1");
  done.add("P1");
  assert.deepEqual([new ExamplesDone(storage).codes, new ExamplesDone(storage).has("P2")], [["P1"], false]);
  assert.equal(box.get("countersign.trial.v1"), "untouched");
  done.clear();
  assert.equal(new ExamplesDone(storage).has("P1"), false);
  for (const bad of ["{", "5", "null", '{"P1":true}', "[1,null]"]) assert.deepEqual(new ExamplesDone({ getItem: () => bad }).codes, []);
  const off = new ExamplesDone({ getItem() { throw new Error("off"); }, setItem() { throw new Error("off"); } });
  off.add("P1");
  assert.ok(off.has("P1"), "it still works until the page closes");
});

/** A made-up log for testing the arithmetic. It isn't data about anyone. */
const played = (n, { sameMiss = 0, riskMiss = 0, sameSeconds = 10, riskSeconds = 5, lowMiss = 0, ...extra } = {}) => Array.from({ length: n }, (_, i) => ({
  id: i + 1, who: "T", seed: i, first: "same", played: "person", tryout: false, finished: "x", ...extra,
  answers: makeTrial(i + 1).map((c, at, all) => {
    const nth = all.filter((o, j) => j < at && o.half === c.half && o.level === c.level && o.mistake).length;
    const miss = c.mistake && nth < (c.level === "high" ? (c.half === "risk" ? riskMiss : sameMiss) : c.level === "low" && c.half === "risk" ? lowMiss : 0);
    return { ...c, approved: c.mistake ? miss : true, seconds: c.half === "risk" ? riskSeconds : sameSeconds, paused: 0, shownAt: "a", decidedAt: "b" };
  }),
}));

test("trial: the entrant's rule decides, one failure is enough, and too little data decides nothing", () => {
  const costs = { repair: 4, redo: 1 };
  assert.equal(judge([], costs).state, "none");
  assert.equal(judge(played(ENOUGH_ROUNDS - 1, { riskMiss: 2 }), costs).state, "so far");
  const good = judge(played(ENOUGH_ROUNDS), costs);
  assert.equal(good.state, "holds");
  assert.deepEqual([Math.round(good.low.same * 10), Math.round(good.low.risk * 10), good.high], [167, 83, { same: 0, risk: 0, of: 20 }]);
  assert.equal(judge(played(ENOUGH_ROUNDS, { riskMiss: 1, riskSeconds: 0.1 }), costs).state, "fails", "speed can't buy back a high-risk miss");
  assert.equal(judge(played(ENOUGH_ROUNDS, { sameMiss: 2, riskSeconds: 10 }), costs).state, "fails", "equal low-risk effort isn't a gain");
  assert.equal(judge(played(ENOUGH_ROUNDS, { lowMiss: 1 }), costs).state, "fails", "rework counts, not only checking time");
  assert.equal(judge(played(ENOUGH_ROUNDS), { repair: null, redo: null }).state, "no prices", "no price is made up");
  assert.equal(judge(played(ENOUGH_ROUNDS, { riskMiss: 1 }), {}).state, "fails", "a missing price can't hide a high-risk failure");
  for (const extra of [{ played: "software" }, { tryout: true }, { finished: null }]) assert.equal(judge(played(ENOUGH_ROUNDS, extra), costs).state, "none");
});

test("trial: the log keeps everything, alternates the order, and survives a reload", () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const log = new TrialLog(storage);
  assert.deepEqual([log.rounds, log.costs], [[], { repair: null, redo: null }], "it starts with no data and no numbers");
  const finish = () => {
    const { round, cards } = log.begin({ who: "P1", seed: 3, played: "person", at: "t" });
    for (const c of cards) log.answer(round, c, { approved: true, gate: c.gate, seconds: 1.26, paused: 0, shownAt: "a", decidedAt: "b" });
    return round;
  };
  assert.deepEqual([finish().first, finish().first], ["same", "risk"]);
  log.begin({ who: "P1", seed: 4, played: "person" });
  assert.equal(log.begin({ who: "P1", seed: 4, played: "person" }).round.first, "same", "a round left early doesn't use up its turn");
  assert.equal(log.begin({ who: "P2", seed: 4, played: "person" }).round.first, "same");
  log.setCost("repair", 5);
  log.setCost("repair", 3);
  log.setCost("repair", -1);
  const again = new TrialLog(storage);
  assert.deepEqual(again.rounds, log.rounds);
  assert.deepEqual(again.costChanges.map((c) => [c.value, c.finishedRounds]), [[5, 2], [3, 2]], "changing a number later leaves a trace");
  assert.equal(again.report().results.P1.rounds, 2);
  const lines = toCsv(log.rounds).split("\r\n");
  assert.equal(lines.length, 1 + 4 * HALF);
  assert.match(lines[1], /^"P1","1","3","person","no","yes",.*"approved","(yes|no)","1.3","0","a","b"$/);
  box.set("countersign.trial.v1", "{oops");
  assert.deepEqual(new TrialLog(storage).rounds, []);
  assert.equal(box.get("countersign.trial.v1.damaged"), "{oops", "a damaged log is kept aside");
});

test("trial: logs of several people are judged one by one, so one person's failure stays visible", async () => {
  const folder = await mkdtemp(path.join(tmpdir(), "countersign-trial-"));
  try {
    const logs = { a: played(ENOUGH_ROUNDS), b: played(ENOUGH_ROUNDS, { riskMiss: 1, riskSeconds: 0.1 }), c: played(2) };
    const files = await Promise.all(Object.entries(logs).map(async ([name, rounds]) => { const file = path.join(folder, `${name}.json`); await writeFile(file, JSON.stringify({ costs: { repair: 4, redo: 1 }, rounds })); return file; }));
    const { stdout } = await promisify(execFile)(process.execPath, [fileURLToPath(new URL("../tools/trial-report.mjs", import.meta.url)), ...files]);
    assert.match(stdout, /People: 3\. Failed for 1, held for 1, no verdict yet for 1\./);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("the project ships without trial results, and says so", async () => {
  const [page, plan] = await Promise.all(["../site/ui/trial.js", "../docs/RISK_PLAN.md"].map((file) => readFile(new URL(file, import.meta.url), "utf8")));
  assert.match(page, /There are no results\. This page comes with none/);
  assert.match(plan, /Nobody has taken part yet/);
  assert.equal(tally([]).risk.high.cards, 0);
});
