# Every pack member's party: the Fallen, Scarabs and Flayers at D2's pack sizes (HOR-323)

2026-10-15, on `worktree-agent-a2829e1f7474e5d09` (main `2538910`, HOR-321's merge). Follows
[2026-10-15-second-minion](2026-10-15-second-minion.md)'s "Not changed".

## What D2 does

Read from D2MOO (github.com/ThePhrozenKeep/D2MOO, D2Game 1.10f; 1.14d's tables have the same columns):

- **A field group is spawned with flags 0.** `sub_6FC677D0` (`MonsterRegion.cpp`) spawns the group's first monster with
  `sub_6FC6A030(..., nFlags 0)`, then MinGrp-MaxGrp minus one more beside it with `sub_6FC69F70(..., nFlags 0)`. Both go
  through `D2GAME_SpawnNormalMonster_6FC68E30`, which ends `if (!(flags & 0x40)) sub_6FC69C00(...)`: **every member of
  the group rolls its own PartyMin-PartyMax party.** The party's members come with 64 and bring none
  (`sub_6FC69C00`, `MonsterSpawn.cpp`). The 0x40 test is in D2MOO's commented decompile, as HOR-321's doc noted; the
  rest is reimplemented code.
- **The party is minion1 (and minion2), even when that's the monster's own kind.** `sub_6FC69C00` only checks
  `wMinion[0]` is a valid row. A Flayer (`fetish3`, minion1 `fetish3`, party 1-3) in a group of 1-3 brings 1-3 more
  Flayers each.
- **The Fallen and the Scarabs come as one.** `D2GAME_PopulateRoom_6FC67190` keeps MinGrp-MaxGrp at 1-1 when
  `nBaseId` is FALLEN1 or SCARAB1, so their pack is the one and its party: `fallen1` 1 + 2-3, `scarab4` 1 + 4-5.

The game spawned `group` (MinGrp-MaxGrp) alone, cut to the Director's budget, and gave the whole pack one party of the
leader's minions not of its own kind (`bestiary.ts partyKinds` filtered its own kind out).

## What changed

- `src/game/bestiary.ts`:
  - `partyKinds` keeps a minion of the monster's own kind.
  - The catalog's `group` is 1-1 for monsters whose `base` is `fallen1` or `scarab1` (`FIELD_LONE`).
  - `fieldPack(type, budget, partyReady, roll)`: the pack as D2 spawns it, one entry per group member with that
    member's party (minion1/minion2 in turns, as HOR-321). The Director's budget cuts it a member at a time, the first
    always, as the group was cut before; a member's party comes whole (HOR-202).
  - `packDebt(type, pack, budget)`: how much of what the pack brought past its budget is more of its own kind.
- `src/game/stage.ts`:
  - `spawnPack` spawns `fieldPack`'s members and parties, and counts the parties' ranged monsters toward the frame's
    ranged cap too (they weren't).
  - The Director keeps `owed`: own-kind overrun that left the field above its floor and the second's batch. The next
    batches are that much smaller. Below the floor nothing is owed, since the next frames' top-up already makes up
    for it. `owed` resets as each act starts.
- `src/game/monsterBank.ts`: unchanged in what it asks. A party of a pack's own kind is its own look, and
  `tests/monsterDemand.test.ts`'s whole-run check (asked equals worn, every stage and difficulty) still passes.

Pack sizes (average monsters a pick brings), by the frame's budget: 2 is a second's batch in the first minutes, 8 is a
frame's top-up. Before is HOR-321's code.

| Monster | MinGrp-MaxGrp, party | batch of 2 | top-up of 8 | unbudgeted (D2's) |
|---|---|---|---|---|
| Fallen `fallen1` | 2-3, 2-3 | 2.0 → 3.5 | 2.5 → 3.5 | 2.5 → 3.5 |
| Fallen `fallen4` | 3-5, 3-5 | 2.0 → 5.0 | 4.0 → 5.0 | 4.0 → 5.0 |
| Scarab `scarab4` | 4-5, 4-5 | 2.0 → 5.5 | 4.5 → 5.5 | 4.5 → 5.5 |
| Flayer `fetish3` | 1-3, 1-3 | 1.7 → 3.0 | 2.0 → 5.9 | 2.0 → 6.0 |
| blowgun Flayer `fetishblow3` | 2-2, 2-2 | 2.0 → 3.0 | 2.0 → 6.0 | 2.0 → 6.0 |
| Soul Killer `fetish4` | 2-3, 2-3 | 2.0 → 3.5 | 2.5 → 8.3 | 2.5 → 8.7 |
| Zakarum Priest `cantor3` | 1-2, 2-4 zealots | 4.5 → 4.0 | 4.5 → 6.0 | 4.5 → 6.0 |
| Oblivion Knight `doomknight3` | 1-2, 2-4 Doom Knights | 4.5 → 4.0 | 4.5 → 6.0 | 4.5 → 6.0 |
| Fallen Shaman `fallenshaman1` | 1-1, 2-6 | 5.0 → 5.0 | 5.0 → 5.0 | 5.0 → 5.0 |

Leaders whose group can be more than one (Zakarum Priests, Oblivion Knights, Doom Knight magi, Act V's Fallen
Shamans) now bring a party for each, when the budget has room for a second leader. In a batch they bring one leader
and his party where they brought two leaders and one party.

## Why the overrun is paid back

The Director counts monsters: the floor (25, then 13 more a minute) is topped up, and each second's batch of
`1 + minute / 3` comes on top (HOR-170/208/210). A pick whose pack runs past the frame's budget adds the overrun
above that. Before, only a leader's party of another kind overran, as tuned in HOR-202. With D2's sizes every Fallen
pick of a batch of two brings 3-4, so Act I's batches ran half again over.

Unpaid (first matrix, `hor323-unpaid`, at `3dbe994`), Act I's field at its busiest held 133 (kite) and 160 (god)
against the baseline's 105 and 91, the Fallen 104 and 119 of them against 51 and 42 (in view + out). They scatter as
D2's Fallen do and outlive what the kiting driver kills. The other acts didn't move (Act II 92/97, III 90/90). So
the own-kind part of an overrun is owed and paid from the next batches. Packs still come at D2's size, a little
less often. A leader's party of another kind still overruns unpaid, as before, so Acts IV and V keep their tuning.

## Balance

Command: `node tools/harness/matrix.ts --classes necromancer --modes kite,god --runs 3 --workers 1 --port-from 18200
--url http://localhost:18290/ --max-load 14 --out tools/harness/reports/hor323-after` (24 runs, 22.3 min wall, 0
errored, no flags), against the baseline `hor264-after`: the same command on `e65e5c3` (HOR-264's branch; main has
since merged HOR-286's capped fixed steps, HOR-258, HOR-201/309 and HOR-321, which this can't separate out). Copied to
`tools/harness/reports/baseline/hor323-after/`.

The field at its busiest (alive, median over runs of each run's 90th percentile), before → after:

| Act | kite | god | Fallen / Flayers (in view + out), kite | god |
|---|---|---|---|---|
| I | 105 → 93 | 91 → 92 | Fallen 37+14 → 27+16 | 27+15 → 30+13 |
| II | 95 → 92 | 90 → 91 | | |
| III | 90 → 90 | 90 → 90 | Flayer 14+11 → 16+12 | 15+9 → 18+12 |
| IV | 69 → 67 | 67 → 66 | | |
| V | 81 → 93 (3 → 6 runs) | 94 → 92 | | |

Every act stays at its floor, as HOR-208's census found it. In view, Act I kite 79 → 69 and god 60 → 64. Act III's
ranged stays at 29-30 (the cap's 30); the Flayer packs' blowguns count toward it, parties included now.

Outcomes, kite (3 runs each), before → after:

| Build | Furthest | Deaths | Lives/min I / III | Kills/min |
|---|---|---|---|---|
| bone | Act IV → Baal 3/3 | 3 → 0 | 0.1 / 0.2 → 0.15 / 0.1 | 207 → 279 |
| poison | Act IV → Act IV | 3 → 3 | 0.07 / 0.18 → 0.14 / 0.23 | 216 → 225 |
| summon | Act V → Act V | 3 → 3 | 0.16 / 0.09 → 0.11 / 0.04 | 180 → 182 |
| smart | Baal 2/3 → Baal 1/3 | 1 → 2 | 0.05 / 0.07 → 0.09 / 0.28 | 221 → 236 |

God mode: all 12 runs kill Baal on both sides. Act I lives/min goes 0.09-0.13 → 0.09-0.17. The moves are within
three runs' noise both ways (bone's three deaths went, smart gained one). Nothing says the Fallen's or Flayers'
bigger packs make Acts I or III harder or easier as a whole.

`npm run balance:quick -- --workers 1 --port-from 18200 --url http://localhost:18290/ --max-load 14 --out
tools/harness/reports/hor323-quick` on `05e7f15` (7 classes × smart × kite, 3 runs of 12 minutes, so Acts I and II):
**passed**, 0 errored, no deaths. Its only flags warn about the Barbarian (0.33 lives/min in Act I, 0.29 in Act II,
2.4× the median class). The baseline's quick (`hor264-after/quick`) warned about him too (0.37 in Act II), and about
the Paladin and Sorceress there. Its field: Act I 102 → 90 alive (Fallen 14+9 → 16+11), Act II 78 → 85 (Death Beetles
6+7 → 12+15, the Scarabs' 1 + 3-5), both under the 90 floor of the act's fifth minute. Kills a minute rose for every
class (median 244 → 297). That's more than this change's packs account for: HOR-286's fixed steps and the merges since
`e65e5c3` are in it too. Copied to `tools/harness/reports/baseline/hor323-after/quick/`.
