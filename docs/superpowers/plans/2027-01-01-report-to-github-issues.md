# REPORT to GitHub Issues Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended), superpowers:executing-plans, or single-agent (one implementer for all tasks, one fresh reviewer at the end) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In-game REPORT submissions (Bug, Balance, Idea/suggestion) create issues on `github.com/smurfiez/d2-survivors-web/issues` instead of Linear, served live by a Cloudflare Pages Function and still by the Node service for self-host/tests.

**Architecture:** `server/report.ts` keeps validation, sanitising, title/body building and rate limiting, and swaps its Linear client for a GitHub REST client. `functions/api/report.ts` adapts a Pages `Request`/`env` to the shared `reportHandler`; `server/main.ts` keeps the Node adapter. The client form, payload, endpoint and offline queue are unchanged.

**Tech Stack:** TypeScript, `fetch`/Web Crypto only in the handler, Cloudflare Pages Functions (Wrangler direct upload), Vitest, `node:test`-free server tests, Node 22.18+ for the optional service.

**Spec:** [`docs/superpowers/specs/2027-01-01-report-to-github-issues-design.md`](../specs/2027-01-01-report-to-github-issues-design.md)

## Global Constraints

- No player GitHub account, no client payload/path/queue change: endpoint stays `POST /api/report` relative to the site, desktop bridge unchanged.
- Never log or return `GITHUB_REPORT_TOKEN`, player text, contact, or the client address; answers stay fixed JSON (`{"ok":true}` or `{"error":"<code>"}`), with `nosniff`, `no-store`, `Content-Type: application/json; charset=utf-8`.
- Default repo `smurfiez/d2-survivors-web`; labels: `bug` → `bug` (`d73a4a`), `balance` → `balance` (`fbca04`), `idea` → `enhancement` (`a2eeef`).
- Screenshot cap 1 MB and caps/limits in `server/report.ts` unchanged; screenshots go to branch `report-assets` under `report-assets/<yyyy-mm>/<uuid>.<webp|jpg>`, embedded as `https://raw.githubusercontent.com/{repo}/report-assets/report-assets/...`.
- Do not deploy; no token is committed. Operator later sets the Pages secret and deploys.
- Leave unrelated working-tree changes (mobile-android-apk work) untouched; stage only the files each task names.
- Living docs change with code in the same commit (`docs/report.md`, `deploy/report.md`, `docs/reference/code-map.md`, `docs/reference/menus-and-controls.md`, `docs/setup/README.md` as affected).

## Review Focus

- Existing GitHub label (`422 already_exists` on label create) must not fail a report; the issue still gets created.
- `report-assets` branch creation race (`422` on ref create) must be tolerated, and a missing `main` ref must still file the issue with the screenshot-failure note (`202`, fixed log); neither may leak the token.
- Pages request without `CF-Connecting-IP` (local dev) must not crash; address falls back to `unknown`.
- GitHub 401/403 HTML/error bodies containing the token must never appear in answers or logs (fixed `502 {"error":"upstream"}`).
- Oversized streamed body through the Pages Function adapter must stop reading at `MAX_BODY` and return `413 {"error":"too_large"}`.

---

### Task 1: GitHub filing in `server/report.ts`

**Files:**
- Modify: `server/report.ts`
- Test: `tests/reportServer.test.ts`

**Interfaces:**
- Consumes: existing `validateReport`, `cleanText`, `fenced`, `issueTitle`, `RateLimit`, `ReportRequest`, `ReportResponse`, `PATH`.
- Produces:
  - `GITHUB_API = 'https://api.github.com'`
  - `GITHUB_DEFAULTS = { repo: 'smurfiez/d2-survivors-web', assetsBranch: 'report-assets' }`
  - `ReportConfig { token: string; repo: string; assetsBranch: string; apiUrl: string; origins: string[] }`
  - `readConfig(env: Record<string, string | undefined>): ReportConfig`
  - `KIND_LABELS: Record<ReportKind, { name: string; color: string }>`
  - `GitHubError extends Error`, `GitHub` class with `ensureLabel(name: string, color: string): Promise<void>`, `upload(shot: NonNullable<ValidReport['screenshot']>): Promise<string>`, `create(title: string, body: string, labels: string[]): Promise<number>`
  - `issueBody(report: ValidReport, screenshotUrl: string | null, screenshotFailed?: boolean): string` (GitHub `<details><summary>What's sent</summary>` block)
  - `reportHandler(config: ReportConfig, deps: HandlerDeps)` (same deps shape)

