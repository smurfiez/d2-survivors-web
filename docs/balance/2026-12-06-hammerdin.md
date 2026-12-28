# The Hammerdin's spells take the casters' pool (HOR-9175), 6 Dec 2026

The Paladin is the class behind. On 6 Dec his 8 deepest live heroes were T419-T1320, where every other class's 8 deepest were past T900, and all 8 were Zealots: one archetype, where the owner wants two ([working.md](../working.md#class-balance)). The owner, 6 Dec, chose to lift him through the Hammerdin: "A. as the always rule, no fake damage that scales around TZ levels." Measured on branch `balance/paladin-hammerdin` (from batch/next dd66d79a0) against main 90c9aba63 (live's game code). No player is named and no record is kept.

## In short

- **What held the hammers down was the pool, not the hammer.** The deepest live Paladin (T1320, +153 to all skills), respecced into a Hammerdin with his own gear, threw hammers of 0.66-0.87M, where his Zeal blow hits for 175M and the deepest Sorceress's Fire Ball for 44M. Her fire multiplies Energy's share (×8.1) by (1 + Fire Mastery + gear's +% to Fire Skill Damage) (×11.7): the casters' pool (`combat.ts` `elementPool`, HOR-7534). His magic added gear's +% to Magic Skill Damage into Energy's share, so it barely counted.
- **The change:** his spells (Blessed Hammer, Hammer of Zakarum, Holy Bolt, Fist of the Heavens) read that pool, as the four casters' spells do (`power(w, element, true)`). His weapon skills keep the one sum. Nothing grows with the tier: the growth is the jewels and lines the player wears.
- **Nobody moves who doesn't wear the lines.** The 8 deepest live Paladins (all Zealots) and the 2 deepest Sorceresses read ×1.00 on every skill (`hero-damage.ts`).
- **A Hammerdin who wears them doubles at the deepest tier.** With 11 Jewels of Grace (+539%), his hammers hit ×3.3 harder, and at T1320 he kills ×2.1 faster in play (119 → 255 kills a minute). That is still about a quarter of the Zealot's 906 there. At T600 the waves' pace caps both builds: Hammerdin 2,119, Zealot 1,918.

## How it was measured

- **Heroes:** each class's deepest live heroes off the public boards (`live-heroes.ts --pick --deep 8 --api --class paladin`; the Sorceresses `--deep 2`). `D2S_LIVE_API=https://api.d2survivors.example/v1/lb`: the tool's default, `d2survivors.example/api/leaderboard`, served older boards that day (its deepest Paladin T990, live's T1320).
- **The Hammerdin:** the deepest Paladin, respecced. Skills Blessed Hammer, Hammer of Zakarum, Holy Bolt and Fist of the Heavens beside his others; Blessed Aim and Meditation for Resist Fire and Holy Fire; 326 points moved from Vitality to Energy. Then the deepest Sorceress's socketed helm, armor and shield in place of his, her 11 Jewels of the Phoenix as Jewels of Grace (the same +40-50% roll, magic). His weapon, rings, amulet, gloves, belt and boots stay his.
- **The formula read:** each skill's hit on one monster as the character screen reads it (`hero-damage.ts`; a probe for the pool's parts).
- **Played:** the Zealot and the Hammerdin at T600 and T1320, 2 seeds each, 99 Resurrects, the bot by archetype (`live-heroes.ts --play`), on main (before) and the branch (after).

## Where a spell's hit comes from

The deepest Paladin as a Hammerdin (before, his own gear, 326 Energy) beside the deepest Sorceress, at their own +skills:

| Skill | Base (with Concentration or Enchant) | Synergy | Gear's +skills | Pool | Hit |
| -- | --: | --: | --: | --: | --: |
| Hammer of Zakarum | 2.1k | +280% | ×49.6 | ×5.42 | 2.20M |
| Fire Ball | 1.1k | +284% | ×86.6 | ×120.7 | 44.4M |
| Zeal (his weapon) | 18.6k | +120% | ×14.2 | ×299.3 | 175M |

The pool is the gap: ×5.42 against ×120.7. Her ×120.7 is gear's +% Damage (×1.27) times Energy's share (×8.1) times (1 + her own pool, +1,073%: 14 Jewels of the Phoenix, about +49% each, and crafted fire lines, with Fire Mastery's +%). His Zeal's ×299 is Strength, Concentration, Might and Fanaticism, added, on a weapon tempered to +4,226% Enhanced Damage.

## The formula read

The respecced Hammerdin, a hit each:

| Skill | His gear, before | His gear, after | + Grace jewels, before | + Grace jewels, after |
| -- | --: | --: | --: | --: |
| Blessed Hammer | 1.65M | 1.65M | 4.01M | 13.2M |
| Hammer of Zakarum | 2.20M | 2.20M | 5.35M | 17.6M |
| Holy Bolt | 182k | 182k | 408k | 1.34M |

- Without a magic line nothing changes, so a Paladin without Jewels of Grace deals what he did.
- With them, Hammer of Zakarum is 1/10 of the deepest Zealot's Zeal blow (175M on his own gear) and 0.4 of the Sorceress's Fire Ball. The same jewels before the change: 1/33 and 1/8.
- **Control:** the 8 deepest live Paladins (T419-T1320, all Zealots) and the 2 deepest Sorceresses, after over before: ×1.00 on every skill.

## Played

Kills a minute, 2 seeds (deaths in all):

| Hero | Tier | Before | After |
| -- | --: | --: | --: |
| Zealot | T600 | 2,102, 1,734 (0) | 2,102, 1,734 (0) |
| Zealot | T1320 | 979, 741 (1) | 979, 833 (1) |
| Hammerdin, Grace | T600 | 2,164, 1,982 (0) | 2,436, 1,801 (1) |
| Hammerdin, Grace | T1320 | 157, 81 (1) | 282, 227 (2) |

- The Zealot's code didn't change. His one moved seed (741 → 833) is the two commits' paths parting: main against batch/next.
- At T600 both builds kill as fast as the waves come. At T1320 the Hammerdin doubles, but stays about a quarter of the Zealot.

## What it leaves

- The Hammerdin becomes a build that holds to the middle hundreds of Terror. At the Paladin's deepest tier, the Zealot is still his build.
- A dedicated Hammerdin may hold more than this one. This one wears 11 Jewels of Grace and no crafted magic lines; the Sorceress wears 14 jewels and crafted fire lines, each tempered.
- What's left is D2's own split. Her Fire Mastery (+% fire, growing with her +skills) has no magic twin in the Paladin's kit; his Concentration (Blessed Hammer takes half, D2's Param1) already stands in its place. Anything more for him would be ours, not D2's: the owner's call.
