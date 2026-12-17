# GrantTriage

**Grant Opportunity Triage & RFP Fit Scorer for small nonprofits.**
Paste a grant RFP, get explainable rule checks in milliseconds, then an evidence-backed Claude "fit brief" where every extracted fact is tied to a verbatim quote from the RFP. Then export it to your grant pipeline.

![GrantTriage screening the "Partial fit" sample RFP](docs/screenshot.png)

> Built as an end-to-end portfolio project for the Claude Corps fellowship application. React + TypeScript + Vite on Cloudflare Pages, with a Pages Function calling the Anthropic Messages API.

---

## The problem

Small nonprofits (one development manager, or an executive director doing development part-time) see far more grant opportunities than they can pursue. A single RFP takes 30–90 minutes just to read for fit: Is our geography eligible? Does our IRS status qualify? Is the award large enough to be worth the reporting burden? Is there a match requirement we can't meet? Is the deadline realistic?

Most of those questions are **hard gates** that should be answered before anyone spends time on mission alignment or drafting. Generic AI summaries do not help much: they paraphrase, they occasionally invent a deadline or a dollar amount, and a grants professional cannot trust a number they cannot trace back to the source.

**GrantTriage mirrors how an experienced development manager actually screens:**

1. **Know your own profile.** Status, service area, budget, grant-size sweet spot, and what you won't fund.
2. **Check the hard gates first.** Cheap, deterministic, explainable.
3. **Read for fit with evidence.** Every claim points to the exact RFP sentence.
4. **Hand off a checklist.** A human verifies the 3–5 things that matter before drafting starts.
5. **Log it in the pipeline.** One CSV row or one Markdown brief.

## Features

- **Zero-login, single page.** Pre-filled sample nonprofit plus three one-click sample RFPs: strong fit, partial fit, automatic disqualifier.
- **Organization Profile** saved in `localStorage`: name, IRS status, city/county/state, operating budget, mission summary, focus-area tags, min/max grant size, excluded expense types. Includes a **Reset to Sample Nonprofit** button.
- **RFP input.** Paste text or upload `.txt`/`.md`, with a 25,000-character cap and optional **manual overrides** for deadline and award cap to test the rules directly.
- **Stage 1: deterministic pre-checks** (`src/lib/rules.ts`, unit-tested). Covers expired/tight deadline, award ceiling vs. your minimum, IRS status mismatch, geography, operating-budget limits, excluded expense types, and matching funds. Each check shows **Pass / Warning / Disqualifier** with the triggering RFP sentence.
- **Stage 2: evidence-backed Claude fit brief** (`functions/api/analyze.ts`). Uses structured JSON output validated with zod: extracted rules with `source_quote`s, `fit_score` (0–100), `verdict`, alignment points, conflicts/gaps, and a 3–5 item human verification checklist.
- **Evidence check.** The server and the UI both verify every quote appears verbatim in the RFP. Any quote that does not is flagged "⚠ Not found verbatim".
- **Demo / fallback mode.** With no API key, when the per-IP demo rate limit is hit, or when Anthropic is overloaded, the app returns a clearly labeled deterministic response, so the public link never breaks.
- **Exports.** Markdown Fit Brief (`.md`), CSV pipeline row (with formula-injection protection), and Copy Summary.
- **Recent Runs.** The last 10 screenings are kept in `localStorage`, with side-by-side comparison of any two.
- **Accessible, responsive UI.** Semantic landmarks, labeled controls, keyboard-operable tag inputs, visible focus rings, `aria-live` status updates, a skip link, and a layout that works down to 360 px.

## Architecture

