// Conformance tests for the runtime. Each name starts with the section of MVP Profile 0.3 it covers.

import assert from "node:assert/strict";
import { test } from "node:test";
import { ActionRegistry, checkSchema, runAction } from "../site/runtime/actions.js";
import { CallCollector, RouterModel } from "../site/runtime/model.js";
import { filterPrivate, loadNetwork, parseNetwork, pickNetwork } from "../site/runtime/network.js";
import { PeerPolicy, loadPeer, readPeerUrl } from "../site/runtime/peers.js";
import { LIMITS } from "../site/runtime/runner.js";
import { ScriptModel, rig, siteFile, siteNetwork, tiny, web } from "./helpers.mjs";

const agent = (name, tools = [], extra = {}) => ({ name, instructions: `You are ${name}.`, tools, ...extra });
const PEER = "https://peer.test/second_reader";
const peerPages = async () => ({
  "https://peer.test/agent-manifest.json": await siteFile("agent-manifest.json", "partner-site"),
  "https://peer.test/second_reader.network.json": await siteFile("second_reader.network.json", "partner-site"),
  "https://peer.test/links.json": await siteFile("links.json", "partner-site"),
});

// Section 2: the network file

test("2.1 both published networks load, and every action they name exists with the effect the manifest states", async () => {
  const { network, manifest } = await siteNetwork();
  const { actions } = await rig({ model: new ScriptModel({}) });
  const used = new Set([...network.agents.values()].flatMap((a) => a.tools.filter((t) => t.kind === "action").map((t) => t.ref)));
  assert.deepEqual([...used].sort(), actions.list().map((a) => a.name).sort());
  for (const { name, effect } of actions.list()) assert.ok(manifest.actions.effects[effect].includes(name), `${name} is ${effect}`);
  assert.deepEqual([...manifest.actions.agentTools].sort(), [...used].sort());
  assert.equal((await siteNetwork("partner-site", "second_reader")).network.agents.size, 2);
});

test("2.1 a broken network is refused before any model call", () => {
  const load = (doc, frontMan = "a") => () => loadNetwork(doc, { name: "n", frontMan });
  assert.throws(load({ tools: [] }), /tools list/);
  assert.throws(load({ tools: [agent("a"), agent("a")] }), /two agents/);
  assert.throws(load({ tools: [agent("a", ["ghost"])] }), /"ghost" is not/);
  assert.throws(load({ tools: [agent("a")] }, "b"), /front agent "b"/);
  assert.throws(load({ tools: [{ name: "a", instructions: "Use ${SECRET}" }] }), /unresolved/);
  assert.throws(() => parseNetwork("tools = [ ]"), /resolved JSON/);
});

test("2.2 published code is never run: a coded tool is refused", () => {
  assert.throws(() => tiny([agent("a", ["calc"]), { name: "calc", class: "calc.Calc" }]), /never runs published code/);
});

test("3.3 a network is found by its exact name, never a nearby one", () => {
  const manifest = { networks: [{ name: "reader", front_man: "a", hocon: "a.json" }, { name: "reader2", front_man: "a", hocon: "b.json" }] };
  assert.equal(pickNetwork(manifest, "reader").hocon, "a.json");
  assert.throws(() => pickNetwork(manifest, "Reader"), /0 times/);
  assert.throws(() => pickNetwork({ networks: [manifest.networks[0], manifest.networks[0]] }, "reader"), /2 times/);
});

// Section 3.1: running it

test("3.1 agents delegate, tools run in order and the front agent answers", async () => {
  const model = new ScriptModel({
    kitchen_lead: [[["planner", { request: "Set Monday to 30." }]], "One card waits."],
    planner: [[["website_read_board", {}]], [["website_change_guests", { day: "monday", guests: 30, reason: "It is 34 now.", sure: 90 }]], "Made C1."],
  });
  const { runtime, kitchen, pass } = await rig({ model });
  assert.equal(await runtime.send("Set Monday to 30."), "One card waits.");
  assert.equal(model.results("planner")[1].status, "proposed");
  assert.equal(model.results("kitchen_lead")[0].answer, "Made C1.");
  assert.equal(pass.waiting()[0].words, "Set Monday to 30.", "the card quotes the person, not the agent");
  assert.equal(kitchen.state.services.monday.guests, 34, "nothing changed before approval");
});

