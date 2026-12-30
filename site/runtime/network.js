// Reads a published agent network and refuses anything it cannot run safely.
// Spec: MVP Profile 0.3, sections 2.1, 2.2 and 3.1 ("Parse and validate").

export class NetworkError extends Error {
  constructor(problems) {
    super(`This agent network can't run: ${problems.join(" ")}`);
    this.name = "NetworkError";
    this.problems = problems;
  }
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isHttp = (text) => /^https?:\/\//i.test(text);
const isMcpUrl = (text) => isHttp(text) && (/\/mcp(\/|$|\?)/i.test(text) || /\/\/mcp\.|\.mcp\./i.test(text));

/** Turns file text into an object. Only resolved JSON is accepted, as section 2 allows. */
export function parseNetwork(text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (error) {
    throw new NetworkError([`the file is not resolved JSON (${error.message}).`]);
  }
  if (!isObject(doc)) throw new NetworkError(["the file is not a JSON object."]);
  return doc;
}

/**
 * Names the kind of one entry in an agent's `tools` list.
 * Returns {kind, ref, ...} or {problem}.
 */
function classify(entry, { byName, links, slots }) {
  if (isObject(entry)) {
    if (typeof entry.url !== "string" || !entry.url.trim()) return { problem: "a tool object has no url." };
    if (!isHttp(entry.url)) return { problem: `the MCP address "${entry.url}" is not a full http(s) URL.` };
    const only = Array.isArray(entry.tools) ? entry.tools.filter((name) => typeof name === "string") : null;
    return { kind: "mcp", ref: entry.url, only };
  }
  if (typeof entry !== "string" || !entry.trim()) return { problem: "a tool entry is neither a name nor an object." };
  if (byName.has(entry)) {
    const target = byName.get(entry);
    if (target.class) return { problem: `"${entry}" is a coded tool, and this runtime never runs published code.` };
    if (target.toolbox) {
      if (/^website_/.test(target.toolbox)) return { kind: "action", ref: target.toolbox.slice(8), as: entry };
      return { problem: `"${entry}" uses the toolbox tool "${target.toolbox}", which this runtime does not have.` };
    }
    return { kind: "agent", ref: entry };
  }
  if (/^website_/.test(entry)) return { kind: "action", ref: entry.slice(8), as: entry };
  if (isMcpUrl(entry)) return { kind: "mcp", ref: entry, only: null };
  if (isHttp(entry)) return { kind: "peer", ref: entry, as: null };
  if (typeof links[entry] === "string") return { kind: "peer", ref: links[entry], as: entry };
  if (slots.has(entry)) return { kind: "slot", ref: entry, as: entry };
  return { problem: `"${entry}" is not an agent, an action, a linked network or an MCP server.` };
}

function fillReplacements(text, strings) {
  let out = text;
  // Three passes cover definitions that mention each other, and always end.
  for (let pass = 0; pass < 3; pass += 1) {
    for (const [key, value] of Object.entries(strings)) out = out.split(`{${key}}`).join(value);
  }
  return out;
}

/**
 * Validates a parsed network and returns the form the runner uses.
 * Every problem is found before any model call.
 */
export function loadNetwork(doc, { name, frontMan, links = {} } = {}) {
  const problems = [];
  if (!name) problems.push("it has no name.");
  if (!Array.isArray(doc.tools) || doc.tools.length === 0) {
    throw new NetworkError(["its tools list is missing or empty."]);
  }
  const byName = new Map();
  for (const agent of doc.tools) {
    if (!isObject(agent) || typeof agent.name !== "string" || !agent.name) {
      problems.push("an agent has no name.");
    } else if (byName.has(agent.name)) {
      problems.push(`two agents are called "${agent.name}".`);
    } else {
      byName.set(agent.name, agent);
    }
  }
  if (JSON.stringify(doc).match(/\$\{[^}]*\}/)) problems.push("it still has an unresolved ${...} substitution.");
  const front = byName.get(frontMan);
  if (!front) problems.push(`the front agent "${frontMan}" is not in the network.`);
  else if (front.class || front.toolbox || !front.instructions) problems.push(`the front agent "${frontMan}" has no instructions to run on a model.`);

