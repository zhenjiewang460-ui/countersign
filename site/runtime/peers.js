// Loads another site's published network so it can run in this visitor's browser.
// Spec: section 3.2. Nothing is fetched until the visitor agrees to that origin.

import { loadNetwork, parseNetwork, pickNetwork } from "./network.js";

const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** Splits a network URL into its site folder and exact network name. */
export function readPeerUrl(url, base = globalThis.location?.href) {
  const parsed = new URL(url, base);
  if (!/^https?:$/.test(parsed.protocol)) throw new Error("A partner address must start with https.");
  if (parsed.protocol === "http:" && !LOOPBACK.test(parsed.hostname)) throw new Error("A partner address must use https.");
  if (parsed.username || parsed.password) throw new Error("A partner address can't hold a user name or password.");
  const parts = parsed.pathname.split("/");
  const name = decodeURIComponent(parts.pop() || "");
  if (!name || /\.(json|hocon)$/i.test(name)) throw new Error("A partner address must end in the network's name.");
  return { origin: parsed.origin, folder: `${parsed.origin}${parts.join("/")}/`, name, id: `${parsed.origin}${parts.join("/")}/${name}` };
}

/** Which partner origins this site may contact. A link the visitor typed is their own explicit choice. */
export class PeerPolicy {
  constructor(manifest = {}) {
    this.allowed = new Set((manifest.allowed_peers || []).map((entry) => String(entry).replace(/\/$/, "")));
    this.open = manifest.peer_policy?.mode === "open";
    this.denied = new Set(manifest.peer_policy?.deny_origins || []);
  }

  permits(origin) {
    return !this.denied.has(origin) && (this.open || this.allowed.has(origin));
  }

  allowByVisitor(origin) {
    if (!this.denied.has(origin)) this.allowed.add(origin);
  }
}

async function getText(url, { fetchImpl, signal }) {
  let response;
  try {
    // Redirects fail closed: another origin would need its own approval.
    response = await fetchImpl(url, { signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  } catch (error) {
    if (signal?.aborted) throw signal.reason || error;
    throw new Error(`couldn't read ${url}. The site may be down, redirect, or refuse other sites`);
  }
  if (!response.ok) throw new Error(`${url} answered HTTP ${response.status}`);
  const text = await response.text();
  if (text.length > 2_000_000) throw new Error(`${url} is too large`);
  return text;
}

/**
 * Fetches and validates one named network. `approve(origin)` is called again if the
 * definition lives on an origin the visitor has not agreed to.
 */
export async function loadPeer(peer, { approve, fetchImpl = (...a) => fetch(...a), signal }) {
  const manifest = parseNetwork(await getText(`${peer.folder}agent-manifest.json`, { fetchImpl, signal }));
  const entry = pickNetwork(manifest, peer.name);
  // Where the partner answers calls to its own read-only checks. It must be on the partner's own origin.
  let bridge = null;
  if (manifest.actions?.version === 1 && typeof manifest.actions.bridge === "string") {
    const url = new URL(manifest.actions.bridge, peer.folder);
    if (url.origin === peer.origin && !url.username && !url.password) bridge = url.href;
  }
  const shared = Array.isArray(manifest.actions?.agentTools) ? manifest.actions.agentTools : [];
  const definition = new URL(entry.hocon, peer.folder);
  if (definition.origin !== peer.origin) {
    if (definition.protocol !== "https:" && !LOOPBACK.test(definition.hostname)) throw new Error("the partner's network file is not on https");
    if (!(await approve(definition.origin))) throw new Error(`the visitor declined ${definition.origin}`);
  }
  let links = {};
  try {
    const file = JSON.parse(await getText(`${peer.folder}links.json`, { fetchImpl, signal }));
    links = file?.networks?.[peer.name] || {};
  } catch {
    // links.json is optional. A name it would have bound then fails validation.
  }
  const network = loadNetwork(parseNetwork(await getText(definition.href, { fetchImpl, signal })), { name: peer.name, frontMan: entry.front_man, links });
  return { ...network, bridge, shared };
}
