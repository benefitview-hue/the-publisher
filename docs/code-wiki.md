# the-publisher — Code Wiki

A structured reference for the `the-publisher` repository: architecture, module
responsibilities, key classes and functions, dependencies, and how to run it.

---

## 1. What the project is

`the-publisher` is a small, self-contained system for running **landing-page A/B
style tests** for a retirement-planning service ("Aurevia Retirement"). It:

1. Lets an agent (Claude) author multiple landing pages, each with a different
   **hook** and **call-to-action (CTA)**.
2. Validates and builds only the pages the user has approved.
3. Serves the pages from a Cloudflare Worker and records **visits** and **CTA
   clicks** as daily totals.
4. Shows a password-protected `/stats` page that names a winning page only when
   the difference is statistically meaningful.

There is no separate web app or AI bill: the "authoring" step happens directly in
this repository, and everything else is a build script plus a single Worker.

**Design intent** (see `docs/design.md`): find out which message brings the most
booked calls, without hand-building each page. Out of scope: buying ads, sending
email, storing leads — the booking tool holds the leads.

---

## 2. High-level architecture

The system has two distinct phases with different runtimes:

- **Build time** (Node.js, `build.js`): reads Markdown pages, runs safety checks,
  and emits static HTML into `dist/` plus a machine-readable `.build/pages.json`.
- **Run time** (Cloudflare Worker, `src/worker.js`): serves the built assets,
  counts traffic, redirects CTA clicks, and renders the results page.

```mermaid
flowchart TD
    subgraph Build["Build time (Node.js)"]
        A["pages/*.md"] --> B["build.js"]
        C["site.json"] --> B
        B -->|checkPage / checkCampaigns| D["src/check.js"]
        B --> E["dist/ (HTML, assets, _headers)"]
        B --> F[".build/pages.json"]
        B --> G["src/assets/*"]
    end

    subgraph Runtime["Run time (Cloudflare Worker)"]
        H["Request"] --> I["src/worker.js fetch()"]
        I -->|/stats| J["src/stats.js statsPage()"]
        I -->|/go/:slug| K["Counter.add('click')"]
        I -->|page view| L["Counter.add('visit')"]
        J --> K
        I --> M["env.ASSETS (dist/)"]
        K --> N["Durable Object: Counter (SQLite)"]
        L --> N
    end
```

### Request lifecycle (`fetch` in `src/worker.js`)

1. Parse the URL; split the path into the first two segments.
2. Compute `isPerson` — only count GET requests whose `User-Agent` is not a known
   bot (`BOTS` regex) and which are not `prefetch`/`prerender`.
3. Route:
   - `/stats` → password-gated HTML results page.
   - `/go/:slug` → record a click and 302-redirect to the page's URL with UTM
     parameters attached.
   - anything else → serve from static assets; if it was a successful page view
     of a known slug, record a visit.

---

## 3. Directory structure

```
the-publisher/
├── build.js                 # Build pipeline: pages/*.md -> dist/
├── site.json                # Site-wide config (name, booking URL, disclosure)
├── wrangler.jsonc           # Cloudflare Worker + assets + Durable Object config
├── package.json             # Scripts and deps (test / build / preview)
├── pages/                   # One Markdown file per landing page
│   ├── before-you-sign.md
│   ├── five-years-out.md
│   └── trs-date.md
├── src/
│   ├── worker.js            # Worker entry + Counter Durable Object
│   ├── check.js             # Page & campaign validation rules
│   ├── stats.js             # Statistics + /stats HTML rendering
│   ├── _headers             # Security headers copied to dist/
│   └── assets/              # CSS, fonts, logos, favicon (copied to dist/assets)
├── tests/check.test.js      # Unit tests for check.js and stats.js
├── docs/
│   ├── design.md            # Product/design rationale
│   └── code-wiki.md         # This document
├── tasks/todo.md            # Living task list
└── .claude/skills/landing-pages/SKILL.md  # Agent authoring playbook
```

Generated during build (git-ignored): `dist/`, `.build/`, `.wrangler/`.

---

## 4. Module responsibilities

### `build.js` — build pipeline
Converts Markdown landing pages into static HTML and enforces publishing rules.

- Reads `pages/*.md` (overridable via `PAGES_DIR`), parses YAML-ish front matter.
- Selects pages to build: `status: live`, plus `draft` pages when `PREVIEW=1`.
- Runs `checkPage` per page and `checkCampaigns` across each campaign. On a
  **non-preview** build, any problem exits with code `1` (build refuses to publish).
- Wipes and recreates `dist/`, copies `src/assets/` and `src/_headers`, writes one
  `dist/<slug>/index.html` per page, plus `404.html` and `robots.txt`.
