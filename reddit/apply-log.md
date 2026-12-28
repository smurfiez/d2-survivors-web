# r/diablo2survivors refresh — apply log

Date: 2026-12-29
Operator: u/AggressiveMonk (mod)

## Applied via legacy mod API (session cookie + X-Modhash)

| Item | Result |
|---|---|
| Title `D2 Survivors · Browser Port` | ok |
| Public description (copy from spec) | ok |
| Sidebar description (copy from spec) | ok |
| `key_color` `#a87a2c` | ok |
| Rules: added 5 spec rules | ok |
| Rules: removed stock "Respect others and be civil" and "No spam" | ok |
| Rules: final order 0–4 matches spec | ok |
| Post flairs: News (mod-only, `#a87a2c`), Discussion, Question, Build, Bug Report, Clip | ok via `flairtemplate_v2` |
| Post flair config: enabled + users can assign/edit | ok |
| Welcome post created as self-post with spec body | ok (`t3_1yvtczs`) |
| Welcome post: News flair, mod-distinguished, pinned slot 1 | ok |
| Cleanup: accidental probe user flair template deleted; user flair cleared | ok |

## Applied via real Chrome (Look and Feel / Edit Widgets — UI-only)

| Item | Result |
|---|---|
| Community icon: `out/icon-256.png` (uploader requires 256×256) | ok, read back 256×256 |
| Desktop banner: `out/banner-1920x384.png` (served 4000×800, 5:1) | ok |
| Mobile banner: `out/banner-mobile-1600x480.png` (1600×480) | ok |
| Base color `#d6a84e` (gold; drives the warm page theme) | ok (UI value + rendered theme) |
| Key color `#a87a2c` (Join/links/Mod Tools button; mirrored in `about.json.primary_color`) | ok |
| Welcome post inline image: uploaded `welcome-card` through the editor media pipeline → `![img](zfq90h0fjcai1)` at top of post, `i.redd.it/zfq90h0fjcai1.jpeg` = 200 JPEG | ok |
| Sidebar widget: Button "Play & Links" (Play, Setup, Wiki, Leaderboards, Patch notes, Discord) | ok |
| Sidebar widget: Text "How to play" (4-step quick start) | ok |

## Skipped / not applicable

| Item | Reason |
|---|---|
| `apply.mjs images` API upload | media/asset API returns 403 for web sessions; `upload_sr_img` only writes legacy `icon_img`. Images set in UI instead. |
| `apply.mjs settings` `restrict_posting` flag | Reddit reports legacy `restrict_posting: true` even though the community is Public ("Anyone can view and contribute", old Reddit type=public). Left as-is; verified via public state. |
| Old-Reddit header/banner styling | New Reddit banner/icon are shown on new Reddit/mobile; old Reddit shows title + sidebar intro + rules + post thumbnail. |
| Widget API (`/api/widgets`) | returns 403 for web sessions; widgets added in UI. |
| Unused stylesheet image `welcomecard` | harmless leftover from the embed test; not referenced by CSS. |

## Addendum: Framara credit and link

Added to the sidebar description and welcome post (links + credits):
[Original concept by Framara](https://framara.net/projects/D2Survivors) —
"Original concept by Framara. Original game by framara / Horchata Studio."
Sidebar applied via `apply.mjs settings`; the welcome post body was updated in
the rich-text editor (Lexical state) so the inline media node stayed intact
(listing first line remains `![img](zfq90h0fjcai1)`; detail view keeps the
signed `preview.redd.it` URL). `verifyPost` now checks both the link and the
credit phrase in the live post.

## Verification (final)

`node --test reddit/test/` → 38 pass / 0 fail.
`node reddit/verify.mjs` → ALL CHECKS PASSED (settings, images, rules, flairs,
welcome post incl. pinned slot 1).
Idempotency: every `apply.mjs` command rerun with 0 changes and 0 writes
(`settings: (none)`, `rules: 0/0`, `flairs: 0/0/0`, `post: need* false`) and
verify stayed green.

Screenshots: `shots/new-subreddit.png`, `shots/welcome-post.png`, `shots/old-reddit.png`.
