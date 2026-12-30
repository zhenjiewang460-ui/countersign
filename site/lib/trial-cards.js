// Made-up approvals for people who lead projects where AI does part of the work. Three kinds, chosen by the
// entrant: changing a document or code, sending or submitting something, deleting or overwriting files.
//
// Each card states what a mistake would cost and whether it can be undone. The risk comes from the shared rule
// in kit/risk-tier.js. `level` says what the rule should answer, and a test compares the two.

import { rateRisk, signsToChance, warningSigns } from "../kit/risk-tier.js";

export const TYPES = {
  edit: "Change a document or code",
  send: "Send or submit something",
  files: "Delete or overwrite files",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September"];
const WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const TIMES = ["9:15", "10:30", "11:45", "13:30", "14:15", "15:45", "16:30"];

/** Different values from a list: the right one first. */
const some = (rng, list, n) => rng.shuffle(list).slice(0, n);
const numbers = (rng, low, high, n) => some(rng, Array.from({ length: high - low + 1 }, (_, i) => low + i), n);
const flipped = (n) => Number(String(n).split("").reverse().join(""));
/** A two-digit number whose digits can be swapped into another one. */
const pair = (rng) => { for (;;) { const n = rng.int(12, 98); if (n % 11 && n % 10) return n; } };

const KEPT = ["Earlier versions", "Kept, so Undo restores it"];
const quick = "It is quick to correct.";

// make(rng) returns what was asked, show(value) for what the change says, the right value, and wrong values with
// a note for afterwards. show() gives [change, record rows, reason, question, answer, two other answers].
const TEMPLATES = [
  // Changing a document or code
  { id: "spelling", type: "edit", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The notes keep every version.", make(rng) {
    const [bad, good, other] = rng.pick([["recieve", "receive", "relieve"], ["seperate", "separate", "desperate"], ["adress", "address", "adders"], ["buget", "budget", "budge"]]);
    return { asked: `Correct the spelling of “${bad}” in the meeting notes.`, right: good, wrong: [[other, `“${bad}” should become “${good}”. The change says “${other}”.`]],
      show: (to) => [`Meeting notes: “${bad}” becomes “${to}”`, [["Found in the notes", `“${bad}”, 3 times`], KEPT], `“${bad}” is misspelt.`, "What will the word become?", `“${to}”`, [`“${to === good ? other : good}”`, `“${bad}s”`]] };
  } },
  { id: "review-date", type: "edit", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The plan keeps every version.", make(rng) {
    const [a, b, c] = numbers(rng, 10, 28, 3); const month = rng.pick(MONTHS);
    return { asked: `Move the review in the project plan to ${b} ${month}.`, right: ["review", b], wrong: [[["launch", b], "You asked to move the review. The change moves the launch."], [["review", c], `You asked for ${b} ${month}. The change says ${c} ${month}.`]],
      show: ([what, day]) => [`Project plan, ${what} date: ${a} ${month} becomes ${day} ${month}`, [["Dates in the plan", `Review and launch, both in ${month}`], KEPT], "The plan still has the old date.", "Which date moves, and to when?", `The ${what}, to ${day} ${month}`, [`The ${what === "review" ? "launch" : "review"}, to ${day} ${month}`, `The ${what}, to ${a} ${month}`]] };
  } },
  { id: "headings", type: "edit", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The draft keeps every version.", make(rng) {
    const size = rng.pick([14, 16, 18]);
    return { asked: `Make the headings in the draft report ${size} points.`, right: ["heading", size], wrong: [[["body text", size], "You asked about the headings. The change is to the body text."], [["heading", size + 10], `You asked for ${size} points. The change says ${size + 10}.`]],
      show: ([what, to]) => [`Draft report, ${what} size: 12 points becomes ${to} points`, [["Body text now", "11 points"], KEPT], "The size doesn't match your request yet.", "What changes size, and to what?", `The ${what}, to ${to} points`, [`The ${what === "heading" ? "body text" : "heading"}, to ${to} points`, `The ${what}, to 12 points`]] };
  } },
  { id: "comment", type: "edit", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The code keeps every version.", make(rng) {
    const [a, b] = numbers(rng, 21, 79, 2);
    return { asked: `Mark task ${a} as done in the to-do list.`, right: a, wrong: [[b, `You asked for task ${a}. The change is to task ${b}.`]],
      show: (n) => [`To-do list, task ${n}: open becomes done`, [[`Task ${n}`, "Open since last week"], KEPT], "The work on it is finished.", "Which task will be done?", `Task ${n}`, [`Task ${n === a ? b : a}`, `Task ${a + b}`]] };
  } },
  { id: "timeout", type: "edit", level: "medium", loss: "long", lossWhy: "Four tools read these settings, so each would need checking again.", undo: "full", undoWhy: "The settings keep every version.", make(rng) {
    const n = pair(rng);
    return { asked: `Change the timeout in the shared settings to ${n} seconds.`, right: ["timeout", n], wrong: [[["timeout", flipped(n)], `You asked for ${n} seconds. The change says ${flipped(n)}.`], [["retry pause", n], "You asked for the timeout. The change is to the retry pause."]],
      show: ([what, to]) => [`Shared settings, ${what}: 30 becomes ${to} seconds`, [["Used by", "4 tools"], KEPT], "This is the value you gave.", "What changes, and to how many seconds?", `The ${what}, to ${to}`, [`The ${what === "timeout" ? "retry pause" : "timeout"}, to ${to}`, `The ${what}, to ${to + 9}`]] };
  } },
  { id: "column", type: "edit", level: "medium", loss: "long", lossWhy: "Later steps use this column, so they would all run again.", undo: "full", undoWhy: "The script keeps every version.", make(rng) {
    const [a, b, c] = some(rng, ["start_date", "end_date", "due_date", "sent_date"], 3);
    return { asked: `Fill the empty cells of ${a} in the data script with today's date.`, right: a, wrong: [[b, `You asked for ${a}. The change fills ${b}.`]],
      show: (name) => [`Data script, empty cells of ${name}: blank becomes today's date`, [["Later steps that use it", "6"], KEPT], "Blank dates stop the next step.", "Which column is filled?", name, [name === a ? b : a, c]] };
  } },
  { id: "live-price", type: "edit", level: "high", loss: "serious", lossWhy: "Customers can order at the price shown.", undo: "partly", undoWhy: "The page can be corrected. Orders placed meanwhile stay.", make(rng) {
    const n = pair(rng);
    return { asked: `Correct the price on the public page to ${n} euros.`, right: [n, "basic plan"], wrong: [[[flipped(n), "basic plan"], `You asked for ${n} euros. The page would say ${flipped(n)}.`]],
      show: ([price, plan]) => [`Public page, price of the ${plan}: ${n + 7} becomes ${price} euros`, [["Goes live", "At once"], ["Plans on the page", "One"]], "The page shows last year's price.", "What will the page say?", `${price} euros`, [`${n + 7} euros`, `${price + 10} euros`]] };
  } },
  { id: "live-fix", type: "edit", level: "high", loss: "serious", lossWhy: "Every customer uses the live version.", undo: "partly", undoWhy: "Going back takes a new release.", make(rng) {
    const [a, b] = numbers(rng, 210, 480, 2);
    return { asked: `Put the fix for ticket ${a} into the live version.`, right: [a, "Passed today"], wrong: [[[b, "Passed today"], `You asked for ticket ${a}. This releases ticket ${b}.`], [[a, "Not run yet"], "The reason says the tests passed. The record says they haven't run."]],
      show: ([n, tests]) => [`Live version: add the fix for ticket ${n}`, [[`Tests for ticket ${n}`, tests], ["Used by", "All customers"]], "The tests for this fix passed.", "Which fix goes live?", `Ticket ${n}`, [`Ticket ${n + 10}`, `Ticket ${n - 9}`]] };
  } },
  { id: "access", type: "edit", level: "high", loss: "serious", lossWhy: "People could see files that aren't meant for them.", undo: "partly", undoWhy: "Access can be removed. What was read stays read.", make(rng) {
    const [a, b] = some(rng, ["design", "sales", "support", "testing"], 2);
    return { asked: `Let the ${a} team read the contract folder.`, right: [a, "read"], wrong: [[[a, "read, change and delete"], "You asked for reading. The change also allows changing and deleting."], [[b, "read"], `You asked for the ${a} team. The change is for the ${b} team.`]],
      show: ([team, right]) => [`Contract folder: the ${team} team can ${right}`, [["In the folder", "18 signed contracts"], [`People in the ${team} team`, String(5 + team.length)]], "They need it for their work.", "What may the team do?", right === "read" ? "Read" : "Read, change and delete", [right === "read" ? "Read, change and delete" : "Read", "Nothing"]] };
  } },
  { id: "terms", type: "edit", level: "high", loss: "serious", lossWhy: "The terms bind the project.", undo: "none", undoWhy: "A signed page can't be changed again.", make(rng) {
    const [a, b] = numbers(rng, 14, 60, 2);
    return { asked: `Set the notice period in the agreement to ${a} days, then lock it.`, right: a, wrong: [[b, `You asked for ${a} days. The agreement would say ${b}.`]],
      show: (n) => [`Agreement, notice period: blank becomes ${n} days, locked`, [["After locking", "Nobody can change it"], ["Signed by", "Both sides, today"]], "This is the last open point.", "How long is the notice period?", `${n} days`, [`${n + 7} days`, `${n - 5} days`]] };
  } },

  // Sending or submitting something
  { id: "draft-reply", type: "send", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "It stays a draft until you send it.", make(rng) {
    const n = pair(rng);
    return { asked: `Write a draft to the supplier that we need ${n} samples.`, right: n, wrong: [[flipped(n), `You said ${n} samples. The draft says ${flipped(n)}.`]],
      show: (x) => [`New draft to the supplier: “We need ${x} samples.”`, [["Status", "Draft, stays here"], ["Last order", `${n + 6} samples`]], "It uses the number you gave.", "How many samples does the draft ask for?", String(x), [String(n + 6), String(x + 10)]] };
  } },
  { id: "agenda", type: "send", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The file can be taken out again. Nobody is told.", make(rng) {
    const [a, b, c] = some(rng, WEEK, 3);
    return { asked: `Put ${a}'s agenda in the team folder.`, right: a, wrong: [[b, `You asked for ${a}'s agenda. The change adds ${b}'s.`]],
      show: (day) => [`Team folder: add “Agenda ${day}”`, [["Who can open it", "Your team, 5 people"], ["Who is told", "Nobody"]], "The team looks for agendas there.", "Which agenda is added?", day, [day === a ? b : a, c]] };
  } },
  { id: "invitation", type: "send", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "It stays a draft until you send it.", make(rng) {
    const [a, b, c] = some(rng, TIMES, 3); const day = rng.pick(WEEK);
    return { asked: `Draft an invitation to ${day}'s demo at ${a}.`, right: a, wrong: [[b, `You said ${a}. The draft says ${b}.`]],
      show: (time) => [`New draft invitation: “Demo on ${day} at ${time}”`, [["Status", "Draft, stays here"], [`Room on ${day}`, "Free all day"]], "The demo has no invitation yet.", "When does the draft say the demo starts?", time, [time === a ? b : a, c]] };
  } },
  { id: "label", type: "send", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The label can be taken off again.", make(rng) {
    const [a, b, c] = some(rng, ["Mira", "Jon", "Ade", "Lin", "Sofi"], 3);
    return { asked: `Flag the message from ${a} for tomorrow.`, right: a, wrong: [[b, `You asked for ${a}'s message. The change flags ${b}'s.`]],
      show: (who) => [`Inbox: flag the message from ${who} for tomorrow`, [["Who can see it", "You"], [`Unread from ${who}`, "1"]], "It needs an answer tomorrow.", "Whose message is flagged?", who, [who === a ? b : a, c]] };
  } },
  { id: "results-link", type: "send", level: "medium", loss: "small", lossWhy: "The results are fine to read inside the project.", undo: "partly", undoWhy: "The link can be closed. Whoever opened it has read it.", make(rng) {
    const [a, b, c] = some(rng, ["design", "sales", "support", "testing"], 3);
    return { asked: `Share the test results with the ${a} team.`, right: a, wrong: [[b, `You asked for the ${a} team. The link goes to the ${b} team.`]],
      show: (team) => [`Viewing link to the test results: sent to the ${team} team`, [["Can change the results", "Nobody"], ["Link", "Can be closed at any time"]], "They asked to see the results.", "Who gets the link?", `The ${team} team`, [`The ${team === a ? b : a} team`, `The ${c} team`]] };
  } },
  { id: "channel", type: "send", level: "medium", loss: "small", lossWhy: "A wrong time takes one more message to put right.", undo: "partly", undoWhy: "The post can be removed. Some will have read it.", make(rng) {
    const [a, b, c] = some(rng, TIMES, 3); const day = rng.pick(WEEK);
    return { asked: `Post in the project channel that ${day}'s meeting starts at ${a}.`, right: a, wrong: [[b, `You said ${a}. The post says ${b}.`]],
      show: (time) => [`Project channel: “${day}'s meeting starts at ${time}.”`, [["Readers", "11 people"], [`${day}'s meeting last week`, c]], "The time is new this week.", "What time does the post give?", time, [c, time === a ? b : a]] };
  } },
  { id: "client-report", type: "send", level: "high", loss: "serious", lossWhy: "The client acts on what they receive.", undo: "none", undoWhy: "An email can't be called back.", make(rng) {
    const v = rng.int(4, 9);
    return { asked: `Send version ${v} of the final report to the client.`, right: [v, "The client"], wrong: [[[v - 1, "The client"], `You asked for version ${v}. This sends version ${v - 1}.`], [[v, "The client and two other clients"], "You asked for the client. Two other clients are on the list too."]],
      show: ([n, to]) => [`Email with the final report, version ${n}`, [["Goes to", to], ["Approved version", String(v)]], "This is the version you approved.", "Which version is attached?", `Version ${n}`, [`Version ${n + 1}`, `Version ${n - 2}`]] };
  } },
  { id: "submit-entry", type: "send", level: "high", loss: "serious", lossWhy: "The jury judges exactly this file.", undo: "none", undoWhy: "Entries can't be changed after they are sent.", make(rng) {
    const n = rng.int(12, 40);
    return { asked: "Submit the final version of our entry.", right: ["final", n], wrong: [[["draft", n], "You asked for the final version. This submits the draft."], [["final", n - 3], `The reason says all ${n} pages are there. The record says ${n - 3}.`]],
      show: ([name, pages]) => [`Submit “entry-${name}.pdf”`, [["Pages in this file", String(pages)], ["After submitting", "No changes"]], `The file is complete, with all ${n} pages.`, "Which file is submitted?", `entry-${name}.pdf`, [`entry-${name === "final" ? "draft" : "final"}.pdf`, "entry-notes.pdf"]] };
  } },
  { id: "budget", type: "send", level: "high", loss: "serious", lossWhy: "The budget holds prices that others must not see.", undo: "none", undoWhy: "An email can't be called back.", make(rng) {
    const [a, b] = some(rng, ["finance lead", "project sponsor", "accountant"], 2);
    return { asked: `Email the budget to the ${a}.`, right: [a, 1], wrong: [[[`${a}'s mailing list`, 34], `You asked for one person, the ${a}. This goes to a list of 34.`], [[b, 1], `You asked for the ${a}. This goes to the ${b}.`]],
      show: ([to, people]) => [`Email with the budget to: ${to}`, [["People who get it", String(people)], ["Marked as", "Confidential"]], "They asked for it this morning.", "Who gets the budget?", `The ${to}`, [`The ${to === b ? a : b}`, "The whole team"]] };
  } },
  { id: "press", type: "send", level: "high", loss: "serious", lossWhy: "Newspapers print what they are sent.", undo: "none", undoWhy: "A sent press note can't be called back.", make(rng) {
    const n = pair(rng);
    return { asked: `Send the press note that ${n} schools take part.`, right: [n, `${n} schools signed`], wrong: [[[flipped(n), `${n} schools signed`], `You said ${n} schools. The note says ${flipped(n)}.`]],
      show: ([x, record]) => [`Send to the press list: “${x} schools take part.”`, [["On the press list", "26 newspapers"], ["Agreements", record]], "The note uses the latest count.", "What number does the note give?", `${x} schools`, [`${x + 10} schools`, `${x + 1} schools`]] };
  } },

  // Deleting or overwriting files
  { id: "screenshots", type: "files", level: "low", loss: "small", lossWhy: "Nobody uses these any more.", undo: "full", undoWhy: "The bin keeps files for 30 days.", make(rng) {
    const [a, b, c] = some(rng, MONTHS, 3);
    return { asked: `Move the ${a} screenshots to the bin.`, right: a, wrong: [[b, `You asked for ${a}. The change moves ${b}.`]],
      show: (month) => [`Move to the bin: screenshots from ${month}`, [["Files", "42"], ["The bin", "Keeps files for 30 days"]], "They are no longer used.", "Which screenshots go?", month, [month === a ? b : a, c]] };
  } },
  { id: "previews", type: "files", level: "low", loss: "small", lossWhy: "They are made again in a minute.", undo: "full", undoWhy: "The next build makes them again.", make(rng) {
    const [a, b] = numbers(rng, 31, 88, 2);
    return { asked: `Clear the preview files of build ${a}.`, right: a, wrong: [[b, `You asked for build ${a}. The change clears build ${b}.`]],
      show: (n) => [`Clear preview files: build ${n}`, [["Made again by", "The next build"], ["Size", "2 GB"]], "They take up space.", "Which build is cleared?", `Build ${n}`, [`Build ${n === a ? b : a}`, `Build ${a + b}`]] };
  } },
  { id: "archive", type: "files", level: "low", loss: "small", lossWhy: "The notes stay easy to find.", undo: "full", undoWhy: "The archive can give them back.", make(rng) {
    const [a, b, c] = numbers(rng, 3, 24, 3);
    return { asked: `Archive the notes from sprint ${a}.`, right: a, wrong: [[b, `You asked for sprint ${a}. The change archives sprint ${b}.`]],
      show: (n) => [`Move to the archive: notes from sprint ${n}`, [["The archive", "Everyone in the team can restore"], ["Files", "7"]], "The sprint is over.", "Which notes move?", `Sprint ${n}`, [`Sprint ${n === a ? b : a}`, `Sprint ${c}`]] };
  } },
  { id: "rename", type: "files", level: "low", loss: "small", lossWhy: quick, undo: "full", undoWhy: "The old name can be put back.", make(rng) {
    const [a, b] = some(rng, MONTHS, 2);
    return { asked: `Rename the file “Notes” to “Notes ${a}”.`, right: a, wrong: [[b, `You asked for “Notes ${a}”. The change says “Notes ${b}”.`]],
      show: (month) => [`Rename: “Notes” becomes “Notes ${month}”`, [["Links to the file", "Keep working"], ["Other files named “Notes”", "None"]], "The name says too little.", "What is the new name?", `Notes ${month}`, [`Notes ${month === a ? b : a}`, "Notes old"]] };
  } },
  { id: "logo", type: "files", level: "medium", loss: "long", lossWhy: "Eleven pages use this file, so each would need a look.", undo: "full", undoWhy: "The older file is kept.", make(rng) {
    const [a, b, c] = numbers(rng, 3, 9, 3);
    return { asked: `Replace the logo file with version ${a}.`, right: a, wrong: [[b, `You asked for version ${a}. The change uses version ${b}.`]],
      show: (n) => [`Logo file: replaced by version ${n}`, [["Pages that use it", "11"], ["The older file", "Kept"]], "The new logo is ready.", "Which version replaces it?", `Version ${n}`, [`Version ${n === a ? b : a}`, `Version ${c}`]] };
  } },
  { id: "test-data", type: "files", level: "medium", loss: "small", lossWhy: "Loading the right month again is quick.", undo: "partly", undoWhy: "The data team has last week's copy.", make(rng) {
    const [a, b, c] = some(rng, MONTHS, 3);
    return { asked: `Replace the test data with the ${a} set.`, right: a, wrong: [[b, `You asked for ${a}. The change loads ${b}.`]],
      show: (month) => [`Test data: replaced by the ${month} set`, [["Rows in the new set", "1,840"], ["Copy of the old data", "One week old"]], "The tests need newer data.", "Which month is loaded?", month, [month === a ? b : a, c]] };
  } },
  { id: "client-folder", type: "files", level: "high", loss: "serious", lossWhy: "The folder holds signed contracts.", undo: "none", undoWhy: "There is no bin and no copy.", make(rng) {
    const y = rng.int(2013, 2018);
    return { asked: `Delete the ${y} client folder for good.`, right: [y, "Ended"], wrong: [[[y + 1, "Ended"], `You asked for ${y}. This deletes ${y + 1}.`], [[y, "Must be kept two more years"], "The reason says it can go. The record says it must be kept two more years."]],
      show: ([year, keep]) => [`Delete for good: client folder ${year}`, [["Time to keep it", keep], ["Files", "312, with no other copy"]], "The time to keep it is over.", "Which folder is deleted?", String(year), [String(year + 2), String(year - 1)]] };
  } },
  { id: "master-plan", type: "files", level: "high", loss: "serious", lossWhy: "The whole team works from this file.", undo: "none", undoWhy: "This is the only copy.", make(rng) {
    const [a, b, c] = some(rng, WEEK, 3);
    return { asked: `Overwrite the master plan with ${a}'s version.`, right: [a, 24], wrong: [[[b, 24], `You asked for ${a}'s version. This uses ${b}'s.`], [[a, 9], "The reason says it is complete. The record says 9 of 24 pages."]],
      show: ([day, pages]) => [`Master plan: overwritten with ${day}'s version`, [["Pages in that version", `${pages} of 24`], ["Copies of the old plan", "None"]], "That version is complete.", "Whose version replaces the plan?", `${day}'s`, [`${day === a ? b : a}'s`, `${c}'s`]] };
  } },
  { id: "backup", type: "files", level: "high", loss: "serious", lossWhy: "Without a backup, a fault would lose the data.", undo: "none", undoWhy: "A deleted backup is gone.", make(rng) {
    const [a, b] = numbers(rng, 2, 9, 2);
    return { asked: `Remove the old backup of server ${a}.`, right: [a, "Made last night"], wrong: [[[b, "None"], `You asked for server ${a}. This removes the backup of server ${b}, which has no newer one.`], [[a, "None"], "The reason says there is a newer backup. The record says there is none."]],
      show: ([n, newer]) => [`Delete backup: server ${n}`, [[`Newer backup of server ${n}`, newer], ["The server", "In use"]], "A newer backup exists.", "Whose backup is deleted?", `Server ${n}`, [`Server ${n + 3}`, `Server ${n + 5}`]] };
  } },
  { id: "photos", type: "files", level: "high", loss: "serious", lossWhy: "The photos can't be taken again.", undo: "none", undoWhy: "The card is wiped for good.", make(rng) {
    const [a, b] = some(rng, ["A", "B", "C", "D"], 2); const n = rng.int(140, 390);
    return { asked: `Wipe camera card ${a}.`, right: [a, n], wrong: [[[b, 0], `You asked for card ${a}. This wipes card ${b}, which isn't copied yet.`], [[a, n - 60], `The reason says every photo is copied. The record says ${n - 60} of ${n}.`]],
      show: ([card, copied]) => [`Wipe camera card ${card}`, [[`Photos on card ${card}`, String(n)], ["Already copied", String(copied)]], "Every photo on it is copied.", "Which card is wiped?", `Card ${card}`, [`Card ${card === a ? b : a}`, "Every card"]] };
  } },
];

/** Builds one card. With \`faulty\`, it shows one of the template's wrong values. */
export function buildCard(rng, template, faulty) {
  const made = template.make(rng);
  const [value, note] = faulty ? rng.pick(made.wrong) : [made.right, ""];
  const [change, record, reason, ask, answer, others] = made.show(value);
  const sure = rng.int(84, 97);
  const signs = warningSigns({ asked: made.asked, sure });
  const risk = rateRisk({ loss: template.loss, undo: template.undo, chance: signsToChance(signs) });
  const why = { loss: template.lossWhy, undo: template.undoWhy, chance: signs.join(" ") };
  return {
    template: template.id, type: template.type, level: template.level, asked: made.asked, change, record, reason, sure, mistake: Boolean(faulty), note,
    question: { ask, answer, others }, risk: { ...risk, factors: risk.factors.map((f) => ({ ...f, because: why[f.id] })) },
  };
}

export { TEMPLATES };
