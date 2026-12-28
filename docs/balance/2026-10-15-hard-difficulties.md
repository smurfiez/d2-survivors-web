# Nightmare and Hell, harder (HOR-271)

2026-10-15. Follows [HOR-178](2026-10-15-nightmare-hell.md), after which every Nightmare and Hell test run killed Baal
with fewer lives lost than a fresh Normal run, carrying the harness's generous kit.

## The targets

- **Measured with a typical player's kit**, not the generous one. A rare in every slot at the difficulty's last item level
  and 40,000 gold of Charsi's ranks is a careful player's; most come into Nightmare with magic gear and a few empty slots.
  `?carry=modest` (matrix.ts and kite.ts `--carry modest`, carryOver.ts `MODEST`): magic gear from minute 20 of the
  difficulty below (Act IV's opening), a weapon, helm, armour, belt, boots, amulet and one ring (no shield, gloves or
  second ring), and fewer runs' gold, cheapest rank first: 15,000 into Nightmare (one Normal clear and two runs that fell
  in Act IV: four ranks of each attribute and Gold Find, three of Magic Find and Replenish Life, two of Damage Reduced, no
  Resurrect), 40,000 into Hell (what the generous kit brings into Nightmare).
- **Nightmare at least as hard as a fresh Normal run** (as many lives lost a minute, kiting runs falling short of Baal),
  **Hell clearly harder than Nightmare**, both **finishable**: every class kills Baal in some runs, none soft-locks.
- **D2's own levers first**, Normal untouched. Nothing here changes Normal: balance:quick passed on the final code
  (Acts I-II; 3 of 21 runs died in Act I, the Sorceress warned for Act I kills and the Barbarian for Act II lives).

## What D2 does that wasn't here yet

Read from the 1.14 MPQs (levels.txt, difficultylevels.txt).

| D2 | Normal / Nightmare / Hell | Here |
|---|---|---|
| levels.txt MonUMin-MonUMax: champion and unique packs an area holds | 1-2 / 4-6 / 7-9 on the wilderness, desert, jungle and Barricade paths (Act IV's Mesa 0-1 / 5-6 / 8-10) | a champion pack every 90 s / 30 s / 18 s of an act (`DIFFICULTY.championPacks` 1 / 3 / 5, stage.ts `stageEvents`) |
| super uniques' random mods (hard-coded) | none / +1 / +2 on top of superuniques.txt's | `DIFFICULTY.extraMods`, stage.ts `withExtraMods`, from monumod's mods the game has (Extra Strong, Extra Fast, Cursed, Magic Resistant, the three Enchanteds, Teleport, Spectral Hit, Stone Skin, Aura Enchanted); also the acts' scripted uniques |
| difficultylevels.txt StaticFieldMin | 0 / 33 / 50 | Static Field takes a monster no lower than that share of its life (sorceress.ts `staticFieldDamage`) |

The extra champion packs drop their D2 items (a champion's at the area's level + 2) and **no chest**: a chest is a free
level-up, and five times as many in Hell would hand the run 60 more. A run's chests stay three an act.

Checked and left: monster levels (monstats Level(N)/(H), within a level or two of levels.txt's on the run's path),
ResistPenalty, immunities, the divisors and MonsterSkillBonus are already D2's (HOR-178); resistances on magic and rare
gear came with HOR-258, so Hell's -100 can be met by gear. D2's bite of a character's life on the difficulty
(difficulty.ts `TAKEN.damage`) already matches Nightmare's (1.5 against D2's 1.4) and is a little under Hell's (1.5-1.9
against 1.9-2.1). Monster life (`TAKEN.life`) stays: Hell's Act I opening is still the limit (below).

## Measured

`node tools/harness/matrix.ts --builds smart --modes kite,god --difficulties nightmare,hell --runs 2 --minutes 60
--workers 1 --carry modest --url http://localhost:18490/ --port-from 18400 --max-load 12`: 7 classes × smart × 2 runs ×
kite and god × Nightmare and Hell, 56 runs a matrix.

