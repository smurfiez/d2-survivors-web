# r/diablo2survivors refresh kit

Everything used to refresh https://www.reddit.com/r/diablo2survivors/ for the
browser port at **d2s.smurfiez.com**: graphics, copy, and the scripts that
apply and verify the live subreddit.

Spec: `docs/superpowers/specs/2026-12-29-reddit-refresh-design.md`
Plan: `docs/superpowers/plans/2026-12-29-reddit-refresh.md`

## Layout

| Path | Purpose |
|---|---|
| `out/` | Final graphics: `icon-512.png`, `icon-256.png` (upload size Reddit requires), `banner-1920x384.png`, `banner-mobile-1600x480.png`, `welcome-card-1200x630.png` |
| `src/` | HTML/CSS templates that render the graphics (`base.css` + 4 pages) |
| `assets/` | Official brand kit: app icon, OG card, extracted wordmark/D2/monogram, brand fonts |
| `render.sh` | Clears `out/`, renders all four templates with headless Chrome at exact sizes, runs `check_assets.py` |
| `lib/extract_wordmark.py` | Keys the gold wordmark, D2 and D2S monogram out of the OG card / app icon |
| `lib/check_assets.py` | Asserts exact sizes, icon circle-crop safety, banner safe-band safety |
| `copy.mjs` | All subreddit copy, verbatim from the spec |
| `lib/api.mjs`, `lib/session.mjs` | Minimal Reddit web client (session cookie + modhash, form/multipart posts) |
| `lib/plan.mjs` | Pure diff/plan helpers (settings diff, rules plan, flairs plan, welcome lookup, flair HTML parser) |
| `lib/chrome-cookies.mjs` | Refreshes `/tmp/reddit_cookie_header.txt` + `/tmp/reddit_cookies.json` from local Chrome cookies |
| `apply.mjs` | `settings`, `rules`, `flairs`, `post`, `images` (instructions) and `verify-*` |
| `verify.mjs` | Runs every verification and prints `ALL CHECKS PASSED` |
| `test/` | `node --test reddit/test/` (API client, copy validation, plan helpers) |
| `shots/` | Final logged-in Chrome screenshots (new Reddit feed + welcome post) |
| `apply-log.md` | What was applied, how, and the notable workarounds |

## Regenerate the graphics

```bash
python3 reddit/lib/extract_wordmark.py   # only needed if assets change
bash reddit/render.sh                    # renders out/*.png and runs checks
python3 reddit/lib/check_assets.py       # crop/size checks alone
```

Then `bash reddit/render.sh` renders all four templates, derives the 256×256
upload icon (`out/icon-256.png`) from the 512 render, and runs
`check_assets.py` (which asserts sizes for all five files plus icon/banner
crop safety).

`reddit/preview.html` shows all four assets in a mock subreddit header/sidebar;
open it in a browser.

## Refresh the session

The scripts use the operator's logged-in Reddit web session
(`u/AggressiveMonk`, mod). Refresh the cookie files from local Chrome:

```bash
node reddit/lib/chrome-cookies.mjs
```

Writes only to `/tmp` (`reddit_cookie_header.txt`, `reddit_cookies.json`),
both mode `0600`. It decrypts from a private (`0700`) temp copy of Chrome's
cookie DB and deletes that copy in a `finally` block. Never commit the
session files; they are not referenced by any repo file.

## Apply

```bash
node reddit/apply.mjs settings --dry-run   # preview settings diff
node reddit/apply.mjs settings             # site_admin: title, descriptions, key_color
node reddit/apply.mjs rules                # add 5 rules, remove the 2 stock ones
node reddit/apply.mjs flairs               # create 6 link flairs + enable/allow self-assign
node reddit/apply.mjs post                 # ensure News flair, mod-distinguish, pin slot 1
node reddit/apply.mjs images               # prints UI-only image instructions
node reddit/verify.mjs                     # full read-back verification
node --test reddit/test/                   # unit tests
```

All apply commands are idempotent and converge: when a rerun finds state that
already matches the spec they report no changes and make no writes; a partial
or drifted state (edited/misordered rules, wrong flair colors, extra link
flairs, wrong welcome-post flair/pin) is repaired to the spec on the next run.
`images` is instructions-only and needs no session.

Failure modes: session missing/expired, login redirects, HTTP 403 blocks,
HTTP 429 rate limits (with `Retry-After`), HTML/captcha interstitials, and
timeouts raise distinct errors; requests time out after 30 s and cookie
values never appear in errors or logs.

## What is UI-only (and why)

Reddit's mod endpoints split in two:

- **Legacy mod API (works with the web session cookie + `X-Modhash`):**
  `site_admin` (title, `public_description`, sidebar `description`,
  `key_color`, most settings), rules (`add_subreddit_rule`,
  `remove_subreddit_rule`), flairs (`flairtemplate_v2`, `flairconfig`),
  posts (`submit`, `selectflair`, `distinguish`, `set_subreddit_sticky`).
