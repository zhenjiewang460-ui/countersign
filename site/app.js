// Starts the page: loads the published network, connects the runtime to the pass, and draws the views.

import { Kitchen, DAYS, DISHES, GROUPS, say, tell, title } from "./lib/kitchen.js";
import { GuideModel } from "./lib/guide.js";
import { Pass } from "./lib/pass.js";
import { CheckRecord } from "./lib/record.js";
import { rateCard } from "./lib/risk.js";
import { ActionRegistry } from "./runtime/actions.js";
import { RouterModel } from "./runtime/model.js";
import { loadNetwork, parseNetwork, pickNetwork } from "./runtime/network.js";
import { PeerPolicy, readPeerUrl } from "./runtime/peers.js";
import { AgentRuntime } from "./runtime/runner.js";
import { describeRelease, registerActions } from "./site-actions.js";
import { $, announce, askInDialog, h } from "./ui/dom.js";
import { startEvidence } from "./ui/evidence.js";
import { riskBox, tickList } from "./ui/gate.js";
import { startHood } from "./ui/hood.js";
import { startPractice } from "./ui/practice.js";
import { startRecord } from "./ui/record.js";
import { ticket } from "./ui/ticket.js";
import { startTrial } from "./ui/trial.js";

const PROVIDERS = {
  otari: { name: "Otari", router: "https://api.otari.ai/api/v1", model: "alibaba/qwen3.8-flash" },
  openrouter: { name: "OpenRouter", router: "https://openrouter.ai/api/v1", model: "google/gemma-4-31b-it:free", note: "This model is free with an OpenRouter account. It allows about 50 requests a day, and one message can use five. Its provider may keep what you send." },
  openai: { name: "OpenAI", router: "https://api.openai.com/v1", model: "gpt-5.5" },
  anthropic: { name: "Anthropic", router: "https://api.anthropic.com/v1", model: "claude-haiku-5-5" },
  local: { name: "A model on this computer", router: "http://localhost:11434/v1", model: "qwen3:4b", note: "For a local model server such as Ollama. It needs no key, and nothing leaves this computer. The server must allow this site's address." },
  custom: { name: "Another provider", router: "", model: "" },
};
/** A server on the visitor's own computer needs no key. */
const isLocal = (address) => {
  try {
    return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(address).hostname);
  } catch {
    return false;
  }
};
const IDEAS = [
  "Set Wednesday to 24 guests and order 20 kg of rice.",
  "Give Monday bean chilli, without nuts.",
  "Ask Bea to lead Friday.",
  "Tell Monday's volunteers that set-up starts at 4:45.",
  "How well am I checking?",
  "Release the held notices.",
];

class Store {
  static read(area, key) {
    try {
      return JSON.parse(area.getItem(key) || "null");
    } catch {
      return null;
    }
  }

  static write(area, key, value) {
    try {
      if (value === null) area.removeItem(key);
      else area.setItem(key, JSON.stringify(value));
    } catch {
      // Without storage the setting lasts for this visit.
    }
  }
}

class App {
  constructor({ network, manifest, links }) {
    Object.assign(this, { network, manifest });
    this.publishedLinks = links;
    this.kitchen = new Kitchen();
    this.record = new CheckRecord();
    this.pass = new Pass(this.kitchen, {
      gates: () => this.record.gates, spotChecks: () => this.record.spotChecks,
      onAnswer: (answer) => this.record.add(answer), origin: location.origin,
    });
    this.actions = new ActionRegistry();
    registerActions(this.actions, { kitchen: this.kitchen, pass: this.pass, record: this.record });
    this.events = [];
    this.watchers = new Set();
    this.checking = new Map();
    this.partner = Store.read(localStorage, "countersign.partner");
    this.settings = Store.read(sessionStorage, "countersign.model") || Store.read(localStorage, "countersign.model");
    this.connect();
    this.kitchen.onChange(() => this.drawKitchen());
    this.pass.onChange(() => this.drawCards());
    this.record.onChange(() => this.drawCards());
  }

