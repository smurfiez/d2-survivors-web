# How Vampire Survivors paces a run: a numbers-first review

*Prepared 2026-10-17 for the D2 Survivors pacing review. Scope: base-game Vampire Survivors (VS) as documented by the official wiki for the current 1.x builds, with Mad Forest and Inlaid Library as the reference stages.*

**Evidence tags used throughout**

- **[DATA]** game data from the official wiki (vampire.survivors.wiki): bestiary stat boxes, stage wave tables, treasure configs and formulas, most of them datamined.
- **[DEV]** statements by poncle / Luca Galante: interviews, Steam patch notes, the store page.
- **[COMM]** community or press data: Steam global achievement rates, wiki screenshots of real runs, reviews.
- **[CALC]** my own computation or estimate. The assumptions are in Appendix A.

`[n]` points to the numbered source list at the end. Where a line carries no tag, the tag of its section heading applies.

**Research limits.** The session's web-search budget was exhausted at the start, so everything here comes from pages fetched directly by URL:

- the official wiki, as raw wikitext, including its Lua XP module;
- Steam's achievement API, the store page and patch notes;
- press articles reached through Wikipedia's reference list.

I could not search Reddit, Steam guides or the GDC Vault, and the Fandom wiki sits behind a bot challenge. "Community" data therefore means Steam achievement rates, wiki screenshots of real runs and press reviews. No crowd-sourced "level at minute X" survey turned up, so the levels-by-minute table is a model calibrated on two real runs. Copyrighted text is summarized; there is one direct quote.

---

## 0. Key numbers at a glance

| Topic | Vampire Survivors | Tag |
|---|---|---|
| Total XP to reach level 10 / 20 / 40 / 100 | 405 / 1,805 / 8,775 / 66,795 | DATA [1], CALC |
| Cost of one level | +10 XP per level up to L20, +13 up to L40, +16 after. Leaving L20 costs +600 extra and leaving L40 +2,400 extra; Growth is +100% while you sit on those two levels | DATA [1][4] |
| Enemy XP | 1–3 per regular enemy; 25–50 per boss; 30 for the late-wave level-scaled bats | DATA [32] |
| Regular enemy HP (Mad Forest) | 1–5 (0:00) → 150 (5:00) → 180–270 (12–15) → 500 (16–27) → 30–50 × player level (21–24, 28–29) | DATA [11][32] |
| Contact damage ("Power") | 5 → 10 → 14 → 20 (bosses 20–30) | DATA [32] |
| Wave minimum / spawn interval | 15 enemies, 1.0 s at 0:00 → 300 enemies, 0.1 s at 11, 21, 23–24 and 27–29 | DATA [11] |
| Enemy caps | Periodic spawning stops at 300 alive; hard cap of 500 on screen | DATA [13][6] |
| Full build | 6 weapons (max L8) + 6 passives (mostly max L5) = 77 picks after the free starting weapon | DATA [15], CALC |
| Chests | 17 boss chests in a 30-minute Mad Forest run, about 87% of them 1-item; about 22–25 item levels per run | DATA [7][11], CALC |
| Evolutions | A max-level weapon, its passive, and a boss chest at or after 10:00 (with exceptions); one per chest | DATA [8] |
| Player level at 10:00 / 20:00 / 30:00 | Average run ≈ 30 / 49 / 72; strong run ≈ 45 / 87 / 134 | CALC, calibrated on [35][36] |
| Build complete | Strong ≈ 15:00 (≈ L68, half the run); average ≈ 25–27:00 (≈ L58–60) | CALC |
| Forced end | At 30:00 the Reaper appears: 655,350 HP × player level, 65,535 damage, one more Reaper per minute | DATA [10] |
| Healing | Base Recovery is 0. A Floor Chicken heals 30 HP and is about 15% of light-source drops; Mad Forest spawns about 6 light sources a minute | DATA [25][26], CALC |

---

## 1. Experience

### 1.1 The XP curve [DATA]

The rules [1]:

- Level 1→2 costs 5 XP. Each later level costs 10 more than the one before (15, 25, 35…) up to level 20. From 21 to 40 the cost grows by 13 a level, and from 41 on by 16 a level, with no further changes.
- Leaving level 20 costs an extra 600 XP and leaving level 40 an extra 2,400. While the player is at level 20 or 40 they get +100% Growth, which halves those two levels in raw gem terms [1][4].
- Up to level 20, the total XP needed to reach level L is 5·(L−1)² [CALC from the rules].

| Level L | XP to go from L to L+1 | Total XP to reach L | Raw gem XP to reach L at 100% Growth (with the L20/L40 boost) | …at 140% Growth (Crown and PowerUp maxed) |
|---|---|---|---|---|
| 5 | 45 | 80 | 80 | 57 |
| 10 | 95 | 405 | 405 | 289 |
| 15 | 145 | 980 | 980 | 700 |
| 20 | **795** (195 + 600) | 1,805 | 1,805 | 1,289 |
| 21 | 208 | 2,600 | 2,202 | 1,621 |
| 25 | 260 | 3,510 | 3,112 | 2,271 |
| 30 | 325 | 4,940 | 4,542 | 3,292 |
| 40 | **2,855** (455 + 2,400) | 8,775 | 8,378 | 6,031 |
| 41 | 471 | 11,630 | 9,805 | 7,221 |
| 50 | 615 | 16,445 | 14,620 | 10,660 |
| 60 | 775 | 23,315 | 21,490 | 15,567 |
| 80 | 1,095 | 41,855 | 40,030 | 28,810 |
| 100 | 1,415 | 66,795 | 64,970 | 46,624 |
| 130 | 1,895 | 116,205 | 114,380 | 81,917 |
| 150 | 2,215 | 157,145 | 155,320 | 111,160 |
| 200 | 3,015 | 287,495 | 285,670 | 204,267 |

*All values [CALC] from the rules in [1]; the code is the same as the wiki's `calcXp` in [2].*

**Caveat on the formula.** The wiki's own calculator and chart (`calcXpFactor` in Module:Experience [2]) use a different quadratic: total = (5 + 1.5·⌊l/20⌋, capped at 8) · l², with l = L−1.

- Up to level 21 it matches the step rule exactly (2,600 at L21).
- Beyond that it runs 10–17% higher: 12,800 vs 11,630 at L41, and 78,408 vs 66,795 at L100.

The prose step rule is the mechanic the wiki documents, so read totals above level 21 as ±15%. The pacing conclusions don't change.

### 1.2 Gems and enemy XP [DATA]

**Gems and pickup**

- **Gem colours.** Blue holds up to 2 XP, green up to 9, red anything more [3].
- **Magnet.** Gems are pulled in only inside the Magnet radius, which is 30 at base. The Magnet PowerUp adds +25% per rank (max +50%), and Attractorb at level 5 gives up to ×3.98 [25].
- **Gem cap.** Once more than 400 gems are on the floor, new XP goes into a single red gem [3].
- **Vacuum.** This pickup pulls every gem on the map. Light sources drop it with weight 2, and only once the player is level 12 or higher [26].

**XP and stats per enemy (Mad Forest and Inlaid Library)** [32]

| Enemy | HP | XP | Power (contact damage) | Speed | First appears |
|---|---|---|---|---|---|
| Pipeestrello bats (3 variants) | 1–5 | 1 | 5 | 140 | MF 0:00 |
| Zombie | 10 | 1 | 10 | 100 | MF 1:00 |
| Skeleton | 15 | 2 | 10 | 100 | MF 3:00 |
| Ghost | 10 | 1.5 | 5 | 200 | MF 4:00 / IL 8:00 |
| Gray / Green Mudman | 70 / 150 | 2.5 | 10 | 100 | MF 7:00 / 5:00 |
| Giant Bat | 270 | 2.5 | 10 | 140 | MF 8–9:00 |
| Werewolf | 180 | 2 | 14 | 130 | MF 12:00 |
| Mantichana / Big Mummy / Venus | 500 | 3 | 20 | 80 | MF 5:00 (as boss), 16, 17, 21 |
| Flower Wall | **30 × player level** | 2 | 1 | 20 | MF 21:00 |
| Glowing Bat / Silver Bat | **50 × player level** | **30** | 10 | 140 | MF bosses; regular enemies at 28–29 |
| Dust Elemental | 5 | 1 | 5 | 140 | IL 0:00 |
| Musc Musc / Big Musc Musc | 1 / 13 | 1 | 2 / 4 | 160 | IL 2:00 / 7:00 |
| Mummy | 15 | 2 | 3 | 140 | IL 3:00 |
| Testa di Mano / Elite | 70 / 150 | 2 | 8 | 100 | IL 6:00 / 16:00 |
| Big Sneaky Head (straight-line) | 25 | 2 | 1 | 240 | IL 11:00 |
| Lionhead | **3 × player level** | 2 | 3 | 200 | IL 11:00 |
| Undead (Apprentice) Witch | 220 | 3 | 14 | 130 | IL 16:00 |
| Undead Sassy Witch | 500 | 3 | 20 | 200 | IL 22:00 |
| Glowing Skull | **6.5 × player level** | 2 | 14 | 140 | IL 25:00 |
| Merdusa (Giant Medusa) | 800 | 3 | 15 | 150 | IL 26:00 |
| "Colossal" bosses used as late regulars | **40–50 × player level** | **30** | 10 | 170 | IL 28–29 |

**Bosses** [32]:

| Boss | HP | XP | Power |
|---|---|---|---|
| Giant Mantichana | 150 × level | 50 | 20 |
| Giant Werewolf | 200 × level | 2 | 20 |
| Giant Mummy | 250 × level | 25 | 20 |
| Giant Blue Venus | 150 × level | 50 | 30 |
| Nesufritto | 200 × level | 50 | 30 |
| Hag | 250 × level | 50 | 30 |
| Queen Medusa | 150 × level | 30 | 20 |

**Takeaway [CALC]:** XP per kill only rises from 1 to 3, while regular HP rises 100× (5 → 500). XP per 100 HP of enemy therefore falls from 20 at 0:00 to 0.6 at 17:00, and to 0.1–0.2 against Flower Walls.