- Emits `.build/pages.json` — the minimal page metadata the Worker imports at
  bundle time (slug, campaign, hook, cta, resolved destination URL).

### `src/worker.js` — runtime edge logic
The Cloudflare Worker `fetch` handler plus the `Counter` Durable Object.

- Serves static assets through the `ASSETS` binding.
- Counts visits and clicks; never lets a failed count break a page (errors are
  caught and logged).
- Implements the `/go/:slug` redirect with UTM tagging.
- Gates `/stats` behind HTTP Basic auth derived from `STATS_PASSWORD`.

### `src/check.js` — validation rules
Pure, dependency-free validators shared by the build and the tests.

- Defines `REQUIRED` fields and a `BANNED` list of risky marketing patterns
  (guarantees, false urgency, false scarcity, fake "official notice" claims).
- `checkPage(page, site)` returns a list of human-readable problems.
- `checkCampaigns(pages)` ensures pages within one campaign have distinct hooks
  and CTAs (otherwise the comparison is meaningless).

### `src/stats.js` — analytics & results page
- `verdict(rows)` decides whether a winner can be named, using a two-proportion
  z-test at ~95% confidence (z ≥ 1.96) and a minimum visit threshold.
- `statsPage(pages, counts)` renders the `/stats` HTML grouped by campaign,
  HTML-escaping all dynamic content.

### `pages/*.md` — content
Each file is one landing page; the filename is its URL slug. Front matter holds
`status`, `campaign`, `audience`, `hook`, `subhead`, `cta`, `description`,
`sources`, optional `cta_url` / `close` / `approved`, and the Markdown body.

### `.claude/skills/landing-pages/SKILL.md` — agent playbook
The authoring workflow the agent follows: get the brief, verify facts against
official sources, write three pages per batch, test and preview, then publish only
after explicit per-page approval.

---

## 5. Key classes and functions

### `Counter` (extends `DurableObject`) — `src/worker.js`

| Member | Description |
| --- | --- |
| `constructor(ctx, env)` | Creates the SQLite table `counts(day, slug, visits, clicks)` with a composite primary key if it does not exist. |
| `add(slug, kind)` | Upserts a count for today's date. `kind === 'click'` increments `clicks`, otherwise `visits`. |
| `totals()` | Returns `{ slug: { visits, clicks } }` summed over the last 30 days. |

Storage is deliberately **daily aggregate only** — no cookies, IP addresses, or
visitor identifiers are persisted.

### `fetch(request, env, ctx)` — default export, `src/worker.js`
Root request handler. Key helper: `count(slug, kind)` schedules a counted write
via `ctx.waitUntil(...)` guarded by `isPerson` and wrapped in `.catch(...)` so a
storage failure never surfaces to the visitor.

### `allowed(request, password)` — `src/worker.js`
Decodes the Basic-auth password from the `Authorization` header and compares it
to `STATS_PASSWORD` using SHA-256 digests and `crypto.subtle.timingSafeEqual`
(constant-time comparison).

### `checkPage(page, site)` — `src/check.js`
Returns an array of problems. Checks: required fields present; slug format and
reserved names (`go`, `stats`, `assets`); hook ≤ 90 chars; CTA ≤ 32 chars; no
banned claims; no leftover `[TO DO` / `[DRAFT` markers; every source is an
`https://` link; a valid CTA destination exists (`cta_url` or `site.bookingUrl`);
a call disclosure is present when needed; an `approved` date in `YYYY-MM-DD`.

### `checkCampaigns(pages)` — `src/check.js`
Flags two pages in the same campaign that share a hook or a CTA.

### `verdict(rows)` — `src/stats.js`
Returns a sentence. Requires ≥ 2 pages, each with ≥ `MIN_VISITS` (200) visits,
and a statistically clear gap to name a winner.

### `statsPage(pages, counts)` — `src/stats.js`
Builds the results HTML, merging live page metadata with counts (defaulting to
`0`) and grouping by campaign via `Map.groupBy`.

### `parse(file)` / `html(...)` / `landing(page)` — `build.js`
- `parse` — reads and splits front matter/body, validates `status`.
- `html(title, description, main)` — the shared page shell (meta tags, fonts,
  stylesheet, footer disclaimer).
- `landing(page)` — renders one landing page: hero (logo, hook, subhead, CTA
  button, optional disclosure), Markdown body, and a closing CTA section.

---

## 6. Configuration files