```
┌──────────────────────────── Browser (React + TypeScript) ─────────────────────────────┐
│                                                                                       │
│  Org Profile (localStorage) ─┐                                                        │
│                              ├─► PII Redactor ──► Stage 1 Rules ──► Rule results UI   │
│  RFP text / .txt / .md ──────┘   src/lib/redact.ts  src/lib/rules.ts  (Pass/Warn/DQ)  │
│                                        │                 │                            │
│                                        └──── redacted text + profile + Stage 1 ───┐   │
└───────────────────────────────────────────────────────────────────────────────────┼───┘
                                                                                    │ POST /api/analyze
                                                                                    ▼
┌──────────────────────── Cloudflare Pages Function: functions/api/analyze.ts ──────────┐
│  zod request validation · body/length caps · per-IP demo rate limit                  │
│        │                                                                              │
│        ├── no key / DEMO_MODE / rate-limited / API overloaded ──► Demo Mode brief      │
│        │                                                                              │
│        └──► Anthropic Messages API (env.ANTHROPIC_MODEL, default claude-sonnet-5-5)   │
│              system prompt: quote verbatim or "Not stated in text"                    │
│              output_config.format = JSON Schema (structured output)                   │
│        ◄── JSON ── zod FitBriefSchema validation ── verbatim quote check              │
└───────────────────────────────────────────────────────────────────────────────────┬───┘
                                                                                    ▼
                        Evidence-Backed Fit Brief ─► checklist ─► Markdown / CSV / Summary
```

Short form: **Browser → Stage 1 Rules + PII Redactor → Cloudflare Pages Function → Claude Messages API → Evidence-Backed Fit Brief**

### Why two stages?

| | Stage 1 (rules) | Stage 2 (Claude) |
|---|---|---|
| Runs | In the browser, instantly | Server-side, ~10–40 s |
| Cost | Free | API tokens |
| Strength | Explainable hard gates; deterministic; testable | Reads nuance, aligns mission, catches what regexes miss |
| Weakness | Keyword heuristics can misfire | Can misread, so every claim must cite a verbatim quote |

Stage 1 results are sent to Claude as *claims to confirm or correct*, not as ground truth. The UI keeps both visible so a human can spot disagreement.

## Guardrails & data privacy

- **Privacy notice** above the RFP input: no donor PII, home addresses, phone numbers or payment details.
- **Client-side redaction** (`src/lib/redact.ts`). Email addresses and U.S. phone numbers (all common formats, plus `+1` and extensions) are masked **before** text leaves the browser. The masked count is shown in the UI and in exports. Dates, dollar amounts, EINs and ZIP+4 codes are deliberately not matched.
- **Input caps.** 25,000 characters client-side (no silent truncation: the button disables and explains), plus server-side zod validation with strict objects, a byte cap, a JSON content-type requirement, and a 405 for non-POST methods.
- **No invented facts.** The system prompt (`src/lib/prompt.ts`) requires exact substrings or the literal `Not stated in text`. The RFP is wrapped as untrusted data, and the model is told not to follow instructions inside it (prompt-injection defense). After generation, every quote is machine-checked against the RFP.
- **Secrets stay server-side.** `ANTHROPIC_API_KEY` is read only in `functions/api/analyze.ts`, is never sent to the browser, and is never committed (`.dev.vars` and `.env` are git-ignored).
- **No server-side storage.** Profiles and runs live only in the user's `localStorage`.

## Project structure

```
granttriage-full-stack-application/
├── functions/api/
│   ├── analyze.ts        # POST /api/analyze: validation, rate limit, Claude call, demo fallback
│   ├── health.ts         # GET /api/health: live vs. demo mode (never exposes the key)
│   └── _shared.ts        # Env typing + helpers (underscore = not routed)
├── src/
│   ├── lib/
│   │   ├── rules.ts      # Stage 1 deterministic pre-checks
│   │   ├── redact.ts     # Email / U.S. phone masking
│   │   ├── export.ts     # Markdown, CSV row, summary formatters
│   │   ├── schema.ts     # zod schemas + JSON Schema for structured output
│   │   ├── prompt.ts     # System prompt + user message builder
│   │   ├── demo.ts       # Deterministic Demo Mode briefs
│   │   ├── evidence.ts   # Verbatim-quote verification
│   │   ├── text.ts       # Sentence splitting, date/money parsing, helpers
│   │   ├── storage.ts    # localStorage persistence
│   │   └── run.ts        # ScreeningRun type
│   ├── data/             # Sample nonprofit + 3 sample RFPs (dates relative to today)
│   ├── components/       # React UI panels
│   ├── App.tsx, main.tsx, styles.css, types.ts
├── tests/                # vitest: rules, redact, export, demo/schema/prompt
├── wrangler.toml         # Pages config (build output + non-secret vars)
├── .dev.vars.example     # Local secrets template (copy to .dev.vars)
├── .env.example          # Documents expected variables (no secrets)
└── vite.config.ts, tsconfig*.json, package.json
```

