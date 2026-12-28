# The Siege against the live boards, on the Terror curve (HOR-8155), 27 Nov 2026

The owner, 26 Nov: players push the Terror tiers into the hundreds and thousands. Is The Siege too easy or too slow for them? Should The Infernal Siege start much higher than Terror 100, should the tier climb faster, and should a third, harder Siege exist? He decides; this record measures and recommends.

On 27 Nov the owner made the Terror curve the base of all three endgame modes ("TZ is the base and escaling difficulty ... reaching numbers as we have now in online live feels dumb as players are already way past tier 2000+"), then asked for "a virtual limit of T1000". So The Siege is measured on HOR-8337's final curve ([the record](2026-11-27-terror-tier-curve.md), `claude/hor-8337-tier-field` at caf8ff1e6): D2's tables' monster life up to T266, then 0.68% more a tier (`rules.ts` `TIER_LIFE_FROM`, `TIER_LIFE_STEP`), the deep heroes as worn walling about T800-T1,300 in the Pit. The Siege's tiers take that life; its field doesn't change (it keeps `waveField`, with no pace). Today's curve is kept as the reference.

Nothing of the hero's damage or defense moves with the tier (the owner's rule, 2 Nov), and nothing here changes it. Every lever below is the monsters' tier at a minute.

## In short

- **The boards (online Softcore, 27 Nov).** 2,677 players hold a tier clear. The median player is at T28, the top quarter at T100+, the top tenth at T200+ and the top 1% at T1,000+. 29 players are past T1,000, almost all Barbarians; the deepest is at T2,179. On the final curve today's T1,000 holds the monster life of T634, and T2,179 of T859.
- **1. Is The Siege's difficulty right for the boards? Yes, once its anchors follow the curve.** Its tier by minute is written in today's tiers (T500 at 20:00 ... T2,000 at 32:00), which the curve makes harder past T266. Moved to the tiers of equal life (T298 at 16:00, T438 at 20:00, T570 at 24:00, T709 at 28:00, T834 at 32:00), The Siege meets the 17 Nov fit's monster life at every minute:
  - **The deep heroes** (each class's two deepest live heroes): runs of 18-44 minutes, 31.6 in the middle, ending at T424-T1,338 (T856 in the middle), close to their Pit walls. The fit's "strong heroes 17-33 minutes", its top tail past it.
  - **Strong heroes below the tops** (the fastest at T40 and T120, Pit bests T64-T848 today): runs of 13-33 minutes, 15-18 in the middle, at T217-T956.
  - **The wall is real.** A run ends 1.5-2.5 minutes after the hero stops keeping up (the middle; 8.7 at most), where today's curve leaves her standing in an unfilled field for 6 minutes and up to 19 while the tier climbs, and the same heroes reach T1,000-T7,300.
- **2. Should The Infernal Siege start much higher? Yes, at Terror 300, not higher.** Same heroes, three starts:
  - **From T100:** runs 14 minutes in the middle, reaching T628.
  - **From T300:** runs as long (13.3 minutes in the middle), reaching deeper (T754), with as many short runs (5 of 14 under 9 minutes, against 6 from T100). The tiers it skips, T100-T300, are D2's own tables, a third of the deep heroes' walls: minutes of the run that ask nothing of a hero who has survived 25 minutes of The Siege.
  - **From T500:** 9 of 14 runs over within 9 minutes (6.8 in the middle), none deeper than from T300. The Infernal Siege starts with no boons, and at T500 most heroes fall before the first ones come.
- **3. Should the tier climb faster? No, beyond following the curve.** The faster climb measured is today's anchors left on the final curve: past 20 minutes it reaches each monster life a fifth to a quarter sooner (the mapped 28:00's at 23:00, its 32:00's at 24:20). The deep heroes' runs come 16-31 minutes (24.5 in the middle) against 18-44, but their board depth climbs past their power (T528-T2,282, standing 5 minutes after they fall behind while the tier climbs 60-120 a minute), and 2 more of 14 never open The Infernal Siege. The mapped anchors keep the decided fit's pace in monster life, and the deeper Infernal start shortens the top players' farm already. If the owner wants the top runs nearer 25 minutes, leaving the anchors as they are is that option, measured here.
- **4. A third, harder Siege? No.** The deepest live heroes wall at T600-T1,300 in both Sieges, around the curve's limit; a third Siege would start at their wall. The curve's tail goes on without a top, so depth stays open to the strongest. Revisit if Infernal runs on the shipped curve pass 30 minutes in the middle.
- **The constants, as one commit the owner can take or leave** (on this branch, after the record; it goes with HOR-8337's curve, never without it): `SIEGE_PACE.curve` to `[0, 1], [4, 20], [8, 60], [12, 150], [16, 298], [20, 438], [24, 570], [28, 709], [32, 834]`, and `SIEGE_PACE.infernalTier` 100 → 300 (with the waypoint row's "Terror 300" in every language). `infernalOpens` stays 25:00 (alive at 25:00 now means about T602, and 9 of the 14 deep heroes got there), the jumps as they are.

## The live boards (27 Nov, online Softcore)

Read from the boards' public API (`api.d2survivors.example/v1/lb`: `stats`, `tiers` and each class's `boards/tier-N` at 24 tiers from T10 to T2,100), one call a second, read only. Every row on those boards ended within the last 7 days, and their heroes are level 99 from about T20 on.

