# r/diablo2survivors refresh — design

Date: 2026-12-29
Status: proposed, awaiting approval
Community: https://www.reddit.com/r/diablo2survivors/ (mod: u/AggressiveMonk)

## Intent and why

r/diablo2survivors is the subreddit for the **browser port** of D2 Survivors
hosted at **d2s.smurfiez.com**. The community is two days old (created
2026-12-27, 1 subscriber) and still carries Reddit's stock appearance and
description:

- Icon: default game-controller placeholder.
- Banner / mobile banner: default dark checker placeholder.
- Public description and sidebar description: bare `https://d2survivors.lol`.
- Rules: the two stock rules ("Respect others and be civil", "No spam").
- Posting restricted (`restrict_posting: true`), no post flairs, no posts.
- Accent color: Reddit default purple `#5B3FFF`.

The goal is a community that explains the browser port on first sight, points
people at the right place to play and get help, and sets basic house rules
before the first wave of posts arrives.

## Goals

1. Replace the placeholder icon, desktop banner and mobile banner with
   graphics built from the game's official brand kit (gold-on-abyss palette,
   D2S mark, title-screen / OG-card wordmark).
2. Add a welcome card image and a pinned welcome post introducing the browser
   port, what you need, how to play on desktop and on phones/tablets, links,
   and rules.
3. Replace the one-line description with a real public description and sidebar
   intro (what it is, how to play, what you need, links, credits).
4. Replace the stock rules with five rules that match this community.
5. Add post flairs, set the community accent color to brand gold, and open
   posting to everyone.

## Non-goals

- No changes to the upstream game at d2survivors.lol or the fork code.
- No subreddit CSS stylesheet or old-Reddit theme hacking.
- No Automod config, chat channels, or subreddit wiki pages.
- No user flairs in this pass.
- No claim of affiliation with Blizzard Entertainment or the original
  developer (Horchata Studio / framara).

## Constraints

- Icon is displayed cropped to a circle; artwork must be circular-safe (no
  rounded-square border showing inside the circle).
- Reddit desktop banner is 1920x384 (5:1) and gets cropped at the sides on
  narrower viewports; key content stays in the centre 1280x384.
- Mobile banner is 1600x480.
- `key_color` only accepts Reddit's allowed palette; `primary_color` is free
  hex. If `#a87a2c` is rejected as key_color, leave it empty rather than pick
  an off-brand color.
- The welcome post must be a self-post; the welcome card is embedded at the
  top via a Reddit-hosted image URL (upload flow), not a third-party host.
- Never publish game files, extracted data, or the mod's session credentials.
- Writes go through the already-authenticated mod session; every change is
  read back and verified before being reported as done.

## Approaches

**Chosen: HTML/CSS compositions from the official brand kit + Reddit API.**

- Graphics: HTML/CSS templates rendered headlessly at exact pixel sizes, using
  the official D2S icon (`extracted/desktop/dist/web/icon-512.png`), the OG
  card wordmark/arch (`https://d2survivors.lol/assets/og-card.png`), brand
  fonts (EB Garamond, Metamorphous — served by the site) and the site palette.
- Applying: Reddit endpoints called with the mod session cookie + modhash:
  `site_admin`, `upload_sr_img` (or Shreddit equivalent), rules endpoints,
  flair template, submit + sticky + flair, and widget endpoints where they
  still work. Fallback if an old endpoint refuses: the equivalent Shreddit
  GraphQL mutation; fallback if that fails too: browser automation through the
  same session, or hand the file over.
- Verifying: re-fetch `about.json`, `rules.json`, listing JSON, and the
  uploaded image URLs; screenshot the subreddit as logged-in user.

**Rejected: image-generation model for the graphics.** It cannot reproduce the
wordmark or exact palette; the operator chose the official brand kit.

**Rejected: browser-driving the new Reddit UI for all changes.** Slower,
brittle around upload widgets; kept only as fallback.

**Rejected: files-only delivery.** The operator wants the subreddit actually
updated.

## Fixed decisions (from the operator)

- Scope: full refresh (graphics, intro, rules, flairs, colors, posting).
- Audience: the fork at d2s.smurfiez.com — not the desktop upstream.
- Art direction: official brand kit (D2S mark, wordmark, gold-on-abyss).
- Method: API + HTML/CSS (recommended option).

## Brand reference

- Palette: abyss `#08070b`, stone `#1b1611`, stone-hi `#2a2119`,
  bone `#ece2cc`, dim `#a2937a`, edge `#4a3a26`, gold-hi `#fff1c4`,
  gold `#d6a84e`, gold-mid `#a87a2c`, gold-lo `#5e3f12`, fire `#ff5a1f`,
  blood `#b3261e`.
- Fonts: EB Garamond (body/serif), Metamorphous (display); wordmark from the
  official OG card.
- Motifs from the OG card: pointed arch portal with double gold outline,
  bottom-up ember glow, scattered ember dots, grain/mottle texture.

## Deliverables

### Graphics (saved under `reddit/` in this repo)

