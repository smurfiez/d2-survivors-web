# The endgame's placeholders, measured on the live heroes (HOR-8155, HOR-8179), 18 Nov 2026

The endgame's three modes now play together on endgame/next (6f1139066 and after). This record plays The Siege and the Pit on the live heroes HOR-8136 part 3 played, in Node, and sets the numbers that were left as placeholders. They stay within the design's "Decided" ([the design](../design/2026-11-17-pit-and-endless.md#decided-the-owner-17-nov-evening)), with no rule changed. It reads against [the endgame economy](2026-11-17-endgame-economy.md), which modelled The Siege from Terror runs before The Siege was built.

## In short

- **The fast-act jumps were the one number far off.**
  - An act of The Siege can't be cleared much under 1:51: its nine waves come a twelfth a second (108 s), then the boss. No act played took less than 1:51.
  - So the example's +4 minutes under 1:30 never paid. Its +2 under 2:30 paid on every act below about Terror 150, every hero's, mid kits too.
  - The clock ran at twice the curve's pace for the first 6-8 minutes. The live heroes met their walls 4-10 minutes before the fit puts them: mid 8.7-12.2 minutes, strong 10.5-23.2.
  - **Set:** +2 minutes under 1:55, +1 under 2:05 (`siege/pace.ts` `SIEGE_PACE.jumps`). A jump now rewards an act cleared as fast as it comes, 0-7 minutes a run.
  - With it, the walls land where the fit has them: mid 10.5-15.2 minutes (the fit's 11-15), the strong Sorceress 20-24 (its 24), temper2 13.7-32.
  - The strong Necromancer still walls at 12.7-14.7 minutes. His tier there (T340-388) is the economy's T348: Corpse Explosion's fix, not the curve, moves him.
- **The gate never falls** (HOR-8245, filed; `stage.ts`, not this session's code). The count is read before each second's refill, so one kill starts it over. It falls only after 60 s with no kill at all.
  - 24 of the 36 runs of the two first-portal sets ended only at the harness's cap (32-40 minutes), standing at a full field and killing 10-300 a minute for their last 10-30 minutes. They reached T2,000-T9,999. The rest died.
  - The board's deepest tier is, for now, how long a hero can stand. Everything below counts a run to its **overrun** instead: the minute her kills fall under a 10-minute tier's (the economy's own model), where the gate is meant to end it.
- **Kept, measured:**
  - **The thief behind 1 door in 4.** A farming player meets him every fourth act (24 of 98 doors taken), 3-5 an hour. A catch pays 4 items, 2-3% of a strong hero's act. He's a treat, and every hand of three doors also holds a key act, so he never pulls her off the keys.
  - **The Infernal keys ×1.5.** It counts below about Terror 300 alone, where a holder's chance reaches its cap of 1 (HOR-8246, filed). That's The Infernal Siege's first 3-4 acts. A bigger number would change no more.
  - **The boon bar (200 kills, +16% each):**
    - Run level 14-18 at a mid hero's wall, 19-24 at a strong one's, 24-26 for temper2.
    - The last picks come 1.5-3 minutes apart, as its header predicted (16 picks for a mid hero, 21-23 for a strong one).
  - **The rarity weights:**
    - A damage boon taken averaged +14% over run levels 1-10 and +20-22% over 11-20.
    - Her main element held +65-160% at her wall. For a caster it multiplies her own (`combat.ts` `elementPool`).
  - **The damage boons' missing ceiling.** No run ran away: the walls stood near the tiers the economy's hero-alone model gives (the temper2 Sorceress's 1.5 times deeper). No ceiling is needed yet. If one is, D2's own is a Mastery at 20 hard points: Fire Mastery's +163%, the most a Sorceress's single source gives.
- **The Pit's decided chest pays as the economy planned:**
  - **Burning Essences:** the strong Sorceress 118-129 an hour, the temper2 Sorceress 151-180, the strong Necromancer 88. That's the economy's 77-140 for a strong hero, so a full kit (320) takes 2.5-3 hours of the push.
  - **Gold:** 0.03-0.52 M an hour, 1-3 times all of Charsi's ranks (161,630) an hour. The Siege pays 1-9 M an hour, 6-10 times the Pit's.
  - **Picks:** 3.5-13.5 items a clear, as 2 + 1 every 100 tiers and the quest drop give.
  - No Pit number moves.
- **The Barbarian's pick plays far under his live pace in both modes:** about 500 kills a minute where his live record has 1,323. He lost Pit T300-T700, which the economy's Barbarian cleared in 3-5 minutes on 17 Nov, and The Siege walls him early.
  - His live record has changed since (best T1195 then, T1288 now, other skills).
  - His rows are shown, but the numbers are read on the Sorceress and the Necromancer.

## How it was measured

- **The heroes:** each class's deepest live hero off the public board (`live-heroes.ts --pick --deep 1 --steps 1 --api`, 18 Nov): the Sorceress (best T600, Meteor), the Necromancer (T371, summoner) and the Barbarian (T1288, throw), all level 99. They are the economy's three, their records as they stand today: the Necromancer holds 120 tempers and 3 Hellforged items where the economy's had 130 and 4. No player is named.
- **The kits:** the economy's. **Mid:** no Forge (`--kits noforge`). **Strong:** as worn. **Temper2:** every temper doubled.
- **The tool:** `tools/harness/siege-pay.ts`, new.
  - **The Siege** (`--siege`): Act I from Terror 1, as the waypoint's row starts it (`Game.startSiege`). She has her own Resurrects (Charsi's, 2 for these heroes). The bot goes on into a red portal at every act boss, never the blue one, so a run ends at a death past her Resurrects or at the harness's cap.
  - **The boons** go by one fixed rule (`driver.ts` `boonPick`): the damage boon of the element she has dealt most; else a reroll while she has one; else the card worth most to her damage. Never a skip or a banish.
  - **The doors:** the first red portal (sets `base` and `after`), or a farming player's (`--pick farm`): the thief's, else a key holder's act.
  - **The Pit** (`--pit`): each tier with 99 Resurrects, as the live heroes' test plays a tier.
  - 2 seeds a hero. 72 runs of The Siege (base, after, farm, Infernal) and 60 of the Pit, on endgame/next 156409e9 and this branch.
- **The overrun:** the first minute past the third whose kills, and the next minute's, fall under 1.2 times the tier's monsters over 10 (`terrorWaves.ts` `tierMonsters`). Pay is counted to there, an hour as the run plus a minute between runs.

## The Siege: where the walls land

The run's end (the overrun, else her death) in minutes and the tier there, each seed, before (the example's jumps) and after (the measured ones), beside the economy's model of the hero alone on the fitted curve with no jumps. Jumps are the minutes the jumps gave before it.

| Kit | Class | Before: minutes, tier, jumps | After: minutes, tier, jumps | The economy's model |
| --- | --- | --- | --- | --- |
| mid | Barbarian | 10.5 / 11.5, T94 / T119, 0 / 0 | the same | 10.9, T116 |
| mid | Necromancer | 10.7 / 8.7, T178 / T119, 2 / 2 | 11.7 / 11.7, T150 / T150, 0 / 0 | 13.9, T209 |
| mid | Sorceress | 12.2 / 11.2, T301 / T253, 4 / 4 | 14.2 / 15.2, T255 / T303, 1 / 1 | 14.5, T231 |
| strong | Barbarian | 10.5 / 13.5, T387 / T440, 8 / 6 | 18.5 / 11.5, T639 / T212, 4 / 3 | 33.2, T2283 |
| strong | Necromancer | 10.7 / 15.7, T340 / T635, 6 / 6 | 14.7 / 12.7, T388 / T340, 3 / 4 | 17.2, T348 |
| strong | Sorceress | 23.2 / 19.2, T1482 / T920, 6 / 6 | 24.2 / 20.2, T1049 / T645, 2 / 2 | 24.2, T816 |
| temper2 | Barbarian | 15.5 / 11.5, T1158 / T252, 12 / 4 | 23.6 / 19.5, T1325 / T1033, 5 / 7 | 30.8, T1764 |
| temper2 | Necromancer | 13.7 / 10.7, T500 / T440, 6 / 8 | 13.7 / 17.7, T387 / T717, 4 / 5 | 20.8, T551 |
| temper2 | Sorceress | 22.2 / 26.2, T1328 / T2058, 6 / 6 | 28.2 / 32+, T1665 / T2312, 2 / 2 | 24.7, T867 |

- **The tier a hero walls at barely moves**, as it should: it's her power. The jumps only decide how soon she gets there.
- **Before, every early act jumped:** acts 1-3 took 1:51-2:30 for every kit (the waves' pace). After, a jump comes only at the floor: 0-1 minute for mid heroes, 2-4 for strong ones, 2-7 for temper2.
- **The Sorceress's boons carry her past the model:** strong T645-1049 against T816, temper2 T1665-2312 against T867. A Sorceress's masteries multiply her own pool. The Necromancer (T340-717) and the mid heroes sit at the model.

## The Siege: what an hour pays (after)

Each seed to her run's end; an hour is the run plus a minute between runs. Beside the economy's model of The Siege for the same hero (its uniques an hour).

| Kit | Class | Items an hour | Uniques an hour | The economy's uniques | Gold an hour | Run level at the end | Main element held |
| --- | --- | --- | --- | --: | --- | --- | --- |
| mid | Barbarian | 1,565 / 1,623 | 105 / 111 | 115 | 0.90 / 0.91 M | 14 / 14 | +35-65% |
| mid | Necromancer | 1,132 / 1,293 | 118 / 147 | 149 | 1.01 / 1.15 M | 17 / 17 | +95-135% |
| mid | Sorceress | 1,806 / 1,639 | 213 / 152 | 175 | 1.48 / 1.42 M | 18 / 18 | +80-160% |
| strong | Barbarian | 4,964 / 4,156 | 379 / 265 | 453 | 4.09 / 3.01 M | 21 / 19 | +110-115% |
| strong | Necromancer | 2,279 / 1,778 | 280 / 224 | 388 | 1.98 / 1.56 M | 20 / 19 | +65-100% |
| strong | Sorceress | 2,995 / 2,818 | 386 / 317 | 426 | 2.97 / 2.61 M | 24 / 22 | +80-90% |
| temper2 | Barbarian | 6,235 / 7,639 | 426 / 551 | 581 | 7.33 / 8.81 M | 24 / 24 | +115-120% |
| temper2 | Necromancer | 2,136 / 3,308 | 250 / 408 | 366 | 2.30 / 3.15 M | 20 / 22 | +30-65% |
| temper2 | Sorceress | 3,717 / 3,814 | 417 / 453 | 511 | 3.55 / 4.74 M | 25 / 26 | +80-135% |

- An hour of The Siege pays what the economy modelled, within about a fifth: 105-213 uniques for mid heroes, 224-386 for strong ones, 250-551 for temper2.
- The jumps barely move the rate an hour (before: 105-172, 267-384, 188-481). They move how long a run lasts and how deep its board place goes.

## Keys and the thief (a farming player's doors)

`--pick farm`: the thief's door when one holds him, else a key holder's act (I, II or V; every hand of three holds at least one, as only two acts have none). Strong and temper2 kits in The Siege, the strong kit in The Infernal Siege (from T100).

| Run | Key-act doors taken | Keys an hour (each seed) | Keys an act | Thief doors | Thieves caught | Their items |
| --- | --: | --- | --- | --: | --: | --: |
| The Siege, strong | 30 of 38 | 0-24 (Barbarian 4.5 / 24.1, Necromancer 0 / 11.5, Sorceress 7.4 / 7.7) | 0-1.25 | 12 | 11 | 44 |
| The Siege, temper2 | 39 of 43 | 3-17 | 0.2-1.0 | 8 | 5 | 20 |
| The Infernal Siege, strong | 16 of 17 | 9-15 | 1.0-2.0 | 4 | 2 | 8 |

- **Keys come under the economy's 15-20 an hour,** 0-24 by seed. A key act near her wall often ends before the holder's point of it. The holder's chance isn't the limit: from about T300 it's 1 (HOR-8246).
- **The Infernal Siege pays 1.0-2.0 keys an act** against The Siege's 0.2-1.25. Its acts start at T100, where ×1.5 still counts (0.29 to 0.44 for the Countess). Its runs are short (6-15 minutes) and pay 304-471 uniques an hour against The Siege's 265-357 for the same heroes, 1.2-1.3 times: the decided "harder and pays better".
- **The thief** held 24 of 98 doors (the roll's 25%). A farming player met him every fourth act and caught 18 of 24. Each catch paid 4 items, against an act's 150-250 for a strong hero.

## The Pit (the decided chest)

| Kit | Class | Tier | Cleared | Clear | Deaths | Burning Essences a clear | Gold a clear | Items a clear | Uniques a clear | Keys a clear | Essences an hour | Gold an hour | Charsi's ranks an hour |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| strong | barbarian | 100 | 2/2 | 2:48 | 0 | 5.0 | 9,772 | 3.5 | 2.0 | 0.00 | 91 | 177,664 | 1.1 |
| strong | barbarian | 300 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 1.00 | 0 | 0 | 0.0 |
| strong | barbarian | 500 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 1.50 | 0 | 0 | 0.0 |
| strong | barbarian | 700 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.50 | 0 | 0 | 0.0 |
| strong | necromancer | 100 | 2/2 | 2:34 | 0 | 4.5 | 14,032 | 3.5 | 1.5 | 0.00 | 88 | 274,539 | 1.7 |
| strong | necromancer | 300 | 1/2 | 9:14 | 0 | 4.5 | 11,343 | 3.0 | 2.0 | 0.00 | 27 | 67,273 | 0.4 |
| strong | necromancer | 500 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.50 | 0 | 0 | 0.0 |
| strong | necromancer | 700 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.50 | 0 | 0 | 0.0 |
| strong | sorceress | 100 | 2/2 | 2:23 | 0 | 4.5 | 14,275 | 4.5 | 4.0 | 0.00 | 94 | 297,903 | 1.8 |
| strong | sorceress | 300 | 2/2 | 3:35 | 0 | 8.5 | 22,924 | 6.5 | 3.0 | 0.50 | 125 | 336,835 | 2.1 |
| strong | sorceress | 500 | 2/2 | 5:34 | 0 | 13.0 | 32,871 | 8.5 | 3.0 | 0.00 | 129 | 325,540 | 2.0 |
| strong | sorceress | 700 | 2/2 | 8:09 | 1 | 17.0 | 44,297 | 10.5 | 5.0 | 0.00 | 118 | 307,559 | 1.9 |
| mid | barbarian | 50 | 1/2 | 8:24 | 0 | 1.5 | 4,244 | 1.5 | 1.0 | 0.00 | 9 | 26,252 | 0.2 |
| mid | barbarian | 100 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.00 | 0 | 0 | 0.0 |
| mid | barbarian | 200 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.00 | 0 | 0 | 0.0 |
| mid | necromancer | 50 | 2/2 | 5:47 | 0 | 2.5 | 10,426 | 3.0 | 2.5 | 0.00 | 24 | 99,691 | 0.6 |
| mid | necromancer | 100 | 1/2 | 9:14 | 0 | 2.5 | 5,885 | 2.0 | 1.5 | 0.00 | 15 | 34,903 | 0.2 |
| mid | necromancer | 200 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.00 | 0 | 0 | 0.0 |
| mid | sorceress | 50 | 2/2 | 2:51 | 0 | 3.5 | 11,455 | 3.5 | 1.0 | 0.00 | 63 | 205,676 | 1.3 |
| mid | sorceress | 100 | 2/2 | 4:38 | 0 | 5.0 | 12,689 | 4.5 | 2.0 | 0.00 | 59 | 148,548 | 0.9 |
| mid | sorceress | 200 | 1/2 | 8:49 | 1 | 3.0 | 8,386 | 3.0 | 2.5 | 0.50 | 18 | 50,778 | 0.3 |
| temper2 | barbarian | 300 | 2/2 | 6:07 | 0 | 8.5 | 17,701 | 5.5 | 2.5 | 0.00 | 77 | 160,513 | 1.0 |
| temper2 | barbarian | 700 | 1/2 | 5:14 | 0 | 8.5 | 18,829 | 5.0 | 2.5 | 0.50 | 63 | 139,188 | 0.9 |
| temper2 | barbarian | 1000 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.50 | 0 | 0 | 0.0 |
| temper2 | necromancer | 300 | 2/2 | 6:34 | 0 | 8.5 | 25,353 | 6.0 | 3.5 | 0.00 | 72 | 215,261 | 1.3 |
| temper2 | necromancer | 700 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 0.50 | 0 | 0 | 0.0 |
| temper2 | necromancer | 1000 | 0/2 | lost | 0 | 0.0 | 0 | 0.5 | 0.5 | 1.00 | 0 | 0 | 0.0 |
| temper2 | sorceress | 300 | 2/2 | 3:04 | 0 | 9.0 | 24,765 | 6.5 | 3.0 | 0.00 | 151 | 416,607 | 2.6 |
| temper2 | sorceress | 700 | 2/2 | 4:60 | 0 | 16.5 | 46,624 | 10.5 | 5.0 | 0.00 | 180 | 509,392 | 3.2 |
| temper2 | sorceress | 1000 | 2/2 | 7:12 | 0 | 23.0 | 66,403 | 13.5 | 6.0 | 0.50 | 179 | 517,422 | 3.2 |

- **Read on the Sorceress and the Necromancer.** The Barbarian's pick lost T300-T700 (above). The mid Barbarian loses T100, as the economy's lost his deepest at 9:26.
- **Burning Essences an hour** grow with the tier until clears slow: the strong Sorceress 94 at T100, 125-129 at T300-T500 and 118 at T700. Her temper2 kit gets 151-180. So the push pays the Forge as it did (the economy's 77-140 strong, 116-362 temper2).
- **Gold an hour** is 1-3 times all of Charsi's ranks: the ranks stay fed, and the farm's gold stays The Siege's.
- **Keys** come 0-0.5 a clear (Act I and III seeds; Act III holds none).

## The full runs

### The Siege, after (the measured jumps)

| Kit | Class | Seed | Played | Ends | Deaths | Overrun | Run ends | Tier there | Deepest | Acts (seconds each) | Jumps | Run level | Boons held | Items | Uniques | Gold | Keys | Thieves |
| --- | --- | --: | --: | --- | --: | --: | --: | --: | --: | --- | --: | --: | --- | --: | --: | --: | --: | --: |
| strong | barbarian | 1 | 21:12 | died | 0 | 18:28 | 18:28 | 639 | 924 | 6 (118, 122, 123, 190, 138, 327) | 4 min | 21 | physical +110%, fcr +92%, fire +65% | 1,610 | 123 | 1,324,910 | 2 | 0 |
| strong | barbarian | 2 | 32:00 | time limit | 0 | 11:28 | 11:28 | 212 | 2762 | 5 (127, 127, 131, 126, 202) | 3 min | 19 | physical +115%, fire +105%, magic +25% | 863 | 55 | 625,568 | 5 | 0 |
| strong | necromancer | 1 | 32:00 | time limit | 0 | 14:40 | 14:40 | 388 | 2764 | 6 (116, 124, 130, 140, 209, 1183) | 3 min | 20 | physical +100%, magic +45%, fire +30% | 595 | 73 | 515,751 | 1 | 0 |
| strong | necromancer | 2 | 32:01 | time limit | 0 | 12:40 | 12:40 | 340 | 3079 | 5 (111, 126, 130, 155, 340) | 4 min | 19 | poison +65%, fire +55%, cold +40% | 405 | 51 | 355,333 | 0 | 0 |
| strong | sorceress | 1 | 32:00 | time limit | 0 | 24:11 | 24:11 | 1049 | 2482 | 9 (124, 127, 143, 154, 151, 184, 207, 248, 570) | 2 min | 24 | fire +90%, lightning +60%, poison +30% | 1,257 | 162 | 1,248,479 | 3 | 1 |
| strong | sorceress | 2 | 32:00 | time limit | 0 | 20:11 | 20:11 | 645 | 2481 | 8 (123, 126, 140, 151, 160, 195, 259, 739) | 2 min | 22 | lightning +80%, poison +80%, fire +75% | 995 | 112 | 922,837 | 6 | 0 |
| mid | barbarian | 1 | 29:23 | died | 1 | 10:28 | 10:28 | 94 | 1508 | 3 (206, 213, 974) | 0 min | 14 | fcr +92%, fire +35%, lightning +10% | 299 | 20 | 171,255 | 0 | 0 |
| mid | barbarian | 2 | 23:31 | died | 0 | 11:28 | 11:28 | 119 | 755 | 2 (187, 264) | 0 min | 14 | physical +65%, fire +50%, poison +25% | 337 | 23 | 189,311 | 1 | 1 |
| mid | necromancer | 1 | 32:00 | time limit | 0 | 11:40 | 11:40 | 150 | 2001 | 4 (136, 143, 154, 293) | 0 min | 17 | fire +135%, lightning +50%, cold +40% | 239 | 25 | 213,264 | 1 | 0 |
| mid | necromancer | 2 | 32:00 | time limit | 0 | 11:40 | 11:40 | 150 | 2001 | 5 (126, 134, 167, 291, 1076) | 0 min | 17 | fire +95%, physical +25%, lightning +15% | 273 | 31 | 243,175 | 0 | 0 |
| mid | sorceress | 1 | 17:21 | died | 3 | 14:11 | 14:11 | 255 | 404 | 4 (124, 133, 159, 185) | 1 min | 18 | fire +160%, poison +90%, cold +50% | 457 | 54 | 374,122 | 4 | 0 |
| mid | sorceress | 2 | 32:00 | time limit | 0 | 15:11 | 15:11 | 303 | 2227 | 5 (119, 153, 153, 252, 997) | 1 min | 18 | cold +80%, fire +40%, lightning +35% | 442 | 41 | 383,492 | 0 | 0 |
| temper2 | barbarian | 1 | 23:38 | died | 0 | – | 23:38 | 1325 | 1391 | 8 (120, 123, 127, 121, 134, 256, 189, 218) | 5 min | 24 | poison +115%, physical +85%, magic +75% | 2,560 | 175 | 3,008,758 | 5 | 0 |
| temper2 | barbarian | 2 | 32:00 | time limit | 0 | 19:28 | 19:28 | 1033 | 4251 | 8 (122, 123, 122, 125, 126, 171, 168, 189) | 7 min | 24 | physical +120%, fire +75%, magic +55% | 2,605 | 188 | 3,005,862 | 5 | 1 |
| temper2 | necromancer | 1 | 32:01 | time limit | 1 | 13:40 | 13:40 | 387 | 3079 | 6 (117, 122, 123, 134, 159, 673) | 4 min | 20 | lightning +30%, magic +25%, poison +25% | 522 | 61 | 561,083 | 1 | 1 |
| temper2 | necromancer | 2 | 32:00 | time limit | 1 | 17:40 | 17:40 | 717 | 3427 | 7 (112, 128, 123, 134, 131, 197, 595) | 5 min | 22 | poison +65%, fire +50%, physical +40% | 1,029 | 127 | 980,218 | 1 | 0 |
| temper2 | sorceress | 1 | 32:01 | time limit | 1 | 28:11 | 28:11 | 1665 | 2482 | 9 (118, 130, 138, 151, 160, 172, 222, 262, 491) | 2 min | 25 | lightning +80%, fire +75%, physical +55% | 1,808 | 203 | 1,725,200 | 1 | 1 |
| temper2 | sorceress | 2 | 32:00 | time limit | 0 | – | 32:00 | 2312 | 2481 | 9 (119, 128, 144, 143, 155, 166, 198, 215, 267) | 2 min | 26 | fire +135%, cold +135%, lightning +45% | 2,098 | 249 | 2,607,843 | 3 | 0 |

### The Siege, before (the example's jumps)

| Kit | Class | Seed | Played | Ends | Deaths | Overrun | Run ends | Tier there | Deepest | Acts (seconds each) | Jumps | Run level | Boons held | Items | Uniques | Gold | Keys | Thieves |
| --- | --- | --: | --: | --- | --: | --: | --: | --: | --: | --- | --: | --: | --- | --: | --: | --: | --: | --: |
| strong | barbarian | 1 | 37:38 | died | 0 | 10:28 | 10:28 | 387 | 8681 | 4 (118, 126, 130, 145) | 8 min | 18 | fcr +92%, physical +65%, magic +40% | 866 | 51 | 666,107 | 3 | 0 |
| strong | barbarian | 2 | 18:03 | died | 0 | 13:28 | 13:28 | 440 | 805 | 5 (127, 122, 123, 158, 299) | 6 min | 20 | physical +75%, fire +50%, cold +45% | 1,128 | 80 | 895,493 | 4 | 1 |
| strong | necromancer | 1 | 40:01 | time limit | 1 | 10:40 | 10:40 | 340 | 9041 | 5 (116, 127, 131, 219, 763) | 6 min | 18 | fire +85%, physical +70%, cold +55% | 489 | 54 | 475,124 | 1 | 0 |
| strong | necromancer | 2 | 40:00 | time limit | 0 | 15:40 | 15:40 | 635 | 9038 | 5 (111, 126, 135, 206, 491) | 6 min | 20 | fire +120%, cold +40%, lightning +40% | 734 | 83 | 642,907 | 0 | 1 |
| strong | sorceress | 1 | 40:01 | time limit | 1 | 23:11 | 23:11 | 1482 | 9041 | 7 (124, 131, 148, 167, 201, 265, 354) | 6 min | 23 | lightning +140%, fire +70%, magic +60% | 1,271 | 141 | 1,284,636 | 3 | 0 |
| strong | sorceress | 2 | 37:24 | died | 3 | 19:11 | 19:11 | 920 | 6825 | 6 (123, 140, 154, 201, 234, 484) | 6 min | 22 | lightning +115%, fire +65%, physical +65% | 1,000 | 129 | 883,414 | 2 | 1 |
| mid | barbarian | 1 | 29:23 | died | 1 | 10:28 | 10:28 | 94 | 1508 | 3 (206, 213, 974) | 0 min | 14 | fcr +92%, fire +35%, lightning +10% | 299 | 20 | 171,255 | 0 | 0 |
| mid | barbarian | 2 | 23:31 | died | 0 | 11:28 | 11:28 | 119 | 755 | 2 (187, 264) | 0 min | 14 | physical +65%, fire +50%, poison +25% | 337 | 23 | 189,311 | 1 | 1 |
| mid | necromancer | 1 | 40:01 | time limit | 2 | 10:40 | 10:40 | 178 | 5876 | 3 (136, 158, 390) | 2 min | 15 | fire +95%, physical +55%, magic +50% | 191 | 13 | 187,691 | 0 | 0 |
| mid | necromancer | 2 | 40:00 | time limit | 1 | 8:40 | 8:40 | 119 | 5873 | 4 (126, 163, 265, 848) | 2 min | 15 | physical +75%, fire +25%, magic +20% | 209 | 23 | 182,526 | 0 | 0 |
| mid | sorceress | 1 | 28:49 | died | 3 | 12:11 | 12:11 | 301 | 2182 | 4 (124, 138, 240, 1069) | 4 min | 17 | fire +90%, cold +40%, fcr +15% | 356 | 30 | 273,457 | 3 | 0 |
| mid | sorceress | 2 | 34:48 | died | 3 | 11:11 | 11:11 | 253 | 4162 | 4 (119, 144, 229, 905) | 4 min | 17 | lightning +85%, fire +55%, poison +25% | 342 | 35 | 296,224 | 1 | 2 |
| temper2 | barbarian | 1 | 40:00 | time limit | 1 | 15:28 | 15:28 | 1158 | 9999 | 6 (120, 124, 122, 120, 144, 153) | 12 min | 22 | magic +60%, physical +50%, lightning +45% | 2,052 | 132 | 2,098,088 | 1 | 0 |
| temper2 | barbarian | 2 | 40:00 | time limit | 0 | 11:28 | 11:28 | 252 | 7286 | 6 (122, 170, 134, 182, 355, 816) | 4 min | 18 | physical +100%, fire +65%, poison +40% | 850 | 39 | 569,403 | 0 | 1 |
| temper2 | necromancer | 1 | 40:00 | time limit | 1 | 13:40 | 13:40 | 500 | 9035 | 5 (117, 122, 129, 158, 339) | 6 min | 20 | magic +60%, physical +45%, cold +40% | 598 | 77 | 613,468 | 2 | 1 |
| temper2 | necromancer | 2 | 40:00 | time limit | 2 | 10:40 | 10:40 | 440 | 9999 | 5 (112, 128, 130, 151, 689) | 8 min | 19 | fire +135%, magic +35%, physical +25% | 442 | 58 | 486,487 | 3 | 0 |
| temper2 | sorceress | 1 | 40:00 | time limit | 1 | 22:11 | 22:11 | 1328 | 9036 | 7 (118, 134, 146, 168, 202, 247, 371) | 6 min | 23 | fire +105%, lightning +65%, cold +65% | 1,316 | 142 | 1,188,564 | 4 | 2 |
| temper2 | sorceress | 2 | 40:00 | time limit | 2 | 26:11 | 26:11 | 2058 | 9037 | 8 (119, 129, 148, 169, 182, 220, 259, 349) | 6 min | 25 | fire +100%, lightning +95%, physical +65% | 1,684 | 170 | 2,292,980 | 6 | 0 |

### The Siege, a farming player's doors

| Kit | Class | Seed | Played | Ends | Deaths | Overrun | Run ends | Tier there | Deepest | Acts (seconds each) | Jumps | Run level | Boons held | Items | Uniques | Gold | Keys | Thieves |
| --- | --- | --: | --: | --- | --: | --: | --: | --: | --: | --- | --: | --: | --- | --: | --: | --: | --: | --: |
| strong | barbarian | 1 | 17:30 | died | 0 | 12:28 | 12:28 | 300 | 596 | 5 (118, 122, 123, 181, 176) | 4 min | 19 | physical +110%, fcr +92%, lightning +70% | 1,039 | 73 | 752,915 | 1 | 1 |
| strong | barbarian | 2 | 30:00 | time limit | 0 | 11:28 | 11:28 | 212 | 2227 | 5 (127, 127, 131, 126, 202) | 3 min | 19 | physical +115%, fire +105%, magic +25% | 863 | 55 | 625,568 | 5 | 0 |
| strong | necromancer | 1 | 30:00 | time limit | 0 | 11:40 | 11:40 | 300 | 2482 | 5 (116, 122, 132, 137, 243) | 4 min | 19 | magic +80%, fire +60%, physical +35% | 462 | 59 | 415,972 | 0 | 1 |
| strong | necromancer | 2 | 30:01 | time limit | 0 | 14:40 | 14:40 | 441 | 2482 | 6 (111, 126, 130, 152, 224, 859) | 4 min | 20 | fire +95%, cold +40%, poison +25% | 560 | 74 | 523,962 | 3 | 1 |
| strong | sorceress | 1 | 30:00 | time limit | 1 | 23:11 | 23:11 | 927 | 2001 | 8 (124, 127, 134, 147, 162, 188, 222, 347) | 2 min | 24 | lightning +115%, physical +65%, poison +55% | 1,256 | 144 | 1,045,149 | 3 | 4 |
| strong | sorceress | 2 | 30:01 | time limit | 0 | – | 30:01 | 1857 | 2001 | 9 (123, 126, 134, 156, 154, 171, 210, 252, 398) | 2 min | 25 | poison +110%, fire +80%, lightning +40% | 1,739 | 173 | 1,958,002 | 4 | 5 |
| temper2 | barbarian | 1 | 30:01 | time limit | 2 | 22:28 | 22:28 | 1174 | 2765 | 8 (120, 123, 127, 121, 134, 256, 189, 218) | 5 min | 24 | poison +115%, physical +85%, magic +75% | 2,528 | 173 | 2,955,552 | 5 | 1 |
| temper2 | barbarian | 2 | 26:50 | died | 2 | 17:28 | 17:28 | 807 | 2436 | 7 (122, 123, 122, 125, 126, 171, 168) | 7 min | 23 | fcr +92%, physical +80%, fire +75% | 2,186 | 160 | 2,174,723 | 4 | 2 |
| temper2 | necromancer | 1 | 30:01 | died | 3 | 13:40 | 13:40 | 387 | 2482 | 6 (117, 122, 123, 134, 159, 673) | 4 min | 20 | lightning +30%, magic +25%, poison +25% | 522 | 61 | 561,083 | 1 | 2 |
| temper2 | necromancer | 2 | 19:47 | died | 3 | 16:40 | 16:40 | 566 | 779 | 5 (112, 128, 124, 138, 195) | 4 min | 21 | physical +60%, cold +55%, magic +50% | 716 | 91 | 662,681 | 1 | 1 |
| temper2 | sorceress | 1 | 30:00 | time limit | 0 | – | 30:00 | 1857 | 2000 | 9 (118, 127, 137, 144, 149, 181, 208, 249, 398) | 2 min | 25 | fire +140%, lightning +70%, cold +30% | 1,664 | 211 | 2,007,955 | 9 | 2 |
| temper2 | sorceress | 2 | 30:00 | time limit | 0 | 25:11 | 25:11 | 1187 | 2001 | 8 (119, 127, 144, 150, 161, 180, 217, 256) | 2 min | 24 | lightning +120%, cold +85%, fire +75% | 1,386 | 163 | 1,393,299 | 3 | 0 |

### The Infernal Siege, a farming player's doors

| Kit | Class | Seed | Played | Ends | Deaths | Overrun | Run ends | Tier there | Deepest | Acts (seconds each) | Jumps | Run level | Boons held | Items | Uniques | Gold | Keys | Thieves |
| --- | --- | --: | --: | --- | --: | --: | --: | --: | --: | --- | --: | --: | --- | --: | --: | --: | --: | --: |
| strong | barbarian | 1 | 25:00 | time limit | 0 | 5:28 | 5:28 | 262 | 2833 | 2 (132, 370) | 0 min | 14 | physical +105%, fire +40%, magic +10% | 521 | 41 | 398,659 | 1 | 2 |
| strong | barbarian | 2 | 25:00 | time limit | 0 | 8:28 | 8:28 | 398 | 2832 | 2 (146, 265) | 0 min | 16 | fire +55%, poison +50%, magic +40% | 790 | 55 | 607,769 | 2 | 0 |
| strong | necromancer | 1 | 25:00 | time limit | 0 | 9:40 | 9:40 | 513 | 2833 | 3 (148, 207, 526) | 0 min | 17 | fire +65%, lightning +50%, physical +25% | 545 | 54 | 379,005 | 2 | 0 |
| strong | necromancer | 2 | 25:00 | time limit | 0 | 7:40 | 7:40 | 398 | 2834 | 2 (179, 346) | 0 min | 15 | physical +70%, fire +35%, lightning +25% | 409 | 45 | 178,140 | 2 | 0 |
| strong | sorceress | 1 | 25:00 | time limit | 0 | 15:11 | 15:11 | 939 | 2833 | 4 (161, 203, 234, 397) | 0 min | 20 | lightning +190%, fire +90%, cold +85% | 1,074 | 111 | 717,593 | 4 | 0 |
| strong | sorceress | 2 | 25:00 | time limit | 1 | 15:11 | 15:11 | 939 | 2833 | 4 (158, 190, 230, 443) | 0 min | 20 | lightning +90%, cold +45%, fire +35% | 1,003 | 127 | 782,845 | 4 | 2 |