| Players with a deepest tier at or past | T25 | T50 | T100 | T200 | T300 | T500 | T700 | T1,000 | T1,500 | T2,000 |
| --- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Players (of 2,677) | 1,432 | 1,033 | 710 | 316 | 177 | 94 | 57 | 29 | 9 | 3 |
| Share | 53% | 39% | 27% | 12% | 6.6% | 3.5% | 2.1% | 1.1% | 0.3% | 0.1% |

By class (a player's best with each class; "top 100" is where the class's 100th hero stands):

| Class | Heroes | Median | Top 10% | Top 100 | Top 10 | Deepest |
| --- | --: | --: | --: | --: | --: | --: |
| Amazon | 1,208 | T15 | T120 | T130 | T428 | T1,034 |
| Assassin | 460 | T12 | T218 | T105 | T337 | T1,129 |
| Barbarian | 1,239 | T13 | T302 | T346 | T1,349 | T2,179 |
| Druid | 143 | T7 | T38 | – | T150 | T353 |
| Necromancer | 451 | T14 | T102 | T54 | T172 | T610 |
| Paladin | 360 | T9 | T103 | T28 | T187 | T640 |
| Sorceress | 448 | T13 | T107 | T31 | T289 | T1,001 |

- **How fast the deep tiers fall** (the fastest clear; the waves' floor is about 1:51): T100 1:55, T300 2:05, T500 2:15, T1,000 2:29, T1,500 2:55, T2,000 4:06, T2,179 4:35. The middle of the top 100 clears is about 3:00 from T500 to T1,000: the deep players clear in a third of the 10:00 and climb three tiers a clear (HOR-8337's record has the climb).
- **Hardcore:** the deepest is T532, with 29 players past T100 and 8 past T200. No Hardcore hero would reach The Infernal Siege's 25:00 today.
- **On the final curve** (HOR-8337's equal-life map, `rules.ts` `tierLifeD2` against `tierLifeScale`): up to T266 unchanged; today's T300 is T298, T500 T438, T800 T570, T1,000 T634, T1,300 T709, T2,000 T834, T2,179 T859. The median player and the top quarter (T28, T100) play as today.

## How it was measured

- **The heroes:** real live heroes off the online boards (`tools/harness/live-heroes.ts --pick --deep N --steps 1 --api`, which this branch points at the online boards with `D2S_LIVE_API`, one call a second with `D2S_LIVE_GAP`). No player is named.
  - **Deep:** each class's two deepest heroes (`--deep 2`), Pit bests T340-T2,179 today (T331-T859 on the final curve).
  - **Below the tops:** each class's fastest hero at T120 and at T40 (`--below 120`, `--below 40`, new). The fastest at a tier are stronger than the tier says: their Pit bests, read off their player pages, are T64-T848 (one unknown).
  - The median player (T28) isn't played: the boards show only a tier's 100 fastest, and below T100 those are deep heroes. The curve leaves T28 alone.
  - All level 99, as worn, with their mercenaries and Charsi's Resurrects.
- **The runs:** `tools/harness/siege-pay.ts --siege` in Node, from the waypoint's start, the bot on into the first red portal at every act boss, never the blue one, so a run ends at a death past her Resurrects, the gate's fall, or the harness's cap (45:00 on today's curve, 60:00 on the final one). The boons by the fixed rule (`driver.ts` `boonPick`). `--infernal` plays The Infernal Siege, opened on the save.
- **The arms**, each on the same heroes:
  - **Today:** batch/next 3c11fee66. The Siege, deep heroes 2 seeds, the two other sets 1 seed; The Infernal Siege from T100, 2 seeds.
  - **The final curve, anchors mapped:** caf8ff1e6 with `SIEGE_PACE.curve` at the equal-life tiers. The Siege on all three sets; The Infernal Siege from T100, T300 and T500 (`infernalTier`) on the deep heroes; 1 seed each.
  - **The final curve, anchors unmapped:** caf8ff1e6 as it stands. The deep heroes, 1 seed.
  - **HOR-8337's first curve** (62ba3c8f4, 1.58% a tier from T100, since retuned) was measured the same way first. With its anchors mapped (T142 ... T451) the deep heroes' runs came 18-44 minutes, 31.5 in the middle, as on the final curve: the mapping keeps the run's length whatever the step. Its numbers aren't repeated here.
- **What a run says:**
  - **Run ends:** the game's end (the gate, a death or the cap), its time and the deepest tier it reached, the board's place.
  - **Stops keeping up:** the first minute past the third whose kills, and the next minute's, fall under a 10-minute tier's (1.2 times the tier's monsters over 10, the endgame economy's overrun). The gap from there to the end is how long a hero stands without keeping up.
- **The spread is wide.** One hero's two seeds of today's Siege ended at T338 and T4,828; one Sorceress's Infernal runs lasted 5:54 from T100 and 19:24 from T300. Read each set's middle and range, not one run.
- The run data (not in the repo).

