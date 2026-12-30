// Films the running product as a silent 1080p video, and writes the narration script and subtitles that fit it.
// The clicks are real clicks in a real Chrome. The arrow is drawn over the page so viewers can follow it.
// Usage: node tools/film.mjs [path to ffmpeg]
//        COUNTERSIGN_SITE and COUNTERSIGN_PARTNER film the published sites in place of this computer's copies
//        node tools/film.mjs --rehearse  checks every click without filming
//        node tools/film.mjs --words     writes only the script and subtitles

import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { openBrowser } from "./browser.mjs";
import { serve } from "./serve.mjs";

// A rehearsal plays the same clicks quickly and films nothing.
const REHEARSAL = process.argv.includes("--rehearse");
const wait = (ms) => sleep(REHEARSAL ? ms / 10 : ms);
const folder = (name) => fileURLToPath(new URL(`../${name}/`, import.meta.url));
const out = new URL("../docs/video/", import.meta.url);

/** Each scene lasts exactly `seconds`. The words are what the narrator says during it. */
const SCENES = [
  { seconds: 16, title: "Why", see: "The opening page with one waiting card.",
    words: "I once handed document work to teammates and didn't check closely. Basic layout errors turned up at submission. Now AI agents ask us to approve things all day. Do we really check?",
    async play({ point }) { await wait(8000); await point(".sheet:nth-child(2)"); } },
  { seconds: 21, title: "The ticket and the late word check", see: "The pointer moves over the white, yellow and pink sheets. A question is answered and Approve pressed. A dialog objects. The card is sent back.",
    words: "In this made-up kitchen, agents only propose. I see what I asked, what will change, and what's on record. I approve. Only now a word check speaks up: this goes to everyone, not just Friday's volunteers. I send it back.",
    async play({ point, click }) { await point(".sheet:nth-child(1)"); await wait(1500); await point(".sheet:nth-child(2)"); await wait(1400); await point(".sheet:nth-child(3)"); await wait(1000); await click("#cards .option", "214 people"); await wait(300); await click("#cards button", "Approve"); await wait(4600); await click("#question button", "Go back to the card"); await wait(300); await click("#cards button", "Send back"); } },
  { seconds: 16, title: "Low risk", see: "A request for a new shift lead makes a low-risk card. One click approves it, and it is undone.",
    words: "How closely I check depends on the risk: what a mistake costs, whether it can be undone, and signs of one. A new shift lead is low risk. One click, and I can still undo it.",
    async play({ click, scroll }) { await click("#ideas button", "Ask Bea"); await wait(2200); await scroll("#queue-title"); await wait(3600); await click("#cards button", "Approve"); await wait(300); await scroll("#queue-title"); await wait(1500); await click("#cards button", "Undo it"); await scroll("#queue-title"); } },
  { seconds: 15, title: "High risk", see: "A menu change with a condition makes a high-risk card. Approve opens only after all three lines are ticked.",
    words: "A dish without nuts is high risk. Approve stays shut until I've compared every line. No setting or agent can skip that. What can't be undone always gets this check.",
    async play({ click, scroll, tick }) { await click("#ideas button", "without nuts"); await wait(1600); await scroll("#queue-title"); await wait(3200); await tick(); await wait(500); await click("#cards button", "Approve"); await wait(300); await scroll("#queue-title"); } },
  { seconds: 13, title: "The trial", see: "The trial page and its table of tasks, then an example card. It is wrong, so it is sent back.",
    words: "The trial compares this with one question on every card, using project tasks: editing, sending, deleting. Some hide a mistake. There are no results yet, and I'll go first.",
    async play({ click, scroll }) { await click("nav a", "Trial"); await wait(1400); await scroll("#trial-box table"); await wait(3600); await click("#trial-box button", "Start the 3 example cards"); await wait(2600); await click("#trial-box button", "Send back"); } },
  { seconds: 19, title: "Does it help?", see: "The simulation's verdict, then the table with its two measures.",
    words: "I set the test first: it fails if low-risk work gets no cheaper, or more high-risk mistakes get through. In simulation, it let fewer high-risk mistakes through than any rival, but low-risk rework cost more. So it fails, and the page says so.",
    async play({ click, scroll }) { await click("nav a", "Does it help?"); await wait(5600); await scroll("#proof table"); } },
  { seconds: 17, title: "The open agentic web", see: "A second site asks for consent. Its opinion lands on the card, and the log shows that its check ran on its own address.",
    words: "With my permission, an agent from another site takes a look, and its check runs on its own page. This demo uses a scripted guide, not AI. Add your key, and a real model runs the same network.",
    async play({ click, scroll }) { await click("nav a", "The pass"); await wait(200); await click("#ideas button", "Tell Monday"); await wait(900); await click("#cards button", "Ask an agent on another site"); await wait(2600); await click("#question button", "Allow once"); await wait(500); await scroll("#queue-title"); await wait(3000); await click("nav a", "Under the hood"); await wait(200); await scroll(".trace"); } },
];

