# Faster Cast Rate's soft cap, before and after, 28 Oct

HOR-4166 puts in [the cast-rate study](2026-10-26-fcr-cap.md)'s option C, which the owner held on 26 Oct until the boards were re-pulled. The re-pull (28 Oct report) found 13% of deep Sorceresses and 28% of deep Necromancers at the cap of 200, and 69% and 79% at 150 or more. This record measures what the change does on the archetype ladder's builds. It is not in a release yet: the owner decides the balance release. The same day the owner kept it for the casters ([below](#the-owners-scope-casters-only)): the Paladin, the Barbarian and the Amazon keep the hard cap.

## What changed

`src/game/fcr.ts`:

- **For the Sorceress, the Necromancer, the Druid and the Assassin only** (`SOFT_CAP`). The Paladin, the Barbarian and the Amazon keep the hard cap at 200, and their ceiling is their cap ([the owner's scope](#the-owners-scope-casters-only)).
- **Up to 200, nothing changes.** Every source still adds to one pool, and the pool still goes through the same curve. Class hastes still multiply on top.
- **Past 200, every haste counts at half, up to 250** (`softRate`, `castShare`, `FCR_RATE_CEILING`, `PAST_CAP`). The rate before the cap reaches the ceiling at 300. A recharge is never shorter than 40% of its time, where it was 50%.
- **The pool's own rate no longer stops at 200** (`fcrSpeed`). It goes on toward 260, so Faster Cast Rate past 200% counts too, at half. With no class haste, the pool alone gets to a rate of 230 at most, 57% shorter. It never reaches the ceiling.
- **Charsi's ranks scale both** (`castRateCeiling`). With all five, half begins at 240 and the ceiling is 300, 67% shorter. The ranks still add in full however fast the hero casts.
- **What reaches each end** (`fcrAtCap`, `fcrAtCeiling`): the pool total where half begins, and the one where the ceiling is reached. The second is Infinity for a hero with no haste of her own.
- **The cards** (`fcrCard`): a card that adds under half a percent past the cap says "less than 1%". Before, it said "nothing for you now, at your cast rate cap", which is no longer true there.

The character screen (`src/game/heroStats.ts`) keeps the study's option A box and names both ends now for a caster (a Paladin's, a Barbarian's or an Amazon's names the cap alone, as before): where hastes start counting at half and the total that reaches it, the cap and the total that reaches it, then how much of the hero's total counts at half and how much does nothing. The wiki's Stats, Numbers, Skills and Glossary pages say the same.

## How it was measured

The archetype ladder's arena (`tools/balance/ladder.ts` `measure`, `tests/classArena.ts`): each of the 22 builds in its D2 gear, against a 60-monster horde and the act boss, every act, 20 seconds. The arena is seeded and plays no bot, so the same code gives the same numbers. The stages were Hell, Terror 1 and Terror 4 (the ladder's own), and Terror 10, 15 and 20: Terror 1's stage with the horde's life raised by monlvl's Hell column, 85 + the tier over 86 (93k, 100k and 108k a monster), and the hero at level 92, 94 and 95. The nine builds a cast-rate change can move were also played with Charsi's five ranks. The matrix's bots wear the gear they find, which rarely reaches the cap ([the study](2026-10-26-fcr-cap.md#the-harnesss-equipped-bots)), so the ladder's D2 gear is the fair test.

Before the change, the builds' rate before the cap at Terror 10-20 was 2.85 for the Sorceresses' Meteor and Lightning, 2.79 for Blizzard, 2.40 for the Assassins, 2.38 for Zealot and Smiter, and 2.13 for the Hammerdin's pool alone (287%). Every other build sat under 2.

## Results

The first cut, before the owner's scope, had the soft cap for every class. Each build's damage after over before, at Terror 10-20 (boss damage agrees within 1% across the three stages). Kills move less than damage and are noisier, as the arena's horde walks in.

| Build | Rate before → after | Boss damage | Horde kills |
| -- | --: | --: | --: |
| Sorceress Meteor | 200 → 242 | +21% | +9-13% |
| Sorceress Lightning (Static Field) | 200 → 242 | +20% | +10-15% |
| Sorceress Blizzard | 200 → 239 | +17% | +9-12% |
| Assassin Martial Arts | 200 → 220 | +11% | −1 to +6% |
| Assassin Blade Fury | 200 → 220 | +7.5% | +6-9% |
| Assassin Trapsin | 200 → 219 | +4% | −5 to +2% |
| Paladin Zealot (Fanaticism) | 200 → 219 | +10% | +3-6% |
| Paladin Smiter (Fanaticism) | 200 → 219 | +11% | +3-4% |
| Paladin Hammerdin | 200 → 206 | ±1% | +2-7% |

- **At Hell** the gains are smaller, as the gear's pool is: Meteor +17% boss and +7% kills, the Assassins and Fanaticism +1-6% boss.
- **With Charsi's five ranks** every build gains the same share again on top: Meteor at Terror 10-20 +20% boss and +14-16% kills over its Charsi run before.
- **The other 13 builds don't move,** except the Druid's Fury Werewolf and Summoner. Their kills rise 1-4% when Solar Creeper's sun stacks take them past the cap.
- **The Necromancer gains nothing on the ladder.** None of his three builds reaches the cap (rate 1.90-1.97 at Terror 1), and he has no haste of his own. A Necromancer at 200% with gear like HOR-3372's gets only what's past 200% at half: 250% casts 2% more often, 300% 4%. The 28% of deep Necromancers at the cap are capped by their pool, so option C does next to nothing for them. Their help has to come from elsewhere (HOR-4164, HOR-4165).

## The band

The ladder's band is 0.5-2× the stage's median (HOR-1156). Meteor's multiples, kills and boss damage:

| Stage | Before | After | After, with Charsi |
| -- | --: | --: | --: |
| Hell | 1.18×, 0.94× | 1.25×, 1.04× | 1.39×, 1.23× |
| Terror 1 | 1.27×, 1.29× | 1.41×, 1.49× | 1.62×, 1.77× |
| Terror 10 | 1.27×, 1.24× | 1.36×, 1.48× | 1.55×, 1.76× |
| Terror 20 | 1.25×, 1.21× | 1.35×, 1.44× | 1.55×, 1.71× |

**Meteor stays in the band** at every stage, with and without Charsi's ranks. The study quoted 1.88× at Terror 1; today's ladder (`docs/balance/ladder.md`) has Meteor at 1.27× before this change. The owner's rule was to trim Warmth if Meteor left the band. It doesn't, so Warmth stays as it is. Its nearest edge is the boss column with Charsi's ranks, 1.77× at Terror 1.

The Assassins gain the least of the classes with a haste, and stay at the bottom: Blade Fury 0.34× kills at Terror 10-20, under the band as before, Martial Arts 0.41× and Trapsin 0.66×. Option C helps them by 4-11% on bosses, not enough to lift them.

The ladder's guard (`tests/ladder.test.ts`, Terror 1, 8 s an act) also checks each build's kills against the top 3's, the user's rule of raising the weak. Meteor and Blizzard rose to 39.8 and 39.1 kills a second, beside the Bone Necromancer's 40.0 as the top 3. That pushed two builds under half of them: the Trapsin (0.48×) and the Wind Druid (0.496×). Both are pinned in the guard's OPEN list now, the next to come up. The Martial Arts Assassin's kills went into the band against the median (0.54×) and left OPEN.

## The owner's scope: casters only

On the first cut's numbers the owner kept the change for the casters (28 Oct): "no buffs for the Paladin or the Barbarian; this change is for casters". The soft cap is now the Sorceress's, the Necromancer's, the Druid's and the Assassin's (`fcr.ts` `SOFT_CAP`). The Paladin, the Barbarian and the Amazon keep the hard cap at 200, 240 with Charsi's five ranks, as before HOR-4166. Their character screen names the cap alone, and their cards say "nothing" at it, as before. So Zealot and Smiter lose the first cut's 10-11% on bosses, and the Hammerdin his 0-7% in kills.

The whole arena was played again with the scope, every stage and the Charsi runs, against the two runs above:

| Build | Rate, Terror 10-20 (with Charsi) | Kills and boss damage over before HOR-4166 |
| -- | --: | -- |
| Paladin Zealot (Fanaticism) | 200 (240) | the same at every stage |
| Paladin Smiter (Fanaticism) | 200 (240) | the same at every stage |
| Paladin Hammerdin | 200 (240) | the same, but Terror 10's kills +1.3% |
| Paladin Avenger, Auradin | 170 | the same at every stage |
| Barbarian Whirlwind, Frenzy | 183-192 | the same at every stage |
| Amazon Javazon, Bowazon | 185-188 | the same at every stage |

The Hammerdin's Terror 10 kills are the one row that isn't identical, and only in the last bit: his share was 0.5000000000000001 (the pool's rounding at the old clamp), and is exactly 0.5 now. That last bit moves a cast enough to change one 20-second horde, while his boss damage agrees within 0.003%. Every caster's row is the same as the first cut's to the last digit.

With the Paladins back, the median falls a little, so Meteor's multiples rise a hair. It stays in the band at every stage:

| Stage | Before | After, casters only | After, with Charsi |
| -- | --: | --: | --: |
| Hell | 1.18×, 0.94× | 1.25×, 1.03× | 1.39×, 1.21× |
| Terror 1 | 1.27×, 1.29× | 1.43×, 1.49× | 1.64×, 1.78× |
| Terror 10 | 1.27×, 1.24× | 1.38×, 1.48× | 1.58×, 1.76× |
| Terror 20 | 1.25×, 1.21× | 1.35×, 1.43× | 1.55×, 1.70× |

Warmth stays as it is. The ladder guard's top 3 (Meteor, Blizzard, the Bone Necromancer) didn't change, so the Trapsin and the Wind Druid stay in its OPEN list.

## Not done

- `docs/balance/ladder.md` isn't played again here. Three other balance tickets change the same numbers at once (HOR-4164, HOR-4165, HOR-4167), so the ladder is better played once on the balance release's batch.
- The live boards will tell how much of the boss damage shows up as kills a minute. The [tier shares](2026-10-26-tier-class-shares.md) give the Sorceress's kills ∝ damage^0.4, so +21% damage would be about +8% kills a minute for a capped Sorceress.