## The Siege today (reference)

| Heroes | Runs | Run ends (middle) | Deepest tier (middle) | Alive at 25:00 | Ends after she stops keeping up (middle, most) |
| --- | --: | --- | --- | --: | --- |
| Deep | 28 | 12:54-44:00 (27:18) | T239-T7,285 (T1,434) | 16 | 5.6, 18.9 min |
| Fastest at T120 | 7 | 13:24-22:48 (17:36) | T292-T1,261 (T438) | 0 | 3.0, 7.1 min |
| Fastest at T40 | 7 | 15:30-27:48 (19:00) | T279-T1,423 (T437) | 2 | 4.6, 12.4 min |
| Deep, The Infernal Siege from T100 | 28 | 3:48-44:24 (18:00) | T211-T9,999 (T1,337) | 6 | 7.7, 25.3 min |

- **Heroes go 2-5 times deeper in The Siege than in the Pit.** The boons (her main element +65-160% by her wall, 18 Nov's measure) and no affixes or 10:00. The deep heroes' Siege depths (T750-T7,300 in most runs) are far past their Pit bests (T340-T2,179).
- **Past their overrun they stand.** Today's monsters gain about 0.1-0.2% life a tier past T1,000, so a hero who no longer keeps up still kills 700-2,000 a minute, the field never fills, and the gate takes up to 19 minutes to fall while the tier climbs 4,000 tiers. Most of the depth past T1,500 comes from there. That is the "numbers that feel dumb" in The Siege, the same cause as the Pit's.

## The Siege on the final curve

### The anchors, mapped

Each anchor moves to the tier of the same monster life: at every minute The Siege's monsters have the life the 17 Nov fit gave them. Up to T266 nothing moves.

| Minute | 0 | 4 | 8 | 12 | 16 | 20 | 24 | 28 | 32 |
| --- | --: | --: | --: | --: | --: | --: | --: | --: | --: |
| Today | 1 | 20 | 60 | 150 | 300 | 500 | 800 | 1,300 | 2,000 |
| Mapped | 1 | 20 | 60 | 150 | 298 | 438 | 570 | 709 | 834 |

Past T300 the mapped curve climbs 31-35 tiers a minute (today's 50-175), and its monsters' life by the fit's factor a minute. Past 32:00 it goes on at its last stretch's ×1.04 a minute (T1,000 at 36:30, T1,300 at 43:00).

### Where the heroes land

| Heroes | Runs | Run ends (middle) | Deepest tier (middle) | Alive at 25:00 | Ends after she stops keeping up (middle, most) |
| --- | --: | --- | --- | --: | --- |
| Deep | 14 | 17:48-43:42 (31:36) | T424-T1,338 (T856) | 9 | 2.4, 8.2 min |
| Fastest at T120 | 7 | 14:48-33:24 (18:18) | T259-T956 (T370) | 1 | 2.5, 8.7 min |
| Fastest at T40 | 7 | 12:48-22:48 (15:30) | T217-T527 (T343) | 0 | 1.4, 1.7 min |

- **Runs keep the fit's lengths:** the deep heroes 31.6 minutes in the middle (27 today, inflated by standing), the others 15-18 (17-19 today).
- **Depth means power again:** the deep heroes' deepest tier sits near their Pit wall on the curve (T800-T1,300 as worn, HOR-8337's measure): the boons carry a hero about as far as the Pit's affixes and 10:00 hold her back.
- **The wall ends the run.** 21 of the 28 ended at the gate's fall a couple of minutes after the hero fell behind, 7 at a death. Today 15 of 42 died, and the rest stood in a field that never filled.
- **The Infernal Siege opens for the deep heroes,** as today: alive at 25:00 means about T602 (plus what fast acts jumped), and 9 of the 14 deep runs got there, 1 of the 14 others.
- **The classes sit closer** than on the Pit's boards: every class's deep heroes passed T830 in at least one run but the Amazons (T594 at best); the harness's Barbarian, who plays far under his live pace (18 Nov), reached T855-T1,005.

### The Infernal Siege: from T100, T300 or T500

| Start (where the curve stands) | Runs | Run ends (middle) | Deepest tier (middle) | Over within 9 minutes | Alive at 25:00 |
| --- | --: | --- | --- | --: | --: |
| T100 (10:14) | 14 | 4:18-29:42 (14:00) | T232-T1,149 (T628) | 6 | 2 |
| T300 (16:04) | 14 | 2:06-27:12 (13:18) | T367-T1,316 (T754) | 5 | 1 |
| T500 (22:01) | 14 | 1:06-18:48 (6:48) | T538-T1,192 (T732) | 9 | 0 |

- **From T300 a run lasts as long as from T100 and goes deeper.** Of the 9 deep heroes who opened it in The Siege, the middle run was 14.2 minutes from T300 and 15.0 from T100, its deepest T788 against T714. The 6 minutes it skips are D2's own tables (T100-T300), where a hero strong enough to survive 25 minutes of The Siege meets nothing.
- **From T500 most runs end before they begin:** the run starts with no boons, and 9 of 14 heroes fell to the gate in 1-9 minutes (run level 3-14 at the end). No hero went deeper for it.
- **It stays the decided "harder at every same minute, and pays better":** from T300 the run stands 16 minutes ahead of The Siege on the same curve, with 1.25 times its items and 1.5 times its keys.

### A faster climb: today's anchors on the final curve

| Pace on the final curve (deep heroes) | Run ends (middle) | Deepest tier (middle) | Ends after she stops keeping up (middle, most) | Alive at 25:00 |
| --- | --- | --- | --- | --: |
| Mapped (recommended) | 17:48-43:42 (31:36) | T424-T1,338 (T856) | 2.4, 8.2 min | 9 of 14 |
| Today's anchors, unmapped | 16:30-30:30 (24:30) | T528-T2,282 (T1,166) | 4.8, 8.6 min | 7 of 14 |

- Up to 20:00 the two are nearly the same (T500 against T438); past it today's anchors climb 60-175 tiers a minute into tiers whose life the curve has raised (×4.7 the tables at T800, ×55 at T1,300).
- **The deep runs come 7 minutes shorter** in the middle and never pass 31 minutes. Runs that end before 20 minutes, the strong heroes below the tops, barely move.
- **But the board's depth runs past the hero's power:** a hero falls behind about T700 in the middle and the gate falls 5 minutes later at T1,166, the tier climbing 100 a minute meanwhile. The Siege's T2,282 would sit beside a Pit whose tops wall at T1,000-T1,300: the "numbers that feel dumb" again.
- **The Infernal Siege opens for 2 fewer** of the 14 deep heroes, and its own runs (not played unmapped) would shorten the same way.

## The questions, answered

1. **The Siege's difficulty is right for where players are, once its anchors follow the curve.** The deep tops' runs last about 30 minutes and end near their power (T700-T1,300), the strong heroes below them run 15-18 minutes, and The Siege's board depth means power, not standing. Today it doesn't: the same heroes reach T1,000-T7,300 by standing in a field that never fills.
2. **The Infernal Siege starts at Terror 300.** Its runs keep their length and go deeper, and its first 6 minutes no longer pass in D2's own tables' tiers. Higher fails: from T500 most runs end in minutes, with no boons yet.
3. **No faster climb beyond following the curve.** Leaving today's anchors on the curve is the faster climb measured: 7 minutes off the top runs, at the cost of board depth that outruns power and fewer heroes opening The Infernal Siege. It is the owner's alternative if he wants the top runs near 25 minutes.
4. **No third Siege.** The deepest heroes wall around T700-T1,300 in both Sieges, at the curve's limit; a third would start at their wall. Revisit if The Infernal Siege's runs on the shipped curve pass 30 minutes in the middle.

## What changes, and what doesn't

- **The commit** (after the record): `src/game/siege/pace.ts` `SIEGE_PACE.curve` mapped as above and `infernalTier` 300; the waypoint's row ("Your level-98 Sorceress · Terror 300", its hover "The Siege from Terror 300, harder at every minute", in Korean and both Chinese); `tests/siegePace.test.ts` holds each anchor to the fit's monster life on `rules.ts`'s curve; [progression.md](../reference/progression.md#the-siege), [camp.md](../reference/camp.md) and [debug.md](../reference/debug.md) say the new numbers. The wiki's tier-by-minute table, The Infernal Siege's lines and the server's Siege check read `SIEGE_PACE` and follow.
- **It belongs with HOR-8337's curve,** in the same release, and is wrong without it (T438 at 20:00 on today's life is a gentler Siege than the fit).
- **Unchanged:** The Infernal Siege's opening (alive at 25:00), the fast-act jumps (+2 minutes under 1:55, +1 under 2:05), the gate (60 s of a full field), the drops and The Infernal Siege's bonus.
- **Not "balance": true** in any changelog: the owner decides with HOR-8337's release.