### 1.3 Growth [DATA]

- **Base.** 100% [4].
- **Items.** Crown gives +8% per level, up to +40% at level 5 (rarity 70) [23]. The Growth PowerUp gives +3% per rank, up to +15% (900 gold) [4].
- **Characters.** Imelda gets +10% every 5 levels, up to +30% at level 15 [4][27].
- **Modes and stages.** Hurry mode gives +25% XP, separate from Growth [14]. Bat Country has −75% [4].
- **Levels 20 and 40.** +100% Growth while at those levels [4].
- **Practical ceiling.** About +55% for most characters (Crown plus PowerUp), +85% for Imelda [CALC].

### 1.4 Level-up rewards [DATA]

**The cards**

- **Three or four cards.** You always get 3. A fourth appears with probability 1 − 1/totalLuck, where totalLuck = 1 + Luck bonus [1][5]. [CALC]: at +30% Luck that is 23%, at +50% 33%, at +80% 44%.
- **Bias toward owned items.** Before the draw, two checks each try to put an owned item on a card [1][5]. Each check succeeds with chance 1 + 0.3x − 1/totalLuck, where x = 2 on even levels and 1 on odd. [CALC]: at base Luck that is 30% (odd) / 60% (even); at +30% Luck, 53% / 83%.
- **Rarity weights.** Draws are weighted by rarity:
  - 100: Whip, Magic Wand, Knife, Spinach, Candelabrador, Bracer, Clover, Armor;
  - 90: Hollow Heart, Pummarola;
  - 80: King Bible, Fire Wand;
  - 70: Garlic, Crown;
  - 50: Empty Tome, Duplicator;
  - 40: Skull O'Maniac, Tirajisú, Torrona's Box.

  With all DLC the weapon pool totals 8,130 and the passive pool 1,370 [1][16–24].
- **Full slots.** No new items are offered once 6 weapons or 6 passives are held, and maxed items leave the pool [1].

**When everything is maxed**

- Each level-up offers +25 gold (a Big Coin Bag) or a Floor Chicken (+30 HP) [1][26][37].
- After 100 Big Coin Bags, an "always" option picks one automatically [1].
- With Limit Break on, level-ups instead add small stat increments to weapons (for example +0.5% Might or +2.5% Area) [30].

**Other rules**

- Picking a card grants a brief invulnerability, added 13 Feb 2022 [1].
- Upgrading a weapon resets its cooldown and fires it at once [15].
- A Skip trades the card for XP; the wiki's tip puts it at about 20% of the next level [29].

### 1.5 Typical levels by minute

**Anchors from real runs [COMM]**

| Source | Stage and run | Time | Level | Kills |
|---|---|---|---|---|
| Wiki gameplay screenshot [35] | Mad Forest, normal; the player holds 6 weapons and 3 passives | 08:22 | 26 | 3,867 |
| Wiki Results screenshot [36] | Mad Forest Hyper, Antonio with heavy meta progression | 31:08 survived | 131 | 34,805 |
| Wiki "everything maxed" level-up screenshot [37] | The gold-or-chicken screen | 28:53 | – | 14,970 |

**Steam funnel [COMM]** [38]. More players have reached level 10 (95.4%) than survived 10 minutes (93.5%). More have reached level 20 in Mad Forest (88.4%) than survived 20 minutes (84.0%). So level 10 and level 20 usually arrive before 10:00 and 20:00.

**Model [CALC]** (method in Appendix A):

- XP income per minute = kills per minute × the wave's average XP × the share of gems collected × Growth.
- It uses the Mad Forest wave composition (§5) and the exact XP curve.
- Kill-rate profiles were fitted to the 8:22 / L26 and 31:08 / L131 anchors.

| Time | Average run (≈19k kills in 30 min, 60% of gems collected, Growth 100%) | Strong run (≈35k kills, 85% of gems, Growth 140%) |
|---|---|---|
| 1:00 | L4 | L6 |
| 2:00 | L7 | L11 |
| 3:00 | L10 | L16 |
| **5:00** | **L19** | **L29** |
| 8:22 | L27 (screenshot: 26) | L40 |
| **10:00** | **L30** | **L45** |
| **15:00** | **L40** | **L68** |
| **20:00** | **L49** | **L87** |
| 25:00 | L58 | L106 |
| **30:00** | **L72** (L77 with +15% Growth) | **L134** (Results screenshot: 131) |

**Level-up rate [CALC]**

| Stretch of the run | Average run | Strong run |
|---|---|---|
| 0:00–5:00 | ≈ 3.6 per minute | ≈ 5.6 per minute |
| 5:00–10:00 | ≈ 2.2 per minute | ≈ 3.2 per minute |
| 10:00–28:00 | ≈ 2 per minute | ≈ 4 per minute |
| 28:00–30:00 (the 30-XP bats) | 4–5 per minute | 7–11 per minute |

**When the XP taxes land [CALC].** The level-20 tax lands around 5–6 minutes in an average run and around 3:30 in a strong one. The level-40 tax lands around 14–15 minutes (average) and around 8 minutes (strong).

**So VS is fast early too.** The first 10 levels take 2–3 minutes and the first 15 take 3–4 minutes, about 10–13% of the run [CALC]. What brakes leveling is that enemy HP climbs while XP per kill stays flat (§1.2), not the XP curve.

---

## 2. The build

### 2.1 Slots and caps [DATA]

- **Slots.** 6 weapons and 6 passives can be picked from level-ups. Items placed on the stage floor can push past that [15].
- **Max levels.**
  - Weapons: L8 (Laurel and Clock Lancet: L7).
  - Passives: L5, except Duplicator and Tirajisú (L2) and Torrona's Box and the rings and Metaglios (L9) [16–24][8].
- **Full build.** 6×8 + 6×5 = 78 item levels, or **77 picks** after the free starting weapon [CALC]. Taking Duplicator or Tirajisú lowers it by 3 each.
- **New save.** The pool holds only 7 weapons (Whip, Magic Wand, Knife, Axe, King Bible, Santa Water, Laurel) and 2 passives (Spinach, Armor). Everything else unlocks through achievements [31].

### 2.2 Weapon level tables [DATA] and level-1 vs level-8 output [CALC]

| Weapon | Level 1 | Level-ups | Level 8 | DPS at L1 → L8 [CALC] |
|---|---|---|---|---|
| Whip [16] | 10 dmg, 1 slash, area 100%, cooldown 1.35 s | L2 +1 slash; L3–8 +5 dmg each; L4 and L6 also +10% area | 40 dmg, 2 slashes (one per side), area 120% | 7.4 → 59: **8×** across both sides (4× on one target), plus 1.2× size |
| Magic Wand [17] | 10 dmg, 1 bolt, 1.2 s, pierce 1 | L2/4/6 +1 bolt; L3 −0.2 s; L5/8 +10 dmg; L7 +1 pierce | 30 dmg, 4 bolts, 1.0 s, pierce 2 | 8.3 → 120: **14×** (about 29× along lines with pierce 2) |
| Knife [18] | 6.5 dmg, 1 knife, 1.0 s, pierce 1 | L2/3/4/6/7 +1 knife; L3/7 +5 dmg; L5/8 +1 pierce; burst interval −0.06 s | 16.5 dmg, 6 knives, pierce 3 | 6.5 → 99: **15×** (up to 45× with pierce 3) |
| Garlic [19] | 5 dmg every 1.3 s in an aura, area 100% | +10 dmg, −0.3 s and +100% area in total | 15 dmg / 1.0 s, area 200% | Per enemy 3.8 → 15: **3.9×**. The aura doubles, so about 4× as many enemies are covered: ≈15× against crowds |
| King Bible [20] | 10 dmg, 1 book, 3 s on / 3 s off, speed 100% | L2/5/8 +1 book; L3/6 +25% area and +30% speed; L4/7 +0.5 s duration and +10 dmg | 30 dmg, 4 books, 4 s on, speed 160%, area 150% | Hit-rate proxy (damage × books × speed × uptime) 5 → 110: **≈22×** |
| Fire Wand [21] | 20 dmg × 3 fireballs / 3.0 s, speed 75% | +10 dmg every level; L3/5/7 +20% speed | 90 dmg × 3, speed 135% | 20 → 90: **4.5×** |

**Rule of thumb [CALC]:** a level-8 weapon is about **10–15× its level-1 self** (median, single target), from 4× (Fire Wand) to 22× (King Bible).

**Evolutions compared with level 8** [22] [CALC]

| Evolution | Stats | vs. the level-8 weapon |
|---|---|---|
| Holy Wand | 30 dmg × 4 / 0.5 s = 240 DPS | 2× Magic Wand |
| Thousand Edge | 16.5 dmg × 6 / 0.35 s = 283 DPS | 2.9× Knife |
| Unholy Vespers | Cooldown no longer tied to duration, so it runs permanently; area 175% | ≈1.6–1.75× King Bible |
| Hellfire | 100 dmg × 2 / 3 s with infinite pierce | 0.74× on one target, far more against crowds |
| Bloody Tear | Same 40 × 2 damage plus a 10% chance of 2× crits; heals 8 HP per attack that crits (1 s lockout) | ≈1.1× |
| Soul Eater | 20 dmg per second, +1 per 60 HP healed (up to +60); area 300%; drops Little Hearts that heal 1 HP each | 1.3–5.3× per enemy, 2.25× coverage |

### 2.3 Passives and PowerUps [DATA] with output effects [CALC]