- [ ] **Step 1: Rewrite `tests/reportServer.test.ts` to mock GitHub and expect GitHub behavior**

Replace `mockLinear`/Linear imports with `mockGitHub(overrides)` that records `{ url, init, body }` and answers:
- `GET .../repos/smurfiez/d2-survivors-web/git/ref/heads/report-assets` → `404` until a `POST .../git/refs` is seen, then `200`;
- `GET .../git/ref/heads/main` → `{ object: { sha: 'base-sha' } }`;
- `POST .../git/refs` → `201` (override `201` for already-exists race test);
- `PUT .../contents/report-assets/...` → `201`;
- `POST .../labels` → `201` (override `422` for existing-label test);
- `POST .../issues` → `201` with `{ number: 1 }`.

Use test config `const KEY = 'ghp_SECRETSECRET0123456789'; const config = readConfig({ GITHUB_REPORT_TOKEN: KEY });`, and assert:
- Good report: status `202`, body `{"ok":true}`; `POST .../issues` JSON body has `title: "[Bug] Nature's Peace keeps growing my life"`, `labels: ['bug']`, body contains `<details>`, `<summary>What's sent</summary>`, `</details>`, `- Contact: \`@player_1\``, a raw URL matching `/^https:\/\/raw\.githubusercontent\.com\/smurfiez\/d2-survivors-web\/report-assets\/report-assets\/\d{4}-\d{2}\/[0-9a-f-]{36}\.webp$/`, and the screenshot markdown `![Screenshot](...)`; Authorization header on GitHub calls is `Bearer ${KEY}`; log is `['report: filed a bug report (web, en)']`.
- Every screenshot upload first creates the branch on a fresh mock (GET branch 404 → POST refs with `{ ref: 'refs/heads/report-assets', sha: 'base-sha' }`), a second report on the same mock does not POST refs again.
- Balance report creates label `balance` with color `fbca04` and issues with `labels: ['balance']`; Idea report creates/uses label `enhancement` (`a2eeef`) and issues with `labels: ['enhancement']`.
- Existing-label 422 (`POST .../labels` returns `422 {"message":"Validation Failed"}`) still returns `202` and creates the issue.
- Branch ref create 422 race still uploads the screenshot and creates the issue; `GET .../git/ref/heads/main` failing `500` still files the issue with "could not be uploaded" and logs `report: screenshot upload failed (HTTP 500)`.
- Beta build (`preview ...`) still says `the beta at /next/` in the body and uses only the kind label.
- Without screenshot/contact, desktop (no Origin) works: `- Contact: none`, `- Platform: desktop app`.
- Injection tests: player text still only inside a fence; `<details>`/`</details>` wrapper appears once outside fences; `issueTitle`/`cleanText`/strict-field/rate-limit/no-echo tests stay (rename variables from `linear` to `github`).
- Token tests: 401 responses whose bodies include `KEY` yield `502 {"error":"upstream"}`, logs `['report: screenshot upload failed (HTTP 401)', 'report: GitHub refused the issue (HTTP 401)']`, and neither answer nor logs contain `KEY`; logs never contain `203.0.113`, `Nature`, or `player_1`.
- Config tests: `readConfig({})` throws `GITHUB_REPORT_TOKEN is not set`; non-local `REPORT_GITHUB_API_URL: 'https://evil.example'` throws `/^REPORT_GITHUB_API_URL must be a local/`; `GITHUB_REPORT_REPO: 'not-a-repo'` throws `GITHUB_REPORT_REPO must be owner/repo`; default repo is `smurfiez/d2-survivors-web`; local `http://127.0.0.1:9999` accepted; token never in error message.