## The saved Siege records under the new curve

The owner hasn't decided whether a save's Siege records (`Save.siege`: each class's best run, "Terror 87 · 52:10", and The Infernal Siege opened) move to the new tiers, as the Terror tiers' do with the board reset.

- **Live saves hold none.** The Siege isn't on main (no `src/game/siege/`, no `Save.siege`): the release that ships the endgame meets no Siege record to map. Nothing here needs a save version (the tier boxes' 22 stands).
- **Beta saves hold records from today's pace** (batch/next's preview): bests like "Terror 2,000" from runs that stood in an unfilled field. **Recommendation: leave them, no mapping.** They are the beta's test runs on a curve that never shipped; a best only ranks against the same save's later runs, so an old one stays on top until beaten, on a test save. The Infernal Siege's unlock stays earned (alive at 25:00 then, as now).
- **If the owner wants them mapped anyway:** each class's best tier through the same equal-life map as the board reset (`rules.ts` `tierLifeD2` against `tierLifeScale`: T2,000 → T834), on load, under `SAVE_VERSION` 23. Not recommended: it touches every beta save for a record no live player holds.

## The full runs

One row a run. "Pit best today (final curve)" is the hero's best Terror clear on the live boards and its tier of equal life; for the T40 and T120 heroes, the best their player page's last 200 runs show. "Stops keeping up" is the overrun (above), "–" where the run never fell behind before its end.

