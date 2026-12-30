// Reads trial logs saved from the page and applies the rule to each person on their own.
// It never averages people or measures, so nobody's high-risk mistakes can be hidden by someone else's speed.
// Usage: node tools/trial-report.mjs countersign-trial.json [more logs]

import { readFile } from "node:fs/promises";
import path from "node:path";
import { judge } from "../site/lib/trial.js";

const files = process.argv.slice(2);
if (!files.length) {
  console.log("Give one or more logs saved with “Save the full log”.");
  process.exit(1);
}
const rows = {};
const states = [];
for (const file of files) {
  const log = JSON.parse(await readFile(file, "utf8"));
  for (const who of new Set(log.rounds.map((round) => round.who))) {
    const r = judge(log.rounds.filter((round) => round.who === who), log.costs);
    states.push(r.state);
    rows[`${path.basename(file, ".json")} ${who}`] = r.state === "none" ? { result: "no round counts" } : {
      rounds: `${r.rounds} of ${r.needed}`,
      "low risk, minutes per 100: same question": r.low ? Math.round(r.low.same * 10) / 10 : "no prices",
      "by risk": r.low ? Math.round(r.low.risk * 10) / 10 : "no prices",
      "high-risk misses: same question ": `${r.high.same} of ${r.high.of}`,
      "by risk ": `${r.high.risk} of ${r.high.of}`,
      result: r.state,
    };
  }
}
console.table(rows);
const count = (state) => states.filter((s) => s === state).length;
console.log(`People: ${states.length}. Failed for ${count("fails")}, held for ${count("holds")}, no verdict yet for ${states.length - count("fails") - count("holds")}.`);
