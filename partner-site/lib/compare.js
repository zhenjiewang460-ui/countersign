// A plain comparison of a request with a proposed change: days, numbers and who it reaches.
// It is pattern matching, not understanding, and it says what it did not look at.

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const EVERYONE = /\b(everyone|everybody|all (staff|volunteers|customers|members|users))\b/i;

const numbers = (text) => [...new Set(text.match(/\d{1,2}:\d{2}|\d+(?:\.\d+)?/g) || [])];
const days = (text) => DAYS.filter((day) => text.toLowerCase().includes(day));

export function compareTexts(asked, change) {
  const problems = [];
  const askedDays = days(asked);
  const extraDays = days(change).filter((day) => !askedDays.includes(day));
  if (askedDays.length && extraDays.length) problems.push(`The change names ${extraDays.join(" and ")}. The request says ${askedDays.join(" and ")}.`);
  // One request can ask for several changes, so only the change's new number has to be in it.
  const wanted = numbers(asked);
  const strange = numbers(change.split(" becomes ").at(-1)).filter((n) => !wanted.includes(n));
  if (wanted.length && strange.length) problems.push(`The change says ${strange.join(" and ")}. The request says ${wanted.join(" and ")}.`);
  if (EVERYONE.test(change) && !EVERYONE.test(asked)) problems.push("The change reaches everyone. The request doesn't ask for that.");
  return { problems, compared: ["days", "numbers", "whether it reaches everyone"], not_compared: ["meaning", "which part of a longer request this answers", "conditions", "the reason given"] };
}

/** The same result as one or two sentences. */
export function compareWords(asked, change) {
  const { problems } = compareTexts(asked, change);
  return problems.length ? `I found a problem: ${problems.join(" ")}` : "I found no problem in the days, the numbers or who it reaches.";
}
