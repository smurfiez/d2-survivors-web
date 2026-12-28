# The Sorceress brought to par (HOR-2962), 24 Oct 2026

The owner, 24 Oct: bring the four trailing classes to par with buffs, never cutting the Paladin. Where the Sorceress
stood ([the state of the balance](2026-10-24-state.md)): live, 46 players at Terror 1, 15 at tier 5, 2 at tier 10 and
none at 20, and 5% of her players with a Normal clear have a Hell clear (18-35% for the others, 27% of her Nightmare
clearers against 53-80%); in the bot's careers 4.25 deaths a run (median class 2.0) and no Hell Baal in 4; on the skill
ladder her most-held lightning skills the weakest (Chain Lightning 0.38 of the median skill, Lightning 0.62, Frozen Orb
0.69, Frost Nova 0.16), held in 71-90% of her Hell clears.

Measured in Node on this Mac, the base `35ccaa01` (batch/next) against the branch `1a1f4ff1`, the same evening, both
under the shared lock with 2 workers: her careers (8 a side, the smart build, `matrix.ts --career --equip`, seeds 1-8),
her Terror push from one fixed hero (a 22 Oct kiting career's Hell-Baal save, the same file on both sides, 4 runs,
`--from-save terror --climb`), and the skill ladder (`npm run balance:ladder -- skills`, Nightmare, Hell, Terror 1).
Reports: each side's `tools/harness/reports/2026-10-24-hor2962-<side>/` (git-ignored).

## Why she trailed, ranked

1. **She died to single lightning blows on the least life of the seven.** In the base careers 34 of 46 killing blows
   were lightning: Gloams' bolts and Lightning Enchanted uniques for 1,000-2,700 on her 1,000-1,500 life in Hell (the
   Amazon, Paladin and Barbarian 1,900-3,300, the Druid 5,000; the Assassin's 1,100 is behind Fade and block, the
   Necromancer's 1,300 behind his army). Her life was D2's, charstats.txt's lowest (4 and 8 fourths a level and a
   Vitality point). Her D2 answer, Energy Shield, held by all 44 of her live Hell clears, spent only her own mana (her
   level's and Energy's), where D2 1.14d's draws on her whole mana stat, gear's +Mana and +% Mana in.
2. **Her lightning, the second element of most Hell builds, was weak or broken.** A lightning-and-cold Sorceress meets
   almost no monster immune to both (1 in 366 of Hell's roster), but 27% of Hell is cold-immune and falls to her
   lightning alone, so weak lightning was slow Hell (her median Hell clear, 2,192 s, the slowest):
   - **Chain Lightning, broken.** D2 requires Lightning for it and gives both 1-40 a hit and a little more a level: a
     chain's every hit is a Lightning bolt's (141 against 136.5 at 20 points). Compressed as an evolution against Fire
     Bolt (HOR-217), it hit 45, a third of the 126 of the Lightning beneath it in its own tree.
   - **Frozen Orb, weak.** Its shards each stop on their first hit, as D2's frozenorbbolt does (CollideKill), and in a
     horde nearly all of them land (its reach at D2's flight moved nothing), so what it clears is its recharge: 2.2 s,
     the class framework's first number, which Blizzard left for its own D2 delay long ago.
   - **Frost Nova, broken in its synergies, weak alone by D2's design.** Its two sources, Blizzard and Frozen Orb, are
     evolutions here, a level each: +5% each where D2's 20 points give +200% (+100% at the game's half scale). Alone it
     stays D2's weak ring.
   - **Lightning, weak.** Its hit is D2's ratio to Fire Bolt; on one monster a second of it dealt 0.78 of a second of
     Meteor where D2's deals 0.98 (HOR-1374's measure).
3. **Immunes.** 22-27% of Hell's roster is immune to each of her elements (5% physical, 3% magic for the others), and
   her masteries break an immunity at a fifth, the owner's rule (HOR-2408): -29 at the fifth level and Charsi's -10 leave
   a 100% immune at 93%, 7% through. In the base push 11-15% of her damage went to immunes. A one-element Sorceress
   stalls on them; a two-element one doesn't, given a second element that kills. Not changed: the fifth is the owner's.
4. **Terror.** Past tier 5-10 she died rather than slowed: the base push's three deaths were all from full life, Gloams'
   bolts of 1,450-2,740 on 1,940. Kills a minute (440-650) and minutes a tier (6.6-7.4) were the median class's.

## The changes