| File | Size | Use |
|---|---|---|
| `reddit/icon-512.png` | 512x512 | Community icon |
| `reddit/banner-1920x384.png` | 1920x384 | Desktop banner |
| `reddit/banner-mobile-1600x480.png` | 1600x480 | Mobile banner |
| `reddit/welcome-card-1200x630.png` | 1200x630 | Top image of pinned welcome post |

Composition:

- **Icon**: circular-safe badge. Abyss fill, thin double gold ring inset,
  official D2S monogram centred and scaled to sit inside the circle crop with
  ~10% margin; no rounded-square edge visible.
- **Desktop banner**: abyss background with bottom-centre ember glow, subtle
  arch portal line art echoing the OG card, embers. Centred within the safe
  1280px: official gold wordmark (`D2 SURVIVORS`), eyebrow `BROWSER PORT`,
  tagline `Play in your browser from your own Diablo II files`, and
  `d2s.smurfiez.com`.
- **Mobile banner**: same language, sized for 1600x480 — wordmark, `Play in
  your browser`, `d2s.smurfiez.com`; no eyebrow or long tagline.
- **Welcome card**: OG-card-family layout — pointed arch, ember glow, wordmark,
  tagline `Play D2 Survivors in your browser`, subline `Free · Bring your own
  Diablo II or D2R files · Desktop, phone and tablet`, footer
  `d2s.smurfiez.com · r/diablo2survivors`.

Source templates and render script live alongside in `reddit/` so the art can
be regenerated. A local `reddit/preview.html` shows all four at scale.

### Copy

#### Community title

`D2 Survivors · Browser Port`

#### Public description (shown in search, cards, mobile header)

> Fan-made browser port of D2 Survivors. Play from your own Diablo II or D2R
> files on desktop, phone or tablet — no install. Free, unofficial, not
> affiliated with Blizzard. d2s.smurfiez.com

#### Sidebar description (community description)

```markdown
**D2 Survivors, in your browser.** A fan-made web port of [D2 Survivors](https://d2survivors.lol) — the free survivors-ARPG built on Diablo II 1.14/LoD and D2: Resurrected art, sound and rules. Eight classes, five acts of 6-minute runs, auto-casting skills and move-only controls, played from your own game files on desktop or phone.

### Play
1. Open **[d2s.smurfiez.com/play](https://d2s.smurfiez.com/play/)** in a desktop browser.
2. Choose **GAME FILES** → pick your Diablo II: Lord of Destruction (1.14) folder or your D2: Resurrected data folder. Your files are read and extracted in the browser only — nothing is uploaded.
3. Play offline right away, or sign in for online play: cloud saves and verified leaderboard runs.

**On a phone or tablet:** open **PLAY ON MOBILE** on the title menu and scan the QR code from your desktop (same Wi-Fi), or export the asset pack as a `.zip` and import it on the device. Then use Add to Home Screen to play fullscreen.

**You need your own copy of Diablo II: LoD (1.14) or Diablo II: Resurrected.** This port ships no game files and the server stores none.

### Links
- [Play in your browser](https://d2s.smurfiez.com/play/) · [Setup](https://d2s.smurfiez.com/setup)
- [Wiki](https://d2s.smurfiez.com/wiki/) · [Leaderboards](https://d2s.smurfiez.com/leaderboards/) · [Patch notes](https://d2s.smurfiez.com/patch-notes/)
- [Upstream D2 Survivors](https://d2survivors.lol) · [Discord](https://discord.gg/QPdAMTSeNu)

### Credits
Original game by framara / Horchata Studio. Browser port by smurfiez. Unofficial fan project — not affiliated with or endorsed by Blizzard Entertainment. Diablo is a trademark of Blizzard Entertainment, Inc.
```

#### Pinned welcome post

Title: `Welcome to r/diablo2survivors — play D2 Survivors in your browser`

Flair: `News` (mod-only), pinned to slot 1, mod-distinguished.

Body:

