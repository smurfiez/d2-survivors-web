# The four mercenaries balanced (HOR-1686), 21 Oct 2026

Phase 4 of the mercenaries ([the design](../design/2026-10-21-mercenaries.md), §3.4 to §3.6): the ladder's merc columns for all four types with their two loadouts each, and the hard gate's AFK arms played with a merc, the four types rotating over the classes. Played in Node on this Mac on the integration branch `claude/hor-1686-merc-balance-6398b7` (all of HOR-1679 to HOR-1691 merged, then batch/next with HOR-1934), one heavy job at a time.

## His own damage was a rounding error

At D2's own numbers (every type's power knob at 1), a merc's own blows and spells were about 0.3% of a build's boss damage: an Iron Wolf's Fire Ball and Lightning added 300 to 1,000 a second against a Nightmare build's 100,000 to 4,000,000. hireling.txt's damage and skill levels are D2's; the hero's here are this game's, with its masteries, +skills and gear. So the types whose multiplier pick lifts only weapon builds (the Desert Mercenary's Might, the Iron Wolf's Enchant) gave a caster nothing at all, and the four could not be even: at the knobs the phase tickets left, the medians were the Rogue's +11% to +15%, the Barbarian's +7% to +15%, the Desert Mercenary's +4% and the Iron Wolf's +1% to +4%.

