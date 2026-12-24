# D2 Survivors — content inventory for brainstorming

Prepared 2026-12-24 to hand to another AI (or person) so it can propose **new content**
without duplicating what the game already has.

## What is here

| File | Single-file version for pasting into a chatbot |
|---|---|
| `full-inventory.md` | Everything below in one document, with an at-a-glance summary, how-to-use note and consolidated absences list |
| `01-modes-progression-endgame.md` | Campaign, Terror tiers, The Siege, ubers, Tools of the Trade, Training Ground, Hardcore, boards, quests |
| `02-classes-skills-combat.md` | The eight classes and trees, cards/slots, evolutions, Codex modifiers, +skills, summons, recharge, attributes, caps, damage systems |
| `03-items-gear-crafting.md` | Rarities, drops, item level, Magic Find, uniques, sets, runewords, charms, jewels, quivers, sockets, Charsi's Forge, Tools of the Trade, Imbue, gamble, stash, loot filter, explicit absences |
| `04-camp-economy-quests-mercs.md` | Camp and NPCs, gold, stash/save model, the 24 quests, Christmas event, mercenaries, Hardcore, titles, Ladder book |
| `05-world-monsters-ux-events.md` | Identity/site, acts and areas, light/weather/audio, monsters and bosses, objects, camp meta, UI/HUD, options/input/languages, changelog themes and limits |
| `06-platform-online-tech.md` | Browser fork, extraction gate, OPFS, P2P asset sync, PWA/touch, replay verification, private server, online/offline saves, Ladder anti-cheat, deployment split, repo rules |

## Basis and caveats

- Facts come from the game's own wiki at build **20261222.1** (2026-12-22), the
  `changelog.json` (125 builds, 2026-10-15 → 2026-12-22), and this repo's docs. "Not
  stated" marks things the sources do not say.
- Counts (393 uniques, 130 set items, 94 runewords, 628 Uniques-tab places, etc.) are
  the wiki's own key-numbers table for that build.
- The wiki's Uniques/Sets/Runewords list pages load their item lists from the player's
  own Diablo II files, so those individual lists are not reproduced here — only counts,
  drop rules and systems.
- No game files or proprietary code are included in this folder.

## Suggested prompt for the other chatbot

> Attached is a complete inventory of what my game (D2 Survivors, a Diablo II-based
> survivors ARPG) already contains. Read it fully, don't propose anything that already
> exists, and suggest new content. For each idea, say which existing systems it builds
> on, where it fits in the progression (camp / campaign / endgame / meta), and how much
> new art or engineering it would need. Rank by impact vs effort. The "Known absences,
> caps and untouched spaces" section at the end lists documented gaps as a starting
> point, but don't limit yourself to it.
