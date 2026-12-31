---
name: landing-pages
description: Use when asked to create, test, publish, change, pause or report on landing pages, hooks or CTAs in this repository.
---

# Landing pages

## Make a batch
1. Get the brief: audience, offer, and the one action a visitor should take. Ask only for what is missing.
2. Check every fact against an official source. Put the links in `sources`. If you cannot confirm a fact, leave it out.
3. Write three pages in `pages/`, using an existing page as the pattern. Same `campaign`, `status: draft`, and a different angle, hook and CTA in each:
   - a belief that may be wrong
   - a useful list or question
   - a direct offer to the right person
4. Run `npm test` and `npm run preview`. Look at each page at 390 and 1280 pixels wide.
5. Send screenshots to the user, with the hook, the CTA and the idea each page tests.

## Rules for the copy
- The page must deliver what the hook promises.
- Plain English, short sentences, one action per page.
- No promised results, false urgency, invented testimonials or numbers, or anything that looks like an official notice. `src/check.js` catches common cases, not all of them. Never loosen a check to get a page through.
- Never write `callDisclosure` yourself. The user must supply who is on the call and what they may sell.

## Publish
Only when the user has approved that page by name, in this conversation:
1. Set `status: live` and `approved:` to today's date.
2. Run `npm test` and `npm run build`. The build refuses a page that is not ready.
3. Open a pull request. The user merges it, and Cloudflare deploys `main`.
4. Open the live page and follow its CTA once.

If the copy of a live page changes, get approval again and update `approved`. To take a page down, set `status: off`.

## Report
Results are at `/stats`, behind a password only the user has. Ask them for the numbers; never ask for the password. Do not call a winner before the page does. Then suggest one new hook to try against the leader.