  const slotNames = Array.isArray(doc.link_slots) ? doc.link_slots : Object.keys(doc.link_slots || {});
  const context = { byName, links: { ...(isObject(doc.links) ? doc.links : {}), ...links }, slots: new Set(slotNames) };
  const strings = {};
  for (const [key, value] of Object.entries(doc.commondefs?.replacement_strings || {})) {
    if (typeof value === "string") strings[key] = value;
  }

  const agents = new Map();
  for (const [agentName, agent] of byName) {
    if (agent.class || agent.toolbox) continue;
    if (agent.tools !== undefined && !Array.isArray(agent.tools)) {
      problems.push(`the tools of "${agentName}" are not a list.`);
      continue;
    }
    if (typeof agent.instructions !== "string" || !agent.instructions.trim()) {
      problems.push(`the agent "${agentName}" has no instructions.`);
      continue;
    }
    const tools = [];
    const seen = new Set();
    for (const entry of agent.tools || []) {
      const tool = classify(entry, context);
      if (tool.problem) problems.push(`In "${agentName}", ${tool.problem}`);
      else if (seen.has(`${tool.kind}:${tool.ref}`)) problems.push(`"${agentName}" lists "${tool.ref}" twice.`);
      else {
        seen.add(`${tool.kind}:${tool.ref}`);
        tools.push(tool);
      }
    }
    agents.set(agentName, {
      name: agentName,
      description: agent.function?.description || agent.description || agentName,
      parameters: agent.function?.parameters || {
        type: "object",
        properties: { request: { type: "string", description: "The request in plain language." } },
        required: ["request"],
      },
      instructions: fillReplacements(agent.instructions, strings),
      tools,
      allow: isObject(agent.allow) ? agent.allow : {},
    });
  }
  if (problems.length) throw new NetworkError(problems);
  return {
    name,
    frontMan,
    description: doc.metadata?.description || "",
    agents,
    maxSteps: Number.isInteger(doc.max_steps) ? doc.max_steps : null,
    maxSeconds: Number.isFinite(doc.max_execution_seconds) ? doc.max_execution_seconds : null,
    model: doc.llm_config?.model_name || null,
  };
}

/**
 * Applies one neuro-san `sly_data` allow rule. Private context is denied unless a field is named.
 * Accepts a list of names, or a map of name to true, false or a new name.
 */
export function filterPrivate(data, rule) {
  const out = {};
  if (!isObject(data)) return out;
  if (Array.isArray(rule)) {
    for (const key of rule) if (typeof key === "string" && key !== "*" && Object.hasOwn(data, key)) out[key] = data[key];
  } else if (isObject(rule)) {
    for (const [key, to] of Object.entries(rule)) {
      if (key === "*" || !Object.hasOwn(data, key)) continue;
      if (to === true) out[key] = data[key];
      else if (typeof to === "string" && to) out[to] = data[key];
    }
  }
  return out;
}

/** Finds the manifest entry with exactly this name. Never falls back to another network. */
export function pickNetwork(manifest, name) {
  if (!isObject(manifest) || !Array.isArray(manifest.networks)) throw new NetworkError(["the manifest has no networks list."]);
  const found = manifest.networks.filter((entry) => entry?.name === name);
  if (found.length !== 1) throw new NetworkError([`the manifest lists "${name}" ${found.length} times, not once.`]);
  const entry = found[0];
  if (typeof entry.front_man !== "string" || typeof entry.hocon !== "string") {
    throw new NetworkError([`the manifest entry for "${name}" lacks front_man or hocon.`]);
  }
  return entry;
}
