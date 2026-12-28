# The balance check: its heroes, its time and its bands (HOR-2673), 29-30 Oct 2026

The balance gate (HOR-2215) took 40 minutes to an hour of the Mac, failed on live's own standing still, and its push was too noisy to judge. On 29 Oct the owner stopped running it ("honestly balance gate stopped being useful a long time ago"), then asked for a harness for the game as it is now: the old one was "old and pointless", had "broken stuff" and was "waaay too long". This record sets up the balance check that replaces it ([release.md](../release.md#the-balance-check)): where the gate's time went, the heroes the check plays, how long it takes, and how far its numbers move on unchanged code.

Node on this Mac (10 cores), `--workers 3`, main `4977ba1f` and `29dfa382` (build 20261029.4's game: no `src` change between them that a run reads).

## Where the gate's time went

Playing is cheap. From a saved hero:

| Run | Real seconds |
|---|---|
| A new hero's first 3 minutes of Normal | 3 |
| Standing still in Hell, 3 minutes | 4-9 |
| Terror tier 1, one clear | 13-20 |
| Terror tier 25, one tier | 30-60 |
| A career, Normal's Act I to Hell's Baal | 150-550 |

The gate's hour was 21 careers (3 a class), its 120-minute climbs, and all of it twice, the merge base's side replayed every gate.

## What was broken

- **Its standing-still rows failed on live itself** from the first baselines (57-71% and 43-50% dead within 1:30, [the 22 Oct record](2026-10-22-new-gate.md)), so its FAIL said nothing about a batch.
- **Its push** moved about ±7 tiers on the same code, so it was report-only.
- **Every Node run printed two "not a PNG" errors** with their stacks: the harness's stand-in `fetch` (`headless/env.ts`) gave every PNG empty bytes, and the font atlases decode theirs since HOR-2524. It now reads a PNG's bytes when they're asked for.
- **The Paladin's career never reached Hell's Baal** kiting in the bot's own plan (`smart`): seeds 1, 2 and 3 all died out in Nightmare or Hell. The gate stood in a god-mode career's hero, flagged. As this check's hero, that one died in Hell kiting within 3-5 minutes and standing still within 5-56 s, so his runs read almost nothing, and on one seed set he never cleared tier 1, which the check calls broken.

## The heroes

One career a class, kiting, seed 1, `--career-deaths 3`, on `4977ba1f`: every class but the Paladin in the bot's `smart` plan reached Hell's Baal at levels 92-93, in 258-551 s. The Paladin's Auradin (the boards' strongest Paladin build, the ladder's best) did on seed 1, at level 91; his Hammerdin didn't on seeds 1-2. So the check plays the Paladin as an Auradin (`check.ts` `CHECK_BUILDS`). He is still the bot's weakest class: tier 1 in 9.7 minutes, no tier 25 clear, Hell's kills a minute 289 against 457-643 for the others. Live's Paladins are the boards' strongest: the bot can't play him as players do, which is why the check sets him against his own baseline and never against the other classes.

## Its time

6.3-6.8 minutes a check, 72-84 tasks on 3 workers (the arena's two stages about a minute each, then the runs, the longest first); 13.6 minutes for new heroes (`--heroes`), done once.

## How far it moves on unchanged code

The same code and seeds repeat to the bit: 20 runs played twice gave the same records, and the arena is exact. A code change sends every seed down another path, though, so a batch's runs are a new draw. Four seed sets of the same code (seeds 1, 5, 9 and 13 on), six pairs:

| Read over every class | Widest ratio between two sets |
|---|---|
| Hell's kills a minute | ×1.02 |
| Tier 25's kills a minute | ×1.04 |
| Tier 25's minutes to clear | ×1.01 |
| Tier 1's minutes to clear | ×1.10 |
| A new hero's level after 12 minutes | ×1.13 |
| Seconds alive standing still in Hell, in tier 1 | ×1.13, ×1.11 |
| Tier 25's clears (of 21) | ±2 |
| Runs dead within 1:30 standing still (of 28) | ±4 |

One class alone moved far more: kills a minute up to ×1.35, minutes to clear up to ×1.62 (both the Paladin), and standing still up to ×3.6 (the Barbarian and the Paladin, who stand right at the edge of dying, so a seed decides whether they outlive the 3 minutes). A new Amazon reached level 32 in 12 minutes on one seed and died at 3:46 to a lightning-enchanted unique on another.

So the check reads the bot over every class, its bands past the widest ratio (`checkRows.ts` `MOVE`), and one class alone only past ×1.6 (kills) and ×1.8 (minutes), where seeds never took it. With the first bands, two seeds a class read one class at a time, the same code raised 7 to 11 false "moved" lines a check; with these, the three other seed sets judged against the baseline raised none.

## What it catches: a deliberate change

A throwaway edit, played as a batch against the baseline: the Barbarian's Terror damage share ×1.5 (`terror.ts` `TIER_CLASS_DAMAGE`, 2.1 to 3.15) and every monster's damage ×0.7 in Nightmare, Hell and Terror (`enemies.ts`, a monster's `might`).

The first check built missed both. The arena's Terror stage never ran as a tier, so Terror's class and skill shares never reached it. The bot's reads moved inside their scatter: tier 25's clears 9 to 12 of 21, the runs dead within 1:30 standing in tier 1 8 to 4 of 28, seconds alive standing in Hell ×1.01. Standing still saturates: five of seven classes outlive the 3 minutes in Hell on live already, so a hero who takes 30% less can't outlive them by more. The damage she takes a minute standing still didn't separate either (×2.1 between seed sets of the same code in tier 1).

So the exact reads took both questions:

- **The arena's Terror stage is a tier run** (`ladder.ts` `Stage.terrorTier`, set by the check alone, so the ladder's own report doesn't move): Terror's damage shares apply.
- **The hero guard** (`tools/balance/hero-guard.ts`, HOR-2255) joined the arena: each build's blows to die of a stage's median normal, champion and unique monster and its worst act boss, at Hell, tier 1 and tier 20, through her life, Damage Reduced, resistances and absorbs and the monsters' own damage. Exact, so it moves only with the code. It had a bug of its own: it gave Bone Armor a world with no clock, the bone's growth read NaN, and every Necromancer took infinite blows. It now stands the clock at 0.

The same edit then read, in five lines:

- the arena: the Barbarian's Terror 4 boss damage ×1.50 over his builds (his kills didn't move: the horde's walk-in sets them);
- the guard: blows to die ×1.43 at Hell, ×1.42 at tiers 1 and 20, over every class (1 / 0.7 = 1.43), "standing still got easier";
- the guard: the Sorceress apart from the others at tier 20, ×1.26: her Energy Shield's mana doesn't grow with the cut.

The bot's reads stayed inside their bands, as the calibration says they would for a change of this size; they're there for what only play shows: a run that breaks, a tier that stops clearing, a class whose play moves past ×1.6.

## A flake it found

A baseline replay failed once: a standing Amazon's run "never started" at 0 real seconds, a seed that played every other time. On a Node worker the page's sleeps run on its virtual clock while a fresh process's boot can wait on a module Vite transforms in real time, and `job.ts` `playJob` gave up after 600 virtual sleeps that raced past in no real time. Its wait now has a real pause beside each sleep and a real minute's floor, as the saved hero's start already had; matrix.ts's runs had the same race. The check also plays an errored run once more and calls it broken only if it errors again: the game repeats a seed to the bit, so its own bug errors twice and the harness's flake doesn't.

## Decided

- The check runs before every release, on the batch (the ship skill), where the gate was skipped: it takes about 7 minutes, and it fails only on what's broken.
- Each class's power and survival are read exactly (the arena and the guard); the bot's runs over every class, and one class only past ×1.6. Class balance itself stays the live boards' (`npm run balance:state`).
- The Paladin plays as an Auradin: the bot's own plan never carried him to Hell's Baal.
- The balance gate's code is gone (`gate.ts`, `gateVerdict.ts`, `pushBaseline.ts`); its arms stay in the pacing check for a ticket's targeted check.
