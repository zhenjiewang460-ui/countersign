// Tests for the parts that help a person decide: the late word check, the costs, the rivals in the
// simulation, the free practice component, and the model client's manners.

import assert from "node:assert/strict";
import { test } from "node:test";
import { MISTAKES, makeRound as makeOwnRound, readCards, score } from "../site/kit/approval-drill.js";
import { COSTS, byConfidence, measure, mustStop, weigh } from "../site/lib/calibration.js";
import { Kitchen } from "../site/lib/kitchen.js";
import { Pass } from "../site/lib/pass.js";
import { CheckRecord } from "../site/lib/record.js";
import { POLICIES, simulate, wordCheckFinds } from "../site/lib/simulate.js";
import { RouterModel } from "../site/runtime/model.js";
import { headersFor, readHeaders, serve } from "../tools/serve.mjs";
import { ScriptModel, rig, siteFile, siteNetwork, web } from "./helpers.mjs";

const notice = (pass, group, words = "Tell Friday's volunteers that set-up starts at 5:15.") => pass.propose({ id: "r", action: "hold_notice", args: { group, text: "Friday set-up starts at 5:15.", reason: "x y z", sure: 96 }, context: { words, agent: "planner" } });

test("word check: objects to a real card that strays from the words, and never to a planted one", () => {
  const pass = new Pass(new Kitchen(), { seed: 1 });
  notice(pass, "everyone");
  notice(pass, "friday_volunteers");
  assert.match(pass.doubts("C1")[0], /reaches everyone/);
  assert.deepEqual(pass.doubts("C2"), []);
  pass.decide("C1", true, { doubts: pass.doubts("C1") });
  assert.match(pass.receipts[0].approved_despite[0], /reaches everyone/);
  const spot = new Pass(new Kitchen(), { seed: 5, spotChecks: () => true });
  for (let i = 0; i < 9; i += 1) notice(spot, "friday_volunteers", `Tell Friday's volunteers that set-up starts at 5:15. ${i}`) && spot.decide(`C${i + 1}`, false);
  const planted = spot.cards.find((c) => c.planted && !c.planted.done) || spot.cards.find((c) => c.planted);
  assert.ok(planted, "this seed plants a card");
  planted.planted.done = false;
  assert.deepEqual(spot.doubts(planted.id), [], "or it would give the plant away");
});

test("word check: agents can't see what it says, so they can't tell the person first", async () => {
  const { runtime, pass } = await rig({ model: new ScriptModel({ kitchen_lead: [[["website_read_board", {}]], "ok"] }) });
  notice(pass, "everyone");
  await runtime.send("hello");
  assert.doesNotMatch(JSON.stringify(runtime.model.seen), /doubt|reaches everyone/);
});

test("a card sent back by mistake can return once, with fresh numbers", () => {
  const kitchen = new Kitchen();
  const pass = new Pass(kitchen, { seed: 1 });
  const set = (guests) => pass.propose({ id: "r", action: "change_guests", args: { day: "monday", guests, reason: "because", sure: 90 }, context: { words: "w" } });
  set(30);
  set(40);
  assert.equal(pass.reopen("C1").ok, false, "it is still waiting");
  pass.decide("C1", false);
  pass.decide("C2", true);
  assert.ok(pass.reopen("C1").ok);
  assert.equal(pass.get("C1").plan.changes[0].before, 40);
  assert.equal(pass.reopen("C1").ok, false);
  assert.equal(pass.reopen("C2").ok, false, "an approved card is undone, not reopened");
  assert.equal(kitchen.journal.length, 1);
});

test("releasing without a list means every held notice, and still asks", async () => {
  const asked = [];
  const model = new ScriptModel({ kitchen_lead: [[["website_release_notices", {}]], [["website_release_notices", {}]], "done"] });
  const { runtime, kitchen } = await rig({ model, gate: { confirm: ({ args }) => { asked.push(args); return true; } } });
  await runtime.send("Release the held notices.");
  assert.equal(asked.length, 1, "the second try has nothing to release, so nobody is asked");
  assert.equal(kitchen.held().length, 0);
  assert.match(model.results("kitchen_lead")[1].reason, /No notices are being held/);
});