const clock = (t, mark) => `${String(Math.floor(t / 3600)).padStart(2, "0")}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}${mark}${String(Math.round((t % 1) * 1000)).padStart(3, "0")}`;
const short = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}`;

async function writeWords() {
  let at = 0;
  let number = 0;
  const cues = [];
  const rows = [];
  for (const scene of SCENES) {
    const count = scene.words.split(/\s+/).length;
    rows.push(`## ${short(at)} to ${short(at + scene.seconds)}: ${scene.title}\n\nOn screen: ${scene.see}\n\n> ${scene.words}\n\n${count} words in ${scene.seconds} seconds.\n`);
    // Subtitles follow the sentences, each with its share of the scene.
    const sentences = scene.words.match(/[^.?!]+[.?!]+/g).map((s) => s.trim());
    const speaking = scene.seconds - 0.8;
    let start = at + 0.2;
    for (const sentence of sentences) {
      const end = start + speaking * (sentence.length / sentences.join("").length);
      cues.push(`${number += 1}\n${clock(start, ",")} --> ${clock(end - 0.05, ",")}\n${sentence}\n`);
      start = end;
    }
    at += scene.seconds;
  }
  const words = SCENES.reduce((sum, s) => sum + s.words.split(/\s+/).length, 0);
  const intro = `# Narration script\n\nRead this in your own voice over \`countersign-silent.mp4\`. The film runs ${short(at)}, under the two-minute limit. The script has ${words} words, about ${Math.round((words * 60) / at)} a minute. The video has no sound, and no voice was generated for it.\n\nStart each part at the time shown. If you finish early, pause until the next part. \`countersign.srt\` holds the same words as subtitles. Adjust its times if your pace differs, then upload it with the video.\n\nTo add your recording, with the voice starting at 0:00:\n\n\`\`\`\nffmpeg -i countersign-silent.mp4 -i my-voice.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k countersign.mp4\n\`\`\`\n\n`;
  await writeFile(new URL("NARRATION.md", out), intro + rows.join("\n"));
  await writeFile(new URL("countersign.srt", out), cues.join("\n"));
  console.log(`Script: ${words} words for ${at} seconds.`);
}

/** Tools for one scene: a drawn arrow that glides to its target, and real mouse and key events. */
function hands(tab) {
  const glide = (spot) => tab.run(`window.__arrow(${spot.x}, ${spot.y})`);
  const scroll = (selector) => tab.run(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ behavior: "smooth", block: "start" })`);
  const reach = async (selector, text) => {
    await tab.until(tab.find(selector, text), `${selector} ${text}`);
    await tab.run(`(() => { const n = ${tab.find(selector, text)}; const b = n.getBoundingClientRect(); if (b.top < 60 || b.bottom > innerHeight - 30) n.scrollIntoView({ behavior: "smooth", block: "center" }); })()`);
    // Clicks land where the target is, so wait until the scrolling has stopped.
    let spot = await tab.spot(selector, text, { scroll: false });
    for (let still = 0; still < 3;) {
      await sleep(60);
      const now = await tab.spot(selector, text, { scroll: false });
      still = Math.abs(now.y - spot.y) < 0.5 ? still + 1 : 0;
      spot = now;
    }
    return spot;
  };
  const click = async (selector, text = null) => {
    const spot = await reach(selector, text);
    await glide(spot);
    await sleep(650);
    await tab.run("window.__press()");
    await tab.click(selector, text);
  };
  return {
    scroll, click,
    point: async (selector) => glide(await reach(selector, null)),
    say: async (text) => {
      await click("#message");
      for (const letter of text) { await tab.type(letter); await sleep(28); }
      await tab.key("Enter");
    },
    tick: async () => { for (const at of [1, 2, 3]) { await click(`#cards .option:nth-of-type(${at}) input`); await sleep(REHEARSAL ? 30 : 250); } },
  };
}

