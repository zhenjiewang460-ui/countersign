// Under the hood: the published agents, what they may do, what they just did, and the receipts.

import { $, h, saveFile } from "./dom.js";

const EFFECT = { read: "reads only", write: "makes a card for you", irreversible: "asks you in a dialog" };

function describe(event) {
  switch (event.type) {
    case "turn.start": return "A message started.";
    case "turn.end": return event.ok ? "The message finished." : `The message stopped: ${event.error}`;
    case "agent.start": return `${event.agent} started${event.site === "this site" ? "" : ` (from ${event.site})`}.`;
    case "agent.end": return `${event.agent} finished.`;
    case "model.request": return `${event.agent} asked ${event.model} at ${event.router}.`;
    case "tool.start": return `${event.agent} called ${event.tool} with ${JSON.stringify(event.args)}.`;
    case "tool.end": return `${event.tool}: ${event.status}${event.reason ? `. ${event.reason}` : ""}`;
    case "consent": return `You were asked about ${event.origin} (${event.purpose}). Answer: ${event.decision}.`;
    case "peer.load": return `Loaded the network ${event.network} from ${event.origin}.`;
    case "consent.withdrawn": return `You took back your standing yes to ${event.origin}.`;
    case "bridge.open": return event.actions.length ? `${event.origin} opened a hidden page with its own checks: ${event.actions.join(", ")}.` : `${event.origin} shares no checks with this site.`;
    case "bridge.failed": return `The partner's check didn't open: ${event.reason}. Its agents answered without it.`;
    case "bridge.call": return `${event.origin} ran its own ${event.action} on ${JSON.stringify(event.args)}.`;
    case "policy.denied": return `Blocked ${event.origin}. This site's policy doesn't allow it.`;
    case "limit": return `Stopped at a limit: ${event.what}.`;
    default: return event.type;
  }
}

/** One receipt as a sentence. The full record is in the saved file. */
const receiptLine = (r) => `${r.card} ${r.decision}${r.approved_despite ? `, although the word check objected: ${r.approved_despite.join(" ")}` : "."} ${r.ran ? `Ran ${r.action}` : `Didn't run ${r.action}`} with ${JSON.stringify(r.args)}.`;

export function startHood(app) {
  const box = $("inside");
  const trace = h("ol", { class: "trace", reversed: true });
  const agents = new Map();
  const line = (event) => h("li", {}, `${new Date(event.at).toLocaleTimeString()} ${describe(event)}`);

  app.watchers.add((event) => {
    if (event.type === "agent.start") agents.get(event.agent)?.classList.add("busy");
    if (event.type === "agent.end" || event.type === "turn.end") for (const [name, node] of agents) if (event.type === "turn.end" || name === event.agent) node.classList.remove("busy");
    if (trace.isConnected) trace.prepend(line(event));
  });

  return () => {
    const { network, runtime, actions } = app;
    agents.clear();
    const list = [...network.agents.values()].map((agent) => {
      const uses = agent.tools.map((tool) => {
        if (tool.kind === "agent") return `hands work to ${tool.ref}`;
        if (tool.kind === "action") return `${tool.ref} (${EFFECT[actions.get(tool.ref)?.effect]})`;
        return `${tool.as || tool.ref} (another site, asks you first)`;
      });
      const node = h("li", {}, h("h3", {}, agent.name), h("p", {}, agent.description), h("p", {}, `Can use: ${uses.join(", ")}.`), h("details", {}, h("summary", {}, "Its full instructions"), h("blockquote", {}, agent.instructions)));
      agents.set(agent.name, node);
      return node;
    });
    trace.replaceChildren(...[...app.events].reverse().map(line));
    const { limits } = runtime;
    box.replaceChildren(
      h("p", {}, "The agents are data in a public file. A small runtime written for this project runs them in your browser. There's no server behind this page."),
      h("div", { class: "two" },
        h("section", {}, h("h2", {}, `The network: ${network.name}`), h("ul", { class: "net" }, list)),
        h("section", {},
          h("h2", {}, "What happened"),
          app.events.length ? trace : h("p", { class: "hint" }, "Nothing yet. Send a message on The pass."),
          h("h2", {}, "Limits for each message"),
          h("p", {}, `${limits.steps} steps per agent, ${limits.agentCalls} agent calls, ${limits.modelCalls} model calls, ${limits.remoteCalls} calls to other sites, ${limits.depth} levels deep and ${limits.seconds} seconds of work. The clock stops while you read a question.`),
          h("h2", {}, "Receipts"),
          h("p", {}, `Decisions on cards so far: ${app.pass.receipts.length}. Each receipt holds the request, the exact arguments, your words and your answer.`),
          app.pass.receipts.length ? h("ul", { class: "trace" }, app.pass.receipts.slice(-8).reverse().map((r) => h("li", {}, receiptLine(r)))) : null,
          h("p", { class: "row" }, h("button", { class: "button", type: "button", onclick: () => saveFile("countersign-receipts.json", { receipts: app.pass.receipts, journal: app.kitchen.journal, trace: app.events }) }, "Save receipts and log")))),
    );
    if (!trace.isConnected && app.events.length) box.querySelector("section:last-child h2").after(trace);
  };
}