## Local setup

Requires **Node.js 20+** (22 recommended, see `.nvmrc`).

```bash
# 1. Install dependencies
npm install

# 2. Configure local secrets (leave the key blank to run in Demo Mode)
cp .dev.vars.example .dev.vars
#    then edit .dev.vars and set ANTHROPIC_API_KEY=sk-ant-...
#    (create a key at https://platform.claude.com, under API Keys)

# 3. Run the unit tests
npm test

# 4. Type-check and build the static site into dist/
npm run build

# 5. Serve the built site AND the Pages Functions together (http://localhost:8788)
npx wrangler pages dev dist
```

For hot reload while editing the UI, run `npx wrangler pages dev dist` in one terminal and `npm run dev` in another. Vite (http://localhost:5173) proxies `/api/*` to Wrangler on port 8788.

### Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | `.dev.vars` locally; **encrypted secret** in Cloudflare | none | Enables Live Claude mode. Missing → Demo Mode. |
| `ANTHROPIC_MODEL` | `wrangler.toml` `[vars]` / `.dev.vars` | `claude-sonnet-5-5` | Model for the fit brief. |
| `ANTHROPIC_EFFORT` | optional | `medium` | `output_config.effort`; set to an empty string to omit. |
| `DEMO_RATE_LIMIT_PER_HOUR` | `wrangler.toml` | `12` | Live analyses per client IP per hour (best-effort, per isolate) before Demo Mode. |
| `DEMO_MODE` | `wrangler.toml` | `false` | `true` forces Demo Mode for every request (no API spend). |

The function calls `POST https://api.anthropic.com/v1/messages` with `anthropic-version: 2026-10-21`, structured output via `output_config.format` (JSON Schema), and, for models that support it, the server-side refusal fallback (`fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta header).

## Get the code / contribute

Source: https://github.com/johnheinellc/granttriage-full-stack-application

```bash
git clone https://github.com/johnheinellc/granttriage-full-stack-application.git
cd granttriage-full-stack-application
npm install
```

In VS Code you can also use **Clone Git Repository…** on the start screen. After editing, commit and push to `main` (VS Code's Source Control panel, or `git add . && git commit -m "..." && git push`). If Cloudflare Pages is connected, every push to `main` redeploys the site.

Before pushing, confirm no secrets are staged: `git status` must **not** list `.dev.vars` or `.env`.

## Deploy to Cloudflare Pages

**Option A: Git integration (recommended; auto-deploys on every push)**

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub and select the `granttriage-full-stack-application` repository.
3. Build settings:
   - **Framework preset:** None (or Vite)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Click **Save and Deploy**. The `/functions` directory is detected automatically and deployed as Pages Functions. Because `wrangler.toml` contains `pages_build_output_dir`, its `[vars]` become the project's non-secret variables.
5. Add the API key as an **encrypted secret**, using either:
   - **Dashboard:** project → **Settings → Variables and Secrets → Add** → Type **Secret**, Name `ANTHROPIC_API_KEY`, paste the value → Save (do this for Production, and Preview if you want live previews).
   - **CLI:**
     ```bash
     npx wrangler login
     npx wrangler pages secret put ANTHROPIC_API_KEY --project-name granttriage
     ```
6. **Retry/redeploy** the latest deployment (Deployments → ⋯ → Retry deployment) so the secret takes effect.
7. Open `https://granttriage.pages.dev/api/health`. It should report `"mode":"live"`.

**Option B: Direct upload from your machine**

```bash
npx wrangler login
npm run build
npx wrangler pages project create granttriage --production-branch main
npx wrangler pages secret put ANTHROPIC_API_KEY --project-name granttriage
npx wrangler pages deploy dist --project-name granttriage
```

**Optional hardening for a public demo:** add a Cloudflare **Rate Limiting rule** on `/api/analyze` (the built-in limiter is per-isolate and best-effort), and set an Anthropic Console **spend limit** for the key.

## Testing

```bash
npm test          # vitest run (rules, redact, export, demo/schema/prompt)
npm run typecheck # app + functions
```

The suites cover each Stage 1 rule (pass, warning and disqualifier paths, overrides, false-friend phrases like "capacity building"), all three samples producing their intended Stage 1 profile, redaction formats and non-matches (dates, money, EINs, ZIP+4), Markdown/CSV/summary formatting (escaping and formula injection), schema strictness, and that **every Demo Mode quote is verbatim** in its RFP.

## Limitations & responsible-use notes

- Stage 1 is keyword-based. It will miss unusual phrasing and can misfire; it is a triage aid, and each result shows its evidence for that reason.
- Claude can misread an RFP. The verbatim-quote check catches fabricated quotes, but not a correct quote that has been misinterpreted. The human checklist exists for this.
- Redaction covers emails and U.S. phone numbers only. Names, street addresses and payment data must be removed by the user (hence the notice).
- The built-in rate limiter is per Worker isolate; use Cloudflare rate limiting for strict limits.

---

## Tester Feedback & Evaluation Notes

_Template to fill in after volunteer testing sessions. Copy the tester block once per tester._

**Test window:** `YYYY-MM-DD` – `YYYY-MM-DD`  
**Build / commit:** `________`  
**Mode tested:** ☐ Live Claude (`model: ________`) ☐ Demo Mode

### Tester profiles

| # | Role (e.g. ED, dev manager, grant writer, volunteer) | Org size / budget | Grant-writing experience | Device / browser |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

### Tasks given

1. Edit the org profile to match your organization (or keep the sample).
2. Screen each of the three sample RFPs and say whether you agree with the verdict.
3. Screen one real RFP you recently reviewed (remove PII first).
4. Work the verification checklist and export a Markdown brief or CSV row.
5. Compare two runs side by side.

### Per-tester notes

**Tester #:** ___

| Question | Response |
|---|---|
| Time to first result (min) | |
| Agreed with Stage 1 results? Which were wrong? | |
| Agreed with the Claude verdict/score? Why or why not? | |
| Any quote flagged "Not found verbatim"? Any incorrect "Not stated in text"? | |
| Any invented deadline, amount or requirement? (critical) | |
| Was the human checklist specific and useful? | |
| Would you use the export in your real pipeline? Which format? | |
| Confusing UI moments / accessibility issues | |
| Estimated minutes saved vs. manual screening | |
| One thing to change | |

### Accuracy log (real RFPs)

| RFP (funder / program) | Human verdict | GrantTriage verdict | Fit score | Stage 1 errors (FP/FN) | Quote issues | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |

### Summary metrics

- Verdict agreement with human reviewer: ___ / ___ (___ %)
- Stage 1 false disqualifiers: ___ · missed disqualifiers: ___
- Fabricated facts observed: ___ (target: 0)
- Median time to decision: ___ min (manual baseline: ___ min)
- System Usability Scale (optional): ___

### Changes made in response

| Feedback | Change | Commit |
|---|---|---|
| | | |

---

_GrantTriage is a screening aid, not a funding decision. Always verify deadlines, amounts and eligibility against the funder's official guidelines._