### The final curve, anchors mapped

#### Deep heroes

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 17:51 | gate fell | T462 | 15:27, T342 | 3 min | 21 |
| amazon-deep2 s1 | T981 (T628) | 20:46 | gate fell | T594 | – | 4 min | 22 |
| assassin-deep1 s1 | T1129 (T668) | 43:40 | gate fell | T1338 | 39:04, T1082 | 0 min | 25 |
| assassin-deep2 s1 | T617 (T496) | 38:30 | died | T1086 | – | 0 min | 27 |
| barbarian-deep1 s1 | T2179 (T859) | 31:38 | gate fell | T855 | 30:28, T777 | 1 min | 24 |
| barbarian-deep2 s1 | T2134 (T853) | 36:37 | gate fell | T1005 | 28:28, T685 | 0 min | 24 |
| druid-deep1 s1 | T353 (T342) | 18:41 | gate fell | T424 | 17:05, T347 | 1 min | 19 |
| druid-deep2 s1 | T340 (T331) | 31:43 | died | T858 | 30:05, T778 | 1 min | 24 |
| necromancer-deep1 s1 | T612 (T494) | 31:49 | gate fell | T1192 | 24:40, T839 | 9 min | 26 |
| necromancer-deep2 s1 | T547 (T463) | 25:20 | died | T916 | – | 9 min | 26 |
| paladin-deep1 s1 | T640 (T507) | 31:57 | gate fell | T832 | 27:06, T644 | 0 min | 23 |
| paladin-deep2 s1 | T400 (T376) | 23:09 | gate fell | T640 | – | 3 min | 21 |
| sorceress-deep1 s1 | T1001 (T634) | 31:29 | gate fell | T922 | – | 3 min | 26 |
| sorceress-deep2 s1 | T963 (T623) | 20:29 | gate fell | T617 | 18:11, T516 | 5 min | 22 |

#### The fastest at T120

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon s1 | T652 (T512) | 21:09 | gate fell | T504 | 12:27, T167 | 1 min | 19 |
| assassin s1 | T318 (T313) | 18:16 | died | T370 | – | 0 min | 20 |
| barbarian s1 | T848 (T587) | 14:48 | gate fell | T354 | – | 3 min | 19 |
| druid s1 | T166 (T166) | 33:22 | died | T956 | 30:05, T810 | 2 min | 25 |
| necromancer s1 | T259 (T259) | 19:20 | gate fell | T580 | 17:40, T513 | 5 min | 22 |
| paladin s1 | T231 (T231) | 15:11 | died | T259 | – | 0 min | 19 |
| sorceress s1 | T457 (T413) | 15:33 | gate fell | T346 | 14:11, T277 | 2 min | 19 |

#### The fastest at T40

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon s1 | T484 (T429) | 16:49 | gate fell | T354 | 15:27, T277 | 1 min | 19 |
| assassin s1 | – | 15:30 | gate fell | T273 | – | 0 min | 17 |
| barbarian s1 | T722 (T541) | 14:10 | gate fell | T217 | 12:28, T137 | 0 min | 16 |
| druid s1 | T179 (T179) | 22:49 | died | T527 | – | 0 min | 21 |
| necromancer s1 | T64 (T64) | 12:47 | gate fell | T353 | – | 5 min | 20 |
| paladin s1 | T151 (T151) | 17:08 | gate fell | T332 | – | 0 min | 19 |
| sorceress s1 | T250 (T250) | 14:28 | gate fell | T343 | 13:11, T276 | 3 min | 19 |

### The Infernal Siege on the final curve, anchors mapped

#### Deep heroes, The Infernal Siege from T100

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 23:46 | gate fell | T904 | 8:27, T360 | 0 min | 21 |
| amazon-deep2 s1 | T981 (T628) | 8:45 | gate fell | T397 | – | 0 min | 15 |
| assassin-deep1 s1 | T1129 (T668) | 6:07 | gate fell | T308 | 4:04, T215 | 0 min | 12 |
| assassin-deep2 s1 | T617 (T496) | 29:40 | died | T1149 | – | 0 min | 25 |
| barbarian-deep1 s1 | T2179 (T859) | 13:02 | gate fell | T543 | 11:28, T463 | 0 min | 19 |
| barbarian-deep2 s1 | T2134 (T853) | 23:30 | gate fell | T894 | – | 0 min | 24 |
| druid-deep1 s1 | T353 (T342) | 4:19 | gate fell | T232 | – | 0 min | 9 |
| druid-deep2 s1 | T340 (T331) | 18:40 | died | T735 | – | 0 min | 19 |
| necromancer-deep1 s1 | T612 (T494) | 14:58 | gate fell | T714 | – | 3 min | 24 |
| necromancer-deep2 s1 | T547 (T463) | 20:57 | died | T911 | 15:40, T724 | 3 min | 25 |
| paladin-deep1 s1 | T640 (T507) | 5:19 | gate fell | T275 | 3:06, T185 | 0 min | 9 |
| paladin-deep2 s1 | T400 (T376) | 7:01 | gate fell | T335 | 4:06, T219 | 0 min | 13 |
| sorceress-deep1 s1 | T1001 (T634) | 5:54 | gate fell | T332 | – | 1 min | 16 |
| sorceress-deep2 s1 | T963 (T623) | 25:40 | gate fell | T976 | 18:11, T703 | 0 min | 23 |

