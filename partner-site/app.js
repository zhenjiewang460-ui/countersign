// Second Reader: a small agent site on its own origin, running the same runtime as Countersign.

import { compareWords } from "./lib/compare.js";
import { ActionRegistry } from "./runtime/actions.js";
import { RouterModel } from "./runtime/model.js";
import { loadNetwork, parseNetwork, pickNetwork } from "./runtime/network.js";
import { PeerPolicy } from "./runtime/peers.js";
import { AgentRuntime } from "./runtime/runner.js";
import { registerActions } from "./shared-actions.js";

const $ = (id) => document.getElementById(id);

const actions = new ActionRegistry();
registerActions(actions);

let settings = JSON.parse(sessionStorage.getItem("second-reader.model") || "null");
if (settings) Object.assign($("model"), { value: settings.model }) && ($("router").value = settings.router);
let runtime = null;
const read = (path) => fetch(path, { credentials: "omit" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`${path} answered HTTP ${r.status}`))));

async function connect() {
  const manifest = parseNetwork(await read("agent-manifest.json"));
  const entry = pickNetwork(manifest, "second_reader");
  const network = loadNetwork(parseNetwork(await read(entry.hocon)), { name: entry.name, frontMan: entry.front_man });
  runtime = new AgentRuntime({
    network, actions, policy: new PeerPolicy(manifest), gate: {}, selfId: new URL(entry.name, new URL(".", location.href)).href,
    model: new RouterModel({ baseUrl: settings?.router || $("router").value, model: settings?.model || $("model").value, key: settings?.key || "" }),
  });
}

const show = (who, text) => {
  const line = document.createElement("p");
  line.textContent = `${who}: ${text}`;
  $("log").append(line);
};

$("compare").addEventListener("submit", (event) => {
  event.preventDefault();
  $("result").textContent = compareWords($("asked").value, $("change").value);
});
$("setup").addEventListener("submit", (event) => {
  event.preventDefault();
  settings = { key: $("key").value.trim() || settings?.key || "", model: $("model").value.trim(), router: $("router").value.trim() };
  sessionStorage.setItem("second-reader.model", JSON.stringify(settings));
  $("key").value = "";
  connect().then(() => { $("note").textContent = "Saved."; }, (error) => { $("note").textContent = error.message; });
});
const send = async (event) => {
  event.preventDefault();
  const text = $("message").value.trim();
  if (!text || !runtime) return;
  $("message").value = "";
  show("You", text);
  try {
    show("Reader", await runtime.send(text));
  } catch (error) {
    show("Problem", error.message);
  }
};
$("ask").addEventListener("submit", send);
$("message").addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) send(event); });
connect().catch((error) => { $("note").textContent = `The agents couldn't start. ${error.message}`; });
