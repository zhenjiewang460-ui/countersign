// Shared pieces for the tests: the real site files, a scripted model and a make-believe web.

import { readFile } from "node:fs/promises";
import { Kitchen } from "../site/lib/kitchen.js";
import { Pass } from "../site/lib/pass.js";
import { CheckRecord } from "../site/lib/record.js";
import { ActionRegistry } from "../site/runtime/actions.js";
import { loadNetwork, parseNetwork, pickNetwork } from "../site/runtime/network.js";
import { PeerPolicy } from "../site/runtime/peers.js";
import { AgentRuntime } from "../site/runtime/runner.js";
import { registerActions } from "../site/site-actions.js";

export const siteFile = (name, folder = "site") => readFile(new URL(`../${folder}/${name}`, import.meta.url), "utf8");

export async function siteNetwork(folder = "site", name = "saltmarsh_kitchen", links = {}) {
  const manifest = parseNetwork(await siteFile("agent-manifest.json", folder));
  const entry = pickNetwork(manifest, name);
  return { manifest, entry, network: loadNetwork(parseNetwork(await siteFile(entry.hocon, folder)), { name, frontMan: entry.front_man, links }) };
}

/** Plays fixed steps per agent. A step is a text, or a list of [tool, args]. It keeps every request it got. */
export class ScriptModel {
  origin = "https://router.test";
  model = "script";
  seen = [];

  constructor(script) {
    this.script = Object.fromEntries(Object.entries(script).map(([agent, steps]) => [agent, [...steps]]));
  }

  async complete({ agent, messages, tools, signal }) {
    signal?.throwIfAborted();
    this.seen.push({ agent, messages: structuredClone(messages), tools: tools.map((t) => t.name) });
    let step = this.script[agent]?.shift() ?? "ok";
    if (typeof step === "function") step = await step({ messages, tools, signal });
    if (typeof step === "string") return { text: step, toolCalls: [] };
    return { text: "", toolCalls: step.map(([name, args], i) => ({ id: `t${this.seen.length}_${i}`, type: "function", function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) } })) };
  }

  /** The results an agent got back from its tools, newest request first. */
  results(agent) {
    return this.seen.findLast((s) => s.agent === agent).messages.filter((m) => m.role === "tool").map((m) => JSON.parse(m.content));
  }
}

/** A tiny network for tests that need something the site doesn't have. */
export const tiny = (tools, extra = {}, name = "tiny") => loadNetwork({ tools, ...extra }, { name, frontMan: tools[0].name });

export async function rig({ model, network, gate = {}, manifest = {}, links = {}, limits, fetchImpl, selfId = null }) {
  const kitchen = new Kitchen();
  const record = new CheckRecord(null);
  const pass = new Pass(kitchen, { gates: () => record.gates, seed: 1 });
  const actions = new ActionRegistry();
  registerActions(actions, { kitchen, pass, record });
  const events = [];
  const runtime = new AgentRuntime({
    network: network || (await siteNetwork()).network, model, actions, policy: new PeerPolicy(manifest), links, limits, fetchImpl, selfId,
    gate: { propose: (call) => pass.propose(call), confirm: () => false, consent: () => "decline", ...gate },
    onEvent: (event) => events.push(event),
  });
  return { runtime, kitchen, pass, record, actions, events };
}

/** A make-believe web: a map from URL to an object, a text or a function. It logs every request. */
export function web(pages) {
  const log = [];
  const fetchImpl = async (url, options = {}) => {
    log.push({ url: String(url), options });
    const page = pages[String(url)];
    if (page === undefined) return new Response("no", { status: 404 });
    const body = typeof page === "function" ? await page(options) : page;
    return body instanceof Response ? body : new Response(typeof body === "string" ? body : JSON.stringify(body), { headers: { "content-type": "application/json" } });
  };
  return { fetchImpl, log };
}