- **Chain Lightning** hits a maxed Lightning bolt times D2's ratio between them: 130, was 45 (`CHAIN_LIGHTNING`). It
  leaves the evolutions' compression, the one evolution that does (tests/sorceress.test.ts).
- **Frozen Orb** recharges in Blizzard's 1.8 s, was 2.2 (`FROZEN_ORB_DELAY`). D2's own delay, 25 frames, would make it
  out-damage Blizzard on a boss, which HOR-1095 keeps Blizzard's.
- **Lightning** recharges in 1.2 s at its first level, was 1.5, a fifth less time, toward D2's standing against Meteor.
  The departure is its cast rate, already past what D2's mana allows; its hit stays D2's ratio.
- **Frost Nova** counts Blizzard and Frozen Orb as D2's points (`d2Synergies`): +100% each, was +5%.
- **Energy Shield** spends all her D2 mana, the globe's, gear's lines in (`Player.manaMax`, kept by Game each frame). On
  the push hero, Energy-heavy, the pool went from 990 to about 1,130; a player with less Energy gains more.
- **Her life** a level and a Vitality point are the median class's, 8 and 12 fourths (the Amazon's, the Assassin's and
  the Paladin's), where D2's 4 and 8 were the least: the owner's departure, 24 Oct ("sorcerer (and others?) need better
  help in survival"), in docs/working.md. Her start stays D2's. On the push hero, life 1,940 → 2,610-2,840.
- Cross-class: gear that casts Chain Lightning, Frozen Orb, Frost Nova or Lightning (procs, charges) casts these, so it
  gains too. Nothing else moves: no other class's code changed, and the ladder's other skills read the same within the
  median's own move.

## Before and after

**Careers** (8 a side, the same seeds):

| | Base | Branch |
|---|--:|--:|
| Deaths a run (each) | 3.75 (3, 6, 3, 3, 3, 5, 4, 3) | 3.0 (3, 3, 5, 2, 2, 4, 3, 2) |
| Deaths by difficulty, Normal / Nightmare / Hell | 3 / 15 / 12 | 2 / 10 / 12 |
| Reached Hell, killed Hell's Baal | 4, 0 | 5, 3 (in 74-103 min) |
| Lightning among the killing blows | 34 of 46 | 25 of 40 |

Seed by seed, 6 careers died less, 1 more, 1 the same (sign test p = 0.125). The class median of 24 Oct's careers is
2.0 deaths and about 3 Hell Baals in 4: she's closer, not there.

**The Terror push** (the same hero, 4 runs):

| | Base | Branch |
|---|--:|--:|
| Tier reached (seeds 1-4) | 17, 9, 5, 6 (median 7.5) | 2, 18, 9, 11 (median 10) |
| Minutes a cleared tier | 6.6-7.4 (mean 7.0) | 6.5-6.9 (mean 6.7) |
| Kills a minute | 440-650 | 570-720 |
| Damage lost to immunes | 11-15% | 10-16% |
| What killed her | Gloams' bolts 1,450-2,740 on 1,940 | Gloams' bolts 2,000-3,000 on 2,610-2,840 |

The push's tier is noisy (docs/release.md: about ±7 tiers on the same code); three of four seeds went higher. Gloams'
bolts still end every climb: in Hell and Terror they hit for more than any class's life but the Barbarian's and the
Druid's.

**The skill ladder** (each skill alone, geomean of horde and boss over the stage medians; Nightmare, Hell, Terror 1):

| Skill | Base | Branch |
|---|--:|--:|
| Chain Lightning | 0.41 | 1.08 |
| Lightning | 0.66 | 0.81 |
| Frozen Orb | 0.74 | 0.88 |
| Frost Nova (alone: its synergies don't show here) | 0.17 | 0.17 |
| Thunder Storm, Blizzard, Meteor (unchanged code) | 1.31, 2.87, 4.17 | 1.29, 2.82, 4.10 |

The ladder guard's cut (Terror 1): the Lightning Sorceress's boss damage 0.48× → 0.58× the median, into the band, out
of OPEN; her kills 1.57×.

## For the owner

- **Survival is better, not at the median.** 3.0 deaths a career against the median class's 2.0, and every push still
  ends on a Gloam's bolt. The next levers, each a further departure from D2: her life past the median class's, or Energy
  Shield past D2's share or price.
- **Immunes stay the fifth rule's.** Letting her own masteries break an immunity by more than a fifth would help a
  one-element Sorceress most; it's a change to the owner's HOR-2408 rule, so it's the owner's.
