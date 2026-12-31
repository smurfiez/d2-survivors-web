# REPORT files GitHub Issues, not Linear

*2027-01-01 — intent from the operator: "the report to go to the github issues page, along with suggestions".*

## Intent and why

Players' in-game REPORT submissions (Bug, Balance, and Idea/suggestion) should land as issues on
`github.com/smurfiez/d2-survivors-web/issues` instead of Linear. The form, the run context,
screenshots, refusal messages and offline queue stay as they are from the player's side.

## Findings that shape it

- The live fork site is a static Cloudflare Pages deploy (`tools/browser/deploy/pages/deploy.sh`),
  and the old VPS Node report service is not routed behind `d2s.smurfiez.com/api/report` any more:
  a GET there answers the Pages HTML. A Pages Function in `functions/api/report.ts` gives the
  existing relative `POST /api/report` a backend again with no client change. Wrangler uploads the
  `functions/` folder when `deploy.sh` runs `wrangler pages deploy work/build/web` from the repo
  root.
- `server/report.ts` is already plain fetch + Web Crypto (no Node-only APIs), so its validation,
  sanitiser, title/body builders and rate limiter can be shared by the Pages Function and the
  existing Node service (`server/main.ts`).
- GitHub's REST API creates issues and sets labels, but has no API for binary issue attachments.
  The repo is public, so a dedicated `report-assets` branch can hold screenshots and issue bodies
  can reference their `raw.githubusercontent.com` URLs.
- Repo labels today: `bug`, `enhancement` exist; `balance` does not.

## Goals

- Bug, Balance, Idea (suggestion) reports create GitHub issues on `smurfiez/d2-survivors-web`,
  labelled `bug`, `balance`, `enhancement` respectively; preview (`/next/`) reports keep the
  existing "beta" wording in the body.
- Keep the exact client payload (`v: 1`), endpoint `/api/report`, form, screenshot capture,
  offline queue, refusal codes and diagnostics logging.
- No player GitHub account needed; the token lives only in the server-side environment
  (`GITHUB_REPORT_TOKEN` on Pages / the Node service) and never reaches logs or answers.
- Existing rate limits (5/address/hour, 60 overall) and strict upload caps stay.

## Non-goals / anti-goals

- No changes to the desktop app's bridge or to the game's report payload/queue.
- Do not carry over Linear filing or Linear config for reports.
- Never commit a token, server address or player text to logs or the repo.

## Design

### 1. Shared GitHub filing core (`server/report.ts` or a sibling)

- Replace the Linear client (`Linear`, `LINEAR_*`, GraphQL mutations) with a GitHub REST client
  over `fetch`: create issue (`POST /repos/{repo}/issues` with title, body, labels), upload
  screenshot (`PUT /repos/{repo}/contents/report-assets/<yyyy-mm>/<uuid>.<ext>?branch=report-assets`,
  creating the orphan branch from the default branch's SHA via git refs if missing), and ensure
  the `balance` label exists on first use (`POST /repos/{repo}/labels`, 422 already-exists
  ignored).
- Keep `validateReport`, `cleanText`, `fenced`, `issueTitle`, `issueBody`, `RateLimit` and the
  fixed refusal answer format. Title stays `[Bug]/[Balance]/[Idea] …`. Body is the same markdown
  (player text and context fenced, collapsed context block) with the screenshot as
  `https://raw.githubusercontent.com/{repo}/report-assets/...`; the separate attachment step goes
  (GitHub has no attachment API) and a failed upload still files the issue saying so.
- Config: `GITHUB_REPORT_TOKEN` (required), `GITHUB_REPORT_REPO` (default
  `smurfiez/d2-survivors-web`), `REPORT_GITHUB_API_URL` (tests/self-host local `http://` only, as
  `REPORT_LINEAR_URL` was), `REPORT_ORIGINS`. Errors log only stage/status, never token or
  player text.
- `issueBody` wording loses Linear-specific wording; `docs/report.md` and `deploy/report.md` are
  updated to match.

### 2. Pages Function and Node service

- `functions/api/report.ts`: Pages Function for `POST /api/report`, adapting the `Request` and
  `env` to the shared handler. Client address from `CF-Connecting-IP`. The in-memory rate limiter
  is per-isolate on Pages (best effort across the edge); the Node service keeps its
  per-process limit. Function deploys with the existing Pages deploy; operator sets the secret
  (`npx wrangler pages secret put GITHUB_REPORT_TOKEN --project-name d2s`). No deploy by me.
- `server/main.ts` / `server/report.ts` keep working as a Node service for self-host and tests,
  configured by `GITHUB_REPORT_TOKEN`/`GITHUB_REPORT_REPO`; `deploy/report.md` describes both.
- `tools/browser/deploy/pages/deploy.sh` unchanged unless `_routes.json` generation needs
  pinning (`include: ["/api/*"]`).

### 3. Player-facing copy (small)

- Where the form's refusal fallback points players to Discord, point them to the repo's GitHub
  Issues instead; FAQ's "How do I report a bug or suggest an idea?" names Esc → REPORT and the
  GitHub Issues link. All four languages (en, ko, zh, zh-TW) updated with the English change.

### 4. Tests and docs

- `tests/reportServer.test.ts` runs the handler against a mocked GitHub API (issue create, label
  ensure, screenshot branch/file upload, failures, rate limits, origins, no token echo) instead of
  mocked Linear. New tests for the Pages Function adapter (`functions/api/report.ts`).
- `tests/report.test.ts`, `reportSize.test.ts`, `reportQueueRoom.test.ts` stay green; copy tests
  updated for the new refusal hint.
- Update `docs/report.md`, `deploy/report.md`, `docs/reference/code-map.md` (new `functions/`
  file), `docs/reference/menus-and-controls.md`; run `npm run docs:affected`, `npx tsc -p server`,
  root tsc, and the focused Vitest files.

## What's left to the builder

- Exact adapter shape between the Pages Function `Request` and the shared handler, and the
  minimal helper module if `server/report.ts` is kept under `server/` (Pages bundles imports from
  the repo).
- Fine-grained token scopes (Issues + Contents read/write on the repo) for Pages secret, and
  whether `report-assets` branch protection is wanted.
