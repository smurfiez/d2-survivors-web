# Why the Barbarian is twice as deep, and every class's Lure (HOR-8664), 26 Nov 2026

The owner, 25 Nov: the Barbarian is clearly the strongest class on the live boards. Don't nerf him. Raise the classes behind him so every class is a valid choice at high Terror tiers, with good synergies, and with no damage or defense that grows with the tier ("no fake damage or survivability"). This record is the night's measurements; the change is on branch `claude/balance-night`, not merged, not released.

## In short

- **The gap is damage, and it's big.** The median of each class's 8 deepest live heroes: Barbarian about 1,300, Amazon about 660, Sorceress and Paladin about 420, Druid and Necromancer about 330, Assassin about 210. Every one of those heroes clears at 1,300-1,800 kills a minute, so a class stops where its damage stops: the Barbarian's deepest deal 6-14 billion a second, the deepest Sorceress, Necromancer and Assassin 0.6-1.1 billion.
- **The Barbarian's engine is three of his kit's pieces together, none of them tied to the tier:**
  - Grim Ward's Lure: its totem's reach grows 6 a level with no ceiling (`barbarian.ts` `wardRadius`), so at the levels deep heroes reach (70-80) it draws most of the screen onto one spot, for about 30 s at a time.
  - Lacerator's and Double Throw's Return: every axe flies through every monster and back, 42% a hit, 6 axes a throw from both hands. On a pile of 100 monsters that's hundreds of hits a throw.
  - Battle Cry: +4% damage taken a level, no ceiling (`battleCryAmp`): +300% or more at his levels.
- **Lure is what makes it work.** Played without it (Dread Ward in its place), the two deepest Barbarians lost 15-40× their pace and died 3-8 times a run; standing, their damage at T2400 fell from 14-18 billion a second to 0.4. In play their Lacerator deals 230-620× what the character screen reads for one monster.
- **No other class had a Lure of that law.** The Necromancer's Attract Lure stood 4 s at 220 at every level; the Druid's and the Sorceress's pulls ride their missiles at 50-60 reach; the Amazon, the Assassin and the Paladin had none.
- **The change: every class's Lure by Grim Ward's law** (`classes/lure.ts`), in a skill of its own kit, each at the level gear's +skills raise that skill to. It lifts the six classes' damage on a full field 1.3-5× at T2400, where the Barbarian, unchanged, stays as he is.

## How it was measured