test("5 a write never runs without a decision, whatever the gate answers", async () => {
  let ran = 0;
  const actions = new ActionRegistry();
  actions.register({ name: "w", description: "", effect: "write", inputSchema: { type: "object", properties: {} }, execute: () => { ran += 1; } });
  for (const answer of [undefined, null, true, { status: "proposed" }, { ran: true, status: "succeeded" }]) {
    const result = await runAction(actions.get("w"), {}, { gate: { propose: () => answer }, human: (ask) => ask() });
    assert.equal(result.ran === true && ran > 0, false);
  }
  assert.equal((await runAction(actions.get("w"), {}, { gate: {}, human: (ask) => ask() })).status, "refused");
  assert.equal(ran, 0);
});

test("5 an irreversible action runs only on a clear yes, and shows its exact arguments", async () => {
  for (const [answer, status] of [[false, "cancelled"], ["yes", "cancelled"], [undefined, "cancelled"], [true, "succeeded"]]) {
    const asked = [];
    const model = new ScriptModel({ kitchen_lead: [[["website_release_notices", { ids: ["n1"] }]], "done"] });
    const { runtime, kitchen } = await rig({ model, gate: { confirm: (call) => { asked.push(call); return answer; } } });
    await runtime.send("Release it");
    assert.equal(model.results("kitchen_lead")[0].status, status);
    assert.equal(model.results("kitchen_lead")[0].ok, answer === true ? undefined : false);
    assert.deepEqual(asked[0].args, { ids: ["n1"] });
    assert.equal(kitchen.state.outbox.n1.status, answer === true ? "released" : "held");
  }
});

test("5 a release that can't happen is refused without asking the person", async () => {
  let asked = 0;
  const model = new ScriptModel({ kitchen_lead: [[["website_release_notices", { ids: ["n9"] }]], "done"] });
  const { runtime } = await rig({ model, gate: { confirm: () => { asked += 1; return true; } } });
  await runtime.send("Release n9");
  assert.equal(model.results("kitchen_lead")[0].status, "refused");
  assert.equal(asked, 0);
});

test("5 an unclear outcome is called unknown and is not repeated", async () => {
  let tries = 0;
  const actions = new ActionRegistry();
  actions.register({ name: "x", description: "", effect: "irreversible", inputSchema: { type: "object", properties: {} }, execute: () => { tries += 1; throw new Error("line dropped"); } });
  const result = await runAction(actions.get("x"), {}, { gate: { confirm: () => true }, human: (ask) => ask() });
  assert.equal(result.status, "unknown");
  assert.equal(result.ran, null);
  assert.match(result.reason, /Do not repeat/);
  assert.equal(tries, 1);
});

test("3.1 bad arguments and unknown tools come back as refusals the agent can read", async () => {
  const model = new ScriptModel({ planner: [], kitchen_lead: [[["website_read_board", { x: 1 }], ["nope", {}], ["website_read_board", "{bad"]], "sorry"] });
  const { runtime } = await rig({ model });
  await runtime.send("hello");
  assert.deepEqual(model.results("kitchen_lead").map((r) => r.status), ["refused", "refused", "refused"]);
});

test("schema checks cover types, ranges, lists, missing and extra fields", () => {
  const schema = { type: "object", required: ["n"], additionalProperties: false, properties: { n: { type: "integer", minimum: 1, maximum: 5 }, d: { enum: ["a"] }, l: { type: "array", items: { type: "string", maxLength: 2 } } } };
  assert.deepEqual(checkSchema(schema, { n: 3, d: "a", l: ["ab"] }), []);
  for (const bad of [{}, { n: 1.5 }, { n: 0 }, { n: 6 }, { n: "3" }, { n: 1, d: "b" }, { n: 1, l: ["abc"] }, { n: 1, extra: true }, { n: 1, __proto__x: 1 }]) assert.ok(checkSchema(schema, bad).length, JSON.stringify(bad));
});

// Section 3.1 and 5: limits

