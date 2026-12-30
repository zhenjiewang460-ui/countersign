// Lets one agent site use another site's read-only checks, without either running the other's code.
//
// The spec keeps a site's actions on their own origin and calls using them from elsewhere an extension
// (section 3.2). This speaks the message format of the challenge's reference runtime
// ("nsdeploy-actions-v1"), so sites built on either runtime can call each other. The code is our own.
//
// The owner serves a small page. The caller loads it in a hidden frame, and the two talk over a private
// message port. Every message is checked against the exact window and origin it must come from.

import { checkSchema } from "./actions.js";

const PROTOCOL = "nsdeploy-actions-v1";
const NAME = /^[A-Za-z][\w-]{0,79}$/;
const MOST_ACTIONS = 100;
const MOST_CHARS = 65536;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Copies a message as plain JSON. Anything too large or able to change an object's prototype is refused. */
function plainCopy(value) {
  const text = JSON.stringify(value);
  if (text === undefined || text.length > MOST_CHARS) throw new Error("The message is empty or too large.");
  return JSON.parse(text, (key, item) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") throw new Error("The message has an unsafe key.");
    return item;
  });
}

/** The caller's side: one hidden frame to one partner page. */
export class BridgeClient {
  #port = null;
  #waiting = new Map();
  #next = 1;

  constructor(url, { seconds = 10 } = {}) {
    this.url = url;
    this.origin = new URL(url).origin;
    this.ms = seconds * 1000;
  }

  async open(signal) {
    const frame = document.createElement("iframe");
    this.frame = frame;
    frame.hidden = true;
    frame.title = "A partner site's check";
    frame.referrerPolicy = "no-referrer";
    // The frame may run its own scripts on its own origin and nothing else: no popups, forms or downloads.
    frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
    // Where the browser supports it, the partner's page gets no cookies, so it can't tell who is asking.
    frame.setAttribute("credentialless", "");
    let clean = () => {};
    try {
      await new Promise((resolve, reject) => {
        const receive = (event) => {
          if (event.source !== frame.contentWindow || event.origin !== this.origin || event.data?.protocol !== PROTOCOL || event.data.type !== "ready") return;
          const channel = new MessageChannel();
          this.#port = channel.port1;
          this.#port.onmessage = ({ data }) => this.#settle(data);
          frame.contentWindow.postMessage({ protocol: PROTOCOL, type: "connect" }, this.origin, [channel.port2]);
          resolve();
        };
        const stop = () => reject(signal.reason);
        const timer = setTimeout(() => reject(new Error("the partner's page didn't answer")), this.ms);
        clean = () => {
          clearTimeout(timer);
          removeEventListener("message", receive);
          signal?.removeEventListener("abort", stop);
        };
        addEventListener("message", receive);
        signal?.addEventListener("abort", stop, { once: true });
        frame.src = this.url;
        document.body.append(frame);
      });
    } catch (error) {
      this.close();
      throw error;
    } finally {
      clean();
    }
    return this;
  }

  #settle(data) {
    const waiting = this.#waiting.get(data?.id);
    if (!waiting) return;
    this.#waiting.delete(data.id);
    clearTimeout(waiting.timer);
    if (data.ok === true) waiting.resolve(data.value);
    else waiting.reject(new Error(String(data.error || "the partner's page refused").slice(0, 300)));
  }

  #request(type, payload = {}) {
    if (!this.#port) return Promise.reject(new Error("the partner's page is closed"));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Error("the partner's page didn't answer in time"));
      }, this.ms);
      this.#waiting.set(id, { resolve, reject, timer });
      this.#port.postMessage({ ...payload, id, type });
    });
  }

  /**
   * What the partner offers this site. Only reads are kept. A partner's write belongs in the partner's own
   * window, where its owner can ask, and this runtime doesn't open one.
   */
  async catalog() {
    const list = plainCopy(await this.#request("catalog"));
    if (!Array.isArray(list) || list.length > MOST_ACTIONS) throw new Error("the partner's list of actions isn't valid");
    return list.filter((item) => isObject(item) && NAME.test(item.name || "") && item.effect === "read" && item.availability !== "top-level" && item.inputSchema?.type === "object")
      .map((item) => ({ name: item.name, description: String(item.description || item.name).slice(0, 500), inputSchema: item.inputSchema, effect: "read" }));
  }

  async execute(name, args, requestId) {
    return plainCopy(await this.#request("execute", { name, args: plainCopy(args), requestId, slyData: {} }));
  }

  close() {
    this.#port?.close();
    this.#port = null;
    this.frame?.remove();
    for (const { reject, timer } of this.#waiting.values()) {
      clearTimeout(timer);
      reject(new Error("the partner's page was closed"));
    }
    this.#waiting.clear();
  }
}

/**
 * The owner's side. Runs in the framed page and answers one caller.
 * Only reads are served, and only to origins on the list. "*" is for reads that use nothing but their input.
 */
export function serveBridge({ actions, callers }) {
  const caller = globalThis.parent !== globalThis ? globalThis.parent : null;
  if (!caller) return false;
  const shared = actions.list().filter((action) => action.effect === "read");
  const done = new Set();
  let connected = false;
  // Says only "ready", again until someone connects, because the caller may start listening late.
  const ready = () => caller.postMessage({ protocol: PROTOCOL, type: "ready" }, "*");
  const timer = setInterval(ready, 250);
  addEventListener("pagehide", () => clearInterval(timer), { once: true });
  addEventListener("message", (event) => {
    if (connected || event.source !== caller || event.data?.protocol !== PROTOCOL || event.data.type !== "connect" || event.ports.length !== 1) return;
    connected = true;
    clearInterval(timer);
    // A page without an origin of its own, such as a file, is nobody we can name.
    const allowed = event.origin !== "null" && (callers.includes("*") || callers.includes(event.origin)) ? shared : [];
    const [port] = event.ports;
    port.onmessage = async ({ data }) => {
      const id = data?.id;
      if (!Number.isSafeInteger(id)) return;
      try {
        const request = plainCopy(data);
        if (request.type === "catalog") {
          port.postMessage({ id, ok: true, value: allowed.map(({ name, description, inputSchema, effect }) => ({ name, description, inputSchema, effect, availability: "bridge" })) });
          return;
        }
        if (request.type !== "execute") throw new Error("Unknown request.");
        const action = allowed.find((item) => item.name === request.name);
        if (!action) throw new Error("This action isn't shared with your site.");
        if (typeof request.requestId !== "string" || !request.requestId || request.requestId.length > 200 || done.has(request.requestId)) throw new Error("The request id is missing or repeated.");
        const problems = checkSchema(action.inputSchema, request.args);
        if (problems.length) throw new Error(`Invalid arguments: ${problems.join("; ")}.`);
        done.add(request.requestId);
        port.postMessage({ id, ok: true, value: plainCopy(await action.execute(request.args, { requestId: request.requestId, caller: event.origin })) });
      } catch (error) {
        port.postMessage({ id, ok: false, error: String(error.message || error) });
      }
    };
  });
  ready();
  return true;
}