| Passive | Per level | Max | Rarity | Effect on output [CALC] |
|---|---|---|---|---|
| Spinach | +10% Might | +50% (L5) | 100 | ×1.5 to all damage |
| Empty Tome | −8% cooldown | −40% | 50 | ×1.67 fire rate |
| Candelabrador | +10% area | +50% | 100 | ×1.5 size (≈×2.25 coverage for area attacks) |
| Duplicator | +1 projectile | +2 (L2) | 50 | ≈×1.33–2: Wand 4→6, Knife 6→8, Bible 4→6, Fire Wand 3→5, Whip 2→4 |
| Bracer | +10% projectile speed | +50% | 100 | About ×1 DPS for most weapons; ×1.5 on Bible rotation |
| Crown | +8% Growth | +40% | 70 | XP only |
| Hollow Heart | Max HP ×1.2, multiplicative | ×2.49 | 90 | Survival |
| Pummarola | +0.2 HP/s | +1.0 HP/s | 90 | Survival |
| Armor | −1 damage per hit | −5 | 100 | Survival |
| Tirajisú | +1 revival | +2 (L2) | 40 | Survival |
| Skull O'Maniac | +10% Curse | +50% | 40 | Makes the run harder |
| Torrona's Box | +4% at L1, then +3% per level to Might, Speed, Duration and Area (+25% by L8) | L9 adds **+100% Curse** | 40 | Mixed |

*Sources: [23][24].*

**Combined passives [CALC].** The three damage passives together (Spinach × Empty Tome × Duplicator) give about 1.5 × 1.67 × 1.5 ≈ **3.75×**. Adding Candelabrador for area weapons brings it to about 5–8×.

**Meta PowerUps (permanent, bought with gold)** [28][25][4][5][6][29]

| PowerUp | Max bonus |
|---|---|
| Might | +25% |
| Armor | +3 |
| Max HP | ×1.331 |
| Recovery | +0.5 HP/s |
| Cooldown | −5% |
| Area | +10% |
| Speed | +20% |
| Duration | +30% |
| Amount | +1 (5,000 gold) |
| Move Speed | +10% |
| Magnet | +50% |
| Luck | +30% |
| Growth | +15% |
| Greed | +50% |
| Curse (opt-in) | +50% |
| Revival | +1 (10,000 gold) |
| Reroll / Skip / Banish | +10 each |

The offensive PowerUps together are worth about 1.6–2.0× [CALC].

**Whole-run power growth [CALC].** The player starts with one level-1 weapon at about 7–8 DPS. They end with six maxed weapons, 4–6 of them evolved, plus the damage passives: about 3,000–5,000 DPS against single targets. That is **about 400–700× the starting output**, and more against crowds. The threat side is in §5.4.

### 2.4 How many level-ups a full build takes, and when it fills [CALC]

- **Supply.** The build needs 77 picks.
  - Mad Forest chests supply about **22 item levels per run** at base Luck, about 15.5 of them by 20:00 (§4).
  - Each evolution uses up one chest reward [7][8].
  - Mad Forest also has 5 passives lying on the floor [11].
- **Level-ups needed.** About **55–60**, so the build completes at about **player level 56–68**.
- **When.** The strong profile reaches that around **14:30–15:30**, about level 68 and **50% of the run**. The average profile gets there around **25–27:00**, about level 58–60 and **85–90% of the run**.

**How full the build is at each point**

| Time | Average run | Strong run |
|---|---|---|
| 10:00 | ≈48% (≈37 of 77 picks) | ≈68% (≈52 of 77 picks) |
| 20:00 | ≈83% | full |

**Corroboration [COMM]**

- Ars Technica's game-of-the-year piece: with a really strong build you usually "finish" it well before 30:00, and the last stretch can drag [58].
- IGN's 1.0 review: the reviewer got far enough ahead that he could walk away from the controls and still reach the end [57].
- The wiki's "everything maxed" level-up screenshot is from 28:53 [37].

### 2.5 Rerolls, skips, banishes, seals and Luck [DATA]

- **Rerolls, Skips, Banishes.** Each is a PowerUp giving +2 per rank. Each of the 5 ranks is unlocked by an achievement, so the maximum is +10 of each. Starting costs: Reroll 1,000 gold; Skip and Banish 100 [29].
  - Reroll shuffles the cards; the rerolled items can't reappear in that same draw.
  - Skip gives XP instead of an item.
  - Banish removes an item from the pool for the rest of the run.
  - Seal banishes items before the run, from the Collection menu [29].
  - None of them can be used once the inventory is maxed [1].
- **Inverse mode.** The Merchant sells Rerolls, Skips and Banishes, and you can carry up to 20 [50].
- **Luck.** It drives the fourth card and the owned-item bias (§1.4). It also scales chest tiers (§4) and light-source spawns, and it divides the chance of map events [5][13].

---

## 3. Evolutions [DATA]

**Requirements** [8]

- The base weapon at max level.
- Its paired passive. For the base-game set the passive can be at any level; most post-1.0 and DLC weapons need the passive maxed.
- Opening a chest that is able to evolve.

**Chest timing rule** [8][7][11]

- Evolving chests generally come from bosses that spawn **at or after 10:00**.
- Exceptions:
  - the **1:00 Glowing Bat chest in Mad Forest**;
  - every chest in Dairy Plant, Il Molise, Cappella Magna and Boss Rash;
  - in Tiny Bridge, every chest except the 3:00 and 6:00 ones.
- Arcana chests (11:00, 21:00) evolve only once the Arcana slots are full.

**One per chest.** An evolution replaces the chest's first reward. A few designated chests can evolve 3 or 5 weapons if they roll a higher tier; one example is Inlaid Library's 20:00 boss, which can evolve up to 3 [8][12].

**Base pairs** [8]

| Weapon | + Passive | = Evolution |
|---|---|---|
| Whip | Hollow Heart | Bloody Tear |
| Magic Wand | Empty Tome | Holy Wand |
| Knife | Bracer | Thousand Edge |
| Axe | Candelabrador | Death Spiral |
| Cross | Clover | Heaven Sword |
| King Bible | Spellbinder | Unholy Vespers |
| Fire Wand | Spinach | Hellfire |
| Garlic | Pummarola | Soul Eater |
| Santa Water | Attractorb | La Borra |
| Runetracer | Armor | NO FUTURE |
| Lightning Ring | Duplicator | Thunder Loop |
| Pentagram | Crown | Gorgeous Moon |

**Unions** merge two or more weapons into a single slot, which frees a slot [8]:

- Peachone + Ebony Wings → Vandalier;
- Phiera Der Tuphello + Eight The Sparrow (+ Tirajisú) → Phieraggi;
- Vento Sacro + Bloody Tear → Fuwalafuwaloo.

**When players evolve [CALC]**

- **Evolving chests by stage.** Mad Forest: 10, 12, 14, 15, 16, 18, 20, 22, 23, 25, 27, 29 (plus 1:00). Inlaid Library: 10–16, 18, 20, 22, 23, 25–28 [11][12].
- **First evolution.** A weapon needs 7 upgrades after pickup, so the first evolution typically lands on the **10:00 chest**.
- **After that.** Further evolutions come one per boss, every 1–2 minutes, as weapons reach L8.
- **By 20:00.** A strong run holds 4–6 evolutions.
- **Steam [COMM].** 78.1% of players have evolved the Magic Wand; 44.7% have held 6 evolutions at once [38].

**Arcanas** [9]

- **How you get them.** You pick 1 at the start of the run, and special bosses at **11:00 and 21:00** drop Arcana chests; 3 is the normal maximum.
- **Unlock.** The Randomazzo relic on stage 4 (Gallo Tower); 55.2% of Steam players have found it [38]. They are a veteran layer, not part of the first-hours curve.
- **Intent [DEV].** poncle introduced them as a source of new viable builds and more power creep (paraphrase) [44], and expected players to use them to break the game (paraphrase) [46].
- **Pacing effects.** A few change pacing directly: Game Killer (0) zeroes XP, Wicked Season raises Growth, Sarabande of Healing doubles pickup healing [4][26].

---

## 4. Chests [DATA]

- **Who drops them.** Only bosses (not light sources), and only when killed [7][13]. Some bosses' drop rate went from 80% to 100% in April 2022 [46]. Arcana-carrier bosses spawn only when Arcanas are enabled [11].
- **The 1/3/5 roll** [7][5]:
  - Each boss has its own config with three rolls, checked in order: a 5-item chest, else a 3-item chest, else a 1-item chest, else the boss's base level.
  - Each roll's chance is multiplied by totalLuck.
  - Example: Mad Forest's 9:00 Silver Bat rolls 3% / 10% / 50% with base level 1 [7].
  - Late Mad Forest bosses roll 3% / 10% / 100%, and the 7:00 Glowing Bat has base level 2, so it gives 3 items when every roll fails [11].

**Odds for a late boss chest [CALC]**

| Luck | 5 items | 3 items | 1 item | Expected items |
|---|---|---|---|---|
| Base | 3.0% | 9.7% | 87.3% | 1.31 |
| +30% | 3.9% | 12.5% | 83.6% | 1.41 |
| +80% | 5.4% | 17.0% | 77.6% | 1.56 |

**Per run [CALC]**

- **Mad Forest:** 17 boss chests plus 2 Arcana chests. Expected item levels are 22.2 at base Luck, 23.1 at +30% and 24.8 at +80%; that includes 8.1 by 10:00 and 15.6 by 20:00. Only 0.4–0.7 five-item chests per run.
- **Inlaid Library:** 18 chests, 23–26 item levels.

**What's inside**

- **Owned items only.** Since Patch 0.2.7 (10 Jan 2022), chests only level items you already own, or give gold [41][7].
  - poncle's reason: chests are meant to be purely positive, and they had been handing out unwanted items (paraphrase) [41].
  - With nothing left to level, the chest gives Big Coin Bags [7].
- **Later exceptions** [7]: gold chests (Ante Chamber DLC, October 2025) drop weapons you don't own, as items to pick up; dark chests (Darkana) can give a new passive.
- **Gold.** 100–200, 300–600 or 500–1,000 for a 1-, 3- or 5-item chest, multiplied by Greed [7].

**Beginner's luck.** The first six chests in a save are fixed at **1-1-3-1-1-5** items [7]. A new player's first Mad Forest run therefore gets 12 items from the 1, 3, 5, 7, 9 and 10-minute bosses, against about 8 normally [CALC].

**Invulnerability.** Picking up a chest grants brief invulnerability (since 24 Dec 2021) [7].

---

## 5. The threat curve

### 5.1 Spawn rules [DATA]

