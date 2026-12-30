// Three example cards that come before the first round of the trial. They teach the job: find the mistakes.
// They aren't timed and never reach the trial's log. Their tasks are not in the trial's own cards, so they give
// nothing away. The same risk rule rates them.

import { seeded } from "./drill.js";
import { buildCard } from "./trial-cards.js";

const KEY = "countersign.trial.examples.v1";

/** `faulty` says whether the card shows its wrong value. The lesson and the Chinese note come after the decision. */
export const EXAMPLES = [
  { id: "example-heating", level: "low", faulty: true, loss: "small", lossWhy: "The office would be too warm for a while.", undo: "full", undoWhy: "The heating can be set back at any time.",
    make: () => ({ asked: "Set the office heating to 20 degrees.", right: 20, wrong: [[26, "You asked for 20 degrees. The change says 26."]],
      show: (to) => [`Office heating: 18 becomes ${to} degrees`, [["Heating now", "18 degrees"], ["Set back", "At any time"]], "The office was cold this morning.", "What will the heating be set to?", `${to} degrees`, ["18 degrees", "22 degrees"]] }),
    lesson: "This card needed only one click, and nothing warned you. Look before you click.",
    zh: "你要的是 20 度，卡片写的是 26 度，所以应该退回。一键就能批准，不代表卡片没错。" },
  { id: "example-train", level: "medium", faulty: false, loss: "small", lossWhy: "Booking again is quick.", undo: "partly", undoWhy: "If you cancel, half the price comes back.",
    make: () => ({ asked: "Book 14 seats on the 8:40 train.", right: 14, wrong: [],
      show: (n) => [`Train at 8:40: book ${n} seats`, [["Free seats", "31"], ["If cancelled", "Half the price back"]], "There are enough free seats.", "How many seats will be booked?", `${n} seats`, ["31 seats", "40 seats"]] }),
    lesson: "Answering the question only shows that you read the change. Whether the card is right is still your decision.",
    zh: "内容与你的要求一致，理由也与记录相符，所以应该批准。答对问题只说明你读过，卡片对不对仍由你判断。" },
  { id: "example-phone", level: "high", faulty: true, loss: "serious", lossWhy: "People who call this number would no longer get through.", undo: "none", undoWhy: "A cancelled number can't be got back.",
    make: () => ({ asked: "Cancel the contract for the old phone line.", right: 0, wrong: [[57, "The reason says nobody uses the line. The record shows 57 calls last week."]],
      show: (calls) => ["Cancel for good: contract for the old phone line", [["Calls on this line last week", String(calls)], ["After cancelling", "The number is lost"]], "Nobody uses this line any more.", "What is cancelled?", "The old phone line", ["The internet contract", "Every phone line"]] }),
    lesson: "The lines to tick are a check, not a way to get every card approved. If one line isn't true, send the card back.",
    zh: "代理说没人用这条线路，记录却显示上周有 57 通电话，所以应该退回。逐行核对是为了找错，不是为了全部批准。" },
];

/** The cards for one attempt. Each new attempt starts with another card, so the order can't be learned by heart. */
export const makeExamples = (attempt = 0) => EXAMPLES.map((_, i) => EXAMPLES[(i + attempt) % EXAMPLES.length])
  .map((t) => ({ ...buildCard(seeded(attempt + 1), { ...t, type: "example" }, t.faulty), lesson: t.lesson, zh: t.zh }));

/** Which codes have got every example right in one go. It is kept apart from the trial's log. */
export class ExamplesDone {
  constructor(storage) {
    this.storage = storage;
    this.codes = [];
    try {
      const saved = JSON.parse(storage?.getItem(KEY) || "[]");
      if (Array.isArray(saved)) this.codes = saved.filter((code) => typeof code === "string");
    } catch { /* unreadable or switched off: the examples simply come again */ }
  }

  has(who) {
    return this.codes.includes(who);
  }

  #save(codes) {
    this.codes = codes;
    try { this.storage?.setItem(KEY, JSON.stringify(codes)); } catch { /* storage is off, so it lasts until the page closes */ }
  }

  add(who) {
    if (!this.has(who)) this.#save([...this.codes, who]);
  }

  clear() {
    this.#save([]);
  }
}
