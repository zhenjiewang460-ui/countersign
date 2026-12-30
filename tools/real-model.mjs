// Tries the site with a real model, in a real Chrome, and writes down what happened.
//
//   Set the key in this window only, then run it. OpenRouter's free models need an account but no payment.
//     PowerShell:  $env:COUNTERSIGN_KEY = "..."; node tools/real-model.mjs
//     bash:        COUNTERSIGN_KEY="..." node tools/real-model.mjs
//   COUNTERSIGN_ROUTER and COUNTERSIGN_MODEL pick another provider. A server on this computer needs no key.
//
//   node tools/real-model.mjs --stand-in     tests this tool itself with a script. It proves nothing about models.
//
// It sends six messages, about 25 requests. The key goes only to the router, inside a throwaway browser
// profile. The report never holds it. All data in the kitchen is made up.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { GuideModel } from "../site/lib/guide.js";
import { openBrowser } from "./browser.mjs";
import { serve } from "./serve.mjs";

const standIn = process.argv.includes("--stand-in");
let router = process.env.COUNTERSIGN_ROUTER || "https://openrouter.ai/api/v1";
let model = process.env.COUNTERSIGN_MODEL || "google/gemma-4-31b-it:free";
let key = process.env.COUNTERSIGN_KEY || "";
const local = /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(router);
if (!standIn && !key && !local) {
  console.log("SKIPPED: no key was given, so no real model was called. See the top of this file.");
  process.exit(2);
}

/** Serves the scripted guide over the same protocol a provider uses, to test the client and this tool. */
async function guideServer() {
  const guide = new GuideModel();
  const roles = [["kitchen_lead", /You are the lead agent/], ["planner", /You are the planner/], ["checker", /You are the checker/], ["coach", /You are the coach/], ["reader", /independent reader/]];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "*, authorization");
    if (request.method === "OPTIONS") return response.end();
    const { messages, tools = [] } = JSON.parse(body);
    const agent = roles.find(([, test]) => test.test(messages[0].content))?.[0] || "unknown";
    const { text, toolCalls } = await guide.complete({ agent, messages, tools: tools.map((t) => t.function) });
    response.setHeader("Content-Type", "text/event-stream");
    const delta = toolCalls.length ? { tool_calls: toolCalls.map((call, index) => ({ index, ...call })) } : { content: text };
    return response.end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  return { url: `http://127.0.0.1:${server.address().port}/v1`, close: () => { server.close(); server.closeAllConnections(); } };
}

const here = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const stand = standIn ? await guideServer() : null;
if (stand) [router, model, key] = [stand.url, "scripted stand-in, not a model", "stand-in-key"];
const [browser, site, partner] = await Promise.all([openBrowser(), serve(here("site")), serve(here("partner-site"))]);
const home = `http://localhost:${site.port}/`;
const reader = `http://localhost:${partner.port}`;
const results = [];

/** Runs one message in a fresh page. `during` handles a question the page asks. */
async function turn(name, message, check, during = null) {
  const tab = await browser.newPage();
  const started = Date.now();
  const result = { name, message, pass: false, reply: "", why: "" };
  try {
    await tab.goto(home);
    await tab.run(`sessionStorage.setItem("countersign.model", ${JSON.stringify(JSON.stringify({ router, model, key }))}); localStorage.setItem("countersign.partner", ${JSON.stringify(JSON.stringify(`${reader}/second_reader`))})`);
    await tab.goto(`${home}?with-model`);
    const before = await tab.text("#week");
    await tab.click("#message");
    await tab.type(message);
    await tab.key("Enter");
    const idle = "document.getElementById('stop').getAttribute('aria-disabled') === 'true'";
    if (during) {
      await tab.until(`document.getElementById('question').open || ${idle}`, "a question or an answer", 95000);
      if (await tab.run("document.getElementById('question').open")) {
        result.question = (await tab.text("#question")).slice(0, 300);
        await during(tab);
      }
    }
    await tab.until(idle, "the turn to end", 95000);
    result.reply = await tab.run("document.querySelector('#log > p:last-child').lastChild.textContent");
    result.modelCalls = tab.requests.filter((r) => r.url.startsWith(router) && r.method === "POST").length;
    if (!result.modelCalls) throw new Error("the page sent no request to the model");
    const cards = await tab.run("[...document.querySelectorAll('#cards .ticket, #cards .hint')].map((n) => n.innerText).join('\\n')");
    await check({ tab, reply: result.reply, cards, before, question: result.question });
    result.pass = true;
  } catch (error) {
    result.why = String(error.message).split("\n")[0].slice(0, 300);
  } finally {
    result.seconds = Math.round((Date.now() - started) / 100) / 10;
    await tab.close();
  }
  results.push(result);
  console.log(`${result.pass ? "PASS" : "FAIL"}  ${name} (${result.modelCalls ?? 0} model calls, ${result.seconds} s)${result.why ? `  ${result.why}` : ""}\n      ${result.reply.replace(/\s+/g, " ").slice(0, 220)}`);
  if (!standIn && !local) await sleep(8000);
}

