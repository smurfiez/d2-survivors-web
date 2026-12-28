# The Necromancer to par (HOR-2963), 24 Oct 2026

The Necromancer trailed: liveIndex 0.50, botIndex 0.76 ([the state](2026-10-24-state.md)). Only 4% of the players with a Normal clear had a Hell clear, and none had cleared Terror 20, while the bot's smart careers killed Hell's Baal 3 times in 4. This record is why, and the three buffs that came of it. Measured on this Mac in Node, against the merge base `35ccaa01` (batch/next), the same day.

## What players pick

The live boards of 24 Oct, the Necromancer's runs on each (`/api/leaderboard/stats?board=`):

| Held by | Normal | Nightmare | Hell |
| -- | --: | --: | --: |
| Revive | 74% | 78% | 89% |
| Raise Skeletal Mage | 62% | 67% | 81% |
| Bone Spirit | 54% | 73% | 85% |
| Blood Golem | 32% | 9% | 7% |
| Fire Golem | 25% | 64% | 67% |
| Poison Nova | 19% | 52% | 67% |
| Vitality | 32% | 59% | 96% |

Nearly every Necromancer plays a summoner: Revive's skeletons and revived monsters beside the mages and a golem, with Bone Spirit or Poison Nova. The bot plays the same army: its smart build ends on Revive, the mages, Fire Golem, Bone Spirit and Poison Nova, and its Summoner build is the players'. The Summoner killed Hell's Baal once in 4 careers in the 24 Oct one-tree evaluation, and none in 4 in this record's merge base. In the merge base the bot's attribute cards went to Strength or Energy by whichever raised what led at the time, so most careers ended split between the two (cause 1).

## Why he trails, by impact

