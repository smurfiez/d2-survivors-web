# Merc column

Written by `npm run balance:ladder -- mercs` (tools/balance/ladder.ts mercLadder): every archetype alone and with the hireling at the stage's level, the gain he adds. The design's budget (docs/design/2026-10-21-mercenaries.md §3.4): +10% to +20% on the median build, never above +35%.

| Stage | Merc | Kills/s gain (median) | Boss dmg/s gain (median) | Most, kills | Most, boss | Biggest gainers (kills) |
| -- | -- | --: | --: | --: | --: | -- |
| Normal Act V | frostGrump:arcticBlast,maul | -0% | +5% | +12% | +152% | Druid Summoner +12%, Fury Werewolf +7%, Trapsin +4% |
| Normal Act V | frostGrump:maul,heartOfWolverine | +1% | +18% | +10% | +104% | Throw +10%, Trapsin +7%, Smiter +7% |
| Normal Act V | frostGrump:shockWave,heartOfWolverine | +1% | +22% | +17% | +114% | Druid Summoner +17%, Throw +15%, Trapsin +8% |
| Normal Act V | frostGrump:arcticBlast,heartOfWolverine | -0% | +22% | +11% | +139% | Druid Summoner +11%, Avenger +9%, Throw +8% |
| Normal Act V | frostGrump:hurricane,heartOfWolverine | +5% | +17% | +17% | +102% | Poison Nova +17%, Throw +16%, Frenzy +11% |
| Normal Act V | frostGrump:hurricane,cycloneArmor | +3% | +3% | +17% | +65% | Poison Nova +17%, Druid Summoner +11%, Throw +10% |
| Nightmare | frostGrump:arcticBlast,maul | +0% | +3% | +5% | +17% | Avenger +5%, Hammerdin +4%, Trapsin +2% |
| Nightmare | frostGrump:maul,heartOfWolverine | +3% | +25% | +25% | +117% | Trapsin +25%, Strafe Bowazon +10%, Throw +8% |
| Nightmare | frostGrump:shockWave,heartOfWolverine | +2% | +29% | +24% | +119% | Trapsin +24%, Avenger +11%, Strafe Bowazon +10% |
| Nightmare | frostGrump:arcticBlast,heartOfWolverine | +2% | +25% | +22% | +117% | Trapsin +22%, Avenger +10%, Strafe Bowazon +9% |
| Nightmare | frostGrump:hurricane,heartOfWolverine | +3% | +27% | +24% | +116% | Trapsin +24%, Avenger +21%, Strafe Bowazon +12% |
| Nightmare | frostGrump:hurricane,cycloneArmor | +2% | +2% | +11% | +18% | Avenger +11%, Poison Nova +7%, Bone +6% |
| Hell | frostGrump:arcticBlast,maul | +0% | +1% | +5% | +10% | Avenger +5%, Throw +4%, Blizzard +3% |
| Hell | frostGrump:maul,heartOfWolverine | +2% | +11% | +14% | +97% | Strafe Bowazon +14%, Avenger +11%, Blade Fury +10% |
| Hell | frostGrump:shockWave,heartOfWolverine | +1% | +12% | +14% | +97% | Strafe Bowazon +14%, Blade Fury +12%, Avenger +12% |
| Hell | frostGrump:arcticBlast,heartOfWolverine | +2% | +17% | +15% | +97% | Javazon +15%, Strafe Bowazon +15%, Throw +13% |
| Hell | frostGrump:hurricane,heartOfWolverine | +5% | +16% | +18% | +98% | Avenger +18%, Strafe Bowazon +17%, Javazon +16% |
| Hell | frostGrump:hurricane,cycloneArmor | +2% | +1% | +9% | +17% | Javazon +9%, Avenger +8%, Frenzy +5% |
| Terror 1 | frostGrump:arcticBlast,maul | +0% | +1% | +3% | +5% | Avenger +3%, Javazon +3%, Zealot +2% |
| Terror 1 | frostGrump:maul,heartOfWolverine | +2% | +12% | +13% | +104% | Strafe Bowazon +13%, Blade Fury +12%, Whirlwind +9% |
| Terror 1 | frostGrump:shockWave,heartOfWolverine | +2% | +13% | +14% | +104% | Strafe Bowazon +14%, Blade Fury +12%, Avenger +11% |
| Terror 1 | frostGrump:arcticBlast,heartOfWolverine | +3% | +13% | +15% | +103% | Strafe Bowazon +15%, Blade Fury +13%, Avenger +11% |
| Terror 1 | frostGrump:hurricane,heartOfWolverine | +3% | +14% | +16% | +104% | Avenger +16%, Javazon +14%, Strafe Bowazon +13% |
| Terror 1 | frostGrump:hurricane,cycloneArmor | +2% | +2% | +8% | +7% | Avenger +8%, Javazon +7%, Lightning +6% |
| Terror 4 | frostGrump:arcticBlast,maul | +0% | +1% | +4% | +6% | Frenzy +4%, Avenger +3%, Fury Werewolf +3% |
| Terror 4 | frostGrump:maul,heartOfWolverine | +3% | +12% | +14% | +107% | Strafe Bowazon +14%, Throw +13%, Blade Fury +12% |
| Terror 4 | frostGrump:shockWave,heartOfWolverine | +2% | +13% | +17% | +107% | Strafe Bowazon +17%, Throw +11%, Avenger +10% |
| Terror 4 | frostGrump:arcticBlast,heartOfWolverine | +3% | +14% | +14% | +106% | Strafe Bowazon +14%, Frenzy +12%, Throw +10% |
| Terror 4 | frostGrump:hurricane,heartOfWolverine | +3% | +14% | +14% | +107% | Avenger +14%, Strafe Bowazon +14%, Javazon +12% |
| Terror 4 | frostGrump:hurricane,cycloneArmor | +2% | +2% | +10% | +8% | Avenger +10%, Javazon +8%, Throw +7% |
