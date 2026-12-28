# r/diablo2survivors Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (or superpowers:subagent-driven-development) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give r/diablo2survivors new brand graphics, a real intro/sidebar/public description, five rewritten rules, post flairs, brand colors, open posting, and a pinned welcome post — applied live and verified.

**Architecture:** Static HTML/CSS templates rendered at exact Reddit pixel sizes from the official D2S brand kit (Python/PIL for wordmark extraction and asset checks), and Node scripts that talk to Reddit's mod endpoints using the operator's already-authenticated browser session (cookie header + modhash), with read-back verification.

**Tech Stack:** Node 26 (built-in `fetch`, `node:test`, `node:sqlite` not needed), Python 3.14 + Pillow 12 (`PIL`), headless Google Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless=new --screenshot`), Reddit web endpoints (old.reddit JSON APIs, `/api/media/asset.json`), `agent-browser` only for the final logged-in screenshot.

**Spec:** `docs/superpowers/specs/2026-12-29-reddit-refresh-design.md`

## Global Constraints

- Subreddit: `diablo2survivors`; mod account `u/AggressiveMonk`; auth comes from `/tmp/reddit_cookie_header.txt` (cookie header) — never commit, print, or copy cookie values into repo files or logs.
- All copy (title, public_description, sidebar description, welcome post title/body, 5 rules, 6 flairs, settings table, graphic composition) comes verbatim from the spec. Reference the spec by section; do not paraphrase.
- Outputs live under `reddit/` in `/Users/smurf/games/d2-survivors-web`. Do not touch existing tracked modifications (`tools/browser/**`) or unrelated untracked files. Commit only named `reddit/` files and docs by path.
- Asset sizes exact: icon 512x512, banner 1920x384, mobile banner 1600x480, welcome card 1200x630.
- Banner key content stays inside the centre 1280x384 (desktop) / horizontal centre 1000px (mobile); icon is circular-safe (monogram inside the circle crop with >= 10% margin; no rounded-square edge visible).
- Every live write is idempotent: re-running a step must not duplicate rules, flairs, posts, or widgets, and must leave the subreddit valid if a step fails partway.
- Posting opened via `restrict_posting: false`; welcome post flair `News` (mod-only), pinned slot 1, mod-distinguished, welcome card embedded via a Reddit-hosted image URL.
- Palette/fonts: abyss `#08070b`, gold `#d6a84e`, gold-hi `#fff1c4`, gold-mid `#a87a2c`, gold-lo `#5e3f12`, fire `#ff5a1f`, blood `#b3261e`, bone `#ece2cc`, stone `#1b1611`, edge `#4a3a26`; EB Garamond + Metamorphous; official wordmark from the OG card.
- Reddit form posts use `api_type=json`, `uh=<modhash>`, `r=diablo2survivors`, `sr=diablo2survivors` (where required), realistic desktop Chrome User-Agent, and >= 1.1 s spacing between mutating calls (rate-limit discipline).
- Do not change models or spawn subagents with model overrides.

## Review Focus

- **Partial apply:** a failure after images upload but before rules/flairs/post leaves a half-refreshed subreddit; a rerun must converge without duplicates and must say what is missing.
- **Rejected fields/endpoints:** Reddit may refuse `key_color` hex, image uploads, or widgets; the script must report the refusal and continue with valid settings, never silently claim success.
- **Welcome card embed:** the image URL in the self-post must be Reddit-hosted and return HTTP 200 image bytes; if media upload fails, fall back to a plain-text post without a broken image and flag it.
- **Crop safety:** icon circle crop and narrow-viewport banner crop must not cut the monogram/wordmark/URL; check pixel bounds before upload.
- **Session and limits:** expired session, captcha/HTML interstitials, or rate limiting mid-run must fail with a clear message, leave no secret in logs, and allow resume without creating a duplicate post.

---

### Task 1: Reddit session + API client

**Files:**
- Create: `reddit/lib/session.mjs`
- Create: `reddit/lib/api.mjs`
- Test: `reddit/test/api.test.mjs`

**Interfaces:**
- `session.mjs` exports `async function loadSession({ cookieFile = "/tmp/reddit_cookie_header.txt", fetchImpl = fetch } = {}) -> Promise<{ cookie: string, modhash: string, user: string }>`. Throws `Error("Reddit session expired")` when `/api/me.json` returns no `data.modhash` or non-JSON HTML.
- `api.mjs` exports `class RedditError extends Error` (with `.fields`) and `async function formPost(url, fields, { file, cookie, modhash, fetchImpl } = {}) -> Promise<any>`: when `file` is `{ field, path, filename, contentType }`, sends `multipart/form-data` with the file; otherwise `application/x-www-form-urlencoded`. Always injects `api_type=json`, `uh=modhash`, `r=diablo2survivors` unless already present. Parses JSON; throws `RedditError` on non-2xx or `.json.errors` (array of `[code, message]`). Exports `async function getJson(url, { cookie, fetchImpl }) -> Promise<any>` with `Accept: application/json`.
- Shared UA string: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36`.

- [ ] **Step 1: Write failing tests** in `reddit/test/api.test.mjs` using `node:http` mock server and `node:test`:
  - `formPost` sends `api_type=json&uh=...&r=diablo2survivors` in body and parses JSON.
  - `formPost` with `file` sends `multipart/form-data` whose body contains the file bytes and field name.
  - `formPost` throws `RedditError` with message `"SUBREDDIT_NOEXIST: ..."` when server returns `{"json": {"errors": [["SUBREDDIT_NOEXIST", "that subreddit doesn't exist", "sr"]]}}`.
  - `formPost` throws `RedditError` when server returns HTML (`<html>`) instead of JSON.
  - `loadSession` throws `Reddit session expired` on HTML response and returns `{ modhash, user, cookie }` on a valid `{"data":{"modhash":"abc","name":"AggressiveMonk"}}` response.
- [ ] **Step 2: Run tests, confirm failure (module missing)**

Run: `node --test reddit/test/api.test.mjs`
Expected: FAIL `Cannot find module '../lib/api.mjs'`

- [ ] **Step 3: Implement `reddit/lib/session.mjs` and `reddit/lib/api.mjs`** per Interfaces (use global `FormData`/`Blob`/`File` for multipart, `fetchImpl` injection for tests; strip the `/tmp` path from any error text; never log cookie).
- [ ] **Step 4: Run tests, confirm pass**

Run: `node --test reddit/test/api.test.mjs`
Expected: PASS all tests.

- [ ] **Step 5: Live read check**

Run: `node -e 'import("./reddit/lib/session.mjs").then(async m=>{const s=await m.loadSession();console.log(s.user, s.modhash.length>0, s.cookie.length>0)})'`
Expected: prints `AggressiveMonk true true` (no cookie value printed).

- [ ] **Step 6: Commit**

```bash
git add -- reddit/lib/session.mjs reddit/lib/api.mjs reddit/test/api.test.mjs
git commit -m "reddit: session loader and form API client" -- reddit/lib/session.mjs reddit/lib/api.mjs reddit/test/api.test.mjs
```

---

### Task 2: Brand assets, templates, and rendered graphics

**Files:**
- Create: `reddit/assets/icon-512.png` (copy of `extracted/desktop/dist/web/icon-512.png`)
- Create: `reddit/assets/og-card.png` (downloaded `https://d2survivors.lol/assets/og-card.png`)
- Create: `reddit/assets/fonts/eb-garamond.woff2`, `reddit/assets/fonts/metamorphous.woff2` (from `https://d2survivors.lol/assets/fonts/eb-garamond-latin-400-normal-Y34LPGEO.woff2` and `.../metamorphous-latin-400-normal-MOIPM6WX.woff2`; verify 200 and non-empty, fall back to `https://d2s.smurfiez.com/assets/fonts/` same names)
- Create: `reddit/assets/wordmark.png` (RGBA, wordmark extracted from OG card by `reddit/lib/extract_wordmark.py`)
- Create: `reddit/lib/extract_wordmark.py`, `reddit/lib/check_assets.py`
- Create: `reddit/src/base.css`, `reddit/src/icon.html`, `reddit/src/banner.html`, `reddit/src/banner-mobile.html`, `reddit/src/welcome-card.html`, `reddit/preview.html`
- Create: `reddit/out/icon-512.png`, `reddit/out/banner-1920x384.png`, `reddit/out/banner-mobile-1600x480.png`, `reddit/out/welcome-card-1200x630.png`

**Interfaces:**
- `extract_wordmark.py`: `python3 reddit/lib/extract_wordmark.py` crops the wordmark region of the OG card (start from x 260..945, y 222..345 of 1200x630; tune to tight alpha bounds) and keys gold text to alpha (`alpha = clamp((luma - 70) / 140)`), writes `reddit/assets/wordmark.png`, prints `wordmark WxH`.
- `check_assets.py`: verifies exact dimensions for all four outputs; verifies icon opaque pixels stay within the inscribed circle of radius 0.46*512 centred at (256,256) — i.e. no non-transparent/non-background artwork outside the circle radius is allowed ONLY if the design relies on the circle crop; for the new icon the full square is abyss-filled and the check is: monogram (pixels brighter than luma 90) lies inside radius 210, and all four corner pixels are dark (luma < 30). Verifies banner/mobile outputs: every pixel brighter than luma 90 outside the horizontal safe band (desktop: x < 320 or x > 1600; mobile: x < 200 or x > 1400) is at most 0.5% of that region's pixels (embers/glow allowed), and the tagline + URL are inside the band. Exit non-zero with a message on failure.
- Render command (documented in `reddit/README.md`): for each template, run Chrome headless with a temp profile:
  `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$(mktemp -d)" --window-size=W,H --screenshot="reddit/out/<name>.png" "file:///abs/path/reddit/src/<template>.html"` then check size with PIL and fail if off by more than 0 (screenshot must be exactly W x H; if Chrome adds scrollbar/chrome height, template uses `html,body{margin:0;overflow:hidden;width:Wpx;height:Hpx}`).
- HTML templates: no external network except local `file://` fonts/assets (paths relative like `../assets/...`); `banner.html` includes eyebrow `BROWSER PORT`, wordmark, tagline `Play in your browser from your own Diablo II files`, and `d2s.smurfiez.com`; `banner-mobile.html` includes wordmark, `Play in your browser`, `d2s.smurfiez.com`; `welcome-card.html` includes arch/ember motif, wordmark, `Play D2 Survivors in your browser`, `Free · Bring your own Diablo II or D2R files · Desktop, phone and tablet`, footer `d2s.smurfiez.com · r/diablo2survivors`; `icon.html` = abyss fill, double gold ring inset, cropped/scaled official D2S monogram centred (from `icon-512.png` background-size ~125% centred to crop the rounded-square border, or the string/emblem re-set only if crop is unusable).

- [ ] **Step 1: Download/copy assets and fonts, run wordmark extraction, print dimensions.** Confirm `wordmark.png` alpha bounds are tight via PIL and visually inspect with the read tool.
- [ ] **Step 2: Write `base.css` and the four templates** using the palette variables and fonts; build ember/glow/grain with CSS gradients + small deterministic dot layout (fixed positions, not random at render time).
- [ ] **Step 3: Write render script `reddit/render.sh`** that clears `reddit/out`, renders the four templates through Chrome headless, and fails on wrong output dimensions.
- [ ] **Step 4: Run render, run `check_assets.py`; visually inspect each PNG with the read tool.** Iterate templates until: wordmark crisp, text readable, icon monogram centred inside circle, no clipped text, composition matches OG card's gold-on-abyss feel.

Run: `bash reddit/render.sh && python3 reddit/lib/check_assets.py`
Expected: `ok` lines for all four assets, exit 0.

- [ ] **Step 5: Write `reddit/preview.html`** showing the four assets on a mock subreddit header/sidebar, open with `agent-browser open file:///.../reddit/preview.html`, screenshot, inspect, close tab.
- [ ] **Step 6: Commit**

```bash
git add -- reddit/src reddit/lib/extract_wordmark.py reddit/lib/check_assets.py reddit/render.sh reddit/preview.html reddit/assets/og-card.png reddit/assets/icon-512.png reddit/assets/fonts reddit/assets/wordmark.png reddit/out
git commit -m "reddit: brand-kit graphics for the subreddit refresh" -- reddit/src reddit/lib/extract_wordmark.py reddit/lib/check_assets.py reddit/render.sh reddit/preview.html reddit/assets reddit/out
```

---

### Task 3: Copy module and validation test

**Files:**
- Create: `reddit/copy.mjs`
- Test: `reddit/test/copy.test.mjs`

**Interfaces:**
- `copy.mjs` exports `export const COPY = { title, publicDescription, sidebarDescription, welcomePost: { title, body }, rules: [{ name, description }], flairs: [{ text, background, textColor, modOnly }], settings: { primaryColor: "#d6a84e", keyColor: "#a87a2c", restrictPosting: false } }` — strings copied character-for-character from the spec (`## Copy`, `## Deliverables -> Copy`). Welcome post body contains the placeholder `{{WELCOME_CARD_URL}}` as `![D2 Survivors — play in your browser]({{WELCOME_CARD_URL}})`.
- `copy.test.mjs` asserts: `publicDescription.length <= 500`; every rule `name.length <= 50` and `description.length <= 500`; 5 rules; 6 flairs; flairs include exactly one `modOnly: true` named `News`; sidebar description has the four links (`d2s.smurfiez.com/play`, `/setup`, `/wiki`, `/leaderboards`) and credits line; welcome body has heading `## How to play`, `## Links`, `## Rules, in short`; no string contains `http://` (https only), no `d2survivors.lol` in the `How to play` step 1 (must be `d2s.smurfiez.com/play`).

- [ ] **Step 1: Write `copy.test.mjs` (failing)**, run `node --test reddit/test/copy.test.mjs` → FAIL missing module.
- [ ] **Step 2: Write `reddit/copy.mjs`** with the exact spec copy; run tests → PASS.
- [ ] **Step 3: Commit**

```bash
git add -- reddit/copy.mjs reddit/test/copy.test.mjs
git commit -m "reddit: subreddit copy module and validation tests" -- reddit/copy.mjs reddit/test/copy.test.mjs
```

---

### Task 4: Apply images and community settings

**Files:**
- Create: `reddit/lib/plan.mjs` (pure diff: `describeChanges(currentAbout, COPY) -> string[]`; `classifyKeyColor(status) -> string`) + Test: `reddit/test/plan.test.mjs`
- Create: `reddit/apply.mjs` with subcommands `settings`, `images`, `verify-settings` (later tasks add `rules`, `flairs`, `post`)
- Create: `reddit/README.md` (how to refresh the session cookie from Chrome's Cookie DB via Keychain, how to run, safety notes; no secrets)

**Interfaces:**
- `apply.mjs` usage: `node reddit/apply.mjs <command> [--dry-run]`. Commands call `loadSession()`, reuse `formPost`/`getJson`, sleep 1200 ms between mutating calls, print only status lines (never cookie).
- `images`: upload each of `reddit/out/icon-512.png`, `reddit/out/banner-1920x384.png`, `reddit/out/banner-mobile-1600x480.png` first via old-reddit `POST https://old.reddit.com/api/upload_sr_img` (multipart fields: `r`, `uh`, `api_type=json`, `img_type` = `icon` | `banner` | `mobileBanner`, `name` = file base name, `file`; parse `img_src`/`img_url`), then set the uploaded URLs on the community via `POST https://old.reddit.com/api/site_admin` (`sr=diablo2survivors`, `r=diablo2survivors`, `uh`, `api_type=json`, plus the returned URLs in the fields Reddit accepts — probe which fields stick by reading `about.json` after the call: expected keys are `community_icon` URL → `icon_url`/`community_icon`; `banner_background_image` → `banner_bg_image`; `mobile_banner_image` → `mobile_banner`). If `upload_sr_img` refuses, discover the Shreddit equivalent by inspecting the live mod-tools page with agent-browser (logged-in cookies) and implement that; document the working call in `reddit/README.md`. Never leave an uploaded URL unset after a successful upload: if setting fails, report failure and exit non-zero.
- `settings`: `site_admin` with `type=SR`, `sr=diablo2survivors`, `title`/`public_description`/`description` from COPY, `restrict_posting=false`, `primary_color=#d6a84e`, `key_color=#a87a2c` (if Reddit rejects the key_color value, retry that call with empty `key_color` and print `key_color: skipped (not in Reddit palette)` — record in `reddit/apply-log.md`), plus all other current settings carried forward unchanged (`over_18=false`, `wiki_edit_karma`, `wiki_edit_age`, `submit_text=""`, `submission_type=any`, `allow_polls=true`, `allow_galleries=true`, `allow_videos=true`, `allow_images=true`, etc. — read current about.json first and pass through every writable field so nothing resets unintentionally).
- `verify-settings`: read `about.json`; assert title, public_description, description, `restrict_posting === false`, `primary_color === "#d6a84e"`, icon URL != default placeholder and not empty, banner URL present, mobile banner URL present; fetch the three image URLs and assert PNG dimensions 512x512 / 1920x384 / 1600x480 (PIL or Node parse IHDR). Print PASS/FAIL lines; exit non-zero on any FAIL.
- `plan.mjs` test asserts `describeChanges` flags title/description/restrict_posting/color diffs and returns `[]` when current equals desired; `classifyKeyColor("INVALID_COLOR")` → `"skip"`.

- [ ] **Step 1: Write failing `plan.test.mjs`** (diff + key_color classification), run `node --test reddit/test/plan.test.mjs` → FAIL; implement `reddit/lib/plan.mjs` → PASS.
- [ ] **Step 2: Implement `reddit/apply.mjs` commands `settings`, `images`, `verify-settings`** and `reddit/README.md`; run `node reddit/apply.mjs settings --dry-run` and `node reddit/apply.mjs images --dry-run` to print planned changes with no mutation.
- [ ] **Step 3: Apply settings and verify.**

Run: `node reddit/apply.mjs settings && node reddit/apply.mjs verify-settings`
Expected: PASS for all assertions.

- [ ] **Step 4: Apply images and verify.**

Run: `node reddit/apply.mjs images && node reddit/apply.mjs verify-settings`
Expected: PASS, including dimensions of fetched style images.

- [ ] **Step 5: Idempotency check:** rerun `node reddit/apply.mjs settings && node reddit/apply.mjs images` (must succeed, not break); rerun `verify-settings` → PASS.
- [ ] **Step 6: Commit**

```bash
git add -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
git commit -m "reddit: apply and verify community settings and images" -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
```

---

### Task 5: Rules and post flairs

**Files:**
- Modify: `reddit/apply.mjs` (add `rules`, `flairs`, `verify-rules`, `verify-flairs`)
- Modify: `reddit/test/plan.test.mjs` (pure `rulesPlan(current, desired)` → `{ add, delete }`; `flairsPlan(current, desired)` → `{ create, existing }` keyed by flair text)

**Interfaces:**
- `rules`: read `https://www.reddit.com/r/diablo2survivors/about/rules.json`. Delete any existing rule whose `short_name` differs from the 5 desired names (`POST https://old.reddit.com/api/delete_subreddit_rule` with `r`, `uh`, `api_type=json`, `short_name`). Then add the desired five in order via `POST https://old.reddit.com/api/add_subreddit_rule` (`r`, `uh`, `api_type=json`, `kind=all`, `short_name`, `description`, `violation_reason` = name). If `add_subreddit_rule` isn't available, use the Shreddit GraphQL mutation observed on the live rules page; document in README. Idempotent: existing rules with equal name+description are skipped, not re-added.
- `flairs`: create missing templates via `POST https://old.reddit.com/api/flairtemplate` (fields `r`, `uh`, `api_type=json`, `text`, `text_color`, `background_color`, `mod_only` = `true`/`false`, `allowable_content=any`, `css_class=`); list existing via `GET https://old.reddit.com/r/diablo2survivors/api/flairselector` or `/api/flairtemplate` (probe; document what works). Idempotent by `text`.
- `verify-rules`: fetch `about/rules.json`; assert exactly the 5 names in priority order 0..4 with matching descriptions.
- `verify-flairs`: fetch flair templates; assert 6 texts present, News is mod-only with bg `#a87a2c` / text `#fff1c4`, and the other five colors per spec.

- [ ] **Step 1: Add failing unit tests for `rulesPlan`/`flairsPlan` in `reddit/test/plan.test.mjs`** (empty current → all add; equal → no-ops; one stale rule → delete only that one); run tests → FAIL; implement in `reddit/lib/plan.mjs` → PASS.
- [ ] **Step 2: Implement `rules`, `flairs`, `verify-rules`, `verify-flairs`** in `reddit/apply.mjs`; dry-run both.
- [ ] **Step 3: Apply rules; verify.**

Run: `node reddit/apply.mjs rules && node reddit/apply.mjs verify-rules`
Expected: PASS (5 rules, stock two gone).

- [ ] **Step 4: Apply flairs; verify.**

Run: `node reddit/apply.mjs flairs && node reddit/apply.mjs verify-flairs`
Expected: PASS (6 flairs).

- [ ] **Step 5: Idempotency check:** rerun `rules` and `flairs`; re-verify → PASS; confirm no duplicate rules/flairs.
- [ ] **Step 6: Commit**

```bash
git add -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
git commit -m "reddit: apply and verify rules and post flairs" -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
```

---

### Task 6: Welcome post, card embed, flair, pin, distinguish

**Files:**
- Modify: `reddit/apply.mjs` (add `post`, `verify-post`)
- Modify: `reddit/test/plan.test.mjs` (pure `findExistingWelcome(posts, title)` → existing post or null, so reruns don't duplicate)

**Interfaces:**
- `post`:
  1. Find existing post with `title === COPY.welcomePost.title` in `https://www.reddit.com/r/diablo2survivors/new.json?limit=100` (mod posts visible via cookie); if found, reuse its id.
  2. Upload `reddit/out/welcome-card-1200x630.png` to Reddit to get a markdown-usable Reddit-hosted URL: try `/api/media/asset.json` flow (`POST https://old.reddit.com/api/media/asset.json` with `filepath`, `mimetype=image/png`, `r`, `uh` → response `args.action`, `args.fields` (list of `{name,value}`), `asset.websocket_url`; POST multipart to `args.action` with fields then file; POST JSON `{"filepath": filepath, "mimetype": "image/png"}` to `asset.websocket_url`; read `payload.redirect` / `redirect` URL). If that yields no URL, fall back to `upload_sr_img` URL; if still none, post body with the placeholder replaced by empty string and print `WELCOME CARD EMBED FAILED` (exit non-zero after posting? No — report and allow retry of `post` to edit the body later via `/api/editusertext`? Keep simple: if no image URL, do not create the post; exit non-zero). Document the working call in README.
  3. Substitute `{{WELCOME_CARD_URL}}` in `COPY.welcomePost.body`.
  4. Create self post: `POST https://old.reddit.com/api/submit` (`sr`, `kind=self`, `title`, `text`, `api_type=json`, `uh`, `r`), read `json.data.id` / `url`.
  5. Flair it `News`: look up the News template id from flair templates, apply via `POST https://old.reddit.com/api/flair` (`r`, `uh`, `api_type=json`, `link=<fullname>`, `text=News`, `text_color=fff1c4`, `background_color=a87a2c`, `css_class` = template id or blank). Probe field names against the live flair selector; verify in listing.
  6. Distinguish as mod: `POST https://old.reddit.com/api/distinguish` (`r`, `uh`, `api_type=json`, `id=<fullname>`, `how=yes`).
  7. Pin to slot 1: `POST https://old.reddit.com/api/set_subreddit_sticky` (`r`, `uh`, `api_type=json`, `id=<fullname>`, `state=true`, `num=1`).
- `verify-post`: listing contains exactly one post with the welcome title, `stickied === true`, `stickied` position first, `distinguished === "moderator"`, `link_flair_text === "News"`, `selftext` embeds an image URL matching `!\[.*\]\(https://(i\.redd\.it|preview\.redd\.it|styles\.redditmedia\.com)/` and fetching that URL returns HTTP 200 with `content-type: image/*`; if image fails to render as markdown, flag FAIL.
- Idempotent rerun: existing post found → skip creation; still re-ensure flair/distinguish/sticky.

- [ ] **Step 1: Add failing test for `findExistingWelcome`**; implement → PASS.
- [ ] **Step 2: Implement `post` and `verify-post`**; dry-run prints the target URL and planned actions.
- [ ] **Step 3: Apply post.**

Run: `node reddit/apply.mjs post && node reddit/apply.mjs verify-post`
Expected: PASS all checks.

- [ ] **Step 4: Idempotency:** rerun `post`; verify still exactly one welcome post and `verify-post` PASS.
- [ ] **Step 5: Commit**

```bash
git add -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
git commit -m "reddit: publish and pin the welcome post" -- reddit/apply.mjs reddit/lib/plan.mjs reddit/test/plan.test.mjs reddit/README.md
```

---

### Task 7: Final verification, screenshots, widget attempt, cleanup

**Files:**
- Create: `reddit/verify.mjs` (runs all `verify-*` checks in one pass; prints summary; exit non-zero on any FAIL)
- Create: `reddit/shots/old.png`, `reddit/shots/new.png` (logged-in screenshots)
- Modify: `reddit/README.md` (final usage, verification commands, how to refresh cookie, cleanup notes)

**Interfaces:**
- `verify.mjs`: runs settings/images/rules/flairs/post verification in sequence (reuse functions exported from `reddit/apply.mjs`), plus `node --test reddit/test/` must pass. Prints `ALL CHECKS PASSED` or lists failures.
- Optional widget attempt (before screenshots): try `POST https://old.reddit.com/api/widget` to add a `kind=button` links widget titled `Links` with buttons `[Play in browser](https://d2s.smurfiez.com/play/)`, `[Setup](https://d2s.smurfiez.com/setup)`, `[Wiki](https://d2s.smurfiez.com/wiki/)`, `[Leaderboards](https://d2s.smurfiez.com/leaderboards/)`, `[Patch notes](https://d2s.smurfiez.com/patch-notes/)`, `[Discord](https://discord.gg/QPdAMTSeNu)`; check `GET https://old.reddit.com/r/diablo2survivors/api/widgets` before/after; if endpoint refuses or widget not listed, skip and record `links widget: skipped` in `reddit/apply-log.md`. Idempotent (skip if a widget with `shortName=links` exists).
- Screenshots: use `agent-browser` named session `reddit-verify`, `cookies set --curl` with the cookie header (not committed), open `https://www.reddit.com/r/diablo2survivors/` and `https://old.reddit.com/r/diablo2survivors/`, screenshot into `reddit/shots/`, inspect with read tool, then `agent-browser close`.

- [ ] **Step 1: Attempt links widget; log outcome** (`reddit/apply-log.md` is gitignored or committed? Keep it untracked in `reddit/apply-log.md` and add to `.gitignore`? Simpler: write `reddit/apply-log.md` and commit — contains no secrets, only statuses).
- [ ] **Step 2: Run full verification:** `node --test reddit/test/ && node reddit/verify.mjs` → Expected: all tests pass, `ALL CHECKS PASSED`.
- [ ] **Step 3: Screenshots and visual inspection** — confirm banner, icon, sidebar text, rules, flairs and pinned welcome post render correctly on new Reddit; old Reddit shows icon/banner/sidebar/description. Fix anything broken (template/copy/apply) and re-verify.
- [ ] **Step 4: Cleanup secrets:** remove `/tmp/reddit_cookies.json`, `/tmp/reddit_cookie_header.txt`, `/tmp/reddit-cookies-copy.db`, `/tmp/d2s-reddit/` AFTER verification is final; note in README how to regenerate. Confirm `git status --short reddit/` shows only intended files and no cookie content (`grep -r "reddit_session" reddit/` returns nothing).
- [ ] **Step 5: Commit**

```bash
git add -- reddit/verify.mjs reddit/shots reddit/README.md reddit/apply-log.md
git commit -m "reddit: final verification, screenshots, and docs" -- reddit/verify.mjs reddit/shots reddit/README.md reddit/apply-log.md
```

---

## Self-review notes

- Spec coverage: every Deliverables item maps to Tasks 2–6; verification section maps to Tasks 4–7; open builder details resolved inside Tasks 2/4/5/6.
- Idempotency/partial-apply, rejected fields, embed failure, crop safety, session/limits are each covered by tests or verify commands in their owning task.