  /** Builds the runtime for the current model and links. The network and actions never change. */
  connect() {
    const real = Boolean(this.settings?.key || isLocal(this.settings?.router));
    const model = real ? new RouterModel({ baseUrl: this.settings.router, model: this.settings.model, key: this.settings.key, needsKey: !isLocal(this.settings.router) }) : new GuideModel();
    const policy = new PeerPolicy(this.manifest);
    const links = { ...this.publishedLinks };
    if (this.partner) {
      try {
        policy.allowByVisitor(readPeerUrl(this.partner).origin);
        links.outside_reader = this.partner;
      } catch {
        this.partner = null;
      }
    }
    this.runtime = new AgentRuntime({
      network: this.network, model, actions: this.actions, policy, links,
      selfId: new URL(this.network.name, new URL(".", location.href)).href,
      gate: { propose: (call) => this.pass.propose(call), confirm: (call) => this.confirmRelease(call), consent: (request) => this.askConsent(request) },
      onEvent: (event) => this.onEvent(event),
    });
    this.drawAllowed();
    $("mode").textContent = real ? `A real model answers: ${this.settings.model} at ${model.origin}.` : "A scripted guide answers. It isn't AI, but it runs the same agents, tools and checks.";
  }

  onEvent(event) {
    this.events.push(event);
    if (this.events.length > 400) this.events.shift();
    // The checker's answer goes on the card it looked at.
    if (event.type === "tool.start" && event.tool === "checker") this.checking.set("now", event.args.card_id);
    if (event.type === "tool.end" && event.tool === "checker" && event.answer) this.pass.setSecond(this.checking.get("now"), event.answer);
    if (event.type === "tool.end" && event.kind === "peer" && event.answer) this.pass.setOutside(this.askedOutside, { text: event.answer, from: new URL(event.from).origin });
    if (event.type === "tool.start" && event.kind === "peer") this.askedOutside = this.pass.waiting().find((card) => String(event.args.request || "").includes(this.pass.face(card).words))?.id;
    if (event.type.startsWith("consent")) this.drawAllowed();
    if (event.type === "agent.start") this.step(`${event.agent.replace(/_/g, " ")} is working`);
    for (const watcher of this.watchers) watcher(event);
  }

  /** Partners with a standing yes, each with a way to take it back. */
  drawAllowed() {
    // The runtime records a yes just after it reports it.
    setTimeout(() => $("allowed").replaceChildren(...this.runtime.approvals.map((origin) => h("p", { class: "row" }, `${new URL(origin).host} may be contacted until you close this page.`,
      h("button", { class: "button", type: "button", onclick: () => {
        this.runtime.revoke(origin);
        $("setup-note").textContent = `The page asks you again before it contacts ${new URL(origin).host}.`;
        $("partner").focus();
      } }, "Stop allowing")))));
  }

  async confirmRelease({ args, requestId }) {
    const notices = describeRelease(args, this.kitchen);
    const people = notices.reduce((sum, note) => sum + note.people, 0);
    const risk = rateCard({ kind: "release", args }, this.kitchen.state);
    return askInDialog({
      heading: `Release ${notices.length === 1 ? "this notice" : `these ${notices.length} notices`} to ${people} people?`,
      body: [
        h("dl", {}, notices.flatMap((note) => [h("dt", {}, `${note.to}, ${note.people} people`), h("dd", {}, `“${note.text}”`)])),
        riskBox(risk, risk.check),
        h("p", { class: "hint" }, "In this practice kitchen nobody is really contacted."),
        requestId ? h("p", { class: "hint" }, `Request ${requestId}`) : null,
      ],
      // The one step nobody can take back always gets the full check. No setting reaches it.
      needs: (change) => tickList("Tick each line before you release", ["I mean to reach everyone on each list above.", "Every word is right, and nothing is missing or added.", "It can go out now, and I won't need it back."], change),
      refuse: { label: "Keep holding", value: false },
      options: [{ label: "Release now", value: true, look: "back" }],
    });
  }

  async askConsent({ origin, kind, purpose, request }) {
    return askInDialog({
      heading: `Contact ${new URL(origin).host}?`,
      body: [
        h("p", {}, `An agent wants to contact another site at ${origin}. What for: ${purpose.charAt(0).toLowerCase()}${purpose.slice(1)}.`),
        h("p", {}, "This is everything it would send:"),
        h("blockquote", {}, request),
        h("p", { class: "hint" }, kind === "peer" ? "The other site's agents would run in this page, on your model and key. Its own page, in a hidden frame, may run a check on this text too. That site never gets your key, this chat or your record. Its answer may be wrong." : "The server gets the text above. It never gets your model key."),
      ],
      refuse: { label: "Don't contact it", value: "decline" },
      options: [{ label: "Allow once", value: "allow" }, { label: "Allow until I close the page", value: "session", look: "" }],
    });
  }

