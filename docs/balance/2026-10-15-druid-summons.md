# The Druid's summons and spirits to D2's numbers (HOR-212), 2026-10-15

[HOR-206](2026-10-15-druid.md) left one weak spot: the Summoner's Act II in god mode, 115-130 kills a minute, about half
the median class's. Its summons were "tuned for a survivors pace": their damage, life, counts and attack rates weren't
D2's.

## Causes

The before runs are 3 kite and 3 god runs of the Summoner on main (`4e78bf2`). In them the summons were the weak part.
Firestorm, Molten Boulder and Volcano did 40-75% of the work, and the summons the rest.

1. **The evolved pack was weaker than the Ravens.** Summon Spirit Wolf raised 4 wolves of 28 damage every 0.8 s (140 a
   second together). A maxed Raven's five ravens did 37 every 0.6 s (308). Dire Wolf added 3 wolves of 60 and kept 2
   spirit wolves. The Grizzly hit for 160 every 1.2 s and sent the spirit wolves away. Every step after Raven gave the
   pack *less* damage. In D2 the chain is the other way round. D2's spirit wolf at 20 points bites for 41-45, a dire wolf
   for 69-74 and the Grizzly for 300-330. Dire Wolf's points give all three beasts +525% life, and Grizzly's +215% damage.
2. **The counts weren't D2's.** Here 1 + level/2 ravens (petmax: min(lvl, 5)), 4 spirit wolves (5), and each step dismissed
   part of the pack before it. D2 keeps them all.
3. **The life wasn't D2's.** The summons had fixed life (160, 340, 1200). In D2 a summon's life is its monstats share of
   monlvl's life at his character level, so it grows with him.
4. **The ravens lasted a time, not a number of attacks.** Here they lasted 14 + level seconds. D2's raven has 12 attacks,
   +1 a level (ln56), and then it's gone.
5. **The spirits weren't D2's.** Oak Sage gave +12% life (+3% a level) and regeneration. D2's gives +30% (+5% a level)
   and no regeneration. Heart of Wolverine gave +25% to all his damage, his spells too. D2's gives +20% damage (+7% a
   level) and +25% Attack Rating (+7%), to physical attacks only.

## Changes

`src/game/classes/druid.ts`, "D2's summons and spirits (HOR-212)". The method is HOR-206's: the D2 level a level here
is worth (`d2Level`), an evolution counted as 20 points. A pack stands as a D2 Druid's would with every skill of the
chain so far at 20 points and the later ones at none. The summons are D2 monsters at this game's monster scale, so
their life is `LIFE_PER_HP` times D2's, as the horde's is (bestiary.ts). Their blows are D2's points against that life,
as gear's Thorns and Open Wounds are (strikes.ts).

- **Level** `petLevel`: D2 summons stand at his character level (calc2 `ulvl`). Here that is the hero's level less
  `LEVEL_LEAD` (experience.ts: how far above D2's monsters this game's hero stands), and never below the monsters'
  (`itemLevelAt`). The raven is at that level − 2 + its own (calc2 `ulvl + par1 + lvl`).
- **Life** `petLife`: the monstats average of minHP and maxHP, as a percentage of monlvl.txt's L-HP at that level
  (`MONLVL_HP`). That is 26% for a raven, 71% for a spirit wolf, 114% for a dire wolf and 650% for the Grizzly. With
  Dire Wolf's points, the pack gets +525% (`DIRE_LIFE`). At the hero's D2 level 20 that is 207 for a spirit wolf, 2,080
  for a dire wolf and 11,860 for the Grizzly. They were 160, 340 and 1,200.