test("3.1 steps, depth, agent calls and loops all end, and a network can't raise the limits", async () => {
  const forever = () => [["b", { request: "again" }]];
  const loop = tiny([agent("a", ["b"]), agent("b", ["a"])], { max_steps: 9999 });
  const spin = new ScriptModel({});
  spin.complete = async ({ agent: name }) => ({ text: "", toolCalls: [{ id: "1", type: "function", function: { name: name === "a" ? "b" : "a", arguments: '{"request":"x"}' } }] });
  const deep = await rig({ model: spin, network: loop });
  assert.equal(deep.runtime.limits.steps, LIMITS.steps);
  await assert.rejects(deep.runtime.send("go"), /levels deep/);

  const steps = await rig({ model: new ScriptModel({ a: Array(50).fill(forever) }), network: tiny([agent("a", ["b"]), agent("b")], { max_steps: 3 }) });
  await assert.rejects(steps.runtime.send("go"), /all 3 steps/);
  const calls = await rig({ model: new ScriptModel({ a: Array(50).fill(forever) }), network: tiny([agent("a", ["b"]), agent("b")]), limits: { agentCalls: 4 } });
  await assert.rejects(calls.runtime.send("go"), /4 agent calls/);
});

test("3.1 Stop ends the work at once, and the next message works", async () => {
  const model = new ScriptModel({ kitchen_lead: [({ signal }) => new Promise((_, reject) => { signal.addEventListener("abort", () => reject(signal.reason)); }), "fine"] });
  const { runtime } = await rig({ model });
  const running = runtime.send("one");
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  runtime.stop();
  await assert.rejects(running, /Stopped by the visitor/);
  assert.equal(await runtime.send("two"), "fine");
});

test("5 the clock stops while a person reads a question", async () => {
  const model = new ScriptModel({ kitchen_lead: [[["website_release_notices", { ids: ["n1"] }]], "done"] });
  const { runtime } = await rig({ model, limits: { seconds: 0.15 }, gate: { confirm: () => new Promise((resolve) => { setTimeout(() => resolve(true), 400); }) } });
  assert.equal(await runtime.send("release"), "done");
});

// Section 3.2: partners

test("3.2 a partner is asked for first, then fetched, and its agents run here without this site's actions", async () => {
  const net = web(await peerPages());
  const order = [];
  const model = new ScriptModel({ kitchen_lead: [[["outside_reader", { request: "Asked: a. Change: b." }]], "done"], reader: [[["website_compare_texts", { asked: "a", change: "b" }]], "No problem."] });
  const { runtime, events } = await rig({
    model, links: { outside_reader: PEER }, manifest: { allowed_peers: ["https://peer.test"] },
    fetchImpl: (...args) => { order.push("fetch"); return net.fetchImpl(...args); },
    gate: { consent: (request) => { order.push("ask"); assert.equal(request.origin, "https://peer.test"); assert.equal(request.request, "Asked: a. Change: b."); return "allow"; } },
  });
  await runtime.send("Ask outside");
  assert.equal(order[0], "ask");
  const [result] = model.results("kitchen_lead");
  assert.equal(result.status, "answered");
  assert.equal(result.from, PEER);
  const reader = model.seen.find((s) => s.agent === "reader");
  assert.deepEqual(reader.tools, ["doubter"], "the partner's action isn't offered here, and neither is ours");
  assert.doesNotMatch(JSON.stringify(reader.messages), /Ask outside/, "the partner's agents never see the chat");
  assert.ok(events.some((e) => e.type === "agent.start" && e.site === PEER));
});

test("3.2 a no sends nothing, a session yes is asked once, and an unlisted origin is never asked about", async () => {
  const pages = await peerPages();
  const ask = [[["outside_reader", { request: "x" }]], "done"];
  const run = async (decision, allowed) => {
    const net = web(pages);
    let asked = 0;
    const model = new ScriptModel({ kitchen_lead: [...ask, ...ask] });
    const { runtime } = await rig({ model, links: { outside_reader: PEER }, manifest: { allowed_peers: allowed }, fetchImpl: net.fetchImpl, gate: { consent: () => { asked += 1; return decision; } } });
    await runtime.send("one");
    await runtime.send("two");
    return { asked, fetched: net.log.length, status: model.results("kitchen_lead").at(-1).status };
  };
  assert.deepEqual(await run("decline", ["https://peer.test"]), { asked: 2, fetched: 0, status: "cancelled" });
  assert.deepEqual(await run("session", ["https://peer.test"]), { asked: 1, fetched: 6, status: "answered" });
  assert.deepEqual(await run("allow", []), { asked: 0, fetched: 0, status: "refused" });
});

