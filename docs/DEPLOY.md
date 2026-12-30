# Deployment

Published on 30 December 2026: [main site](https://countersign-17m.pages.dev/) and [Second Reader](https://countersign-second-reader.pages.dev/). The official checker passed scripted-only on both sites and the partner checker passed; see [main](checks/live-main.txt), [partner](checks/live-partner.txt) and [cross-origin](checks/live-cross-origin.txt). No real-model request or human study was run. 

`site/` and `partner-site/` are static folders. There's no build step, no server code and no database, so free plans are enough.

Put them on **two different origins**. The page asks before it contacts a partner on another origin, and the partner's check then runs on its own address. That is worth showing. Two repositories under one GitHub Pages account share an origin, so neither would happen.

## Free route A: Cloudflare Pages, by hand

You need a Cloudflare account on the free plan. If any page asks for a card, stop there and use route B. Read the terms yourself before you accept them.

1. In the dashboard, open **Workers & Pages**, create a **Pages** project and choose to upload files directly.
2. Upload the folder `partner-site`. Note its address, such as `https://second-reader-xyz.pages.dev`.
3. On your computer, link the main site to it:

   ```
   node tools/prepare.mjs --partner https://second-reader-xyz.pages.dev/second_reader
   ```

   This writes the address into `site/links.json` and `site/agent-manifest.json`. `--partner none` removes it.
4. Create a second Pages project and upload the folder `site`.

Menu names change now and then. Look for the option that takes a folder without a repository.

## Free route B: Netlify, by hand

You need a Netlify account on the free plan, with the same care. Netlify also takes a dragged folder. Add two sites, one for each folder, in the same order as above. It reads `_headers` too.

## Check the published site

From a copy of the [official repository](https://github.com/cognizant-ai-labs/agentic-web):

```
node conformance/check_site.mjs https://your-site.example/
node skills/agentify-website/scripts/check_partner.mjs https://your-reader.example/second_reader --origin https://your-site.example
```

With `CONFORMANCE_OTARI_API_KEY` set, the first also sends one real request to Otari. That may cost a little.

Then open the site in a private window:

- [ ] Approve the example card. The word check objects. Go back, and send it back.
- [ ] Do one practice round and open Your record.
- [ ] Ask for *Give Monday bean chilli, without nuts.* The card is high risk, and Approve stays shut until every line is ticked.
- [ ] Open Trial. It shows no results. A visitor's log stays in their own browser.
- [ ] Press **Ask an agent on another site**. The question names the partner's address. Its answer appears on the card, and Under the hood says that it *ran its own compare_texts*.
- [ ] Open the site on a phone.

Submit the **main site's** address. Keep both sites up and free until judging ends on 18 January 2027. To film the published sites, set `COUNTERSIGN_SITE` and `COUNTERSIGN_PARTNER` before running `tools/film.mjs`.

After changing anything in `site/runtime/` or `site/lib/compare.js`, run `node tools/prepare.mjs`. It copies the shared code to the partner site.

## Headers

Both folders have a `_headers` file, which Cloudflare Pages and Netlify read. On another host, set these yourself:

| Files | Header |
| --- | --- |
| The JSON files at the top of each site, and `site/kit/` | `Access-Control-Allow-Origin: *` |
| The main site's pages, and the partner's `/` and `/index.html` | `Content-Security-Policy: frame-ancestors 'none'` |
| Everything | `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` |

**Don't put the framing rule on the partner's `action-bridge.html`.** Other sites load that page in a hidden frame. The rest of the security policy is in the pages themselves.

The site must use HTTPS. The page stores a visitor's key in their own browser, so give the site an origin of its own. Another site on the same origin could read that storage.