#### Deep heroes, The Infernal Siege from T300

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 16:22 | gate fell | T848 | – | 0 min | 19 |
| amazon-deep2 s1 | T981 (T628) | 2:07 | gate fell | T367 | – | 0 min | 6 |
| assassin-deep1 s1 | T1129 (T668) | 27:11 | gate fell | T1316 | 2:04, T363 | 0 min | 21 |
| assassin-deep2 s1 | T617 (T496) | 19:59 | gate fell | T982 | – | 0 min | 22 |
| barbarian-deep1 s1 | T2179 (T859) | 12:21 | gate fell | T721 | 8:28, T567 | 0 min | 14 |
| barbarian-deep2 s1 | T2134 (T853) | 5:29 | gate fell | T484 | – | 0 min | 13 |
| druid-deep1 s1 | T353 (T342) | 6:51 | gate fell | T531 | 4:05, T440 | 0 min | 10 |
| druid-deep2 s1 | T340 (T331) | 14:33 | died | T788 | 4:05, T440 | 0 min | 17 |
| necromancer-deep1 s1 | T612 (T494) | 12:21 | gate fell | T721 | – | 0 min | 21 |
| necromancer-deep2 s1 | T547 (T463) | 14:11 | died | T808 | – | 1 min | 22 |
| paladin-deep1 s1 | T640 (T507) | 5:48 | gate fell | T495 | – | 0 min | 10 |
| paladin-deep2 s1 | T400 (T376) | 2:50 | gate fell | T394 | – | 0 min | 7 |
| sorceress-deep1 s1 | T1001 (T634) | 19:25 | gate fell | T960 | 17:11, T862 | 0 min | 22 |
| sorceress-deep2 s1 | T963 (T623) | 19:47 | gate fell | T975 | 13:11, T734 | 0 min | 20 |

#### Deep heroes, The Infernal Siege from T500

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 2:50 | gate fell | T596 | – | 0 min | 5 |
| amazon-deep2 s1 | T981 (T628) | 2:10 | gate fell | T575 | – | 0 min | 6 |
| assassin-deep1 s1 | T1129 (T668) | 18:48 | gate fell | T1192 | 5:04, T671 | 0 min | 19 |
| assassin-deep2 s1 | T617 (T496) | 11:49 | died | T898 | – | 0 min | 19 |
| barbarian-deep1 s1 | T2179 (T859) | 3:02 | gate fell | T603 | – | 0 min | 5 |
| barbarian-deep2 s1 | T2134 (T853) | 6:05 | gate fell | T711 | – | 0 min | 14 |
| druid-deep1 s1 | T353 (T342) | 6:40 | gate fell | T728 | 2:05, T570 | 0 min | 10 |
| druid-deep2 s1 | T340 (T331) | 9:09 | died | T805 | 5:05, T671 | 0 min | 13 |
| necromancer-deep1 s1 | T612 (T494) | 4:19 | gate fell | T647 | – | 0 min | 14 |
| necromancer-deep2 s1 | T547 (T463) | 16:54 | died | T1104 | 6:40, T734 | 0 min | 22 |
| paladin-deep1 s1 | T640 (T507) | 1:07 | gate fell | T538 | – | 0 min | 3 |
| paladin-deep2 s1 | T400 (T376) | 7:05 | died | T741 | 2:06, T570 | 0 min | 12 |
| sorceress-deep1 s1 | T1001 (T634) | 13:56 | gate fell | T978 | 10:11, T826 | 0 min | 19 |
| sorceress-deep2 s1 | T963 (T623) | 6:55 | died | T736 | 2:11, T570 | 0 min | 10 |

### The final curve, today's anchors

#### Deep heroes, today's anchors

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 26:06 | gate fell | T1462 | 17:27, T460 | 3 min | 23 |
| amazon-deep2 s1 | T981 (T628) | 16:28 | gate fell | T528 | – | 4 min | 21 |
| assassin-deep1 s1 | T1129 (T668) | 30:32 | gate fell | T1708 | 25:04, T832 | 0 min | 23 |
| assassin-deep2 s1 | T617 (T496) | 27:02 | died | T1156 | – | 0 min | 24 |
| barbarian-deep1 s1 | T2179 (T859) | 27:20 | gate fell | T1347 | 20:28, T522 | 1 min | 22 |
| barbarian-deep2 s1 | T2134 (T853) | 25:26 | gate fell | T952 | 22:28, T581 | 0 min | 23 |
| druid-deep1 s1 | T353 (T342) | 23:33 | gate fell | T854 | 19:05, T469 | 1 min | 21 |
| druid-deep2 s1 | T340 (T331) | 23:37 | died | T862 | – | 1 min | 22 |
| necromancer-deep1 s1 | T612 (T494) | 19:32 | gate fell | T1376 | 17:40, T1044 | 9 min | 24 |
| necromancer-deep2 s1 | T547 (T463) | 20:43 | died | T1564 | 15:40, T828 | 9 min | 24 |
| paladin-deep1 s1 | T640 (T507) | 25:46 | gate fell | T991 | 23:06, T657 | 0 min | 22 |
| paladin-deep2 s1 | T400 (T376) | 19:51 | died | T698 | – | 3 min | 21 |
| sorceress-deep1 s1 | T1001 (T634) | 30:14 | gate fell | T2282 | 24:11, T1048 | 3 min | 25 |
| sorceress-deep2 s1 | T963 (T623) | 22:11 | gate fell | T1177 | 19:11, T745 | 5 min | 23 |

