# An item's price level by where it dropped (HOR-3051), 25 Oct

The owner, 25 Oct: "can you just rework the clock thing?" An item's level (`Item.level`), which its sell price goes by (`items.ts` `sellPrice`: its rarity's gold and twice the level), was the run's world minute plus the difficulty's price minutes (0, 6, 12). A career's Nightmare and Hell and a Terror climb keep one world clock growing, so the same drop sold for more the longer a hero had played, and a long climb's drops passed the level the reader kept (HOR-2879). The owner's rules: no nerf (gold income must not drop), each stage within about ±10% of today, Terror still growing with the tier.

## The rule now

`items.ts` `priceLevel`: a drop's D2 item level less 10 on Normal (never below 0), plus 3 on Nightmare, plus 20 on Hell; in a Terror tier, 105 and 8 more a tier. Gambles and Imbues are priced as a drop of their item level where the hero has fought furthest (her best tier's in Terror), carried gear and Akara's ring as drops of theirs. Charsi's stock keeps its run minute's level (`meta.ts` `rollStock`): on the drops' curve her ask, four times the price, would have nearly doubled on Hell. Items already held keep their level; the roll seed never used it, so `rollMatches` and the legit check are as before (`tests/legitFuzz.test.ts` flags nothing).

## How it was measured

Every floor item's sale went into each run's record (`tools/harness/driver.ts` `sales`: second, difficulty, tier, item level, rarity, level, sell price). Gold an hour is the sell price of every drop over the hours played, as if all were sold (Charsi's Sell Price ranks multiply both sides alike).

- **Careers** (Normal, Nightmare, Hell): `node tools/harness/matrix.ts --builds smart --modes kite --difficulties normal --equip --career --minutes 240 --career-deaths 3 --timeout 100 --runs 2 --seed 1 --pin-math --workers 2 --max-load 16`, 7 classes, 14 careers, every one to Hell's Baal. Hours are each difficulty's attempts' world time.
- **Terror tiers 10, 40, 90**: `--builds smart --modes god --difficulties hell --equip --terror N --minutes 10 --timeout 30 --runs 1 --seed 1 --pin-math --checkpoints <checkpoints>/1387359d`, 7 classes each, a tier's act each.
- Before on `b9b902c1` (today's prices), after on `932cf3ff`, the same seeds. All 35 runs dropped the same items, second for second: only the prices moved.
- **Today's Terror price is the players' clock, not the harness's.** A harness tier run starts as a Hell hero at about minute 110 whatever the tier, so its own prices say tier 90 sells for less than tier 10. Players' clocks grow a tier: the leaderboard's median hero clock as a board's tier is cleared (`pace.seconds`, 25 Oct, up to 100 runs a board) was 95 minutes at Hell's Baal, 165 at tier 10, 235 at 20, 386 at 40, 534 at 60 and 781 at 90 (5 runs), about 7.3 minutes a tier. Today's Terror price is each drop repriced at that clock (the tier below's, plus its minute in the run).
- The first fit (Normal less 12, Hell plus 18) left Normal 2.4% under today: it had counted Wirt's Leg, which sells for nothing, as a unique. The rule above is that fit raised where it fell short, each drop of the after runs priced again by it. A drop's price is a function of the drop alone, and the drops were the same, so no third matrix was played.

## Gold an hour

| Stage | Drops | Hours | Today | After | After / today |
|---|---|---|---|---|---|
| Normal (career) | 910 | 8.6 | 7,995 | 8,179 | 1.023 |
| Nightmare (career) | 2,133 | 12.4 | 25,702 | 26,473 | 1.030 |
| Hell (career) | 2,226 | 7.7 | 69,656 | 71,885 | 1.032 |
| Terror tier 10 | 94 | 0.9 | 40,405 | 41,961 | 1.039 |
| Terror tier 40 | 46 | 1.0 | 37,785 | 40,436 | 1.070 |
| Terror tier 90 | 28 | 1.1 | 43,337 | 45,129 | 1.041 |

Every stage is 2-7% over today, none under. A tier's price level grows by 8 a tier (tier 10: 185, 40: 425, 90: 825), as players' clocks grew about 7.3. The harness's own Terror prices, before (its Hell hero's clock): 29,951, 13,715 and 8,506.

## What it leaves

- A hero slower than the median through the tiers had a later clock, so sold for more than the table's today; past the tier's median clock by a quarter (the leaderboard's 75th percentile at tier 40, 434 minutes) she gets about 4% less a drop than before. Faster ones get more.
- A hero who replays Normal or Nightmare long after reaching the tiers sold those drops at her late clock; now they sell as anyone's there. That is the clock this ticket removes.
- Few Terror drops a tier run in the harness (28 to 94): the ratio at a tier is mostly the price level's, 825 over about 790 at tier 90, and holds whatever the mix.
