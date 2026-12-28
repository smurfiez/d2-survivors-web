# Each set piece by its rarity alone, measured, 29 Oct

HOR-3731. A player found 20 or more of Tal Rasha's Guardianship, 2 of her belt and none of her helm or amulet. Since HOR-3105 a set item drop picks any set item in reach ([the record](2026-10-25-set-pick.md)). Two parts of that pick tilted it. Hell's elite bases counted as Hell's own, so every other piece was "outlevelled" and came a quarter as often. The class's own pieces came three times in four. Played on the owner's Mac, in Node.

## The rule

- **D2's rule:** a set roll that hits picks one of the dropped base's set items, by setitems.txt rarity. A piece's odds are its base's chance to drop by the treasure class, times that base's set roll at the item level, times its rarity on the base. A low base at Hell's item levels rolls a set item far more often, so D2's Tal Rasha's Adjudication (an amulet) is the likelier piece and her Guardianship one of the rarest.
- **The genre's need:** every piece of a set within reach. The owner's HOR-3105 call keeps an elite piece about as easy to find as an elite unique.
- **The choice:** each piece by its setitems.txt rarity alone against the others on its base (`items.ts` `setPool`, `SET_WEIGHT`). No piece is outlevelled and none is the class's own. D2's own odds of each piece would put an elite piece back some 2,800 Hell runs away (below), against the owner's HOR-3105 call, so they're not taken. The pick decides which set item drops, never whether one drops, so the set rate is HOR-3090's.

## Share of Hell set drops

Hell horde drops at the run's item levels, all seven classes, 3,000 a class, MF 0 (MF 300 within 0.01 points):

| Piece | Before | D2's rule | D2's odds in this pick (not taken) | After |
|---|---|---|---|---|
| Tal Rasha's Guardianship (chest) | 1.03% | 0.02% | 0.01% | 0.34% |
| Tal Rasha's Adjudication (amulet) | 0.13% | 0.17% | 0.17% | 0.18% |
| Tal Rasha's Horadric Crest (helm) | 1.05% | 0.20% | 0.23% | 0.88% |
| Tal Rasha's Fine-Spun Cloth (belt) | 0.92% | 0.35% | 0.30% | 0.88% |
| Tal Rasha's Lidless Eye (orb) | 0.37% | 0.05% | 0.07% | 0.88% |
| Immortal King's Soul Cage | 0.46% | 0.02% | 0.01% | 0.16% |
| Civerb's Icon | 0.94% | 1.16% | 1.21% | 1.23% |

- The set rate is unchanged: 0.241% of drops at MF 0, 0.656% at MF 300.
- Her chest now comes about twice as often as her amulet, where it was 8 times over the whole Hell run and 20 times at item level 85-99. Her amulet stays rare, as it is in D2: it has rarity 1 against Civerb's Icon's 7 among the set amulets.
- Her chest comes less often than her helm because its Lacquered Plate is only in reach of Hell's later treasure classes (`baseCap`).

## The chase

`tools/set-chase.ts`, `SET_CHASE=20000 SET_RULES=any npx vitest run tests/setPick.test.ts --silent=false`. For each base tier, the table compares how many drops its median set piece takes with how many its median unique takes:

| Cell | Normal | Exceptional | Elite | Tal Rasha's Guardianship |
|---|---|---|---|---|
| Hell, MF 0, before (HOR-3105's record) | 0.88x | 0.83x | 0.90x | 49 runs |
| Hell, MF 0, D2's odds in this pick (not taken) | 0.69x | 4.5x | 50x | 1 in 2.88M drops, about 2,770 runs |
| Hell, MF 0, after | 0.69x | 1.02x | 2.68x | 1 in 154,000 drops, about 148 runs |
| Hell, MF 300, after | 0.60x | 0.88x | 2.36x | 1 in 57,000 drops |
| Terror, MF 0, after | 0.66x | 0.66x | 2.44x | 1 in 40,000 drops |

- Runs are at HOR-3105's 1,040 drops a Hell run.
- The elite pieces lose the fourfold lift that was the skew. They end at 2.4-2.7 times an elite unique's drops, where D2's own odds put them at 50.
- A Hell set item is on a normal base 65% of the time (Terror 57%). It was 45% before and 93% under D2's rule.
- `tests/setPick.test.ts` holds each tier within 3x of a unique's, and a normal base under 70% of the time.
