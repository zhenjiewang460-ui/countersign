// Takes the screenshots in docs/pictures from the running product.
// Usage: node tools/pictures.mjs

import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { makeRound } from "../site/lib/drill.js";
import { openBrowser } from "./browser.mjs";
import { serve } from "./serve.mjs";

const folder = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const out = new URL("../docs/pictures/", import.meta.url);
await mkdir(out, { recursive: true });
const [browser, site, partner] = await Promise.all([openBrowser(), serve(folder("site")), serve(folder("partner-site"))]);
const home = `http://localhost:${site.port}/`;

const save = async (tab, name, options) => {
  await sleep(150);
  await writeFile(new URL(`${name}.png`, out), await tab.picture(options));
  console.log(name);
};
const say = async (tab, text) => {
  await tab.click("#message");
  await tab.type(text);
  await tab.key("Enter");
  await tab.until("document.getElementById('stop').getAttribute('aria-disabled') === 'true'");
};
const top = (tab) => tab.run("document.activeElement.blur(); scrollTo(0, 0)");
const show = (tab, selector, block = "start") => tab.run(`document.activeElement.blur(); document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: ${JSON.stringify(block)} })`);

/** Plays a practice round as a made-up reviewer who overlooks notices and reasons. */
async function practise(tab, seed) {
  for (const [i, card] of makeRound(seed).entries()) {
    const back = Boolean(card.fault) && ["menu", "stock"].includes(card.kind);
    await tab.run(`[...document.querySelectorAll("input[name=sure]")].find((radio) => radio.value === "${i % 3 ? 0.95 : 0.75}").click()`);
    await tab.click("#round button", back ? "Send back" : "Approve");
    await tab.click("#round button", i < 9 ? "Next card" : "See how you did");
  }
}

const shots = [
  async () => {
    const tab = await browser.newPage({ width: 1440, height: 960 });
    await tab.goto(home);
    await save(tab, "1-the-pass");
    await tab.click("#cards .option", "214 people");
    await tab.click("#cards button", "Approve");
    await tab.until("document.getElementById('question').open");
    await tab.run("scrollTo(0, document.querySelector('#cards .ticket').getBoundingClientRect().top + scrollY - 8)");
    await save(tab, "2-late-check");
    await tab.click("#question button", "Go back to the card");
    await tab.click("#cards button", "Ask a second agent");
    await tab.until(tab.find("#cards .answer", "reaches everyone"));
    await show(tab, ".work");
    await save(tab, "2b-second-look");
    await tab.click("#held button", "Release it");
    await save(tab, "5-release-dialog");
    await tab.key("Escape");
    await tab.click("#cards button", "Send back");
    await say(tab, "Set Wednesday to 24 guests and order 20 kg of rice.");
    await tab.click("#cards .option", "Wednesday, to 24");
    await tab.click("#cards button", "Approve");
    await show(tab, "#queue-title");
    await save(tab, "6-undo");
    await tab.click("#cards button", "Send back");
    for (const [text, tier, name] of [["Ask Bea to lead Friday.", "low", "13-low-risk"], ["Give Monday bean chilli, without nuts.", "high", "14-high-risk"]]) {
      await say(tab, text);
      await tab.until(`document.querySelector('#cards .risk[data-tier=${tier}]')`);
      if (tier === "high") await tab.click("#cards .risk summary");
      await show(tab, "#cards");
      await save(tab, name);
      await tab.click("#cards button", "Send back");
    }
    await tab.run("location.hash = 'hood'");
    await sleep(200);
    await top(tab);
    await save(tab, "8-under-the-hood");
  },
  async () => {
    const tab = await browser.newPage({ width: 1440, height: 960 });
    await tab.goto(`${home}?round=7#practice`);
    await tab.click("#round button", "Start");
    await save(tab, "3-practice-card");
    await practise(tab, 7);
    await top(tab);
    await save(tab, "3b-practice-result");
    await tab.run("location.hash = 'record'");
    await save(tab, "4-your-record", { full: true });
    await tab.run("location.hash = 'evidence'");
    await tab.until("document.querySelector('.bars')");
    await save(tab, "7-does-it-help", { full: true });
  },
  async () => {
    const tab = await browser.newPage({ width: 1440, height: 960 });
    await tab.goto(`${home}#trial`);
    await save(tab, "15-trial", { full: true });
    await tab.run("localStorage.setItem('countersign.trial.examples.v1', JSON.stringify(['P1'])); location.reload()");
    await tab.until("document.getElementById('trial-box').textContent.includes('Start round 1')");
    await tab.run("crypto.getRandomValues = (a) => { a[0] = 11; return a; }");
    await tab.click("#trial-box button", "Start round 1");
    await tab.click("#trial-box button", "Show the first card");
    for (let i = 0; i < 12; i += 1) await tab.click("#trial-box button", "Send back");
    await tab.click("#trial-box button", "Show the first card");
    await save(tab, "16-trial-card");
  },
  async () => {
    const tab = await browser.newPage({ width: 390, height: 844, mobile: true, scale: 2 });
    await tab.goto(home);
    await save(tab, "9-phone", { full: true });
  },
  async () => {
    const tab = await browser.newPage({ width: 1440, height: 960, dark: true });
    await tab.goto(home);
    await save(tab, "10-dark");
  },
  async () => {
    const tab = await browser.newPage({ width: 1440, height: 960 });
    await tab.goto(home);
    await tab.click("#settings summary");
    await tab.click("#partner");
    await tab.type(`http://localhost:${partner.port}/second_reader`);
    await tab.click("#linking button", "Link it");
    await tab.click("#cards button", "Ask an agent on another site");
    await tab.until("document.getElementById('question').open");
    await save(tab, "11-partner-consent");
    await tab.click("#question button", "Allow once");
    await tab.until("document.querySelector('#cards .answer')");
    await show(tab, ".work");
    await save(tab, "11b-partner-answer");
    await tab.goto(`http://localhost:${partner.port}/`);
    await tab.click("#compare button");
    await save(tab, "12-second-reader");
  },
];
try {
  await Promise.all(shots.map((shot) => shot()));
} finally {
  await Promise.all([browser.close(), site.close(), partner.close()]);
}