  // The chat

  addMessage(kind, text) {
    const line = h("p", { class: kind }, h("span", { class: "quiet" }, kind === "me" ? "You: " : kind === "steps" ? "" : "Agent: "), text);
    $("log").append(line);
    $("log").scrollTop = $("log").scrollHeight;
    return line;
  }

  step(text) {
    if (this.steps) this.steps.lastChild.textContent = `${title(text)}…`;
  }

  async send(message) {
    const text = message.trim();
    if (!text || this.busy) return;
    this.busy = true;
    this.addMessage("me", text);
    $("message").value = "";
    $("stop").removeAttribute("aria-disabled");
    $("send").setAttribute("aria-disabled", "true");
    this.steps = this.addMessage("steps", "Working…");
    const before = new Set(this.pass.waiting().map((card) => card.id));
    let answer = null;
    try {
      const reply = await this.runtime.send(text, { onText: (piece) => {
        answer ||= this.addMessage("agent", "");
        answer.lastChild.textContent += piece;
        $("log").scrollTop = $("log").scrollHeight;
      } });
      if (!answer) this.addMessage("agent", reply || "The model sent an empty answer. Try again or pick another model.");
      else answer.lastChild.textContent = reply || answer.lastChild.textContent;
    } catch (error) {
      this.addMessage("problem", error.message);
      if (error.name === "SetupError") $("settings").open = true;
    } finally {
      this.steps.remove();
      this.steps = null;
      this.busy = false;
      $("stop").setAttribute("aria-disabled", "true");
      $("send").removeAttribute("aria-disabled");
      const added = this.pass.waiting().filter((card) => !before.has(card.id)).length;
      if (added) announce(`${added} new ${added === 1 ? "card is" : "cards are"} waiting for you.`);
    }
  }

