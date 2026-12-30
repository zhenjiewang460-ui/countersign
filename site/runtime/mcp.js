// A small Model Context Protocol client over streamable HTTP.
// Spec: section 3.1 ("Use grounded capabilities"). The runner asks the visitor before it makes one of these.

import { readEvents } from "./model.js";

export class McpClient {
  #session = null;
  #nextId = 1;
  #ready = null;

  constructor(url, { fetchImpl = (...a) => fetch(...a) } = {}) {
    this.url = url;
    this.fetch = fetchImpl;
  }

  async #send(message, signal) {
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    if (this.#session) headers["Mcp-Session-Id"] = this.#session;
    const response = await this.fetch(this.url, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", ...message }), signal, credentials: "omit", redirect: "error" });
    this.#session = response.headers.get("mcp-session-id") || this.#session;
    if (!response.ok) throw new Error(`the MCP server answered HTTP ${response.status}`);
    if (message.id === undefined) return null;
    const check = (reply) => {
      if (reply.error) throw new Error(reply.error.message || "the MCP server reported an error");
      return reply.result;
    };
    if ((response.headers.get("content-type") || "").includes("text/event-stream")) {
      for await (const event of readEvents(response.body)) if (event.id === message.id) return check(event);
      throw new Error("the MCP server closed the stream without an answer");
    }
    return check(await response.json());
  }

  #call(method, params, signal) {
    return this.#send({ id: this.#nextId++, method, params }, signal);
  }

  async listTools(signal) {
    this.#ready ||= (async () => {
      await this.#call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "countersign", version: "1.2.1" } }, signal);
      await this.#send({ method: "notifications/initialized" }, signal);
    })();
    await this.#ready;
    const tools = [];
    let cursor;
    for (let page = 0; page < 10; page += 1) {
      const reply = await this.#call("tools/list", cursor ? { cursor } : {}, signal);
      tools.push(...(reply.tools || []));
      cursor = reply.nextCursor;
      if (!cursor) break;
    }
    return tools;
  }

  async callTool(name, args, signal) {
    const reply = await this.#call("tools/call", { name, arguments: args }, signal);
    const text = (reply.content || []).map((part) => (part.type === "text" ? part.text : `[${part.type}]`)).join("\n");
    return { isError: reply.isError === true, text, structured: reply.structuredContent };
  }
}
