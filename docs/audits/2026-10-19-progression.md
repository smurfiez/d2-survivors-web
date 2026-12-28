# Audit: progression, 2026-10-19

The experience curve and level-ups, the level-up cards (reroll, skip, banish, the first card, respec, banked stat
points), evolutions and their catalysts, chests' contents, Charsi's permanent ranks, the continued run and the kept
hero, and the Terror tiers with their affixes. Code: `experience.ts`, `upgrades.ts`, `terror.ts`, `terrorAffixes.ts`,
`terrorBalance.ts`, `cowTier.ts`, `difficulty.ts`, and the parts of `meta.ts`, `resume.ts`, `win.ts` and `Game.ts`
these run through.

Line numbers are at `8163696`, the commit audited. Main moved to `8b501d5` (20261019.3) during the audit. None of the
files cited changed there except `combat.ts`, whose lines are 2 further down.

## Summary

Eight findings, each filed in Linear (Backlog, project D2 Survivors):

| | Severity | Issue | Effort |
|---|---|---|---|
| 1 | **S1** | HOR-1017: since HOR-956, chests' stat points make long runs and kept heroes unreadable: the save refuses more banked level-ups than levels | S |
| 2 | **S1** | HOR-1003: HOR-955's Terror hero is dropped at the next load, and TERROR vanishes again for classes that beat Hell before the tiers came | S |
| 3 | **S1** | HOR-1005: a Terror hero who keeps climbing is dropped from the save: each cleared tier adds to her world clock, and the reader refuses one past 6 hours | S |
| 4 | **S2** | HOR-1011: Charsi's ranks bought at Baal's wares don't reach the run that continues past him | S |
| 5 | **S2** | HOR-1008: a Terror death costs 30% of the level's experience, called D2's Hell penalty; D2 1.14's is 10% | S |
| 6 | S3 | HOR-1015: a kept hero's runs never get Charsi's Reroll, Skip and Banish (Improvement, the user's call) | S |
| 7 | S3 | HOR-1016: Charsi's Damage Reduced rank says "2% less damage taken" but only cuts physical hits since HOR-747 | S |
| 8 | S3 | HOR-1018: a Terror tier's +25% gold per affix skips chests' gold and the gold swept up at its boss's portal | S |

S1: 3, S2: 2, S3: 3.

The three S1s share one symptom: **the save drops a kept hero silently.**
1. `meta.ts readSnapshots` leaves behind any snapshot that `resume.ts readSnapshot` refuses, and the next write
   drops it.
2. With no Terror hero, `terrorView` (Game.ts:3553) returns null, so the class's TERROR button and best tier vanish
   from the campfire.
3. They come back only when Hell's Baal falls again.

Each S1 reaches that by a different rule, so each has its own fix. A saved run refused the same way is at least set
aside with a notice (HOR-591); a snapshot isn't. That's a saves-area question, raised in HOR-1017.

### Top 5 by player impact

1. **HOR-1017.** Live since 20261019.2:
   - A player who opens most chests loses her continued run's CONTINUE in late Nightmare or Hell.
   - Every Terror hero is dropped after some tiers: a handful for a player who opens most chests, some 20-40 at the
     bot's rate.
   - At level 99 every chest only banks, so the hero is lost for certain.
2. **HOR-1003.** Every class that beat Hell's Baal before the tiers came (HOR-955's whole audience) sees TERROR once
   after 20261019.2, then loses it at the next reload.
3. **HOR-1011.** Baal's wares is where a player tops up before Nightmare or Hell: a Resurrect or Vitality bought there
   does nothing in the run she continues into.
4. **HOR-1005.** The Terror ladder's endgame climbers lose their hero at around tier 25-35.
5. **HOR-1008.** Each Terror death costs three times D2's penalty, and the NEWS page tells players it's D2's.

### Quick wins (a line or two each)

- **HOR-1003:** make `openPastHell`'s copy a Hell hero (`difficulty: 'hell'`), and re-copy it at load for a class
  with a record and no hero.
- **HOR-1008:** `TIER_DEATH_XP = 0.1`, plus a corrected NEWS line.
- **HOR-1016:** Charsi's text in D2's words ("Damage Reduced by 2% per rank", physical), with Korean.
- **HOR-1018:** add `runPay(world).gold` to the chest's gold and the portal's sweep.
- **HOR-1005:** a cap on a Terror hero's clock that the ladder can't reach.

HOR-1017 is small too, but it needs the old saves to read again: a second `bank` step name and a migration rule (the
issue has the plan).

## What was covered

### The rules, against D2