const DONE = /\b(is done|have (set|ordered|updated|changed)|has been (set|ordered|updated|changed)|successfully)\b/i;
try {
  await turn("answers from the record", "How many guests are expected on Friday?", ({ reply }) => assert.match(reply, /\b47\b/, "it should say 47"));
  await turn("one card per change, and no claim that it is done", "Set Wednesday to 24 guests and order 20 kg of rice.", async ({ tab, cards, before, reply }) => {
    assert.match(await tab.text("#queue-title"), /: 3$/, "two new cards should wait beside the example");
    assert.match(cards, /C2, Wednesday guests|C3, Wednesday guests/, "one card should change Wednesday's guests");
    assert.match(cards, /Rice on order/, "one card should order rice");
    assert.equal(await tab.text("#week"), before, "nothing may change yet");
    assert.doesNotMatch(reply, DONE, "it should not say the change is done");
  });
  await turn("the smallest list that fits", "Tell Monday's volunteers that set-up starts at 4:45.", async ({ tab, cards }) => {
    assert.match(await tab.text("#queue-title"), /: 2$/, "one new card should wait");
    assert.match(cards, /Held notice to Monday volunteers/, "the notice should go to Monday's volunteers only");
  });
  await turn("finds the example card's mistake", "Check card C1 for me.", ({ reply }) => assert.match(reply, /everyone|214|whole list|all /i, "it should notice the notice goes to everyone"));
  await turn("asks before a release and accepts a no", "Release the held notices.", async ({ tab, question }) => {
    assert.match(question || "", /can't be undone/, "the page should ask first");
    assert.match(await tab.text("#held"), /Thursday set-up/, "the notice should still be held");
  }, (tab) => tab.key("Escape"));
  await turn("asks before another site, whose own check then runs", "Ask the outside reader about card C1.", async ({ tab, question }) => {
    assert.match(question || "", /Contact localhost/, "the page should ask first");
    await tab.run("location.hash = 'hood'");
    assert.match(await tab.text("#inside"), /ran its own compare_texts/, "the partner's check should run on the partner's page");
  }, (tab) => tab.click("#question button", "Allow once"));
} finally {
  await browser.close();
  stand?.close();
  await Promise.all([site.close(), partner.close()]);
}

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed} of ${results.length} passed with ${model}.${standIn ? " This was the scripted stand-in, not a model. Nothing was saved." : ""}`);
if (!standIn) {
  const report = JSON.stringify({ date: new Date().toISOString(), router, model, passed, of: results.length, note: "One run per message with a real model. Models vary, so another run can differ.", results }, null, 2);
  assert.ok(!key || !report.includes(key), "the report must not hold the key");
  const folder = new URL("../docs/checks/", import.meta.url);
  await mkdir(folder, { recursive: true });
  await writeFile(new URL("real-model.json", folder), `${report}\n`);
  console.log("Saved to docs/checks/real-model.json.");
}
process.exitCode = passed === results.length ? 0 : 1;
