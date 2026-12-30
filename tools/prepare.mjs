// Prepares the two sites for hosting.
//
//   node tools/prepare.mjs                              copies the shared code into partner-site
//   node tools/prepare.mjs --check                      says whether the copies are up to date
//   node tools/prepare.mjs --partner https://host/second_reader
//                                                       also links the main site to a hosted Second Reader
//   node tools/prepare.mjs --partner none               removes that link

import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { readPeerUrl } from "../site/runtime/peers.js";

const site = new URL("../site/", import.meta.url);
const partner = new URL("../partner-site/", import.meta.url);
const shared = [...(await readdir(new URL("runtime/", site))).map((name) => `runtime/${name}`), "lib/compare.js"];

if (process.argv.includes("--check")) {
  const stale = [];
  for (const name of shared) {
    const [a, b] = await Promise.all([readFile(new URL(name, site), "utf8"), readFile(new URL(name, partner), "utf8").catch(() => null)]);
    if (a !== b) stale.push(name);
  }
  console.log(stale.length ? `Out of date in partner-site: ${stale.join(", ")}` : "OK: partner-site has the current shared code.");
  process.exit(stale.length ? 1 : 0);
}

for (const folder of ["runtime/", "lib/"]) await mkdir(new URL(folder, partner), { recursive: true });
for (const name of shared) await copyFile(new URL(name, site), new URL(name, partner));
console.log(`Copied ${shared.length} shared files into partner-site.`);

const at = process.argv.indexOf("--partner");
if (at > 0) {
  const value = process.argv[at + 1];
  const peer = value === "none" ? null : readPeerUrl(value);
  const edit = async (name, change) => {
    const file = new URL(name, site);
    const doc = JSON.parse(await readFile(file, "utf8"));
    change(doc);
    await writeFile(file, `${JSON.stringify(doc, null, 2)}\n`);
  };
  await edit("links.json", (doc) => { doc.networks.saltmarsh_kitchen = peer ? { outside_reader: peer.id } : {}; });
  await edit("agent-manifest.json", (doc) => { doc.allowed_peers = peer ? [peer.origin] : []; });
  console.log(peer ? `Linked outside_reader to ${peer.id}.` : "Removed the partner link.");
}