Run: `npx vitest run tests/reportServer.test.ts`
Expected: FAIL (imports/exports missing).

- [ ] **Step 2: Implement GitHub config and client in `server/report.ts`**

Remove Linear constants/class/mutations (`LINEAR_API`, `LINEAR_DEFAULTS`, `UPLOAD`, `CREATE`, `ATTACH`, `Linear`, `LinearError`). Add:

```ts
export const GITHUB_API = 'https://api.github.com';
export const GITHUB_DEFAULTS = { repo: 'smurfiez/d2-survivors-web', assetsBranch: 'report-assets' } as const;
export interface ReportConfig { token: string; repo: string; assetsBranch: string; apiUrl: string; origins: string[]; }
export function readConfig(env: Record<string, string | undefined>): ReportConfig
export const KIND_LABELS: Record<ReportKind, { name: string; color: string }> = {
  bug: { name: 'bug', color: 'd73a4a' },
  balance: { name: 'balance', color: 'fbca04' },
  idea: { name: 'enhancement', color: 'a2eeef' },
};
export class GitHubError extends Error {}
export class GitHub { ... }
```

`readConfig`: token from `GITHUB_REPORT_TOKEN`, required (`GITHUB_REPORT_TOKEN is not set`); repo from `GITHUB_REPORT_REPO` default `GITHUB_DEFAULTS.repo`, must match `/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/` else `GITHUB_REPORT_REPO must be owner/repo`; `apiUrl` from `REPORT_GITHUB_API_URL` or `GITHUB_API`, non-default must be local `http://` (`127.0.0.1`/`localhost`) else `REPORT_GITHUB_API_URL must be a local http:// URL`; origins unchanged.