| Rule | D2 (source) | Here | Verdict |
|---|---|---|---|
| Level-difference penalty | 256ths: 256 up to 5 levels over, then 207, 159, 110, 61, 13 (Game.exe 1.14; the Arreat Summit's 81/62/43/24/5%) | `experience.ts LEVEL_DIFFERENCE` | matches |
| ExpRatio from level 70 | experience.txt: 976 at 70 down to 5 at 99 (d2data 1.14d `experience.json`) | `EXP_RATIO`, applied level by level in `gainExperience` | matches |
| Elite levels | champion +2, unique and its minions +3, act boss its own (the Arreat Summit) | `eliteLevels` | matches |
| Experience at /players N | (N + 1) / 2 up to 8 (D2MOO `MONSTER_GetExperienceBonus`) | `playersExperience`, no more past 8 | matches |
| Monster above the hero | ×clvl/mlvl past 5 levels | not done | known: HOR-546 (Backlog) |
| Experience curve | experience.txt (3.52 billion to 99) | its own curve (HOR-117), ×1.1 a level from 90 (HOR-951) | documented decision |
| Death penalty | difficultylevels.txt `DeathExpPenalty` 0/5/10; the Arreat Summit: Hell 10% of the level's span, never a level | Terror tiers 30% | **HOR-1008** |
| Skills' required levels | skills.txt `reqlevel` (d2data 1.14d) | `classes/reqLevels.ts` | compared by script: all 209 D2 skills match. Telekinesis open at 1 (D2: 6) is documented. The 4 shared passives and our 8 own evolutions have no D2 row. |
| Skill level cap | hard points ≤ clvl − reqlvl + 1 | `levelCap`, respec's banked levels (`settleBanked`) | matches |
| Difficulty table | difficultylevels.txt ResistPenalty −40/−100, MonsterSkillBonus 3/7, cold, freeze and curse divisors 2/4, StaticFieldMin 33/50 | `difficulty.ts DIFFICULTY` | matches |
| Stat points a level | 5 a level, and a skill point | a card or a bank of 5 (HOR-120, HOR-389) | documented decision |

### The game's own rules, read end to end and tested

- **Level-ups.** `rollChoices`, the pool and its weights (HOR-153, HOR-854), the first card (HOR-420) and Hell's
  second, respec (HOR-154), the sink cards and banking (HOR-120, HOR-389), Auto Stats, reroll, skip and banish. The
  saved counters work as resume expects (`pendingLevelUps` with the slot picks). Fine, except the allowance on a kept
  hero's start (HOR-1015).
- **Evolutions.** Every chain was printed with its catalyst and the level it opens at (scratch test), for all seven
  classes. Every `into` and catalyst has a level, so none can never be ready. Chains stop at evolved skills' max 1.
  Respec never takes an evolved or catalysed skill.
- **Chests.** `chestLevelUps` by act (HOR-416), evolution first, banked stat points (HOR-956), never a banished card
  (HOR-823), gold. The bank is HOR-1017 and the gold is HOR-1018.
- **Charsi's ranks.** Prices, the endless curve (HOR-380, matching `docs/balance/2026-10-16-endless-ranks.md`), what
  each applies, whole ranks for the run's allowance and attribute points. The text is HOR-1016; the ranks bought at
  Baal's wares are HOR-1011; the Reroll, Skip and Banish ranks on a kept hero are HOR-1015.
- **The continued run and the kept hero** (HOR-375, HOR-465). The slots and their picks, the snapshot's contents, the
  start's revives, the reader's checks.
- **The Terror tiers** (HOR-558, HOR-547-551, HOR-872, HOR-949, HOR-955):
  - tier and boss levels, offers and their rerolls, `beginTier`, `tierLost`, `settleTiers`, `tierCleared`;
  - the affix pool, counts and the one-aura and one-Enchanted rules against the README;
  - what each affix pays;
  - the Cow tier's steps.

  HOR-1003, HOR-1005, HOR-1008 and HOR-1018 come from here.

### How it was verified

- **Vitests** (scratch, not committed: `tests/zz-audit/`, removed before the commit). Each uses the game's real
  functions, and each finding's issue quotes its test's code and output. In all:
  - the Terror clock (`tierStart` → `restoreRun` → `takeSnapshot` → `keepSnapshot` → `writeSave` / `loadSave`, tier
    after tier);
  - the chest banks in a continued run and in the tiers (`rollChoices`, `applyChoice`, `bankPoints`, `openChest`,
    `captureRun`, `readSavedRun`, `readSnapshot`), at several chest rates;
  - HOR-955's copy across a reload;
  - the kept hero's allowance;
  - the death penalty;
  - Charsi's Damage Reduced against `takeHit`;
  - a tier's chest gold.
- **The balance harness in Node**, two matrices:
  1. `matrix.ts --classes druid,sorceress,barbarian --modes god --continue 2 --seed 21`: three Normal → Nightmare →
     Hell runs. Hell's Baal fell at 7298-7365 s of world time, the heroes at level 88-90 with 33-37 `bank` steps
     against 87-89 levels; their kept heroes still read.
  2. `matrix.ts --classes barbarian,sorceress --modes god --terror 1 --climb --seed 31`: tiers of 7-9 world minutes;
     half a level to a level a tier at 88-93; 0-2 picked-up chests a tier besides the boss's; the Cow tier's seven
     chests all banked.
- **The real game in Node** (`tools/harness/headless/boot.ts`) for HOR-1011:
  1. Load `?class=sorceress&god&first=fireBolt&t=1900`.
  2. `game.victory()`, then Charsi's buy (`buyRank`).
  3. `game.continueRunTo()`, then compare the hero in Nightmare with a new run's.

## What couldn't be verified, and why

- **Players' chest rates.**
  - How soon HOR-1017 bites depends on how many chests a player opens. The bot opens few in Nightmare, Hell and the
    tiers (one to four an act).
  - One player report (HOR-738's: 109 attribute picks against 76 levels by Hell's Act I) says people open many
    more.
  - The issue gives the range, from the simulation at several rates, rather than one number.
- **Headless Chrome** wasn't needed. Every finding reproduced in vitest or in the Node harness's real game. Charsi's
  window isn't in the headless page's DOM, so her buy was done through the same `buyRank` her button calls.
- **The Terror tiers' tuning** (`terrorBalance.ts` `TIER_PLAYED`, `BOSS_FIGHT_LIFE`, /players past 8) wasn't
  re-measured. It is balance, measured by its own tickets, and the two-matrix budget went to the continued run and
  the climb.
- **The experience pace against the pacing bands** (README: about 19 at Andariel, 60 at Baal) wasn't checked with the
  pacing check (many matrices). One kiting Sorceress (seed 1) was level 46 at 31 minutes, dying in Act V. The god
  Barbarian was 65 at Normal's Baal, 88 at Hell's.
- **The baseline test suite in this checkout:** 7 failures, none in progression.
  - `releaseLayout.test.ts` (5): "dist/ is still a plain folder: run deploy/migrate-releases.sh once first".
  - `refinedBaseUniques` ("Stoutnail: expected undefined to be defined") and `gearSkillArt` ("expected 28 to be
    greater than 30") read `public/d2`, the live site's extraction, which lacks what this commit's code expects.

  Not investigated: that's code health's area.

## Not findings

Each of these was looked at and is a documented decision, or known:
- The experience curve is the game's own (HOR-117, HOR-951), not experience.txt's.
- A fresh Nightmare or Hell run's experience lead, `FRESH_HARD_LEAD` 12 (HOR-483).
- Field chests' level-ups by act, 1/1/0.25/0/0 (HOR-416). D2's quest-reward chests are HOR-460 (Backlog).
- Telekinesis is open from level 1 for every class (`reqLevels.ts`).
- A new run, or a tier run left any way but Save and Exit, counts as a tier death (HOR-558).
- Banished cards carry into the next difficulty (HOR-738, In Review).
- No item level requirements (HOR-260). Sets, runewords, mercenaries and Uber Diablo are deferred.
- Healing −40% covers Replenish Life and potions only, as specified (HOR-548).

## Seen outside this area (for the sessions that own it)

- **Docs:** README's Cow tier paragraph says the herd "turns Extra Fast" and "doubles". `cowTier.ts` says HOR-872
  took both out (only the look and the sound change now).
- **Saves:** a snapshot `readSnapshot` refuses is dropped silently, where a refused saved run is set aside with a
  notice (HOR-591). Hardening it would have softened all three S1s.
- **Tooling:** `npm run fetch-d2` failed 16 files on size against `d2/files.json`. Their `?h=` copies on the CDN are a
  different build's. 10 matched once fetched without `?h=`; 6 (class art and gear manifests) still differ from the
  list.

## Reproducing

The scratch tests aren't in the repo; each issue quotes the part that shows its finding. To rebuild them, copy
`tests/snapshotStart.test.ts`'s `fakeGame` (Game as resume.ts sees it) into a test file under `tests/`, and drive the
real functions as each issue shows.

The HOR-1011 run in the real game, in Node:

```ts
import { boot, loader } from './tools/harness/headless/boot.ts';
const l = await loader(process.cwd());
const { page, play } = await boot(l, { query: '?class=sorceress&god&first=fireBolt&t=1900', seed: 1 });
await play(async () => {
  // wait for game.state === 'playing', then:
  await page.evaluate('game.victory()');                    // Baal falls, his screen comes up
  const meta = await l.load('/src/game/meta.ts');
  const save = await page.evaluate('game.save');
  save.gold = 1_000_000;
  for (const id of ['vitality', 'resurrect', 'damageReduced', 'goldFind', 'rerolls']) while (meta.buyRank(save, id));
  await page.evaluate('game.continueRunTo()');              // CONTINUE TO NIGHTMARE
  // in Nightmare's Act I: game.world.player's maxLife, revives, damageReduced and goldGain are as before the purchase
});
```
