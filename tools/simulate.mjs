// Runs both reviewer simulations and writes their results to site/data.
// Usage: node tools/simulate.mjs [--check]   (--check compares with the saved files and writes nothing)
//
// simulation.json holds the comparison from version 1.1, kept exactly as it was.
// risk-simulation.json holds checking by risk, on the same made-up reviewers. See docs/RISK_PLAN.md.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { ratingLimits, RISK_ASSUMPTIONS, RISK_POLICIES, RIVALS, simulateRisk, sweepRisk } from "../site/lib/risk-simulate.js";
import { ASSUMPTIONS, POLICIES, simulate, sweep } from "../site/lib/simulate.js";

// The parts don't depend on each other, so each runs in its own thread.
const PARTS = { simulate, sweep, simulateRisk, ratingLimits, sweepRisk };
const inThread = (part) => new Promise((resolve, reject) => { new Worker(new URL(import.meta.url), { workerData: part }).once("message", resolve).once("error", reject); });

if (isMainThread) await main();
else parentPort.postMessage(PARTS[workerData]());

async function main() {
  const parts = Object.fromEntries(await Promise.all(Object.keys(PARTS).map(async (part) => [part, await inThread(part)])));
  const made = {
    simulation: { note: "Computer simulation with assumed reviewers. No people took part.", assumptions: ASSUMPTIONS, main: parts.simulate, sweep: parts.sweep },
    "risk-simulation": { note: "Computer simulation with assumed reviewers and assumed risks. No people took part.", assumptions: { ...ASSUMPTIONS, ...RISK_ASSUMPTIONS }, main: parts.simulateRisk, ratedTooLowUpTo: parts.ratingLimits, sweep: parts.sweepRisk },
  };
  const check = process.argv.includes("--check");
  for (const name of Object.keys(made)) {
    const file = new URL(`../site/data/${name}.json`, import.meta.url);
    const text = `${JSON.stringify(made[name], null, 2)}\n`;
    if (check) {
      const saved = (await readFile(file, "utf8").catch(() => "")).replace(/\r\n/g, "\n");
      console.log(saved === text ? `OK: a fresh run gives exactly the saved ${name}.json.` : `DIFFERENT: the saved ${name}.json is out of date.`);
      if (saved !== text) process.exitCode = 1;
    } else {
      await mkdir(new URL(".", file), { recursive: true });
      await writeFile(file, text);
    }
  }
  if (!check) {
    const old = made.simulation.main;
    console.table(Object.fromEntries(Object.entries(old.policies).map(([id, p]) => [POLICIES[id], p])));
    const { main, sweep: cases } = made["risk-simulation"];
    console.table(Object.fromEntries(Object.entries(main.policies).map(([id, p]) => [RISK_POLICIES[id], p])));
    console.table(Object.fromEntries(Object.entries(main.against).map(([id, g]) => [RISK_POLICIES[id], { "low-risk minutes": g.low.join(" / "), "high-risk misses": g.high.join(" / "), result: g.fails ? `FAILS${g.lowFails ? " low" : ""}${g.highFails ? " high" : ""}` : "holds", "rework below": g.reworkBelow, "rework above": g.reworkAbove }])));
    console.log("What the rule saw (%):", main.seen, "\nHigh-risk misses hold up to this % rated too low:", made["risk-simulation"].ratedTooLowUpTo);
    const mark = (g) => (g.fails ? `FAILS${g.lowFails ? " low" : ""}${g.highFails ? " high" : ""}` : "holds");
    console.table(cases.map(({ name, policies: p, against }) => ({ case: name, low: p.risk.lowMinutes, high: p.risk.highMissed, ...Object.fromEntries(RIVALS.map((id) => [id, `${p[id].lowMinutes}, ${p[id].highMissed}: ${mark(against[id])}`])) })));
  }
}