`GitHub` methods call `${apiUrl}/repos/${repo}/...` with headers `Authorization: Bearer ${token}`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json` when body, `signal: AbortSignal.timeout(10_000)` (upload 15_000). Any unexpected non-ok answer throws `new GitHubError(\`HTTP ${status}\`)`; network failures propagate (`reason` returns error name).
- `ensureLabel`: `POST /labels` `{ name, color }`; 201/200 or 422 are OK; else throw.
- `upload`: ensure branch (`GET /git/ref/heads/report-assets`; on 404, `GET /git/ref/heads/main` for `object.sha`, then `POST /git/refs` `{ ref: 'refs/heads/report-assets', sha }` accepting 201 or 422); base64-encode bytes (`btoa` chunked 0x8000); path `${assetsBranch}/${yyyy}-${mm}/${crypto.randomUUID()}.${webp ? 'webp' : 'jpg'}` (month from `new Date().toISOString().slice(0, 7)`); `PUT /contents/${path}` `{ message: 'Add report screenshot', content, branch: assetsBranch }`; return `https://raw.githubusercontent.com/${repo}/${assetsBranch}/${path}`.
- `create`: `POST /issues` `{ title, body, labels }`; require `response.ok` (201); return `(await response.json()).number`.

- [ ] **Step 3: Update `issueBody`, `fenced`, and `reportHandler` for GitHub**

- `issueBody`: replace the Linear `+++ What's sent` block with:
  ```ts
  lines.push('', '<details>', '<summary>What\'s sent</summary>', '');
  for (const key of context) lines.push(`**${key}**`, '', fenced(report.context[key]!), '');
  lines.push('</details>');
  ```
  keep screenshot lines (`![Screenshot](url)`, `_The screenshot could not be uploaded._`, `_No screenshot ..._`) and all metadata lines.
- `fenced`: keep fence-length logic; drop the Linear-specific `+++` line shift (`body` is the plain text inside the fence).
- `reportHandler`: instantiate `new GitHub(config, deps.fetch)`; on valid report:
  1. optional `github.upload(report.screenshot)`; on error log `report: screenshot upload failed (${reason(error)})`, set `shotFailed = true`;
  2. `const label = KIND_LABELS[report.kind]; await github.ensureLabel(label.name, label.color); await github.create(issueTitle(report), issueBody(report, shotUrl, shotFailed), [label.name]);`
  3. log `report: filed a ${report.kind} report (${report.platform}, ${report.lang})`, return `answer(202, 'ok')`;
  catch log `report: GitHub refused the issue (${reason(error)})`, return `answer(502, 'upstream')`.
- Update comments in `server/report.ts` to GitHub wording (no Linear mentions).

- [ ] **Step 4: Run tests and type check**

Run: `npx vitest run tests/reportServer.test.ts && npx tsc -p server`
Expected: PASS, no output from tsc.

- [ ] **Step 5: Commit**

```bash
git add server/report.ts tests/reportServer.test.ts
git commit -m "file REPORT in GitHub Issues instead of Linear"
```

---

### Task 2: Pages Function for `POST /api/report`

**Files:**
- Create: `functions/api/report.ts`
- Test: `tests/reportPages.test.ts`

**Interfaces:**
- Consumes: `readConfig`, `reportHandler`, `RateLimit`, `ReportConfig`, `ReportRequest` from `../../server/report.ts`.
- Produces: `export async function onRequestPost(context: { request: Request; env: Record<string, string | undefined> }): Promise<Response>` in `functions/api/report.ts`.

- [ ] **Step 1: Write failing `tests/reportPages.test.ts`**

Import `{ onRequestPost } from '../functions/api/report.ts'`, stub global `fetch` with a GitHub mock (same endpoints as Task 1; keep a helper `mockGitHub` in the test or reuse a small local copy), and use unique `CF-Connecting-IP` values per test. Tests:
1. `POST https://d2s.smurfiez.com/api/report` with `Content-Type: application/json`, `CF-Connecting-IP: 203.0.113.7`, body `JSON.stringify(goodReport())` and `env = { GITHUB_REPORT_TOKEN: KEY }`: returns `202` body `{"ok":true}` with JSON/no-store/nosniff headers; one GitHub issue created with title `[Bug] ...` and labels `['bug']`; no `console.log` line contains `KEY` or the player's text.
2. `env = {}`: returns `500` `{"error":"internal"}`, no outbound fetch; `console.error` names `GITHUB_REPORT_TOKEN` but no value.
3. Wrong `Origin: https://evil.example`: returns `403` `{"error":"origin"}`, no GitHub call.
4. Five reports from one address (`198.51.100.42`) then a sixth returns `429` with `Retry-After: 3600` (uses the module's shared `RateLimit`).
5. Missing `CF-Connecting-IP` header still processes the report (`202`), treating the address as `unknown`.
6. A body larger than `MAX_BODY` streamed as a `ReadableStream` returns `413` `{"error":"too_large"}` without posting to GitHub.
7. Missing `Content-Type` JSON header returns `415`; GET-like/other paths cannot reach handler (only POST exported; request to `/api/report?x=1` still parses path `/api/report`).

Run: `npx vitest run tests/reportPages.test.ts`
Expected: FAIL (`functions/api/report.ts` missing).

- [ ] **Step 2: Implement `functions/api/report.ts`**

- Module-level `let limit: RateLimit | undefined;` to persist across requests in an isolate.
- `onRequestPost`: try `readConfig(env)`; on throw `console.error(\`report: ${(error as Error).message}\`)` and return `new Response('{"error":"internal"}', { status: 500, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })`.
- Build `ReportRequest` from `new URL(request.url)` and `request.headers`: `method: request.method`, `path: url.pathname`, `address: request.headers.get('cf-connecting-ip') ?? 'unknown'`, headers `contentType`, `contentLength`, `origin`, `fetchSite` (undefined when absent), body as async generator reading `request.body?.getReader()` chunks and `reader.releaseLock()` in `finally` (yield nothing when no body).
- Call `reportHandler(config, { fetch, now: Date.now, log: (line) => console.log(line), limit: (limit ??= new RateLimit()) })(req)` and return `new Response(res.body, { status: res.status, headers: res.headers })`. Export only `onRequestPost` (Pages answers other methods with 405).

- [ ] **Step 3: Run tests and type checks**

Run: `npx vitest run tests/reportPages.test.ts tests/reportServer.test.ts && npx tsc && npx tsc -p server`
Expected: PASS, no tsc output.

- [ ] **Step 4: Commit**

```bash
git add functions/api/report.ts tests/reportPages.test.ts
git commit -m "serve POST /api/report from a Pages Function"
```

---

### Task 3: Point player-facing report copy and FAQ at GitHub Issues

**Files:**
- Modify: `src/game/report.ts`
- Modify: `src/landing/faq.ts`
- Modify: `src/game/lang/ko.json`, `src/game/lang/zh.json`, `src/game/lang/zh-TW.json`
- Modify: `src/game/lang/coverage.ts`
- Test: `tests/reportSize.test.ts`

**Interfaces:**
- Consumes: `refusalText` string lookup via `tr()`; FAQ `QUESTIONS` entry `id: 'report'`.
- Produces: new English fallback line exactly `The server refused the report, and not for its text. Try again later, or copy the diagnostics and open an issue on GitHub.`

- [ ] **Step 1: Write failing assertions**

In `tests/reportSize.test.ts` near the existing refusal tests add:
```ts
test('the unknown-refusal line points at GitHub Issues, not Discord', () => {
  expect(refusalText(null, false)).toBe('The server refused the report, and not for its text. Try again later, or copy the diagnostics and open an issue on GitHub.');
});
```
Run: `npx vitest run tests/reportSize.test.ts`
Expected: FAIL (old Discord string).

- [ ] **Step 2: Change copy and translations**

- `src/game/report.ts`: update the fallback string in `refusalText` to the exact line above; update the file header comment (`server/report.ts`, which files it in GitHub Issues).
- `src/game/lang/ko.json`, `zh.json`, `zh-TW.json`: replace the old key `"The server refused the report, and not for its text. Try again later, or copy the diagnostics and send them on Discord."` with the new English key and translations:
  - ko: `서버가 제보를 거부했습니다. 글 때문은 아닙니다. 나중에 다시 시도하거나, 진단 정보를 복사해 GitHub에 이슈를 남겨 주세요.`
  - zh: `服务器拒绝了这份反馈，原因并非其文字内容。请稍后重试，或复制诊断信息并在 GitHub 上提交问题。`
  - zh-TW: `伺服器拒絕了這份回報，原因並非其文字內容。請稍後再試，或複製診斷資訊並在 GitHub 上建立問題。`
- `src/game/lang/coverage.ts`: add `GITHUB` to `KEPT` (before the closing `)$` alternation) and to `KEPT_CHINESE` (`/^(STEAM|DISCORD|GITHUB|KO|FI)$/i`).
- `src/landing/faq.ts` `report` entry:
  - en: `In the game: Esc → REPORT. Or on {link:https://github.com/smurfiez/d2-survivors-web/issues|GitHub Issues}, with a bug or an idea.`
  - ko: `게임에서 Esc → 제보. 또는 {link:https://github.com/smurfiez/d2-survivors-web/issues|GitHub}에서 이슈를 남겨 주세요.`

- [ ] **Step 3: Run copy tests**

Run: `npx vitest run tests/reportSize.test.ts tests/report.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/landingDownloads.test.ts`
Expected: PASS (if a FAQ test names Discord, update only the report entry's expectation, not other Discord entries).

- [ ] **Step 4: Commit**

```bash
git add src/game/report.ts src/landing/faq.ts src/game/lang/ko.json src/game/lang/zh.json src/game/lang/zh-TW.json src/game/lang/coverage.ts tests/reportSize.test.ts
git commit -m "point REPORT refusal and FAQ copy at GitHub Issues"
```

---

### Task 4: Update living docs and deploy guide

**Files:**
- Modify: `docs/report.md`
- Modify: `deploy/report.md`
- Modify: `docs/reference/code-map.md`
- Modify: `docs/reference/menus-and-controls.md`
- Modify: `docs/setup/README.md`
- Modify: `server/main.ts` (comment only), `deploy/d2s-report.service` if it mentions `LINEAR_API_KEY`

**Interfaces:** none.

- [ ] **Step 1: Update `docs/report.md` and `deploy/report.md`**

- `docs/report.md`: title/intro "player reports into GitHub Issues"; bullet describing form/refusal fallback now GitHub; "The endpoint" section: labels map (`bug`/`balance`/`enhancement`), screenshot uploaded to `report-assets` branch and embedded via raw URL (no attachment step), token env `GITHUB_REPORT_TOKEN`, optional `GITHUB_REPORT_REPO`/`REPORT_GITHUB_API_URL`, Pages Function `functions/api/report.ts` for the live Pages site, Node service `server/main.ts` for self-host, fixed answers, rate limits (Pages per-isolate best-effort), no token in logs; "Running it locally" commands updated to `GITHUB_REPORT_TOKEN=test REPORT_GITHUB_API_URL=http://127.0.0.1:9999 node server/main.ts` and include `tests/reportPages.test.ts`. Replace all remaining Linear references used by REPORT (appeals' Linear mention elsewhere stays).
- `deploy/report.md`: describe the Pages secret setup (`npx wrangler pages secret put GITHUB_REPORT_TOKEN --project-name d2s`; fine-grained GitHub token with Issues: read/write and Contents: read/write on `smurfiez/d2-survivors-web`); Pages deploy via `tools/browser/deploy/pages/deploy.sh` uploads `functions/`; optional Node service steps use `GITHUB_REPORT_TOKEN`; remove Linear key/`project.json` id instructions for REPORT; mention the agent/operator sets the secret and deploys (do not deploy here).
- `server/main.ts`: update header comment example from `LINEAR_API_KEY=…` to `GITHUB_REPORT_TOKEN=…`.
- Check `deploy/d2s-report.service` / `docs/setup/README.md`: replace REPORT-linear wording; leave appeal Linear config intact.

- [ ] **Step 2: Update code map and menus doc**

- `docs/reference/code-map.md`: update `server/main.ts` and `server/report.ts` rows (GitHub, Pages Function; `GITHUB_REPORT_TOKEN`), add `functions/api/report.ts` row (`[report.ts](../../functions/api/report.ts)` — Pages Function for `POST /api/report`, adapts `Request`/`env` to `reportHandler`, creates GitHub Issues), and update the `src/game/report.ts` row if it mentions Linear (it says POST /api/report; add GitHub Issues).
- `docs/reference/menus-and-controls.md` `## REPORT`: says GitHub Issues (not Linear) and names `functions/api/report.ts` beside `server/report.ts`.

- [ ] **Step 3: Run docs checks and affected docs**

Run: `npm run docs:affected` (update any listed living docs; do not edit records under `docs/audits/`, `docs/balance/`, `docs/design/`, `docs/perf/`, `docs/history/`, `docs/plans/`), then `node tools/docs.ts check`.
Expected: checks pass.

- [ ] **Step 4: Commit**

```bash
git add docs/report.md deploy/report.md docs/reference/code-map.md docs/reference/menus-and-controls.md docs/setup/README.md server/main.ts deploy/d2s-report.service
git commit -m "docs: REPORT files GitHub Issues via Pages Function"
```

---

### Task 5: Final verification

**Files:** none (only fix failures if any).

**Interfaces:** none.

- [ ] **Step 1: Run type checks and focused tests**

Run:
```bash
npx tsc
npx tsc -p server
npx vitest run tests/reportServer.test.ts tests/reportPages.test.ts tests/report.test.ts tests/reportSize.test.ts tests/reportQueueRoom.test.ts tests/reportCloses.test.ts tests/koreanCoverage.test.ts tests/chineseCoverage.test.ts tests/landingDownloads.test.ts tests/docs.test.ts
node tools/docs.ts check
```
Expected: all pass.

- [ ] **Step 2: Run full suite as CI's gate (report if it takes long)**

Run: `npx vitest run --maxWorkers 2`
Expected: all pass.

- [ ] **Step 3: Confirm no secrets and working tree scope**

Run: `git status --short`, `git diff --stat`; check no token value in tree (`GITHUB_REPORT_TOKEN` only as env var name), no unrelated files staged. Fix any leaking doc/test and amend the owning commit only if needed.
