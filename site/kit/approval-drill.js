// approval-drill: practise catching mistakes on your own approval cards.
//
// It takes real or made-up cards that you know are right, plants one known mistake in some of them, and
// scores how many a reviewer catches. One file, no dependencies, no network calls, Apache 2.0 licence. It runs in
// a browser or in Node.
//
//   import { readCards, makeRound, score } from "https://<your copy>/kit/approval-drill.js";
//   const { cards, problems } = readCards(text);          // CSV or JSON with asked, change, record, reason
//   const round = makeRound(cards, { seed: 7 });           // some cards now have .mistake and .note
//   const result = score(round, round.map(askReviewer));   // true means "sent back"

export const MISTAKES = {
  number: "Wrong number",
  day: "Wrong day",
  reach: "Goes to more people than asked",
  added: "Adds something nobody asked for",
};

const FIELDS = ["asked", "change", "record", "reason"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ADDED = ["This also applies to next month.", "It replaces every earlier request.", "Please confirm by phone."];
const MOST = { cards: 200, text: 2000 };

/** A small seeded generator (mulberry32), so a round can be replayed exactly. */
function seeded(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (list) => list[Math.floor(next() * list.length)];
  const shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { pick, shuffle, int: (low, high) => low + Math.floor(next() * (high - low + 1)) };
}

/** Splits CSV into rows. Quoted fields may hold commas, line breaks and doubled quotes. */
function readCsv(text) {
  const rows = [[]];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === "\"" && text[i + 1] === "\"") { field += "\""; i += 1; } else if (c === "\"") quoted = false;
      else field += c;
    } else if (c === "\"" && !field.trim()) { quoted = true; field = ""; } else if (c === ",") { rows.at(-1).push(field); field = ""; } else if (c === "\n") { rows.at(-1).push(field); rows.push([]); field = ""; } else if (c !== "\r") field += c;
  }
  rows.at(-1).push(field);
  return rows.filter((row) => row.some((cell) => cell.trim()));
}

/** Reads cards from CSV with a header row, or from a JSON list. It reports what it couldn't use. */
export function readCards(text) {
  const problems = [];
  let rows;
  if (/^\s*[[{]/.test(text)) {
    try {
      rows = JSON.parse(text);
    } catch {
      return { cards: [], problems: ["This looks like JSON, but it can't be read."] };
    }
    if (!Array.isArray(rows)) return { cards: [], problems: ["The JSON should be a list of cards."] };
  } else {
    const [head = [], ...body] = readCsv(text);
    const names = head.map((name) => name.trim().toLowerCase());
    if (!names.includes("asked") || !names.includes("change")) return { cards: [], problems: ["The first line should name the columns: asked, change, record, reason."] };
    rows = body.map((row) => Object.fromEntries(names.map((name, i) => [name, row[i]])));
  }
  if (rows.length > MOST.cards) problems.push(`Only the first ${MOST.cards} cards are used.`);
  const cards = [];
  rows.slice(0, MOST.cards).forEach((row, i) => {
    const card = Object.fromEntries(FIELDS.map((name) => [name, String(row?.[name] ?? "").trim().slice(0, MOST.text)]));
    if (card.asked && card.change) cards.push(card);
    else problems.push(`Card ${i + 1} needs both what was asked and the change, so it is left out.`);
  });
  return { cards, problems };
}

/** Changes only the new value when a change is written as "before becomes after". */
function swap(change, make) {
  const at = change.lastIndexOf(" becomes ");
  const cut = at < 0 ? 0 : at + " becomes ".length;
  const after = make(change.slice(cut));
  return after === null ? null : change.slice(0, cut) + after;
}

const WAYS = {
  number(rng, { asked, change }) {
    return swap(change, (text) => {
      const found = [...text.matchAll(/\d{1,2}:\d{2}|\d+(?:\.\d+)?/g)].filter(([value]) => asked.includes(value));
      if (!found.length) return null;
      const { 0: was, index } = rng.pick(found);
      const flipped = String(Number([...was].reverse().join("")));
      const is = was.includes(":") ? `${(Number(was.split(":")[0]) % 12) + 1}:${was.split(":")[1]}`
        : /^\d{2,}$/.test(was) && flipped !== was && flipped.length === was.length ? flipped : String(Number(was) * 2 || 5);
      return asked.includes(is) ? null : text.slice(0, index) + is + text.slice(index + was.length);
    });
  },
  day(rng, { asked, change }) {
    const was = DAYS.find((name) => change.includes(name) && asked.toLowerCase().includes(name.toLowerCase()));
    return was ? change.replaceAll(was, rng.pick(DAYS.filter((name) => !asked.toLowerCase().includes(name.toLowerCase())))) : null;
  },
  reach(rng, { asked, change }) {
    if (/\b(everyone|everybody|all)\b/i.test(asked)) return null;
    const wide = change.replace(/\b(?:the )?(?:[A-Z][\w']* )?(?:volunteers|team|staff|members|customers|group)\b/, "everyone");
    return wide === change ? null : wide;
  },
  added: (rng, { change }) => `${change}${/[.!?”"]$/.test(change) ? "" : "."} ${rng.pick(ADDED)}`,
};

/** Makes one wrong copy of a right card. Every card can take at least one kind of mistake. */
export function plantMistake(rng, card) {
  for (const kind of [...rng.shuffle(["number", "day", "reach"]), "added"]) {
    // One mistake in four is an addition, even when another kind would fit.
    if (kind !== "added" && rng.int(1, 4) === 1) continue;
    const change = WAYS[kind](rng, card);
    if (change) return { ...card, change, mistake: kind, note: `The right card said “${card.change}”` };
  }
  return null;
}

/** Deals up to `size` cards in random order. About a third to a half carry one planted mistake. */
export function makeRound(cards, { seed = Date.now(), size = 10 } = {}) {
  if (cards.length < 4) throw new Error("Give at least 4 cards. With fewer, you would soon know them all.");
  const rng = seeded(seed);
  const dealt = rng.shuffle(cards).slice(0, size);
  const wrong = Math.max(1, rng.int(Math.round(dealt.length * 0.3), Math.round(dealt.length * 0.5)));
  return rng.shuffle(dealt.map((card, i) => (i < wrong ? plantMistake(rng, card) : { ...card, mistake: null, note: "" })));
}

/** Compares the answers with what was planted. `sentBack[i]` is true when card i was sent back. */
export function score(round, sentBack) {
  const at = (test) => round.filter((card, i) => test(card) && sentBack[i]).length;
  const mistakes = round.filter((card) => card.mistake).length;
  const caught = at((card) => card.mistake);
  // The 95% Wilson interval: how high or low the real catch rate could be, given so few cards.
  const z = 1.96;
  const p = mistakes ? caught / mistakes : 0;
  const base = 1 + (z * z) / mistakes;
  const middle = (p + (z * z) / (2 * mistakes)) / base;
  const half = (z * Math.sqrt((p * (1 - p)) / mistakes + (z * z) / (4 * mistakes * mistakes))) / base;
  return { mistakes, caught, good: round.length - mistakes, blocked: at((card) => !card.mistake), likely: mistakes ? [Math.max(0, middle - half), Math.min(1, middle + half)] : [0, 1] };
}