The power knobs (§3.2's MERC_POWER) now carry each type's own damage onto this game's scale, and the multiplier picks are trimmed to leave room:

| Type | Own damage (`mercs/<type>.ts`) | Multiplier pick |
| -- | -- | -- |
| Rogue Scout | ROGUE_POWER 18 | Inner Sight at 0.3 of the Amazon's (SIGHT_SHARE, was 0.35) |
| Desert Mercenary | DESERT_POWER 25 | Might on his curve (AURA_OFFSET 0) |
| Iron Wolf | IRON_WOLF_POWER 50 | Enchant at 0.3 of D2's fire (ENCHANT_SHARE, was 0.35) |
| Barbarian | BARBARIAN_POWER 8 | Battle Cry at 0.4 of the Barbarian's (BATTLE_CRY_SHARE, was 0.5) |

They were set on six trials of the ladder's first three stages (`tools/balance/merc-targets.ts` reads the columns against the targets). Own damage scales close to linearly with its knob; the Barbarian's Frenzy grows fastest with his level, so his knob is the smallest.

## The ladder's merc columns

`npm run balance:ladder -- mercs --merc <type>:<picks> --merc <type>:<picks>` for each type, the design's loadouts (§3.4): every archetype at each stage alone and with the hireling at the stage's level. The tables are [merc-ladder.md](merc-ladder.md) (the Rogue's), [merc-ladder-desert.md](merc-ladder-desert.md), [merc-ladder-ironWolf.md](merc-ladder-ironWolf.md) and [merc-ladder-barbarian.md](merc-ladder-barbarian.md). A type's gain on a build is its better loadout's, as a player takes the better; boss damage a second, since kills stay capped by the horde's walk.

| Stage | Rogue | Desert | Iron Wolf | Barbarian | The median build | Most, in the band |
| -- | --: | --: | --: | --: | --: | --: |
| Normal Act V | +13% (0.91×, best for 3) | +18% (1.22×, 7) | +16% (1.12×, 10) | +11% (**0.75×**, **0**) | +11% | +29% (Desert, Auradin) |
| Nightmare | +15% (0.97×, **0**) | +16% (0.98×, 6) | +12% (**0.75×**, 6) | +21% (**1.30×**, 8) | +15% | **+36%** (Desert, Summoner) |
| Hell | +17% (1.12×, 7) | +13% (0.83×, 4) | +14% (0.93×, 7) | +17% (1.12×, **2**) | +14% | **+36%** (Iron Wolf, Bone) |
| Terror 1 | +15% (1.22×, 4) | +11% (0.91×, 4) | +8% (**0.68×**, 9) | +15% (1.19×, 3) | +13% | +28% (Barbarian, Bone) |
| Terror 4 | +15% (1.20×, 4) | +12% (0.93×, 4) | +9% (**0.70×**, 9) | +15% (1.17×, 3) | +12% | +28% (Barbarian, Bone) |

Each cell: the type's median gain over the 20 builds, its multiple of the four types' mean (target 0.8-1.25×), and the builds it's the best for (target 3). Bold misses.

- **The budget holds:** +11% to +15% on the median build at every stage (target +10% to +20%).
- **Evenness misses by a few points, stage by stage, never the same type twice the same way.** The Barbarian is the weakest at Normal Act V and the strongest at Nightmare: his Frenzy's own blows climb with his level faster than any knob that is one number. The Iron Wolf falls behind from Terror 1 on, his spells' levels flat there. A level offset on Battle Cry (BATTLE_CRY_OFFSET 1) moved the Barbarian's Normal median by 4 points and was left out. Even per stage would take a knob per stage, which the design doesn't have.
- **The ceiling:** +36% at most for a build within the ladder's boss band, a point over the +35%. The builds under the band (under half the stage's median boss damage alone: the Poison Necromancer, Trapsin, Blade Fury, and Normal's Javazon, Blizzard and Summoner) gain from +20% to several times their own, a merc's damage on next to none of theirs; they're reported, not held to the ceiling (`merc-targets.ts`).
- **Each worth taking:** every type is the best for at least 3 builds on most stages; the misses are the Barbarian at Normal Act V (0) and Hell (2) and the Rogue at Nightmare (0).

## The hard gate, with a merc

`pacing-check.ts --arms afk-2,afk-5,afk-nightmare,afk-hell,afk-fresh-nightmare,afk-fresh-hell,afk-2-returning,afk-5-returning,afk-nightmare-returning,afk-hell-returning --runs 2 --workers 2 --max-load 8`, from the main checkout's act-start checkpoints (the phase tickets' too). With a merc: `--merc rotate` (matrix.ts MERC_ROTATION: Inner Sight with Exploding Arrow, Jab with Might, Fire Ball with Enchant, Frenzy with Battle Cry, each class's two runs two types). Dead within the row's limit:

| Row | Base, no merc | The four rotating | + D2's elite packs (HARD_PACKS 1) | + half his life (MERC_LIFE 0.5), as shipped |
| -- | -- | -- | -- | -- |
| Normal Act II, 3:00 | 14 of 14 | 13 of 14 | (13 of 14) | 13 of 14 |
| Normal Act V, 3:00 | 12 of 14 | 12 of 14 | (12 of 14) | 12 of 14 |
| Continued Nightmare, 1:30 | 10 of 11 | 7 of 11 | 8 of 12 | 7 of 10 |
| Continued Hell, 1:30 | 6 of 6 | 5 of 5 | 4 of 6 | 3 of 3 |
| Fresh Nightmare, fresh Hell, 1:30 | 14 and 14 of 14 | 14 and 14 | 14 and 14 | 14 and 14 |
| Returning, Normal Act II | 12 of 14 | 11 of 14 | (11 of 14) | 12 of 14 |
| Returning, Normal Act V | 11 of 14 | 8 of 14 | (8 of 14) | 10 of 14 |
| Returning, continued Nightmare | 8 of 14 | 7 of 14 | 9 of 14 | 9 of 14 |
| Returning, continued Hell | 8 of 11 | 2 of 9 | 9 of 10 | 7 of 9 |

In brackets: the arm wasn't played again, HARD_PACKS reaching only past Normal.

- **The verdicts:** the base WARN, PASS, WARN, FAIL (afk-normal, afk-hell, afk-hard, afk-returning); with the rotating merc as built WARN, PASS, FAIL, FAIL, his returning rows far later; as shipped WARN, PASS, FAIL, FAIL, every row back within two runs of the base's.
- **The gate still fails, as it did without a merc.** What outlives the limits is the base's: the Amazon standing to the end of Normal's Act V in every arm, a Druid near three minutes, and the continued Nightmare rows (HOR-928). The merc no longer adds to it beyond the noise.
- **The noise is the arms':** at 2 runs a class the continued rows swing 20 to 50 points between trials of the same code (the returning continued Hell read 9 of 10 and 4 of 10 on two trials that only added threat), and only 3 to 10 of the 14 runs reach Hell. The table is read row against row, never one trial alone.
- **The answers, in the design's order (§3.6).** (1) The rotation's loadouts carry no Prayer, Holy Freeze or Taunt; those picks' knobs stay at D2's curve (the Desert Mercenary's record found Prayer's a level off inside the noise). (2) His life: MERC_LIFE 0.5, half hireling.txt's, his regeneration with it. A hero who stands still keeps him up for half the horde's blows; his own damage, his picks and gear are untouched. (3) The threat: HARD_PACKS 1, levels.txt's own rate of elite packs past Normal, where it was half (HOR-530's phase 2). A thicker continued field (field.ts CONTINUED_FROM 4, Act V's floor row) was tried and read inside the noise; it stays at 2.

## The bot's bands

`pacing-check.ts --arms fresh,continued,fresh-nightmare,fresh-hell --runs 2`, the kiting bot: with the four rotating and the knobs as shipped, against the base (no merc, HARD_PACKS 0.5) played the same evening. The continued arms start from the base's own act-start checkpoints, which only 6 of its 14 fresh runs reached.

| Arm | Base | With a merc, as shipped | Band |
| -- | --: | --: | -- |
| Fresh Normal: runs that die | 64% (9 of 14) | 43% (6 of 14) | 10-40% |
| Continued: runs that die past Normal | 33% (2 of 6) | 67% (4 of 6) | 10-40% |
| Continued Nightmare: power over threat, Acts I-V | 0.53 / 0.68 / 0.57 / 0.53 / 0.34 | 0.76 / 0.99 / 0.98 / 0.88 / 0.65 | at most 1.6 |
| Fresh Nightmare: runs that die | 57% (8 of 14) | 43% (6 of 14) | 10-50% |
| Fresh Hell: runs that die | 71% (10 of 14) | 93% (13 of 14) | 10-50% |

- **Fresh Normal's deaths stay in their band's noise** (43% against 40%; the base itself read 64% this evening and 43% in the Now document): the merc's help and his half life about cancel. HARD_PACKS doesn't reach Normal.
- **A merc lifts the kiting hero's power over threat by a third** in a continued Nightmare (his ladder gain on a real run, gear and all on her side).
- **D2's whole rate of elite packs kills more kiting bots past Normal:** fresh Hell 93%, the continued arm's 4 of 6. The bot's bands are a floor, not the target ([How we work](../working.md)), and this is levels.txt's own rate; the cost is written here for the user to veto. The fallback is HARD_PACKS between 0.5 and 1.

## Each type's AFK arms, both loadouts (played later the same evening)

On batch/next after HOR-1686 merged (`d2f6dd6d`, MERC_LIFE 0.5 and HARD_PACKS 1 in), the ten AFK arms at 2 runs a class, once without a merc (today's base, D2's elite packs and all) and once with each loadout: the design's eight and the Desert Mercenary's 1.14 template, Jab with Prayer, the pick §3.6 names first. Dead within the row's limit, and the median time standing:

| Loadout | Normal II | Normal V | Cont. NM | Cont. Hell | Ret. II | Ret. V | Ret. NM | Ret. Hell |
| -- | -- | -- | -- | -- | -- | -- | -- | -- |
| No merc | 14/14, 0:14 | 12/14, 0:12 | 8/11, 0:42 | 3/4, 0:11 | 12/14, 0:56 | 11/14, 0:46 | 10/14, 0:31 | 7/9, 1:07 |
| Rogue, Inner Sight + Exploding Arrow | 13/14, 0:26 | 12/14, 0:26 | 8/11, 0:29 | 5/7, 0:56 | 13/14, 1:07 | 10/14, 1:12 | 8/14, 0:59 | **2/8, 2:10** |
| Rogue, Fire Arrow + Freezing Arrow | 13/14, 0:23 | 12/14, 0:26 | 7/11, 0:41 | 5/5, 0:27 | 12/14, 0:50 | 10/14, 1:27 | 8/14, 0:56 | 5/9, 0:48 |
| Desert, Jab + Might | 14/14, 0:18 | 12/14, 0:25 | 6/9, 0:32 | 5/6, 0:20 | 12/14, 0:58 | 10/14, 1:10 | 8/14, 1:03 | 7/10, 1:04 |
| Desert, Jab + Holy Freeze | 14/14, 0:22 | 12/14, 0:32 | 8/11, 0:38 | 5/7, 1:05 | 12/14, 1:30 | 10/14, 1:10 | 8/14, 1:06 | 8/10, 0:34 |
| Desert, Jab + Prayer | 12/14, **0:41** | 12/14, **0:55** | 11/14, 0:33 | 7/8, 0:24 | 12/14, 0:54 | 10/14, **2:03** | 9/14, 1:08 | 9/11, 0:43 |
| Iron Wolf, Fire Ball + Enchant | 13/14, 0:25 | 12/14, 0:29 | 10/12, 0:30 | 3/4, 0:43 | 12/14, 1:05 | 11/14, 1:16 | 9/13, 0:58 | 10/11, 0:23 |
| Iron Wolf, Lightning + Static Field | 13/14, 0:24 | 12/14, 0:28 | 8/11, 0:38 | 5/5, 0:55 | 12/14, 1:03 | 11/14, 1:05 | 10/14, 0:39 | 5/8, 1:05 |
| Barbarian, Frenzy + Battle Cry | 13/14, 0:23 | 12/14, 0:17 | **5/10, 2:03** | 6/6, 0:44 | 12/14, 1:15 | 10/14, 1:00 | **6/14, 2:13** | 8/11, 0:39 |
| Barbarian, Bash + Taunt | 14/14, 0:16 | 12/14, 0:30 | 6/10, 0:42 | 5/5, 0:36 | 12/14, 0:50 | 10/14, 1:12 | 9/14, 1:04 | 3/7, 1:33 |

Fresh Nightmare and fresh Hell: 14 of 14 dead within 1:30 with every loadout and without. Two runs of the same loadout differ by two or three in 14 and by tens of seconds on a median, and only 4 to 14 runs reach the continued rows: read a loadout against its own type's other one and against the base, row by row.

- **Every loadout fails the gate where the base does** (afk-normal WARN, afk-hard and afk-returning FAIL); none passes a row the base fails.
- **Prayer is the one pick that keeps a standing hero up past the split** (§3.6's first answer): against the same Desert Mercenary with Might or Holy Freeze, its medians are about twice as late on Normal (0:41 against 0:18 and 0:22 from Act II, 0:55 against 0:25 and 0:32 from Act V, 2:03 against 1:10 for the returning Act V). Holy Freeze and Taunt read inside their own type's other loadout's noise, so they keep D2's curve.
- **Two damage loadouts read later on a continued row:** the Rogue's Inner Sight on the returning player's Hell (2 of 8), the Barbarian's Frenzy on Nightmare (5 of 10, 6 of 14). Their own loadouts' other rows and the other type's rows are the base's; with 4 to 14 runs reaching those rows they're left as noise to watch, not given a knob, and HARD_PACKS stays at D2's rate (the user's).

**Prayer's knob** (`mercs/desert.ts` AURA_OFFSET.prayer), on the four Normal arms, the median standing:

| Prayer | Normal II | Normal V | Ret. II | Ret. V |
| -- | -- | -- | -- | -- |
| No merc | 0:15 | 0:15 | 1:01 | 0:47 |
| Jab + Might (the split alone) | 0:18 | 0:26 | 1:10 | 1:24 |
| D2's curve (0) | 0:42 | 1:05 | 1:03 | 2:09 |
| A level off (-1) | 0:41 | 0:39 | 1:16 | 1:55 |
| Two levels off (-2), as shipped | 0:24 | 0:45 | 0:54 | 1:57 |

Two levels off brings Prayer's Normal II and returning Act II to Might's; its Act V rows sit between Might's and D2's curve, inside the noise of a level off. It's his aura's level on this game's 5 less two: none until his 45th level, 1 from 45, 2 from 60, 3 from 75.

## Not done here

- **Gear on the merc in the ladder:** the ladder's merc wears nothing; a player's will wear his weapon and armor (his gear works on him since this ticket), so the real gain is above the table's.