### Today's curve (batch/next 3c11fee66)

#### Deep heroes

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 23:13 | gate fell | T1046 | 17:27, T460 | 3 min | 23 |
| amazon-deep1 s2 | T1036 (T644) | 29:55 | gate fell | T2737 | 24:27, T1349 | 5 min | 24 |
| amazon-deep2 s1 | T981 (T628) | 12:56 | gate fell | T338 | – | 4 min | 19 |
| amazon-deep2 s2 | T981 (T628) | 37:11 | gate fell | T4828 | 18:27, T522 | 3 min | 25 |
| assassin-deep1 s1 | T1129 (T668) | 44:00 | time limit | T7285 | 25:04, T845 | 0 min | 26 |
| assassin-deep1 s2 | T1129 (T668) | 23:24 | gate fell | T746 | – | 0 min | 22 |
| assassin-deep2 s1 | T617 (T496) | 31:21 | died | T1864 | 29:04, T1319 | 0 min | 25 |
| assassin-deep2 s2 | T617 (T496) | 32:30 | died | T2108 | 30:04, T1472 | 0 min | 25 |
| barbarian-deep1 s1 | T2179 (T859) | 18:26 | gate fell | T464 | – | 1 min | 21 |
| barbarian-deep1 s2 | T2179 (T859) | 35:37 | gate fell | T3288 | 20:28, T530 | 1 min | 22 |
| barbarian-deep2 s1 | T2134 (T853) | 27:12 | gate fell | T1178 | – | 0 min | 23 |
| barbarian-deep2 s2 | T2134 (T853) | 29:20 | gate fell | T1500 | 19:28, T412 | 0 min | 21 |
| druid-deep1 s1 | T353 (T342) | 17:58 | gate fell | T438 | – | 1 min | 19 |
| druid-deep1 s2 | T353 (T342) | 13:43 | gate fell | T239 | – | 1 min | 18 |
| druid-deep2 s1 | T340 (T331) | 25:52 | died | T1132 | – | 1 min | 23 |
| druid-deep2 s2 | T340 (T331) | 31:41 | died | T2151 | 29:05, T1513 | 1 min | 24 |
| necromancer-deep1 s1 | T612 (T494) | 27:25 | died | T3585 | 25:40, T2530 | 10 min | 26 |
| necromancer-deep1 s2 | T612 (T494) | 35:37 | gate fell | T6987 | 22:40, T1617 | 8 min | 28 |
| necromancer-deep2 s1 | T547 (T463) | 19:28 | died | T1367 | – | 9 min | 24 |
| necromancer-deep2 s2 | T547 (T463) | 20:44 | died | T1565 | – | 9 min | 25 |
| paladin-deep1 s1 | T640 (T507) | 27:33 | gate fell | T1231 | 23:06, T657 | 0 min | 23 |
| paladin-deep1 s2 | T640 (T507) | 24:27 | died | T844 | 22:06, T591 | 0 min | 21 |
| paladin-deep2 s1 | T400 (T376) | 24:52 | gate fell | T1279 | 21:06, T747 | 3 min | 22 |
| paladin-deep2 s2 | T400 (T376) | 24:13 | died | T1047 | 21:06, T654 | 2 min | 22 |
| sorceress-deep1 s1 | T1001 (T634) | 36:40 | died | T4565 | 29:11, T1832 | 3 min | 27 |
| sorceress-deep1 s2 | T1001 (T634) | 34:18 | died | T3542 | 27:11, T1492 | 3 min | 26 |
| sorceress-deep2 s1 | T963 (T623) | 34:05 | gate fell | T4289 | 25:11, T1507 | 5 min | 25 |
| sorceress-deep2 s2 | T963 (T623) | 23:20 | gate fell | T1062 | – | 3 min | 23 |

#### The fastest at T120

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon s1 | T652 (T512) | 17:38 | died | T419 | 14:27, T233 | 1 min | 19 |
| assassin s1 | T318 (T313) | 19:09 | gate fell | T448 | 17:04, T317 | 0 min | 20 |
| barbarian s1 | T848 (T587) | 13:26 | gate fell | T317 | – | 3 min | 19 |
| druid s1 | T166 (T166) | 22:46 | died | T877 | – | 2 min | 23 |
| necromancer s1 | T259 (T259) | 22:45 | gate fell | T1261 | 15:40, T525 | 5 min | 22 |
| paladin s1 | T231 (T231) | 15:51 | gate fell | T292 | – | 0 min | 19 |
| sorceress s1 | T457 (T413) | 16:58 | gate fell | T438 | 14:11, T278 | 2 min | 19 |

