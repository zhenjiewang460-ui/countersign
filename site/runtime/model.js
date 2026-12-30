// A streaming client for OpenAI-compatible routers.
// Spec: section 4. The key is attached to the selected router's requests and goes nowhere else.

export class SetupError extends Error {
  constructor(message) {
    super(message);
    this.name = "SetupError";
  }
}

export class ModelError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ModelError";
    this.status = status;
  }
}

const HINTS = {
  400: "The provider refused the request. The model may not support tools.",
  401: "The provider refused the key. Check it in Model settings.",
  402: "The key has no credit left.",
  403: "The key isn't allowed to use this model.",
  404: "The provider doesn't know this model or address.",
  429: "The provider is busy or the key reached its limit. Try again in a moment.",
};

const pause = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

/** Splits a server-sent event stream into the JSON payloads it carries. */
export async function* readEvents(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = done ? "" : lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const text = line.slice(5).trim();
        if (text === "[DONE]") return;
        if (text) yield JSON.parse(text);
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** Gathers streamed tool-call pieces. Some providers leave out the index, so a new id starts a new call. */
export class CallCollector {
  constructor() {
    this.calls = [];
  }

  add(piece) {
    let call = piece.id ? this.calls.find((c) => c.id === piece.id) : null;
    if (!call && !piece.id && Number.isInteger(piece.index)) call = this.calls.findLast((c) => c.index === piece.index);
    if (!call && !piece.id && !piece.function?.name) call = this.calls.at(-1);
    if (!call) {
      call = { id: piece.id || `call_${this.calls.length + 1}`, index: piece.index, name: "", args: "" };
      this.calls.push(call);
    }
    if (piece.function?.name && !call.name) call.name = piece.function.name;
    if (piece.function?.arguments) call.args += piece.function.arguments;
    if (piece.extra_content) call.extra = piece.extra_content;
  }

  toMessage() {
    return this.calls.filter((c) => c.name).map((c) => ({
      id: c.id,
      type: "function",
      function: { name: c.name, arguments: c.args || "{}" },
      ...(c.extra ? { extra_content: c.extra } : {}),
    }));
  }
}

export class RouterModel {
  /**
   * @param {{baseUrl: string, model: string, key?: string, needsKey?: boolean}} settings the router the visitor or site chose
   */
  constructor({ baseUrl, model, key = "", needsKey = true, fetchImpl = (...a) => fetch(...a), retryMs = 4000 }) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.model = model;
    this.needsKey = needsKey;
    this.fetch = fetchImpl;
    this.retryMs = retryMs;
    this.#key = key;
  }

  #key;

  get origin() {
    return new URL(this.baseUrl, globalThis.location?.href).origin;
  }

  /** Removes the key from any text before it is shown or logged. */
  scrub(text) {
    return this.#key ? String(text).split(this.#key).join("[key hidden]") : String(text);
  }

  async complete({ messages, tools, signal, onText = () => {} }) {
    if (this.needsKey && !this.#key) throw new SetupError("Add an API key in Model settings first. No request was sent.");
    const headers = { "Content-Type": "application/json" };
    if (this.#key) headers.Authorization = `Bearer ${this.#key}`;
    // Anthropic answers browsers only when the request says it means to come from one.
    if (this.origin === "https://api.anthropic.com") headers["anthropic-dangerous-direct-browser-access"] = "true";
    const body = { model: this.model, messages, stream: true };
    if (tools.length) body.tools = tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
    // A redirect could carry the prompt to another server, so it fails instead.
    const ask = () => this.fetch(`${this.baseUrl}/chat/completions`, { method: "POST", headers, body: JSON.stringify(body), signal, redirect: "error", credentials: "omit" });
    let response;
    try {
      response = await ask();
      if (response.status === 429 || response.status === 503) {
        // Free models are often busy for a moment. One more try, after a pause, and never more.
        await pause(this.retryMs, signal);
        response = await ask();
      }
    } catch (error) {
      if (signal?.aborted) throw signal.reason || error;
      throw new ModelError(`Couldn't reach ${this.origin}. It may be offline or refuse browser calls.`);
    }
    if (!response.ok) {
      const detail = this.scrub((await response.text().catch(() => "")).replace(/<[^>]*>/g, " ").slice(0, 200)).trim();
      throw new ModelError(`${HINTS[response.status] || "The provider had a problem."} (HTTP ${response.status}${detail ? `: ${detail}` : ""})`, response.status);
    }
    const collector = new CallCollector();
    let text = "";
    if ((response.headers.get("content-type") || "").includes("application/json")) {
      const message = (await response.json()).choices?.[0]?.message || {};
      text = message.content || "";
      if (text) onText(text);
      (message.tool_calls || []).forEach((piece, index) => collector.add({ index, ...piece }));
    } else {
      for await (const event of readEvents(response.body)) {
        if (event.error) throw new ModelError(this.scrub(event.error.message || "The provider stopped the answer."));
        const delta = event.choices?.[0]?.delta;
        if (!delta) continue;
        if (delta.content) {
          text += delta.content;
          onText(delta.content);
        }
        for (const piece of delta.tool_calls || []) collector.add(piece);
      }
    }
    return { text, toolCalls: collector.toMessage() };
  }
}
