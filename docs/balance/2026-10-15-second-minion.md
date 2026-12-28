# A leader's second minion type (HOR-321)

2026-10-15, on `claude/hor-321-second-minion`, stacked on HOR-309's `claude/hor-309-monsterbank-waste` (itself on
HOR-201's `claude/hor-201-monsterbank-first-frame`; neither merged yet).

monstats.txt gives some leaders two minion types, `minion1` and `minion2`. In D2 1.14d's tables that's only the Flayer
Shamans: `fetishshaman1`-`8` and `fetish11` (minion1 a Flayer, minion2 a blowgun Flayer). The catalog has five of them:
`fetishshaman2`/`3`/`4` (party 2-7) and `fetishshaman6`/`8` (party 2-5). The game spawned only `minion1`. So did D2?

## What D2 does

Read from D2MOO (github.com/ThePhrozenKeep/D2MOO, the reimplementation of D2Game; it targets 1.10f, and the 1.14d
tables use the same columns):

- **A field leader's party takes turns between minion1 and minion2.** `sub_6FC69C00` (D2Game.0x6FC69C00,
  `source/D2Game/src/MONSTER/MonsterSpawn.cpp`) rolls `nPartyMin` + a roll up to `nPartyMax`, then for each member spawns
  `wMinion[nMinionIndex]`. The index starts at 0 and steps after each member, back to 0 once it passes `nThreshold`.
  The threshold is 1 when `wMinion[1]` is a valid row, else 0:

  ```
  int32_t nThreshold = 0;
  if (pMonStatsTxtRecord->wMinion[1] >= 0 && ...) nThreshold = 1;
  ...
  monCreate.nMonsterId = pMonStatsTxtRecord->wMinion[nMinionIndex];
  ...
  ++nMinionIndex;
  if (nMinionIndex > nThreshold) nMinionIndex = 0;
  ```

  So a Flayer Shaman's 2-7 are a Flayer, a blowgun Flayer, a Flayer, and so on. It isn't random. The smallest party
  (2) already has one of each.
- **Who gets a party.** `D2GAME_SpawnNormalMonster_6FC68E30` (same file) calls `sub_6FC69C00` after the boss mods
  unless the spawn's flags hold 0x40: `if (!(v90 & 0x40)) sub_6FC69C00(...)`. Party members are spawned with 64, so
  they bring no party of their own. **This call site is only in D2MOO's commented decompile**: the function body there
  is still a stub that returns null. `sub_6FC69C00` itself is reimplemented. That's the one soft spot in the reading.
- **A unique's or super unique's minions are minion1 only.** `D2GAME_SpawnMinions_6FC6F440` (D2Game.0x6FC6F440,
  `source/D2Game/src/MONSTER/MonsterUnique.cpp`) sets `nMinionId = wMinion[0]` when valid, else the unique's own class,
  and spawns that many times. `wMinion[1]` isn't read. Callers:
  - `D2GAME_SpawnSuperUnique_6FC6F690`: superuniques.txt MinGrp-MaxGrp, plus the difficulty when both are set.
  - `sub_6FC6E8D0`, a random unique in the field: 3-6.
  
  Both spawn the unique through `D2GAME_SpawnMonster_6FC6F220`, with flags 64 or 98. Both hold 0x40, so a unique brings
  no monstats party besides those minions.

So **Witch Doctor Endugu brings Soul Killers (`fetish4`) only**, as the game already did. A unique Flayer Shaman brings
Flayers only. A field Flayer Shaman brings both kinds, alternating.

## What changed

- `src/game/bestiary.ts`: `partyKind` became `partyKinds`. It lists the leader's minion types not of its own kind, as
  many as its largest party holds. `partyMember(kinds, i)` is the i-th member's kind, D2's turns. `uniqueMinionKind` is
  unchanged; its comment now cites `D2GAME_SpawnMinions_6FC6F440`.
- `src/game/stage.ts` `spawnPack`: member `i` of the party is `partyMember(kinds, i)`. The party waits until every
  kind's look is loaded. Counts are unchanged: `between(type.party)` members, as before.
- `src/game/monsterBank.ts` `demandType`: a field leader asks for every `partyKinds` look. A unique still asks for
  `uniqueMinionKind` alone.
- `tests/monsterDemand.test.ts`:
  - The fixture shaman's party is a Flayer, a blowgun Flayer, a Flayer and so on.
  - A party of at most one asks for only the first kind.
  - A unique shaman still asks for Flayers alone.
  - The whole-run check's model of what's worn spawns the party by `partyMember`, so asked equals worn over every
    stage and difficulty.

**Which leaders changed.** All five catalog shamans now bring both kinds:

| leader | party | brings |
|---|---|---|
| Fetish Shaman `fetishshaman2` | 2-7 | `fetish2` and `fetishblow2` |
| Flayer Shaman `fetishshaman3` | 2-7 | `fetish3` and `fetishblow3` |
| Soul Killer Shaman `fetishshaman4` | 2-7 | `fetish4` and `fetishblow4` |
| Flayer Shaman `fetishshaman6` | 2-5 | `fetish6` and `fetishblow6` |
| Soul Killer Shaman `fetishshaman8` | 2-5 | `fetish8` and `fetishblow8` |

Only two of them lead field packs in the stages, on every difficulty:
- **`fetishshaman2` in the Great Marsh.** Its phase rolls no blowgun Flayers of its own, so the blowgun Fetish
  (`fetishblow2`) is new there. The bank now asks for its look and its missile with the shaman.
- **`fetishshaman3` in the Flayer Jungle.** The phase already rolls `fetishblow3`.

`fetishshaman4` is Witch Doctor Endugu's class. As a super unique he brings his minions as a unique, so he and any
unique shaman are unchanged.

## Not changed (filed)

D2 gives a party to every monster spawned without 0x40, group members included (`sub_6FC677D0`,
`MonsterRegion.cpp`, spawns its group with flags 0). So a monster whose `minion1` is itself brings more of its kind:
- each of a Fetish group's 1-2 brings 1-2 more;
- a Fallen or Scarab group is forced to one (`nBaseId` FALLEN1/SCARAB1 in `D2GAME_PopulateRoom_6FC67190`), and its party of 2-5
  makes the pack.

The game spawns `group` alone and skips a party of its own kind, so these packs differ from D2 in size. That's a
count change, outside this issue: **HOR-323**, done in [2026-10-15-field-parties](2026-10-15-field-parties.md).
