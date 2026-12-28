# The Assassin to par, 24 Oct

HOR-2964: why the Assassin trails deep in Terror, and the buffs that bring her up. Buffs only ([working.md](../working.md), "No nerfs from a D2 comparison"); the Paladin's lead is the bar, never cut. The owner decides on these numbers before anything merges.

**Verdict.** Four of her skills were broken, and they're fixed: the shadows, Mind Blast, Cobra Strike's blow and the Wakes' aim. The trap evolutions take 1.5 times D2's ratio on top. Her damage rose clearly: the bot's Hell kills a minute went from 55 to 94, and her deep-Terror build gains 7-11% in the arena. Her trap build's kills went from 0.31-0.38× the median build to 0.55-0.62×. **Her bot's Terror pace didn't move**: about 9 minutes a tier on both sides, against the other classes' 6.3, because a trap build spends about 3 minutes on each tier's boss. Closing that needs a change to how traps fight one monster, beyond what this ticket buffs (below, "What's left").

## How it was measured

Node harness, 24 Oct, `--workers 2 --max-load 16`, the shared lock held. Before is `35ccaa01` (batch/next) in a worktree of its own; after is the same commit with this change, played on the same day.

- **Career:** `matrix.ts --classes assassin --builds smart --modes kite --difficulties normal --equip --career --minutes 240 --career-deaths 3 --timeout 100 --runs 4 --seed 1`, each side its own.
- **Push:** `--from-save terror --climb --minutes 120 --timeout 60 --runs 4 --seed 1`. The after side starts from the before side's career heroes (`--checkpoints <before>/35ccaa01`), so each run is paired with the same hero. The harness flags those heroes as built by the old code. That is the point here: the same hero, new code.
- **The ladder:** `npm run balance:ladder -- skills --stages nightmare,hell,terror1`, and the archetypes at hell, terror1 and terror4. A skill's global is the geometric mean over the three stages of geomean(horde, boss) against the stage's median skill, as `balance:state` reads it. The regenerated `skill-ladder.md` and `ladder.md` aren't in this commit: the four par branches would each rewrite them. Regenerate them after the batch merges.
- **Her deep-Terror build in the arena:** the leaderboard's tier-10 and tier-20 Assassins hold Dragon Flight, Phoenix Strike, Blades of Ice, Cobra Strike, Cloak of Shadows, Mind Blast, the Shadow Master, Claws of Thunder, Dragon Tail and Fists of Fire. This record calls that set "the deep build". It played in the archetype arena (`tools/balance/ladder.ts` `measure`) on both trees, beside the bot's own build.

## Where she stood

- **Live, 24 Oct:** of the players who clear tier 1, she reaches tier 20 and 30 about as often as the Amazon and the Barbarian. Tier 20: 9 of 64 Assassins, 24 of 238 Amazons, 20 of 143 Barbarians, 34 of 134 Paladins. Tier 30: 5, 8, 6 and 21. None of her 64 reached tier 50, nor did more than one Amazon or Barbarian. On the live board she trails only the Paladin, and her deep players play martial arts.
- **The bot** plays a trap build: Wake of Inferno, Death Sentry, Shock Web, Blade Shield, Mind Blast, Cloak of Shadows and the Shadow Master. Its push reached tiers 14, 13, 11 and 15, at 27-82 kills a minute and 8.2-9.1 minutes a tier.
- **The arena:** her three archetypes were the ladder's three weakest in Hell, at 0.52× (martial), 0.31× (traps) and 0.19× (Blade Fury) the median build's kills. The trapper's boss damage was 0.12× the median.

## Why, ranked by impact

