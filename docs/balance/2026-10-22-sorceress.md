# The Sorceress: damage or survivability (HOR-2255), 22 Oct 2026

The user, 22 Oct: the Sorceress feels undertuned, "not sure if damage or survivability". Measured in Node on this Mac
on live `2824d9c7` (20261022.2) and on the branch `claude/hor-2255-sorceress`.

**Verdict: survivability, not damage.** Her damage sits at the median of the seven classes from Hell on, and above it
before. She has the least life of any class at every level and dies the most, mostly to Lightning Enchanted elites,
before Hell. Her life is D2's (the lowest in charstats.txt), but her one D2 answer to it, Energy Shield, was not D2's:
it took a flat share off every hit with no mana behind it, half of D2's share, and Energy, Warmth and Telekinesis meant
nothing to it. That's fixed. What's left is D2-correct: she's D2's frailest class.

## The evidence

- **Player reports, last 4 days:** HOR-2081 ("double or triple the damage... since she is a caster, sustaining life is
  super hard"; a level-75 Nightmare hero in magic and rare gear), HOR-1945 (a level-30 Hell hero in 7 red items),
  HOR-2156 (immune elites piling up), HOR-1112 (from before 20261020.2's mastery buffs). Triage found her damage in
  band each time; the life complaint stood.
- **The Terror audit** (`docs/audits/2026-10-21-terror.md`): she kills 176-588 a minute at tier 1, among the top, and
  her climb ends at tiers 2-5 to bursts (a Venom Lord's Inferno, Holy Shock) on 1,026-1,530 life.
- **HOR-1374:** the Lightning Sorceress's boss damage stays under the band (0.45×) by the user's standing decision.
  Today's ladder reads the same (0.47-0.48× at Terror 1 and 4): not revisited.

## Damage: the ladder

`npm run balance:ladder` on `2824d9c7`. Kills a second and boss damage as multiples of the stage's median (band 0.5-2×).

| Stage | Blizzard | Meteor | Lightning | Class medians, kills (Sorceress's) |
| -- | -- | -- | -- | -- |
| Normal Act V | 1.37× / 0.45× | 2.49× / 0.88× | 5.51× / 0.80× | 0.64-8.35× (2.49×, 2nd of 7) |
| Nightmare | 1.41× / 0.60× | 1.57× / 0.90× | 1.68× / 0.63× | 0.77-2.74× (1.57×, 2nd) |
| Hell | 1.05× / 0.66× | 0.88× / 0.73× | 0.83× / 0.54× | 0.32-1.68× (0.88×, 5th) |
| Terror 1 | 1.06× / 0.61× | 1.03× / 0.78× | 0.95× / 0.48× | 0.38-1.73× (1.03×, 3rd) |
| Terror 4 | 1.03× / 0.60× | 1.00× / 0.76× | 0.94× / 0.47× | 0.37-1.72× (1.00×, 3rd) |

Her boss damage, 0.60-0.80× for her class median, is fourth of seven: above the Assassin's and the Necromancer's, under
the melee builds' (Paladin 4.5-5.7×, Barbarian 1.3-2.7×). The branch's ladder is identical to the base's, every row of
every class: the fix touches no damage.

## Survivability

**Her life**, kited bot runs, the 20-21 Oct gates and today's (median at her level):

| Level | Sorceress | Amazon | Assassin | Barbarian | Druid | Necromancer | Paladin |
| -- | --: | --: | --: | --: | --: | --: | --: |
| 30 | 180 | 224 | 246 | 230 | 206 | 205 | 248 |
| 45 | 318 | 354 | 382 | 466 | 321 | 327 | 344 |
| 60 | 476 | 758 | 540 | 702 | - | - | 608 |
| 75 | 678 | 762 | 772 | 1,326 | 2,808 | 797 | 762 |

**Deaths while kiting** (the same gates, 9-12 fresh and 20 continued runs a class): fresh Normal, Sorceress 58%
(median Act I), Necromancer 83%, Amazon 50%, Paladin 33%, the others 8-22%. Continued, before Hell: Sorceress 85%,
Necromancer 80%, Paladin 75%, Amazon 65%, the others 0-20%. Lightning Enchanted killed her 17 times in 39, the most
of any class's killer, mostly as wear (12 of 39 were a burst of half her life or more): she strikes everything all the
time, and each strike sets its bolts off.

**One blow at a time** (`tools/balance/hero-guard.ts`: each ladder hero against one blow of every roster kind at each
rank; avoidance, regeneration and lent life left out, so the Druid's forms and the Barbarian's Battle Orders aren't in
it). Blows of the median unique to kill her, against the other classes' range:

| Stage | Life | Before | After, no Telekinesis | After, Telekinesis 3 | Other classes |
| -- | --: | --: | --: | --: | --: |
| Normal Act V | 519 | 30.6 | 34.3 | - | 17.8-78.5 |
| Hell | 1,232 | 2.5 | 2.4 | 4.2 | 1.7-6.3 |
| Terror 1 | 1,280 | 3.8 | 3.8 | 6.6 | 2.6-10.5 |
| Terror 10 | 1,328 | 3.3 | 3.3 | 5.8 | 2.2-8.7 |

## What was wrong against D2 1.14

- **Energy Shield** (skills.txt Energy Shield: calc1 `min(edmn, 95)`, EMin 20 then 5/2/1/1/1 a level; calc2
  `par5 - skill('Telekinesis'.blvl)`, Param5 32, in sixteenths of a mana a point). D2's shield takes that share of each
  hit from mana: 35% at the D2 level of her first point, 75% at her fifth. HOR-745 made it a dm 0 → 43 cut off every hit
  with no mana: 18% at level 1, 36% at 5. A flat cut that never runs dry happened to match D2's net for one fight at
  no Telekinesis, but early it was half of D2's, and Energy, Warmth and Telekinesis, the stats a D2 shield Sorceress
  builds, did nothing for it. A bug. **Fixed.**
- **Her life** (charstats.txt: 40, 1 a level, 2 a Vitality, all at LIFE_SCALE): D2's own, the lowest. D2-correct.
- **The armors** (Frozen, Shiver and Chilling Armor's D2 +% Defense): here a 4-14% chance a blow or missile misses.
  The game turns other skills' +% Defense into Damage Reduced (Iron Skin, Shout), which would give her 6-14 points,
  physical only and under a cap the ladder's heroes already reach in Hell. The miss is worth as much. Left.
- **Cold Mastery** is +10% cold damage a level where D2's lowers cold resistance: HOR-1014, open. Her Blizzard is in
  band without it.
- **Warmth** is a cast rate here, D2's mana recovery: now it also refills the shield, as D2's does. No life regeneration
  (HOR-2106 was declined: D2's Warmth has none).
- **+skills on evolutions:** her evolutions take gear's +all, +element and tree skills through `evolvedScale`, as the
  ladder's heroes show. A single skill's "+N to" that an evolution loses (HOR-2069) is open for every class.

## The fix

- **Energy Shield** takes D2's share of each hit (after resistances and Absorb) from a pool of her D2 mana, her level's
  and Energy's (`sorceress.ts` `shieldMana`, as mana.ts counts it; gear's mana lines stay her cast rate), at D2's price:
  2 mana a D2 point, 0.75 with Telekinesis's 3 (D2's 20). A point of her life is half a D2 point (LIFE_SCALE), so it
  costs half that. Dry, hits land whole until it refills: the whole pool in 120 s, faster by Warmth's mana recovery
  (+258% at its fifth level). With ?mana it spends the overdrive pool. Poison goes past it.
- **The blue globe** drains by the pool's share as the shield works (`Game.ts` `heroMana`, `World.shield`).
- **A hook in `combat.ts` `takeHit`** (`Player.absorbHit`, two lines), the only change outside her module and the probe.
- What it does: one full pool is worth what the old cut was in a fight (the table above, no Telekinesis), and it refills
  between fights; against wear (the Lightning Enchanted bolts) it's far more, as Warmth keeps it topped up; with
  Telekinesis it's about 1.7× a pool. Standing in a swarm, the pool drains in seconds and a hit lands whole, where the
  old cut took 43% off forever: AFK isn't easier.

## Before and after, in the harness

The kiting bot rarely takes Energy Shield in Normal (1 run in 15) and never Telekinesis, so most of its runs can't show
the fix. Sorceress alone, from the same three Act V heroes on both sides (base checkpoints), 6 runs each:

| Arm | Base | Branch |
| -- | -- | -- |
| Continued, where she died (act) | 5, 6, 6, 6, 6, 5 (median 39 min) | 5, 6, 6, **9, 9**, 6 (41 min) |
| afk-hell's kited part, where she died | 5, 5, 5, 5, 6, 5 (33 min) | 5, 6, 6, 6, 9, 6 (42 min) |
| afk-nightmare, seconds standing still to her death | 13, 17, 16, 20, 26, 11 (median 16.5) | 17, -, 19, 24, 17, 32 (19; one died before) |

Pair by pair the branch's kited runs live as long or longer in all 12, longer in 8 (sign test p = 0.008). Standing
still from Nightmare's Act I she dies within 1:30 every time on both; 2.5 s more at the median, inside the noise (the
two runs without the shield moved as much). Fresh Normal, 15 runs: 13 died on the base and the branch alike, the shield
not yet taken.

The pacing arms, every class, 2 runs (`--arms fresh,continued,afk-1,afk-hell`), base → branch: fresh deaths 7 → 6 of 14;
Act I standing still 68 s → 68 s; standing still in Hell dead within 1:30 80% (4 of 5) → 100% (6 of 6). The
Sorceress reaches Hell in neither, and the other classes' code is the base's: their moves are the runs' own heroes.

## For the user

- **Her life stays D2's**, the lowest of the seven: the bot's Sorceress still dies before Hell more than the others.
  Raising it (a Sorceress-only life scale, or Energy Shield's pool at more than D2's mana) would be a departure from D2.
  My call: keep D2's, with the D2 shield doing its job; veto if she should get more.
- **Lightning's boss damage** stays at 0.47× (HOR-1374's decision), unchanged.
- **The bot** doesn't build a shield Sorceress (Energy Shield late, Telekinesis never), so the harness under-reads her
  defence; a plan for it is the harness's (tools/harness/builds.ts), left to the cloud session rewriting it.
