// End-to-end tests in a real Chrome: both sites on two origins, real clicks and real keys.

import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { after, before, describe, test } from "node:test";
import { makeRound } from "../site/lib/drill.js";
import { HALF, makeTrial, TrialLog } from "../site/lib/trial.js";
import { makeExamples } from "../site/lib/trial-examples.js";
import { openBrowser } from "../tools/browser.mjs";
import { serve } from "../tools/serve.mjs";

const folder = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
let browser;
let site;
let partner;
let home;

describe("in a real browser", { concurrency: 4 }, () => {
before(async () => {
  [browser, site, partner] = await Promise.all([openBrowser(), serve(folder("site")), serve(folder("partner-site"))]);
  home = `http://localhost:${site.port}/`;
});
after(async () => {
  await Promise.all([browser?.close(), site?.close(), partner?.close()]);
});

/** Opens the page for one test and checks afterwards that nothing went wrong in the console. */
const page = (name, options, body, address = "") => test(name, async () => {
  const tab = await browser.newPage(options);
  try {
    await tab.goto(home + address);
    await body(tab);
    assert.deepEqual(tab.problems, [], "the console has no errors");
  } finally {
    await tab.close();
  }
});

const say = async (tab, text) => {
  await tab.click("#message");
  await tab.type(text);
  await tab.key("Enter");
  await tab.until("document.getElementById('stop').getAttribute('aria-disabled') === 'true'", "the turn to end");
};
const approve = async (tab) => {
  const right = await tab.run(`(() => { const t = document.querySelector("#cards .ticket"); const boxes = [...t.querySelectorAll("input[type=checkbox]")]; if (boxes.length) { boxes.forEach((b) => b.click()); return true; }
    for (const radio of t.querySelectorAll(".gate input[type=radio]")) { radio.click(); if ([...t.querySelectorAll("button")].find((b) => b.textContent === "Approve").getAttribute("aria-disabled") === "false") return true; } return false; })()`);
  assert.ok(right, "a right answer opens Approve");
  await tab.click("#cards .ticket button", "Approve");
};

/** Goes through the example cards. `choose(card)` says whether to approve. */
const examples = async (tab, attempt, choose) => {
  for (const c of makeExamples(attempt)) {
    assert.ok((await tab.text("#trial-box")).includes(c.asked));
    if (!choose(c)) await tab.click("#trial-box button", "Send back");
    else {
      if (c.risk.check === "readback") await tab.click("#trial-box .option", c.question.answer);
      if (c.risk.check === "lines") await tab.run("document.querySelectorAll('#trial-box .gate input').forEach((b) => b.click())");
      await tab.click("#trial-box button", "Approve");
    }
    assert.match(await tab.text("#trial-box h2"), choose(c) === c.mistake ? /^Not quite/ : /^Correct/);
    assert.ok((await tab.text("#trial-box")).includes(c.lesson));
    await tab.run("document.querySelector('#trial-box .main').click()");
  }
};
/** What a person who understands the job does before the first round. */
const learn = async (tab) => {
  await tab.click("#trial-box button", "Start the 3 example cards");
  await examples(tab, 0, (c) => !c.mistake);
  await tab.click("#trial-box button", "Go to the rounds");
};

page("a request becomes two cards, a wrong answer keeps Approve shut, and undo restores the kitchen", {}, async (tab) => {
  await tab.click("#cards button", "Send back");
  const was = await tab.text("#week");
  await say(tab, "Set Wednesday to 24 guests and order 20 kg of rice.");
  assert.match(await tab.text("#queue-title"), /Waiting for you: 2/);
  await tab.click("#cards .option", "Wednesday, to 34");
  await tab.click("#cards button", "Approve");
  assert.equal(await tab.text("#week"), was, "Approve does nothing while the answer is wrong");
  assert.match(await tab.text("#cards .ticket"), /isn't what the yellow sheet says/);
  await tab.click("#cards .option", "Wednesday, to 24");
  await tab.click("#cards button", "Approve");
  assert.equal(await tab.run("document.getElementById('question').open"), false, "the word check stays quiet when the card fits the words");
  assert.match(await tab.text("#week"), /Bean chilli\s+24/);
  await approve(tab);
  assert.match(await tab.text("#stock"), /20 kg of rice/);
  await tab.click("#journal button[aria-label*='Wednesday']");
  await tab.click("#journal button[aria-label*='Rice']");
  assert.equal(await tab.text("#week"), was);
  assert.match(await tab.text("#stock"), /Nothing is on order/);
});

page("the word check stays silent until Approve, then asks once more, and every answer can be taken back", {}, async (tab) => {
  assert.doesNotMatch(await tab.text("#cards"), /word check|reaches everyone/i, "no hint before the person decides");
  const held = await tab.text("#held");
  await approve(tab);
  assert.match(await tab.text("#question"), /nothing has changed yet[\s\S]*reaches everyone/);
  await tab.key("Escape");
  assert.equal(await tab.text("#held"), held, "Escape changes nothing");
  assert.match(await tab.text("#queue-title"), /: 1/);
  assert.equal(await tab.run("Boolean(document.activeElement.closest('#cards .ticket'))"), true, "focus goes back to the card");
  await tab.click("#cards button", "Send back");
  assert.match(await tab.text("#cards"), /Card C1 sent back/);
  await tab.click("#cards button", "Put it back in the queue");
  assert.match(await tab.text("#queue-title"), /: 1/);
  await approve(tab);
  await tab.click("#question button", "Approve anyway");
  assert.match(await tab.text("#held"), /Everyone on the list \(214 people\)/);
  await tab.click("#cards button", "Undo it");
  assert.equal(await tab.text("#held"), held);
  await tab.run("location.hash = 'hood'");
  assert.match(await tab.text("#inside"), /C1 approved, although the word check objected: The change reaches everyone/, "the receipt keeps the objection");
});

page("costs: the person's own figures change the advice, and a bad figure changes nothing", {}, async (tab) => {
  await tab.run("location.hash = 'record'");
  assert.match(await tab.text("#weighed"), /at least 94% sure/);
  const type = async (id, text) => {
    await tab.run(`document.getElementById('cost-${id}').select()`);
    await tab.type(text);
  };
  await type("returned", "0");
  assert.match(await tab.text("#cost-returned-hint"), /1 to 10,000/);
  assert.match(await tab.text("#weighed"), /at least 94% sure/);
  await type("returned", "30");
  assert.match(await tab.text("#weighed"), /at least 50% sure[\s\S]*loses less than 300 minutes/);
  assert.equal(await tab.run("JSON.parse(localStorage.getItem('countersign.record.v1')).costs.returned"), 30);
});

page("practice on pasted cards works, and stays out of the record", {}, async (tab) => {
  await tab.click("#own summary");
  await tab.click("#own button", "Start with these cards");
  assert.match(await tab.text("#own-note"), /first line should name the columns/);
  await tab.click("#own button", "Fill in an example");
  await tab.click("#own button", "Start with these cards");
  for (let i = 0; i < 6; i += 1) {
    assert.match(await tab.text("#round h2"), new RegExp(`Card ${i + 1} of 6`));
    await tab.click("#round button", i % 2 ? "Approve" : "Send back");
    await tab.click("#round button", i < 5 ? "Next card" : "See how you did");
  }
  assert.match(await tab.text("#round"), /You caught \d of \d[\s\S]*isn't added to your record/);
  assert.equal(await tab.run("localStorage.getItem('countersign.record.v1')"), null);
}, "#practice");

page("a release asks with the exact text, starts on the refusal side, and Escape means no", {}, async (tab) => {
  await tab.click("#held button", "Release it");
  assert.match(await tab.text("#question"), /Thursday volunteers, 7 people/);
  assert.doesNotMatch(await tab.text("#question"), STRAY);
  assert.equal(await tab.run("document.activeElement.id"), "question-title");
  await tab.key("Escape");
  assert.match(await tab.text("#held"), /Thursday set-up starts at 4:30/);
  assert.equal(await tab.run("document.activeElement.textContent"), "Release it", "focus goes back");
  const running = say(tab, "Release the held notices.");
  await tab.click("#question button", "Release now");
  assert.equal(await tab.run("document.getElementById('question').open"), true, "nothing goes out before every line is ticked");
  assert.match(await tab.text("#question"), /High risk It can't be undone/);
  await tab.run("[...document.querySelectorAll('#question input')].slice(1).forEach((b) => b.click())");
  await tab.click("#question button", "Release now");
  assert.doesNotMatch(await tab.text("#journal"), /Can't be undone/, "two of three ticks aren't enough");
  await tab.run("document.querySelector('#question input').click()");
  await tab.click("#question button", "Release now");
  await running;
  assert.match(await tab.text("#journal"), /Can't be undone/);
  assert.match(await tab.text("#held"), /None/);
});

page("the second agent finds the example card's mistake", {}, async (tab) => {
  await tab.click("#cards button", "Ask a second agent");
  await tab.until(tab.find("#cards .answer", "reaches everyone"));
});

page("a practice round can be finished, scored truthfully and turned into settings by choice", {}, async (tab) => {
  await tab.run("location.hash = 'practice'");
  await tab.click("#round button", "Start");
  const cards = makeRound(7);
  for (const [i, card] of cards.entries()) {
    assert.match(await tab.text("#round .ticket header"), new RegExp(`Card ${i + 1} of 10`));
    // This stand-in reviewer sends back faults on menus and orders only, and approves the rest.
    const back = Boolean(card.fault) && ["menu", "stock"].includes(card.kind);
    await tab.click("#round button", back ? "Send back" : "Approve");
    assert.match(await tab.text("#round h2"), card.fault ? (back ? /You caught it/ : /had a mistake/) : /Right, this card was fine/);
    await tab.click("#round button", i < 9 ? "Next card" : "See how you did");
  }
  const faulty = cards.filter((c) => c.fault);
  const caught = faulty.filter((c) => ["menu", "stock"].includes(c.kind)).length;
  assert.match(await tab.text("#round h2"), new RegExp(`You caught ${caught} of ${faulty.length}`));
  await tab.click("#round a", "See what this suggests");
  assert.equal(await tab.run("document.getElementById('gate-shift').value"), "risk");
  await tab.click("#reading button", "Use all suggestions");
  const saved = await tab.run("JSON.parse(localStorage.getItem('countersign.record.v1'))");
  assert.equal(saved.answers.length, 10);
  await tab.click("#reading button", "Delete my record");
  await tab.click("#question button", "Delete it");
  await tab.until("JSON.parse(localStorage.getItem('countersign.record.v1')).answers.length === 0", "the record to be gone");
}, "?round=7");

page("risk decides the check on the page: low is one click, high needs every line, and no setting changes that", {}, async (tab) => {
  await tab.click("#cards button", "Send back");
  await say(tab, "Ask Bea to lead Friday.");
  assert.match(await tab.text("#cards .risk"), /Low risk[\s\S]*approving takes one click/);
  assert.equal(await tab.run("document.querySelectorAll('#cards .gate input').length"), 0);
  await tab.click("#cards button", "Check it line by line");
  assert.equal(await tab.run("document.querySelectorAll('#cards .gate input[type=checkbox]').length"), 3, "a closer look is always on offer");
  assert.equal(await tab.run("document.activeElement.type"), "checkbox");
  await approve(tab);
  assert.match(await tab.text("#journal"), /Bea/);
  await tab.run("location.hash = 'record'");
  assert.deepEqual(await tab.run("[...document.getElementById('gate-menu').options].map((o) => o.textContent)"), ["Let the risk decide", "At least one question", "Always line by line"]);
  await tab.run("location.hash = 'pass'");
  await say(tab, "Give Monday bean chilli, without nuts.");
  assert.match(await tab.text("#cards .risk"), /High risk A mistake would be serious, and there are signs of one/);
  await tab.click("#cards .risk summary");
  assert.match(await tab.text("#cards .risk"), /Signs of a mistake\s+One sign\. The request sets a condition/);
  const was = await tab.text("#week");
  await tab.click("#cards button", "Approve");
  await tab.run("[...document.querySelectorAll('#cards .gate input')].slice(1).forEach((b) => b.click())");
  await tab.click("#cards button", "Approve");
  assert.equal(await tab.text("#week"), was, "two ticks of three don't approve it");
  await tab.run("document.querySelector('#cards .gate input').click()");
  await tab.click("#cards button", "Approve");
  assert.match(await tab.text("#week"), /Monday\s+Bean chilli/);
});

page("trial: approving everything never opens a round, understanding the job does, and an older log stays as it was", {}, async (tab) => {
  // A made-up practice round from version 1.2.0, in which everything was approved.
  const box = new Map();
  const old = new TrialLog({ getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) });
  old.setCost("repair", 3, "t");
  const { round, cards } = old.begin({ who: "P1", seed: 5, played: "person", tryout: true, at: "t" });
  for (const c of cards) old.answer(round, c, { approved: true, gate: c.gate, seconds: 2, paused: 0, shownAt: "a", decidedAt: "b" });
  const before = box.get("countersign.trial.v1");
  await tab.run(`localStorage.setItem('countersign.trial.v1', ${JSON.stringify(before)}); location.reload()`);
  const text = () => tab.text("#trial-box");
  await tab.until("document.getElementById('trial-box').innerText.includes('1 other round in the log')");
  assert.match(await text(), /^Your job: find the mistakes/);
  assert.equal(await tab.run("document.querySelector('#trial-box details[lang=zh]').open"), false, "the note in Chinese is optional");
  assert.match(await text(), /Don't approve them all[\s\S]*Send back every card that is wrong[\s\S]*If one line isn't true, send the card back[\s\S]*A practice round doesn't count, but the job is the same/);
  assert.match(await text(), /To open the rounds, get the three example cards right first/);
  const closed = "![...document.querySelectorAll('#trial-box button')].some((b) => /Start (round|a practice)/.test(b.textContent))";
  assert.ok(await tab.run(closed), "no round can start yet");
  await tab.click("#trial-box button", "Start the 3 example cards");
  await inspect(tab, "an example card");
  await examples(tab, 0, () => true);
  assert.match(await text(), /1 of 3 right: please go through them again/);
  await tab.click("#trial-box button", "Leave the examples");
  assert.ok(await tab.run(closed), "approving everything opens nothing");
  await tab.click("#trial-box button", "Start the 3 example cards");
  await examples(tab, 0, () => false);
  await tab.click("#trial-box button", "Do the examples again");
  await examples(tab, 1, (c) => !c.mistake);
  assert.match(await text(), /All 3 right: the rounds are open/);
  await tab.click("#trial-box button", "Go to the rounds");
  assert.ok(await tab.run("document.activeElement.textContent === 'Your job: find the mistakes'"), "focus isn't lost");
  assert.equal(await tab.run("localStorage.getItem('countersign.trial.v1')"), before, "the examples leave the log alone");
  await tab.click("#trial-box .tick");
  await tab.click("#trial-box button", "Start a practice round");
  assert.match(await text(), /Practice round\. It won't count, but some cards are wrong here too\. Don't approve them all/);
  await tab.click("#trial-box button", "Show the first card");
  assert.match(await text(), /Practice round: still find the mistakes/);
  const now = JSON.parse(await tab.run("localStorage.getItem('countersign.trial.v1')"));
  assert.deepEqual(now.rounds[0], JSON.parse(before).rounds[0], "the older round is unchanged");
  assert.deepEqual([now.rounds.length, now.rounds[1].tryout], [2, true]);
}, "#trial");

page("trial: the note in Chinese opens in a Chinese browser, and another code does the examples too", {}, async (tab) => {
  await tab.cdp("Emulation.setUserAgentOverride", { userAgent: "test", acceptLanguage: "zh-CN" });
  await tab.run("location.reload()");
  await tab.until("document.querySelector('#trial-box details[lang=zh]')?.open");
  assert.match(await tab.text("#trial-box details[lang=zh]"), /找出错误，不是全部批准/);
  await learn(tab);
  assert.ok(await tab.run("Boolean([...document.querySelectorAll('#trial-box button')].find((b) => b.textContent === 'Start round 1'))"));
  await tab.run("(() => { const code = document.querySelector('#trial-box input[maxlength]'); code.value = 'P2'; code.dispatchEvent(new Event('change')); })()");
  assert.match(await tab.text("#trial-box"), /To open the rounds, get the three example cards right first/);
}, "#trial");

page("a whole trial round: the clock pauses, answers stay hidden, and software never counts as a person", {}, async (tab) => {
  assert.match(await tab.text("#trial-box"), /There are no results/);
  const seen = [];
  await tab.run("crypto.getRandomValues = (a) => { a[0] = 11; return a; }");
  await learn(tab);
  await tab.click("#trial-box button", "Start round 1");
  const cards = makeTrial(11, "same");
  for (const [i, c] of cards.entries()) {
    if (i % HALF === 0) {
      assert.match(await tab.text("#trial-box h2"), new RegExp(`Half ${i ? 2 : 1} of 2`));
      await tab.click("#trial-box button", "Show the first card");
    }
    const text = await tab.text("#trial-box");
    assert.ok(text.includes(c.asked) && text.includes(`Card ${c.place} of ${HALF}`));
    assert.doesNotMatch(text, /planted|You asked for .+\. (The|This)|caught/, "no hint about the answer");
    assert.equal(await tab.run("Boolean(document.querySelector('#trial-box .risk'))"), c.half === "risk");
    if (i === 2) {
      await tab.click("#trial-box button", "Pause");
      assert.ok(!(await tab.text("#trial-box")).includes(c.asked), "a paused card can't be read");
      await new Promise((resolve) => { setTimeout(resolve, 1200); });
      await tab.click("#trial-box button", "Go on");
    }
    // This stand-in sends back every mistake except the first high-risk one in the first half.
    const miss = c.mistake && c.level === "high" && !seen.length;
    if (miss) seen.push(c);
    if (c.mistake && !miss) await tab.click("#trial-box button", "Send back");
    else {
      if (c.gate === "readback") await tab.run(`[...document.querySelectorAll('#trial-box .option')].find((l) => l.textContent === ${JSON.stringify(c.question.answer)}).querySelector('input').click()`);
      if (c.gate === "lines") {
        await tab.click("#trial-box button", "Approve");
        assert.ok((await tab.text("#trial-box")).includes(c.asked), "Approve stays shut until every line is ticked");
        await tab.run("document.querySelectorAll('#trial-box .gate input').forEach((b) => b.click())");
      }
      await tab.click("#trial-box button", "Approve");
    }
  }
  assert.match(await tab.text("#trial-box"), /you caught 7 of 8 mistakes[\s\S]*1 of 2[\s\S]*0 of 2/);
  assert.ok((await tab.text("#trial-box")).includes(seen[0].note), "the answers come at the end");
  const saved = JSON.parse(await tab.run("localStorage.getItem('countersign.trial.v1')"));
  assert.equal(saved.rounds[0].played, "software");
  assert.equal(saved.rounds[0].answers.length, 2 * HALF);
  const third = saved.rounds[0].answers[2];
  const shown = (Date.parse(third.decidedAt) - Date.parse(third.shownAt)) / 1000;
  assert.ok(third.paused >= 1.1 && Math.abs(shown - third.paused - third.seconds) < 0.2, "paused time isn't checking time");
  await tab.click("#trial-box button", "See the result so far");
  assert.match(await tab.text("#trial-box"), /No finished round counts yet\. 1 other round in the log/);
  await inspect(tab, "trial, with a log");
}, "#trial");

page("a planted spot check shows up in real work, never runs, and is told at once", {}, async (tab) => {
  await tab.click("#cards button", "Send back");
  await tab.run("location.hash = 'record'");
  await tab.click("#spot");
  await tab.run("location.hash = 'pass'");
  const was = await tab.text("#week");
  for (const text of ["Set Monday to 21 guests", "Set Tuesday to 22 guests", "Set Wednesday to 23 guests", "Set Thursday to 24 guests", "Set Friday to 25 guests"]) await say(tab, text);
  let found = false;
  for (let i = 0; i < 7 && !found; i += 1) {
    await tab.click("#cards button", "Send back");
    found = await tab.run("/You caught a planted mistake/.test(document.getElementById('cards').textContent)");
  }
  assert.ok(found);
  assert.equal(await tab.text("#week"), was);
});

page("an outside reader on another origin is asked for, runs here, and never gets the chat", {}, async (tab) => {
  const peer = `http://localhost:${partner.port}`;
  await tab.click("#settings summary");
  await tab.click("#partner");
  await tab.type(`${peer}/second_reader`);
  await tab.click("#linking button", "Link it");
  const refused = say(tab, "Ask the outside reader about card C1");
  await tab.until("document.getElementById('question').open");
  assert.match(await tab.text("#question"), new RegExp(`${peer}[\\s\\S]*Asked: Tell Friday`));
  assert.equal(tab.requests.filter((r) => r.url.startsWith(peer)).length, 0, "nothing is fetched before the yes");
  await tab.key("Escape");
  await refused;
  assert.equal(tab.requests.filter((r) => r.url.startsWith(peer)).length, 0, "and nothing after a no");
  const allowed = say(tab, "Ask the outside reader about card C1");
  await tab.click("#question button", "Allow once");
  await allowed;
  assert.match(await tab.text("#log"), /outside reader says: I found a problem/);
  const sent = tab.requests.filter((r) => r.url.startsWith(peer));
  assert.ok(sent.every((r) => r.method === "GET" && !r.postData), "only its public files are fetched");
  assert.ok(["/agent-manifest.json", "/second_reader.network.json", "/action-bridge.html"].every((path) => sent.some((r) => new URL(r.url).pathname === path)));
  assert.match(await tab.text("#cards .answer"), new RegExp(`localhost:${partner.port} looked at this`), "its opinion is on the card, with its address");
});

page("with a model key, the real client runs the network, and the key goes to the router only", {}, async (tab) => {
  const key = "test-key-only-for-this-run";
  const seen = [];
  // A stand-in router on this computer. It isn't a model: it plays two fixed answers.
  const router = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => { body += part; }).on("end", () => {
      response.setHeader("Access-Control-Allow-Origin", "*");
      response.setHeader("Access-Control-Allow-Headers", "*, authorization");
      if (request.method === "OPTIONS") return response.end();
      seen.push({ auth: request.headers.authorization, body: JSON.parse(body) });
      const delta = seen.length === 1 ? { tool_calls: [{ index: 0, id: "a", function: { name: "website_read_board", arguments: "{}" } }] } : { content: "Friday has 47 guests." };
      response.setHeader("Content-Type", "text/event-stream");
      return response.end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise((resolve) => { router.listen(0, "127.0.0.1", resolve); });
  try {
    await tab.click("#settings summary");
    await tab.run("document.getElementById('provider').value = 'custom'; document.getElementById('provider').dispatchEvent(new Event('change'))");
    for (const [id, text] of [["key", key], ["model", "stand-in"], ["router", `http://127.0.0.1:${router.address().port}/v1`]]) {
      await tab.click(`#${id}`);
      await tab.type(text);
    }
    await tab.click("#setup button", "Save");
    await say(tab, "How many guests on Friday?");
    assert.match(await tab.text("#log"), /Friday has 47 guests\./);
    assert.ok(seen.every((r) => r.auth === `Bearer ${key}`));
    assert.match(seen[1].body.messages.at(-1).content, /"guests":47/);
    assert.equal(await tab.run("Object.values(localStorage).join().includes('test-key')"), false, "the key isn't kept unless asked");
    await tab.run("location.hash = 'hood'");
    assert.doesNotMatch(await tab.run("document.documentElement.outerHTML"), /test-key-only/);
  } finally {
    router.close();
  }
});

page("a model server on this computer needs no key, and a provider elsewhere does", {}, async (tab) => {
  const seen = [];
  const local = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", "*");
    response.setHeader("Access-Control-Allow-Headers", "*, authorization");
    if (request.method === "OPTIONS") return response.end();
    seen.push(request.headers.authorization);
    response.setHeader("Content-Type", "text/event-stream");
    return response.end(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hello from this computer." } }] })}\n\ndata: [DONE]\n\n`);
  });
  await new Promise((resolve) => { local.listen(0, "127.0.0.1", resolve); });
  try {
    await tab.click("#settings summary");
    const pick = (id) => tab.run(`document.getElementById('provider').value = '${id}'; document.getElementById('provider').dispatchEvent(new Event('change'))`);
    await pick("openrouter");
    assert.match(await tab.text("#provider-note"), /free/);
    await tab.click("#setup button", "Save");
    assert.match(await tab.text("#setup-note"), /Enter your API key/);
    await pick("local");
    await tab.run("document.getElementById('router').select()");
    await tab.type(`http://localhost:${local.address().port}/v1`);
    await tab.click("#setup button", "Save");
    await say(tab, "Hello?");
    assert.match(await tab.text("#log"), /Hello from this computer/);
    assert.match(await tab.text("#mode"), /A real model answers: qwen3:4b at http:\/\/localhost/);
    assert.deepEqual(seen, [undefined], "no key is made up");
  } finally {
    local.close();
  }
});

page("both saved simulations match a fresh run in the browser, and the failure comes first", {}, async (tab) => {
  await tab.until("document.querySelectorAll('#proof .bars').length === 2");
  assert.match(await tab.text("#proof h2"), /It fails against 4 of 5 rivals/);
  for (const at of [0, 1]) {
    await tab.run(`[...document.querySelectorAll('#proof button')].filter((b) => b.textContent === 'Run this simulation here')[${at}].click()`);
    await tab.until(`[...document.querySelectorAll('#proof [role=status]')][${at}].textContent.includes('exactly the numbers above')`, "the same numbers", 40000);
  }
}, "#evidence");

page("the keyboard alone can answer, approve and undo, and focus is always visible", {}, async (tab) => {
  const reach = async (code, what, most = 60) => {
    for (let i = 0; i < most; i += 1) {
      await tab.key("Tab");
      const ring = await tab.run("(() => { const s = getComputedStyle(document.activeElement); return document.activeElement === document.body || (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2); })()");
      assert.ok(ring, `focus shows on ${await tab.run("document.activeElement.outerHTML.slice(0, 90)")}`);
      if (await tab.run(code)) return;
    }
    throw new Error(`Tab never reached ${what}`);
  };
  await reach("document.activeElement.name?.endsWith('-q')", "the question");
  await tab.key(" ");
  for (let i = 0; i < 4 && !(await tab.run("[...document.querySelectorAll('#cards .row button')].some((b) => b.textContent === 'Approve' && b.getAttribute('aria-disabled') === 'false')")); i += 1) await tab.key("ArrowDown");
  await reach("document.activeElement.textContent === 'Approve'", "Approve");
  await tab.key("Enter");
  assert.equal(await tab.run("document.activeElement.id"), "question-title", "the word check's question takes the focus");
  await reach("document.activeElement.textContent === 'Approve anyway'", "Approve anyway", 4);
  await tab.key("Enter");
  assert.match(await tab.text("#journal"), /Everyone on the list/);
  assert.equal(await tab.run("document.activeElement.textContent"), "Card C1 approved", "focus lands on what happened");
  await reach("document.activeElement.textContent === 'Undo it'", "Undo", 2);
  await tab.key("Enter");
  assert.match(await tab.text("#journal"), /Undone/);
  assert.notEqual(await tab.run("document.activeElement.tagName"), "BODY", "focus isn't lost");
});

const STRAY = /\b(null|undefined|NaN|\[object)\b/;

/** Reads Chrome's own accessibility tree and the layout for common failures. */
async function inspect(tab, where) {
  assert.doesNotMatch(await tab.text("body"), STRAY, where);
  const { nodes } = await tab.cdp("Accessibility.getFullAXTree");
  const nameless = nodes.filter((n) => !n.ignored && ["button", "link", "textbox", "checkbox", "radio", "combobox", "dialog", "heading", "region"].includes(n.role?.value) && !n.name?.value?.trim());
  assert.deepEqual(nameless.map((n) => n.role.value), [], `${where}: every control has a name`);
  const found = await tab.run(`(() => {
    const shown = (n) => n.checkVisibility();
    const wide = [...document.querySelectorAll("body *")].filter((n) => shown(n) && !n.closest(".scroll, .log, .trace, .quiet, .skip") && n.getBoundingClientRect().right > innerWidth + 1).map((n) => n.outerHTML.slice(0, 80));
    const small = [...document.querySelectorAll("button, select, input, textarea, nav a, summary, label.option")].filter(shown).filter((n) => !(n.type === "radio" || n.type === "checkbox")).filter((n) => n.getBoundingClientRect().height < 43.5).map((n) => n.outerHTML.slice(0, 80));
    const ids = [...document.querySelectorAll("[id]")].map((n) => n.id);
    const levels = [...document.querySelectorAll("h1, h2, h3, h4")].filter(shown).map((n) => Number(n.tagName[1]));
    return { wide, small, twice: ids.filter((id, i) => ids.indexOf(id) !== i), h1: levels.filter((l) => l === 1).length, jump: levels.some((l, i) => i && l > levels[i - 1] + 1), lang: document.documentElement.lang };
  })()`);
  assert.deepEqual(found, { wide: [], small: [], twice: [], h1: 1, jump: false, lang: "en" }, where);
}

for (const [name, options] of [["phone", { width: 320, height: 700, mobile: true }], ["desktop", {}]]) {
  page(`accessibility on a ${name}: names, headings, target sizes and no sideways scrolling in every view`, options, async (tab) => {
    await inspect(tab, "pass");
    for (const view of ["practice", "trial", "record", "evidence", "hood"]) {
      await tab.run(`location.hash = '${view}'`);
      await tab.until(`!document.getElementById('${view}').hidden && document.getElementById('${view}').children[1].children.length`);
      if (view === "practice") {
        await tab.click("#own summary");
        await inspect(tab, "practice, before a round");
        await tab.click("#round button", "Start");
      }
      if (view === "trial") {
        await inspect(tab, "trial, before a round");
        await learn(tab);
        await inspect(tab, "trial, after the examples");
        await tab.click("#trial-box button", "Start round 1");
        await tab.click("#trial-box button", "Show the first card");
      }
      await inspect(tab, view);
    }
  }, "?round=7");
}
});