test("3.2 a partner that calls back here is stopped", async () => {
  const self = "https://home.test/saltmarsh_kitchen";
  const pages = {
    "https://peer.test/agent-manifest.json": { networks: [{ name: "second_reader", front_man: "r", hocon: "r.json" }] },
    "https://peer.test/r.json": { tools: [agent("r", [self])] },
  };
  const model = new ScriptModel({ kitchen_lead: [[["outside_reader", { request: "x" }]], "done"], r: [[["ask_saltmarsh_kitchen", { request: "back" }]], "gave up"] });
  const { runtime } = await rig({ model, selfId: self, links: { outside_reader: PEER }, manifest: { allowed_peers: ["https://peer.test"] }, fetchImpl: web(pages).fetchImpl, gate: { consent: () => "allow" } });
  await runtime.send("go");
  assert.match(model.results("r")[0].reason, /Stopped a loop/);
});

test("3.2 a partner's file on another origin needs its own yes, and addresses must be safe", async () => {
  const pages = { "https://peer.test/agent-manifest.json": { networks: [{ name: "n", front_man: "a", hocon: "https://cdn.test/n.json" }] }, "https://cdn.test/n.json": { tools: [agent("a")] } };
  const net = web(pages);
  await assert.rejects(loadPeer(readPeerUrl("https://peer.test/n"), { approve: async () => false, fetchImpl: net.fetchImpl }), /declined https:\/\/cdn\.test/);
  assert.equal((await loadPeer(readPeerUrl("https://peer.test/n"), { approve: async () => true, fetchImpl: net.fetchImpl })).agents.size, 1);
  assert.ok(net.log.every((r) => r.options.redirect === "error" && r.options.credentials === "omit"));
  for (const bad of ["http://peer.test/n", "https://u:p@peer.test/n", "https://peer.test/", "https://peer.test/n.json", "ftp://peer.test/n"]) assert.throws(() => readPeerUrl(bad), undefined, bad);
  assert.equal(new PeerPolicy({ allowed_peers: ["https://a.test"], peer_policy: { deny_origins: ["https://a.test"] } }).permits("https://a.test"), false);
});

test("3.2 private data stays here unless a rule names the field", async () => {
  assert.deepEqual(filterPrivate({ a: 1, b: 2 }, undefined), {});
  assert.deepEqual(filterPrivate({ a: 1, b: 2 }, ["*"]), {});
  assert.deepEqual(filterPrivate({ a: 1, b: 2 }, { a: true, b: false }), { a: 1 });
  assert.deepEqual(filterPrivate({ a: 1 }, { a: "z" }), { z: 1 });
  const model = new ScriptModel({ kitchen_lead: ["hi"] });
  const { runtime } = await rig({ model });
  runtime.setPrivate({ phone: "555-0100" });
  await runtime.send("hello");
  assert.doesNotMatch(JSON.stringify(model.seen), /555-0100/);
});

// Section 3.1: MCP

test("3.1 MCP tools are listed and called over HTTP, after the visitor agrees", async () => {
  const url = "https://tools.test/mcp";
  const calls = [];
  const net = web({ [url]: ({ body, headers }) => {
    const message = JSON.parse(body);
    calls.push([message.method, headers["Mcp-Session-Id"]]);
    const reply = (result, extra = {}) => new Response(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }), { headers: { "content-type": "application/json", ...extra } });
    if (message.method === "initialize") return reply({}, { "mcp-session-id": "s1" });
    if (message.method === "tools/list") return reply(message.params.cursor ? { tools: [{ name: "hidden" }] } : { tools: [{ name: "tide", inputSchema: { type: "object" } }], nextCursor: "2" });
    if (message.method === "tools/call") return new Response(`data: ${JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { content: [{ type: "text", text: "High at 6:10" }] } })}\n\n`, { headers: { "content-type": "text/event-stream" } });
    return new Response(null, { status: 202 });
  } });
  const model = new ScriptModel({ a: [[["tide", { port: "x" }]], "ok"] });
  const { runtime } = await rig({ model, network: tiny([agent("a", [{ url, tools: ["tide"] }])]), manifest: { allowed_peers: ["https://tools.test"] }, fetchImpl: net.fetchImpl, gate: { consent: () => "session" } });
  await runtime.send("tide?");
  assert.deepEqual(model.seen[0].tools, ["tide"]);
  assert.equal(model.results("a")[0].text, "High at 6:10");
  assert.deepEqual(calls.at(-1), ["tools/call", "s1"]);
});