- **Blows** (skills.txt MinDam/MaxDam and their per-level columns, HitShift 8; monstats SkillDamage names the skill):
  - Raven 2-4, +1 a level (`D2_RAVEN`): 20 at level 1 and 88 at 8. They were 9 and 37.
  - Spirit wolf 41-45 at 20 points: 172. It was 28.
  - Dire wolf 69-74: 286. It was 60.
  - Grizzly 300-330, with Grizzly's +215% (`GRIZZLY_MIGHT`): 3,969. It was 160.
  - With the Grizzly, its +215% goes to the wolves too.
  - The Grizzly now hits one monster, as D2's does. Its splash of half its blow was ours.
- **Counts:**
  - Ravens min(lvl, 5) (`ravenCap`): 3 at level 1, then 5.
  - Spirit wolves 5 (`SPIRIT_WOLVES`), dire wolves 3, one Grizzly.
  - Each step keeps the whole pack before it, D2's way. The Grizzly's pack is 1 + 3 + 5 + 5. It was 1 + 3 + 3.
- **Raven attacks** `ravenHits`: 12, +1 a D2 level (14 at level 1, 31 at 8). After the last, the raven leaves.
  `src/game/minions.ts` gets a `hits` field for that: a minion with it leaves once its last swing plays out.
- **Attack times** `RAVEN_ATTACK`, `WOLF_ATTACK`, `GRIZZLY_ATTACK`: each A1 at its animdata.d2 rate, then D2's aidel of
  15 frames (monstats, all four), as the horde rests after its attacks (enemies.ts `ATTACK_REST`).
  - Raven: 23 frames at 240, so 1.58 s. It was 0.6 s, which squeezed its A1.
  - Wolves: 13 at 176, so 1.36 s. They were 0.8-0.9 s.
  - Grizzly: 13 at 256, so 1.12 s. It was 1.2 s.
- **Oak Sage** `oakLife`: +30% maximum life, +5% a level (Oak Sage Aura ln34). That is 40% at level 1 and 125% at 8. It
  has no regeneration.
- **Heart of Wolverine** (20 points): +153% damage (Wolverine Aura ln56) to his weapon blows and his summons' blows,
  through Attack Damage (`weaponDamage`) and `beast()`. His spells take none. Its +158% Attack Rating is critical strike
  chance on his claws, as his forms' Attack Rating is (HOR-206), so 12.6%. It keeps a maxed Oak Sage's life, as each
  spirit here keeps the one before's. It was +25% might, on everything, and +35% life with regeneration.
- **Spirit of Barbs:** D2's thorns of 240% (Barbs Aura ln34 at 20). The blow is turned to D2's points
  (`DAMAGE_PER_D2`) and sent back against monster life (`LIFE_PER_HP`), as gear's Thorns is: 3.2 times the hit. It was
  1.5 times, times his might, at least 25.
- `src/game/experience.ts`: `LEVEL_LEAD` is exported.
- `tests/druidSummons.test.ts` (new) covers:
  - the damage columns and the two bonuses at 20 points;
  - the ravens' counts, attacks and pecks;
  - the pack's counts, cards, life by level, level floor and attack times;
  - the spirits' auras;
  - a minion leaving after its last attack.

Kept as they were (ours):

- Ravenlore's and Spirit Keeper's shares (they stand in for D2's pelts' +skills).
- The hero's might on his summons, as the Necromancer's take it.
- How fast each cast raises one more of each beast.
- Movement speeds.
- The Poison Creeper and the vines.

Barbs still hits up to 3 monsters in reach, because the hook doesn't know the attacker. Not modelled:

- Dire wolves eating corpses (Fenris Rage).
- The Grizzly's knockback (BearSmite).
- Ravens blinding.
- The summons' Attack Rating and defense from Spirit Wolf.

## Before and after

`node tools/harness/matrix.ts --classes druid --builds summon,smart --modes kite,god --runs 3 --workers 1`, Normal, 60
world minutes, medians over 3 runs.

- **Summoner before:** the same command on main (`4e78bf2`), summoner only.
- **Smart before:** `hor216-full` (main 6572f18, same Druid code).
- **Ratios:** against `hor216-full`'s median class (smart builds) in that act: god 167 / 332 / 392 / 344 / 278, kite
  219 / 315 / 303 / 339 / 289.