1. **Her bot's boss fights take about 3 minutes a tier (not changed here).** A Terror tier's boss fight took her bot 115-197 s on both sides, while the other classes clear a whole tier in about 6.3 minutes. Her traps deal 23-28k a second to the boss in play, and the trap build's arena boss damage is 0.18× the median after this change. A sentry shoots the nearest monster, one shot a hit, five standing at once. That's D2's sentry, priced off a maxed Fire Blast, the Sorceress's Fire Bolt at D2's ratio. This is what holds her bot's tier pace, and no buff here moved it.
2. **The shadows were broken: 0 to any act boss on every stage.** The Shadow Warrior and Master are raised behind her, and `minions.ts` holds every minion off the hero. With her standing at a boss, her shadow walked into her back and stayed there. Their blows also took plain `power`, none of her weapon. D2 1.14d arms a shadow from monequip.txt with her own weapon's base, rolled at its item level (skills.txt Param5 and Param6). The Shadow Master is held in 87% of her Hell clears and 50-77% of her deep ones. Its global was 0.04.
3. **Mind Blast dealt less than the skill it evolves from.** It dealt 90 every 1.8 s, while the maxed Psychic Hammer strikes for 76 every 0.72 s. A monster in the blast took 0.47 of what a hammer deals one it strikes in that time, against HOR-391's rule. D2 1.14's Mind Blast deals 96-106 physical at 20 points, 1.5 times a hammer's 28-40 physical and 28-40 magic, and both cast at her cast rate. It's held in 50-90% of her Hell and deep runs. Its global was 0.15.
4. **The Wakes spent their shots out of reach.** Every trap fired at whatever stood within 340 px, so the Wakes fired at monsters their fire never reached: a wave reaches 273 px, an inferno flame 240. D2's sentries fire only at a target inside their monstats aip4 (the AssassinSentry and DeathSentry AIs' active distance): Wake of Fire 15 subtiles, Wake of Inferno 13, Charged Bolt and Lightning Sentry 25, Death Sentry 16. Past that they stand idle and keep their shots. The arena can't show this, since its horde walks onto her; it costs a bot or a player who kites a pack away.
5. **The trap evolutions trail on D2's ratios.** Lightning Sentry, Death Sentry and Wake of Inferno read 0.62-0.64 global. Five sentries stand at once, as D2's petmax has it, so a trapper's trap skills share five places instead of adding up.
6. **Cobra Strike's blow was under a plain claw.** It dealt 10 plus 4 a level, against Tiger Strike's 12 plus 5. In D2 both are her claw's blow (skills.txt SrcDam 128, and no damage bonus in either). Its life steal is already past D2's in Hell (below), so Cobra stays what it is in D2: a charge-up held for its heal. Its global was 0.15 and is 0.17 after.
7. **Not causes:**
   - **Survival.** Her bot's career dies about 0.25 times a run (the Druid's 0, the Paladin's 5). Her push ended at the time limit in 3 of 4 runs on each side. Both of its deaths were in the Cow tier, to Hell Bovine uniques' Holy Fire, Holy Freeze and Holy Shock with lightning missiles. Her life in the hero guard (`HERO_GUARD=1`) is level with the Amazon's at every Terror tier, above the Druid's, and under the Paladin's and the Barbarian's. Weapon Block, Fade and Burst of Speed are D2's own curves at the D2 level (HOR-745). She dies rarely and slowly; her clock is the boss fight, so no survival buff here.
   - **Terror scaling.** Her martial blows take her weapon's Attack Damage as every melee class's do, and her martial elements take her claws' pool (HOR-1156).
   - **Wake of Fire's 0.21 and Charged Bolt Sentry's 0.07** are weak by design, not broken. A Wake wave burns each monster once, so a boss takes one hit a wave. Charged Bolt Sentry is a base skill at D2's 0.43 of Fire Blast, and its bolts hit (13 a second in the arena).

## What changed

