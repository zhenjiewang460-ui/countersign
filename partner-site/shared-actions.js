// The one check this site offers, to its own agents and, through action-bridge.html, to other agent sites.
// It reads nothing but the text it is given and keeps nothing, so any site may call it.

import { compareTexts } from "./lib/compare.js";

export const CALLERS = ["*"];

export function registerActions(registry) {
  registry.register({
    name: "compare_texts", effect: "read", availability: "bridge", callerOrigins: CALLERS,
    description: "Compares a request with a proposed change: days, numbers and whether it reaches everyone. Plain code, not a model. It changes and keeps nothing.",
    inputSchema: {
      type: "object",
      properties: {
        asked: { type: "string", maxLength: 1000, description: "What the person asked for, word for word." },
        change: { type: "string", maxLength: 1000, description: "What the agent plans to do, such as: Wednesday guests: 41 becomes 24." },
      },
      required: ["asked", "change"],
      additionalProperties: false,
    },
    execute: ({ asked, change }) => compareTexts(asked, change),
  });
}