- **New "Community appearance" pipeline (browser UI only):** community icon,
  desktop banner, mobile banner, Base color, Key color, and inline images in
  text posts. The corresponding `/api/media/asset.json` endpoint returns
  `403 Forbidden` for cookie sessions, and `/api/upload_sr_img` only writes
  the legacy `icon_img` field — not the new `community_icon` /
  `banner_background_image`.

Those items were applied in the operator's real Chrome (connected via the
OpenCode browse plugin) under **Mod Tools → Look and Feel → Community
appearance**, then read back and verified by `verify.mjs`:

- **Icon** — uploaded `out/icon-256.png` (uploader requires exactly 256×256).
- **Banner** — uploaded `out/banner-1920x384.png` (shown as 14:3→5:1, served
  4000×800 by Reddit's CDN).
- **Mobile banner** — uploaded `out/banner-mobile-1600x480.png` (1600×480).
- **Base color** — `#d6a84e` (gold); generates the warm cream/gold page theme.
- **Key color** — `#a87a2c` (bronze; Join/links/Mod Tools button); New Reddit
  mirrors this into `about.json` `primary_color`.

### Color field mapping (verified live)

- Legacy `about.json.key_color` ← API `key_color` (set to `#a87a2c`).
- New UI **Key color** ← stored in `about.json.primary_color` (shows
  `#a87a2c` after setting it in the UI).
- New UI **Base color** (`#d6a84e`) is stored in the newer styles object and
  is not exposed in `about.json`; confirmed by the appearance panel value and
  the rendered theme. So `about.json.primary_color` is *not* the Base color.

### Posting

The subreddit is **Public — anyone can view and contribute** (Privacy &
Discovery → Community type; old Reddit type=public). Reddit's legacy
`restrict_posting` boolean reports `true` even in this state and was not
changed by `site_admin`; verification checks the authoritative public state
instead.

### Welcome post and its image

The pinned self-post "Welcome to r/diablo2survivors — play D2 Survivors in
your browser" was created via `/api/submit` with the spec body, then its first
line (the broken external-thumbnail markdown) was replaced in Reddit's
rich-text editor with the welcome card uploaded through Reddit's own media
pipeline (now embedded at the top as
`https://preview.redd.it/zfq90h0fjcai1.jpeg?...`). `apply.mjs post` detects
the post and re-applies flair/distinguish/sticky; it refuses to create a new
post without the image, because media upload is UI-only.

The old welcome-card JPEG is also stored as an unused stylesheet image
`welcomecard` from testing; harmless.

### Sidebar widgets (UI)

New Reddit does not render the legacy sidebar `description` markdown (it is
shown on old Reddit). Two sidebar widgets were added in Edit Widgets:

- **Button widget "Play & Links"** — Play in your browser, Setup, Wiki,
  Leaderboards, Patch notes, Discord (`https://discord.gg/uzMwkYVkZZ`).
- **Text widget "How to play"** — the short 4-line get-started steps, phone
  sync note, and the own-files requirement.

## Verification

`node reddit/verify.mjs` checks:

- Settings: title, public description, sidebar description, key_color,
  primary_color mirror, posting open (old Reddit `type=public`), and that the
  fetched icon/banner/mobile image bytes are PNGs at 256×256, 5:1 ≥1920 wide,
  and 1600×480.
- Rules: 5 rules in order with exact names and descriptions (converges by
  keeping the longest matching prefix, deleting the rest and re-adding the
  desired suffix in order).
- Flairs: 6 link-flair templates with exact texts and background colors (mod
  colors/`mod_only` mismatches are updated, extras deleted). Legacy flair HTML
  omits `mod_only`, so that property is set at creation time and noted rather
  than independently readable; if a page exposes it, verify checks it.
- Welcome post: located across all new-post pages plus the slot-1 sticky
  (`/about/sticky.json` redirect) so an old pinned post stays found; exactly
  one match, stickied, pinned to slot 1, mod-distinguished, `News` flair,
  first line is Reddit's rich-text image node `![img](<mediaId>)`, the same
  mediaId resolves to JPEG/PNG bytes at `https://i.redd.it/<mediaId>.<ext>`,
  and the body contains the required sections (rich-text save normalizes `##`
  headings to `#`). `copy.mjs` keeps the spec's `##` headings for re-creation.

A network or endpoint error in one verify section is reported as a FAIL and
the remaining sections still run.

`reddit/shots/` holds the final logged-in screenshots: new Reddit feed, the
pinned welcome post, and old Reddit (title, sidebar intro, rules).

## Cleanup after running

```bash
rm -f /tmp/reddit_cookie_header.txt /tmp/reddit_cookies.json /tmp/reddit-cookies-copy.db
rm -rf /tmp/d2s-reddit
```