const answer = (sentBack, fault, sure = 0.75) => ({ kind: "menu", fault: fault ? "target" : null, sentBack, sure, gate: "glance" });

test("costs: the send-back point, the two do-nothing rivals and the pay-off agree with sums done by hand", () => {
  const m = measure([...Array(3).fill(answer(true, true)), answer(false, true), ...Array(5).fill(answer(false, false)), answer(true, false)]);
  const w = weigh(m, COSTS);
  assert.equal(w.sureEnough, 1 - 2 / 32);
  assert.equal(w.approveAll, 300);
  assert.equal(w.sendBackAll, 180);
  // 1 of 4 missed reads as 1.5/5 and 1 of 6 sent back as 1.5/7, so no rate is ever exactly 0 or 1.
  assert.ok(Math.abs(w.you - (100 * 0.1 * 0.3 * 30 + 100 * 0.9 * (1.5 / 7) * 2)) < 1e-9);
  assert.ok(Math.abs(mustStop(m, COSTS, 13) - (13 / 60) / (0.1 * 0.3 * 30)) < 1e-9);
  assert.ok(mustStop(m, { missed: 5, oneIn: 50 }, 13) > 1, "rare, cheap mistakes can't pay for slow checks");
  assert.equal(weigh(measure([]), COSTS).you, null, "nobody is judged without practice");
  assert.equal(mustStop(measure([]), COSTS, 5), null);
});

test("costs: only sensible figures are kept, and clearing the record resets them", () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const record = new CheckRecord(storage);
  for (const bad of [0, -5, NaN, Infinity, 1e9, "7"]) assert.equal(record.setCost("missed", bad), false);
  assert.equal(record.setCost("__proto__", 5), false);
  assert.ok(record.setCost("missed", 12.5));
  assert.equal(new CheckRecord(storage).costs.missed, 12.5);
  new CheckRecord(storage).clear();
  assert.deepEqual(new CheckRecord(storage).costs, { ...COSTS });
});

test("confidence: each level is compared with results, and spot checks aren't counted", () => {
  const rows = byConfidence([answer(true, true, 0.95), answer(false, true, 0.95), answer(false, false, 0.5), answer(true, true, null)]);
  assert.deepEqual(rows.map((r) => [r.level, r.seen, r.right, r.approved, r.approvedWrong]), [[0.95, 2, 1, 1, 1], [0.75, 0, 0, 0, 0], [0.5, 1, 1, 1, 0]]);
});

test("simulation: the rivals behave as they must, whatever the numbers turn out to be", () => {
  const few = { reviewers: 300 };
  const p = simulate(few).policies;
  assert.deepEqual(Object.keys(p).sort(), Object.keys(POLICIES).sort());
  assert.ok(p.best.missedPer100 <= p.shuffled.missedPer100, "perfect knowledge can't do worse than chance");
  assert.ok(p.lines.missedPer100 < p.readback.missedPer100 && p.readback.missedPer100 < p.glance.missedPer100);
  const blind = simulate({ ...few, finds: 0, leaning: 1 }).policies;
  assert.equal(blind.words.missedPer100, blind.glance.missedPer100, "a check that finds nothing, and that nobody leans on, changes nothing");
  assert.equal(blind.shipped.missedPer100, blind.countersign.missedPer100);
  const useless = simulate({ ...few, missLeft: { glance: 1, readback: 1, lines: 1 } }).policies;
  assert.ok(useless.lines.missedPer100 > useless.glance.missedPer100, "checks that don't help only tire people");
  assert.equal(simulate({ ...few, repair: 0, redo: 0 }).policies.lines.totalMinutes, p.lines.minutes);
});

