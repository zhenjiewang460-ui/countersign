# What can go wrong, and what stops it

The site has no server of its own. What needs protecting is the visitor's key, what the visitor types, their record, and their right to decide.

| Someone tries to | What stops it | Tested by |
| --- | --- | --- |
| Make an agent change something without a person | A write action has no way to run. The runtime can only turn it into a card. | A write never runs without a decision |
| Slip an instruction into a tool result or a partner's answer | At worst an agent proposes a card or gives a wrong answer. Nothing runs without a person, and answers appear as text, never as page code. | A lying partner, in a real browser |
| Change a card after the person has looked | Approval covers exactly what was shown. If the kitchen moved, the card shows the new numbers and asks again. | Cards that waited too long |
| Get a high-risk change through a light check | The approval itself refuses it, not only the page. Settings, saved data, practice results, a returned card and a planted twin all lead to the same check. | Three lock tests, and a real browser |
| Make a task look less risky | The site rates it from its own facts. An agent's confidence can only add checking. Unknown facts count as risky. | All 64 combinations of the rule |
| Release a notice through a hidden route | The button and the agent share one dialog. Every line must be ticked. Focus starts on its heading, and Escape means no. | Release tests, and the official checker |
| Talk the person into approving | The site writes the sheets from its own data. Only the reason and the confidence are the agent's words, and they are marked. | Card tests |
| Get the key | It goes only to the router the visitor chose. It never follows a redirect, and it is removed from logs and errors. | Key tests, and the official checker |
| Have a partner read more than it should | The visitor sees the full text first, unless they gave that site a standing yes. The partner gets no key, chat, record, cookie or address of this page. | A partner that logs every request |
| Have a partner's page act here | It runs in a sandboxed frame with no popups and no way to move this page. Only its own read-only checks are offered. Its messages are checked for window, origin, size and shape. | A partner that tries each of these |
| Keep a permission for ever | A standing yes ends when the page closes, and can be withdrawn before that. | A standing yes that is taken back |
| Run up costs or loop | Limits on steps, depth, calls and time. A busy provider gets one retry. | Each limit has a test |
| Load code from elsewhere | The content policy allows scripts only from the site itself. Networks that publish code are refused. | Page and network tests |

## What is left

- **A model can be fooled.** Text a visitor pastes, or a partner's answer, can lead a model to propose a bad card. That is the case this project is about: the person has to notice. The word check catches only some.
- **The person can approve anything.** High risk needs three ticks, but nobody can tell whether the person looked. The word check asks once more and then does as told.
- **The rule trusts the site's facts.** If a site calls a dangerous step harmless, the rule believes it.
- **The key lives in the browser.** Any script on the site's own origin could read it, so give the site an origin of its own. Use a key with a low limit.
- **The partner learns something.** Its server sees that its public files were fetched, and from which internet address. Its page sees the text you agreed to send. The page could pass that text on to its own server, so send nothing private.
- **A partner may name another partner.** This site's own list must allow that address, and the page asks again.
- **No outside review.** These checks were written with the project. No one else has tested its security.
