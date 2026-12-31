# Design

**Why:** find out which message brings in the most booked calls, without building each page by hand.

**How it works:** brief, three drafts, checks, preview, approval, publish, count, suggest the next test. Claude does the writing in this repository, so there is no separate app or AI bill.

**Not in this version:** buying ads, sending email, storing leads. The booking tool holds the leads.

**Approaches considered**
- Pages inside the Aurevia site: simplest, but tests would mix with the news site and every test would redeploy it.
- An app with its own editor and AI key: more to build, secure and pay for before the first page is live.
- **Chosen: a small repository that builds pages for its own Cloudflare Worker.** It deploys the way Aurevia does.

**Choices made while building**
- Counts are daily totals in a Durable Object. No cookies or visitor details.
- Pages are `noindex`, so near-identical versions do not compete with Aurevia in search.
- Each page is one address. Traffic is split by which link you share, not at random, so compare pages only when they get similar traffic.
