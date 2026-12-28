# The mercenary's auras on the summons (28 Oct 2026)

HOR-3581. A player's report: the desert mercenary's aura doesn't reach the Necromancer's minions. The 28 Oct leaderboard read named it the open lever for a second Necromancer build: 60-83% of heroes hire the Act II mercenary for his aura, and a summoner got only part of it. Played on the owner's Mac, in Node, on the owner's 1.14d extraction.

## What D2 does

D2 1.14d's party auras (Might, Prayer, Defiance, Thorns, Blessed Aim, Concentration, Fanaticism, the resist auras, Vigor, Salvation, Cleansing) have skills.txt aurafilter 0x12003: players, monsters and allies. The aura's area pass resolves a monster to its owner before the ally check, so a summon counts as its owner: every summon within the aura's radius of its bearer takes it, as the hero does. Meditation's filter is 0x12001, players alone. No summon in monstats.txt has NoAura. (Read in redivivus's area-effect pass and ally check; written fresh here.)

## What the game did, and what it does now

- **Before:** an aura from her side (her mercenary's, his gear's, her gear's) lifted the hero alone (`Player.auraLifts`). Might's, Concentration's and Fanaticism's damage still reached her summons, because a summon's blow is priced from her power, as she raises it and at every cast after, and she stands within her mercenary's reach whenever her summons do (his auras reach 22 to 54 subtiles, 500 to 1,200 units; summons fight within 380 of her). Defiance, Prayer, Thorns and Fanaticism's attack speed reached no summon.
- **Now** (`classes/paladin.ts` `liftsAt`, `minions.ts`): each summon takes the lifting auras whose D2 radius of their bearer it stands in, the strongest of each, every frame. Defiance takes its Damage Reduced off what the crowd does it; Prayer heals it as much a second as it heals her; Thorns sends each monster that hurts it its share back at her physical power; Fanaticism hastens its attacks. The damage auras keep reaching them through her power, so nothing counts twice. Blessed Aim is D2's Attack Rating, and a summon's every blow lands here: nothing to lift. The resist auras, Salvation and Cleansing have no element to act on in the crowd's hurt. The Valkyrie is never struck: his damage auras reach her through her power as she thrusts, as before.

The genre's side: a summoner leans on an army that has to stand in the horde, and his mercenary is the only party he has. D2's rule makes the Act II hire a summoner's pick, as it is in D2, and only buffs.

## The measure

The summon Necromancer's careers die in Normal (24 Oct one-tree careers), so no summoner hero reaches Hell. The heroes are the 27 Oct balance gate's careers (`c678813b`, smart+equip, 3 a class), at Hell's start and past Hell's Baal, with their skills swapped for the summon build's and everything else kept: level 83-92, their gear, passives and Charsi's ranks.

- **Necromancer:** Raise Skeleton 8, Raise Skeletal Mage 8, Revive, Fire Golem, Corpse Explosion 8, Amplify Damage, Life Tap 8, Bone Prison, and in Terror Decrepify and Attract. His passives already held Skeleton Mastery, Golem Mastery and Summon Resist at 5.
- **Druid:** Raven 8, Poison Creeper 8, Oak Sage 8, Summon Grizzly, Vines, Spirit of Barbs, Tornado, Hurricane, and in Terror Armageddon and Molten Boulder. His passives held Ravenlore, Spirit Keeper and Vitality at 5.

`matrix.ts --classes necromancer,druid --builds summon --equip --modes kite --from-save hell|terror --merc desert:jab,defiance --seed 1 --pin-math --runs 3` (Hell 35 minutes; a tier 12, its 10-minute clock), each tier's saves set to open at 10, 15, 20 and 25. Before: the merge base `125e82f8`; after: the same with this change, played the same evening. Defiance, because it's the pick this changes most for an army and the one a summoner would hire for it; with Might nothing moves, since its damage reached them before. 3 runs a cell: read the clears, not the decimals.

| | Necromancer before | after | Druid before | after |
|---|---|---|---|---|
| Hell: Baal slain / died | 0 / 2 | 1 / 1 | 1 / 0 | 0 / 0 |
| Hell: kills a minute | 356 | 344 | 320 | 330 |
| Tier 10 cleared | 3 of 3 | 3 of 3 | 2 of 3 | 3 of 3 |
| Tier 15 cleared | 3 of 3 | 3 of 3 | 1 of 3 | 2 of 3 |
| Tier 20 cleared | 1 of 3 | 2 of 3 | 1 of 3 | 2 of 3 |
| Tier 25 cleared | 0 of 3 | 0 of 3 | 0 of 3 | 0 of 3 |
| Summons' share of damage, tiers | 22-27% | 21-25% | 38-61% | 43-63% |

- **Tier clears:** 11 of 24 tier runs cleared before, 15 after; every gain is a run that ran out of clock before and cleared after, at tiers 10-20. Tier 25 is out of both builds' reach either way.
- **Deaths:** the Necromancer died 4 times in his 3 Hell runs before (two runs ended by it) and 3 times after (one); at tier 25, twice before and never after. The Druid didn't die in either.
- **Damage:** his summons' damage a second moved within the runs' spread, from −11% (the Necromancer at 25) to +25% (the Druid at 10): Defiance keeps the army standing, it doesn't hit harder. Corpse Explosion stays two thirds to three quarters of the Necromancer's damage, before and after.
- **Nothing else moved:** a hero with no summons, or no mercenary, plays as before: the change reads only sources from her side, and only on summons.

Runs: `/path/to/worktrees/hor-3581-runs/{before,after}`, heroes `hor-3581-heroes-{hell,t10,t15,t20,t25}` beside them (not in the repo).