- **Waves.** There is one wave per minute, and each defines a **minimum** count and a **spawn interval** [13]. On every interval tick:
  - if fewer than the minimum are alive, the game spawns up to the minimum;
  - otherwise it spawns one of each enemy type in the wave.
- **Caps.** At 300 or more alive, periodic spawning stops; bosses and map events still spawn [13]. There is a hard cap of 500 on screen [6].
- **Placement.** Enemies spawn just off-screen and despawn if you outrun them; bosses teleport back [13].
- **Starting spawns.** Mad Forest starts with 10 enemies and Inlaid Library with 50 [11][12].
- **Map events.** Swarms and flower rings each have a chance that is divided by totalLuck [13].
- **No time scaling.** In normal mode a regular enemy's HP is fixed per type [13]. The game gets harder by swapping in tougher types each minute, raising the minimum and shortening the interval, not by scaling stats over time. The exception is the **HP × Level** enemies (§5.5).

### 5.2 Mad Forest wave schedule [DATA] [11][32]

*Enemy stats are in §1.2; "×L" means HP × the player's level.*

| Min | Wave enemies | Minimum | Interval (s) | Boss and chest | Map events |
|---|---|---|---|---|---|
| 0 | Red-eyed bat (5 HP) | 15 | 1.0 | – | – |
| 1 | Zombie (10), little bat (1) | 30 | 1.0 | Glowing Bat (50×L); chest **can evolve** | – |
| 2 | Three bat types (1–5) | 50 | 0.5 | – | Bat Swarm ×2 |
| 3 | Skeleton (15, 2 XP) | 40 | 0.25 | Glowing Bat; chest | Bat Swarm 10% |
| 4 | Skeleton, Ghost | 30 | 1.0 | – | Bat Swarm 10% |
| **5** | **Green Mudman (150)** | **10** | 1.0 | **Mantichana (500 HP, Power 20)**; chest | **Flower Wall ring (100%, 30 s)** |
| 6 | Zombie, Green Mudman | 20 | 0.5 | – | Bat Swarm 10% |
| 7 | Bats, Gray Mudman (70) | 80 | 0.5 | Glowing Bat; chest (base 3 items) | Bat Swarm 80% ×5 |
| 8 | Zombie | 100 | 1.5 | Giant Bat (270), no chest | Bat Swarm 80% ×2 |
| 9 | Giant Bat (270), Zombie | 30 | 0.5 | Silver Bat (50×L); chest | Bat Swarm 70% ×2 |
| **10** | Gray + Green Mudman | **10** | 0.5 | **Giant Mantichana (150×L)**; evolving chest | **Flower Wall ring (100%, 60 s)** |
| **11** | **Skeleton** | **300** | **0.1** | Arcana bat | Bat Swarm 10% (50 bats) |
| 12 | Werewolf (180, Power 14), Ghost, Skeleton | 20 | 0.25 | Glowing Bat; evolving chest | Bat Swarm 10% |
| 13 | Werewolf, Ghost ×2 | 150 | 0.5 | – | **Ghost Swarms 70% ×20, two streams** |
| 14 | Giant Bat, Werewolf | 20 | 0.1 | Silver Bat; evolving chest | – |
| 15 | Werewolf, Giant Bat, Green Mudman | 100 | 0.1 | **Giant Werewolf (200×L)**; evolving chest | Flower Wall 80%, 60 s |
| 16 | Mantichana (500, Power 20), Mudmen | 100 | 0.1 | Glowing Bat; evolving chest | – |
| **17** | **Big Mummy (500, Power 20)** | 20 | 1.0 | – | – |
| 18 | Big Mummy, Gray Mudman | 60 | 0.5 | Silver Bat; evolving chest | – |
| 19 | Big Mummy, Gray Mudman | 100 | 0.5 | – | – |
| 20 | Big Mummy, Green Mudman, Giant Bat | 100 | 0.1 | **Giant Mummy (250×L)**; evolving chest | Bat Swarms 70% ×20 ×2 |
| **21** | **Flower Wall (30×L, Power 1)** | **300** | 0.1 | Venus (500); Arcana bat | – |
| 22 | Flower Wall, Big Mummy | 200 | 0.1 | Glowing Bat; evolving chest | – |
| 23 | Flower Wall, Big Mummy | 300 | 0.1 | Silver Bat; evolving chest | – |
| 24 | Flower Wall, Big Mummy | 300 | 0.1 | Venus (500) | – |
| **25** | Venus (500, Power 20) | 100 | 0.1 | **Giant Blue Venus (150×L, Power 30)**; evolving chest; unlocks Hyper | Flower Wall ×5 (10 s each) |
| 26 | Venus, Flower Wall | 150 | 0.1 | – | – |
| 27 | Big Mummy, Gray + Green Mudman | 300 | 0.1 | Glowing Bat; evolving chest | Ghost Swarm guaranteed, +19 repeats |
| **28** | Giant Bat, **Glowing Bat (50×L, 30 XP)** | 300 | 0.1 | – | – |
| **29** | **Glowing + Silver Bat (50×L, 30 XP)** | 300 | 0.1 | Glowing Bat; evolving chest | Bat Swarm guaranteed, +19 repeats |
| 30+ | Screen cleared | 1 | 60 | **The Reaper**, plus one more every minute | – |

### 5.3 Inlaid Library wave schedule (condensed) [DATA] [12][32]

The Library is a horizontal corridor; enemies come from the left and right only.

| Min | Wave enemies (HP) | Minimum | Interval (s) | Bosses (evolving chest unless noted) |
|---|---|---|---|---|
| 0–2 | Dust Elemental (5), Musc Musc (1) | 50 → 100 | 3.0–4.0 | – |
| 3–5 | Mummy (15), Dust | 60–110 | 4.0 | Giant Mummy (250×L) at 3:00 and 5:00 (non-evolving chests) |
| 6–7 | Testa di Mano (70), Musc Musc | 30–80 | 2.0 | – |
| 8 | Big Musc Musc (13), Ghost | 80 | 1.0 | Colossal Musc Musc (50×L), non-evolving, base 3 items |
| 9–10 | Mummy, Ghost / Big Musc Musc | 200 / 100 | 0.5 | Colossal Lionhead (50×L) at 10:00 |
| 11–13 | Big Sneaky Head (25), **Lionhead (3×L)**, Testa, Mummy | 80–120 | 0.5–2.0 | Colossal Sneaky Head (40×L); Arcana at 11; Glowing Bat at 12; Colossal Dust (50×L) at 13 |
| **14–15** | **Mummy, Sneaky Heads, Big Musc (13–25 HP)** | **300 / 100** | **0.1** | Silver Bat; **Queen Medusa (150×L)** at 15:00 |
| 16–19 | **Undead Witch (220, Power 14)**, Testa (70/150), Musc Muscs, Lionhead | 60–200 | 0.5–1.0 | Glowing Bat at 16:00; Master Witch (150 HP) at 18:00 |
| 20–21 | Lionhead (3×L), Elite Testa (150) | 100 | 0.1 | **Nesufritto (200×L)**, can evolve up to 3; Arcana at 21 |
| 22–23 | **Undead Sassy Witch (500, Power 20)**, Lionhead, Testas | 80–120 | 1.0 / 0.1 | Glowing Bat; Colossal Lionhead |
| **24–25** | **Sassy Witch ×300**; Glowing Skull (6.5×L), Giant Bat | **300** | 0.1 | **Hag (250×L, Power 30)**; unlocks Hyper |
| 26–27 | Merdusa (800, Power 15), Big Sneaky Head | 100 / 300 | 0.1 | Queen Medusa ×2 |
| **28–29** | Witch + **Colossal Sneaky Head (40×L)**; then **four Colossals (40–50×L, 30 XP)** | 250 | 0.1 | Queen Medusa at 28 |
| 30+ | Screen cleared | 1 | 10 | The Reaper |

### 5.4 How the threat grows from 0:00 to 30:00, Mad Forest [CALC from DATA]

HP × Level enemies are evaluated at the model's player level: average run first, strong run second.

| Min | Minimum | Interval | Average regular HP | Top Power | HP on screen (minimum × average HP) | XP per 100 HP |
|---|---|---|---|---|---|---|
| 0 | 15 | 1.0 s | 5 | 5 | 75 | 20.0 |
| 3 | 40 | 0.25 s | 15 | 10 | 600 | 13.3 |
| 5 | 10 | 1.0 s | 150 | 10 | 1,500 | 1.7 |
| 10 | 10 | 0.5 s | 110 | 10 | 1,100 | 2.3 |
| 11 | 300 | 0.1 s | 15 | 10 | 4,500 | **13.3** (an XP flood) |
| 15 | 100 | 0.1 s | 200 | 14 | 20,000 | 1.2 |
| 17 | 20 | 1.0 s | 500 | 20 | 10,000 | 0.6 |
| 20 | 100 | 0.1 s | 307 | 20 | 30,700 | 0.9 |
| 21 | 300 | 0.1 s | 1,530 / 2,730 (×L) | 1 | 459k / 819k | 0.13 / 0.07 |
| 25 | 100 | 0.1 s | 500 | 20 | 50,000 | 0.6 |
| 27 | 300 | 0.1 s | 240 | 20 | 72,000 | 1.1 |
| 29 | 300 | 0.1 s | 3,350 / 6,150 (×L) | 10 | 1.0M / 1.8M | 0.9 / 0.5 |

**Inlaid Library, same measure [CALC]:**

| Minute | HP on screen | XP per 100 HP |
|---|---|---|
| 0:00 | 250 | 20 |
| 14:00 | 5,300 | 9.4 |
| 24:00 | 150,000 | 0.6 |
| 29:00 | 0.8M–1.5M | 0.5–0.9 |

**From minute 0 to minute 29 [CALC]**

- **Minimum count:** ×20 (15 → 300).
- **Spawn interval:** ÷10 (1.0 → 0.1 s). From about 14:00 the game refills to the minimum 10 times a second, so the screen sits at the minimum or the 300 cap.
- **Regular HP:** ×100 (5 → 500), and ×600–1,200 for the HP × Level enemies.
- **HP on screen:** ×10,000–25,000.
- **Contact damage:** ×4 (5 → 20).
- **XP per HP:** down 20–40×.