async function film(ffmpeg) {
  const [browser, site, partner] = await Promise.all([openBrowser(), serve(folder("site")), serve(folder("partner-site"))]);
  const home = process.env.COUNTERSIGN_SITE || `http://localhost:${site.port}/`;
  const reader = process.env.COUNTERSIGN_PARTNER || `http://localhost:${partner.port}/second_reader`;
  const frames = await mkdtemp(path.join(tmpdir(), "countersign-film-"));
  try {
    const tab = await browser.newPage({ width: 1280, height: 720, scale: 1.5, reducedMotion: false });
    await tab.goto(home);
    await tab.run(`localStorage.setItem("countersign.partner", ${JSON.stringify(JSON.stringify(reader))})`);
    await tab.goto(home);
    await sleep(800);
    await tab.until("document.querySelector('.ticket')");
    await tab.run(`(() => {
      const arrow = document.createElement("div");
      arrow.popover = "manual";
      arrow.setAttribute("aria-hidden", "true");
      Object.assign(arrow.style, { position: "fixed", inset: "auto", left: "0", top: "0", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible", pointerEvents: "none", transform: "translate(900px, 640px)", transition: "transform .6s cubic-bezier(.3,0,.2,1)" });
      arrow.innerHTML = '<svg width="30" height="38" viewBox="0 0 30 38"><path d="M3 2v28l7-6 5 11 6-3-5-10h9z" fill="#14203a" stroke="#fff" stroke-width="2.5"/></svg>';
      document.body.append(arrow);
      arrow.showPopover();
      window.__arrow = (x, y) => { arrow.hidePopover(); arrow.showPopover(); arrow.offsetWidth; arrow.style.transform = "translate(" + x + "px," + y + "px)"; };
      window.__press = () => arrow.firstChild.animate([{ transform: "scale(1)" }, { transform: "scale(.75)" }, { transform: "scale(1)" }], 220);
    })()`);
    const shots = [];
    const writes = [];
    // Chrome pushes a picture whenever the page changes, so filming never gets in the way of a click.
    tab.onMessage = ({ method, params }) => {
      if (method !== "Page.screencastFrame") return;
      tab.cdp("Page.screencastFrameAck", { sessionId: params.sessionId }).catch(() => {});
      const name = `${String(shots.length).padStart(5, "0")}.jpg`;
      shots.push({ name, at: params.metadata.timestamp * 1000 });
      writes.push(writeFile(path.join(frames, name), Buffer.from(params.data, "base64")));
    };
    if (!REHEARSAL) await tab.cdp("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080 });
    const started = Date.now();
    let end = started;
    for (const scene of SCENES) {
      end += scene.seconds * 1000;
      try {
        await scene.play(hands(tab));
      } catch (error) {
        throw new Error(`${scene.title}: ${error.message}\nThe page showed:\n${await tab.text(".work")}`);
      }
      const left = end - Date.now();
      console.log(`${scene.title}: ${(left / 1000).toFixed(1)} s to spare`);
      if (left < 0) throw new Error(`"${scene.title}" ran over its time.`);
      await wait(left);
    }
    if (!REHEARSAL) await tab.cdp("Page.stopScreencast");
    await Promise.all(writes);
    if (tab.problems.length) throw new Error(tab.problems.join("\n"));
    if (REHEARSAL) return;
    const list = shots.map((shot, i) => `file '${shot.name}'\nduration ${(((shots[i + 1]?.at ?? end) - (i ? shot.at : started)) / 1000).toFixed(3)}`).join("\n");
    await writeFile(path.join(frames, "list.txt"), `${list}\nfile '${shots.at(-1).name}'\n`);
    const target = fileURLToPath(new URL("countersign-silent.mp4", out));
    const seconds = SCENES.reduce((sum, s) => sum + s.seconds, 0);
    await new Promise((resolve, reject) => {
      const child = spawn(ffmpeg, ["-y", "-v", "error", "-f", "concat", "-i", path.join(frames, "list.txt"), "-t", String(seconds), "-vf", "scale=1920:1080,fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-movflags", "+faststart", target], { stdio: "inherit" });
      child.on("error", reject).on("close", (code) => (code ? reject(new Error(`ffmpeg stopped with ${code}`)) : resolve()));
    });
    console.log(`${shots.length} pictures, ${seconds} seconds: ${target}`);
  } finally {
    await Promise.all([browser.close(), site.close(), partner.close()]);
    // Made above by mkdtemp. It holds only this run's pictures.
    await rm(frames, { recursive: true, force: true });
  }
}

await mkdir(out, { recursive: true });
await writeWords();
if (!process.argv.includes("--words")) await film(process.argv[2] || "ffmpeg");
