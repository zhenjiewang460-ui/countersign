// Serves a folder on this computer. It sends the headers in the folder's own _headers file, as Cloudflare
// Pages and Netlify do, so what is tested here is what gets published.
// Usage: node tools/serve.mjs [folder] [port] [--open]      Defaults: site 8080
//        --open shows the trial in the default browser on Windows, once the server is ready

import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };

/** Reads a _headers file into rules. A path may end in * for everything below it. */
export function readHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s/.test(line)) {
      const at = line.indexOf(":");
      rules.at(-1).headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    } else rules.push({ path: line.trim(), headers: [] });
  }
  return rules;
}

/** The headers for one address. When two rules set the same header, a host joins them, so this does too. */
export function headersFor(rules, address) {
  const out = {};
  for (const rule of rules) {
    const fits = rule.path.endsWith("*") ? address.startsWith(rule.path.slice(0, -1)) : address === rule.path;
    if (fits) for (const [name, value] of rule.headers) out[name] = out[name] ? `${out[name]}, ${value}` : value;
  }
  return out;
}

/** Starts a server for one folder. Port 0 picks a free one. With `tls` ({key, cert}) it speaks https. */
export async function serve(folder, port = 0, { tls = null } = {}) {
  const root = await realpath(folder);
  const rules = readHeaders(await readFile(path.join(root, "_headers"), "utf8").catch(() => ""));
  const answer = async (request, response) => {
    let headers = { "Cache-Control": "no-store" };
    try {
      const address = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      headers = { ...headers, ...headersFor(rules, address) };
      const file = await realpath(path.join(root, address.endsWith("/") ? `${address}index.html` : address));
      if (!file.startsWith(root + path.sep) || path.basename(file) === "_headers" || !["GET", "HEAD"].includes(request.method)) throw new Error("refused");
      const body = await readFile(file);
      response.writeHead(200, { ...headers, "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404, headers).end("Not found");
    }
  };
  const server = tls ? createSecureServer(tls, answer) : createServer(answer);
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return { server, port: server.address().port, close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const folder = process.argv[2] || path.join(here, "../site");
  const wanted = Number(process.argv[3] || 8080);
  const { port } = await serve(folder, wanted).catch((error) => {
    // The trial's log belongs to one address, so another port would seem to have lost it.
    console.log(error.code === "EADDRINUSE" ? `Port ${wanted} is already in use. Countersign may be running in another window. Close that one, then try again.` : error.message);
    process.exit(1);
  });
  console.log(`Serving ${folder} at http://localhost:${port}/  Stop with Ctrl+C.`);
  if (process.argv.includes("--open")) spawn("cmd", ["/c", "start", "", `http://localhost:${port}/#trial`], { stdio: "ignore" });
}