### 5.5 Enemy HP rules [DATA]

- **Fixed per type**, with one exception: the **HP × Level** skill multiplies an enemy's HP by the player's level at the moment it spawns, and is not updated afterward [13]. It applies to:
  - every boss listed in §1.2;
  - Flower Walls, Lionheads, Glowing Skulls and Sig.ra Rossi;
  - the late-wave bats and Colossals [32].
- **Boss HP at the model's levels [CALC]:**

| Boss | Average run | Strong run |
|---|---|---|
| Mad Forest 1:00 Glowing Bat | 200 | 300 |
| 10:00 Giant Mantichana | 4,500 | 6,750 |
| 15:00 Giant Werewolf | 8,000 | 13,600 |
| 20:00 Giant Mummy | 12,250 | 21,750 |
| 25:00 Giant Blue Venus | 8,700 | 15,900 |
| Inlaid Library 25:00 Hag | 14,500 | 26,500 |

- **Curse** multiplies enemy HP, movement speed, the wave minimum and spawn frequency (effective interval = interval / totalCurse) [6]. The HP effect applies to new spawns immediately; the others start at the next minute.
- **Modes** add HP scaling (§7).

### 5.6 The Reaper at 30:00 [DATA]

- **What happens.** All enemies are cleared and the Reaper spawns [10][11]:
  - 655,350 HP × player level;
  - 65,535 damage, speed 1,200;
  - immune to freeze, instant kill and debuffs, with −50% knockback;
  - one more Reaper every minute.
- **Reward.** Completing the stage gives 500 gold, plus 100 / 200 / 300 / 400 for each Revival spent on the Reaper [10][14].
- **Killing it.** Practical only with Infinite Corridor or Crimson Shroud. Crimson Shroud caps incoming damage at 10 and its retaliation deals 1% of the Reaper's max HP [10][33].
- **At the model's levels [CALC]:** 47M HP at level 72, 88M at level 134.
- **The design.** The run is capped by time, not by difficulty.

### 5.7 How damage is dealt [DATA]

- **Contact.** Damage happens on contact and equals the enemy's Power. Armor subtracts 1 per point, and a hit always does at least 1 [25].
- **Invulnerability.** After taking damage the player is invulnerable for 240 ms (the stat is capped at 1 s; Parm Aegis adds +50 ms per level) [25]. That allows **at most about 4 hits a second**, whatever the crowd size [CALC].
- **Damage per second while touched [CALC]**

| Enemy Power | Damage per second |
|---|---|
| 20 (Mummy, Mantichana, Venus, Sassy Witch) | ≈46–80 HP/s, depending on armor |
| 10 | ≈4–42 HP/s |
| 5 (bats), against 4+ armor | ≈4 HP/s (the 1-damage floor) |

- **Armor ceiling.** For Antonio it tops out around 9: +1 from the character, +5 from the item, +3 from the PowerUp [25][27].
- **Damage cap.** Crimson Shroud caps every hit at 10; each Endless cycle lowers that cap by 1 [33][14].

---

## 6. Player survivability [DATA unless tagged]

**Starting characters** [27][25]

| Character | Max HP | Other start | Weapon | Growth bonus |
|---|---|---|---|---|
| Antonio | 120 | +1 Armor | Whip | +10% Might every 10 levels (max +50%) |
| Imelda | 100 | – | Magic Wand | +10% Growth every 5 levels (max +30%) |
| Gennaro | 120 | +1 Amount | Knife | – |
| Poe | 70 | +25% Magnet | Garlic | – |
| Suor Clerici | 150 | +0.5 HP/s, temporary +400% Area | Santa Water | – |
| Krochi | 100 | +1 Revival (another at L33), +30% move speed | Cross | – |
| Arca | 100 | +10% Might | Fire Wand | −5% cooldown every 10 levels (max −15%) |
| Dommario | 100 | +40% Duration and Speed, −40% move speed | King Bible | – |

The base Max HP is 100 [25].

**Max HP growth.** Hollow Heart gives ×2.49 at level 5; the PowerUp ×1.331. Antonio maxed reaches ≈ 120 × 1.331 × 2.49 ≈ **397 HP** [23][25][CALC].

**Recovery**

- Base Recovery is 0. Pummarola gives +0.2 per level, up to +1.0 HP/s; the PowerUp adds +0.5; Clerici starts with +0.5 [25].
- Since 1.0, each +0.1 Recovery also raises pickup healing by 10% [25][50].

**Floor Chicken**

- Heals 30 HP. It drops from light sources (10 HP each) with weight 12 out of 81, about 15%; Luck raises the weight of non-gold drops [26].
- Mad Forest spawns light sources at 10% per second × totalLuck (capped at 50%), with up to 10 on the map at once. Inlaid Library spawns them at 7.5% [11][12][26].
- [CALC] If you break every one at base Luck: about 6 light sources a minute × 15% ≈ **0.9 chickens a minute ≈ 27 HP a minute (≈ 0.45 HP/s)**. That is about 800 HP of healing available over 30 minutes, more like 400 HP in practice.

**Healing from evolutions**

- Bloody Tear: 8 HP per attack that crits, at most once a second, so ≤8 HP/s.
- Soul Eater: drops 1-HP Little Hearts, with chance = damage × 3/140 per kill.
- Laurel shields absorb hits; Crimson Shroud caps every hit at 10 [22][26][33].

**Revivals.** Base 0. The PowerUp gives +1 (10,000 gold), Tirajisú +1 per level (max 2), and Krochi starts with one. A revival returns you at 50% Max HP with long invulnerability [25][23].

**Invulnerability windows.**

- 240 ms after taking damage.
- A brief window after a level-up pick and after a chest.
- A long window after reviving [25][1][7].

**Is VS's healing really scarce? [CALC]**