```markdown
![D2 Survivors — play in your browser](WELCOME_CARD_URL)

**Welcome.** This is the community for the **D2 Survivors browser port** — a fan-made web version of [D2 Survivors](https://d2survivors.lol) that runs entirely in your browser on desktop, phone and tablet.

## What it is
- D2 Survivors is a free, unofficial survivors-ARPG built on Diablo II 1.14/LoD and D2: Resurrected art, sound, monsters, items and rules: 8 classes, five 6-minute acts, auto-casting skills, move-only controls, Nightmare/Hell, Terror tiers, The Siege, Ubers and Hardcore.
- The browser port runs the game client in your browser — no desktop app, no install. Your game files are extracted in the browser, offline play works without an account, and optional online play adds cloud saves and leaderboard runs verified by client-side replay.
- No game files live on the site or the server. Everything you extract stays on your device.

## What you need
- Your own copy of **Diablo II: Lord of Destruction (1.14)** or **Diablo II: Resurrected**.
- A desktop browser — Chromium-based recommended (Chrome, Edge, Brave); Safari and Firefox are best-effort.
- For phone/tablet play: a desktop with the files already extracted, both devices on the same Wi-Fi.

## How to play
1. Go to **[d2s.smurfiez.com/play](https://d2s.smurfiez.com/play/)**.
2. Open **GAME FILES** and pick your Diablo II 1.14 folder or D2R data folder. Extraction runs locally in the browser and takes a little while.
3. Play **offline** right away, or sign in for **online** play (cloud saves, verified leaderboard runs).
4. On a phone or tablet: open **PLAY ON MOBILE** on the title menu, scan the QR from your desktop on the same Wi-Fi (or export/import the `.zip`), then **Add to Home Screen** for fullscreen, offline play.

## Links
- Play: https://d2s.smurfiez.com/play/
- Setup: https://d2s.smurfiez.com/setup
- Wiki: https://d2s.smurfiez.com/wiki/
- Leaderboards: https://d2s.smurfiez.com/leaderboards/
- Patch notes: https://d2s.smurfiez.com/patch-notes/
- Upstream game: https://d2survivors.lol
- Discord: https://discord.gg/QPdAMTSeNu

## Rules, in short
1. Be civil.
2. Keep posts about D2 Survivors and this port.
3. No game files, cracks or keys — never post or ask for them.
4. No cheating on the leaderboard.
5. No spam or hard self-promotion.

Full rules are in the sidebar. Share your builds, clips, questions, bug reports and feedback — that's what this place is for.

*Fan project. Original game by framara / Horchata Studio; browser port by smurfiez. Not affiliated with or endorsed by Blizzard Entertainment. Diablo is a trademark of Blizzard Entertainment, Inc.*
```

#### Rules (replace both stock rules)

| # | Name | Description |
|---|---|---|
| 1 | Be civil | Treat everyone with respect. No harassment, hate speech, slurs, or personal attacks. Disagree about builds and balance without making it personal. |
| 2 | Keep it about D2 Survivors and this port | Posts should be about D2 Survivors, the browser port, builds, runs, clips, guides, bugs, or feedback. Off-topic posts and low-effort spam get removed. |
| 3 | No game files, keys, or piracy | Don't post, link, or ask for Diablo II or D2R game files, CD keys, cracks, or extracted data. The port reads your own files locally and ships none. |
| 4 | No cheating on the ladder | Don't share or promote cheats, memory or save editors, or replay spoofing for online play. Offline tinkering and bug reports are fine. |
| 5 | No spam or hard self-promotion | No ads, referral links, or reposted content. Sharing your own clips, guides, streams, or tools is fine when it's relevant and you stick around to talk. |

#### Post flairs

| Text | Background | Text color | Posting |
|---|---|---|---|
| News | `#a87a2c` | `#fff1c4` | mod only |
| Discussion | `#4a3a26` | `#ece2cc` | everyone |
| Question | `#5e3f12` | `#fff1c4` | everyone |
| Build | `#3e4a24` | `#ece2cc` | everyone |
| Bug Report | `#b3261e` | `#fff1c4` | everyone |
| Clip | `#2a2119` | `#d6a84e` | everyone |

#### Community settings

| Setting | Current | New |
|---|---|---|
| Title | `diablo2survivors` | `D2 Survivors · Browser Port` |
| Public description | `https://d2survivors.lol` | copy above |
| Sidebar description | `https://d2survivors.lol` | copy above |
| Icon | Reddit default | `reddit/icon-512.png` |
| Desktop banner | Reddit default checker | `reddit/banner-1920x384.png` |
| Mobile banner | Reddit default checker | `reddit/banner-mobile-1600x480.png` |
| Primary color | `#5B3FFF` | `#d6a84e` |
| Key color | empty | `#a87a2c` if accepted, else empty |
| Restrict posting | true | false |
| Rules | 2 stock | 5 above |
| Post flairs | none | 6 above |
| Sidebar links widget | none | buttons: Play in browser, Setup, Wiki, Leaderboards, Patch notes, Discord (skipped if widget API is unavailable; links remain in sidebar description) |

## Verification

1. `about.json` shows the new title, descriptions, colors, `restrict_posting:
   false`, non-default icon/banner/mobile URLs.
2. `rules.json` lists exactly the five new rules in order.
3. Flairs endpoint lists the six templates with the specified colors/mod-only.
4. Welcome post exists as a self-post, has the `News` flair, `stickied: true`
   at position 1, and its markdown image URL resolves to the welcome card.
5. Fetch each uploaded style image URL and confirm bytes decode to the expected
   dimensions.
6. Logged-in screenshot of the subreddit (old and new layout) for a final look.

## Open builder details

- Exact keying/crop used to lift the gold wordmark off the OG card, or whether
  to re-set it in the brand serif if keying looks rough.
- Which upload endpoint Reddit accepts for icon/banner/mobile banner under the
  current session, and the exact `site_admin` field names for each image.
- Welcome card embed URL: Reddit media upload vs uploaded style image URL.
- Whether `#a87a2c` is accepted as `key_color`.
- Whether sidebar link widgets still apply to the current Reddit layout.
