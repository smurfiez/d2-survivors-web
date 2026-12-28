# Readable progression, 2026-10-15 (HOR-352)

A player wrote that late in a run the level-up cards were only Energy, Dexterity and Vitality, with no skill upgrades,
and nothing said why. `rollChoices` fills the offer with attribute points and +1 to a tree whenever fewer than three
skill or passive cards are open. That happens when the build is complete (6 skills and 6 passives, all maxed), or
earlier, when everything held waits on the character's level (D2's required levels, HOR-119). The screen didn't show
which.

The aim: a player can tell how the build works by playing, with no tutorial, no popup and no text wall. The screen
shows state, and at most one short line says why, in D2's fonts and wording.

## What the screen shows now

- **The slots, always.** The level-up screen has a row over the cards: `3/6` in the skills' blue, the six skill slots
  (each held skill's icon, then empty sockets), the six passive slots, and `2/6` in the passives' yellow. In play, the
  HUD's build strip (top left, landscape) is two rows, skills over passives, with the free slots as empty sockets. The
  skill popup (T, or the skill buttons) shows the same two rows, where an empty socket's hover box says "Empty skill slot" or
  "Empty passive slot". The plain-CSS screens count them too: "Skills 3/6" and "Passives 2/6" heading the HUD's lists,
  and a pip a slot on the level-up screen.
- **Each card says what it is**, in its subtitle:
  - `New skill 4/6`, `New passive 2/6`: the slot it takes, counted as the row over the cards counts them.
  - `Level 3 to 4`, and `Level 7 to 8 (max)` for the last one.
  - `Replaces Charged Bolt`, with what carries over under it: `Level 3 now and 8 at level 25`, or `Keeps level 8`.
  - `+5 points` for an attribute and `1 of 3` for +1 to a tree, as before.
  - A card that readies an evolution has a gold edge, as the HUD's ready icons have. Its gold line names what it
    evolves into ("Ready: a chest evolves it into Fire Ball"). A card still waiting lists what's missing in red (HOR-167).
- **Why the offer is attributes.** When an attribute or tree card is on offer, one line under the slots says why:
  - `Build complete` in D2's gold banner font, with the slot icons and counts lit gold;
  - or the soonest thing the character's level holds back: `Nova: next level at character level 16`, `Teleport:
    learned at character level 18` (a respec), `Energy Shield: learned at character level 24` (a catalyst a free slot
    is kept for).

## Decisions

1. **Slots on the level-up screen, where the choice is made.** Vampire Survivors keeps its weapon and passive rows on
   screen at all times. Here the HUD strip already listed the build in landscape, so it now shows empty sockets too. The
   level-up row is the one every player sees.
2. **The row takes the hint's line.** D2's column has 14 px to spare at its most compact (tests/cards.test.ts), and a
   row of icons under the hint didn't fit. The row replaces "Pick with 1-3 or click" in D2's
   interface: the cards carry their keys, and D2 has no such hint. While banishing, the hint comes back in the row's
   place ("Pick a card to banish it for this run"). The plain-CSS screen has room and keeps both. The row's icons are
   at 45%. The column lost 9 px on desktop, which the cards test now counts.
3. **Counts in the kinds' colours, not words.** "3/6" in blue and "2/6" in yellow, either side of the row, tie the
   slots to the cards: a blue name is a skill, a yellow one a passive. That is D2's magic and rare item colours, which
   the cards already used.
4. **"New skill 4/6", not "New skill: slot 4 of 6".** A card short of room puts its name and subtitle on one line
   (Compact 3, HOR-188), and the longer wording pushed three long cards out of the desktop column. For the same reason
   a card's `brief` subtitle ("Level 4", "New skill") stands in on that line when the full one doesn't fit.
5. **"to", not an arrow; no commas or middle dots.** D2's font16 has no arrow, and draws a comma as a full stop (a
   respec's "Level 3 now, 8 by level 25" read as two sentences). The new lines use "to", "and" and colons only.
6. **One "why" line, only with attribute cards, naming one thing.** The soonest unlock is enough to show the run
   hasn't stopped. A held skill's next level comes before a new one at the same character level. Its wordings shorten
   to fit the column, down to "Next skill at character level 18". When nothing waits (everything left was banished),
   there's no line.
7. **"Build complete" whenever the build is complete,** not only the first time: it's one line, and the attribute
   cards keep coming for the rest of the run.
8. **Evolution progress stays where HOR-167 put it:** the HUD's and the skill tree's hover boxes ("Evolves into Fire
   Ball: max 4/8, Warmth, from level 12", met needs in white, unmet in red) and the gold edge on a ready icon. The
   cards' catalyst lines say why a catalyst matters. Showing it without a hover is HOR-354.
9. **No balance changes.** `rollChoices`, the weights and the pools are as they were. `respecChoice`'s choice of the
   skill a late one replaces moved into `respecSlot`, so the why line can ask whether a late skill has a slot to take.
   A chest's haul still reads "Blaze level 4".

## Since: HOR-354, a held skill's catalyst at a glance

Each held skill's slot (the HUD strip, the skill popup, the level-up screen's row) carries its catalyst passive's icon
small in its top-left corner: dark while the build lacks it, lit once held, when the same icon sits in the passive row
beside it. No words; the hover box still lists the rest (max level, from level N). A skill with no evolution ahead has
none, nor does one whose catalyst can no longer be taken (every passive slot held by others). `upgrades.ts
catalystOf`, `OfferStatus.catalysts`, `LoadoutSlot.catalyst`, `D2Hud.catalystBadge`.

## Code

- `upgrades.ts`: `waitingOn(build)` (the soonest unlock), `waitingWordings`, `offerStatus(build, choices)` (the slots,
  `complete`, and the why line's wordings), the new subtitles (`newSlot`, `levelStep`) and `ChoiceView.brief`.
- `Game.offerLevelUp` passes `offerStatus` to `Hud.showLevelUp`, which draws the plain row and line, and `D2Hud`
  draws D2's (`offerStatus`, `printWhy` in `fitChoices`, at the column's real width). `D2Hud.slotRow` draws the HUD
  strip's and the popup's rows with their empty sockets.
- `cardLayout.ts choiceLines` uses `brief` on a one-line head.
- Tests: `tests/readableProgression.test.ts` (the labels, `waitingOn`, `offerStatus`), `tests/cards.test.ts` (the
  rooms, the brief head), `tests/evolutions.test.ts` (the respec line).

## Before and after

Screenshots of each case (Sorceress, `?class=sorceress&god`, the build set through `window.game`) in landscape (D2's
interface at 1280×720) and the plain-CSS screens (D2's ui.json blocked):
`before-<case>-<layout>.png` and `after-<case>-<layout>.png`, with `<case>` one of `early`, `waiting` (the report's:
every slot full, the level 12 skills held at level 4 by character level 15), `respec`, `complete` and `evolution`.
`before-hud-<case>-<layout>.png` and `after-hud-…` show the HUD in play. They're attached to HOR-352.

- **Early:** before, nothing said how many skills or passives there are. After, the row shows 1 skill and 5 free
  sockets, 6 free passive sockets, and the cards say "New passive 1/6", "Level 1 to 2".
- **Waiting (the report):** before, three attribute and tree cards and no reason. After, the row shows both kinds full
  and "Nova: next level at character level 16" over the cards.
- **Respec:** "Replaces Charged Bolt", then "Level 3 now and 8 at level 25" (before: "Level 3 now, 8 by level 25",
  drawn with a full stop).
- **Complete:** the row lit gold and "Build complete" in gold.
- **Evolution:** the Fire Bolt card that readies Fire Ball has a gold edge, and its subtitle is "Level 7 to 8 (max)".