- **Yes, early, and for builds that don't invest in sustain.** Base regeneration is 0 and chickens give at best about 0.45 HP/s. A single second surrounded by Power-20 enemies costs 40–80 HP. Defense is positioning and killing, not healing.
- **No, for invested late builds.**
  - Pummarola plus the PowerUp is 1.5 HP/s (90 HP a minute, about 3 chickens' worth).
  - Bloody Tear adds up to 8 HP/s.
  - Armor 9 turns Power-5 and Power-10 enemies into 1-damage chip hits.
- **Steam.** 84.0% of players have healed 1,000 HP in total across runs (the Suor Clerici unlock) [38].

---

## 7. Difficulty modes, Curse and self-imposed challenge

| Mode | What it changes [DATA] | Reward | How it unlocks | Steam players who have it [COMM] |
|---|---|---|---|---|
| **Hyper** | Generally +65–75% move speed for the player and enemies, +15–25% projectile speed, and on some stages more enemy HP or minimum [14]. Mad Forest: move speed ×2 for both (from ×1.1), projectiles ×1.25, minimum ×1.25, 15 starting spawns [11] | +50% gold; +10% Luck on several stages | Kill the stage's 25:00 boss | 76.3% (any stage), 68.8% Mad Forest [38] |
| **Hurry** | The clock runs twice as fast, so waves change every 30 s and a run takes 15 real minutes; +25% XP [14][45][48] | XP | Sorceress' Tears relic | 54.8% |
| **Inverse** | Enemies get +200% HP, then +5% HP and +0.5% speed per minute, which is **×4.5 HP by 30:00** [CALC]; the map is flipped [14][50] | +200% gold, +20% Luck; the Merchant sells rerolls, skips, banishes and an Arcana | Gracia's Mirror relic | 20.1% |
| **Endless** | No Reaper; waves restart. Each new cycle adds +100% of base HP, +50% spawn frequency and quantity and +25% damage, and lowers Crimson Shroud's damage cap by 1 [14][50] | The Merchant sells +1 Revival each cycle | Seventh Trumpet relic | 20.3% |
| Limit Break | Level-ups after a full build keep adding weapon stats [30] | Power | Great Gospel relic | 27.3% |
| Random LevelUp / Random Events | Removes the choice of card / adds a random event each minute [14] | – | Relics | – |
| Max weapons 1–6 | A per-character handicap setting (Mindbender) | – | – | – |

**Curse** [6][24][27]

- **Sources:**
  - the PowerUp: +10% per rank, up to +50%, 1,666 gold;
  - Skull O'Maniac: up to +50%;
  - Torrona's Box at level 9: +100%;
  - Gold Ring and Metaglio Right: +40% each at level 9;
  - characters: Lama (+10%, growing to +30%), Concetta, Zi'Assunta and Sigma (+10%), and the Gyorunton characters (+1% per level).
- **Effect.** All four of enemy HP, speed, minimum count and spawn frequency are multiplied by totalCurse. Stacking the items and the PowerUp reaches about +280%, roughly **×3.8** [CALC].
- **Intent [DEV].** poncle introduced the Curse PowerUp in February 2022 as an option for experienced players [43].

**How veterans make runs harder [COMM]**

- They stack Curse and the modes and play the challenge stages.
- They chase achievements that demand it: 100,000 kills in a single run (13.1% have the Queen Sigma version), or surviving 30 minutes with no weapons in Inverse Green Acres (1.7%) [38].
- Ars Technica's DLC review notes the 100k-kill run needs Curse stacking [59].
- IGN describes players tying a hand behind their back on purpose [57].

---

## 8. The first-run experience

**The start**

- **What you have.** Only Antonio, only Mad Forest, and a pool of 7 weapons and 2 passives [31][14].
- **The first minute.**
  - The run opens with 10 bats; after that the game keeps at least 15 alive, topping up every second. They have 5 HP and Power 5, and the level-1 Whip (10 damage) one-shots them [11][13][16].
  - Level 2 costs 5 XP and level 5 costs 80, so the first four level-ups come in about a minute [1][CALC].
  - The first boss chest lands at 1:00 [11].

**Unlock ladder** [31]:

| Achievement | Unlocks |
|---|---|
| Level 5 | Wings |
| Level 10 | Crown |
| Survive 1 minute | Hollow Heart |
| Survive 10 minutes | Peachone |
| Survive 20 minutes | Pentagram |
| Level 20 in Mad Forest | Inlaid Library |
| Level 40 in Inlaid Library | Dairy Plant |
| Level 60 in Dairy Plant | Gallo Tower |
| Level 80 in Gallo Tower | Cappella Magna |

The stage gates (20 → 40 → 60 → 80) tell you which level poncle expects a successful run to reach on each stage.

**Beginner chests.** The first six chests are fixed at 1-1-3-1-1-5 [7]. In the first run, the 10:00 boss hands over a 5-item chest.

**The progression funnel** (share of Steam players who have ever done it) [38] [COMM]

| Milestone | Players |
|---|---|
| Survive 1 minute | 97.8% |
| Reach level 5 | 97.2% |
| Reach level 10 | 95.4% |
| Survive 10 minutes | 93.5% |
| Level 20 in Mad Forest | 88.4% |
| Survive 20 minutes | 84.0% |
| Level 40 in Inlaid Library | 78.5% |
| Kill the Hag (Inlaid Library, 25:00) | 77.7% |
| Kill the Giant Blue Venus (Mad Forest, 25:00) | 68.8% |
| Level 60 in Dairy Plant | 62.3% |
| Survive 30 minutes with Lama | 36.0% |
| Reach 31:00 in Mad Forest | 23.4% |

**How it feels [COMM]**

- **IGN.** The reviewer rarely got past 10 minutes in his early runs and needed many attempts to reach the 30-minute Reaper [56][57].
- **Ars Technica.** The first run is quite difficult and things ease as your roster grows [58].
- **Eurogamer.** Within five minutes you go from picking a path around two or three foes to roaring through waves [61].
- **Rock Paper Shotgun.** Five slow bats quickly became a hundred, then a hundred witches five minutes later. You can tell where you sit on the curve by whether you're running from enemies or toward them [62].

**Where new players die [CALC from DATA + COMM]**

- **Wave checkpoints:**
  - **5:00:** 150-HP Mudmen, the closing Flower Wall ring and a 500-HP / Power-20 Mantichana.
  - **7–9:00:** bat floods and 270-HP Giant Bats.
  - **10–11:00:** the Giant Mantichana (150×L), a 60-second ring, then 300 skeletons.
  - **12–15:00:** Werewolves at speed 130, plus Ghost swarms at speed 700 that shove enemies into you.
  - **16–20:00:** 500-HP / Power-20 Mummies and Mantichanas.
- **Where the Steam funnel drops.** The steepest falls are from surviving 10 minutes to surviving 20 (−9.5 points) and from 20 minutes to killing the 25:00 boss (−15.2 points).

**Shape of the power fantasy [COMM]**

- PC Gamer: careful build-crafting early pays off in an explosive, self-sustaining power fantasy in the last third of a run [60].
- IGN: once you're ahead, everything dies in one hit; once you fall behind, it becomes bullet-hell dodging [56][57].
- In this model, average players reach that "last third" after about 20:00 and strong players after about 12–15:00 [CALC].

---

## 9. Design intent, critiques, and VS's response

### 9.1 What poncle and Luca Galante have said [DEV]

**On balance.** The one direct quote in this report:

> "I don't care for game balance that much." (Luca Galante, PC Gamer, 30 Mar 2022) [51]

In the same interview he says:

- he wants every weapon viable and is fine with broken ones as long as they're fun;
- it's the player's choice to take the easy route or set their own challenge;
- the big planned features are a new layer of power creep (paraphrase) [51].

**No nerfs.** In February 2022 he said he had no plans to weaken anything. The only intervention was fixing a bug that made weapons stronger on high-refresh-rate monitors (NME, paraphrase) [52].

**Patch notes, paraphrased:**

| Date | Statement |
|---|---|
| Mar 2022 | Arcanas bring new viable builds and power creep [44] |
| Apr 2022 | He hopes players find new ways to break the game and slow it to a crawl, and wants buffs rather than nerfs [46] |
| Jan 2022 | Chests must be a purely positive thing [41] |
| Feb 2022 | The Curse PowerUp is for experienced players [43] |
| May 2022 | Unlocks and achievements stay tuned to vanilla stats and PowerUps (Curse excluded), so bonuses like Golden Eggs aren't assumed [47] |
| Sep 2022 | The only planned 1.0 nerf was Santa Water / La Borra, because it outclassed almost everything by an order of magnitude with little effort [49] |

**Where the loop came from**

- Spells you improve in simple ways (bigger, more projectiles, faster), laid on the simplest gameplay he could think of, a single-stick shooter [53].
- The prototype copied the mobile game Magic Survival. He had no vision; he added things to make it fun [51].
- His earlier work in the gambling industry shaped the slot-machine-style chest animations (Wikipedia, citing news.com.au) [54].

**The store page.** The developer pitches the game as letting your choices snowball against hundreds of monsters. His starting tips: take 2–3 weapons and level them one at a time; buy Armor and Luck PowerUps first; refund PowerUps often [39].

**Why 30 minutes.** I found no primary statement in the sources I could reach. The Noclip documentary has "Weapon Design" and "Content" chapters, but its transcript wasn't accessible [55].

### 9.2 Well-known critiques of the pacing [COMM]

- **IGN, early access (Feb 2022).** The challenge peters out. Permanent upgrades drain it, and there aren't enough ways to scale difficulty to match [56].
- **IGN, 1.0 (Nov 2022).** Being far ahead can last too long and turn into a bore while you wait for the end. Also: the game dares you to break its balance and celebrates when you do [57].
- **Ars Technica, game of the year (Oct 2022).** Strong builds usually finish well before 30:00, and the last part can be dull [58].
- **Ars Technica, DLC (Dec 2022).** Once the official goals are done, new self-imposed challenges are hard to find [59].
- **PC Gamer review (Oct 2022).** A lucky easy start that becomes a late-game steamroll drags; the speed and challenge modifiers and the secrets revived it [60].

### 9.3 What VS did about it [DATA/DEV]

It didn't steepen the default curve. Instead it kept adding **opt-in multipliers and goals**:

| Date | Change |
|---|---|
| Nov 2021 (v0.2.0) | Mad Forest Hyper [11] |
| Dec 2021 | "Difficulty spike adjustments" [40] |
| Jan 2022 | Chests stop giving unwanted items [41] |
| Feb 2022 | Curse PowerUp [43]; Hollow Heart and Pummarola bonuses doubled, i.e. *more* sustain [43] |
| Apr 2022 | Hurry [45]; Arcanas [46] |
| Oct 2022 (1.0) | Inverse and Endless [50] |
| Later | Limit Break, randomizers, challenge stages, and hundreds of achievements as goals [14][31] |

---

## 10. Synthesis: the pacing rules VS follows

**1. Early levels are cheap, and the per-level cost grows linearly with two one-off taxes.**

- Costs: 5 XP for level 2; +10 per level up to L20, +13 to L40, +16 after; +600 at L20 and +2,400 at L40, each softened by a temporary +100% Growth.
- Results: about 3–6 level-ups a minute for the first 5 minutes and 2–4 a minute mid-run.
- Level 10 arrives at about 2–3 minutes, level 20 at about 3:30–6:00 [1][CALC].

**2. XP per kill stays flat while HP climbs, so damage throughput sets the leveling speed.**

- Enemy XP is 1–3 (bosses 25–50) while regular HP goes 5 → 500.
- XP per 100 HP falls from 20 to about 0.6, and to 0.1 against Flower Walls.
- Leveling slows on its own whenever the player's damage stops outgrowing the roster [32][CALC].

**3. Each minute swaps the roster, alternating walls and floods every 1–3 minutes.**

- Mad Forest walls: 5:00 (150-HP Mudmen + ring + 500-HP boss), 16–20 (500-HP / Power-20 types), 21–24 (300 HP × Level walls).
- Floods: 11:00 (300 skeletons at 0.1 s, XP per 100 HP back up to 13.3, right after the first evolution chest) and 28–29 (300 HP × Level bats worth 30 XP each).
- The minimum rises 15 → 300 and the interval falls 1.0 → 0.1 s [11][12].

**4. Normal-mode enemies don't scale with time. Bosses and select late waves scale with *your level*.**

- Regular HP is fixed per type.
- Bosses are 50–250 HP × player level, Flower Walls 30×, late bats and Colossals 40–50×, and the Reaper 655,350×.
- Over-leveling buys less than it seems: the 20:00 boss has 12k HP for an average run and 22k for a strong one [13][32][CALC].

**5. The build fills at 50–90% of the run, depending on skill.**

- 77 picks = about 55–60 level-ups + about 22 chest items.
- Strong runs complete around 15:00 (about level 68); average runs around 25–27:00 (about level 58–60).
- The 30-minute cap leaves strong players 10–15 maxed minutes, which is VS's best-known weakness (§9.2) [CALC][58][57].

**6. The big power jumps come from chests, rationed by the clock.**

- About 17 boss chests per run, one every 1–3 minutes; 87% of them give 1 item.
- Evolutions only from boss chests at or after 10:00 (one each), and each roughly doubles a maxed weapon (Holy Wand 2×, Thousand Edge 2.9×).
- Arcanas arrive at 0:00, 11:00 and 21:00.
- Chests only level what you already chose, so they can't fill slots for you [7][8][9][22].

**7. Within one run, a weapon grows about 10–15× from level 1 to 8 and the whole build about 400–700×; the threat grows faster.**

- Regular HP ×100, HP on screen ×10,000+, enemy count ×20, contact damage ×4.
- Balance between player and threat holds only because levels and chests keep arriving at 2–4 per minute [CALC].

**8. Death comes from contact, not attrition.**

- Up to about 4 hits a second (240 ms i-frames) of 5–30 damage each; armor −1 per point with a floor of 1, topping out around 9.
- 100–150 starting HP; 0 base regeneration; chickens worth at most about 0.45 HP/s.
- Late danger is **geometric**: rings (Flower Wall events at 5, 10, 15 and 25), walls (300 HP × Level Flower Walls), swarms at speed 700 that shove the crowd into you, and the 300-enemy cap held at 0.1 s refills [11][25][26][CALC].

**9. The end is a hard time cap, not a difficulty peak.**

- At 30:00 the screen clears and the Reaper comes (655,350 HP × level, 65,535 damage, one more per minute).
- "Winning" means surviving to the cap. Endless is the opt-in alternative: +100% base HP, +50% spawns and +25% damage per cycle [10][14].

**10. Higher difficulty multiplies the same content and pays you to opt in.**

- Curse multiplies HP, speed, quantity and spawn frequency (up to about ×3.8 from items and the PowerUp).
- Hyper is about ×2 speed with ×1.25 minimums. Inverse is +200% HP plus +5% per minute (×4.5 by 30:00).
- Each pays in gold or Luck (+50% to +200% gold, +10–20% Luck).
- None are forced on the default curve [6][14].

**11. Onboarding is deliberately generous and unlock-paced.**

- New saves get a 9-item pool, fixed beginner chests (1-1-3-1-1-5) and unlocks at level 5, level 10, 1 minute, 10 minutes and 20 minutes.
- The first gate is level 20 in Mad Forest, which the model puts at about 5:00; 88.4% of Steam players have it.
- Later stages gate at levels 40, 60 and 80 [7][31][38].

**12. The designer accepts the solved late game: power fantasy first, challenge as an opt-in.**

- Galante says he doesn't care much about balance, keeps broken weapons if they're fun, and leaves challenge to the player; nerfs are reserved for outliers about 10× better than everything else [51][52][49].
- The late-run boredom critics describe is the known price [57][58][60].

### Ahead of or behind the threat? [CALC; main-weapon damage per hit estimated from §2]

| Time | Player (average / strong) | Estimated hit of the main weapon | Toughest regular enemy | Hits to kill | Boss HP (average / strong) | Position |
|---|---|---|---|---|---|---|
| **1:00** | L4 / L6; one weapon; 120 HP | 10–15 / 15–20 | Zombie, 10 HP, Power 10 | 1 / 1 | Glowing Bat 200 / 300 | **Ahead on kills**, fragile on contact |
| **5:00** | L19 / L29; 3–5 weapons at L3–6 | ≈35 / ≈60 | Green Mudman, 150 HP, Power 10 | 5 / 3 | Mantichana 500, plus a 30-second ring of 570 / 870-HP walls | **Behind**: the first designed wall |
| **10:00** | L30 / L45; 1–3 maxed weapons; first evolution | ≈50 / ≈70 | Green Mudman, 150 HP | 3 / 2–3 | Giant Mantichana 4,500 / 6,750, plus a 60-second ring | **Even**, then **ahead** at 11:00 (300 one-hit skeletons) |
| **20:00** | L49 / L87; average build ≈83% done, strong build complete with 4–6 evolutions | Holy Wand ≈45–55 per bolt; Hellfire ≈150–175 | Big Mummy, 500 HP, Power 20 | ≈10 / 3–10 | Giant Mummy 12,250 / 21,750 | **Even** (average) / **ahead** (strong) |
| **28–29:59** | L63–72 / L116–134 | same | Glowing / Silver Bat, 3,150–3,600 / 5,800–6,700 HP, 300 on screen | 60–80 / 35–130 | – | **Behind** on each bat, but worth 30 XP each |
| **30:00** | – | – | **Reaper**: 47M / 88M HP, 65,535 damage | – | – | **Out of reach**: the run ends |

**What stops the player being unkillable by 10:00?**

- About 50–70% of the build is in place: roughly 37–52 of the 77 picks.
- No evolution-tier sustain exists before the 10:00 chest.
- Base regeneration is 0 and armor is ≤6, against Power 10–20.
- A level-scaled boss and a 60-second ring arrive at 10:00.
- Then come the 300-skeleton flood (11:00), Werewolves at speed 130 (12–15) and push swarms (13:00) [11][CALC].

By 15–20:00 strong players are, in practice, nearly unkillable [57]. That is the gap VS fills with evolutions, Arcanas, HP × Level and the hard cap.

---

## 11. Notes for mapping to D2 Survivors (my inference, not VS data)

- **Same build size, same run length.** VS also has 6+6 slots (L8 / L5), so 77 picks, and also 30 minutes. A D2S run where "everything is maxed by mid-run" for *all* players is pacing like VS's *strong* profile: build done around 15:00, about level 68. VS's *average* player doesn't finish until 25–27:00.
- **Fast early levels are normal.** VS reaches level 10 in about 2–3 minutes too. What keeps those levels from feeling too strong is the small power per pick (+5 damage, +1 projectile, +10% from a passive) against 1–15-HP enemies, followed by a hard HP wall at 5:00 (×10–30 enemy HP).
- **HP must climb about ×100 within one difficulty.** In VS it does (5 → 500 by 16–17:00), with roughly ×10,000 HP on screen and ×4 contact damage. If D2S monsters keep roughly their act-1 HP while the player multiplies output about 400×, the late game will feel like "level-1 monsters".
- **VS's harder tiers are multipliers.** If Nightmare and Hell are meant to feel harder, VS's reference points are: Curse multiplies HP, speed, count and frequency together; Inverse is ×3 HP plus +5% per minute; Endless adds +100% base HP, +50% spawns and +25% damage per cycle. Each also gets HP × Level bosses.
- **AFK-proof late game.** VS relies on contact damage with a hit floor of 1, about 4 hits a second, an armor ceiling of about 9, 0 base regeneration, rings and walls that trap, and the hard Reaper at the end. Even so, VS players can AFK strong builds late. The only full answer VS has is the time cap plus opt-in difficulty.

---

## Appendix A: model and formulas [CALC]

1. **XP curve.**
   - cost(L) = 5 + 10·min(L−1, 19) + 13·max(0, min(L−20, 20)) + 16·max(0, L−40), plus 600 at L20 and 2,400 at L40.
   - Raw gem XP divides cost(L) by (Growth + 1.0) at L20 and L40, and by Growth otherwise.
   - This is the step rule from [1]; it equals the wiki's `calcXp` [2].
2. **Wave XP and HP.** Each minute's average XP and HP take the wave's enemy types with equal weight (§5.2 and §5.3 tables, stats from [32]). HP × Level types are evaluated at the model's player level at the start of that minute.
3. **Kill-rate profiles (kills per minute, minute 0 → 29).** These are my assumptions; they follow the wave minimums and drop where waves bring tanky enemies.
   - **Average:** 100, 250, 420, 540, 540, 360, 540, 780, 780, 600, 500, 1200, 700, 1000, 700, 800, 700, 400, 600, 700, 700, 900, 800, 900, 900, 600, 700, 1000, 300, 300 (≈19.3k in total). Gem collection 0.6, Growth 1.0. It reproduces the wiki screenshot's 8:22 data point: 3,816 modelled kills and L27, against 3,867 kills and L26 [35].
   - **Strong:** 140, 330, 560, 700, 700, 520, 750, 1000, 1000, 850, 800, 2100, 1250, 1700, 1250, 1450, 1350, 900, 1250, 1350, 1450, 1800, 1650, 1900, 1900, 1350, 1550, 2200, 600, 600 (≈35.0k in total). Gem collection 0.85, Growth 1.4. It reproduces the Results screenshot: 34,805 kills and L131 by 31:08 [36], against L134 in the model.
   - Boss XP (25–50 for about 17 bosses) is ignored because it is under 2% of the total.
4. **Chests.** For each roll, P(roll) = min(1, chance × totalLuck). Expected items = 5·P5 + 3·(1−P5)·P3 + (1−P5)·(1−P3)·P1 + the base level's item count × P(every roll fails). The treasure configs come from the stage wave tables [11][12].
5. **DPS proxies.**
   - Damage × count ÷ cooldown.
   - King Bible adds × speed × uptime.
   - Area changes are reported separately.
   - Crits are counted only where the weapon has them by default.
6. **Uncertainty.**
   - The XP totals are ±15% above level 21 (§1.1 caveat).
   - The kill rates are fitted to only two runs, so treat the levels-by-minute table as ±15%. The *shape* (fast early, about 2–4 levels a minute mid-run, a late spike) is more reliable than any single cell.

## Appendix B: sources

All wiki pages are on the official Vampire Survivors wiki and were read as raw wikitext on 2026-10-17.

**Official wiki: mechanics and data**

1. Level up: https://vampire.survivors.wiki/w/Level_up
2. Module:Experience (the wiki's XP calculator code): https://vampire.survivors.wiki/w/Module:Experience
3. Experience Gem: https://vampire.survivors.wiki/w/Experience_Gem
4. Growth: https://vampire.survivors.wiki/w/Growth
5. Luck: https://vampire.survivors.wiki/w/Luck
6. Curse: https://vampire.survivors.wiki/w/Curse
7. Treasure Chest: https://vampire.survivors.wiki/w/Treasure_Chest
8. Evolution: https://vampire.survivors.wiki/w/Evolution
9. Arcanas: https://vampire.survivors.wiki/w/Arcanas
10. The Reaper: https://vampire.survivors.wiki/w/The_Reaper
11. Mad Forest (infobox, stage items, wave table): https://vampire.survivors.wiki/w/Mad_Forest
12. Inlaid Library: https://vampire.survivors.wiki/w/Inlaid_Library
13. Enemies (spawning, caps, HP × Level, map events): https://vampire.survivors.wiki/w/Enemies
14. Stages (modes, stage modifiers, unlock requirements): https://vampire.survivors.wiki/w/Stages
15. Weapons: https://vampire.survivors.wiki/w/Weapons and Passive items: https://vampire.survivors.wiki/w/Passive_items
16. Whip: https://vampire.survivors.wiki/w/Whip
17. Magic Wand: https://vampire.survivors.wiki/w/Magic_Wand
18. Knife: https://vampire.survivors.wiki/w/Knife
19. Garlic: https://vampire.survivors.wiki/w/Garlic
20. King Bible: https://vampire.survivors.wiki/w/King_Bible
21. Fire Wand: https://vampire.survivors.wiki/w/Fire_Wand
22. Evolved weapons:
    - https://vampire.survivors.wiki/w/Holy_Wand
    - https://vampire.survivors.wiki/w/Thousand_Edge
    - https://vampire.survivors.wiki/w/Hellfire
    - https://vampire.survivors.wiki/w/Unholy_Vespers
    - https://vampire.survivors.wiki/w/Bloody_Tear
    - https://vampire.survivors.wiki/w/Soul_Eater
23. Passives:
    - https://vampire.survivors.wiki/w/Spinach
    - https://vampire.survivors.wiki/w/Empty_Tome
    - https://vampire.survivors.wiki/w/Candelabrador
    - https://vampire.survivors.wiki/w/Duplicator
    - https://vampire.survivors.wiki/w/Bracer
    - https://vampire.survivors.wiki/w/Crown
    - https://vampire.survivors.wiki/w/Clover
    - https://vampire.survivors.wiki/w/Pummarola
    - https://vampire.survivors.wiki/w/Hollow_Heart
    - https://vampire.survivors.wiki/w/Armor_(item)
    - https://vampire.survivors.wiki/w/Tirajis%C3%BA
24. Curse items:
    - https://vampire.survivors.wiki/w/Skull_O%27Maniac
    - https://vampire.survivors.wiki/w/Torrona%27s_Box
25. Player stats:
    - https://vampire.survivors.wiki/w/Armor_(stat)
    - https://vampire.survivors.wiki/w/Max_Health
    - https://vampire.survivors.wiki/w/Recovery
    - https://vampire.survivors.wiki/w/Revival
    - https://vampire.survivors.wiki/w/Invulnerability_Time
    - https://vampire.survivors.wiki/w/Magnet
    - https://vampire.survivors.wiki/w/Player_stats
26. Pickups:
    - https://vampire.survivors.wiki/w/Floor_Chicken
    - https://vampire.survivors.wiki/w/Light_source
    - https://vampire.survivors.wiki/w/Little_Heart
    - https://vampire.survivors.wiki/w/Big_Coin_Bag
    - https://vampire.survivors.wiki/w/Vacuum
27. Characters:
    - https://vampire.survivors.wiki/w/Antonio_Belpaese
    - https://vampire.survivors.wiki/w/Imelda_Belpaese
    - https://vampire.survivors.wiki/w/Gennaro_Belpaese
    - https://vampire.survivors.wiki/w/Poe_Ratcho
    - https://vampire.survivors.wiki/w/Suor_Clerici
    - https://vampire.survivors.wiki/w/Krochi_Freetto
    - https://vampire.survivors.wiki/w/Arca_Ladonna
    - https://vampire.survivors.wiki/w/Dommario
    - https://vampire.survivors.wiki/w/Lama_Ladonna
28. PowerUps:
    - https://vampire.survivors.wiki/w/PowerUps
    - https://vampire.survivors.wiki/w/Might
    - https://vampire.survivors.wiki/w/Cooldown
    - https://vampire.survivors.wiki/w/Area
    - https://vampire.survivors.wiki/w/Amount
    - https://vampire.survivors.wiki/w/Speed
    - https://vampire.survivors.wiki/w/Duration
    - https://vampire.survivors.wiki/w/Move_Speed
    - https://vampire.survivors.wiki/w/Greed
29. Rerolls, skips, banishes, seals:
    - https://vampire.survivors.wiki/w/Reroll
    - https://vampire.survivors.wiki/w/Skip
    - https://vampire.survivors.wiki/w/Banish
    - https://vampire.survivors.wiki/w/Seal
30. Limit Break: https://vampire.survivors.wiki/w/Limit_Break
31. Achievements / Unlocks (including items unlocked by default): https://vampire.survivors.wiki/w/Achievements
32. Enemy stat boxes:
    - https://vampire.survivors.wiki/w/Pipeestrello
    - https://vampire.survivors.wiki/w/Zombie
    - https://vampire.survivors.wiki/w/Skeleton
    - https://vampire.survivors.wiki/w/Ghost
    - https://vampire.survivors.wiki/w/Mudman
    - https://vampire.survivors.wiki/w/Mantichana
    - https://vampire.survivors.wiki/w/Giant_Bat
    - https://vampire.survivors.wiki/w/Werewolf
    - https://vampire.survivors.wiki/w/Big_Mummy
    - https://vampire.survivors.wiki/w/Venus
    - https://vampire.survivors.wiki/w/Flower_Wall
    - https://vampire.survivors.wiki/w/Dust_Elemental
    - https://vampire.survivors.wiki/w/Musc_Musc
    - https://vampire.survivors.wiki/w/Mummy
    - https://vampire.survivors.wiki/w/Testa_di_Mano
    - https://vampire.survivors.wiki/w/Sneaky_Head
    - https://vampire.survivors.wiki/w/Lionhead
    - https://vampire.survivors.wiki/w/Undead_Witch
    - https://vampire.survivors.wiki/w/Undead_Sassy_Witch
    - https://vampire.survivors.wiki/w/Skullone
    - https://vampire.survivors.wiki/w/Merdusa
    - https://vampire.survivors.wiki/w/Nesufritto
    - https://vampire.survivors.wiki/w/Hag
33. Crimson Shroud: https://vampire.survivors.wiki/w/Crimson_Shroud and Laurel: https://vampire.survivors.wiki/w/Laurel
34. Golden Egg: https://vampire.survivors.wiki/w/Golden_Egg

**Real-run screenshots on the wiki**

35. Mad Forest gameplay (08:22, LV 26, 3,867 kills): https://vampire.survivors.wiki/w/File:Mad_Forest_gameplay.jpg
36. Results (Mad Forest Hyper, Antonio, 31:08, LV 131, 34,805 kills): https://vampire.survivors.wiki/w/File:Results.png
37. Maxed level-up (28:53, 14,970 kills; Big Coin Bag +25 gold, Floor Chicken +30 HP): https://vampire.survivors.wiki/w/File:Level_Up_with_max_weapons_and_passives.jpg

**Steam**

38. Global achievement percentages, app 1794680, fetched 2026-10-17: https://steamcommunity.com/stats/1794680/achievements (data from https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=1794680)
39. Store page (developer description and starting tips): https://store.steampowered.com/app/1794680/Vampire_Survivors/

**Patch notes (Steam announcements, mirrored on the wiki)**

40. Patch 0.2.4, 24 Dec 2021: https://vampire.survivors.wiki/w/Updates/Patch_0.2.4:_Tweaks_and_minor_content_update
41. Patch 0.2.7, 10 Jan 2022: https://steamcommunity.com/games/1794680/announcements/detail/3140697776604238526
42. Patch 0.2.12, 13 Feb 2022: https://vampire.survivors.wiki/w/Updates/Patch_0.2.12_-_small_update
43. Patch 0.2.13, 19 Feb 2022: https://steamcommunity.com/games/1794680/announcements/detail/3131694291128838803
44. Development Roadmap Overview, 24 Mar 2022: https://steamcommunity.com/games/1794680/announcements/detail/3131696199131643255
45. Patch 0.4.2, 5 Apr 2022: https://steamcommunity.com/games/1794680/announcements/detail/3215014689196568013
46. Patch 0.5.0, 12 Apr 2022: https://steamcommunity.com/games/1794680/announcements/detail/3220644827975316292
47. Patch 0.6.1, 23 May 2022: https://steamcommunity.com/games/1794680/announcements/detail/3220648787241246283
48. Patch 0.7.3, 23 Jun 2022: https://vampire.survivors.wiki/w/Updates/Patch_0.7.3
49. v1.0 Release Date & Information, 29 Sep 2022: https://steamcommunity.com/games/1794680/announcements/detail/3370402903772184202
50. Patch 1.0, 20 Oct 2022: https://vampire.survivors.wiki/w/Updates/Patch_1.0

**Interviews**

51. Rich Stanton, PC Gamer, 30 Mar 2022, "Vampire Survivors creator 'didn't have a vision'…": https://www.pcgamer.com/vampire-survivors-creator-didnt-have-a-vision-when-he-started-making-the-game-that-allowed-him-to-quit-his-job/
52. Andy Brown, NME, 3 Feb 2022: https://www.nme.com/features/gaming-features/vampire-survivors-creator-luca-galante-talks-quitting-his-job-to-fulfil-his-promise-3153107
53. Barclays Games & Esports, 10 Aug 2022: https://games.barclays/resource-hub/games/industry-insights/how-vampire-survivors-became-a-hit-when-creator-poncle-was-ready-to-give-up/
54. Wikipedia, "Vampire Survivors", Development section: https://en.wikipedia.org/wiki/Vampire_Survivors. It cites news.com.au, 23 Feb 2022, which I couldn't fetch: https://www.news.com.au/technology/gaming/creator-of-addictive-4-game-vampire-survivors-was-gambling-industry-programmer/news-story/3a58941869837cd1b03b73c07798f050
55. Noclip, "The Making of Vampire Survivors" (chapter list only): https://www.youtube.com/watch?v=XQVdR8mJrds

**Reviews**

56. Dan Stapleton, IGN early-access review, 11 Feb 2022: https://www.ign.com/articles/vampire-survivors-review
57. Dan Stapleton, IGN 1.0 review, Nov 2022: https://www.ign.com/articles/vampire-survivors-1-review
58. Aaron Zimmerman, Ars Technica, game of the year, 20 Oct 2022: https://arstechnica.com/gaming/2022/10/vampire-survivors-a-cheap-minimalistic-indie-game-is-my-game-of-the-year/
59. Kyle Orland, Ars Technica, DLC review, 15 Dec 2022: https://arstechnica.com/gaming/2022/12/vampire-survivors-first-dlc-offers-some-enjoyable-but-diminishing-returns/
60. Ted Litchfield, PC Gamer review, 27 Oct 2022: https://www.pcgamer.com/vampire-survivors-review/
61. Christian Donlan, Eurogamer review, 24 Oct 2022: https://www.eurogamer.net/vampire-survivors-review-near-endless-rpg-popcorn
62. Graham Smith, Rock Paper Shotgun, 25 Jan 2022: https://www.rockpapershotgun.com/vampire-survivors-is-a-pure-hit-of-dopamine
