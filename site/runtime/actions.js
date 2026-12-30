// Site actions: functions a site owns and offers to its agents by name, schema and effect.
// Spec: sections 1.2 (site action), 3.1 ("Handle local site actions") and 5 ("User-owned writes").

const TYPES = {
  string: (v) => typeof v === "string",
  number: (v) => typeof v === "number" && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === "boolean",
  array: (v) => Array.isArray(v),
  object: (v) => v !== null && typeof v === "object" && !Array.isArray(v),
};

/** Checks a value against the JSON Schema subset the runtime supports. Returns a list of problems. */
export function checkSchema(schema, value, path = "") {
  const at = path || "arguments";
  const problems = [];
  if (schema.type && !TYPES[schema.type]?.(value)) return [`${at} must be of type ${schema.type}`];
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${at} must be one of: ${schema.enum.join(", ")}`);
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) problems.push(`${at} must be at least ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) problems.push(`${at} must be at most ${schema.maximum}`);
  }
  if (typeof value === "string") {
    if (schema.minLength !== undefined && value.length < schema.minLength) problems.push(`${at} is too short`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength) problems.push(`${at} is longer than ${schema.maxLength} characters`);
  }
  if (Array.isArray(value) && schema.items) {
    value.forEach((item, i) => problems.push(...checkSchema(schema.items, item, `${path}[${i}]`)));
  }
  if (schema.type === "object") {
    const known = schema.properties || {};
    for (const key of schema.required || []) if (!Object.hasOwn(value, key)) problems.push(`${path ? `${path}.` : ""}${key} is missing`);
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(known, key)) problems.push(...checkSchema(known[key], item, path ? `${path}.${key}` : key));
      else if (schema.additionalProperties === false) problems.push(`${path ? `${path}.` : ""}${key} is not an argument`);
    }
  }
  return problems;
}

export const EFFECTS = ["read", "write", "irreversible"];

/** The site's catalogue of actions. The effect is set here, in site code, and a model can't change it. */
export class ActionRegistry {
  #actions = new Map();

  register({ name, description, inputSchema, effect, execute, precheck = null, privateReads = [] }) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,55}$/.test(name || "")) throw new Error(`Bad action name: ${name}`);
    if (this.#actions.has(name)) throw new Error(`The action ${name} is registered twice`);
    if (!EFFECTS.includes(effect)) throw new Error(`The action ${name} needs an effect: ${EFFECTS.join(", ")}`);
    if (typeof execute !== "function" || inputSchema?.type !== "object") throw new Error(`The action ${name} needs a function and an object schema`);
    this.#actions.set(name, Object.freeze({
      name, description, effect, execute, precheck, privateReads,
      inputSchema: { ...inputSchema, additionalProperties: false },
    }));
  }

  get(name) {
    return this.#actions.get(name) || null;
  }

  list() {
    return [...this.#actions.values()];
  }
}

let counter = 0;
const requestId = () => `r${Date.now().toString(36)}-${(counter += 1)}`;

/**
 * Runs one action call the way the spec asks.
 *
 * read          runs at once.
 * write         never runs here. The host's gate shows the destination and arguments, and the visitor decides.
 * irreversible  the host's gate asks, and it runs only on an explicit yes.
 *
 * The outcome is one of: succeeded, refused, proposed, cancelled, unknown.
 */
export async function runAction(action, args, { gate, human, privateData = {}, timeoutMs = 20000, context = {} }) {
  const problems = checkSchema(action.inputSchema, args);
  if (problems.length) return { status: "refused", ran: false, reason: `Invalid arguments: ${problems.join("; ")}.` };
  const id = requestId();
  const frozen = Object.freeze(structuredClone(args));
  const slyData = {};
  for (const key of action.privateReads) if (Object.hasOwn(privateData, key)) slyData[key] = privateData[key];
  const call = { id, action: action.name, effect: action.effect, args: frozen, context };

  if (action.precheck) {
    const refusal = action.precheck(frozen);
    if (refusal) return { status: "refused", ran: false, reason: refusal };
  }
  if (action.effect === "write") {
    if (!gate?.propose) return { status: "refused", ran: false, reason: "This page has no way to show the change first, so it was not made." };
    const answer = await human(() => gate.propose(call));
    return { ran: false, ...answer, status: answer?.status || "refused", requestId: id };
  }
  if (action.effect === "irreversible") {
    if (!gate?.confirm) return { status: "refused", ran: false, reason: "This page has no way to ask first, so it was not done." };
    const yes = await human(() => gate.confirm(call));
    if (yes !== true) return { status: "cancelled", ran: false, requestId: id, reason: "The visitor said no. Nothing happened." };
  }
  let timer;
  try {
    const result = await Promise.race([
      Promise.resolve(action.execute(frozen, { requestId: id, slyData, ...context })),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("no answer in time")), timeoutMs); }),
    ]);
    if (result?.ok === false) return { status: "refused", ran: false, requestId: id, reason: result.reason };
    return { status: "succeeded", ran: true, requestId: id, result };
  } catch (error) {
    if (action.effect === "read") return { status: "refused", ran: false, requestId: id, reason: `Could not read it: ${error.message}` };
    // It may have started, so never report failure and never repeat it.
    return { status: "unknown", ran: null, requestId: id, reason: `It may or may not have happened (${error.message}). Check the page. Do not repeat it.` };
  } finally {
    clearTimeout(timer);
  }
}
