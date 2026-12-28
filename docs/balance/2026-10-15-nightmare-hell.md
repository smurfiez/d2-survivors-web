# Nightmare and Hell (HOR-178)

2026-10-15. Measured with the harness's new carried start, then with HOR-170's rules and D2's per-difficulty numbers on
every difficulty. Follows up [HOR-158's sample](2026-10-14.md) (every Nightmare and Hell run died in Acts I-II) and
[2026-10-15-density](2026-10-15-density.md) / [2026-10-15-seals](2026-10-15-seals.md), whose rules were Normal-only.

Commands, each on its own checkout, alone on its ports (Vite on 18690, Chrome from 18600), waiting while the 1-minute
load was over 12:
`node tools/harness/matrix.ts --builds smart --modes kite,god --difficulties nightmare,hell --runs 2 --minutes 60 --workers 1 --url http://localhost:18690/ --port-from 18600 --max-load 12 --out <dir>`
(the after matrix with `--workers 2`, the Mac being quiet). 7 classes × smart × 2 runs × kite and god × Nightmare and
Hell: 56 runs a matrix, 22-60 minutes of wall time.

| Matrix | Code | What it measures |
|---|---|---|
| before | 4896cee (main) + the carried start only | the rules as they were |
| mid | 515cbfa: main up to HOR-225 + HOR-178's rules, no ResistPenalty | the rules on every difficulty |
| after | 6edf662: main fcafc4a (HOR-220, 222, 228, 234, 260, 261, 262, ...) + all of HOR-178 | the final code |

Main moved under the branch three times; "before" and "after" differ by main's merges as well (Sorceress and Charged
Bolt to D2, loot by D2's item levels, no Required Level, Life Stolen by monstats Drain, the kiting driver running out
from under archers). None of them is in the monsters' numbers this report is about, and "mid" isolates the rules. A run
of the same matrix on 000183c (main 952c7f2, before HOR-228/234) agreed: every run killed Baal, Hell's Act IV god lives
1.8. The runs of "after" are in
`tools/harness/reports/baseline/hor178-after/` (report.md there is report.ts's).

## How a Nightmare or Hell run starts

- **Every run starts at level 1**, on every difficulty (Game.reset): the build, the level-ups and the cards are the
  run's own. A class opens Nightmare by killing Baal on Normal, and Hell on Nightmare (meta.ts `unlockAfter`).
- **What lasts between runs** is the save's: Charsi's ranks (bought with every run's gold, shared by all classes), each
  class's worn gear and inventory, the shared stash. Since HOR-260 no item asks a Required Level, so carried gear works
  from the first minute.
- **The harness played a fresh profile** (no gear, no ranks) on every difficulty, which no player meets Nightmare with:
  HOR-158's Nightmare and Hell sample was a level-1 hero in nothing against Nightmare's numbers.

### The carried start (`src/game/carryOver.ts`, dev only)

`?carry` with `?class=` and `?difficulty=` starts the run as a class that has just finished the difficulty below
(Game.ts boot, behind `import.meta.env.DEV`). `matrix.ts` and `kite.ts` add it to every Nightmare and Hell run; `--bare`
plays a fresh profile instead. Each run's JSON keeps what it carried (`carried`: ranks and gear by name).

- **Gear:** a rare or better in every slot (weapon, shield unless the weapon takes both hands, helm, armor, gloves, belt,
  boots, amulet, two rings), suiting the class, rolled as the difficulty below drops them in its last minute (as
  Charsi's stock rolls: `runItemLevel(30, from)`, Act V's area level, its price minutes ahead). For Nightmare that is
  Normal's Act V (item level 43), for Hell Nightmare's (66). It is the generous end of what a class finishes a
  difficulty with: no slot empty, no magic item left.
- **Charsi's ranks:** what the difficulty's gold buys, cheapest rank first. Measured on 4896cee: a full Normal run banks
  6,000-6,800 gold (god, Paladin and Sorceress), a kiting run that dies in Act IV 3,500-4,600. Ten Normal runs, most
  short of Baal, are about 40,000 gold: six ranks of each attribute and Gold Find, five of Magic Find, four of Replenish
  Life, three of Damage Reduced, rerolls, skips and banishes, and a Resurrect. Nightmare's piles are twice Normal's
  (`DIFFICULTY.gold`), so a class going into Hell has every rank (115,000 gold's worth).

## What D2 does per difficulty, and what changed

Read from the 1.14 MPQs (levels.txt, monstats.txt, monlvl.txt, difficultylevels.txt) and the extracted catalog.

| D2 | Normal / Nightmare / Hell | Here before | Here after |
|---|---|---|---|
| levels.txt MonDen | the same number on all three in every area (520 Blood Moor, 880 desert, 800 Chaos Sanctuary) | Nightmare and Hell filled by the run's clock: 25 + 13 a minute, Act III opening near 200, Act IV/V at the 450 cap | the act's own clock on every difficulty (`densityClock`) |
| act-boss lairs, the Sanctuary's seal rooms | the same on all three | Normal-only lull (HOR-170, HOR-210) | `lull` on every difficulty |
| levels.txt MonLvlEx | Act I 1-12 / 36-43 / 67-73, Act IV 26-28 / 56-58 / 82-85: each area's level carries the climb | toughness by the run's clock on top of D2's climb | the act's own clock (`lifeClock`), as Normal |
| hit share past Act I's levels | (Normal's survivor numbers × D2's ratio^TAKEN) | full hits on Nightmare and Hell | `monsterHitShare` by the Normal level on all three |
| act-boss hit vs a D2 character's life at its level | Andariel 12 / 49 / 75, her swing 6-19 / 73-90 / 153-187 | full survivor hit × ratio^0.25 | D2's share on the difficulty (`actBossHitShare`) |
| elemental hits (monstats El1 at monlvl L-DM, HOR-203) | a Gloam's bolt 1-8 / 41-82 / 182-273 (14× and 51×, swing 2.5× and 5.5×) | the swing's ratio | its own ratio^TAKEN |
| difficultylevels.txt MonsterSkillBonus | 0 / 3 / 7 | none | own-damage missiles (Bone Spirit) at the bonus level, ratio^TAKEN |
| MonsterColdDivisor, MonsterFreezeDivisor, AiCurseDivisor | 1 / 2 / 4 | none | chill, freeze and curses on the hero last 1/2 and 1/4 as long |
| ResistPenalty | 0 / -40 / -100 | none | added to the hero's fire, cold, lightning and poison resistance before the caps |
| LifeStealDivisor | 1 / 2 / 3 | (main's HOR-234 does it) | unchanged |
| HOR-208's cap on monsters that fight from afar | (no D2 counterpart) | already on every difficulty, a third of the floor | unchanged; with the act's clock its cap is Normal's 30 |

Checked and left as they are:

- **Monster levels.** The catalog takes Nightmare's and Hell's numbers at monstats' Level(N)/Level(H). D2 uses the
  area's level (levels.txt MonLvl2Ex/3Ex) for a regular monster there; on the wilderness path the run walks they agree
  to within a level or two (Blood Moor 36/67 for both, Catacombs 42-43/72-73 against 42-43/72-73, desert 43-46/75-77).
  Some dungeons differ (Den of Evil 79 in Hell, its Zombies 67), which the run doesn't walk.
- **The horde's damage share (TAKEN.damage 0.25).** D2's own bite of a character's life: a Nightmare Act I monster hits
  5.6 times its Normal hit (median over the act's roster) and a Hell one 14 times, against a D2 character with 3.9 and
  6.6 times the life at those monster levels (levels 5 → 37 → 67): 1.4 and 2.1 times Normal's bite. TAKEN's 0.25 gives
  1.5 and 1.9. In Act IV (27 → 57 → 84) D2's is 1.3 and 1.9 against 1.3 and 1.5.
- **Act bosses.** D2's share of a character's life a hit, at the boss's level on the difficulty, is 0.7-2.1 times
  Normal's on Nightmare (Mephisto 0.73, Duriel 1.55, Diablo 2.0, Andariel 2.1) and 1.0-3.1 times on Hell. TAKEN alone had
  them at 1.1-1.6 and 1.3-1.9; they now take D2's (Andariel's and Diablo's bite goes up, Mephisto's down).
- **TAKEN.life (0.25).** Tried at 0.33 and 0.4 with single 3-minute Hell runs, as the carried hero mows Nightmare and
  Hell: at 0.33 a Sorceress and an Assassin were still level 1 three minutes into Hell (Fire Bolt and Fire Blast never
  killing Act I's Hell monsters at 5.9× their Normal life), at 0.4 the Amazon too. A run's level-1 opening is the
  limit; it stays at 0.25.
- **MonUMin/MonUMax** (unique and champion packs an area holds): Nightmare's are about 3×, Hell's 5× Normal's. Not
  done here: champion packs come every 90 s of every act on all three (acts/index.ts). See "What's left".

## Before / mid / after

Medians over the runs that reached each act; lives are damage taken in an act over the act's average maximum life.
Normal for reference: hor216-full (3b121d1, a fresh profile, smart, 3 runs).

| | Before | Mid | After |
|---|---|---|---|
| Nightmare kite: deaths in Acts I-V; Baal killed | 0 / 0 / 0 / 9 / 3; 2 of 14 | 0 / 0 / 0 / 0 / 0; 14 of 14 | 0 / 0 / 0 / 0 / 0; 14 of 14 |
| Nightmare kite: lives in Acts I-V | 0.3 / 0.8 / 1.7 / 5.7 / 6.6 | 0.4 / 0.2 / 0.3 / 1.0 / 0.6 | 0.3 / 0.3 / 0.4 / 1.0 / 0.6 |
| Nightmare god: lives in Acts I-V | 0.4 / 0.6 / 1.1 / 8.1 / 10.5 | 0.3 / 0.3 / 0.4 / 0.9 / 0.7 | 0.3 / 0.3 / 0.3 / 1.0 / 0.6 |
| Hell kite: deaths in Acts I-V; Baal killed | 0 / 0 / 0 / 6 / 5; 3 of 14 | 0 / 0 / 0 / 0 / 0; 14 of 14 | 0 / 0 / 0 / 0 / 0; 14 of 14 |
| Hell kite: lives in Acts I-V | 0.4 / 0.7 / 1.1 / 4.8 / 3.3 | 0.3 / 0.2 / 0.2 / 0.8 / 0.7 | 0.4 / 0.4 / 0.4 / 0.8 / 0.5 |
| Hell god: lives in Acts I-V | 0.6 / 1.0 / 2.1 / 12.8 / 17.2 | 0.3 / 0.2 / 0.2 / 0.8 / 0.5 | 0.5 / 0.4 / 0.7 / 1.2 / 0.8 |
| Kills a minute, god, Acts I-V (Nightmare; Hell) | 541 / 803 / 672 / 449 / 140; 299 / 565 / 479 / 235 / 94 | 394 / 360 / 383 / 378 / 262; 338 / 392 / 370 / 353 / 279 | 405 / 370 / 405 / 333 / 257; 251 / 266 / 334 / 278 / 246 |
| Hell kite: kills a minute in Act I | 387 | 364 | 160 |
| Act boss seconds, god (Nightmare; Hell) | 22 / 18 / 49 / 20 / 89; 23 / 26 / 64 / 22 / 93 | 24 / 23 / 18 / 26 / 62; 23 / 14 / 17 / 13 / 41 | 32 / 20 / 27 / 22 / 61; 39 / 26 / 29 / 20 / 77 |
| Field at its busiest, Acts I-V (kite) | 92 / 190 / 297 / 445 / 450 | 90 / 90 / 90 / 66 / 90 | 91 / 90 / 90 / 68 / 90 |
| Normal, fresh profile (reference) | kite: deaths 2 / 1 / 1 / 8 / 1, Baal 8 of 21; lives 1.7 / 1.0 / 1.4 / 2.4 / 2.7; god lives 1.5 / 1.5 / 1.7 / 7.4 / 3.3 | | |

- **Before:** with the carried start Nightmare and Hell were no longer HOR-158's Act I-II wall: every run cleared Acts
  I-III. They died in Acts IV and V, where the field had filled to the 450 cap by the run's clock (445 alive at the
  Sanctuary's busiest, 120 of them fighting from afar) and toughened eightfold on top of D2's climb: Bone Spirit (45% of
  Hell's Act IV damage, 11 of Hell's kiting deaths), the Megademons' Inferno, Storm Casters, and Act V's Death Mauler
  spit (53-56% of its damage). 2 of 14 Nightmare and 3 of 14 Hell kiting runs killed Baal.
- **Mid:** the field at the act's own size (90, 66 in the Sanctuary with HOR-208's cap and HOR-210's lull) and the act's
  own toughening cut Act IV's damage 5-15 fold. Every run killed Baal on both difficulties; Hell was no harder than
  Nightmare (Act IV god lives 0.8 and 0.9).
- **After:** D2's ResistPenalty makes Hell harder than Nightmare where its elements are: Hell's Act IV god lives 0.8 →
  1.2 (1.8 on 000183c; the Inferno, Storm Casters' and Burning Souls' lightning, Diablo's fire), Act III 0.2 → 0.7 (the
  Zakarum priests' lightning). Hell's opening is slower: Act I kills a minute fell from 364 to 160 kiting (main's
  Sorceress and Charged Bolt changes are in this step too; Fire Bolt and Fire Blast starts take minutes to get going in
  Hell). Every run still killed Baal, none spending a Resurrect (on 000183c two did: a Nightmare Storm Caster in Act IV,
  a Hell High Priest in Act III).

The carried hero is what makes the difference with Normal: with Normal's gear and the ranks she dealt 4-5 times a fresh
Normal hero's damage a minute in Act I (178,000 against 36,000-50,000) and 2.3 times in Act IV, while Nightmare's Act I
monsters have 2.2 times Normal's life and Act IV's 1.8. Her monsters die in half Normal's time.

## Is it done?

**Finishable: yes.** Every Nightmare and Hell run, kiting and god, kills Baal with a Normal- or Nightmare-finished class,
where before 2 and 3 of 14 kiting runs did and HOR-158's bare runs all died in Acts I-II. Every rule HOR-178 turned on
is D2's on all three difficulties.

**Hard: not yet, with this carried start.** Nightmare is now easier than Normal is for a fresh hero (Act IV kiting lives
1.0 against 2.4, no deaths against Normal's 13 of 21), and Hell only a little harder than Nightmare. Two things decide
how hard they should be, and both want a call or a measurement of their own:

1. **The carried start is the generous end.** A rare in every slot at the difficulty's last item level, and 40,000
   gold of ranks, is a careful player's kit. A typical one has magic items, empty slots and gear found earlier.
2. **What D2 adds that isn't here yet:** MonUMin/MonUMax's 3× and 5× unique and champion packs (more elites, but also
   more chests), and resistances on magic and rare gear (none roll them here, so ResistPenalty can only be met with
   uniques and the Paladin's auras: the reason it doubles Hell's elemental hits for every class but the Paladin).

## Changes (file:line on 6edf662)

- `src/game/difficulty.ts:163-190` `monsterClock`, `lifeClock`, `densityClock`: the act's own clocks on every
  difficulty (the `actClock`, `actDensity`, `actLife`, `lair` and `hitShare` flags are gone).
- `src/game/difficulty.ts:215` `monsterHitShare(level)`: on every difficulty, by the Normal level.
- `src/game/difficulty.ts:240` `actBossHitShare(level, hardLevel, damageGain)`: D2's share of a character's life at the
  boss's level on the difficulty.
- `src/game/difficulty.ts:69-87, 97-146`: difficultylevels.txt's `coldDivisor`, `curseDivisor`, `resistPenalty`,
  `monsterSkillBonus`; `TAKEN` documented (`:28-44`).
- `src/game/field.ts:42` `lull(bossCome, seals)`: on every difficulty; `src/game/stage.ts` calls it so.
- `src/game/bestiary.ts:686-698`: an elemental hit's and an own-damage missile's ratio on the difficulty;
  `hardLevel` (`:782`, monstats Level(N)/(H)).
- `src/game/enemies.ts:439`: the act boss's share with its level and gain on the difficulty.
- `src/game/combat.ts:241` `resisted(player, element, penalty)`, applied in `takeHit` and to poison (Game.ts).
- `src/game/playerAfflictions.ts:61, 80, 92`: chill, curse and freeze lengths over the divisors.
- `src/game/carryOver.ts`, `src/game/Game.ts:472`, `src/game/config.ts` (`?carry`), `tools/harness/matrix.ts`,
  `kite.ts` (`--bare`), `driver.ts` (a run's `gold`), `summary.ts` (`carried`): the carried start.
- Tests: `tests/carryOver.test.ts` (new), `tests/difficulty.test.ts`, `tests/seals.test.ts`.

## What's left

- Decide how hard Nightmare and Hell should be for a carried class, then measure with a more typical carried kit (a
  `CARRY` profile of magic and rare gear from several minutes) next to this one.
- MonUMin/MonUMax: champion packs every 30 s on Nightmare and 18 s on Hell, as D2's 3× and 5×, measured for their
  chests as well as their damage.
- Resistances on magic and rare gear (D2's resist affixes), which ResistPenalty assumes a player can stack.
- Hell's opening is the limit for monster life: in single 3-minute Hell runs on the final code, Sorceresses and
  Assassins (Fire Bolt, Fire Blast) were at levels 1-12 at minute 3 where the others were at 23-29, and Hell's Act I
  kills a minute are under half Nightmare's. A higher TAKEN.life wants a stronger opening first.
