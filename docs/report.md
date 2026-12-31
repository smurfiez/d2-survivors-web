# REPORT: player reports into GitHub Issues (HOR-510)

Players send a bug, a balance note or an idea from the game. The run's context goes with it, and it lands in GitHub Issues for triage on `smurfiez/d2-survivors-web`, labelled **bug**, **balance** or **enhancement**, with the body saying it came from the beta at /next/ when it did. The live site serves `POST /api/report` from a Cloudflare Pages Function (`functions/api/report.ts`); the Node service (`server/main.ts`) does the same for a self-hosted site. Setting either up: [deploy/report.md](../deploy/report.md).

<!-- covers:
  functions/api/report.ts
  server/main.ts
  server/report.ts
  server/tsconfig.json
  src/game/report*.ts
  desktop/report.ts
-->

The old leaderboard service's handler sits beside it in `server/`, and no server runs it: [deploy/leaderboard.md](../deploy/leaderboard.md).

## In the game

- **Where:** REPORT is a line of the Esc menu, a small link under the death and victory screens' menu, and one beside COPY DIAGNOSTICS in Options. Without D2's front end, the plain pause and game-over cards have a Report button.
- **The form** (`src/game/report.ts`, plain DOM like Transfer Save):
  - Bug / Balance / Idea.
  - One text box: any language, 4,000 characters.
  - An optional contact: `@name` for X, `u/name` for Reddit. A network typed after it as the hint shows, "(X)" or "(Reddit)", is taken off before it goes (`contactHandle`).
  - The screenshot's thumbnail, with a tick box to leave it out.
  - **What's sent**, collapsed: every line of the context, as text.
  - Send, Close (Esc). Ctrl/Cmd+Enter sends too.
- **The screenshot** is the game canvas as REPORT was pressed: the world, rendered again through Pixi's extract, before the form opens. It's WebP, or JPEG where the browser can't write WebP (Safari). Its longest side is cut to 1,280 pixels, then its quality and size lowered (down to 640 pixels) until it fits the 1 MB cap (`report.ts` `encodeShot`). Outside a run there is none.
- **The context:**
  - `platform`: web or desktop, OS, browser, language, touch, and the save: `as played`, `imported` or `edited outside the game` (HOR-2866).
  - `run`: class, difficulty and how the run began (fresh, resumed, saved hero, continued, terror), act and area, the clock, level, state. A Terror tier's run names its tier in the difficulty's place: "Terror 12", or "Terror 12 (resumed)" after CONTINUE (HOR-3311). The diagnostics' `run:` fact says "hell (terror 12)".
  - `build`: skills and passives with their levels and slots, evolutions, attribute picks, unspent points, tree picks.
  - `gear`: each worn item with its Required Level, RED where the hero is below it, and the red share; then the Charms window's charms and how many charms lie in the inventory, counting for nothing (HOR-3454: a charm in the bag does nothing).
  - `charsi`: her ranks, the endless ones past the maximum too, and imbues.
  - `diagnostics`: the COPY DIAGNOSTICS block, with its facts and the last errors and warnings, the desktop app's line included. After a frame that drew a freed texture, its `freed texture` fact says what drew it, what holds it and the calls that freed it (`freedTextures.ts`, HOR-3621, [debug.md](reference/debug.md)).

  The run, build and gear come from `src/game/reportContext.ts`.