test("simulation: the word check's finds are measured on practice cards, and it never objects to a good one", () => {
  const finds = wordCheckFinds({ cards: 200, seed: 99 });
  assert.ok(Object.values(finds).every((w) => w.good === 0));
  assert.equal(finds.shift.faulty, 0, "it can't see a wrong person, and the page says so");
  assert.ok(finds.notice.faulty > 0.6);
});

const OWN = ["asked,change,record,reason", "\"Refund order 4417, 25 euros.\",\"Refund on order 4417: 0 becomes 25\",\"Paid, late\",", "Move Tuesday to 9:30,Tuesday stand-up: 9:00 becomes 9:30,,", "Tell the Lisbon team,Message to the Lisbon team,,", "\"Say \"\"hi\"\"\nto Bo\",Says hi to Bo,,", ",no words,,"].join("\r\n");

test("kit: reads CSV and JSON, and reports what it can't use", () => {
  const { cards, problems } = readCards(OWN);
  assert.equal(cards.length, 4);
  assert.deepEqual([cards[0].asked, cards[0].record, cards[3].asked], ["Refund order 4417, 25 euros.", "Paid, late", "Say \"hi\"\nto Bo"]);
  assert.match(problems[0], /Card 5/);
  assert.deepEqual(readCards(JSON.stringify(cards)).cards, cards);
  for (const bad of ["", "[1,", "{\"a\":1}", "a,b\n1,2"]) assert.ok(readCards(bad).problems.length && !readCards(bad).cards.length);
  assert.equal(readCards(JSON.stringify([{ asked: "x", change: "y", __proto__: { z: 1 }, extra: 1 }, null, 7])).cards.length, 1);
});

test("kit: in 500 rounds every planted card differs from the right one, and every other card is untouched", () => {
  const { cards } = readCards(OWN);
  const kinds = new Set();
  for (let seed = 1; seed <= 500; seed += 1) {
    const round = makeOwnRound(cards, { seed });
    assert.ok(round.some((c) => c.mistake) && round.some((c) => !c.mistake));
    for (const card of round) {
      const right = cards.find((c) => c.asked === card.asked);
      assert.equal(card.change !== right.change, Boolean(card.mistake));
      if (card.mistake) kinds.add(card.mistake);
    }
  }
  assert.deepEqual([...kinds].sort(), Object.keys(MISTAKES).sort());
  assert.deepEqual(makeOwnRound(cards, { seed: 3 }), makeOwnRound(cards, { seed: 3 }));
  assert.throws(() => makeOwnRound(cards.slice(1)), /at least 4/);
  const round = makeOwnRound(cards, { seed: 3 });
  const perfect = score(round, round.map((c) => Boolean(c.mistake)));
  assert.equal(perfect.caught, perfect.mistakes);
  assert.equal(perfect.blocked, 0);
  assert.ok(perfect.likely[0] < 0.6 && perfect.likely[1] === 1, "a perfect score on few cards is still uncertain");
});

test("kit: the file stands alone and other sites may load it", async () => {
  const text = await siteFile("kit/approval-drill.js");
  assert.doesNotMatch(text.replace(/^\/\/.*$/gm, ""), /\bimport\b|\bfetch\b|localStorage|document\b/);
  const rules = readHeaders(await siteFile("_headers"));
  assert.equal(headersFor(rules, "/kit/approval-drill.js")["Access-Control-Allow-Origin"], "*");
  assert.equal(headersFor(rules, "/app.js")["Access-Control-Allow-Origin"], undefined);
  assert.match(headersFor(rules, "/")["Content-Security-Policy"], /frame-ancestors 'none'/);
});