| Matrix | Code | Kit |
|---|---|---|
| before | hor178-after (6edf662) | generous |
| mid | a1e62c3: main 251fd1f + this change | modest |
| after | c1f6391: the change merged with main 8445e9a (HOR-311-313/329/330 loot by D2's Equip chain, HOR-323 field parties, HOR-259 bases) | modest |

"Before" and the rest differ by the kit as well as the rules; a matrix of each alone would have doubled the wall time.
The elites' share of the damage taken (champions, uniques, their minions, act bosses) isolates the packs: 10-12% before,
18-19% on Nightmare and 25-27% in Hell after, Normal's 14-15%. Lives are the damage taken in an act over the act's
average maximum life (medians over the runs that reached the act). Normal for reference: hor216-full (3b121d1, a fresh
profile, smart, 3 runs a class: older code, but the newest full Normal matrix of every class).

| | Normal (fresh) | Nightmare before | Nightmare mid | Nightmare after | Hell before | Hell mid | Hell after |
|---|---|---|---|---|---|---|---|
| Kiting: Baal killed | 8 of 21 | 14 of 14 | 11 of 14 | 10 of 14 | 14 of 14 | 10 of 14 | 8 of 14 |
| Kiting: deaths in Acts I-V | 2 / 1 / 1 / 8 / 1 | none | 0 / 0 / 1 / 1 / 1 | 0 / 0 / 1 / 3 / 0 | none | 0 / 2 / 3 / 3 / 0 | 1 / 2 / 3 / 5 / 2 |
| Kiting: lives a minute, Acts I-V | 0.23 / 0.15 / 0.21 / 0.41 / 0.36 | 0.05 / 0.04 / 0.06 / 0.16 / 0.09 | 0.15 / 0.08 / 0.20 / 0.69 / 0.32 | 0.19 / 0.22 / 0.23 / 0.51 / 0.30 | 0.06 / 0.06 / 0.05 / 0.12 / 0.07 | 0.22 / 0.18 / 0.33 / 0.61 / 0.41 | 0.26 / 0.21 / 0.33 / 0.69 / 0.32 |
| God: lives in Acts I-V | 1.5 / 1.5 / 1.7 / 7.4 / 3.3 | 0.3 / 0.3 / 0.3 / 1.0 / 0.6 | 1.3 / 0.9 / 1.7 / 3.9 / 1.9 | 1.5 / 0.9 / 1.2 / 4.4 / 2.0 | 0.5 / 0.4 / 0.7 / 1.2 / 0.8 | 1.7 / 2.2 / 2.9 / 6.8 / 3.4 | 1.4 / 2.1 / 2.3 / 6.7 / 2.8 |
| Kiting: kills a minute, Acts I-V | 238 / 295 / 335 / 310 / 255 | 406 / 420 / 442 / 361 / 276 | 274 / 290 / 341 / 303 / 235 | 267 / 325 / 340 / 294 / 220 | 160 / 258 / 296 / 273 / 197 | 103 / 214 / 251 / 236 / 147 | 109 / 187 / 283 / 227 / 184 |

Kiting runs that fell, after: Nightmare a Barbarian, both Necromancers (Act IV) and a Sorceress (Act III); Hell an
Amazon (Act III), a Barbarian, a Paladin (Act IV), a Necromancer and the other Paladin (Act V) and a Sorceress (Act II).
In Hell every class killed Baal in at least one kiting run but the Paladin (Act V at best), on Nightmare every class
but the Necromancer (both fell in Act IV); every god run did on both. What killed them: the Megademons' Inferno (5),
lightning missiles (4: Storm Casters, High Priests, Diablo), Bone Spirit (2), a Fire Enchanted death, unique packs.

- **Nightmare is about as hard as a fresh Normal run.** Kiting, its lives a minute are within a fifth of Normal's in
  Acts I, III and V and above them in Acts II and IV (0.22 against 0.15, 0.51 against 0.41), at Normal's kill rates.
  Fewer kiting runs fall (4 of 14 against 13 of 21): its hero has the kit's Vitality and resistances, and Normal's
  reference is older code. Today's Normal (balance:quick on c1f6391: 7 classes, 3 kiting runs of 12 minutes) loses 0.18
  and 0.11 lives a minute in Acts I and II, Nightmare 0.19 and 0.22.
- **Hell is harder than Nightmare**: 1.5-2.4 times its god-mode lives in Acts II-IV, 8 of 14 kiting runs to Baal against
  10, and kill rates 40-60% lower in Acts I-II.
- **Finishable**: on each difficulty Baal fell to six classes kiting and all seven in god mode; no run soft-locked.
  Hell's opening is the weak spot it was: kiting, the Assassin killed 6 monsters a minute in Hell's Act I, the
  Sorceress 29 and the Druid 30 (the Amazon 299), each getting by on Andariel's doom.
- main's merges between mid and after (fewer worthwhile weapon drops on Nightmare and Hell, whole D2 parties) made Hell's
  kiting runs fall a little more (10 → 8 to Baal) and moved Nightmare's lives from Act IV into Acts I-II.

With the generous kit (hor178-after) both stay far easier: these rules weren't measured with it.

## Is it done?

**Nightmare harder than Normal: about level.** With a typical kit Nightmare costs a kiting hero what Normal costs a fresh
one, more in Act IV; D2's levers stop there. Its hits already take D2's share of a character's life (1.5 times Normal's
bite against D2's 1.4), so making it strictly harder needs a lever of the game's own: more monster life (`TAKEN.life`),
which waits on a stronger Hell opening (HOR-359), or D2's random unique packs among the champions (HOR-358).

**Hell harder than Nightmare: yes.** Finishable in god mode by every class; kiting, the Hell Paladin and the Nightmare
Necromancer fell in both their runs (two runs a class is a small sample; HOR-359 measures them with more).

## Changes

- `src/game/difficulty.ts`: `championPacks`, `extraMods`, `staticFieldMin` per difficulty.
- `src/game/stage.ts`: `stageEvents` (the act's events with the difficulty's packs), `withExtraMods` on super uniques and
  uniques; `src/game/acts/index.ts` exports `CHAMPION_EVERY`; `src/game/acts/types.ts` a champion event's `chest`.
- `src/game/combat.ts`: `championPack(members, chest)`, a pack without a chest.
- `src/game/classes/sorceress.ts`: `staticFieldDamage`, StaticFieldMin's floor.
- `src/game/carryOver.ts`: `MODEST`, `ranksBought`, `carriedGear`; `src/game/config.ts` `?carry=modest`;
  `tools/harness/matrix.ts`, `kite.ts` `--carry modest`.
- Tests: `tests/hardDifficulties.test.ts` (new), `tests/carryOver.test.ts`.

The after matrix is in `tools/harness/reports/baseline/hor271-after/` (its balance:quick in `quick/`).
