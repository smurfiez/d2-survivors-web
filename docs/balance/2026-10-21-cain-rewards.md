# Cain's rewards, measured, 21 Oct

HOR-1638 (Cain's quests 7/8): every one of Cain's gifts on a hero, measured run by run against the same hero without
them, as [the design's §11](../design/2026-10-21-cain-challenges.md#11-balance-the-budget-and-how-its-measured) sets
out. Played in a cloud session on `claude/hor-1638-cain-measure` at `f959d1a` (feature/cain at `472204f` plus the
harness), in Node at 4 workers, 2 runs a class, into fresh folders. The runs stay on disk, 44 MB, too big to commit:
`tools/harness/reports/2026-10-21-cain/` (`pairs/`, `twins/`, `own/`, `god-continued/`).

## Verdict

**It fails, and the fix is the user's call.** The full set of gifts makes Normal and Nightmare far easier than the
design's ×1.1-1.3 estimate. Hell and the Terror climb hold.

| Passing condition (§11) | Full set (`--cain full`) | Verdict |
|---|---|---|
| No hard-gate row easier on the twin than its pair (paired sign test) | Normal's Act II AFK 61 s → 139 s to death (later 13 / sooner 1, p 0.002); Nightmare's 63 s → 224 s (8 / 0, p 0.008); Normal's Act V 40 s → 96 s (p 0.07); Hell's 166 s → 185 s (p 0.45) | **FAIL** |
| Veteran P/T at most 1.6 | continued Nightmare I-V 1.60, **2.28, 3.36, 1.77, 1.81**; Hell 0.76-0.93 | **FAIL** (Nightmare) |
| The climb's median tier within 4-10 | 5 (its pair's 5) | PASS |

**The threat-side steps the ticket allows can't reach what fails.** Both of them touch Hell or Terror:
`CONTINUED_TAKEN.life.hell` 0.9 → 1 (`difficulty.ts`) is Hell's monster life alone, and T6's tier is a quest's
condition. What fails is Normal and Nightmare, and Hell's rows pass. So neither step went in, and no game code changed
but `quests.ts`'s numbers.

**What it needs is the user's call, as the design reserves it:** gifts working only from their own difficulty up
(decision 4 chose "always"). That variant was measured too (below). It cuts most of the ease: Nightmare's veteran P/T
passes, and fresh Normal is ×1.17. But Normal's Act II AFK is still later on the same heroes (60 s → 71 s, p 0.002).

## The arms

Each twin is its pair's arm with `--cain full`: every gift of the 24 quests used, the three Books on the three trees
(the damage tree first), the four Tomes on AUTO STATS's damage attribute, four Potions (+80 D2 life, 160 shown), four
Scrolls (+40 to all resistances) and the Horadric Scroll (+1 to all skills). In all, +2 to all skills, +20 to one
attribute, +160 life, +40 resistances. A twin from act-start checkpoints also takes RETURNING_RANKS, so its pair is the
returning player's arm (`targets.ts` `CAIN_ARMS`, `CAIN_PAIRS`).

| Twin | Pair | Runs paired |
|---|---|---|
| fresh-cain | fresh | 14 |
| afk-1-cain | afk-1 | 14 |
| continued-cain | continued-returning | 8 |
| afk-2-cain | afk-2-returning | 14 |
| afk-5-cain | afk-5-returning | 8 |
| afk-nightmare-cain | afk-nightmare-returning | 8 |
| afk-hell-cain | afk-hell-returning | 8 |
| terror-1-cain | terror-1 | 14 |
| terror-climb-cain | terror-climb | 14 |

- **The checkpoint arms** pair 8 runs: the fresh arm's runs that died before Act V left 6 combinations with no Act V
  checkpoint (left out of both sides).
- **The tier arms** first had heroes for the Druid and Assassin only, the two classes whose kiting continued runs
  killed Hell's Baal: the gate's known blind spot. The other five classes' Hell's Baal heroes came from god-mode
  continued runs (`god-continued/`, 10 of 10 killed him; matrix.ts `--terror`'s own fallback), so all 14 runs a tier
  arm played. The Amazon's came from `continued-returning`'s kiting hero, which had killed him by then. Each pair and
  twin started from the same hero file.
- **Checked, not a bug:** every twin starts with exactly +160 life over its pair, fresh or restored, so nothing is
  counted twice. The size is the gifts': +2 to all skills is worth more here, where a skill level counts for 2.5 of
  D2's (`gearHooks.ts` `d2Level`). A Druid's Lycanthropy and werebear raised his Terror life from 6,943 to 9,448.

## The full set, paired

Twin over pair, run by run on the same heroes: P/T over all acts, the pairs lower and higher, and an AFK arm's seconds
from her standing still to her death.

| Twin / pair | Deaths, pair → twin | P/T, twin over pair | AFK, seconds to death |
|---|---|---|---|
| fresh-cain / fresh | 7 → 2 of 14 | ×2.69 (0 lower / 14 higher, p < 0.001) | - |
| afk-1-cain / afk-1 | 14 → 14 | ×4.11 (0 / 13, p < 0.001) | 68 → 113 (later 14 / sooner 0, p < 0.001) |
| continued-cain / continued-returning | 3 → 2 of 8 | ×2.21 (1 / 7, p 0.07) | - |
| afk-2-cain / afk-2-returning | 14 → 14 | ×1.75 (0 / 11, p < 0.001) | 61 → 139 (13 / 1, p 0.002) |
| afk-5-cain / afk-5-returning | 8 → 8 | ×1.39 (2 / 3, p 1.00) | 40 → 96 (7 / 1, p 0.07) |
| afk-nightmare-cain / afk-nightmare-returning | 8 → 7 | ×1.56 (0 / 6, p 0.031) | 63 → 224 (8 / 0, p 0.008) |
| afk-hell-cain / afk-hell-returning | 8 → 8 | ×1.80 (1 / 7, p 0.07) | 166 → 185 (5 / 2, p 0.45) |
| terror-1-cain / terror-1 | 3 → 2 of 14 | - | - |
| terror-climb-cain / terror-climb | 11 → 12 of 14 | tier reached, median 5 → 5 (higher 6 / lower 3, p 0.51) | - |

**On their own scale** (P/T against `PT_ANCHOR`), fresh Normal by act went from 0.76, 0.82, 1.05, 1.21, 3.30 to 2.34,
2.72, 3.40, 2.73, 5.05: past the design's 2.0, where §11 sends the call back to the user. Standing still from Act I she
went from P/T 1.00 to 4.36.

**The AFK gate, absolute** (dead within 3:00 from Normal's Acts II and V, within 1:30 from Nightmare's and Hell's):

| From | Pair (returning) | Full set | Own difficulty up |
|---|---|---|---|
| Normal II | 14 of 14, median 1:00 | 11 of 14, median 2:07 | 13 of 14, median 1:11 |
| Normal V | 8 of 8, 0:32 | 8 of 8, 1:17 | 8 of 8, 0:41 |
| Nightmare I | 7 of 8, 1:02 | 2 of 8, 3:39 | 4 of 8, 1:26 |
| Hell I | 3 of 7, 2:46 | 1 of 8, 3:05 | not played |

The pairs already miss the gate in Nightmare and Hell, as on main (HOR-1318's returning player). The gifts take
Nightmare's from 7 of 8 to 2 of 8.

## The user's option, measured: gifts from their own difficulty up

The same twins with the gifts a hero would have in that difficulty only: Normal's arms with Normal's set alone
(`--cain normal`: a Potion, a Scroll, a Book, a Tome), the Nightmare arms with Normal's and Nightmare's
(`--cain nightmare`), into `own/`. The continued twin's Hell acts had only those two sets too, so only its Nightmare
rows count.

| Twin / pair | P/T, twin over pair | AFK, seconds to death |
|---|---|---|
| fresh-cain / fresh | ×1.17 (3 / 11, p 0.057); Act I ×1.66 (p 0.013), II-V ×0.92-1.22 | - |
| afk-1-cain / afk-1 | ×1.60 (0 / 13, p < 0.001) | 68 → 85 (later 10 / sooner 3, p 0.09) |
| afk-2-cain / afk-2-returning | ×1.19 (1 / 9, p 0.021) | 61 → 77 (13 / 1, p 0.002) |
| afk-5-cain / afk-5-returning | ×1.15 (1 / 4, p 0.38) | 40 → 43 (4 / 4, p 1.00) |
| afk-nightmare-cain / afk-nightmare-returning | ×1.45 (2 / 4, p 0.69) | 63 → 123 (7 / 1, p 0.07) |
| continued-cain / continued-returning | Nightmare I ×1.15 (p 0.008), II-V ×0.88-1.11 | - |

- **Veteran P/T** in Nightmare: 1.52, 1.54, 1.06, 0.55, 0.61, inside 1.6.
- **Fresh Normal** by act: 1.00, 0.96, 1.31, 1.57, 2.79 (its pair 0.76, 0.82, 1.05, 1.21, 3.30). Act I's lift is the
  Potion and the Scroll on a level-1 hero: +40 life on 80.
- **Still easier:** Normal's Act II AFK, 61 → 77 s on the same heroes (p 0.002), though 13 of 14 still die within 3:00.
  The sign test counts direction, not size: +16 s, against the full set's +78 s.

## Cain's quests: the rates

The report-only engine's completions (`quests.ts`), by arm, the share of the arm's runs. The rewarded twins:

| Quest | fresh-cain (14) | continued-cain (8) | terror-1-cain (14) | terror-climb-cain (14) |
|---|---|---|---|---|
| N2 Act I by Name | 7% | 38% | 0% | 0% |
| N3 The Secret Cow Level | 0% | 0% | 0% | 21% |
| N4 Andariel at Full Strength | 100% | 75% | 14% | 14% |
| N5 Untouched by Duriel | 86% | 100% | 21% | 71% |
| N6 One Tree | 14% | 0% | 0% | 0% |
| M2 The High Council | 0% | 38% | 0% | 0% |
| M3 Duriel in Thirty | 0% | 38% | 7% | 50% |
| M4 Untouched by Mephisto | 0% | 13% | 14% | 29% |
| M5 The Chaos Sanctuary | 0% | 50% | 14% | 29% |
| M6 Six Evolutions | 0% | 63% | 36% | 43% |
| H4 One Tree in Hell | 0% | 0% | 7% | 7% |
| H5 Untouched by Diablo | 0% | 13% | 0% | 14% |
| T1 The Cow Tier | 0% | 0% | 0% | 21% |
| T3 Terror 10 | 0% | 0% | 0% | 21% |
| T5 No Potions | 0% | 0% | 0% | 21% |
| T6 Terror 20 (at tier 20) | 0% | 0% | 0% | 7% |

Never by any run: the three Searches for Cain (part 2's gibbet isn't built), H2 Pindleskin, H3 Rite of Passage, H6 Baal
in Thirty (at 30 s), T2 Every Act and T4 Three in a Row (tallied across runs: one climb's tiers rotate acts only by its
offers). The AFK arms complete Normal's boss quests at most. The full tables, every arm, are in each folder's
`pacing-check.md`.

- **Nightmare's tier is on target** in the veteran's arm: its hardest, M4, at 13%; its easiest, M6, at 63%.
- **Normal's** is too: N4 and N5 at 75-100%, N2 and N6 at 0-38%.
- **Hell's isn't, and no window fixes it.** The bot rarely plays Hell's acts well enough: H5 at 13%, the rest near 0.
  It's the bot's limit, not the quests'.

## The numbers set (`quests.ts` `QUEST_NUMBERS`)

| Number | Was | Now | From |
|---|---|---|---|
| M3 Duriel, seconds | 30 | **30** | 13 of the 52 rewarded runs that play past Normal (25%) beat it; their fights' fastest fifth 19 s, median 36 s (30 fights) |
| H6 Baal, seconds | 30 | **60** | None of the 14 rewarded Hell Baal fights came inside 30 s: 42, 46, 52, 55, 59, 68, 101 ... 195 s. One rewarded run in five that plays Hell (about 36) is the 7th fastest, 68 s; rounded to the harder minute |
| H3 the Ancients, seconds | 30 | **30** | Unmeasured. The bot slew all three in Hell or harder twice in 104 rewarded and paired runs, both in Terror climbs: 9 s (a pair, tier 6) and 55 s (a twin, tier 15). In Normal and Nightmare the twins took 9-64 s, median 28 s |
| T6 the tier | 20 | **15** | The best tenth of the 14 rewarded climbs: 15.2 (reached 23 and 17; the rest 1-11). At 15, 2 of 14 rewarded climbs clear it; at 20, 1 |

**Their names carry the design's numbers:** "Baal in Thirty" and "Terror 20", in `quests.ts` `QUESTS` and `ko.json`
("30초 안에 바알"). They're renamed with their Korean (the Quest Log, HOR-1637, and HOR-1639), outside this ticket.

## What's left

- **The user's call:** gifts from their own difficulty up, or another cut of the gifts (+2 to all skills is most of
  it). The full set as approved fails the gate.
- **Re-measure after it:** the twins with `--arms` and `--twins` ([release.md](../release.md#cains-rewarded-twins)),
  the own-difficulty rule as a `--cain` set of the harness if it's chosen.
