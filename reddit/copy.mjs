// Subreddit copy, verbatim from
// docs/superpowers/specs/2026-12-29-reddit-refresh-design.md (section "Copy").
export const COPY = {
  title: "D2 Survivors · Browser Port",

  publicDescription:
    "Fan-made browser port of D2 Survivors. Play from your own Diablo II or D2R files on desktop, phone or tablet — no install. Free, unofficial, not affiliated with Blizzard. d2s.smurfiez.com",

  sidebarDescription: [
    "**D2 Survivors, in your browser.** A fan-made web port of [D2 Survivors](https://d2survivors.lol) — the free survivors-ARPG built on Diablo II 1.14/LoD and D2: Resurrected art, sound and rules. Eight classes, five acts of 6-minute runs, auto-casting skills and move-only controls, played from your own game files on desktop or phone.",
    "",
    "### Play",
    "1. Open **[d2s.smurfiez.com/play](https://d2s.smurfiez.com/play/)** in a desktop browser.",
    "2. Choose **GAME FILES** → pick your Diablo II: Lord of Destruction (1.14) folder or your D2: Resurrected data folder. Your files are read and extracted in the browser only — nothing is uploaded.",
    "3. Play offline right away, or sign in for online play: cloud saves and verified leaderboard runs.",
    "",
    "**On a phone or tablet:** open **PLAY ON MOBILE** on the title menu and scan the QR code from your desktop (same Wi-Fi), or export the asset pack as a `.zip` and import it on the device. Then use Add to Home Screen to play fullscreen.",
    "",
    "**You need your own copy of Diablo II: LoD (1.14) or Diablo II: Resurrected.** This port ships no game files and the server stores none.",
    "",
    "### Links",
    "- [Play in your browser](https://d2s.smurfiez.com/play/) · [Setup](https://d2s.smurfiez.com/setup)",
    "- [Wiki](https://d2s.smurfiez.com/wiki/) · [Leaderboards](https://d2s.smurfiez.com/leaderboards/) · [Patch notes](https://d2s.smurfiez.com/patch-notes/)",
    "- [Original concept by Framara](https://framara.net/projects/D2Survivors) · [Upstream D2 Survivors](https://d2survivors.lol) · [Discord](https://discord.gg/QPdAMTSeNu)",
    "",
    "### Credits",
    "Original concept by Framara. Original game by framara / Horchata Studio. Browser port by smurfiez. Unofficial fan project — not affiliated with or endorsed by Blizzard Entertainment. Diablo is a trademark of Blizzard Entertainment, Inc.",
  ].join("\n"),

  welcomePost: {
    title: "Welcome to r/diablo2survivors — play D2 Survivors in your browser",
    body: [
      "![D2 Survivors — play in your browser]({{WELCOME_CARD_URL}})",
      "",
      "**Welcome.** This is the community for the **D2 Survivors browser port** — a fan-made web version of [D2 Survivors](https://d2survivors.lol) that runs entirely in your browser on desktop, phone and tablet.",
      "",
      "## What it is",
      "- D2 Survivors is a free, unofficial survivors-ARPG built on Diablo II 1.14/LoD and D2: Resurrected art, sound, monsters, items and rules: 8 classes, five 6-minute acts, auto-casting skills, move-only controls, Nightmare/Hell, Terror tiers, The Siege, Ubers and Hardcore.",
      "- The browser port runs the game client in your browser — no desktop app, no install. Your game files are extracted in the browser, offline play works without an account, and optional online play adds cloud saves and leaderboard runs verified by client-side replay.",
      "- No game files live on the site or the server. Everything you extract stays on your device.",
      "",
      "## What you need",
      "- Your own copy of **Diablo II: Lord of Destruction (1.14)** or **Diablo II: Resurrected**.",
      "- A desktop browser — Chromium-based recommended (Chrome, Edge, Brave); Safari and Firefox are best-effort.",
      "- For phone/tablet play: a desktop with the files already extracted, both devices on the same Wi-Fi.",
      "",
      "## How to play",
      "1. Go to **[d2s.smurfiez.com/play](https://d2s.smurfiez.com/play/)**.",
      "2. Open **GAME FILES** and pick your Diablo II 1.14 folder or D2R data folder. Extraction runs locally in the browser and takes a little while.",
      "3. Play **offline** right away, or sign in for **online** play (cloud saves, verified leaderboard runs).",
      "4. On a phone or tablet: open **PLAY ON MOBILE** on the title menu, scan the QR from your desktop on the same Wi-Fi (or export/import the `.zip`), then **Add to Home Screen** for fullscreen, offline play.",
      "",
      "## Links",
      "- Play: https://d2s.smurfiez.com/play/",
      "- Setup: https://d2s.smurfiez.com/setup",
      "- Wiki: https://d2s.smurfiez.com/wiki/",
      "- Leaderboards: https://d2s.smurfiez.com/leaderboards/",
      "- Patch notes: https://d2s.smurfiez.com/patch-notes/",
      "- Original concept by Framara: https://framara.net/projects/D2Survivors",
      "- Upstream game: https://d2survivors.lol",
      "- Discord: https://discord.gg/QPdAMTSeNu",
      "",
      "## Rules, in short",
      "1. Be civil.",
      "2. Keep posts about D2 Survivors and this port.",
      "3. No game files, cracks or keys — never post or ask for them.",
      "4. No cheating on the leaderboard.",
      "5. No spam or hard self-promotion.",
      "",
      "Full rules are in the sidebar. Share your builds, clips, questions, bug reports and feedback — that's what this place is for.",
      "",
      "*Fan project. Original concept by Framara; original game by framara / Horchata Studio; browser port by smurfiez. Not affiliated with or endorsed by Blizzard Entertainment. Diablo is a trademark of Blizzard Entertainment, Inc.*",
    ].join("\n"),
  },

  rules: [
    {
      name: "Be civil",
      description:
        "Treat everyone with respect. No harassment, hate speech, slurs, or personal attacks. Disagree about builds and balance without making it personal.",
    },
    {
      name: "Keep it about D2 Survivors and this port",
      description:
        "Posts should be about D2 Survivors, the browser port, builds, runs, clips, guides, bugs, or feedback. Off-topic posts and low-effort spam get removed.",
    },
    {
      name: "No game files, keys, or piracy",
      description:
        "Don't post, link, or ask for Diablo II or D2R game files, CD keys, cracks, or extracted data. The port reads your own files locally and ships none.",
    },
    {
      name: "No cheating on the ladder",
      description:
        "Don't share or promote cheats, memory or save editors, or replay spoofing for online play. Offline tinkering and bug reports are fine.",
    },
    {
      name: "No spam or hard self-promotion",
      description:
        "No ads, referral links, or reposted content. Sharing your own clips, guides, streams, or tools is fine when it's relevant and you stick around to talk.",
    },
  ],

  flairs: [
    { text: "News", background: "#a87a2c", textColor: "#fff1c4", modOnly: true },
    { text: "Discussion", background: "#4a3a26", textColor: "#ece2cc", modOnly: false },
    { text: "Question", background: "#5e3f12", textColor: "#fff1c4", modOnly: false },
    { text: "Build", background: "#3e4a24", textColor: "#ece2cc", modOnly: false },
    { text: "Bug Report", background: "#b3261e", textColor: "#fff1c4", modOnly: false },
    { text: "Clip", background: "#2a2119", textColor: "#d6a84e", modOnly: false },
  ],

  settings: {
    // Base color (#d6a84e) is set in Look and Feel -> Community appearance ->
    // Base color; the API only exposes the key color (buttons/links), which
    // New Reddit stores in about.json as primary_color.
    baseColor: "#d6a84e",
    keyColor: "#a87a2c",
    restrictPosting: false,
  },
};
