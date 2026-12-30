// Checks that this project's runtime and the challenge's reference runtime can call each other's sites.
//
//   node tools/interop.mjs <folder of the official agentic-web repository>
//
// 1. A page on the reference runtime calls Second Reader, whose check runs on Second Reader's own page.
// 2. Countersign calls the repository's pizza example, whose menu is read on the pizza site's own page.
//
// Three origins on this computer, a real Chrome, and a script in the model's place. Nothing leaves the
// computer. The official files are read from the folder you name and aren't part of this project.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "./browser.mjs";
import { serve } from "./serve.mjs";

const official = process.argv[2];
if (!official) throw new Error("Name the folder of the official repository.");
const here = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/** Serves a folder with a few files added or changed. */
async function host(root, swaps = {}) {
  const server = createServer(async (request, response) => {
    let { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/") pathname = "/index.html";
    const file = path.join(root, decodeURIComponent(pathname));
    const plain = file.startsWith(path.resolve(root) + path.sep) ? await readFile(file).catch(() => null) : null;
    const swap = swaps[pathname];
    const body = typeof swap === "function" ? swap(plain?.toString()) : swap ?? plain;
    response.setHeader("Access-Control-Allow-Origin", "*");
    if (body === null) response.writeHead(404).end();
    else response.writeHead(200, { "Content-Type": TYPES[path.extname(pathname)] || "application/octet-stream" }).end(body);
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  return { origin: `http://localhost:${server.address().port}`, close: () => { server.close(); server.closeAllConnections(); } };
}

/** Plays the model: calls the first tool it prefers, then repeats what the tool returned. */
async function script(prefer, answerFor) {
  const calls = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const part of request) text += part;
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "*, authorization");
    if (request.method === "OPTIONS") return response.end();
    if (request.method !== "POST") return response.writeHead(404).end("{}");
    const { messages, tools = [], stream } = JSON.parse(text);
    const last = messages.at(-1);
    const names = tools.map((tool) => tool.function.name);
    const pick = last.role === "tool" ? null : prefer.map((test) => names.find((name) => test.test(name))).find(Boolean);
    calls.push({ tools: names, picked: pick || null });
    const message = pick
      ? { role: "assistant", content: null, tool_calls: [{ index: 0, id: `c${calls.length}`, type: "function", function: { name: pick, arguments: JSON.stringify(answerFor(pick, tools.find((tool) => tool.function.name === pick).function.parameters)) } }] }
      : { role: "assistant", content: `REPORT ${typeof last.content === "string" ? last.content : JSON.stringify(last.content)}`.slice(0, 4000) };
    if (stream) {
      response.setHeader("Content-Type", "text/event-stream");
      return response.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: message, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: pick ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`);
    }
    response.setHeader("Content-Type", "application/json");
    return response.end(JSON.stringify({ id: "x", object: "chat.completion", choices: [{ index: 0, message, finish_reason: pick ? "tool_calls" : "stop" }] }));
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  return { calls, url: `http://127.0.0.1:${server.address().port}/v1`, close: () => { server.close(); server.closeAllConnections(); } };
}

const TEXT = "Asked: Set Wednesday to 24 guests. Change: Wednesday guests: 41 becomes 42";
const fill = (name, schema) => (/compare_texts$/.test(name) ? { asked: "Set Wednesday to 24 guests.", change: "Wednesday guests: 41 becomes 42" } : Object.fromEntries(Object.entries(schema?.properties || {}).filter(([, s]) => s.type === "string").slice(0, 1).map(([key]) => [key, TEXT])));

const browser = await openBrowser();
const [reader, site] = await Promise.all([serve(here("partner-site")), serve(here("site"))]);
const open = [];
try {
  // 1. The reference runtime calls Second Reader.
  const model = await script([/second_reader/, /compare_texts/], fill);
  open.push(model);
  const peer = `http://localhost:${reader.port}`;
  const caller = await host(path.join(official, "skills/agentify-website"), {
    "/index.html": "<!doctype html><title>Caller</title><main id=compare>Caller on the reference runtime</main>",
    "/agent-manifest.json": JSON.stringify({ brand: "Caller", networks: [{ name: "caller", front_man: "front", hocon: "./caller.network.json" }], llm_router: { base_url: model.url, mock: false, byok_router: model.url }, allowed_peers: [peer] }),
    "/links.json": "{}",
    "/caller.network.json": JSON.stringify({ llm_config: { model_name: "script" }, tools: [{ name: "front", function: { description: "Asks the partner." }, instructions: "Pass the request to the partner and report its answer.", tools: [`${peer}/second_reader`] }] }),
  });
  open.push(caller);
  const page = await browser.newPage();
  await page.goto(`${caller.origin}/`);
  const first = await page.run(`(async () => {
    const { Engine } = await import("./runtime/engine.js");
    const engine = new Engine({ originUrl: location.origin, byokKey: "test-key", routerOverride: ${JSON.stringify(model.url)} });
    const asked = [];
    engine.onConsent = async (info) => { asked.push(info.peerOrigin); return "allow"; };
    await engine.loadTop();
    const answer = await engine.run(${JSON.stringify(TEXT)});
    return { answer, asked };
  })()`);
  assert.ok(first.asked.length, "the reference runtime asked its visitor first");
  assert.match(first.answer, /The change says 42/, "Second Reader's own check found the wrong number");
  assert.ok(model.calls.some((call) => call.picked === "website_compare_texts"), "the partner's agent was offered the partner's check");
  console.log(`1. Reference runtime -> Second Reader: OK. Asked for ${[...new Set(first.asked)].join(", ")}, then website_compare_texts ran there and found the wrong number.`);

  // 2. Countersign calls the official pizza example. Its owner lists callers, so this copy lists us.
  const model2 = await script([/outside_reader/, /get_restaurant_state/], fill);
  open.push(model2);
  const us = `http://localhost:${site.port}`;
  const pizza = await host(path.join(official, "examples/marrow_point_pizza_agentified"), {
    "/bridge/bridge-actions.js": (text) => text.replace("static CALLERS = [", `static CALLERS = [\n    ${JSON.stringify(us)},`),
  });
  open.push(pizza);
  const tab = await browser.newPage();
  await tab.goto(`${us}/`);
  await tab.run(`sessionStorage.setItem("countersign.model", ${JSON.stringify(JSON.stringify({ router: model2.url, model: "script", key: "test-key" }))}); localStorage.setItem("countersign.partner", ${JSON.stringify(JSON.stringify(`${pizza.origin}/little_oven_pizza`))})`);
  await tab.goto(`${us}/?again`);
  await tab.click("#message");
  await tab.type("Ask the outside reader what is on its menu.");
  await tab.key("Enter");
  await tab.click("#question button", "Allow once");
  await tab.until("document.getElementById('stop').getAttribute('aria-disabled') === 'true'", "the turn to end", 30000);
  const log = await tab.text("#log");
  assert.match(log, /Margherita/, "the menu came from the pizza site's own page");
  assert.ok(model2.calls.some((call) => call.picked === "website_get_restaurant_state"));
  assert.ok(!model2.calls.some((call) => call.tools.includes("website_place_demo_order")), "its order, a write, isn't offered here");
  console.log(`2. Countersign -> official pizza example: OK. website_get_restaurant_state ran on ${pizza.origin} and returned its menu. Its order, a write, wasn't offered.`);
  console.log("\nResult: PASS. Both runtimes can call each other's networks and read-only checks. A script played the model.");
} finally {
  await browser.close();
  for (const item of open) item.close();
  await Promise.all([reader.close(), site.close()]);
}
