// Runs the challenge's official checkers on both sites and saves their reports in docs/checks.
//
//   node tools/conformance.mjs <folder of the official agentic-web repository>
//
// Three set-ups, as a judge could meet them: the main site alone, the partner site alone, and the main site
// linked to the partner. The linked one is a temporary copy, so no file of the project changes.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "./serve.mjs";

const official = process.argv[2] && path.resolve(process.argv[2]);
const checker = "conformance/check_site.mjs";
const peerChecker = "skills/agentify-website/scripts/check_partner.mjs";
if (!official || !existsSync(path.join(official, checker))) throw new Error("Name the folder of the official repository.");

const root = fileURLToPath(new URL("..", import.meta.url));
const out = path.join(root, "docs/checks");
const run = (args) => new Promise((resolve) => {
  let text = "";
  const child = spawn(process.execPath, args);
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { text += part; });
  child.on("close", (code) => resolve({ code, text }));
});

const temp = await mkdtemp(path.join(tmpdir(), "countersign-linked-"));
const servers = [];
try {
  const partner = await serve(path.join(root, "partner-site"));
  servers.push(partner);
  const reader = `http://localhost:${partner.port}/second_reader`;
  for (const name of ["site", "partner-site", "tools"]) await cp(path.join(root, name), path.join(temp, name), { recursive: true });
  const linking = await run([path.join(temp, "tools/prepare.mjs"), "--partner", reader]);
  if (linking.code) throw new Error(linking.text);
  const [main, linked] = await Promise.all([serve(path.join(root, "site")), serve(path.join(temp, "site"))]);
  servers.push(main, linked);
  const at = ({ port }) => `http://localhost:${port}/`;
  const jobs = [
    ["main-site", [checker, at(main), "--local-site"]],
    ["partner-site", [checker, at(partner), "--local-site"]],
    ["linked-site", [checker, at(linked), "--local-site"]],
    ["partner-for-callers", [peerChecker, reader, "--origin", at(linked).slice(0, -1)]],
  ];
  await mkdir(out, { recursive: true });
  const results = await Promise.all(jobs.map(async ([name, [script, ...args]]) => {
    const { code, text } = await run([path.join(official, script), ...args]);
    const clean = text.replaceAll(official, "<official repository>").replaceAll(root, "<project>");
    await writeFile(path.join(out, `${name}.txt`), `$ node ${script} ${args.join(" ")}\n${clean.trimEnd()}\nexit code ${code}\n`);
    return { name, code };
  }));
  for (const { name, code } of results) console.log(`${code ? "FAIL" : "PASS"}  ${name}`);
  process.exitCode = results.some((r) => r.code) ? 1 : 0;
} finally {
  await Promise.all(servers.map((server) => server.close()));
  // Made above by mkdtemp. It holds only the linked copy.
  await rm(temp, { recursive: true, force: true });
}
