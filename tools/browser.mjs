// Drives an installed Chrome or Edge over its debugging port, with no packages to install.
// Each run uses its own empty profile, so it never touches the person's browser data.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PLACES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];

export async function openBrowser({ flags = [] } = {}) {
  const program = PLACES.find((place) => place && existsSync(place));
  if (!program) throw new Error("Chrome wasn't found. Set CHROME_PATH to its program file.");
  const profile = await mkdtemp(path.join(tmpdir(), "countersign-"));
  const child = spawn(program, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-sync", "--mute-audio", "--lang=en-US", "--accept-lang=en-US", "--hide-scrollbars", ...flags, "about:blank"], { stdio: "ignore" });
  let port;
  for (let i = 0; i < 100 && !port; i += 1) {
    await sleep(100);
    port = await readFile(path.join(profile, "DevToolsActivePort"), "utf8").then((text) => text.split("\n")[0], () => null);
  }
  if (!port) throw new Error("Chrome didn't start.");
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const waiting = new Map();
  const listeners = new Set();
  let next = 1;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((listener) => listener(message));
    const { resolve, reject } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = next++;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return {
    newPage: (options) => Page.open(send, listeners, options),
    async close() {
      await send("Browser.close").catch(() => {});
      socket.close();
      if (child.exitCode === null) await Promise.race([new Promise((resolve) => { child.once("exit", resolve); }), sleep(3000)]);
      // The folder was made above by mkdtemp and holds only this run's profile.
      await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }).catch(() => {});
    },
  };
}

/** One tab in its own private context. Elements are found by CSS selector, or by selector and text. */
export class Page {
  problems = [];
  requests = [];

  static async open(send, listeners, { width = 1366, height = 900, dark = false, mobile = false, reducedMotion = true, scale = 1 } = {}) {
    const page = new Page();
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    page.cdp = (method, params) => send(method, params, sessionId);
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.exceptionThrown") page.problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error") page.problems.push(`${m.params.entry.text} ${m.params.entry.url || ""}`);
      if (m.method === "Network.requestWillBeSent") page.requests.push(m.params.request);
      page.onMessage?.(m);
    });
    page.close = () => send("Target.disposeBrowserContext", { browserContextId });
    for (const domain of ["Page", "Runtime", "Log", "Network", "Accessibility", "DOM"]) await page.cdp(`${domain}.enable`);
    await page.cdp("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile });
    await page.cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }, { name: "prefers-reduced-motion", value: reducedMotion ? "reduce" : "no-preference" }] });
    return page;
  }

  async goto(url) {
    await this.cdp("Page.navigate", { url });
    await this.until("document.readyState === 'complete' && (document.querySelector('.ticket, [role=alert], #compare') !== null)", `${url} to load`, 10000, () => this.problems.find((text) => /SyntaxError/.test(text)));
  }

  async run(code) {
    const { result, exceptionDetails } = await this.cdp("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }

  async until(code, what = code, ms = 10000, broken = () => null) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(30)) {
      if (await this.run(`Boolean(${code})`).catch(() => false)) return;
      if (broken()) throw new Error(broken());
    }
    throw new Error(`Timed out waiting for ${what}`);
  }

  find(selector, text = null) {
    return `[...document.querySelectorAll(${JSON.stringify(selector)})].find((n) => n.checkVisibility() && (${text === null} || n.textContent.trim().includes(${JSON.stringify(text ?? "")})))`;
  }

  /** Lets the page finish what the last step set off. Closing a dialog or changing the view takes a moment. */
  settle() {
    return this.run("new Promise((done) => { setTimeout(done, 40); })");
  }

  async text(selector = "main") {
    await this.settle();
    return this.run(`document.querySelector(${JSON.stringify(selector)})?.innerText || ""`);
  }

  /** The middle of an element, after scrolling it into view. */
  async spot(selector, text = null, { scroll = true } = {}) {
    await this.until(this.find(selector, text), `${selector} ${text ?? ""}`);
    return this.run(`(() => { const n = ${this.find(selector, text)}; const b = n.getBoundingClientRect(); if (${scroll} && (b.top < 0 || b.bottom > innerHeight)) n.scrollIntoView({ block: "center" }); const r = n.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  }

  async click(selector, text = null) {
    // The page may still be scrolling after the last step. A person waits for that, so this does too.
    let { x, y } = await this.spot(selector, text);
    for (let i = 0; i < 20; i += 1) {
      await this.settle();
      const next = await this.spot(selector, text);
      if (next.x === x && next.y === y) break;
      ({ x, y } = next);
    }
    for (const type of ["mousePressed", "mouseReleased"]) await this.cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await this.settle();
  }

  type(text) {
    return this.cdp("Input.insertText", { text });
  }

  async key(key, { shift = false } = {}) {
    const code = { Tab: 9, Enter: 13, Escape: 27, " ": 32, ArrowDown: 40, ArrowUp: 38 }[key];
    const base = { key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 };
    await this.cdp("Input.dispatchKeyEvent", { ...base, type: "keyDown", ...(key === "Enter" ? { text: "\r" } : key === " " ? { text: " " } : {}) });
    await this.cdp("Input.dispatchKeyEvent", { ...base, type: "keyUp" });
    await this.settle();
  }

  async picture({ full = false, type = "png" } = {}) {
    let clip;
    if (full) {
      const { cssContentSize: size } = await this.cdp("Page.getLayoutMetrics");
      clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 };
    }
    const { data } = await this.cdp("Page.captureScreenshot", { format: type, captureBeyondViewport: full, clip });
    return Buffer.from(data, "base64");
  }
}
