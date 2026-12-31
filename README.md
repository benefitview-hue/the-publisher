# the-publisher

Writes landing pages with different hooks and CTAs, publishes the ones you approve, and shows which gets the most clicks.

Ask Claude in this repository, for example: *"Make three pages for Dallas teachers retiring this summer."*

## Before the first page goes live
1. Fill in `site.json`:
   - `bookingUrl`: your booking link
   - `callDisclosure`: who is on the call, their licence, and what they may offer to sell
   - `privacyUrl`: your privacy page (optional here, but most ad platforms require one)
2. In Cloudflare, go to **Workers & Pages > Create > Import a repository** and pick this one. Name the Worker `the-publisher`.
3. In the Worker's **Settings > Variables and Secrets**, add a secret called `STATS_PASSWORD`. Results are then at `/stats` (any user name).

## Page settings
Each file in `pages/` is one page, and the file name is its address. `status` is `draft`, `live` or `off`. A live page needs an `approved` date. Set `cta_url` to send one page somewhere other than your booking link.

## Commands
- `npm install`, then `npm run preview` to see all pages, drafts included
- `npm test`
- `npm run build` to build live pages only