| File | Purpose |
| --- | --- |
| `site.json` | `name`, `bookingUrl` (default CTA destination), `callDisclosure`, `privacyUrl`. |
| `wrangler.jsonc` | Worker entry (`src/worker.js`), build command, static `ASSETS` binding on `./dist`, SPA-ish HTML handling, and the `COUNTER` Durable Object binding + migration. |
| `package.json` | Scripts and dependencies (see below). |
| `.gitignore` | Excludes `node_modules/`, `dist/`, `.build/`, `.wrangler/`, `.dev.vars`, session logs. |

The `STATS_PASSWORD` secret is **not** in the repo — it is set in the Cloudflare
dashboard (or a local `.dev.vars`), keeping the results page private.

---

## 7. Dependency relationships

```mermaid
flowchart LR
    subgraph Build
        BJ["build.js"] --> CH["src/check.js"]
        BJ --> MARKED["marked (npm)"]
        BJ --> FS["node:fs / node:path"]
    end
    subgraph Runtime
        W["src/worker.js"] --> PC["../.build/pages.json (generated)"]
        W --> ST["src/stats.js"]
        W --> DOAPI["cloudflare:workers DurableObject"]
    end
    subgraph Tests
        T["tests/check.test.js"] --> CH
        T --> ST
    end
```

- **Runtime dependency:** `marked` (Markdown → HTML), used only at build time.
- **Dev dependency:** `wrangler` (Cloudflare CLI for dev/preview/deploy).
- **Internal dependency:** `src/worker.js` imports the generated
  `.build/pages.json`; therefore `npm run build` must run before the Worker bundler
  (Wrangler runs `npm run build` automatically via the `build.command` setting).
- `src/check.js` and `src/stats.js` are pure modules with no external imports,
  which is what makes them easy to unit-test.
- **Platform dependency:** Cloudflare Workers runtime + a SQLite-backed Durable
  Object. Node.js `>=20` is required for the build and tests (uses
  `import.meta.dirname`, `Map.groupBy`, `--test`).

---

## 8. Running the project

Prerequisite: **Node.js ≥ 20**.

```bash
npm install
```

| Command | Effect |
| --- | --- |
| `npm test` | Runs the Node built-in test runner over `tests/`. |
| `npm run preview` | `PREVIEW=1 wrangler dev` — local server showing **live + draft** pages, each with a "Preview" banner. |
| `npm run build` | `node build.js` — builds **live pages only** into `dist/`; exits non-zero if any page fails its checks. |

### First-run setup
1. Fill in `site.json`: `bookingUrl`, `callDisclosure`, and (recommended)
   `privacyUrl`.
2. In Cloudflare: **Workers & Pages → Create → Import a repository**, choose this
   repo, and name the Worker `the-publisher`.
3. Add a secret `STATS_PASSWORD` in the Worker's **Settings → Variables and
   Secrets**. Results then appear at `/stats` (any username).

### Page settings
Each file in `pages/` is one page and its filename is its address. `status` is
`draft`, `live`, or `off`. A live page needs an `approved` date. Set `cta_url` to
send a single page somewhere other than the booking link.

---

## 9. Testing

`tests/check.test.js` covers the rule engine and the statistics:

- A fully specified page passes with zero problems.
- Missing approval date, missing CTA destination, and unsafe `javascript:` CTA
  links are refused.
- A booked-call page requires a `callDisclosure`.
- Sources are required and must be `https://` links.
- Each risky claim (`Guaranteed income`, `Act now`, `Only 3 spots left`, etc.)
  produces exactly one problem.
- Reserved/odd slugs (`stats`, `My Page`) are refused.
- Pages in one campaign must have distinct hooks and CTAs.
- `verdict` refuses to name a winner without enough visits or a clear gap.

Run with `npm test`.

---

## 10. Safety & privacy properties

- **Human approval gate:** nothing goes live without an explicit, per-page "yes";
  the build fails on any unapproved or invalid live page.
- **Compliance checks:** `src/check.js` blocks promised results, false urgency,
  false scarcity, and fake official-notice/endorsement claims, and requires
  verifiable sources plus a call disclosure.
- **Privacy by design:** counts are daily totals in a Durable Object; no cookies
  or visitor details are stored; bots and prefetches are excluded.
- **Search hygiene:** pages are `noindex`, `/go/` and `/stats` are disallowed in
  `robots.txt`, so near-duplicate test pages do not compete with the main site.
- **Hardening:** `src/_headers` sets `nosniff`, `X-Frame-Options: DENY`, a strict
  Content-Security-Policy, and a conservative referrer policy; the stats page adds
  `Cache-Control: no-store` and `X-Robots-Tag: noindex`.
- **Constant-time auth:** the `/stats` password is compared with
  `crypto.subtle.timingSafeEqual`.
</content>
