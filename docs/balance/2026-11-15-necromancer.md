# The Necromancer on batch/next (15 Nov)

HOR-8038. On batch/next the Necromancer predicted about 973 kills a minute in live terms beside the Paladin, where the other classes predicted 1,443-3,090 (HOR-8025's wall test, its record docs/balance/2026-11-15-assassin-beta.md on claude/hor-8025-assassin-otv0ha). The owner, 15 Nov: "we need to investigate on necro (poison and others)". Measured on batch/next (79e49c43, src as bf6cff8b, HOR-8025's) before any change; no player is named here and no record is kept.

## How it was measured

- **The live heroes:** the four deepest live Necromancers (`live-heroes.ts --pick --deep 4 --api`, one a player), each at her best tier (T249-335) and ×1.35 (T336-452), 2 seeds, 99 Resurrects, her mercenary and Cain's gifts, on livecode (origin/main's own `src` and harness, `--root` a worktree of it, as HOR-8025 played it), before (batch/next) and after (this branch). All four play the same archetype: Corpse Explosion with Revive (Corpse Explosion 49-72% of their live damage, Revive 16-37%).
- **The beta's:** the beta's boards hold no Necromancer (`--pick --deep 4 --api https://api-staging.d2survivors.example/v1/lb`: 33 heroes, none of his class), so there was none to play.
- **The archetypes:** the ladder's three Necromancer builds (`tools/balance/ladder.ts`: Bone, Poison Nova, Summoner) on his fixed Terror hero in the ladder's kit (`depth.ts`), at tiers 30, 60 and 100, 2 seeds, before and after, and each again without Corpse Explosion (`--variant noCorpseExplosion`, new here). The Amazon's two builds beside them, before, as the unchanged reference.
- **The read:** a class's predicted live speed is its heroes' live kills a minute times the geometric mean of each hero's kills on the code over the same hero's on livecode ([working.md](../working.md#class-balance)). `hero-damage.ts` for each skill's damage, batch/next against main. D2 1.14d's numbers from skills.txt (blizzhackers/d2data 1.14d) and its code read through D2MOO.

## Before: where he stands

### The live heroes

| Hero | Tier | Live kills/min | Livecode | Batch/next | × | Her damage on batch/next |
| -- | --: | --: | -- | -- | --: | -- |
| deep 1 | 335 | 1,026 | 564/565 | 515/467 | ×0.87 | Revive 37%, Corpse Explosion 31%, curses 18% |
| deep 1 ×1.35 | 452 | | 435/373 | 471/444 | ×1.13 | Revive 54%, Corpse Explosion 20%, curses 15% |
| deep 2 | 284 | 841 | 640/593 | 829/713 | ×1.25 | Corpse Explosion 55%, Revive 27%, curses 8% |
| deep 2 ×1.35 | 383 | | 401/360 | 695/451 | ×1.47 | Revive 42%, Corpse Explosion 42%, curses 10% |
| deep 3 | 262 | 1,286 | 1,490/1,369 | 1,402/1,375 | ×0.97 | Corpse Explosion 74%, Revive 8%, curses 7% |
| deep 3 ×1.35 | 354 | | 1,064/985 | 1,146/1,074 | ×1.08 | Corpse Explosion 62%, Revive 17%, curses 10% |
| deep 4 | 249 | 833 | 927/760 | 890/842 | ×1.03 | Corpse Explosion 51%, Revive 20%, curses 18% |
| deep 4 ×1.35 | 336 | | 759/688 | 677/732 | ×0.97 | Corpse Explosion 38%, Revive 31%, curses 22% |

- **Batch/next against livecode:** ×1.02 at their tiers, ×1.16 past them (`live-heroes.ts --report --base livecode`; 95% range ×0.97-1.23 over both). His predicted live speed: about 1,000 a minute at his tier (his heroes' live 984 × 1.02), with the Paladin's 973 the lowest of the classes, where the others predict 1,443-3,090 on the same code (HOR-8025).
- **What stops him:** the timer, not deaths. He clears 6 of 8 runs at his tier and 4 of 8 past it, and dies 0.1 times a 1,000 kills (fire and lightning blows).
- **Why the others rose and he didn't:** batch/next's gear changes lifted the classes whose damage is the hero's own (HOR-7534's skill-damage pool, the Sorceress's masteries, the Assassin's weapon in her elements; the tempers at 40% of a roll, HOR-7514): ×1.07-2.16. His two engines aren't his gear's: Corpse Explosion blows up a share of the corpse's own life, and a revived monster strikes with its own blow, both as in D2. The Forge's cap (HOR-7782: 2 tempers a line, older items trimmed) also took deep 1's +skills from +70 to +51 (Revive's level 71 → 52; without the Forge both codes read him at 21), his Revive ×0.63 in `hero-damage.ts`, ×0.87 in play. Without the Forge his Revive reads ×2.27 on batch/next, its growth with gear's levels since HOR-7534.

### The archetypes (the ladder's kit)

Kills a minute, the median run of 2 seeds (their least and most):

| Build | T30 | T60 | T100 | Corpse Explosion's share (T30 / T60 / T100) |
| -- | -- | -- | -- | -- |
| Bone | 1,121 (1,076-1,165) | 596 (567-625) | 389 (371-407) | 83% / 83% / 92% |
| Poison Nova | 1,288 (1,228-1,347) | 677 (540-813) | 174 (64-284) | 88% / 87% / 67% |
| Summoner | 1,161 (1,158-1,164) | 759 (748-770) | 570 (556-583) | 79% / 73% / 57% |
| Amazon, Javazon | 471 (433-508) | 269 (202-336) | 160 (104-215) | |
| Amazon, Bowazon | 398 (317-479) | 232 (178-285) | 144 (119-168) | |

- **All three of his builds are one build:** Corpse Explosion deals 57-92% of each, Bone and Poison Nova included. In the kit he kills 2.4-2.9 times the Amazon at tiers 30-60. Without it:

| Build, no Corpse Explosion | T30 | T60 | T100 | Its damage at T60 | × of the build with it (T30 / T60 / T100) |
| -- | -- | -- | -- | -- | -- |
| Bone | 186 (140-232) | 97 (57-136) | 45 (21-69) | Bone Spirit 38%, Bone Spear 29%, Teeth 23% | ×0.17 / ×0.16 / ×0.12 |
| Poison Nova | 330 (237-422) | 155 (97-213) | 87 (40-134) | Poison Explosion 51%, Teeth 15%, Poison Dagger 13% (Poison Nova 16% at T30) | ×0.26 / ×0.23 / ×0.50 |
| Summoner | 389 (338-439) | 291 (287-294) | 243 (236-249) | Revive 74%, Bone Spirit 8%, Bone Spear 6% | ×0.34 / ×0.38 / ×0.43 |

- **Without it no build clears a tier** (0 of 18 runs, the Amazon's kit clears T30 in 2 of 4). The Summoner keeps a third to two fifths of his pace on Revive, Bone a sixth to an eighth on his bone spells; the Poison build's poison deals 60-75% of it, Poison Explosion first and Poison Nova a sixth at most. HOR-7947's reading holds: with Corpse Explosion in the build, poison deals a few percent of it; without, most.
- So the owner's "two viable archetypes on different main skills" isn't met: his main skill is Corpse Explosion in every build. Its damage is a share of the corpse's life, which grows with the monster's level, where his spells' and his army's are his own; in the kit it carries his pace past every other class's, and at depth, where his gear doesn't grow it and the level cut (his 99 over the corpse's) holds it, it stops where they go on.

## What was wrong against D2

Checked against skills.txt and D2's code: every damage skill and synergy, the summons, the curses that reach his damage, and how gear's +skills reach them.

| What | D2 1.14d | Here, before | Now |
| -- | -- | -- | -- |
| Amplify Damage's reach | ln12: 3 subtiles, +1 a level (113 px at his card's 1st level, 498 at its 8th) | 80 px + 10 a level (150 at 8) | D2's at his D2 level |
| Amplify Damage's length | ln34: 200 frames, +75 a level (14 s, 65 s) | 4 s + 0.5 a level (7.5 s at 8) | D2's at his D2 level |
| Decrepify's length | ln34: 100 frames, +15 a level (15.4 s at 20) | 7 s, at any level | D2's at his D2 level |
| Decrepify's cut to their blows | damagepercent -50 | to 0.6 | to 0.5 |
| Revive's walk | velocitypercent +50 | the monster's own | +50% |

- His D2 level for a curse is his card's share of D2's 20 points, and each of gear's +skills 4 D2 levels (`necromancer.ts` `curseD2Level`, `d2Damage.ts` `gearD2Levels`), as his own poison's length counts them since HOR-7947. An item's charge or proc casts D2's at its own level (HOR-5884). A curse deals no damage, so skills.ts already cast his at his card's and gear's levels together: the one deep hero holding Amplify Damage, at +62 levels, already covered his field (770 px for 39 s), and the three holding Decrepify (Amplify Damage evolved), whose 170 px and 7 s never grew, now hold it 95-165 s.
- **What is D2's or past it, and stays:** Teeth, Bone Spear and Bone Spirit's synergies (par8 15, 7, 6), Poison Nova's, Poison Explosion's and Poison Dagger's (10, 15, 20), all D2's. Corpse Explosion's blast is D2's (70-120% of the corpse's own life at its level, cut by his level over a higher corpse's, half physical; D2MOO SrvDo055), with Energy on top (the owner's call). A revived monster has three times its life (D2's +200%) and its own blow, and here also the tier's life (D2 rerolls it at its level and cuts it by his level over its own), Skeleton Mastery's 20% a level on both (D2's 5% life and 10% damage) and gear's +skills on its blow (D2's: none). Poison Nova poisons 3 s (D2's 2 s), and a weaker dose lengthens a stronger one (D2's does nothing). Bone Spear throws three spears and Bone Spirit eight (D2's one). Lower Resist is a passive on every monster. Nothing here is under D2 but the five rows above.
- **Poison:** Poison Nova's poison a second is 0.92 of Bone Spear's hit, D2's 1.06 at 20 points: its own number is D2's. Its fall with depth is D2's one dose at a time (a monster loses one dose's rate however many land) against monster life growing about as the tier squared, with Corpse Explosion carrying the build at every tier.

## After

### The live heroes

Kills a minute, each seed, and each hero's after over before (both seeds):

| Hero | Tier | Before | After | × |
| -- | --: | -- | -- | --: |
| deep 1 | 335 | 515/467 | 536/486 | ×1.04 |
| deep 1 ×1.35 | 452 | 471/444 | 409/389 | ×0.87 |
| deep 2 | 284 | 829/713 | 786/769 | ×1.01 |
| deep 2 ×1.35 | 383 | 695/451 | 645/525 | ×1.04 |
| deep 3 | 262 | 1,402/1,375 | 1,510/1,341 | ×1.02 |
| deep 3 ×1.35 | 354 | 1,146/1,074 | 1,125/992 | ×0.95 |
| deep 4 | 249 | 890/842 | 1,028/894 | ×1.11 |
| deep 4 ×1.35 | 336 | 677/732 | 678/669 | ×0.96 |

- **Against livecode:** ×1.07 at his tier and ×1.10 past it (before ×1.02 and ×1.16), ×1.08 over both (95% range ×0.96-1.23; before ×1.09, ×0.97-1.23). His predicted live speed: about 1,050 a minute at his tier (before about 1,000), still with the Paladin's 973 at the bottom of the classes' 1,443-3,090.
- **Deaths and clears:** 0.1 → 0.0 a 1,000 kills at his tier, 0.1 at ×1.35; cleared 6/8 → 6/8 at his tier and 4/8 → 2/8 past it (the two seeds' spread: the same heroes cleared 4/8 on livecode).
- **His damage:** Corpse Explosion 54% (55% before), Revive 23% (22%), curses 14% (14%) at his tier; past it 43%, 33%, 17% (42%, 34%, 15%). Their curses already reached the field (Amplify Damage with gear's levels, or Decrepify renewed every few seconds), so Decrepify's longer hold and Revive's walk move them within the seeds' spread.

### The archetypes

Kills a minute, the median run of 2 seeds (their least and most), before → after:

| Build | T30 | T60 | T100 |
| -- | -- | -- | -- |
| Bone | 1,121 → 1,165 (1,140-1,189) | 596 → 592 (551-632) | 389 → 329 (325-333) |
| Poison Nova | 1,288 → 1,364 (1,312-1,416) | 677 → 657 (547-766) | 174 → 203 (112-293) |
| Summoner | 1,161 → 1,140 (1,117-1,162) | 759 → 723 (670-776) | 570 → 552 (508-596) |
| Bone, no Corpse Explosion | 186 → 185 (130-240) | 97 → 98 (60-136) | 45 → 46 (25-66) |
| Poison Nova, no Corpse Explosion | 330 → 300 (218-382) | 155 → 145 (91-198) | 87 → 81 (43-119) |
| Summoner, no Corpse Explosion | 389 → 367 (354-379) | 291 → 316 (305-327) | 243 → 208 (165-251) |

- **Kills:** within two seeds' noise at every tier, with and without Corpse Explosion. A build Corpse Explosion carries isn't raised by a wider curse, and without it the builds' own spells and army stay where they were.
- **Deaths:** the same at T30 (1 → 1) and T60 (15 → 19), and without Corpse Explosion fewer (8 → 2 over 18 runs). At T100, past the kit's wall (it clears none there with or without), more: 5 seeds of the Poison and Summoner builds died 45 times before and 85 after, 0 to 19 a run, mostly to Lightning Enchanted bolts. Played again with Decrepify's old 7 s alone (everything else of the branch kept), the Poison build died 13 times against 18 before and 39 after, and two of its seeds played to the kill as before: Decrepify's longer hold is what moves its deaths. The Summoner died 54 times so, as many as after: his are the seeds' spread (Revive's walk or noise). The live heroes, who all hold Decrepify, died as before (0.1 → 0.0-0.1 a 1,000 kills). How a longer slow and a halved blow lose the bot more lives isn't found; see what waits on the owner.

### The control

The two deepest live Amazons (T870 and T847), before and after, 2 seeds each: 1,141/1,364 and 1,061/1,357 kills a minute on both, ×1.00, the same runs to the kill. Nothing of the branch reaches another class's own hero (an item's Amplify Damage or Decrepify does, at D2's numbers at its level, as an item's skill does since HOR-5884; neither Amazon wears one).

## What waits on the owner

- **The band, by the numbers.** His deep heroes predict about 1,050 a minute (1,000 before), inside the owner's 700-1,000 band at its top; the Amazon 1,881, the Druid 1,748, the Sorceress 2,040, the Barbarian about 3,090 on the same code (HOR-8025). He isn't under the band: batch/next's gear changes lifted the others past it, and none of them reach Corpse Explosion or Revive, as D2's gear doesn't. Bringing him to their 1,750-2,000 is a raise of ×1.7-1.9 on his deep pace, which nothing of D2's left under its numbers gives (above). Either the others' rise is the release's and the band moves with it, or it's to be undone; that's the owner's call, as HOR-8025 said.
- **Corpse Explosion is every build's main skill** (57-92% of the kit's Bone, Poison Nova and Summoner, 31-74% of the live heroes), so his two archetypes are one. The 40% rule allows it to come down with his other skills raised so each build spreads; on the kit's numbers his own engines without it kill 0.12-0.50 of the build with it (Bone ×0.12-0.17, Poison ×0.23-0.50, Summoner ×0.34-0.43), so the raises would be large: a rebalance of the class, not a fix, and his deep players' builds (all Corpse Explosion with Revive) would move most. For the owner to choose whether and how far.
- **Revive's count with gear's +skills, D2's** (skills.txt petmax `lvl`, soft points in): the game keeps a skill's count at its card's (HOR-901) and grows its revived monsters' blows instead (×10 at +10, past D2's none). Played as a scratch build with the count at 20 (or Legion's 30) times (20 + gear's levels) / 20 on the four deep heroes: ×1.06 at their tier and ×1.10 past it (the Revive-heaviest, deep 1, ×1.17), predicted about 1,100 a minute. A reversal of HOR-901 for one skill, and not the gap.
- **Decrepify's D2 hold and the bot's deaths at T100** (above): the kit's Poison build dies about twice as often past its wall with Decrepify holding D2's 15-23 s instead of 7 s, mostly to Lightning Enchanted bolts, kills the same; the live heroes don't. It's built as D2's; if the owner reads the bot's deaths as the game's, Decrepify's hold is the one line to look at.
- **Seen, not changed, past D2 in his favour:** Decrepify's reach 170 px (D2's 6 subtiles, 136), Bone Spear's three spears and Bone Spirit's eight (D2's one), Poison Nova's 3 s (D2's 2 s), a weaker poison lengthening a stronger one, Skeleton Mastery's 20% a level on a revive (D2's 5% life, 10% damage), a revive's tier life and its blow growing with gear's +skills. Cutting any would be a nerf outside the 40% rule.
- **Not proposed:** lifting Corpse Explosion's level cut past D2's levels (his 99 over a T335 corpse's 420 is ×0.24, and it would grow his blast with the tier, against the rule of the same hero at every tier), or anything that grows with the tier.

## How sure

- Four live heroes, one archetype, two seeds each: a hero's ratio moves ±10-25% between seeds, so the class's ×1.02 → ×1.07 is noise's size. The archetypes' two seeds a tier read the same way; the deaths at T100 took five.
- The livecode runs were played with main's own harness (`--root` a worktree of origin/main), as HOR-8025's, so its runs and batch/next's may part on harness changes since; both labels play the same picks and seeds.
