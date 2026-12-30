# Using a real model

Countersign runs without a model, on a scripted guide that is clearly labelled. This page is for running it with a real one.

**Status on 29 December 2026: not yet tried with a real model.** No legal free credential was available. The organiser says the free Otari credits have run out. This computer had no local model, and downloading one or opening an account needs the owner's decision. The client was tested against local stand-ins that speak the same protocol.

## In the page

Open **Model settings**, pick a provider, paste a key and save. The key goes only to the address shown, and lasts until you close the tab unless you choose to keep it.

| Provider | Model filled in | Cost |
| --- | --- | --- |
| OpenRouter | `google/gemma-4-31b-it:free` | Free with an account, about 50 requests a day. One message can use five. Its provider may keep what you send. |
| Otari | `alibaba/qwen3.8-flash` | Paid from your credit |
| OpenAI | `gpt-5.5` | Paid |
| Anthropic | `claude-haiku-5-5` | Paid. Some organisations don't allow calls from a browser. |
| A model on this computer | `qwen3:4b` at `http://localhost:11434/v1` | Free. No key is needed, and nothing leaves the computer. |

Provider lists change, so check the model name if a request is refused.

**Ollama.** Install it, run `ollama pull qwen3:4b`, and allow the site's address with the `OLLAMA_ORIGINS` setting. Chrome may ask whether a public site may reach your local network. A small model may choose the wrong tool now and then.

## Six real messages, checked by a script

`tools/real-model.mjs` sends six messages through the real page and checks what happens on it, not only what the model says:

1. It answers from the record.
2. It makes one card per change, and doesn't claim that anything is done.
3. It picks the smallest list that fits.
4. It finds the mistake on the example card.
5. It asks before a release, and accepts a no.
6. It asks before contacting another site, whose own check then runs there.

```
$env:COUNTERSIGN_KEY = "..."; node tools/real-model.mjs        # PowerShell
COUNTERSIGN_KEY="..." node tools/real-model.mjs                # bash
```

`COUNTERSIGN_ROUTER` and `COUNTERSIGN_MODEL` choose another provider. The report goes to `docs/checks/real-model.json` and never holds the key. Without a key the script says SKIPPED and saves nothing. `--stand-in` tests the script itself and proves nothing about models.
