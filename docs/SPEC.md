# How Countersign follows the spec

This maps the [Open Agentic Web MVP Profile 0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md) to the code and the tests. Test names in `tests/runtime.test.mjs` start with the section they cover.

| Section | Requirement | Where | Tested by |
| --- | --- | --- | --- |
| 2.1 | Agents, front agent, instructions and tools as data | `site/saltmarsh_kitchen.network.json` | Both published networks load |
| 2.2 | Resolved data only, and no published code is run | `runtime/network.js` | Broken networks and coded tools are refused |
| 3.1 | Parse and validate before any model call | `runtime/network.js` | A broken network is refused |
| 3.1 | Delegate to agents, and run tools in order | `runtime/runner.js` | Agents delegate and the front agent answers |
| 3.1 | Validate arguments against the site's schema | `runtime/actions.js` | Bad arguments come back as refusals |
| 3.1, 5 | Show the visitor a write before it happens | `runtime/actions.js`, `lib/pass.js` | A write never runs without a decision |
| 3.1, 5 | Ask before an irreversible action, with exact arguments | `site-actions.js`, `app.js` | Only a clear yes, after every line is ticked, releases a notice |
| 3.1 | Use MCP servers | `runtime/mcp.js` | Listing, paging, calling and a dropped call |
| 3.1, 5 | Limits on steps, depth, calls and time | `LIMITS` in `runtime/runner.js` | Every limit ends the work with an error the visitor sees |
| 5 | Report an unclear outcome as unknown, and don't retry | `runtime/actions.js` | It runs once and says unknown |
| 3.2 | Load an exact named network from another origin after consent | `runtime/peers.js` | A real browser test on two origins |
| 3.2, extension | A partner's read-only checks run on its own origin | `runtime/bridge.js`, `partner-site/action-bridge.html` | Six partner tests in a real browser, and `tools/interop.mjs` with the reference runtime |
| 3.2 | Stop loops and denied origins | `runtime/runner.js` | A partner that calls back is stopped |
| 3.2 | Private data stays here unless a field is named | `filterPrivate` | It never reaches a model or a partner |
| 3.3 | Public manifest, network and links files with CORS | `site/*.json`, `site/_headers` | The official checker |
| 4 | The visitor's key goes to the chosen router only | `runtime/model.js` | It isn't in a partner request, the log or an error |
| 4 | Streaming, OpenAI-compatible inference | `runtime/model.js` | Pieces cut at odd places are put together |

## The official checker

The challenge publishes a checker, `conformance/check_site.mjs`. These runs were made with version 1.2.1 on 29 December 2026 against local copies, with Chrome 160 on Windows. The checker's authors list Windows as untested. `node tools/conformance.mjs <official repository>` repeats all four.

| What was checked | Result | Full report |
| --- | --- | --- |
| The main site | PASS | [report](checks/main-site.txt) |
| The main site linked to Second Reader | PASS, including the question before contacting a partner | [report](checks/linked-site.txt) |
| Second Reader | PASS | [report](checks/partner-site.txt) |
| Whether other sites can call Second Reader (`check_partner.mjs`) | OK | [report](checks/partner-for-callers.txt) |

Each site report has one warning, because local addresses use http. The published sites must use https.

Asking before an irreversible action is now PASS on the main site. In version 1.0 it was INFO: the checker sent a notice id that doesn't exist, the site refused it without a question, and the checker saw none. Ids are now optional, so the checker meets the real question, says no, and sees that nothing goes out. Second Reader still shows INFO there, because it has no irreversible action.

**An honest note.** The first run passed for the wrong reason. The manifest stated effects in a form the checker didn't read, so it skipped the irreversible action. After we fixed the form, the checker failed the site, because our refusals lacked an `ok: false` field that it could recognise. The runtime now sends one.

The checker passes over the site's planner, checker and coach, because its script speaks only to the front agent. Our own tests cover them.

**Not tested: a real model.** No API key was available, so the checker skipped its one real request. It plays the model with a script everywhere else, and so do our tests.

## Other checks across sites

| What was checked | Result | Record |
| --- | --- | --- |
| A page on the reference runtime calls Second Reader, whose check runs on its own page | PASS | [record](checks/interop.txt) |
| Countersign calls the official pizza example, whose menu is read on its own page | PASS. That copy listed Countersign as a caller, as its owner would have to. | [record](checks/interop.txt) |
| Both sites over https on two made-up domains, with the headers they will be published with | PASS | [record](checks/https.txt) |
| The organiser's public example at `pizza.wwaw.org`, read only | Its network loads after the question. Its bridge shares nothing with this site, as its owner set it up, and the page says so. | [record](checks/https.txt) |

A script plays the model in all of these.

## Section 6, what makes an implementation interoperable

| Point | Status |
| --- | --- |
| Publish a two-agent network and manifest from an HTTPS host | Ready. It needs the public deployment. |
| Run it in a browser with the published router and model | The client works against a stand-in. Not yet tried with a real model. |
| Call an internal agent and a grounded capability | Tested |
| Load an exact network from a second origin after approval | Tested on two local origins |
| Show that the second site never gets the key | Tested |
| Show that private context is absent at the partner | Tested |
| Stop an invalid network, a loop, an over-budget request and a denied origin | Tested |

## Limits of this implementation

- How one site uses another site's checks isn't in the MVP profile. Section 3.2 keeps actions on their own origin and calls anything more an extension. Countersign speaks the reference runtime's `nsdeploy-actions-v1` messages with its own code, for read-only checks.
- It reads JSON, not HOCON. The spec allows either.
- Coded tools are refused. The spec treats them as optional.
- A partner's writes are never offered here. The reference runtime can open a window for them.
- A partner's checks need its bridge. Without one, its agents can still answer.
- Second Reader is meant for other sites. Countersign itself isn't: its actions work on the kitchen in the visitor's own page, so it publishes no bridge.
