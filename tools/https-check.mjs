// Runs both sites as they will be published: https, two different domains, and the headers in _headers.
//
//   node tools/https-check.mjs               both sites on this computer, under made-up .test names
//   node tools/https-check.mjs --live URL    also links a public partner, such as the challenge's own example
//                                            https://pizza.wwaw.org/little_oven_pizza, and reads its public files
//
// It needs openssl for a throwaway certificate. Only the browser started here accepts that certificate.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser } from "./browser.mjs";
import { serve } from "./serve.mjs";

const here = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const openssl = [process.env.OPENSSL, "C:\\Program Files\\Git\\usr\\bin\\openssl.exe", "C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe"].find((file) => file && existsSync(file)) || "openssl";
const temp = await mkdtemp(path.join(tmpdir(), "countersign-tls-"));
const [key, cert] = ["key.pem", "cert.pem"].map((name) => path.join(temp, name));
execFileSync(openssl, ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=countersign.test", "-addext", "subjectAltName=DNS:countersign.test,DNS:second-reader.test"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
const tls = { key: await readFile(key), cert: await readFile(cert) };
await rm(temp, { recursive: true, force: true });

const [site, reader] = await Promise.all([serve(here("site"), 0, { tls }), serve(here("partner-site"), 0, { tls })]);
const browser = await openBrowser({ flags: ["--host-resolver-rules=MAP *.test 127.0.0.1", "--ignore-certificate-errors"] });
const home = `https://countersign.test:${site.port}/`;
const partner = `https://second-reader.test:${reader.port}`;

async function ask(address, wait = 15000) {
  const tab = await browser.newPage();
  await tab.goto(home);
  assert.equal(await tab.run("isSecureContext"), true);
  await tab.click("#settings summary");
  await tab.click("#partner");
  await tab.type(address);
  await tab.click("#linking button", "Link it");
  await tab.click("#cards button", "Ask an agent on another site");
  await tab.until("document.getElementById('question').open", "the question");
  const { origin } = new URL(address);
  assert.equal(tab.requests.filter((r) => r.url.startsWith(origin)).length, 0, "nothing is fetched before the yes");
  await tab.click("#question button", "Allow once");
  await tab.until("document.getElementById('stop').getAttribute('aria-disabled') === 'true'", "the turn to end", wait);
  const log = await tab.run("document.querySelector('#log > p:last-child').textContent");
  await tab.run("location.hash = 'hood'");
  const trace = await tab.run("[...document.querySelectorAll('.trace li')].map((n) => n.textContent).join('\\n')");
  const fetched = tab.requests.filter((r) => r.url.startsWith(origin)).map((r) => `${r.method} ${r.url}`);
  const { problems } = tab;
  await tab.close();
  return { log, trace, fetched, problems };
}

try {
  const own = await ask(`${partner}/second_reader`);
  assert.match(own.log, /I found a problem: The change reaches everyone/);
  assert.match(own.trace, /ran its own compare_texts/);
  assert.deepEqual(own.problems, []);
  console.log(`1. ${home} -> ${partner}/second_reader: OK. Asked first, then the partner's check ran on its own domain.`);

  const tab = await browser.newPage();
  await tab.goto(`${partner}/`);
  const framed = await tab.run(`(async () => {
    const load = (src) => new Promise((done) => { const f = document.createElement("iframe"); f.onload = () => { let where = "blocked or other site"; try { where = f.contentDocument ? "readable" : where; } catch {} done(where); }; f.src = src; document.body.append(f); });
    return Promise.all([fetch(${JSON.stringify(`${home}agent-manifest.json`)}).then((r) => r.ok), fetch(${JSON.stringify(`${home}app.js`)}).then(() => "open", () => "closed")]);
  })()`);
  assert.deepEqual(framed, [true, "closed"], "other sites can read the agent files and nothing else");
  await tab.close();
  const { headers } = await new Promise((resolve, reject) => import("node:https").then(({ get }) => get(home.replace("countersign.test", "127.0.0.1"), { rejectUnauthorized: false }, (r) => { r.resume(); resolve(r); }).on("error", reject)));
  assert.match(headers["content-security-policy"], /frame-ancestors 'none'/);
  console.log("2. Published headers: OK. Other sites can read the agent files, can't read the rest, and can't frame the page.");

  const at = process.argv.indexOf("--live");
  if (at > 0) {
    const address = process.argv[at + 1];
    const live = await ask(address, 40000);
    console.log(`3. Public partner ${address}:`);
    for (const line of live.fetched) console.log(`   ${line}`);
    for (const line of live.trace.split("\n").reverse().filter((text) => /Loaded the network|hidden page|shares no|didn't open|You were asked/.test(text))) console.log(`   ${line}`);
    console.log(`   Answer: ${live.log}`);
    assert.match(live.trace, /Loaded the network/);
  }
  console.log("\nResult: PASS");
} finally {
  await browser.close();
  await Promise.all([site.close(), reader.close()]);
}
