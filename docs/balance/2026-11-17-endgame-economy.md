# The endgame economy: what Terror pays today, and what the Pit, The Siege and Tools of the Trade should pay (HOR-8179, HOR-8155, HOR-8111), 17 Nov 2026

The owner, 17 Nov: "we need to verify that the 3 modes complement each other and the whole system feels complete. my idea is: charsi run to craft; pit to push, pure hero power; endless farm items and survivor like with extra powers and effects." The design ([the Pit and The Siege](../design/2026-11-17-pit-and-endless.md#the-three-modes-as-one-system-audit-17-nov-evening), [Tools of the Trade](../design/2026-11-16-tools-of-the-trade.md)) makes each mode the one source of something. Its loop: The Siege pays gear, gold and keys. The Pit pays Burning Essences, organs and the Torch. The essences temper the gear. Pit 100 opens Charsi's run, whose crafted items are tempered with the Pit's essences.

This record measures what an hour of Terror pays today, on the live heroes HOR-8136 part 3 played. It then proposes numbers for each mode so the loop holds. Nothing in the game changed. The harness's record gained two fields (`driver.ts`: `loot`, each drop by name; each minute's `gold`).

## In short

- **An hour of Terror today pays a flood.** At each hero's best tier for uniques, a mid hero (no Forge) gets 950-1,700 items an hour, 140-150 of them unique, 21-40 Burning Essences and 1.1-1.4 M gold. A strong hero (as worn, about 320 essences in the Forge) gets 2,800-6,400 items, 390-550 uniques, 77-140 essences and 2-6 M gold. The temper2 kit gets 3,300-9,200 items, 420-760 uniques, 116-362 essences and 3-24 M gold. A tier's boss pays 2 items, 1 + 1 every 50 tiers essences and Larzuk's Essence 0.41 times a kill. The horde pays everything else: 95-99.8% of the items. Burning Essences dropped beside items are 6% of the essences (0.57 a clear), up to a fifth for the Barbarian, whose clears drop the most items.
- **What the currencies buy.**
  - A strong live hero's kit is 10 items Hellforged to god tier: about 32 essences an item (21.25 to temper to 10, the Hellforge's 1, over its 70%), so about 320 essences. That is 2.5-4 hours of a strong hero's Terror today, and 6-12 hours of a mid hero's.
  - Every one of Charsi's ranks to its maximum costs 162,000 gold, under an hour of any hero. Gold's only lasting sink is the ranks past the maximum (the 100th past Magic Find's costs 3.2 M).
- **The Pit (HOR-8179):** the boss's chest pays today's essences, plus 1 from T100 in place of the strays. So an hour of the push feeds the Forge exactly as an hour of Terror does today: 26-51 essences for a mid hero, 77-140 for a strong one. Items come as 2 picks, plus 1 every 100 tiers (T300: 5, T1000: 12). That is 5-13% of the uniques an hour of The Siege pays the same hero: a reward, not a farm. Gold is a quarter of today's clear: the full clear's gold would make the Pit pay gold as fast as The Siege. That is a change to the decided open question 1, so it needs the owner's word.
- **The Siege (HOR-8155):**
  - **Drops:** Terror's drop machinery at the tier the clock has reached, with the elites' share of Hell's chances at 0.5 where Terror's is 0.4 (`TERROR_ELITE_SHARE`, the loot model's own knob). With it, an hour of The Siege pays 0.96-1.48 times what today's best Terror hour pays the same hero: 144-219 uniques for mid heroes, 485-566 for strong ones, 457-726 for temper2.
  - **Keys:** each key holder in his act at today's chance, about 1.1 keys a key act from T300. A player who picks key acts gets 15-20 keys an hour.
  - **The Infernal Siege:** 1.25 times The Siege's item share on top, as D2's Hell over Nightmare.
- **The Siege's pace, fitted:** T20 at 4 minutes, T60 at 8, T150 at 12, T300 at 16, T500 at 20, T800 at 24, T1300 at 28 and T2000 at 32, straight in log tier between them.
  - Mid heroes meet their wall 11-15 minutes in.
  - Strong heroes meet it 17-33 minutes in: the Necromancer at 17, the Sorceress at 24, the Barbarian at 33.
  - Runs last 11-33 minutes, most of them 14-25.
  - The design's example curve gives 14-19 minutes for mid heroes and 21-44 for strong ones, longer than asked.
- **The Siege needs an end besides death.** The mid Barbarian never died: 0 deaths in 20 minutes at T500 and T700, where he kills 67-113 a minute. A run that ends only at a death would hold him there for ever. Proposed: the gate falls when the field stands at its cap for 60 s in a row, which ends the run alive, as a tier's 10:00 does.
- **Tools of the Trade (HOR-8111):**
  - **Costs:** a reroll costs 1 Charged Essence of Hatred. An upgrade costs 1, 2 and 3 Festering Essences of Destruction for white to blue, blue to yellow and yellow to unique.
  - **Drops:** a wave drops a Festering at its number × 2.5% and a Charged at × 1.5%. The Smith drops 1 Festering and a Charged 1 in 4. A full run pays about 1.7 Festering and 0.7 Charged.
  - **What an item takes:** a good item (2 lines unique, 4 yellow) takes about 10 runs (1.6 h) at no Magic Find and 5 (0.8 h) at 400%. A perfect one (6 lines unique) takes 16 runs (2.6 h) and 10 (1.6 h). The assumption: a good crafted item about an hour, a perfect one an evening. That is the working rules' chase for an elite unique, 5-10 Hell runs.
- **Where one mode would make another optional, and the fix:**
  - **Gold:** the Pit's full clear makes The Siege optional for gold. Fix: a quarter.
  - **Keys:** a fast low Pit tier pays keys as well as The Siege. Fix: the Pit's holders at half today's chance.
  - **Larzuk's Essence:** moving it out of the Pit locks sockets behind Pit 100, where Tools of the Trade opens. Fix: it stays on the Pit's boss as today, and Tools of the Trade pays its own.
  - **The Infernal Siege** makes The Siege optional once it opens. That is by design, as Hell does Nightmare.
  - **The Forge fills:** a strong hero's kit takes about 320 essences. Past it, the Pit's essences only temper new gear and crafted items (about 32 each), so crafting is what keeps the push paying.

## How it was measured

- **The heroes:** each class's deepest live hero off the public leaderboard (`live-heroes.ts --pick --deep 1 --steps 1 --api`, 17 Nov). They are the three classes HOR-8136's parts 1-3 played:
  - the Sorceress, best T600: Static Field, Meteor, Fire Bolt, Fire Ball;
  - the Necromancer, best T369: Corpse Explosion, Revive;
  - the Barbarian, best T1195: Whirling Axes, Frenzy, Double Throw.

  All are level 99, with no mercenary. No player is named.
- **The kits:** part 2's.
  - **mid:** no Forge (`kitHero` `noforge`).
  - **strong:** as worn. The Barbarian and Sorceress hold 190 and 200 tempers, all 10 items Hellforged to god tier. The Necromancer holds 130 tempers, 4 items Hellforged.
  - **temper2:** every temper doubled. The Forge's rules can't make it today: a god-tier item is at its cap. It stands for a hero past today's strongest.
- **The runs:**
  - **The main set:** `live-heroes.ts --play`, in Node, seeded and pinned, 99 Resurrects. A tier lost in its 10 minutes counts as not cleared. 135 runs, 3 seeds (Acts I, III, V): mid at T50-T300, strong at T100-T1000, temper2 at T100-T1400.
  - **The extra set:** 54 runs, 2 seeds (Acts I, III), for The Siege's ends and early minutes: mid at T10, T500 and T700; strong and temper2 at T10 and T50; strong at T1400; temper2 at T2000.
  - **The code:** today's game, endgame/next 393c9314 (HOR-8136 part 3 on it), with this branch's two record fields. The strong Sorceress's T300 played as part 3's branch did, to the kill (1,933 a minute).
- **What a run paid:**
  - **Items:** every drop in the record's `loot`, by rarity: gear, charms and jewels; potions and gold piles aren't items.
  - **Gold:** the gold she banked from piles (the run's `end.gold`), at her own Gold Find, items unsold.
  - **Burning Essences:** by stack. A stack's count is its sell price over one essence's. Those lying as the boss fell are his; the rest are strays (`TERROR_ESSENCE_ODDS`).
  - **Keys and Larzuk's Essence:** few enough to be noisy at 3 seeds, so the hour tables quote the pooled rates. Larzuk's Essence comes 0.41 times a boss kill. Keys come 0.33 a run of Act I or V below T100, 0.47 at T100-T299 and 1.1 from T300.
- **An hour of a tier:** the tier replayed for an hour. Each clear is its mean time plus 30 s between tiers (loot, portal, waypoint: assumed). It pays its mean pay, lost seeds counted at their 10:00 and what they dropped. A hero's best tier for uniques an hour is called her farm tier.
- **The Siege's model:** The Siege isn't built, so its curve and pay are worked from the same runs.
  - **Her kills a minute at a tier:** the horde's kills over the seconds monsters stood near her. That leaves out the seconds she waited on Terror's 12 s wave hold, which The Siege doesn't have. It is held at 3,200 a minute at most, the fastest clear measured at D2a's count.
  - **Each kill's pay:** items, uniques and gold, from the same tier's runs. Between the played tiers, it runs straight in log tier.
  - **Her deaths a minute at a tier:** deaths over the minutes played. Past the deepest played tier, it follows the last slope.
  - **A run on a curve:** each minute pays her kills times each kill's pay, at the tier the clock has reached. It ends at the earlier of her median death and the overrun. The overrun is where her kills a minute fall below a 10-minute tier's: 1.2 times its monster count over 10 minutes.
  - **What the model leaves out:** boons, a run's levels, the treasure thief and the act bosses' own drops. It reads the hero alone.

## What an hour of Terror pays today

Each hero at her farm tier (most uniques an hour among the tiers she clears on most seeds) and at her deepest such tier. Larzuk's Essence and keys at the pooled rates. Burning Essences split into the boss's and the strays dropped beside items.

| Class | Kit | Tier | Clear | Clears an hour | Items an hour | Magic / rare / set / unique / runeword | Burning Essences (boss / strays) | Larzuk's | Keys (Act I or V tiers) | Gold |
| --- | --- | --: | --: | --: | --: | --- | --- | --: | --: | --: |
| Barbarian | mid | 10 | 3:52 | 13.7 | 1,680 | 1,385 / 117 / 41 / 137 / 0 | 21 (21 / 0) | 5.6 | 4.5 | 1.1 M |
| Barbarian | mid | 100 (deepest) | 9:26 | 6.0 | 1,134 | 819 / 143 / 42 / 97 / 32 | 26 (22 / 4) | 2.5 | 2.8 | 0.9 M |
| Barbarian | strong | 300 | 2:47 | 15.0 | 6,392 | 4,777 / 733 / 244 / 548 / 90 | 140 (110 / 30) | 6.2 | 16.5 | 6.4 M |
| Barbarian | strong | 700 (deepest) | 4:33 | 8.7 | 4,459 | 3,434 / 495 / 90 / 355 / 84 | 99 (93 / 6) | 3.6 | 10.0 | 7.8 M |
| Barbarian | temper2 | 1400 | 4:53 | 11.4 | 9,185 | 7,162 / 884 / 240 / 758 / 141 | 362 (343 / 19) | 4.7 | 13.1 | 24.3 M |
| Barbarian | temper2 | 2000 (deepest) | 7:08 | 7.9 | 7,903 | 6,168 / 730 / 243 / 616 / 145 | 338 (330 / 8) | 3.2 | 9.1 | 28.2 M |
| Necromancer | mid | 10 | 2:17 | 21.5 | 946 | 634 / 107 / 21 / 150 / 32 | 32 (32 / 0) | 8.8 | 7.1 | 1.2 M |
| Necromancer | mid | 100 (deepest) | 7:25 | 7.7 | 1,008 | 688 / 136 / 49 / 120 / 15 | 28 (28 / 0) | 3.2 | 3.6 | 1.0 M |
| Necromancer | strong | 300 (deepest) | 5:42 | 9.2 | 2,774 | 1,748 / 425 / 129 / 388 / 83 | 77 (74 / 3) | 3.8 | 10.1 | 2.2 M |
| Necromancer | temper2 | 300 (deepest) | 4:21 | 12.4 | 3,277 | 2,100 / 464 / 207 / 418 / 87 | 116 (104 / 12) | 5.1 | 13.6 | 2.8 M |
| Sorceress | mid | 10 | 2:08 | 22.7 | 977 | 670 / 114 / 45 / 148 / 0 | 34 (34 / 0) | 9.3 | 7.5 | 1.4 M |
| Sorceress | mid | 150 (deepest) | 6:59 | 7.9 | 1,355 | 889 / 191 / 95 / 143 / 37 | 40 (37 / 3) | 3.2 | 3.7 | 1.2 M |
| Sorceress | strong | 500 | 5:36 | 9.9 | 3,646 | 2,462 / 473 / 158 / 457 / 95 | 122 (122 / 0) | 4.1 | 10.9 | 3.1 M |
| Sorceress | strong | 700 (deepest) | 9:25 | 6.6 | 2,950 | 1,930 / 451 / 129 / 359 / 81 | 109 (103 / 7) | 2.7 | 7.3 | 3.1 M |
| Sorceress | temper2 | 700 | 5:16 | 10.4 | 3,934 | 2,535 / 543 / 233 / 498 / 125 | 174 (167 / 7) | 4.3 | 11.4 | 4.6 M |
| Sorceress | temper2 | 1000 (deepest) | 7:43 | 7.4 | 3,492 | 2,310 / 468 / 157 / 454 / 103 | 162 (157 / 5) | 3.0 | 8.1 | 4.9 M |

Keys an hour are the pooled rate (0.33, 0.47 or 1.1 a run) on every clear, as if every tier were Act I or V. Offers rotate through all five acts, and Acts III and IV hold no key holder, so a player who takes every offer gets about three fifths of it.

- **Most of the pay is the horde's.** The boss's 2 items are 0.2-5% of a clear's items. The rest come from champions and their chests, the random uniques (a third to a half of a clear's items) and the horde.
- **Pushing deeper pays more a clear, not always more an hour.** A tier's items a kill grow +2% a tier, but clears slow. The mid heroes' best hour for uniques is at T10-T100, where they clear in 2-4 minutes. The strong heroes' best is a tier or two under their deepest. Essences an hour grow with depth until clears slow sharply: the boss's count climbs 1 every 50 tiers.
- **Gear buys pay.** Mid, then strong, then temper2 pay more an hour at every class, by their faster clears.

## What the currencies buy today

- **Burning Essences (Charsi's Forge, `src/leaderboard/forge.ts`):**
  - A temper costs 1 and takes 1 in (1 + held / 4), so 10 tempers take 21.25 on average.
  - The Hellforge costs 1, at 70% god tier (the tempers doubled) and 30% a brick.
  - So a god-tier item is about 32 essences, and an Upgrade to elite is 3 + 6 more. The strong Barbarian's and Sorceress's 10 god-tier items are about 320 essences, before any Clean or Undo spent aiming a line.
  - At today's rates that is 2.5-4 hours of a strong hero at her farm tier, and 6-12 hours of a mid hero's (21-40 an hour).
  - Past a full kit, essences buy only new gear's tempers, Clean (1) and Undo (3).
- **Gold:**
  - Every one of Charsi's ranks to its maximum costs 161,630 gold in all (`meta.ts` `powerUpCost`), under an hour of any hero here.
  - Past it, a rank past the maximum costs its last rank's price times (1 + k/4)². The 10th past Magic Find costs 58,000, the 50th 864,000 and the 100th 3.2 M: 113 M for the first hundred.
  - Gold is not scarce for a hero at Terror: it buys ranks past the maximum, gambles and Imbues.
- **Keys:** a Pandemonium offer takes one of each of the three keys. At 15-20 keys an hour from Act I and V tiers, a strong hero makes about 5 sets an hour.

## The proposal

### The loop in numbers

What an hour of each mode pays a strong hero under the proposal: the mean of the three classes, each at her farm tier in the Pit and on the fitted curve in The Siege.

| | The Pit (push) | The Siege (farm) | Tools of the Trade (craft) |
| --- | --- | --- | --- |
| Items | 63 (33 unique), the boss's picks | 5,200 (530 unique) | a crafted item every 1-2.6 h |
| Burning Essences | 113, as today | none | none |
| Gold | 1.0 M (a quarter of today's) | 5.3 M | none |
| Keys | 3-5 (half today's) | 15-20, by the acts picked | none |
| Larzuk's Essence | 4-6, as today | none | about 3 |
| Its own currency | | | about 10 Festering and 4 Charged Essences |
| What it needs | gear (The Siege, crafting), tempers (its essences) | a strong hero | its unlock at Pit 100, a strong hero, the Forge to finish |

- **The Siege is the farm:** about 80 times the Pit's items, 16 times its uniques and 5 times its gold.
- **The Pit is the essences' one source.** A full kit's 320 essences take about 3 hours of the push.
- **Crafting needs both.** A crafted item's tempers cost 32 essences, and the hero who survives its handicaps wears The Siege's gear.

### The Pit: the boss's chest by tier (HOR-8179)

The boss drops it as he falls: his quest kill's drop, as the design has it (`combat.ts` `DROPS.actBossQuest`), and every other line on the same roll and seed. Magic Find and Gold Find count on it alone.

| Tier | Item picks | Burning Essences always | Today's clear's gold (strong kits, median) | The chest's gold (a quarter) |
| --: | --: | --: | --: | --: |
| 10 | 2 | 1 | 87k | 22k |
| 50 | 2 | 2 | 117k | 29k |
| 100 | 3 | 4 | 124k | 31k |
| 300 | 5 | 8 | 235k | 59k |
| 500 | 7 | 12 | 317k | 79k |
| 700 | 9 | 16 | 684k | 171k |
| 1000 | 12 | 22 | 673k | 168k |
| 1400 | 16 | 30 | 1,205k | 301k |
| 2000 | 22 | 42 | 3,596k | 899k |

- **Picks: 2, plus 1 every 100 tiers.** The first is the quest kill's (D2's 995 Unique column), the rest the act boss's second item (983). Today's boss items were 52% unique, 10% set and 34% rare. So an hour of the push pays 18-23 items for a mid hero at T100, 46-75 for a strong one (24-39 uniques) and 180 for the temper2 Barbarian at T1400. That is 5-13% of the uniques an hour of The Siege pays the same hero: depth pays more a clear, and the farm stays The Siege.
- **Burning Essences: today's, plus 1 from T100.** Today's count stays: 1 + 1 every 50 tiers (`items.ts` `bossEssences`), 1 more in Acts III and IV, and 1 more at Larzuk's Essence's chance. The 1 from T100 replaces the strays a tier's drops bring today (0.57 a clear, 6% of all essences and up to a fifth of the Barbarian's), which leave with the horde's loot. An hour of the Pit then pays what an hour of Terror pays today, within a few percent: 26-51 for a mid hero, 77-140 for a strong one, 116-362 for temper2. Their count is the lever on the climb's pace ([the design](../design/2026-11-17-pit-and-endless.md#the-end-reward-the-bosss-chest)), and today's fills a strong kit (320) in about 3 hours of the push. Keep it.
- **Gold: a quarter of today's clear.**
  - The decided pick (open question 1) pays the clear's gold at once, `clearGold`. Measured, that is the piles a clear drops today: 0.9-7.8 M an hour at the farm tiers, about what an hour of The Siege pays the same hero (1.2-8.2 M).
  - With it, gold gives no reason to farm The Siege. A quarter keeps Charsi's ranks fed (0.2-2 M an hour against all ranks' 162,000) and leaves The Siege 4-5 times the gold.
  - This changes a decided pick, so it waits on the owner's word. Built, it is `clearGold`'s piles term over 4, times the hero's Gold Find.
- **Larzuk's Essence: as today,** 12% raised by Magic Find (0.41 a kill for these heroes, 3-9 an hour). The design moves it to Tools of the Trade, which opens at Pit 100. That would leave a hero below T100 no way to a socket. Keep it on the Pit's boss, and Tools of the Trade pays its own (below).
- **Keys: half today's chance in the Pit.** The holders stay (decided: "keep and also endless"). A fast low tier replayed for keys pays them as well as The Siege today: 0.47 a key act at T100-T299, 25 clears an hour. Half today's chance keeps them in the Pit as a bonus (3-5 an hour) and makes The Siege their farm.
- **Potions and experience** as today (decided).

### The Siege's pace curve (HOR-8155)

Fitted: T1 at 0, T20 at 4 minutes, T60 at 8, T150 at 12, T300 at 16, T500 at 20, T800 at 24, T1300 at 28, T2000 at 32. It is straight in log tier between them (each stretch multiplies the tier by a fixed factor a minute) and goes on at its last slope.

| Minute | 0 | 2 | 4 | 6 | 8 | 10 | 12 | 14 | 16 | 18 | 20 | 22 | 24 | 26 | 28 | 30 | 32 | 34 |
| --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Tier, the fit | 1 | 4 | 20 | 35 | 60 | 95 | 150 | 212 | 300 | 387 | 500 | 632 | 800 | 1020 | 1300 | 1612 | 2000 | 2481 |
| Tier, the design's example | 1 | 3 | 11 | 25 | 39 | 60 | 87 | 125 | 172 | 227 | 300 | 368 | 451 | 535 | 612 | 700 | 807 | 931 |

Where each hero meets her wall and how long her run lasts. The overrun is where she stops keeping up (her kills a minute below a 10-minute tier's). Her median death is where half her runs would have died. The run ends at the earlier.

| Class | Kit | Overrun | Median death | The run ends | Items a run | Uniques a run | Gold a run | Uniques an hour |
| --- | --- | --- | --: | --- | --: | --: | --: | --: |
| Barbarian | mid | T115 at 10.9 min | never | 10.9 min, T116 | 318 | 22 | 0.2 M | 115 |
| Barbarian | strong | T2282 at 33.2 | 33.5 | 33.2 min, T2283 | 3,136 | 237 | 4.3 M | 453 |
| Barbarian | temper2 | T3413 at 37.0 | 30.8 | 30.8 min, T1764 | 4,194 | 289 | 5.4 M | 581 |
| Necromancer | mid | T209 at 13.9 | 16.2 | 13.9 min, T209 | 275 | 35 | 0.3 M | 149 |
| Necromancer | strong | T516 at 20.3 | 17.2 | 17.2 min, T348 | 784 | 108 | 1.0 M | 388 |
| Necromancer | temper2 | T592 at 21.4 | 20.8 | 20.8 min, T551 | 1,010 | 125 | 1.4 M | 366 |
| Sorceress | mid | T248 at 14.9 | 14.5 | 14.5 min, T231 | 397 | 42 | 0.5 M | 175 |
| Sorceress | strong | T1045 at 26.2 | 24.2 | 24.2 min, T816 | 1,512 | 172 | 1.6 M | 426 |
| Sorceress | temper2 | T1516 at 29.4 | 24.7 | 24.7 min, T867 | 1,752 | 201 | 2.1 M | 511 |

The same on the design's example curve:

| Class | Kit | The run ends | Uniques an hour |
| --- | --- | --- | --: |
| Barbarian | mid / strong / temper2 | 13.6 / 43.5 / 40.2 min | 116 / 451 / 592 |
| Necromancer | mid / strong / temper2 | 17.4 / 21.0 / 25.5 min | 151 / 389 / 369 |
| Sorceress | mid / strong / temper2 | 17.7 / 31.5 / 30.0 min | 176 / 432 / 509 |

- **The fit meets the ask.**
  - Every mid hero meets her wall 11-15 minutes in.
  - The strong Sorceress and Barbarian meet theirs at 24 and 33 minutes.
  - Runs last 14-25 minutes but for the mid Barbarian (11: he stops keeping up at T115) and the strong and temper2 Barbarian (31-33: he dies late, as on the boards, best T1195).
  - The design's example gives the mid heroes 14-18 minutes, but the strong Barbarian 44 and the temper2 Sorceress 30: its tail past T300 is too slow for the live tiers.
- **The Necromancer walls early** (strong at 17 minutes, T348), as in part 3: Corpse Explosion's fix is on hold. His wall moves with that fix, not with the curve.
- **The early minutes are quick.** T20 at 4 minutes and T60 at 8 match what every hero clears in 2-4 minutes today. A strong hero's first 8 minutes pay 45-61 items and 3.5-6 uniques a minute, against 70-95 and 7-10 at her depth.
- **Boons come on top.** The fit reads the hero alone. Run levels that add damage move the overrun later; a boon that adds life or resistance moves the death later. A run's boons worth about +25% damage by minute 12 would give a mid hero about 1-2 minutes more. If playtests read the runs as long, the curve's middle (T150-T800) is the place to steepen.
- **The gate falls.** The mid Barbarian never died: 0 deaths in 20 minutes at T500 and at T700, killing 113 and 67 a minute. A run that ends only at a death would leave him standing for ever, earning little.
  - Proposed: the field standing at its cap (`waveField`) for 60 s in a row ends the run alive, everything carried kept. It is The Siege's 10:00: the horde broke through, as Baal's army does when Harrogath's gate falls.
  - It ends a Hardcore hero's run alive too, as a tier's time-up does.
  - On the boards it ranks as an exit at the tier reached.

What a minute of The Siege pays on the fit: each kit the mean of its three heroes, the share still in the run, then items, uniques and gold a minute while in it (Terror's drop rates; under the proposal's share, items and uniques ×1.25):

| Minute | Tier | Mid: in / items / uniques / gold | Strong | Temper2 |
| --: | --: | --- | --- | --- |
| 1 | 1 | 100% / 29 / 3.0 / 33k | 100% / 45 / 3.5 / 58k | 100% / 55 / 4.4 / 69k |
| 5 | 23 | 100% / 27 / 2.7 / 31k | 100% / 53 / 4.8 / 67k | 100% / 61 / 4.7 / 77k |
| 8 | 52 | 100% / 25 / 2.3 / 28k | 100% / 61 / 6.1 / 76k | 100% / 68 / 5.1 / 86k |
| 10 | 85 | 98% / 22 / 2.1 / 22k | 100% / 69 / 6.7 / 75k | 100% / 76 / 6.3 / 87k |
| 12 | 134 | 61% / 14 / 1.6 / 12k | 99% / 81 / 8.1 / 80k | 100% / 95 / 8.4 / 97k |
| 14 | 195 | 46% / 17 / 1.9 / 10k | 96% / 89 / 8.9 / 82k | 100% / 112 / 10.4 / 107k |
| 16 | 275 | 0% | 91% / 95 / 9.5 / 85k | 100% / 119 / 11.0 / 109k |
| 18 | 363 | | 84% / 76 / 7.4 / 73k | 96% / 117 / 11.0 / 114k |
| 20 | 469 | | 67% / 67 / 6.9 / 70k | 84% / 110 / 10.7 / 120k |
| 22 | 596 | | 63% / 59 / 5.9 / 75k | 57% / 89 / 8.7 / 118k |
| 25 | 850 | | 47% / 35 / 2.9 / 62k | 49% / 73 / 7.1 / 122k |
| 28 | 1223 | | 27% / 34 / 3.1 / 80k | 25% / 56 / 4.7 / 135k |
| 30 | 1528 | | 24% / 37 / 3.5 / 99k | 19% / 57 / 4.6 / 164k |
| 33 | 2111 | | 18% / 37 / 3.5 / 99k | 0% |

A hero's pay a minute peaks near her wall (minutes 14-20 for strong and temper2 kits) and falls past it, as her kills slow. So the farm's best play is to leave by a blue portal at the boss after the peak. The curve rewards a hero who knows her wall.

### The Siege's drops (HOR-8155)

- **Items: Terror's drop machinery at the tier the clock has reached, with the elites' share at 0.5 of Hell's chances where Terror's is 0.4** (`combat.ts` `TERROR_ELITE_SHARE`, +2% a tier on both, `terrorAffixes.ts` `tierPay`). That is the loot model's own knob for an elite's share (docs/working.md: never an ad hoc multiplier). The horde item's gap (`NORMAL_ITEM_GAP` over the share) follows it.
  - On Terror's share (0.4), an hour of The Siege pays 0.77-1.2 times today's best Terror hour for the same hero.
  - On 0.5 it pays 0.96-1.48: mid heroes 144-219 uniques an hour, strong 485-566, temper2 457-726. No hero's farm gets worse when Terror's loot goes, and most get better.
  - Magic Find and the tier's Magic Find count as in a tier.
- **Gold:** the tier's piles at its gold pay, as in a tier: 1.2-2.0 M an hour for mid heroes, 3.6-8.2 M for strong, 4.1-11 M for temper2.
- **Keys:**
  - **The chance:** each holder in his act's stretch at today's chance (`pandemonium.ts` `keyChance`, ×(1 + 2% a tier)), today's 1-3 count.
  - **The model:** about 1.1 keys a key act from T300 and 0.47 at T100-T299. An act's stretch is about 3 minutes (assumed: about a tier's clear, the waves before the boss).
  - **An hour:** a player who picks Act I, II or V at each boss's red portals meets 15-20 holders, for 15-20 keys at the depths a strong hero farms. A player who picks for the thief or the Cow level gets fewer.
  - **Against the Pit:** with the Pit's holders at half (above), The Siege pays keys 3-5 times faster than the push.
- **No Burning Essence** (the design's map): the Pit is their one source.
- **The Infernal Siege:** 1.25 times The Siege's share on top (0.625 of Hell's). It also skips the first 10 minutes' low tiers, since it starts at T100.
  - On the fit from T100 (minute 10.2) at The Siege's own share, a strong hero's hour pays 470-547 uniques, against 388-453 in The Siege. On The Siege's 0.5 that is 590-680, and on the Infernal's 0.625, 730-850.
  - It is by design the better farm once opened, as Hell is over Nightmare (the owner: "harder and pays better"). Its runs are shorter: a strong hero's 7-23 minutes.

### Tools of the Trade's currency (HOR-8111)

**The assumption:** a crafted item takes about what an elite chase unique takes in the working rules, 5-10 Hell runs (2.5-5 hours of play). A good item, every line wanted, 2 unique and 4 yellow, takes about an hour of the mode. A perfect one, 6 unique lines, takes an evening, 2-3 hours, and is gated harder by its handicaps than by its currency. Every run ends in a crafted item, whatever its currency, so the currency is what buys a better one.

| | Charged Essence of Hatred (reroll the three cards) | Festering Essence of Destruction (raise a card a tier) |
| --- | --- | --- |
| Cost | 1 a reroll | 1 white to blue, 2 blue to yellow, 3 yellow to unique |
| A wave's drop | wave number × 1.5% (wave 7: 10.5%) | wave number × 2.5% (wave 7: 17.5%) |
| The Smith's | 1 in 4 | 1 always |
| A full run (7 waves and the Smith) | about 0.67 | about 1.7 |
| Griswold and Hephasto (a handicap's) | 1 each | 1 each |

- **The upgrade grows by tier** (1, 2, 3), as Path of Exile's and Diablo IV's upgrade costs do. A flat 1 a step made a perfect item 6-12 essences, 4-7 runs.
- **Magic Find raises the cards' tier** (the design), never these drops: the tier is where Magic Find counts.
- **What an item takes.** A Monte Carlo of a player's picks (`craft.py` in the session's scratch, not committed): a third of the lines on offer wanted, the best wanted card taken, a reroll when none is wanted, then upgrades to the goal. The tier odds at 0% Magic Find are the design's 50/30/15/5. At 200% and 400% the curve is the draft's own placeholder: 15/33/35/17 and 11/30/38/20.

  | Goal | Magic Find | Rerolls | Upgrade essences | Runs | Hours (9.5 min a run) |
  | --- | --: | --: | --: | --: | --: |
  | Good: 2 unique, 4 yellow | 0% | 2.7 | 16.9 | 10 | 1.6 |
  | Good | 200% | 2.5 | 9.9 | 6 | 0.9 |
  | Good | 400% | 2.6 | 8.6 | 5 | 0.8 |
  | Great: 3 unique, 3 yellow | 0% | 2.6 | 19.6 | 12 | 1.8 |
  | Great | 400% | 2.6 | 10.9 | 6 | 1.0 |
  | Perfect: 6 unique | 0% | 2.6 | 28.0 | 16 | 2.6 |
  | Perfect | 200% | 2.6 | 19.1 | 11 | 1.8 |
  | Perfect | 400% | 2.6 | 17.5 | 10 | 1.6 |

  The Festering Essence binds (a run pays its 1.7); the Charged Essence's 0.67 is about 2.5 times what a craft spends, so a player can reroll freely to hunt one line.
- **A death** loses the item and the essences spent in the run (the design); those picked up are kept. A perfect item's six unique handicaps make its Smith the hardest fight of the three modes. A third of those attempts failing would make a perfect item about an evening and a half.
- **Larzuk's Essence:** the Smith's at 25% and each wave's at 3%, so about 0.46 a run and 3 an hour, beside the Pit's.
- **Finishing at the Forge:** a crafted item tempered to its cap and Hellforged costs about 32 Burning Essences, about 15 minutes of a strong hero's push and an hour of a mid hero's. That is the craft's tie to the Pit.

### Where one mode would make another optional, and the fix

| What | The risk, measured | The fix proposed |
| --- | --- | --- |
| Gold | The Pit's full clear (decided pick 1) pays 0.9-7.8 M an hour, The Siege 1.2-8.2 M: gold gives no reason to farm The Siege | The Pit's chest pays a quarter of the clear's gold (the owner's word needed) |
| Items | Today's boss items alone (2 a clear) are 2-4% of The Siege's uniques: the Pit's reward would feel like nothing | 2 picks + 1 every 100 tiers: 5-13% of The Siege's uniques an hour, more a clear the deeper |
| The Siege's farm | On Terror's share (0.4) The Siege pays 0.77-1.2 of today's Terror hour: some heroes' farm gets worse | The Siege's elite share 0.5 (0.96-1.48 of today's) |
| Keys | A fast low Pit tier pays keys as fast as The Siege (both today's chance) | The Pit's holders at half today's chance; The Siege's acts picked by key |
| Burning Essences | None: the Pit is their only source. A strong kit fills in about 3 hours; past it the push pays depth, new gear's tempers and crafted items' | Keep today's count; crafting keeps the demand |
| Larzuk's Essence | Moved to Tools of the Trade (unlocked at Pit 100), a hero below T100 has no socket | It stays on the Pit's boss as today; Tools of the Trade adds its own |
| The Siege against the Infernal Siege | The Infernal pays about 1.5 times as much an hour for a strong hero, so The Siege is only the way in | By design: Hell over Nightmare. The Siege stays the levelling and key farm for heroes below its 25 minutes |
| A hero who neither dies nor keeps up | The mid Barbarian stands at T700 with 0 deaths, killing 67 a minute: The Siege never ends | The gate falls: 60 s at the field's cap ends the run alive |
| Tools of the Trade against The Siege | The Siege's 450-700 uniques an hour hold every chase unique; a crafted item must beat them to be wanted | Its lines' tiers reach each line's group maximum (a whole affix group's span, unique lines' too), and the Forge's tempers stack on them: no dropped item holds six such lines |

## For the owner

1. **The Pit's gold:** a quarter of today's clear's gold, not the whole (changes the decided pick 1). The lead's pick: a quarter.
2. **The Pit's keys at half today's chance**, so The Siege is their farm. The lead's pick: yes.
3. **Larzuk's Essence stays on the Pit's boss** as today, with Tools of the Trade's own beside it. The lead's pick: yes.
4. **The Siege's curve:** the fit above in place of the design's example. The lead's pick: the fit.
5. **The gate falls** (the field at its cap for 60 s ends a Siege run alive). The lead's pick: yes.
6. **Tools of the Trade's costs** 1/2/3 a tier step, and its drop rates as above. The lead's pick: yes, measured again once the mode plays.

## The full tables

Every cell played. The main set has 3 seeds (Acts I, III, V). The extra set has 2 (Acts I, III): mid at T10, T500 and T700, strong and temper2 at T10 and T50, strong at T1400 and temper2 at T2000. A clear's and an hour's numbers are means over its seeds. Deaths a minute counts 99 Resurrects' deaths over the minutes played. "Boss items" are his 2, fewer where a seed lost the tier.

#### A clear, by class, kit and tier

| Class | Kit | Tier | Cleared | Clear | Deaths/min | Kills/min | Items | Magic / rare / set / unique / runeword | Boss items | Burning | Larzuk's | Keys | Gold |
| --- | --- | --: | --: | --: | --: | --: | --: | --- | --: | --: | --: | --: | --: |
| Barbarian | mid | 10 | 2/2 | 3:52 | 0.00 | 1,049 | 122 | 101 / 8 / 3.0 / 10.0 / 0.0 | 2.0 | 1.5 | 0.00 | 0.0 | 79k |
| Barbarian | mid | 50 | 3/3 | 4:43 | 0.00 | 1,041 | 146 | 110 / 18 / 6.0 / 9.3 / 2.7 | 2.0 | 3.0 | 0.00 | 0.0 | 124k |
| Barbarian | mid | 100 | 3/3 | 9:26 | 0.00 | 571 | 188 | 136 / 24 / 7.0 / 16.0 / 5.3 | 2.0 | 4.3 | 0.33 | 0.0 | 141k |
| Barbarian | mid | 150 | 0/3 | – | 0.00 | 448 | 192 | 148 / 23 / 6.0 / 12.3 / 3.0 | 0.0 | 0.7 | 0.00 | 0.0 | 122k |
| Barbarian | mid | 200 | 0/3 | – | 0.00 | 404 | 225 | 169 / 25 / 9.0 / 19.0 / 2.7 | 0.0 | 0.0 | 0.00 | 0.3 | 135k |
| Barbarian | mid | 300 | 0/3 | – | 0.00 | 149 | 75 | 56 / 9 / 2.0 / 7.0 / 1.3 | 0.0 | 0.0 | 0.00 | 0.0 | 48k |
| Barbarian | mid | 500 | 0/2 | – | 0.00 | 113 | 92 | 70 / 10 / 3.0 / 7.0 / 2.0 | 0.0 | 0.0 | 0.00 | 0.5 | 53k |
| Barbarian | mid | 700 | 0/2 | – | 0.00 | 67 | 28 | 24 / 2 / 0.5 / 2.5 / 0.0 | 0.0 | 0.0 | 0.00 | 0.0 | 22k |
| Barbarian | strong | 10 | 2/2 | 2:19 | 0.00 | 1,704 | 143 | 125 / 8 / 2.0 / 7.0 / 1.0 | 2.0 | 2.0 | 0.00 | 0.0 | 110k |
| Barbarian | strong | 50 | 2/2 | 2:07 | 0.00 | 2,265 | 186 | 155 / 12 / 3.5 / 13.0 / 2.0 | 2.0 | 2.5 | 0.50 | 0.0 | 178k |
| Barbarian | strong | 100 | 3/3 | 2:32 | 0.00 | 2,008 | 239 | 196 / 18 / 7.3 / 14.7 / 3.3 | 2.0 | 4.7 | 0.33 | 1.0 | 217k |
| Barbarian | strong | 300 | 3/3 | 2:47 | 0.00 | 2,073 | 427 | 319 / 49 / 16.3 / 36.7 / 6.0 | 2.0 | 9.3 | 0.00 | 0.3 | 425k |
| Barbarian | strong | 500 | 2/3 | 5:50 | 0.00 | 1,107 | 496 | 376 / 51 / 14.3 / 45.0 / 8.7 | 1.3 | 9.3 | 0.33 | 1.0 | 606k |
| Barbarian | strong | 700 | 2/3 | 4:33 | 0.05 | 1,572 | 510 | 393 / 57 / 10.3 / 40.7 / 9.7 | 1.3 | 11.3 | 0.67 | 1.0 | 891k |
| Barbarian | strong | 1000 | 1/3 | 8:40 | 0.00 | 554 | 319 | 245 / 32 / 10.3 / 26.3 / 4.3 | 0.7 | 7.7 | 0.00 | 1.0 | 609k |
| Barbarian | strong | 1400 | 1/2 | 7:45 | 0.06 | 911 | 453 | 346 / 46 / 10.0 / 43.5 / 7.5 | 1.0 | 15.5 | 0.00 | 0.5 | 1,205k |
| Barbarian | temper2 | 10 | 2/2 | 2:36 | 0.00 | 1,576 | 174 | 155 / 8 / 3.0 / 6.0 / 2.0 | 2.0 | 1.5 | 0.00 | 0.5 | 114k |
| Barbarian | temper2 | 50 | 2/2 | 2:07 | 0.00 | 2,343 | 219 | 180 / 17 / 9.0 / 12.5 / 1.0 | 2.0 | 2.5 | 0.00 | 0.0 | 188k |
| Barbarian | temper2 | 100 | 3/3 | 2:14 | 0.00 | 2,420 | 276 | 226 / 22 / 8.3 / 16.7 / 2.3 | 2.0 | 4.3 | 0.33 | 0.7 | 222k |
| Barbarian | temper2 | 300 | 3/3 | 2:26 | 0.00 | 2,533 | 445 | 346 / 45 / 12.7 / 32.3 / 9.0 | 2.0 | 8.3 | 0.33 | 0.7 | 418k |
| Barbarian | temper2 | 700 | 3/3 | 3:12 | 0.00 | 2,283 | 579 | 443 / 58 / 16.3 / 50.7 / 11.0 | 2.0 | 16.7 | 0.67 | 0.7 | 927k |
| Barbarian | temper2 | 1000 | 3/3 | 5:07 | 0.07 | 2,335 | 705 | 540 / 68 / 22.3 / 62.7 / 12.7 | 2.0 | 24.3 | 0.67 | 0.7 | 1,415k |
| Barbarian | temper2 | 1400 | 3/3 | 4:53 | 0.14 | 2,982 | 804 | 627 / 77 / 21.0 / 66.3 / 12.3 | 2.0 | 31.7 | 0.33 | 0.7 | 2,123k |
| Barbarian | temper2 | 2000 | 2/2 | 7:08 | 0.14 | 2,468 | 1006 | 786 / 93 / 31.0 / 78.5 / 18.5 | 2.0 | 43.0 | 0.00 | 0.5 | 3,596k |
| Necromancer | mid | 10 | 2/2 | 2:17 | 0.00 | 1,685 | 44 | 30 / 5 / 1.0 / 7.0 / 1.5 | 2.0 | 1.5 | 1.00 | 0.0 | 57k |
| Necromancer | mid | 50 | 3/3 | 4:06 | 0.00 | 1,115 | 77 | 53 / 9 / 4.0 / 10.0 / 2.0 | 2.0 | 3.0 | 0.67 | 0.0 | 93k |
| Necromancer | mid | 100 | 3/3 | 7:25 | 0.05 | 749 | 131 | 90 / 18 / 6.3 / 15.7 / 2.0 | 2.0 | 3.7 | 0.33 | 0.3 | 129k |
| Necromancer | mid | 150 | 1/3 | 9:52 | 0.00 | 611 | 170 | 118 / 20 / 8.7 / 20.7 / 2.7 | 0.7 | 1.7 | 0.00 | 0.0 | 108k |
| Necromancer | mid | 200 | 1/3 | 9:25 | 0.17 | 596 | 191 | 127 / 23 / 15.0 / 21.3 / 5.3 | 0.7 | 1.7 | 0.33 | 0.3 | 90k |
| Necromancer | mid | 300 | 0/3 | – | 0.20 | 389 | 188 | 131 / 29 / 8.0 / 16.7 / 3.7 | 0.0 | 1.3 | 0.00 | 0.3 | 83k |
| Necromancer | mid | 500 | 0/2 | – | 0.00 | 398 | 224 | 144 / 28 / 8.5 / 37.5 / 5.0 | 0.0 | 0.0 | 0.00 | 0.5 | 79k |
| Necromancer | mid | 700 | 0/2 | – | 0.05 | 304 | 196 | 132 / 28 / 9.5 / 22.0 / 4.0 | 0.0 | 0.0 | 0.00 | 0.5 | 110k |
| Necromancer | strong | 10 | 2/2 | 1:53 | 0.00 | 2,024 | 41 | 24 / 8 / 3.5 / 5.5 / 0.5 | 2.0 | 1.5 | 1.00 | 0.0 | 72k |
| Necromancer | strong | 50 | 2/2 | 1:57 | 0.00 | 2,435 | 70 | 44 / 10 / 3.5 / 10.5 / 1.5 | 2.0 | 2.5 | 1.00 | 0.0 | 101k |
| Necromancer | strong | 100 | 3/3 | 2:07 | 0.00 | 2,452 | 88 | 59 / 11 / 3.0 / 13.0 / 2.7 | 2.0 | 3.7 | 0.00 | 0.0 | 112k |
| Necromancer | strong | 300 | 3/3 | 5:42 | 0.11 | 1,253 | 300 | 189 / 46 / 14.0 / 42.0 / 9.0 | 2.0 | 8.3 | 0.33 | 0.3 | 242k |
| Necromancer | strong | 500 | 1/3 | 9:19 | 1.71 | 804 | 385 | 250 / 60 / 17.7 / 45.7 / 11.7 | 0.7 | 4.0 | 0.33 | 0.7 | 219k |
| Necromancer | strong | 700 | 0/3 | – | 0.27 | 564 | 313 | 208 / 40 / 17.0 / 39.0 / 8.7 | 0.0 | 0.0 | 0.00 | 1.0 | 225k |
| Necromancer | strong | 1000 | 0/3 | – | 0.87 | 489 | 270 | 183 / 31 / 13.3 / 34.3 / 8.3 | 0.0 | 0.7 | 0.00 | 0.7 | 189k |
| Necromancer | strong | 1400 | 0/2 | – | 0.05 | 511 | 300 | 208 / 34 / 10.5 / 38.5 / 9.0 | 0.0 | 1.0 | 0.00 | 0.5 | 206k |
| Necromancer | temper2 | 10 | 2/2 | 1:53 | 0.00 | 2,043 | 41 | 24 / 8 / 1.5 / 5.5 / 1.0 | 2.0 | 1.5 | 0.00 | 0.5 | 89k |
| Necromancer | temper2 | 50 | 2/2 | 1:58 | 0.00 | 2,401 | 56 | 34 / 10 / 5.0 / 6.0 / 1.5 | 2.0 | 3.0 | 0.50 | 0.5 | 118k |
| Necromancer | temper2 | 100 | 3/3 | 2:01 | 0.00 | 2,539 | 78 | 49 / 10 / 4.3 / 13.0 / 1.3 | 2.0 | 3.3 | 0.67 | 0.3 | 121k |
| Necromancer | temper2 | 300 | 3/3 | 4:21 | 0.00 | 1,632 | 264 | 169 / 37 / 16.7 / 33.7 / 7.0 | 2.0 | 9.3 | 0.67 | 1.3 | 228k |
| Necromancer | temper2 | 700 | 0/3 | – | 0.40 | 790 | 382 | 248 / 62 / 19.7 / 41.7 / 10.0 | 0.0 | 0.7 | 0.00 | 0.7 | 149k |
| Necromancer | temper2 | 1000 | 0/3 | – | 1.43 | 698 | 358 | 232 / 51 / 17.7 / 46.3 / 10.3 | 0.0 | 1.0 | 0.00 | 0.7 | 220k |
| Necromancer | temper2 | 1400 | 0/3 | – | 2.90 | 649 | 339 | 220 / 47 / 18.3 / 46.0 / 8.0 | 0.0 | 0.3 | 0.00 | 1.0 | 244k |
| Necromancer | temper2 | 2000 | 0/2 | – | 0.15 | 503 | 315 | 218 / 43 / 14.0 / 33.5 / 6.5 | 0.0 | 0.5 | 0.00 | 0.5 | 367k |
| Sorceress | mid | 10 | 2/2 | 2:08 | 0.00 | 1,775 | 43 | 30 / 5 / 2.0 / 6.5 / 0.0 | 2.0 | 1.5 | 0.00 | 1.0 | 60k |
| Sorceress | mid | 50 | 3/3 | 3:06 | 0.00 | 1,541 | 74 | 50 / 11 / 3.3 / 8.7 / 1.0 | 2.0 | 3.0 | 0.67 | 0.0 | 94k |
| Sorceress | mid | 100 | 3/3 | 4:59 | 0.00 | 1,144 | 115 | 74 / 21 / 6.3 / 12.7 / 2.0 | 2.0 | 3.3 | 0.00 | 0.0 | 120k |
| Sorceress | mid | 150 | 3/3 | 6:59 | 0.09 | 878 | 171 | 112 / 24 / 12.0 / 18.0 / 4.7 | 2.0 | 5.0 | 0.33 | 0.0 | 153k |
| Sorceress | mid | 200 | 1/3 | 7:28 | 0.33 | 694 | 221 | 145 / 35 / 9.7 / 24.7 / 7.0 | 0.7 | 1.7 | 0.33 | 1.0 | 151k |
| Sorceress | mid | 300 | 0/3 | – | 0.30 | 528 | 226 | 155 / 27 / 11.0 / 27.3 / 5.3 | 0.0 | 1.0 | 0.00 | 0.7 | 109k |
| Sorceress | mid | 500 | 0/2 | – | 0.30 | 383 | 168 | 108 / 24 / 7.0 / 20.5 / 8.0 | 0.0 | 0.5 | 0.00 | 0.5 | 96k |
| Sorceress | mid | 700 | 0/2 | – | 1.15 | 259 | 90 | 56 / 15 / 4.5 / 12.0 / 2.5 | 0.0 | 0.0 | 0.00 | 0.0 | 55k |
| Sorceress | strong | 10 | 2/2 | 2:06 | 0.00 | 1,796 | 46 | 32 / 6 / 2.5 / 6.0 / 0.0 | 2.0 | 1.5 | 0.50 | 0.0 | 75k |
| Sorceress | strong | 50 | 2/2 | 2:17 | 0.00 | 2,038 | 68 | 48 / 6 / 4.0 / 9.0 / 0.5 | 2.0 | 3.0 | 0.00 | 0.5 | 106k |
| Sorceress | strong | 100 | 3/3 | 2:28 | 0.00 | 1,999 | 111 | 73 / 18 / 4.7 / 14.3 / 0.7 | 2.0 | 3.3 | 0.67 | 0.0 | 113k |
| Sorceress | strong | 300 | 3/3 | 3:49 | 0.00 | 1,906 | 260 | 177 / 34 / 12.0 / 27.3 / 8.7 | 2.0 | 8.0 | 1.00 | 1.3 | 206k |
| Sorceress | strong | 500 | 3/3 | 5:36 | 0.00 | 1,584 | 370 | 250 / 48 / 16.0 / 46.3 / 9.7 | 2.0 | 12.3 | 0.67 | 1.7 | 317k |
| Sorceress | strong | 700 | 3/3 | 9:25 | 0.12 | 1,214 | 449 | 294 / 69 / 19.7 / 54.7 / 12.3 | 2.0 | 16.7 | 0.67 | 1.0 | 478k |
| Sorceress | strong | 1000 | 0/3 | – | 1.50 | 1,050 | 474 | 317 / 70 / 23.7 / 52.0 / 11.7 | 0.0 | 0.7 | 0.00 | 1.3 | 481k |
| Sorceress | strong | 1400 | 0/2 | – | 1.60 | 862 | 466 | 314 / 62 / 15.5 / 53.5 / 20.5 | 0.0 | 1.5 | 0.00 | 0.5 | 698k |
| Sorceress | temper2 | 10 | 2/2 | 2:02 | 0.00 | 1,848 | 49 | 28 / 10 / 3.0 / 7.0 / 0.5 | 2.0 | 2.5 | 0.00 | 0.5 | 84k |
| Sorceress | temper2 | 50 | 2/2 | 2:08 | 0.00 | 2,175 | 76 | 54 / 8 / 5.0 / 7.5 / 2.5 | 2.0 | 2.5 | 1.00 | 0.0 | 115k |
| Sorceress | temper2 | 100 | 3/3 | 2:20 | 0.00 | 2,163 | 95 | 62 / 17 / 4.0 / 9.7 / 2.7 | 2.0 | 4.0 | 0.33 | 0.7 | 128k |
| Sorceress | temper2 | 300 | 3/3 | 3:08 | 0.00 | 2,176 | 252 | 168 / 36 / 12.0 / 28.3 / 8.0 | 2.0 | 7.7 | 0.33 | 0.7 | 218k |
| Sorceress | temper2 | 700 | 3/3 | 5:16 | 0.13 | 1,905 | 377 | 243 / 52 / 22.3 / 47.7 / 12.0 | 2.0 | 16.7 | 0.00 | 0.7 | 444k |
| Sorceress | temper2 | 1000 | 3/3 | 7:43 | 0.17 | 1,573 | 475 | 314 / 64 / 21.3 / 61.7 / 14.0 | 2.0 | 22.0 | 0.67 | 0.7 | 673k |
| Sorceress | temper2 | 1400 | 1/3 | 8:55 | 1.18 | 1,430 | 561 | 360 / 86 / 30.0 / 69.3 / 15.7 | 0.7 | 10.3 | 0.00 | 0.7 | 615k |
| Sorceress | temper2 | 2000 | 0/2 | – | 2.25 | 1,189 | 596 | 384 / 82 / 28.5 / 80.0 / 22.0 | 0.0 | 2.0 | 0.00 | 1.0 | 960k |

#### An hour, by class, kit and tier

Each tier replayed for an hour: a clear's mean pay (lost seeds too, at their 10:00 and what they dropped) times the clears an hour, each clear its mean time plus 30 s between tiers.

| Class | Kit | Tier | Clears/h | Items/h | Uniques/h | Sets/h | Runewords/h | Burning/h | Larzuk's/h | Keys/h | Gold/h |
| --- | --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Barbarian | mid | 10 | 13.7 | 1,680 | 137 | 41 | 0.0 | 21 | 0.0 | 0.0 | 1.1M |
| Barbarian | mid | 50 | 11.4 | 1,663 | 106 | 68 | 30.4 | 34 | 0.0 | 0.0 | 1.4M |
| Barbarian | mid | 100 | 6.0 | 1,134 | 97 | 42 | 32.2 | 26 | 2.0 | 0.0 | 0.9M |
| Barbarian | mid | 150 | 5.7 | 1,099 | 70 | 34 | 17.1 | 4 | 0.0 | 0.0 | 0.7M |
| Barbarian | mid | 200 | 5.7 | 1,286 | 109 | 51 | 15.2 | 0 | 0.0 | 1.9 | 0.8M |
| Barbarian | mid | 300 | 5.7 | 429 | 40 | 11 | 7.6 | 0 | 0.0 | 0.0 | 0.3M |
| Barbarian | mid | 500 | 5.7 | 526 | 40 | 17 | 11.4 | 0 | 0.0 | 2.9 | 0.3M |
| Barbarian | mid | 700 | 5.7 | 163 | 14 | 3 | 0.0 | 0 | 0.0 | 0.0 | 0.1M |
| Barbarian | strong | 10 | 21.2 | 3,037 | 149 | 42 | 21.2 | 42 | 0.0 | 0.0 | 2.3M |
| Barbarian | strong | 50 | 22.9 | 4,251 | 297 | 80 | 45.7 | 57 | 11.4 | 0.0 | 4.1M |
| Barbarian | strong | 100 | 19.1 | 4,567 | 280 | 140 | 63.6 | 89 | 6.4 | 19.1 | 4.1M |
| Barbarian | strong | 300 | 15.0 | 6,392 | 548 | 244 | 89.8 | 140 | 0.0 | 5.0 | 6.4M |
| Barbarian | strong | 500 | 7.8 | 3,848 | 349 | 111 | 67.3 | 72 | 2.6 | 7.8 | 4.7M |
| Barbarian | strong | 700 | 8.7 | 4,459 | 355 | 90 | 84.5 | 99 | 5.8 | 8.7 | 7.8M |
| Barbarian | strong | 1000 | 6.0 | 1,901 | 157 | 62 | 25.9 | 46 | 0.0 | 6.0 | 3.6M |
| Barbarian | strong | 1400 | 6.4 | 2,899 | 278 | 64 | 48.0 | 99 | 0.0 | 3.2 | 7.7M |
| Barbarian | temper2 | 10 | 19.3 | 3,368 | 116 | 58 | 38.6 | 29 | 0.0 | 9.7 | 2.2M |
| Barbarian | temper2 | 50 | 22.9 | 5,022 | 287 | 206 | 22.9 | 57 | 0.0 | 0.0 | 4.3M |
| Barbarian | temper2 | 100 | 22.1 | 6,088 | 368 | 184 | 51.5 | 96 | 7.4 | 14.7 | 4.9M |
| Barbarian | temper2 | 300 | 18.0 | 7,997 | 581 | 228 | 161.7 | 150 | 6.0 | 12.0 | 7.5M |
| Barbarian | temper2 | 700 | 12.3 | 7,142 | 625 | 201 | 135.6 | 205 | 8.2 | 8.2 | 11.4M |
| Barbarian | temper2 | 1000 | 10.7 | 7,580 | 673 | 240 | 136.1 | 261 | 7.2 | 7.2 | 15.2M |
| Barbarian | temper2 | 1400 | 11.4 | 9,185 | 758 | 240 | 141.0 | 362 | 3.8 | 7.6 | 24.3M |
| Barbarian | temper2 | 2000 | 7.9 | 7,903 | 616 | 243 | 145.3 | 338 | 0.0 | 3.9 | 28.2M |
| Necromancer | mid | 10 | 21.5 | 946 | 150 | 21 | 32.2 | 32 | 21.5 | 0.0 | 1.2M |
| Necromancer | mid | 50 | 12.4 | 958 | 124 | 50 | 24.8 | 37 | 8.3 | 0.0 | 1.1M |
| Necromancer | mid | 100 | 7.7 | 1,008 | 120 | 49 | 15.4 | 28 | 2.6 | 2.6 | 1.0M |
| Necromancer | mid | 150 | 5.7 | 974 | 119 | 50 | 15.3 | 10 | 0.0 | 0.0 | 0.6M |
| Necromancer | mid | 200 | 5.8 | 1,114 | 124 | 87 | 31.1 | 10 | 1.9 | 1.9 | 0.5M |
| Necromancer | mid | 300 | 5.7 | 1,076 | 95 | 46 | 21.0 | 8 | 0.0 | 1.9 | 0.5M |
| Necromancer | mid | 500 | 5.7 | 1,280 | 214 | 49 | 28.6 | 0 | 0.0 | 2.9 | 0.5M |
| Necromancer | mid | 700 | 5.7 | 1,117 | 126 | 54 | 22.9 | 0 | 0.0 | 2.9 | 0.6M |
| Necromancer | strong | 10 | 25.2 | 1,032 | 138 | 88 | 12.6 | 38 | 25.2 | 0.0 | 1.8M |
| Necromancer | strong | 50 | 24.4 | 1,708 | 256 | 85 | 36.6 | 61 | 24.4 | 0.0 | 2.5M |
| Necromancer | strong | 100 | 23.0 | 2,022 | 299 | 69 | 61.3 | 84 | 0.0 | 0.0 | 2.6M |
| Necromancer | strong | 300 | 9.2 | 2,774 | 388 | 129 | 83.2 | 77 | 3.1 | 3.1 | 2.2M |
| Necromancer | strong | 500 | 5.8 | 2,247 | 267 | 103 | 68.1 | 23 | 1.9 | 3.9 | 1.3M |
| Necromancer | strong | 700 | 5.7 | 1,787 | 223 | 97 | 49.5 | 0 | 0.0 | 5.7 | 1.3M |
| Necromancer | strong | 1000 | 5.7 | 1,543 | 196 | 76 | 47.6 | 4 | 0.0 | 3.8 | 1.1M |
| Necromancer | strong | 1400 | 5.7 | 1,714 | 220 | 60 | 51.4 | 6 | 0.0 | 2.9 | 1.2M |
| Necromancer | temper2 | 10 | 25.2 | 1,032 | 138 | 38 | 25.2 | 38 | 0.0 | 12.6 | 2.2M |
| Necromancer | temper2 | 50 | 24.3 | 1,362 | 146 | 122 | 36.5 | 73 | 12.2 | 12.2 | 2.9M |
| Necromancer | temper2 | 100 | 23.8 | 1,856 | 309 | 103 | 31.7 | 79 | 15.9 | 7.9 | 2.9M |
| Necromancer | temper2 | 300 | 12.4 | 3,277 | 418 | 207 | 87.0 | 116 | 8.3 | 16.6 | 2.8M |
| Necromancer | temper2 | 700 | 5.7 | 2,181 | 238 | 112 | 57.1 | 4 | 0.0 | 3.8 | 0.9M |
| Necromancer | temper2 | 1000 | 5.7 | 2,046 | 265 | 101 | 59.0 | 6 | 0.0 | 3.8 | 1.3M |
| Necromancer | temper2 | 1400 | 5.7 | 1,937 | 263 | 105 | 45.7 | 2 | 0.0 | 5.7 | 1.4M |
| Necromancer | temper2 | 2000 | 5.7 | 1,800 | 191 | 80 | 37.1 | 3 | 0.0 | 2.9 | 2.1M |
| Sorceress | mid | 10 | 22.7 | 977 | 148 | 45 | 0.0 | 34 | 0.0 | 22.7 | 1.4M |
| Sorceress | mid | 50 | 16.8 | 1,241 | 146 | 56 | 16.8 | 51 | 11.2 | 0.0 | 1.6M |
| Sorceress | mid | 100 | 11.5 | 1,331 | 146 | 73 | 23.1 | 38 | 0.0 | 0.0 | 1.4M |
| Sorceress | mid | 150 | 7.9 | 1,355 | 143 | 95 | 37.1 | 40 | 2.6 | 0.0 | 1.2M |
| Sorceress | mid | 200 | 6.2 | 1,375 | 153 | 60 | 43.5 | 10 | 2.1 | 6.2 | 0.9M |
| Sorceress | mid | 300 | 5.7 | 1,291 | 156 | 63 | 30.5 | 6 | 0.0 | 3.8 | 0.6M |
| Sorceress | mid | 500 | 5.7 | 963 | 117 | 40 | 45.7 | 3 | 0.0 | 2.9 | 0.5M |
| Sorceress | mid | 700 | 5.7 | 517 | 69 | 26 | 14.3 | 0 | 0.0 | 0.0 | 0.3M |
| Sorceress | strong | 10 | 23.1 | 1,073 | 138 | 58 | 0.0 | 35 | 11.5 | 0.0 | 1.7M |
| Sorceress | strong | 50 | 21.5 | 1,451 | 193 | 86 | 10.7 | 64 | 0.0 | 10.7 | 2.3M |
| Sorceress | strong | 100 | 19.8 | 2,200 | 284 | 92 | 13.2 | 66 | 13.2 | 0.0 | 2.2M |
| Sorceress | strong | 300 | 14.0 | 3,647 | 384 | 169 | 121.7 | 112 | 14.0 | 18.7 | 2.9M |
| Sorceress | strong | 500 | 9.9 | 3,646 | 457 | 158 | 95.3 | 122 | 6.6 | 16.4 | 3.1M |
| Sorceress | strong | 700 | 6.6 | 2,950 | 359 | 129 | 81.0 | 109 | 4.4 | 6.6 | 3.1M |
| Sorceress | strong | 1000 | 5.7 | 2,709 | 297 | 135 | 66.7 | 4 | 0.0 | 7.6 | 2.7M |
| Sorceress | strong | 1400 | 5.7 | 2,660 | 306 | 89 | 117.1 | 9 | 0.0 | 2.9 | 4.0M |
| Sorceress | temper2 | 10 | 23.7 | 1,161 | 166 | 71 | 11.8 | 59 | 0.0 | 11.8 | 2.0M |
| Sorceress | temper2 | 50 | 22.8 | 1,743 | 171 | 114 | 57.0 | 57 | 22.8 | 0.0 | 2.6M |
| Sorceress | temper2 | 100 | 21.1 | 1,997 | 204 | 84 | 56.2 | 84 | 7.0 | 14.1 | 2.7M |
| Sorceress | temper2 | 300 | 16.0 | 4,049 | 455 | 193 | 128.4 | 123 | 5.3 | 10.7 | 3.5M |
| Sorceress | temper2 | 700 | 10.4 | 3,934 | 498 | 233 | 125.3 | 174 | 0.0 | 7.0 | 4.6M |
| Sorceress | temper2 | 1000 | 7.4 | 3,492 | 454 | 157 | 103.0 | 162 | 4.9 | 4.9 | 4.9M |
| Sorceress | temper2 | 1400 | 5.9 | 3,320 | 410 | 178 | 92.7 | 61 | 0.0 | 3.9 | 3.6M |
| Sorceress | temper2 | 2000 | 5.7 | 3,409 | 457 | 163 | 125.7 | 11 | 0.0 | 5.7 | 5.5M |
