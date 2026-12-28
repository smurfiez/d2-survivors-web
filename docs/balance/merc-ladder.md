# Merc column

Written by `npm run balance:ladder -- mercs` (tools/balance/ladder.ts mercLadder): every archetype alone and with the hireling at the stage's level, the gain he adds. The design's budget (docs/design/2026-10-21-mercenaries.md §3.4): +10% to +20% on the median build, never above +35%.

| Stage | Merc | Kills/s gain (median) | Boss dmg/s gain (median) | Most, kills | Most, boss | Biggest gainers (kills) |
| -- | -- | --: | --: | --: | --: | -- |
| Normal Act V | rogue:innerSight,explodingArrow | +0% | +13% | +12% | +321% | Smiter +12%, Auradin +6%, Wind +6% |
| Normal Act V | rogue:fireArrow,freezingArrow | +1% | +6% | +16% | +355% | Auradin +16%, Zealot +15%, Whirlwind +8% |
| Nightmare | rogue:innerSight,explodingArrow | +0% | +13% | +7% | +35% | Martial Arts +7%, Hammerdin +4%, Bone +4% |
| Nightmare | rogue:fireArrow,freezingArrow | +1% | +10% | +6% | +86% | Martial Arts +6%, Bone +3%, Frenzy +3% |
| Hell | rogue:innerSight,explodingArrow | +0% | +15% | +22% | +22% | Trapsin +22%, Meteor +3%, Martial Arts +3% |
| Hell | rogue:fireArrow,freezingArrow | -0% | +6% | +11% | +88% | Trapsin +11%, Meteor +3%, Javazon +3% |
| Terror 1 | rogue:innerSight,explodingArrow | +0% | +13% | +8% | +22% | Hammerdin +8%, Trapsin +7%, Wind +3% |
| Terror 1 | rogue:fireArrow,freezingArrow | -0% | +6% | +12% | +85% | Hammerdin +12%, Javazon +8%, Trapsin +5% |
| Terror 4 | rogue:innerSight,explodingArrow | -0% | +13% | +8% | +22% | Trapsin +8%, Auradin +6%, Fire Druid +6% |
| Terror 4 | rogue:fireArrow,freezingArrow | +0% | +6% | +6% | +85% | Auradin +6%, Trapsin +6%, Javazon +5% |
