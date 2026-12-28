# The history of D2 Survivors

For developers taking the project on. These pages say how the game came to be what it is: what was chosen and why, what was tried and given up, what broke, and what was still open when the original project stopped adding to it. How things work now is in [the reference](../README.md).

## What it was

D2 Survivors is a free, unofficial fan game: a survivors game in the shape of Vampire Survivors, built on Diablo II's own art, sounds and tables, which it reads from the player's install. It's written in TypeScript with Pixi and runs in Electron on Windows, macOS and Linux. For five weeks it also had an online server, with accounts, saves kept by the server and boards of runs proven by replaying them. One owner ran it, with AI coding sessions doing most of the work; about 9,770 tickets were numbered in the owner's shared tracker, and 2,071 of them are this project's.

It began on 12 October 2026. The last build of the original project is 20261224.1, on 24 December.

## Timeline

| When | What |
|---|---|
| 12 Oct | Work begins: the survivors loop, then D2's art, sounds, interface and all seven classes within two days |
| 14 Oct | Numbered builds; the Mac app is signed and updates itself |
| 15 Oct | The first Windows desktop builds |
| 16 Oct | Korean; heroes carry on into Nightmare and Hell |
| 18 Oct | Play with one's own files, D2 or D2R; traffic nearly fills the server's link |
| 19 Oct | Terror tiers, the game after Hell |
| 20 Oct | The Rogue Encampment becomes the home between runs |
| 22–25 Oct | Mercenaries, Cain's quests, one hero a class, leaderboards, charms and sets |
| 26–28 Oct | Terror as nine waves; Hardcore; runewords |
| 30 Oct – 5 Nov | The world's light and weather, jewels, the ubers, Charsi's Forge |
| 6 Nov | The choice to rebuild online play with heroes the server owns |
| 9–20 Nov | The online beta; no player build for two weeks |
| 20 Nov | A takedown request: the website and its hosted game files come down the same evening. Desktop and online stay |
| 21 Nov | Online opens for the desktop app with 20261120.1; about 280 players within the hour |
| 25 Nov | The online server leaves Cloudflare's paid platform for a server of the project's own ([what it cost](online-costs.md)) |
| 30 Nov | The endgame: the Pit, The Siege, Tools of the Trade |
| 3 Dec | The server moves to a dedicated machine with more cores ([why](../architecture/server.md#why-the-machine-changed)) |
| 5 Dec | Christmas; updates now close online for a minute or two |
| 13 Dec | A power loss takes the server down for almost six hours |
| 16 Dec | The Warlock, for players with D2R's files |
| 19 Dec | The last Cloudflare Workers and the old leaderboard are retired |
| 23 Dec | The end of online play is announced: few players, costly servers, no income |
| 24 Dec | The last build |
| 31 Dec | Online play closes. Saves can be copied to offline until 31 January 2027 |

## The pages

- [Decisions](decisions.md): the choices and their reasons, by area, with what each replaced.
- [Lessons](lessons.md): what to know before touching each area, and what was tried and dropped.
- [Incidents](incidents.md): what broke, by date, with cause, fix and what changed.
- [What running online play cost](online-costs.md): the start on Cloudflare, its bill, the move off it, and the services sign-in uses.
- [Releases](releases.md): every numbered build.
- [Open problems](open-problems.md): known and unfixed.
- [Ideas](ideas.md): designed or wanted, never built.
- [The ticket index](tickets.md): a line for every `HOR-…` number.

## How to read them

- `HOR-n` is a ticket in the original project's private tracker. You can't open it, but [the ticket index](tickets.md) has a line for each, and code comments and other docs use the same numbers, so search the code for one to see what it changed.
- These pages were written on 24 December 2026 from notes on every ticket, the owner's own notes, the project's updates, the changelog and git. Where a source gives no cause, they say "cause not recorded". A ticket marked done isn't proof that something works: check the code.
- They leave out players, accounts, addresses, and the detail of how runs are checked.
- Dates are 2026 and Central European Time unless they say otherwise.