test("published headers: the partner's check can be framed, and its page can't", async () => {
  const rules = readHeaders(await siteFile("_headers", "partner-site"));
  assert.equal(headersFor(rules, "/action-bridge.html")["Content-Security-Policy"], undefined);
  assert.match(headersFor(rules, "/")["Content-Security-Policy"], /frame-ancestors 'none'/);
  const { port, close } = await serve(new URL("../partner-site/", import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/, ""));
  try {
    assert.equal((await fetch(`http://localhost:${port}/_headers`)).status, 404);
    assert.equal((await fetch(`http://localhost:${port}/..%2fsite%2fapp.js`)).status, 404);
  } finally {
    await close();
  }
});

const reply = (text) => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
const ask = (options, fetchImpl) => new RouterModel({ baseUrl: "https://r.test/v1", model: "m", key: "k", retryMs: 1, ...options, fetchImpl }).complete({ messages: [], tools: [] });

test("model: a busy provider gets one more try, and a refusal gets none", async () => {
  const run = async (...statuses) => {
    let calls = 0;
    const result = await ask({}, async () => { const status = statuses[calls]; calls += 1; return status === 200 ? reply("hi") : new Response("no", { status }); }).then((r) => r.text, (e) => e.message);
    return [calls, result];
  };
  assert.deepEqual(await run(429, 200), [2, "hi"]);
  assert.deepEqual((await run(429, 429, 200)).slice(0, 1), [2]);
  assert.match((await run(401, 200))[1], /refused the key/);
  assert.equal((await run(401, 200))[0], 1);
  const stop = new AbortController();
  const waiting = new RouterModel({ baseUrl: "https://r.test", model: "m", key: "k", retryMs: 60000, fetchImpl: async () => new Response("", { status: 429 }) }).complete({ messages: [], tools: [], signal: stop.signal });
  setTimeout(() => stop.abort(new Error("stopped")), 10);
  await assert.rejects(waiting, /stopped/, "Stop works during the pause");
});

test("model: Anthropic gets the header that browsers need, others don't, and a local server needs no key", async () => {
  const seen = [];
  const fetchImpl = async (url, { headers }) => { seen.push(headers); return reply("ok"); };
  await ask({ baseUrl: "https://api.anthropic.com/v1" }, fetchImpl);
  await ask({}, fetchImpl);
  await ask({ baseUrl: "https://api.anthropic.com.evil.test/v1" }, fetchImpl);
  await ask({ baseUrl: "http://localhost:11434/v1", key: "", needsKey: false }, fetchImpl);
  assert.deepEqual(seen.map((h) => h["anthropic-dangerous-direct-browser-access"]), ["true", undefined, undefined, undefined]);
  assert.equal(seen[3].Authorization, undefined);
});

test("permissions: a standing yes can be taken back, and the next contact asks again", async () => {
  const origin = "https://peer.test";
  const pages = { [`${origin}/agent-manifest.json`]: { networks: [{ name: "helper", front_man: "x", hocon: "./helper.json" }] }, [`${origin}/links.json`]: {}, [`${origin}/helper.json`]: { tools: [{ name: "x", function: { description: "d" }, instructions: "i" }] } };
  const asked = [];
  const step = [["outside_reader", { request: "hi" }]];
  const { network } = await siteNetwork("site", "saltmarsh_kitchen", { outside_reader: `${origin}/helper` });
  const { runtime } = await rig({
    model: new ScriptModel({ kitchen_lead: [step, "a", step, "b", step, "c"], x: ["1", "2", "3"] }), fetchImpl: web(pages).fetchImpl, manifest: { allowed_peers: [origin] }, links: { outside_reader: `${origin}/helper` },
    network,
    gate: { consent: (r) => { asked.push(r.origin); return "session"; } },
  });
  await runtime.send("one");
  await runtime.send("two");
  assert.deepEqual([asked.length, runtime.approvals], [1, [origin]]);
  runtime.revoke(origin);
  assert.deepEqual(runtime.approvals, []);
  await runtime.send("three");
  assert.equal(asked.length, 2);
});
