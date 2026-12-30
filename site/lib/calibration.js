// Measures the reviewer, not the agent: how often planted mistakes are caught, how often good work is
// sent back, and how well the reviewer's own confidence fits. Then it suggests how much checking each
// kind of change should ask for. It only suggests. The person decides.

import { KINDS } from "./kitchen.js";

export const GATES = {
  glance: { name: "One click", detail: "Approve is ready straight away.", rank: 0 },
  readback: { name: "One question", detail: "Say what will change before Approve is ready.", rank: 1 },
  lines: { name: "Line by line", detail: "Tick three comparisons before Approve is ready.", rank: 2 },
};

export const DEFAULT_GATE = "readback";

/** Inverse of the normal distribution (Acklam's approximation, error below 1.2e-9). */
export function probit(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Wilson score interval: a fair range for a rate seen in a few tries. */
export function wilson(hits, tries, z = 1.96) {
  if (!tries) return [0, 1];
  const p = hits / tries;
  const base = 1 + (z * z) / tries;
  const mid = (p + (z * z) / (2 * tries)) / base;
  const half = (z * Math.sqrt((p * (1 - p)) / tries + (z * z) / (4 * tries * tries))) / base;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/**
 * Sums up a list of answers: {kind, fault, sentBack, sure}.
 * sure is the reviewer's own confidence, 0.5 to 1.
 */
export function measure(answers) {
  const faulty = answers.filter((a) => a.fault);
  const good = answers.filter((a) => !a.fault);
  const caught = faulty.filter((a) => a.sentBack).length;
  const blocked = good.filter((a) => a.sentBack).length;
  const right = answers.filter((a) => a.sentBack === Boolean(a.fault));
  // The log-linear correction keeps d' finite when a rate is 0 or 1.
  const hitRate = (caught + 0.5) / (faulty.length + 1);
  const alarmRate = (blocked + 0.5) / (good.length + 1);
  const mean = (list) => (list.length ? list.reduce((sum, x) => sum + x, 0) / list.length : null);
  const kinds = Object.fromEntries(Object.keys(KINDS).map((kind) => {
    const mine = answers.filter((a) => a.kind === kind);
    const bad = mine.filter((a) => a.fault);
    return [kind, { seen: mine.length, faulty: bad.length, caught: bad.filter((a) => a.sentBack).length, good: mine.length - bad.length, blocked: mine.filter((a) => !a.fault && a.sentBack).length }];
  }));
  return {
    seen: answers.length, faulty: faulty.length, good: good.length, caught, blocked, missed: faulty.length - caught,
    catchRange: wilson(caught, faulty.length),
    sensitivity: probit(hitRate) - probit(alarmRate),
    // Above zero leans towards approving. Below zero leans towards sending back.
    lean: -(probit(hitRate) + probit(alarmRate)) / 2,
    accuracy: answers.length ? right.length / answers.length : null,
    confidence: mean(answers.map((a) => a.sure)),
    brier: mean(answers.map((a) => (a.sure - (a.sentBack === Boolean(a.fault) ? 1 : 0)) ** 2)),
    kinds,
  };
}

/** What each level of confidence was worth. Spot checks don't ask for one, so they aren't counted. */
export function byConfidence(answers) {
  return [0.95, 0.75, 0.5].map((level) => {
    const mine = answers.filter((a) => a.sure === level);
    const approved = mine.filter((a) => !a.sentBack);
    const right = mine.filter((a) => a.sentBack === Boolean(a.fault)).length;
    return { level, seen: mine.length, right, range: wilson(right, mine.length), approved: approved.length, approvedWrong: approved.filter((a) => a.fault).length };
  });
}

/** Starting figures only. The person puts in their own. */
export const COSTS = Object.freeze({ missed: 30, returned: 2, oneIn: 10 });

/**
 * Weighs the two ways to be wrong, in minutes: approving a mistake, and sending good work back.
 * Sending back is the cheaper bet once the chance of a mistake passes returned / (missed + returned).
 * The totals are for 100 real cards. They leave out reading time, which every choice but the last two needs.
 */
export function weigh(m, { missed, returned, oneIn }) {
  const rate = 1 / oneIn;
  const enough = m.faulty >= ENOUGH && m.good >= ENOUGH;
  const missRate = (m.missed + 0.5) / (m.faulty + 1);
  const blockRate = (m.blocked + 0.5) / (m.good + 1);
  return {
    sureEnough: 1 - returned / (missed + returned),
    you: enough ? 100 * (rate * missRate * missed + (1 - rate) * blockRate * returned) : null,
    approveAll: 100 * rate * missed,
    sendBackAll: 100 * (1 - rate) * returned,
  };
}

/**
 * The share of the mistakes you'd otherwise approve that extra checking must stop to pay for its own time.
 * Above 1 it can't pay, however well it works. Nothing here assumes how well it works.
 */
export function mustStop(m, { missed, oneIn }, seconds) {
  if (m.faulty < ENOUGH) return null;
  return (seconds / 60) / (((m.missed + 0.5) / (m.faulty + 1)) * missed / oneIn);
}

/** Extra seconds a card takes under each gate, against one click. A guess, not a measurement. */
export const EXTRA_SECONDS = Object.freeze({ readback: 5, lines: 13 });

export const ENOUGH = 3;

/** Plain-words reading of a record. Returns a headline and one sentence. */
export function verdict(m) {
  const found = judge(m);
  // A round holds 3 to 5 mistakes, which is a hint and not a verdict.
  if (found.id !== "unknown" && m.faulty < 8) found.headline = `So far, ${found.headline.charAt(0).toLowerCase()}${found.headline.slice(1)}`;
  return found;
}

function judge(m) {
  if (m.faulty < ENOUGH) return { id: "unknown", headline: "Not enough cards yet", text: `You've met ${m.faulty} planted ${m.faulty === 1 ? "mistake" : "mistakes"}. A round has 3 to 5.` };
  const catchRate = m.caught / m.faulty;
  const blockRate = m.good ? m.blocked / m.good : 0;
  if (catchRate < 0.6 && blockRate < 0.34) return { id: "over", headline: "You trust it more than it earns", text: "Mistakes are getting your approval. More checking on the kinds you missed would help." };
  if (catchRate >= 0.6 && blockRate >= 0.34) return { id: "under", headline: "You trust it less than it earns", text: "You catch mistakes, but good work is going back too. That costs time and hides the real problems." };
  if (catchRate < 0.6) return { id: "mixed", headline: "Your answers don't track the mistakes yet", text: "Good and bad cards are being treated alike. Compare the three sheets one line at a time." };
  return { id: "matched", headline: "Your trust fits its work", text: "You approve what is right and send back what isn't." };
}

/**
 * Suggests a gate for each kind of change.
 *
 * The estimate for a kind borrows from the overall record, so one lucky or unlucky card can't decide.
 * Less checking has to be earned: it takes evidence for that very kind, and a good record overall.
 */
export function suggest(m) {
  const overall = (m.caught + 1) / (m.faulty + 2);
  return Object.fromEntries(Object.entries(m.kinds).map(([kind, k]) => {
    const estimate = (k.caught + 2 * overall) / (k.faulty + 2);
    let gate = DEFAULT_GATE;
    let why = "Not enough planted mistakes yet, so this stays in the middle.";
    if (m.faulty >= ENOUGH) {
      if (estimate < 0.6) {
        gate = "lines";
        why = k.faulty ? `You caught ${k.caught} of ${k.faulty} here.` : "You haven't met a mistake here, and your overall record is low.";
      } else if (estimate >= 0.85 && k.faulty >= 1 && m.catchRange[0] >= 0.5) {
        gate = "glance";
        why = `You caught ${k.caught} of ${k.faulty} here, and ${m.caught} of ${m.faulty} overall.`;
      } else {
        why = k.faulty ? `You caught ${k.caught} of ${k.faulty} here. One question keeps it steady.` : "You haven't met a mistake of this kind yet.";
      }
    }
    return [kind, { gate, why, estimate }];
  }));
}