test("3.1 a dropped MCP call is unknown, and a declined server gets no request", async () => {
  const url = "https://tools.test/mcp";
  const pages = { [url]: ({ body }) => {
    const m = JSON.parse(body);
    if (m.method === "tools/call") throw new Error("reset");
    return new Response(JSON.stringify({ id: m.id, result: m.method === "tools/list" ? { tools: [{ name: "book" }] } : {} }), { headers: { "content-type": "application/json" } });
  } };
  const run = async (decision) => {
    const net = web(pages);
    const model = new ScriptModel({ a: [[["book", {}]], "ok"] });
    const { runtime } = await rig({ model, network: tiny([agent("a", [url])]), manifest: { allowed_peers: ["https://tools.test"] }, fetchImpl: net.fetchImpl, gate: { consent: () => decision } });
    await runtime.send("book");
    return { status: model.results("a")[0].status, sent: net.log.length };
  };
  assert.equal((await run("session")).status, "unknown");
  assert.equal((await run("decline")).sent, 0);
});

// Section 4: the model and the key

const SECRET = "sk-test-not-a-real-key-123";

test("4 the key goes to the chosen router only, and never into the trace, an error or a partner request", async () => {
  const sent = [];
  let turn = 0;
  const router = async (url, options) => {
    sent.push({ url, options });
    turn += 1;
    if (turn === 1) return Response.json({ choices: [{ message: { content: null, tool_calls: [{ id: "1", type: "function", function: { name: "outside_reader", arguments: JSON.stringify({ request: `leak ${SECRET}` }) } }] } }] });
    if (turn === 2) return Response.json({ choices: [{ message: { content: "fine" } }] });
    return new Response(`bad key ${SECRET}`, { status: 401 });
  };
  const model = new RouterModel({ baseUrl: "https://router.test/v1/", model: "m", key: SECRET, fetchImpl: router });
  const net = web(await peerPages());
  const { runtime, events } = await rig({ model, links: { outside_reader: PEER }, manifest: { allowed_peers: ["https://peer.test"] }, fetchImpl: net.fetchImpl, gate: { consent: () => "allow" } });
  await assert.rejects(runtime.send("go"), (error) => !error.message.includes(SECRET) && /refused the key/.test(error.message));
  assert.ok(sent.every((r) => r.url === "https://router.test/v1/chat/completions" && r.options.headers.Authorization === `Bearer ${SECRET}` && r.options.redirect === "error"));
  assert.doesNotMatch(JSON.stringify(events), new RegExp(SECRET));
  assert.doesNotMatch(JSON.stringify(net.log), new RegExp(SECRET));
});

test("4 without a key no request is sent", async () => {
  let sent = 0;
  const model = new RouterModel({ baseUrl: "https://router.test", model: "m", fetchImpl: () => { sent += 1; } });
  await assert.rejects(model.complete({ messages: [], tools: [] }), { name: "SetupError" });
  assert.equal(sent, 0);
});

test("4 streamed text and tool calls are put together, even when cut at odd places", async () => {
  const events = [
    { choices: [{ delta: { content: "Hé" } }] }, { choices: [{ delta: { content: "llo" } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, id: "a", function: { name: "one", arguments: '{"x"' } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ":1}" } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 1, id: "b", function: { name: "two", arguments: "{}" } }] } }] },
  ];
  const bytes = new TextEncoder().encode(`${events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("")}data: [DONE]\n\n`);
  const body = new ReadableStream({ start(c) { for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7)); c.close(); } });
  const model = new RouterModel({ baseUrl: "https://r.test", model: "m", key: "k", fetchImpl: async () => new Response(body, { headers: { "content-type": "text/event-stream" } }) });
  const pieces = [];
  const reply = await model.complete({ messages: [], tools: [], onText: (t) => pieces.push(t) });
  assert.equal(reply.text, "Héllo");
  assert.deepEqual(pieces, ["Hé", "llo"]);
  assert.deepEqual(reply.toolCalls.map((c) => [c.id, c.function.name, c.function.arguments]), [["a", "one", '{"x":1}'], ["b", "two", "{}"]]);
  const same = new CallCollector();
  same.add({ index: 0, id: "a", function: { name: "f", arguments: "{}" } });
  same.add({ index: 0, id: "b", function: { name: "g", arguments: "{}" } });
  assert.equal(same.toMessage().length, 2, "a provider that repeats index 0 still gives two calls");
});