#### The fastest at T40

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon s1 | T484 (T429) | 27:50 | died | T1423 | 15:27, T272 | 1 min | 21 |
| assassin s1 | – | 15:35 | gate fell | T279 | 14:04, T199 | 0 min | 17 |
| barbarian s1 | T722 (T541) | 25:11 | gate fell | T923 | 16:28, T284 | 0 min | 18 |
| druid s1 | T179 (T179) | 18:57 | died | T437 | – | 0 min | 20 |
| necromancer s1 | T64 (T64) | 20:30 | gate fell | T959 | 13:40, T406 | 5 min | 21 |
| paladin s1 | T151 (T151) | 17:33 | gate fell | T365 | 16:06, T275 | 0 min | 19 |
| sorceress s1 | T250 (T250) | 15:32 | gate fell | T414 | 13:11, T277 | 3 min | 20 |

#### Deep heroes, The Infernal Siege from T100

| Hero, seed | Pit best today (final curve) | Run ends | How | Deepest tier | Stops keeping up | Fast-act jumps | Run level |
| --- | --- | --: | --- | --: | --- | --: | --: |
| amazon-deep1 s1 | T1036 (T644) | 14:30 | gate fell | T874 | 12:27, T624 | 0 min | 19 |
| amazon-deep1 s2 | T1036 (T644) | 11:19 | gate fell | T599 | – | 0 min | 17 |
| amazon-deep2 s1 | T981 (T628) | 26:57 | gate fell | T3495 | 18:27, T1277 | 0 min | 23 |
| amazon-deep2 s2 | T981 (T628) | 28:19 | gate fell | T4046 | 10:27, T498 | 0 min | 22 |
| assassin-deep1 s1 | T1129 (T668) | 44:23 | time limit | T9999 | 19:04, T1442 | 0 min | 26 |
| assassin-deep1 s2 | T1129 (T668) | 28:56 | died | T4329 | 16:04, T1009 | 0 min | 23 |
| assassin-deep2 s1 | T617 (T496) | 19:20 | gate fell | T1539 | – | 0 min | 23 |
| assassin-deep2 s2 | T617 (T496) | 18:30 | died | T1406 | – | 0 min | 22 |
| barbarian-deep1 s1 | T2179 (T859) | 21:49 | gate fell | T2011 | 18:28, T1234 | 0 min | 25 |
| barbarian-deep1 s2 | T2179 (T859) | 17:34 | gate fell | T1268 | 8:28, T386 | 0 min | 21 |
| barbarian-deep2 s1 | T2134 (T853) | 16:40 | gate fell | T1137 | 6:28, T298 | 0 min | 20 |
| barbarian-deep2 s2 | T2134 (T853) | 7:50 | gate fell | T390 | – | 0 min | 15 |
| druid-deep1 s1 | T353 (T342) | 5:12 | gate fell | T271 | – | 0 min | 10 |
| druid-deep1 s2 | T353 (T342) | 5:28 | gate fell | T284 | – | 0 min | 10 |
| druid-deep2 s1 | T340 (T331) | 15:17 | died | T960 | – | 0 min | 18 |
| druid-deep2 s2 | T340 (T331) | 14:46 | died | T902 | 9:05, T446 | 0 min | 17 |
| necromancer-deep1 s1 | T612 (T494) | 12:59 | died | T1046 | – | 3 min | 23 |
| necromancer-deep1 s2 | T612 (T494) | 29:02 | died | T6035 | 11:40, T874 | 3 min | 26 |
| necromancer-deep2 s1 | T547 (T463) | 19:52 | died | T2021 | 12:40, T874 | 2 min | 23 |
| necromancer-deep2 s2 | T547 (T463) | 22:30 | gate fell | T2986 | 17:40, T1729 | 3 min | 25 |
| paladin-deep1 s1 | T640 (T507) | 5:14 | gate fell | T273 | 2:06, T156 | 0 min | 8 |
| paladin-deep1 s2 | T640 (T507) | 3:45 | gate fell | T211 | – | 0 min | 9 |
| paladin-deep2 s1 | T400 (T376) | 12:09 | died | T661 | – | 0 min | 17 |
| paladin-deep2 s2 | T400 (T376) | 10:34 | gate fell | T548 | 4:06, T220 | 0 min | 14 |
| sorceress-deep1 s1 | T1001 (T634) | 30:13 | died | T5534 | 19:11, T1570 | 1 min | 25 |
| sorceress-deep1 s2 | T1001 (T634) | 19:56 | gate fell | T1639 | – | 0 min | 24 |
| sorceress-deep2 s1 | T963 (T623) | 21:30 | gate fell | T1941 | 18:11, T1279 | 0 min | 23 |
| sorceress-deep2 s2 | T963 (T623) | 23:55 | died | T2522 | 16:11, T999 | 0 min | 23 |