| Build | Mode | Kills/min | Kills/min I–V | × median class, I–V | Lives/min I–V |
|---|---|---|---|---|---|
| Summoner, before | god | 132 | 144 / 133 / 143 / 184 / 124 | 0.86 / **0.40** / 0.36 / 0.53 / 0.45 | 0.11 / 0.32 / 0.2 / 1.35 / 0.36 |
| Summoner, after | god | 283 | 206 / 279 / 336 / 314 / 297 | 1.23 / **0.84** / 0.86 / 0.91 / 1.07 | 0.07 / 0.05 / 0.06 / 0.35 / 0.3 |
| Summoner, before | kite | 198 | 153 / 112 / 216 / 301 / 238 | 0.70 / 0.36 / 0.71 / 0.89 / 0.82 | 0.1 / 0.44 / 0.24 / 0.99 / 0.45 |
| Summoner, after | kite | 290 | 169 / 185 / 356 / 408 / 359 | 0.77 / 0.59 / 1.17 / 1.20 / 1.24 | 0.11 / 0.29 / 0.08 / 0.36 / 0.24 |
| Smart, before | god | 336 | 307 / 363 / 402 / 388 / 287 | | 0.2 / 0.13 / 0.25 / 0.63 / 0.35 |
| Smart, after | god | 386 | 309 / 400 / 461 / 449 / 319 | 1.85 / 1.20 / 1.18 / 1.31 / 1.15 | 0.09 / 0.06 / 0.1 / 0.28 / 0.2 |
| Smart, before | kite | 344 | 239 / 337 / 450 / 405 / 308 | | 0.17 / 0.12 / 0.2 / 0.76 / 0.44 |
| Smart, after | kite | 341 | 249 / 325 / 371 / 366 / 303 | 1.14 / 1.03 / 1.22 / 1.08 / 1.05 | 0.08 / 0.1 / 0.07 / 0.31 / 0.17 |

The report flags nothing, before or after.

- **The Summoner's Act II in god mode** went from 133 to 279 kills a minute, 0.84× the median class. It was 0.40×.
  - The summons now deal 39-77% of the build's damage in Acts II-V, against 9-64% before.
  - Where the pack is up, the spirit wolves lead (17-33%). Five bodies biting one monster each beat one Grizzly. The
    dire wolves deal 11-24% and the Grizzly 6-14%.
  - Its kill rate stays near the class median from Act II on. A summon kills at most one monster a swing, so the
    pack's 14 bodies cap it, however high the Grizzly's swipe.
- **Runs whose Raven never evolves stay weak.** Two of the six after runs held only ravens in Act II.
  - That is the chests' luck: the evolution needs a chest with Ravenlore at 5.
  - God run 2 killed 108 a minute there, and kite run 2 60. Kite run 2 held ravens all run and died in Act IV.
  - D2's ravens deal about what the old ones did when maxed (5 × 88 every 1.58 s against 5 × 37 every 0.6 s). They
    deal more at low levels, with 3 to 5 ravens instead of 1 to 3.
- **Lives lost** fell in every act. The cause is Oak Sage's D2 life (+125% maxed, +200% with Spirit Keeper's share)
  and the pack holding the horde off.
- **The smart Druid** takes the summons more often now (5 of 6 runs end with Summon Grizzly or Dire Wolf). Its god runs
  rose from 336 to 386 kills a minute and its kite runs held at 341. It stays inside the band.

Not measured: the Wind and Shapeshifter builds. Both can take Oak Sage, and through Spirit Keeper Heart of Wolverine.
Wind loses Heart of Wolverine's old +25% on his spells. The Shapeshifter's claws gain its +153% (Attack Damage) and
12.6% critical chance. Both gain Oak Sage's life. A follow-up should run them.

Reports: `tools/harness/reports/baseline/hor212-after/` (the after runs and their report).