- **No personal data:** no save file and no address. The contact is only what the player types.
- **Offline:** a send that gets no answer, a 5xx or a 429 waits in `localStorage` (`d2s:report-queue`, the last 3). It goes the next time the game opens, from the tab that plays, or when the browser comes back online. It's dropped after a week or 5 tries. A report the server refuses (4xx) isn't kept: it would be refused again. Where storage is too full for its screenshot, it waits without it.
- **Fitting the cap (HOR-7661):** each context block is cut to its cap as the payload is made (`clipContext`: the diagnostics lose their oldest log lines and keep their facts, the others their end), so a long run's report with no screenshot is about 28 KB, and 93 KB at most with the text and every block at their caps in Korean (3 bytes a character), far under the 1.4 MB cap. What can pass it is a full 1 MB screenshot beside Korean text and context, since the cap leaves 64 KB beside the screenshot. Before it's checked and sent, `fitPayload` cuts the context until the body's UTF-8 bytes fit `MAX_BODY`, never the player's text: the diagnostics' oldest log lines first (their facts and newest lines stay), then gear, charsi, build, platform and run from their ends, each down to 400 characters, and the screenshot only if that's still not enough. A cut block starts with `(cut to fit the report)`.
- **What a refusal says (HOR-7661):** the server's code (`{"error":"<code>"}`, read by `refusalCode`; the desktop app's main process passes it on as `error`) picks the line (`refusalText`). None asks for a shorter text: the form cuts the text to its cap, so `text` means nothing readable was left, and says to write a few words. Only `screenshot` or `too_large` with a screenshot asks to leave the screenshot out. Any other refusal, a code or none (a 4xx from before the service, which isn't the service's JSON), says the text isn't why and points to copying the diagnostics and opening an issue on GitHub. Every refusal goes in the diagnostics as `report refused: <status> <code or (no code)>`, so the next report or COPY DIAGNOSTICS shows what refused it. The form's own check before sending (`validateReport`) says its refusal the same way.
- **Room for the save (HOR-1254):** the queue shares the save's localStorage quota. When storage refuses the save, the queued reports' screenshots give way first, then the queue, and the save is tried again after each (`report.ts` `dropQueuedScreenshots`, `dropQueue`; `saveTrouble.ts` `makeRoomForSave`).
- **Desktop:** the page can't leave `app://` (`desktop/main.ts` stayOffline). `window.d2app.report` hands the report to the main process (`desktop/report.ts`), which posts it to `https://d2s.smurfiez.com/api/report` in a session that reaches only that URL.
- **The desktop setup's failure screen** (HOR-1569): its SEND REPORT goes the same way, through `window.d2desktop.report`, as a bug with no screenshot: the step and the error in the text, and the code, file, install shape and the files found in `diagnostics`, with the player's name taken out of every path (`desktop/setup/failure.ts` `failureReport`).
- **Sent on its own** (HOR-2547): when the setup's extraction stops in D2R's storage (a `CASC:` message with no system code, `failure.ts` `reportsOnItsOwn`), the setup sends that same report without the click, its diagnostics saying `sent: on its own`, and the screen says a report was sent without the player's name. It's remembered in the page's storage by the build and the error's first line (`ownReportKey`, without the `.idx` versions in parentheses), so a retry that stops the same way doesn't send another. Other failures (the disk, an antivirus, the app's own folder) wait for SEND REPORT.
- **Korean:** every line is in `ko.json`. The context stays English for triage: `english-only.json`, and `<pre data-no-translate>`.

## The endpoint

`server/report.ts` holds the rules. `functions/api/report.ts` is the Cloudflare Pages Function that serves `POST /api/report` on the live site; `server/main.ts` puts the same handler behind `node:http` on `127.0.0.1:8787` for self-host, with Caddy's `handle /api/report` proxying to it. It's open to the internet, so:

- **Strict fields.** A `POST` to `/api/report` only, as `application/json`. The JSON must have exactly these fields, and an unknown field is refused whole.
  - `v` is 1.
  - `kind` is bug, balance or idea.
  - `text`: 1 to 4,000 characters. Control, zero-width and bidirectional characters are taken out.
  - `contact`: `@name` or `u/name`, 30 letters, digits, `_` or `-`.
  - `build`: the build line's characters (letters, digits, `.+_-/ ·`), up to 80: a preview's at /next/ names its branch, and the issue then says it came from the beta (HOR-7661: the old 40 and no `/` refused every beta report).
  - `lang` is en or ko, and `platform` is web or desktop.
  - `context`: only its six keys, each up to 3,000 characters, the diagnostics up to 12,000.
  - `screenshot`: base64 decoding to a WebP or JPEG of at most 1 MB, judged by its own bytes.