- **The heroes:** each class's 8 deepest live heroes, one a player, off the public leaderboard on 25 Nov (`live-heroes.ts --pick --deep 8 --api`): 56 heroes, all on live's code. No player is named here.
- **The character screen's read** (`hero-damage.ts`): each skill's damage on one monster that resists nothing, against what the hero's run record says each skill dealt live.
- **The wall test** (`live-heroes.ts --play`): each hero with her build, gear, charms, Charsi's ranks, Cain's gifts and mercenary, at her best tier and at 1.5× and 2× it, 2 seeds, 99 Resurrects, the bot by her archetype, in Node on the Mac. Live code is `origin/main` (23f77a468, live's 20261125.1); new is the branch. Read by clear time, not kills a minute: near the waves' pace kills a minute barely moves while the clear does ([2026-11-17-terror-pace.md](2026-11-17-terror-pace.md)).
- **The standing test** (`--play --god --step`): the hero standing, monsters' blows doing nothing, her damage a second on a full field, at T1200 and T2400 for every class. It reads damage alone, not the bot's steering or survival.
- **The new option in each build:** the heroes don't hold the new options, so each class's three deepest got its Lure in place of their least-dealing damage skill, as a player would take it. The Necromancer and the Sorceress already held Attract and Blizzard; the Paladin's third deepest already held Conversion.

## The live boards, 25 Nov

| Class | 8 deepest tiers | Their damage a second | What deals it |
| -- | -- | -- | -- |
| Barbarian | 1,101-1,743 | 6.0-13.9B | Lacerator 57-67%, Frenzy, Double Throw, Crushing Blow |
| Amazon | 595-950 | 1.4-3.1B | Lightning Fury, Widowmaker, Guided, Freezing and Ice Arrow |
| Paladin | 357-990 | 0.4-2.7B | Passion, Zeal, Holy Charge |
| Druid | 282-792 | 0.2-3.0B | Fury, Shock Wave |
| Sorceress | 359-617 | 0.5-1.7B | Static Field 50%, Meteor |
| Necromancer | 262-386 | 0.3-0.7B | Corpse Explosion 46-78%, Revive |
| Assassin | 183-374 | 0.1-0.9B | Royal Strike, Dragon Flight, Dragon Tail |

Every deep Barbarian plays the same build: Grim Ward with Lure, Battle Cry with Contagion, Lacerator and Double Throw with Return. Damage a second over the tier's monster life comes out about the same for every class (3,000-6,000 a million), so the tiers follow damage.

What a skill deals in play over what the character screen reads for it on one monster: Lacerator ×230-620; the Druid's Fury ×125-1,600 (it strikes everyone in reach); the Amazon's arrows ×10-22; the Paladin's Passion ×1-4; the Assassin's martial arts ×0.3-2.6.

## The Lure experiment

The two deepest Barbarians and the two deepest Druids, on live code, at their tier, 2 seeds; then the same heroes with their pulls swapped out (the Barbarian's Lure for Dread Ward; the Druid's Vortex and Maelstrom for Gale and Firenado). Kills a minute (deaths):

| Hero | With | Without |
| -- | -- | -- |
| Barbarian, T1743 | 128 (0), 490 (0) | 18 (7), 9 (3) |
| Barbarian, T1610 | 348 (0), 808 (1) | 25 (6), 21 (8) |
| Druid, T792 | 1,040 (1), 901 (5) | 1,358 (1), 762 (5) |
| Druid, T694 | 1,205 (2), 994 (18) | 1,056 (0), 758 (6) |

The bot plays the Barbarian far below his players (it always has: 0.37 of them on 31 Oct), so read the ratio, not the pace. The Druid's pulls are small and don't move him: his Fury already strikes everyone in reach.

## The change

One law for every class's Lure (`classes/lure.ts` `lureAt`): Grim Ward's. Its reach is 1.5 × (110 + 6 a level), it pulls each monster in 30 every half second, and it stands 0.7 × (5 s + 0.5 s a level). The level is the one gear's +skills raise the skill to, as Grim Ward's is. A skill cast often raises one at a time, as a totem stands: a Mind Blast every 1.8 s raising its own each time drew a dozen piles pulling apart.

| Class | Where | What it was |
| -- | -- | -- |
| Necromancer | Attract's Lure: its bone totem draws by the law | 220 and 4 s at every level |
| Assassin | Mind Blast's Compel (new): the blast stuns none and deals 75%, and its middle draws the pack in | Wide Mind |
| Assassin | Blade Fury's Return: Lacerator's, 6 blades through every monster and back, 42% a hit | 4 blades through three each way, 82% |
| Paladin | Conversion's Beacon (new): the converted monster draws the monsters around it while it fights for him | Redeemed |
| Amazon | Valkyrie's Lure (new): the monsters around her are drawn in to her while she stands | Huntress |
| Sorceress | Blizzard's Vortex: the storm's middle draws by the law | each shard drew what it hit 14 toward the middle |
| Druid | Hurricane's Eye Wall: its eye draws the monsters around him in, into the tighter storm and his werewolf's reach | the tighter storm alone |

The Barbarian is unchanged. Nothing reads the tier. Three options are replaced (Wide Mind, Redeemed, Huntress): a save holding one gets its point back (`skillModSave.ts`), and the leaderboard's rules list the game's options (`rules.ts` `SKILL_MOD_NAMES`), so runs from an older build holding one are refused; the release that ships this is a balance release.

## The standing test, T2400

Damage a second on a full field (the field 100-130 monsters for all but the Paladin's deepest), live code against the branch, each class's two deepest:

| Hero | Live | New | × |
| -- | --: | --: | --: |
| Barbarian 1, 2 | 14.4B, 17.6B | the same | 1.00 |
| Paladin 1, 2 | 8.3B, 1.8B | 35.9B, 9.0B | 4.3, 5.2 |
| Amazon 1, 2 | 9.3B, 9.5B | 14.5B, 13.9B | 1.56, 1.47 |
| Druid 1, 2 | 9.9B, 9.9B | 14.5B, 13.1B | 1.47, 1.32 |
| Assassin 1, 2 | 8.0B, 1.7B | 11.7B, 3.3B | 1.46, 1.87 |
| Necromancer 1, 2 | 5.0B, 4.6B | 11.6B, 9.3B | 2.31, 1.99 |
| Sorceress 1, 2 | 8.4B, 6.9B | 10.9B, 10.3B | 1.29, 1.49 |

Against the Barbarian's (16B, the two's middle), the others' deepest stood at 0.3-0.6 of him on live code and stand at 0.65-0.9 on the branch, the Paladin's deepest past him. The builds that also take a skill passing through every monster (the Sorceress's Ice Bolt Return, the Amazon's Multiple Shot Return, the Assassin's Blade Fury Return) read the same as the heroes' own builds: their own builds' area skills already reach a pile.

The Barbarian taken apart in the same test (live code, T2400): without Battle Cry his two deepest deal 13.1B and 6.1B (×0.91, ×0.35); without Lure (Dread Ward in its place) 0.41B and 0.44B (×0.03): less than any other class's deepest on live code. Lacerator's Return axes fly a third as far, so without a pile they find few monsters; Lure is nearly all of his depth.

At T1200 the same test reads the Necromancer ×1.9-2.3, the Paladin ×2.4-10.7 and the others ×1.1-1.4; the Barbarian's and the Paladin's fields there run below the waves' pace, so T2400 is the read.

## The wall test

Each class's three deepest, 2 seeds, deaths in, live code against the branch. A run that ran out its 10 minutes counts by its kills: its clear time is what it took over the kills a clear needs.

| Class | Tier | Cleared, live | Cleared, new | Clears × faster |
| -- | -- | --: | --: | --: |
| Necromancer | her own | 4 of 6 | 6 of 6 | 1.45 |
| Necromancer | 2× | 0 of 6 | 1 of 6, the rest near | 2.05 |
| Paladin | her own, 2× | mixed (see below) | | 1.65, 1.44 |
| Druid | 1.5× | 1 of 6 | 6 of 6 | 1.59 |
| Amazon | 1.5× | 0 of 6 | 5 of 6 | 1.45 |
| Assassin | 1.5× | 5 of 6 | 6 of 6 | 1.17 |
| Sorceress | 1.5× | 5 of 6 | 6 of 6 | 1.15 |

- The Paladin's third deepest (a Hammerdin) went from never clearing to clearing (×4-6); his two deepest played no better in the bot's hands, though they stand 4-5× stronger in the standing test. The bot plays the Paladin at half his players (31 Oct).
- Deaths stayed low on both sides; the Sorceress's 2× runs died most (5-22 deaths in some seeds, on both codes).
- The Necromancer's and the Paladin's rows were played before the fix below; the four classes at 1.5× after it.

**A fault found and fixed on the way.** A skill that deals damage casts at its card level (`skills.ts`), not the level gear's +skills raise it to, so Mind Blast's, Blizzard's, Hurricane's and the Valkyrie's Lures first drew at level 1-8's reach. And a skill cast every second or two raised a new Lure each time, a dozen piles pulling apart. Each now reads the raised level, and a skill's Lure stands one at a time. Before it the four read ×1.0 in the standing test; after it, ×1.3-1.9.

## The Necromancer, 26 Nov (the owner's morning calls)

The owner, 26 Nov: bring HOR-8038 (Amplify Damage, Decrepify and Revive as D2's) onto this branch; Revive's count grows with gear's +skills; explore his bone spells as a second engine on the pile, and poison. Measured on the branch with HOR-8038 (b98456c53) and Revive's count (fe942f16f).

- **Decrepify's D2 hold, re-checked with the Lures in** (`depth.ts`, the ladder kit, T100, 12 seeds, before and after HOR-8038): the Poison build died 70 times before and 74 after, the Summoner 94 and 97. The doubled deaths of 15 Nov don't come back; the Poison build's kills read ×0.86, seed by seed ×0.32 to ×1.92.
- **Revive's count** (`necromancer.ts` `reviveCount`): standing, the three deepest live Necromancers with Attract's Lure deal ×1.08-1.25 at their own tiers (T342-386) and ×1.6-2.2 at T1200. Each run took the same real time with the larger army (12-35 s).
- **The wall test** (his three deepest in their own builds, Attract's Sacrifice as they hold it, at their tier and ×1.35, 2 seeds, against live): ×1.01 at their tier, ×1.15 past it (×1.08 over both, 95% range ×0.99-1.17); cleared 5 of 12 on live code, 7 of 12 on the branch; no deaths on either.

### What carries him at depth: Revive, and it grows with the tier

Standing at T1200 (his three deepest, Attract's Lure), Revive deals 82-93% of his damage before the count's change and 93-98% after; Corpse Explosion 2-8%. A revived monster strikes with its own blow at its tier (`reviveOne`: its hit times `Fallen.might`, the tier's climb in it, HOR-5249) and has the tier's life; Corpse Explosion blows up a share of the corpse's life. Both are D2's own rules, and they are the only engines of any class that grow with the tier. On the branch his damage at T1200 (4.7-6.1B, 2.7-3.1B before the count) stands level with the Barbarian's there (5.2-5.3B), through that engine.

### His bone and poison spells alone

The same heroes with no summons, no Corpse Explosion and no Iron Maiden (each a monster's own damage), standing:

| Build | His tier | T1200 | Its damage |
| -- | --: | --: | -- |
| Bone (Bone Spear's Boomerang, Bone Spirit, Teeth) | 116M | 137M | Bone Spear 69-80% |
| Poison (Poison Nova, Poison Explosion, Poison Dagger) | 39-48M | 51-65M | Poison Explosion 63-76% |
| The Barbarian's two deepest, for scale | | 5.2-5.3B | Lacerator 50-58% |

So his own spells deal 1/38 (bone) to 1/90 (poison) of the Barbarian's damage at T1200. On one monster they're near: the character screen reads Teeth 7.3M a second and Bone Spirit 5.1M against Lacerator's 17.7M. The gap is in how many monsters a hit reaches and what amplifies it: Bone Spear hits for 84k, three spears a cast; Lacerator for 754k, six axes from each hand through the pile and back, and Battle Cry adds +300% or more.

Two level-based levers, played as a scratch build (never committed) on the pure builds at T1200:

| Lever | Bone | Poison |
| -- | --: | --: |
| none | 137M | 51-65M |
| Boomerang throws six spears (Lacerator's six) | 219-253M (×1.6-1.8) | – |
| Amplify Damage also curses every damage by Battle Cry's law (+15% and 4% a level) | 281-293M (×2.0-2.1) | 96-117M (×1.8) |
| both | 439-482M (×3.2-3.5) | 96-117M |

Both together leave bone at 1/11 of the Barbarian and poison at 1/50. A curse on every damage would also multiply Revive and Corpse Explosion, which already stand level with him. What's left of bone's gap is Bone Spear's hit (84k against Lacerator's 754k at their heroes' levels), which only a faster growth with gear's +skills would close, a rework of his spells rather than a lever. Poison's one dose at a time (the stronger dose wins, as D2's) holds Poison Nova to its rate on each monster however many casts land. None of this is built; it waits on the owner.

## What's left

- **Battle Cry's curse has no ceiling** (+4% a level), nor does the Assassin's Cloak of Shadows' (+3% a level). No other class has one. Left as they are: the owner's 15 Nov call to bend Cloak's curve past level 20 (HOR-8037) was made when the Assassin led the beta; she is the lowest class now.
- **Lacerator carries 57-67% of every deep Barbarian's damage**, past the 40% the rules allow before a skill comes down. The owner, 25 Nov: no Barbarian nerf.
- **Survival at depth** isn't in the standing test. The wall test has it, with the bot's steering, two seeds a hero.
- **Not measured:** more seeds; the Druid's second archetype; the Paladin's Hammerdin with Beacon at depth.