| Change | Where | D2's rule, the game's need, the choice |
|---|---|---|
| The shadows walk through her | `minions.ts` `MinionDef.passesHero`, the shadows' def | D2: a shadow fights beside its owner. Here it stalled at her back. Choice: her shadows pass through her; other classes' summons are unchanged. |
| The shadows strike with her weapon's Attack Damage | `assassin.ts` `shadowPower` | D2: a shadow wields her weapon's base. Choice: `power` times her `weaponDamage`. |
| Mind Blast 90 → 286 a blast, still every 1.8 s | `MIND_BLAST` | D2: 1.5 times a hammer, at the hammer's pace. A faster pace cost her deep build 25% of its kills in the arena, since it took monsters off her claws. Choice: the 1.8 s and its 2 s stun stay, and it deals what D2's would in that time. |
| Cobra Strike's blow is Tiger Strike's (52 at 8, from 42) | `cobraDamage` | D2: both are her claw blow. |
| Each trap fires only within its reach | `SENTRY_RANGE` | D2: aip4. Choice: the Wakes fire as far as their fire reaches (289 and 256 px, past D2's 240 and 208); Charged Bolt, Lightning and Death Sentry fire as far as D2's 400 px (Death Sentry past D2's 256, so it never reaches less than the Lightning Sentry it evolves from). |
| The trap evolutions deal 1.5× | `TRAP_PACE` | D2's ratio stays the base; 1.5 is the balance-state report's cap for a trailing class's skills (HOR-2954). Wake of Fire 62 → 94 a wave, Wake of Inferno 26 → 39 a flame, Lightning Sentry 146 → 218, Death Sentry 142 → 213, and its corpse blast 23 plus 29% → 34 plus 44% of the corpse's life. |

The 1.5× is the one change that departs from D2's numbers. The shadows' passing through her departs from D2's collision.

## Measured

**The bot's career** (4 runs a side, seeded):

| | Before | After |
|---|--:|--:|
| Hell's Baal killed | 4 of 4 | 4 of 4 |
| Hell kills a minute (median) | 55 | 94 |
| Hell minutes (median) | 45 | 44 |
| Deaths, all difficulties | 1 | 2 |

**The bot's push** (4 runs a side, the same heroes):

| Run | Before: tier, kills/min, min/tier | After |
|---|---|---|
| 1 | 14, 43, 8.9 | 14, 46, 8.8 |
| 2 | 13, 27, 9.2 | 14, 66, 9.0 |
| 3 | 11 (died, Cow tier), 82, 8.8 | 14, 112, 8.9 |
| 4 | 15, 78, 8.2 | 4 (died, Cow tier), 105, 8.0 |

The bot deals 30-80% more a second in play, run for run. Her Shadow Master deals 16-100% more, and Mind Blast went from 6-9% of her damage to 13-17%. The boss fights still take 150-190 s, so the minutes a tier didn't move. Which run meets the Cow tier, and when, differs with the kill pace.

**The skill ladder** (global, before → after): Wake of Inferno 0.64 → 0.93, Lightning Sentry 0.64 → 0.91, Death Sentry 0.62 → 0.89, Mind Blast 0.15 → 0.45, Wake of Fire 0.21 → 0.32, the Shadow Master 0.04 → 0.24 (its boss damage 0 → 3.6k a second in Hell, on the trap hero), the Shadow Warrior 0.01 → 0.05, Cobra Strike 0.15 → 0.17. Her other skills didn't move (within 0.03).

**The archetypes** (kills, against the stage's median build):

| | Hell | Terror 1 | Terror 4 |
|---|---|---|---|
| Traps | 0.31 → 0.55 | 0.38 → 0.62 | 0.38 → 0.61 |
| Martial | 0.52 → 0.50 | 0.58 → 0.54 | 0.52 → 0.53 |
| Blade Fury | 0.19 → 0.30 | 0.25 → 0.39 | 0.22 → 0.38 |

The martial archetype holds none of the changed skills but Cobra Strike, and reads the same within the arena's noise. In Normal Act V the trap archetype goes from 1.00× to 1.09×, inside the band.

**The deep build and the bot's build in the arena** (kills a second; the stage's median build is about 21-22):

| | Hell | Terror 1 | Terror 4 |
|---|---|---|---|
| The deep build | 15.7 → 16.7 | 16.6 → 18.4 | 16.0 → 17.3 |
| The bot's build | 3.5 → 7.4 | 4.9 → 9.1 | 4.6 → 8.3 |

The deep build now reads 0.78-0.84× the median build's kills, with 1.2× its boss damage.

## What's left

- **Traps against one monster** (cause 1). The bot's tier pace waits on it, and HOR-2046's report asks for it. Candidates are each sentry's shot at the toughest in range rather than the nearest, as the Hunter and Overcharge options already do, or a sentry that shoots its mark harder. Either is a design call for the owner, measured in the push's minutes a tier.
- **Mind Blast's conversion.** D2's converts monsters (15-40%, for 6-10 s) to fight for her; here it's left out. It's a feature of its own.