- **Caps.** Bodies over 1.4 MB (`MAX_BODY`: a full screenshot's base64 and 64 KB) are refused by Content-Length, and while streaming once they pass it, as `413 too_large`. The game cuts its context to fit first (`fitPayload`, above). The Pages Function stops reading the request stream at `MAX_BODY` too. Caddy caps them at 1.5 MB first. Headers get 10 s and the body 20 s.
- **Sanitising.** Each piece of player text goes into the issue inside a fence of backticks longer than any run of backticks in it, so its markdown, HTML, links, images and @mentions render as plain text. The context sits in a collapsed `<details>` block whose wrapper appears once outside the fences. The title is one plain line of at most 80 characters. Values go to GitHub in the JSON body, never in a URL or query string.
- **Rate limit.** 5 reports an hour per address and 60 for everyone, over a sliding hour, counted in memory under a SHA-256 of a random salt and the address. Every post counts toward its address's 5, before its body is read; only a valid report counts toward the 60. The address itself is never kept or logged. On Pages the limiter is per isolate (best effort across the edge) and the address is `CF-Connecting-IP`, `unknown` when the header is missing. On the Node service the limiter is per process, and only from loopback (Caddy) are the headers trusted: Cloudflare's `CF-Connecting-IP` first (behind Cloudflare, X-Forwarded-For ends with Cloudflare's edge), else the last X-Forwarded-For entry (Caddy's own); otherwise the socket's address (`server/main.ts`).
- **No echo.** Every answer is a fixed `{"ok":true}` or `{"error":"<code>"}`, with `nosniff`, `no-store` and a `default-src 'none'` CSP. Nothing the client sent comes back, and no GitHub error is passed on.
- **Origins.** A browser may post only from `https://d2s.smurfiez.com`: Origin is checked, cross-site `Sec-Fetch-Site` is refused, and no CORS is answered. The desktop app's main process sends no Origin.
- **The token.** `GITHUB_REPORT_TOKEN`, from the environment only (a Pages secret on the live site, an env file on the Node service). It is used only as the Bearer Authorization header to GitHub's API and never logged or answered: logs name a stage or a status, never a message from GitHub. `GITHUB_REPORT_REPO` defaults to `smurfiez/d2-survivors-web`; `REPORT_GITHUB_API_URL` replaces GitHub's API only with a local `http://` URL for tests. `REPORT_ORIGINS` defaults to `https://d2s.smurfiez.com`.
- **Filing.** The screenshot is committed first to the `report-assets` branch under `report-assets/<yyyy-mm>/<uuid>.webp` (or `.jpg`), creating the branch from `main`'s head on first use. Then the label is ensured (`bug` `d73a4a`, `balance` `fbca04`, `enhancement` `a2eeef`; a 422 for one that already exists is fine), and the issue is created: `[Bug] first line` (or `[Balance]`, `[Idea]`), the build, platform, language and contact, the text, the context in a collapsed block, and the picture as `https://raw.githubusercontent.com/<repo>/report-assets/...`. There is no separate attachment step: GitHub's API has none. A failed upload still files the issue, saying so.

## Running it locally

```bash
npx vitest run tests/reportServer.test.ts tests/reportPages.test.ts tests/report.test.ts tests/reportQueueRoom.test.ts tests/reportSize.test.ts
npx tsc -p server
```

The tests cover the endpoint against a mocked GitHub API, the Pages Function adapter, the client, the queue giving way to the save, the body's size and the refusal lines.

To send from the dev server to a local service, against a mock GitHub API of your own on `127.0.0.1`:

```bash
GITHUB_REPORT_TOKEN=test REPORT_GITHUB_API_URL=http://127.0.0.1:9999 REPORT_ORIGINS=http://localhost:5324 node server/main.ts &
D2S_REPORT_PROXY=http://127.0.0.1:8787 npx vite --port 5324
```

`REPORT_GITHUB_API_URL` takes only a local `http://` URL. The desktop app's `D2S_REPORT_URL` likewise takes only a local `http://` URL.