**1. His army split over two stats (broken).** A skeleton's, a revive's and the Clay, Blood and Iron Golem's blow took the hero's physical pool alone (`combat.ts` `power`), which only Strength raises. His mages, his Fire Golem and every spell he has take Energy. So a summoner's army had one half unscaled whichever stat he raised. Each skill alone on the ladder's Summoner hero at Hell (`tools/balance/ladder.ts`: level 86, Hell's gear, his points 3 to 1 on the stat and Vitality), in the Node arena:

| At Hell, alone | Energy hero, horde / boss | Strength hero, horde / boss |
| -- | --: | --: |
| Revive | 42k / 46k | 130k / 151k |
| Blood Golem | 49k / 3.1k | 148k / 10k |
| Raise Skeletal Mage | 65k / 27k | 17k / 6.8k |
| Fire Golem | 346k / 6.1k | 91k / 1.5k |

The Energy hero's physical power was 1.40 there, his fire 5.67. AUTO STATS put a summoner whose skeletons led on Strength (HOR-2383), which left his mages and golem at a quarter, and it's off by default. A player who spends on Energy, as the card's "+5% fire, cold, lightning, poison and magic damage" invites a caster to, had his skeletons and three golems at a third. This is also Blood Golem's 5.6× gap to Fire Golem: physical against Energy-powered fire (×4), and Fire Golem's Holy Fire on everything near it. Blood Golem works as written: it strikes, splashes and heals.

**2. His summons kept their Normal life on every difficulty.** D2 1.14d's monstats marks his summons NoRatio, so each takes its own Nightmare and Hell life: a skeleton 21, 30 and 42, a mage 61, 88 and 123, Clay Golem 100, 175 and 275, Blood, Iron and Fire Golem about 3.2 times on Hell. Here they had their Normal life everywhere, while the horde's blows grow some fifteen-fold to Hell (an act's weighted mean blow: 11-23 on Normal, 109-193 on Nightmare, 273-361 on Hell, up to 668 at Terror 20). A summon crowded by four takes 1.5 blows a second (`minions.ts` HURT_SHARE). Revive's skeleton with Skeleton Mastery 5 has about 770 life: it lasted about 27 seconds in a crowd in Normal's Act V, 2.7 on Nightmare and 1.4 on Hell. A mage (about 240) lasted 0.4 seconds on Hell. Revived monsters were fine: theirs is their corpse's life three times. HOR-2660's player saw it: from a certain difficulty on, his summons stopped doing damage. Normal to Nightmare is where he loses the most players, 13% against a median class's 34%.

**3. Poison Nova is a horde skill, not a broken one.** Alone at Hell and Terror 1 it clears 1.35 times the median skill's horde, and deals 0.15 times its boss damage. A monster carries one poison, the strongest (D2's rule, `afflictions.ts` `poison`), so a boss takes one nova's dose. Players hold it beside Revive, the mages and Bone Spirit, which take the bosses: 67% of Hell clears. The state's ×1.5 (its P4) would take its clear to twice the median and its boss to 0.2, so it's left as it is.

**4. His own life, from Hell on.** The owner asked (24 Oct) for survival to be weighed for the trailing classes, a buff approved in principle even where it leaves D2. The hero guard (`tools/balance/hero-guard.ts`: the ladder's heroes against every stage's blows) puts his life at 0.84-0.88 times the median class's on Normal and Nightmare and 0.76 from Hell on, and the worst uniques' blows (the 90th percentile's) felled him in 0.43-0.61 times as many as the median hero from Hell on: at Terror 20, half a blow. The careers of the 24 Oct evaluation give him 667 life at level 74 and 1,132 at 86, with the Sorceress the least of the seven. What hits him there: missiles, 76-87% of what he takes and a third to a half of it Lightning Enchanted elites' bolts. The bot's careers died about as often as the median class's (3.0 a run on 24 Oct, 3.5 in this record's merge base), since it kites; players pick the Vitality passive in 32% of Normal clears and 96% of Hell's.

**5. Not causes.** Corpses and curses: nothing found.

## What changed

- **His summons take his spell power** (`necromancer.ts` `skeletonHit`, `golemHit`, Revive's blow, Iron Golem's Thorns: `combat.ts` `spellPower`). Energy raises a physical summon's blow as it raises his spells, and Strength still adds to it, so no build loses anything. AUTO STATS puts a Necromancer Summoner on Energy. His Energy card and the stats panel's Energy say "The Necromancer's summons strike harder too".
- **His summons take D2's life on each difficulty** (`necromancer.ts` `SUMMON_LIFE`): monstats' Nightmare and Hell MinHP over Normal's. A Terror tier is Hell's.
- **His life a level and a point of Vitality are the median class's** (`life.ts` CHARSTATS: 8 and 12 fourths, the Amazon's, the Assassin's and the Paladin's, where D2's are 6 and 8), as the Sorceress's in HOR-2962. A departure from D2, the owner's call. In the hero guard his life is 0.99 times the median class's from Hell on (1.09-1.12 on Normal and Nightmare), and the worst uniques' blows fell him in 0.56-0.79 times as many as the median hero's.

## After

Played in Node on 24 Oct, Necromancer only, `--workers 2 --max-load 16`, each side in its own worktree:

- careers: `matrix.ts --classes necromancer --builds smart,necromancer:summon --difficulties normal --career --minutes 240 --career-deaths 3 --timeout 100 --runs 4 --modes kite --equip`;
- the push: `matrix.ts --classes necromancer --builds smart,necromancer:summon --difficulties normal --equip --from-save terror --climb --minutes 120 --timeout 60 --max-memory 6144 --runs 4 --modes kite`, on both sides from the merge base's own career heroes (`--checkpoints` its folder), so the code is all that differs. No Summoner career of the merge base reached Hell's Baal, so the push has the smart build's heroes alone.

The merge base `35ccaa01`, the summons alone (`9305949d`) and all three changes (`c90770e3`):

| | Merge base | Summons | All three |
| -- | --: | --: | --: |
| Summoner careers that killed Hell's Baal | 0 of 4 | 2 of 4 | 2 of 4 |
| Summoner deaths a career (Normal, Nightmare, Hell) | 3.75 (0.75, 1.5, 1.5) | 3.5 (2.0, 1.0, 0.5) | 2.25 (0.5, 1.0, 0.75) |
| Summoner's summons standing, Nightmare / Hell | 14 / 20 | 31 / 42 | 35 / 46 |
| Smart careers that killed Hell's Baal | 2 of 4 | 1 of 4 | 2 of 4 |
| Smart deaths a career | 3.25 | 3.0 | 4.0 |
| Push, tiers reached | 14, 17, 18, 18 | 5, 6, 18, 18 | 17, 17, 18, 18 |

- **The Summoner, what players play, now gets there.** The merge base's four Summoners ran out of lives on Nightmare or in Hell's Act I. Two of four kill Hell's Baal with the changes, and the final four die 2.25 times a career, the merge base's 3.75. On Nightmare and Hell twice as many of his summons stand.
- **The smart build is unchanged within its noise.** It plays a summoner too (Revive, the mages, Fire Golem, Bone Spirit, Poison Nova). Four careers a side, unseeded, move one Hell's Baal either way. Its extra deaths in the final four came on Nightmare.
- **The push, from the same heroes:** kills a minute +7% (1.1 standard errors) and minutes a tier cleared 1.6% fewer (1.5), neither MOVED by the gate's 2.5 (`pushBaseline.ts`). The summons-only side lost two climbs at tiers 5 and 6 to Willowisps' lightning bolts of 2,500 in a tier's Act IV, and a class's tier reached moves about 7 tiers either way on the same code (`pushBaseline.ts`); the final side reached 17-18 on all four.
- **The arena** (the ladder's heroes, this branch against the merge base the same day): Revive 0.95 → 2.98 times the stage's median skill, Raise Skeleton 0.42 → 1.33, Blood Golem 0.19 → 0.61, Iron Golem 0.18 → 0.59, Clay Golem 0.13 → 0.42; his spells as they were. The Summoner build's boss damage went from 0.55-0.66 times the stage median to 0.92-1.27, its kills unchanged; Bone and Poison Nova as they were. A Strength-built summoner's skeletons already dealt the new numbers: the change ends the split, it adds no new ceiling to Revive.
- **Not measured:** the live boards, until a release. The golems' new life shows in careers, not in the arena, which never strikes a summon.

## Left as it is

- Poison Nova (above).
- The golems' boss damage, 0.6 times the median's: one body striking once a second, D2's.
- A summon's skill description still shows its Normal life on every difficulty.