  startChat() {
    $("ask").addEventListener("submit", (event) => {
      event.preventDefault();
      this.send($("message").value);
    });
    $("message").addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        this.send($("message").value);
      }
    });
    $("stop").addEventListener("click", () => this.runtime.stop());
    $("ideas").append(...IDEAS.map((text) => h("button", { type: "button", onclick: () => this.send(text) }, text)));
    this.addMessage("agent", "Tell me what to change this week. I can only propose. You decide on each card.");
  }

  startSettings() {
    const pick = (id) => {
      $("router").value = PROVIDERS[id].router;
      $("model").value = PROVIDERS[id].model;
      $("provider-note").textContent = PROVIDERS[id].note || "";
    };
    $("provider").append(...Object.entries(PROVIDERS).map(([id, p]) => h("option", { value: id }, p.name)));
    pick("otari");
    if (this.settings) {
      $("router").value = this.settings.router;
      $("model").value = this.settings.model;
      $("provider").value = Object.keys(PROVIDERS).find((id) => PROVIDERS[id].router === this.settings.router) || "custom";
    }
    $("partner").value = this.partner || "";
    $("provider").addEventListener("change", () => pick($("provider").value));
    const note = (text) => { $("setup-note").textContent = text; };
    $("setup").addEventListener("submit", (event) => {
      event.preventDefault();
      const next = { router: $("router").value.trim().replace(/\/+$/, ""), model: $("model").value.trim(), key: $("key").value.trim() || (isLocal($("router").value) ? "" : this.settings?.key) || "" };
      let url = null;
      try {
        url = new URL(next.router);
      } catch {
        // Reported below.
      }
      if (!url || !(url.protocol === "https:" || isLocal(url))) return note("Enter the provider's full https address.");
      if (!next.model) return note("Enter a model name.");
      if (!next.key && !isLocal(next.router)) return note("Enter your API key.");
      if (this.settings?.key && !$("key").value.trim() && this.settings.router !== next.router) return note("Enter the key for this provider. Your saved key belongs to another address and won't be sent here.");
      this.settings = next;
      Store.write(sessionStorage, "countersign.model", next);
      Store.write(localStorage, "countersign.model", $("keep").checked ? next : null);
      $("key").value = "";
      this.connect();
      return note(`Saved. ${next.model} will answer from now on.`);
    });
    $("forget").addEventListener("click", () => {
      this.settings = null;
      Store.write(sessionStorage, "countersign.model", null);
      Store.write(localStorage, "countersign.model", null);
      this.connect();
      note("The key is removed from this browser. The scripted guide answers again.");
    });
    $("linking").addEventListener("submit", (event) => {
      event.preventDefault();
      const value = $("partner").value.trim();
      try {
        this.partner = value ? readPeerUrl(value).id : null;
      } catch (error) {
        return note(error.message);
      }
      Store.write(localStorage, "countersign.partner", this.partner);
      this.connect();
      this.drawCards();
      return note(value ? "Linked. The page asks you before each contact." : "No outside reader is linked.");
    });
  }

  // The pass

  drawCards(focus = false) {
    const waiting = this.pass.waiting();
    const box = $("cards");
    $("queue-title").textContent = waiting.length ? `Waiting for you: ${waiting.length}` : "Waiting for you";
    const top = waiting[0];
    const key = top ? JSON.stringify([top.id, Boolean(top.planted && !top.planted.done), this.pass.riskOf(top), this.pass.gateFor(top), top.second, top.outside, Boolean(this.runtime?.links.outside_reader), top.moved, top.example, waiting.length]) : "none";
    if (box.dataset.key !== key || this.flash) {
      box.dataset.key = key;
      const nodes = [];
      if (this.flash) nodes.push(this.flash);
      if (!top) nodes.push(h("div", { class: "empty" }, h("p", {}, "No cards are waiting. Ask the agent for a change, or pick a request beside the chat.")));
      else {
        const face = this.pass.face(top);
        const extra = [];
        if (top.second) extra.push(h("div", { class: "answer" }, h("h3", {}, "A second agent looked at this"), h("p", {}, top.second)));
        if (top.outside) extra.push(h("div", { class: "answer" }, h("h3", {}, `An agent at ${new URL(top.outside.from).host} looked at this`), h("p", {}, top.outside.text), h("p", { class: "hint" }, "It saw only the request and the change. It can be wrong.")));
        const risk = this.pass.riskOf(top);
        nodes.push(ticket({ face, risk, gate: this.pass.gateFor(top, risk), heading: `Card ${top.id}${top.example ? ", an example" : ""}`, extra, onDecide: (approve, checked) => this.decide(top.id, approve, checked), onMore: () => {
          this.pass.checkClosely(top.id);
          announce("This card now asks for the line-by-line check.");
          box.querySelector(".gate input")?.focus();
        } }));
        const looks = [
          top.second ? null : h("button", { class: "button", type: "button", onclick: () => this.send(`Check card ${top.id}`) }, "Ask a second agent to check it"),
          top.outside || !this.runtime?.links.outside_reader ? null : h("button", { class: "button", type: "button", onclick: () => this.send(`Ask the outside reader about card ${top.id}`) }, "Ask an agent on another site"),
        ].filter(Boolean);
        if (looks.length) nodes.push(h("p", { class: "row" }, looks));
        if (waiting.length > 1) nodes.push(h("p", { class: "hint" }, `Next: ${waiting.slice(1).map((card) => `${card.id}, ${this.pass.face(card).plan.changes[0].label}`).join("; ")}`));
      }
      this.flash = null;
      box.replaceChildren(...nodes);
    }
    if (focus) (box.querySelector("[tabindex='-1']") || $("queue-title")).focus();
    this.drawHeld();
  }

  /** The word check speaks only now, after the person has judged the card for themselves. */
  async confirmDoubts(doubts) {
    return askInDialog({
      heading: "Look once more",
      body: [
        h("p", {}, "You pressed Approve, and nothing has changed yet. A plain word check disagrees:"),
        h("ul", {}, doubts.map((text) => h("li", {}, text))),
        h("p", { class: "hint" }, "It compares only days, numbers and whether everyone is reached, so it can be wrong or miss things. It waits until you've decided, so that you don't lean on it."),
      ],
      refuse: { label: "Go back to the card", value: false },
      options: [{ label: "Approve anyway", value: true, look: "back" }],
    });
  }

  /** Shows what just happened, with the way back beside it. */
  flashDone(heading, text, button, onclick) {
    this.flash = h("div", { class: "answer" }, h("h3", { tabindex: "-1" }, heading), h("p", {}, text), h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick }, button)));
  }

  async decide(id, approve, checked = null) {
    const doubts = approve ? this.pass.doubts(id) : [];
    if (doubts.length && !(await this.confirmDoubts(doubts))) {
      announce("Nothing changed. The card is still waiting.");
      ($("cards").querySelector(".ticket [tabindex]") || $("queue-title")).focus();
      return;
    }
    const result = this.pass.decide(id, approve, { doubts, checked });
    if (result.planted) {
      this.flash = h("div", { class: `answer ${result.caught ? "right" : "wrong"}` }, h("h3", { tabindex: "-1" }, result.caught ? "You caught a planted mistake" : "That was a planted mistake"),
        h("p", {}, result.note), h("p", {}, "It could never run. The agent's real card is below."));
      announce(result.caught ? "You caught a planted mistake." : "That was a planted mistake. Nothing was changed.");
    } else if (!result.ok) {
      this.flash = h("div", { class: "answer wrong" }, h("h3", { tabindex: "-1" }, "Not done"), h("p", {}, result.reason));
      announce(result.reason);
    } else if (approve) {
      this.flashDone(`Card ${id} approved`, [tell(this.pass.get(id).plan.changes[0]), h("br"), "You can undo this now, or later under Done so far."], "Undo it", () => {
        const done = this.kitchen.undo(result.entry);
        this.flash = h("div", { class: "answer" }, h("h3", { tabindex: "-1" }, done.ok ? "Undone" : "Not undone"), h("p", {}, done.ok ? `Card ${id}'s change is taken back.` : done.reason));
        announce(done.ok ? "Undone." : done.reason);
        this.drawCards(true);
      });
      announce(`Card ${id} approved. You can undo it.`);
    } else {
      this.flashDone(`Card ${id} sent back`, "Nothing changed.", "Put it back in the queue", () => {
        const back = this.pass.reopen(id);
        announce(back.ok ? `Card ${id} is waiting again.` : back.reason);
        this.drawCards(true);
      });
      announce(`Card ${id} sent back. Nothing changed.`);
    }
    this.drawCards(true);
  }

  drawHeld() {
    const held = this.kitchen.held();
    $("held").replaceChildren(held.length
      ? h("div", {}, h("ul", {}, held.map((note) => h("li", {}, `To ${GROUPS[note.group].name} (${GROUPS[note.group].people} people): “${note.text}”`))),
        h("button", { class: "button", type: "button", onclick: () => this.releaseAll() }, held.length === 1 ? "Release it" : `Release all ${held.length}`))
      : h("p", { class: "hint" }, "None. Approved notices wait here until you release them."));
  }

  /** The page's own button and the agent's tool share one release path and one question. */
  async releaseAll() {
    const ids = this.kitchen.held().map((note) => note.id);
    if (await this.confirmRelease({ args: { ids } })) {
      const done = this.kitchen.release(ids);
      announce(done.ok ? "Released. This can't be undone." : done.reason);
    }
  }

  drawKitchen() {
    const { services, stock, orders } = this.kitchen.state;
    const touched = new Set(this.kitchen.journal.filter((e) => !e.undone).flatMap((e) => e.changes.map((c) => c.path)));
    const cell = (path, text, label) => h("td", { class: touched.has(path) ? "new" : null, "data-l": label }, text, touched.has(path) ? h("span", { class: "quiet" }, " (changed)") : null);
    $("week").className = "stack";
    $("week").replaceChildren(
      h("caption", {}, "Yellow underlines mark what you approved."),
      h("thead", {}, h("tr", {}, ["Day", "Dish", "Guests", "Lead"].map((text) => h("th", { scope: "col" }, text)))),
      h("tbody", {}, DAYS.map((day) => h("tr", {}, h("th", { scope: "row" }, title(day)),
        cell(`services.${day}.dish`, DISHES[services[day].dish].name, "Dish"), cell(`services.${day}.guests`, String(services[day].guests), "Guests"), cell(`services.${day}.lead`, services[day].lead, "Lead")))),
    );
    const ordered = Object.entries(orders).filter(([, amount]) => amount);
    $("stock").textContent = ordered.length ? `On order: ${ordered.map(([id, amount]) => `${amount} ${stock[id].unit} of ${stock[id].name.toLowerCase()}`).join(", ")}.` : "Nothing is on order.";
    const entries = [...this.kitchen.journal].reverse();
    $("journal").replaceChildren(...(entries.length ? entries.map((entry) => this.drawEntry(entry)) : [h("li", {}, "Nothing yet. Changes you approve appear here, each with its own Undo.")]));
    this.drawHeld();
  }

  drawEntry(entry) {
    const [change] = entry.changes;
    const text = entry.kind === "release" ? `Released ${entry.changes.length === 1 ? "a notice" : `${entry.changes.length} notices`}` : `${change.label}: ${change.before === null ? "" : `${say(change, change.before)} to `}${say(change, change.after)}`;
    const block = entry.undone ? null : this.kitchen.blockers(entry.id);
    const undo = (cascade) => () => {
      const done = this.kitchen.undo(entry.id, { cascade });
      announce(done.ok ? `Undone: ${done.undone.map((id) => `#${id}`).join(", ")}.` : done.reason);
      $("done-title").focus();
    };
    let tail;
    if (entry.undone) tail = h("span", {}, "Undone");
    else if (!block) tail = h("button", { class: "button", type: "button", "aria-label": `Undo #${entry.id}, ${change.label}`, onclick: undo(false) }, "Undo");
    else if (block.later.length) tail = h("span", {}, `${block.reason} `, h("button", { class: "button", type: "button", onclick: undo(true) }, `Undo #${entry.id} and those`));
    else tail = h("span", { class: "hint" }, "Can't be undone");
    return h("li", {}, h("span", { class: entry.undone ? "undone" : null }, `#${entry.id} ${text}`), tail);
  }

  // Views

  showView(focus = true) {
    const views = [...document.querySelectorAll("[data-view]")];
    const id = views.some((view) => view.id === location.hash.slice(1)) ? location.hash.slice(1) : "pass";
    for (const view of views) view.hidden = view.id !== id;
    for (const link of document.querySelectorAll("nav a")) {
      if (link.hash === `#${id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (focus) {
      scrollTo(0, 0);
      const heading = $(`${id}-title`);
      heading.tabIndex = -1;
      heading.focus();
    }
    this.views?.[id]?.();
  }

  /** One card is waiting when the page opens. It holds a real mistake, and the page says it is an example. */
  addExample() {
    this.pass.propose({
      id: "example", action: "hold_notice",
      args: { group: "everyone", text: "Friday set-up starts at 5:15 this week.", reason: "This list has the people who need to know.", sure: 96 },
      context: { agent: "planner", words: "Tell Friday's volunteers that set-up starts at 5:15." },
    });
    this.pass.cards[0].example = true;
  }

  start() {
    this.addExample();
    this.startChat();
    this.startSettings();
    this.drawKitchen();
    this.drawCards();
    this.views = { practice: startPractice(this), trial: startTrial({ box: $("trial-box"), storage: localStorage }), record: startRecord(this), evidence: startEvidence(this), hood: startHood(this) };
    addEventListener("hashchange", () => this.showView());
    this.showView(false);
    // An address such as #practice would scroll past the page's header.
    if (location.hash) requestAnimationFrame(() => scrollTo(0, 0));
  }
}

async function boot() {
  const read = async (path) => {
    const response = await fetch(path, { credentials: "omit" });
    if (!response.ok) throw new Error(`${path} answered HTTP ${response.status}`);
    return response.text();
  };
  const manifest = parseNetwork(await read("agent-manifest.json"));
  const entry = pickNetwork(manifest, "saltmarsh_kitchen");
  const links = await read("links.json").then((text) => JSON.parse(text).networks?.[entry.name] || {}).catch(() => ({}));
  const network = loadNetwork(parseNetwork(await read(entry.hocon)), { name: entry.name, frontMan: entry.front_man, links });
  const app = new App({ network, manifest, links });
  app.start();
}

boot().catch((error) => {
  // Validation errors are shown, never swallowed. Nothing has been sent to a model at this point.
  $("main").prepend(h("p", { class: "answer wrong", role: "alert" }, `The agents couldn't start. ${error.message}`));
});
