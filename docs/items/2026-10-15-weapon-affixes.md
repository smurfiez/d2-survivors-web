# D2's weapon affixes, 2026-10-15 (HOR-227)

HOR-223 made affixes roll only on the item types their magicprefix.txt / magicsuffix.txt rows allow. The game had few
weapon affixes, so after that a plain bow, axe, sword or mace rolled only "of Regeneration" as a suffix. This change
adds D2 1.14's weapon affixes, row by row, with D2's numbers.

## What is added

Every expansion row (version 1 or 100, spawnable) that can roll on one of the game's weapon bases, from the 1.14d
tables (`weaponAffixes()` in `src/game/items.ts`). Each row keeps its D2 Name, level, maxlevel, frequency, group, rare
column, itype/etype and values. Where a row also allows circlets, rings or amulets, those can roll it too, as in D2.

| Table, group (mod code) | Rows | Stat |
|---|---|---|
| magicprefix 105 (`dmg%`) | Jagged 10-20, Deadly 21-30, Vicious, Brutal, Massive, Savage, Merciless 81-100, Ferocious 101-200, Cruel 201-300 (twice: lvl 51 magic only, lvl 56 frequency 1) | +% Enhanced Damage |
| magicprefix 137 (`cold-min`/`cold-max`) | Snowflake, Shivering, Boreal, Hibernal | Adds X-Y Cold Damage |
| magicprefix 138 (`fire-min`/`fire-max`) | Ember, Smoldering, Smoking, Flaming, Scorching | Adds X-Y Fire Damage |
| magicprefix 139 (`ltng-min`/`ltng-max`) | Static, Glowing, Buzzing, Arcing, Shocking | Adds X-Y Lightning Damage |
| magicsuffix 7 (`swing1-3`) | of Readiness 10, of Alacrity 20, of Swiftness 30, of Quickness 40 | +% Increased Attack Speed |
| magicsuffix 10 (`cold-min`/`cold-max`, `dmg-cold`) | of Frost (two rows), of the Icicle, of the Glacier, of Winter | Adds X-Y Cold Damage |
| magicsuffix 12 (`fire-min`/`fire-max`, `dmg-fire`) | of Flame (two rows), of Fire, of Burning, of Incineration | Adds X-Y Fire Damage |
| magicsuffix 13 (`ltng-min`/`ltng-max`, `dmg-ltng`) | of Shock (two rows), of Lightning, of Thunder, of Storms | Adds X-Y Lightning Damage |
| magicsuffix 14 (`dmg-max`) | of Craftsmanship, of Quality, of Maiming, of Slaying, of Gore, of Carnage, of Slaughter, of Butchery, of Evisceration | +N to Maximum Damage |
| magicsuffix 15 (`dmg-min`) | of Worth, of Measure, of Excellence, of Performance, of Transcendence | +N to Minimum Damage |
| magicsuffix 27 (`lifesteal`) | of the Leech 4-5, of the Locust 6-7, of the Lamprey 8-9 | % Life Stolen Per Hit |
| magicsuffix 28 (`manasteal`) | of the Bat 4-5, of the Wraith 6-7, of the Vampire 8-9 | % Mana Stolen Per Hit |

The rows that say `mele` (of the Locust, of Swiftness, of Winter, of Storms and others) stay off bows, as in D2.

**Not added:**
- **Crushing Blow, Deadly Strike, Open Wounds.** D2 1.14 has no magic affix for any of them; they come only from
  uniques, sets, runewords and crafted items. The uniques already carry them (HOR-164), and their combat is now
  unit-tested (`tests/strikes.test.ts`).
- **Poison** (of Blight, Septic...) and **Attack Rating** (Bronze...). Neither was asked for. HOR-230 adds them (see
  below).
- **The jewellery, glove and circlet-only rows of the same names**, such as of the Leech on rings or of Alacrity on
  gloves. They are separate rows, which HOR-230 adds (see below).

## How they roll, D2's way

- **Affix level.** D2 holds an affix's level and maxlevel to the item's affix level, not its item level
  (`affixLevel`). For a base with a magic lvl (staves, wands and orbs 1; circlets 3, 8, 13, 18), it is the item level
  plus that. For any other base, it is the item level less half the base's qlvl, or twice the item level less 99 once
  that is more. The item level counts as at least the qlvl, and the affix level is at most 99. So an elite base at a
  low item level rolls low affixes, as in D2: a Berserker Axe at item level 85 has affix level 71, and Scorching (77)
  never rolls on it.
- **Groups.** An item has at most one affix of each D2 group. Each table numbers its own groups, so a fire prefix and
  a fire suffix can go together ("Ember Berserker Axe of Burning"), and their damage adds up on one line.
- **Rare column.** A blank one (Cruel's level-51 row, of Butchery, of Evisceration) never rolls on a rare.
- **Choice.** HOR-223's rule still picks the stat first, each as likely as the next. The class's +skills count as one
  stat, and so (new) does an element's added damage, so D2's three elements don't crowd out everything else. Within
  the stat, D2's rows are then picked by D2's frequency. Jagged (9) comes more often than Cruel (5, plus 1), as in D2.
  This game's own affixes still take one of their three strongest tiers that minute.

## What they do

The new stats are D2's own (`enhancedDamage`, `minDamage`, `maxDamage`, each element's min and max, `attackSpeed`,
`manaLeech`), so tooltips and the character screen word them as D2 does. Uniques' D2 properties now land on the same
stats, and `gearTotals` turns both into what HOR-164 tuned them to. No number changed:

| D2 property | Does here |
|---|---|
| +% Enhanced Damage | 0.4× as much Attack Damage (on a caster's weapon, nothing) |
| +min / +max damage, an element's added damage | Half of the min plus half of the max: the average, as flat damage, which adds Attack Damage through the weapon's square root |
| Increased Attack Speed | Half as much Faster Cast Rate (attacks share spells' cooldowns here) |
| Mana Stolen Per Hit | 1 Faster Cast Rate a point (itemStats.ts MANA_INCOME) |
| Life Stolen Per Hit | Heals that share of a physical blow's damage, at half for this game's life scales (strikes.ts) |

## Where it shows

- **Hover box.** It uses D2's words and descpriority order: "+20% Increased Attack Speed", "+15% Enhanced Damage",
  "+3 to Maximum Damage", "Adds 1-5 Fire Damage" (or "+3 Cold Damage" when min and max are the same), "5% Life Stolen
  Per Hit".
- **Character screen.** It sums the working gear's Enhanced Damage, min and max damage, each element's damage, Increased
  Attack Speed, Life and Mana Stolen, Crushing Blow, Deadly Strike (with its per-level share) and Open Wounds, listing
  only those the gear has (`gearProperties`). D2's stats panel has no free box for them, so it lists them in the hover
  over its last free box (Attack Damage's).

## Rates

Over 4,000 magic rolls each (`rollBase`, the playing class finding them):

| Base, item level | Affix names seen | of Regeneration | Enhanced Damage | Elemental | Leech (life, mana) | Attack speed | +min / +max | Class +skills |
|---|---|---|---|---|---|---|---|---|
| Long Bow 22 (Amazon) | 27 | 9% | 21% | 10% | 9%, 10% | 10% | 10%, 9% | 22% |
| Long War Bow 80 (Amazon) | 55 | 10% | 16% | 26% | 9%, 9% | 11% | 9%, 10% | 17% |
| Double Axe 22 (Barbarian) | 31 | 9% | 22% | 9% | 10%, 10% | 10% | 10%, 11% | 23% |
| Berserker Axe 80 (Barbarian) | 70 | 10% | 16% | 25% | 9%, 10% | 10% | 9%, 9% | 16% |
| Broad Sword 22 (Paladin) | 29 | 9% | 22% | 9% | 10%, 9% | 10% | 10%, 9% | 23% |
| Phase Blade 80 (Paladin) | 67 | 10% | 17% | 25% | 9%, 9% | 10% | 9%, 10% | 17% |

Before, every magic bow, axe or sword with a suffix had "of Regeneration". Now weapons have more prefixes to choose
from, so class +skills land on fewer of them. HOR-145's class-aware drop rates are unchanged (the drops test still
holds).

## HOR-230: the same rows on jewellery and armour, poison and Attack Rating

HOR-230 adds, in the same way (`weaponAffixes()`, D2's level, maxlevel, frequency, group, rare column, itype/etype and
numbers on every row), every other expansion row of those groups for an item type the game has, and the poison and
Attack Rating groups. The jewel and charm rows (`jewl`, `scha`, `mcha`, `lcha`) are left out: the game has neither.

| Table, group (mod code) | Rows added: Name lvl (maxlevel) frequency, values, item types |
|---|---|
| magicsuffix 27 (`lifesteal`) | of the Leech 14 f4 3-4, of the Locust 47 f4 5-6, of the Lamprey 77 f4 7-8 (`ring,circ`); of the Leech 34 f4 3 (`glov`); of the Leech 24 f2 2-3, of the Locust 57 f2 4-5, of the Lamprey 85 f2 6 (`amul`) |
| magicsuffix 28 (`manasteal`) | of the Bat 15 f4 3-4, of the Wraith 58 f4 5-6, of the Vampire 78 f4 7-8 (`amul,circ`); of the Bat 35 f4 3 (`glov`); of the Bat 25 f2 2-3, of the Wraith 58 f2 4-5, of the Vampire 86 f2 6 (`ring`) |
| magicsuffix 7 (`swing1`, `swing2`) | of Readiness 20 f2 10, of Alacrity 43 f4 20 (`glov`) |
| magicsuffix 14 (`dmg-max`) | of Maiming 42 f4 3-4 (`shld,ring,amul`); circlets: of Craftsmanship 1 (7) 1-2, 8 (14) 2-3, 15 4-5; of Quality 23 (29) 6-7, 30 7-8; of Maiming 37 (44) 9-10 and 45 11-12, both magic only; all f4 |
| magicsuffix 15 (`dmg-min`) | of Worth 15 2-3, of Measure 37 4-5, of Excellence 59 6-9, of Performance 81 10-13 (magic only); all f4, `ring,amul,circ` |
| magicsuffix 10 (`cold-min`/`cold-max`) | of Frost 55 f2 1/3-6 (`belt,amul`); its cold-len does nothing here and is left out |
| magicsuffix 12 (`fire-min`/`fire-max`) | of Flame 40 f2 1/2-6 (`glov,ring,amul`) |
| magicsuffix 13 (`ltng-min`/`ltng-max`) | of Shock 50 f2 1/11-23 (`boot,ring,amul`) |
| magicprefix 140 (`dmg-pois`) | Septic 1 f3 31 over 50 frames (`weap,circ`), Envenomed 10 f2 41/75, Corosive (D2's spelling) 20 f1 205/100, Toxic 35 f1 308/125, Pestilent 50 f1 470/150 (magic only), all but Septic `weap` |
| magicsuffix 16 (`dmg-pois`) | of Blight 1 (4) f4 8/50 (`weap -scep,staf,orb`), of Blight 5 f5 24/75, of Venom 15 f4 54/100, of Pestilence 25 f3 103/125 (`weap,circ -rod,orb`), of Anthrax 33 f2 171/150 (`weap -rod,orb`), of Blight 45 f2 171/75 (`ring,amul`) |
| magicprefix 110 (`att`) | Bronze 1 f8 10-20 (`weap,ring,glov,amul,circ`), Iron 4 f8 21-40, Steel 8 f7 41-60, Silver 12 f7 61-80, Gold 17 f6 81-100, Platinum 22 f6 101-120 (`weap,ring,circ`), Meteoric 27 f5 121-150, Strange 32 f5 151-300, Weird 37 f4 301-450 (magic only) (`weap`); all `-staf,wand,orb` |

**Not added:** magicprefix group 111 (`att` with `dmg%`: Sharp, Fine, Warrior's, Soldier's, Knight's, Lord's, King's,
Master's, Grandmaster's). Four of its names are this game's +% Damage prefixes, which HOR-232 decides. Nor of Light
and of Radiance (group 25, Light Radius with a little Attack Rating). Since HOR-232 group 111 is in, D2's rows in the
place of this game's Fine to King's: [2026-10-15-armour-affixes.md](2026-10-15-armour-affixes.md).

### Poison

A poison affix is D2's own two stats since HOR-235: `poisonMinDamage` (mod1min) carrying the row's length in frames
(mod1param) as `length`, and `poisonMaxDamage` (mod1max) beside it, each poison a frame in 256ths. A voodoo head's
automagic poison (automagic.txt group 305: pois-min, pois-max, pois-len) and a unique's poisonmindam, poisonmaxdam and
poisonlength land on the same two. The hover line is D2's: `strModPoisonDamage`, "+21 Poison Damage over 4 Seconds"
(of Venom: 54 × 100 ÷ 256 = 21, 100 frames ÷ 25 = 4 s), or `strModPoisonDamageRange` when min and max differ, as a
head's do: "Adds 2-7 Poison Damage over 3 Seconds" for a Preserved Head's first row (8-24 over 75 frames), where
HOR-230 still read "+5 Average Damage". A unique's own box already used D2's strings and is unchanged.

All poison adds up as D2 adds it (`poisonOf`): the rates add, and poison_count, one for each min, averages the lengths.
So Septic plus of Venom on one item is 85 a frame over 75 frames, "+25 Poison Damage over 3 Seconds", and a head beside
a poison weapon, or a unique beside a magic ring, add up the same way. What poison does is unchanged: its dose, the
average of min and max, as flat damage. Every single item does exactly what it did (checked over 14,460 seeded rolls of
heads, poison weapons and jewellery, and the three poison uniques with D2's tables). Only worn poisons of different
lengths now give another dose together than apart, as in D2: a short weak one beside a long strong one lowers it
(Pestilent's 275 over 6 s with a Preserved Head's 2-7 over 3 s is 210-217 over 5 s, where they made 280 as flat damage
before), a long weak one beside a short strong one raises it. The character screen lists the gear's poison ("Poison
Damage 2-7 over 3 seconds").

**Saves.** `readItem` takes a `length` only on `poisonMinDamage` (and HOR-230's `poisonDamage`), a whole number of
frames from 1 to 511 (poisonlength's 9 save bits), requires one there, rejects negative poison and wants one
`poisonMaxDamage` for each `poisonMinDamage`. Older saves are brought up to date (`upgradeItem`, for save codes and the
browser's save alike): HOR-230's single `poisonDamage` becomes the pair with min = max; a head saved with its poison as
two auto `flatDamage` mods takes the poison mods of the automagic row whose numbers they are (one that matches no row
keeps its flat damage); a unique works its mods out again from its stats, as it always has.

Poison counts as an element in the stat-first choice, like fire, cold and lightning.

### Attack Rating

A Bronze-to-Weird prefix is `attackRatingPoints`, "+N to Attack Rating" as D2 words it. Uniques' and the auric
shields' `tohit` now land on the same stat. `gearTotals` turns it into the existing `attackRating`, a quarter of a
percent a point (itemStats.ts `AR_PER_POINT`), which crits as before. So the auric shields' automagic Attack Rating now
reads "+30 to Attack Rating" rather than "+8% Bonus to Attack Rating". The character screen lists the gear's Attack
Rating points.

### Rates

Over 4,000 magic rolls each (`rollBase`), the share with each property:

| Base, item level (finder) | Affix names | Life leech | Mana leech | IAS | +min | +max | Attack Rating | Poison | Elemental | Enhanced Damage | Regeneration | Life |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ring 30 (Paladin) | 20 | 7% | 7% | — | 7% | 7% | 35% | — | — | — | 7% | 7% |
| Ring 80 (Paladin) | 29 | 6% | 7% | — | 7% | 6% | 33% | 2% | 4% | — | 6% | 6% |
| Amulet 30 (Sorceress) | 29 | 7% | 7% | — | 7% | 7% | 22% | — | — | — | 6% | 7% |
| Amulet 80 (Sorceress) | 39 | 6% | 7% | — | 7% | 7% | 23% | 2% | 5% | — | 6% | 6% |
| Chain Gloves 30 (Amazon) | 17 | — | — | 17% | — | — | 23% | — | — | — | 17% | — |
| Chain Gloves 80 (Amazon) | 21 | 9% | 10% | 10% | — | — | 23% | — | 9% | — | 10% | — |
| Circlet 30 (Druid) | 51 | 6% | 6% | — | 7% | 5% | 11% | 9% | 8% | 11% | 6% | 6% |
| Diadem 85 (Druid) | 59 | 6% | 6% | — | 6% | 6% | 11% | 8% | 9% | 11% | 6% | 5% |

A ring or an amulet has few prefixes here (Fortuitous, and an amulet its class's +skills), so under the stat-first
choice Bronze to Platinum take half of a ring's prefixes and about a third of an amulet's. Before, every prefixed ring
was Fortuitous.

The weapons, as in the HOR-227 table above, now also roll Attack Rating and poison prefixes:

| Base, item level (finder) | Affix names | of Regeneration | Enhanced Damage | Elemental | Poison | Attack Rating | Leech (life, mana) | Attack speed | +min / +max | Class +skills |
|---|---|---|---|---|---|---|---|---|---|---|
| Long Bow 22 (Amazon) | 38 | 10% | 14% | 8% | 14% | 13% | 10%, 10% | 9% | 9%, 9% | 14% |
| Long War Bow 80 (Amazon) | 73 | 9% | 14% | 16% | 7% | 13% | 10%, 9% | 10% | 8%, 10% | 15% |
| Double Axe 22 (Barbarian) | 42 | 10% | 13% | 7% | 16% | 14% | 10%, 10% | 10% | 9%, 11% | 13% |
| Berserker Axe 80 (Barbarian) | 88 | 10% | 14% | 17% | 6% | 13% | 10%, 9% | 9% | 10%, 9% | 13% |
| Broad Sword 22 (Paladin) | 40 | 9% | 13% | 7% | 14% | 14% | 11%, 9% | 10% | 10%, 9% | 14% |
| Phase Blade 80 (Paladin) | 85 | 9% | 14% | 17% | 6% | 13% | 10%, 9% | 10% | 10%, 9% | 13% |

Class +skills land on 13–15% of these weapons, down from 16–23%, as weapons gained two prefix stats. Low-level weapons
roll poison more than the other elements because the elements' prefixes start at level 25 and the poison prefixes at
1. HOR-145's class-aware drop test still passes.

## HOR-281: the class's +skills keep HOR-223's share of a prefix

HOR-227's and HOR-230's prefix families (Enhanced Damage, the elements with poison, Attack Rating) came in on the same
footing as the class's +skills family, so its share of a prefix fell: from a half to a fifth on a weapon at item level
32, from a half to a third on an amulet, from all to a half on an orb. The Sorceress, whose damage is all +skills, lost
the most.

- **Prefixes.** When the class's +skills family can roll, a prefix is that family with the chance HOR-223 gave it:
  1 / (1 + the number of this game's own prefix stats the base takes at that item level). D2's rows don't count. Otherwise
  it is one of the other families, D2's included, each as likely as the next. A weapon's +skills are a half of its
  prefixes again (beside +% Damage), an amulet's a half (beside Fortuitous; Bronze and Fortuitous a quarter each), a
  circlet's a third, and an orb's, a staff's or a wand's every prefix (no stat of this game's own there). A rare's second
  prefix rolls the same way, so a rare weapon carries +skills about 81% of the time, not every time as before the batch.
- **Suffixes, and a base no class affix fits:** unchanged.

20,000 `rollItem` drops for each class (100,000 here), Magic Find 0, at HOR-220's endgame check's levels: before the
batch (29b5687) at minutes 17 and 22, main and this change at item levels 23 and 27. "Rolled" leaves out automagic (an
Amazon bow's or spear's own tab). Any +skills on weapons follows which bases drop since HOR-220 as much as their
affixes, so the rolled share is the one to compare.

| Class | Share of drops with… | Before | Main | After |
|---|---|---|---|---|
| Amazon | +class or +all skills | 2.7% / 2.6% | 1.7% / 1.8% | 2.6% / 2.6% |
| Amazon | +own tree | 6.4% / 7.0% | 5.5% / 4.0% | 6.8% / 5.5% |
| Amazon | any +skills, amulets | 38.9% / 37.6% | 25.2% / 25.6% | 37.1% / 36.9% |
| Amazon | rolled +skills, weapons | 10.2% / 9.8% | 4.5% / 4.3% | 9.4% / 9.3% |
| Assassin | +class or +all skills | 1.7% / 1.7% | 1.3% / 1.1% | 1.6% / 1.6% |
| Assassin | +own tree | 5.3% / 5.2% | 3.5% / 3.5% | 5.0% / 5.0% |
| Assassin | any +skills, amulets | 37.8% / 38.8% | 24.7% / 26.0% | 38.0% / 37.7% |
| Assassin | rolled +skills, weapons | 6.4% / 7.4% | 3.5% / 2.7% | 7.3% / 6.3% |
| Barbarian | +class or +all skills | 2.3% / 2.3% | 1.5% / 1.5% | 2.1% / 2.1% |
| Barbarian | +own tree | 3.7% / 3.6% | 2.5% / 2.6% | 3.7% / 3.7% |
| Barbarian | any +skills, amulets | 39.1% / 38.3% | 25.4% / 25.8% | 37.8% / 37.7% |
| Barbarian | rolled +skills, weapons | 13.7% / 13.6% | 5.5% / 5.5% | 13.4% / 13.0% |
| Druid | +class or +all skills | 1.6% / 1.7% | 1.3% / 1.2% | 1.6% / 1.6% |
| Druid | +own tree | 2.6% / 2.6% | 2.0% / 1.9% | 2.6% / 2.8% |
| Druid | any +skills, amulets | 38.1% / 37.5% | 25.9% / 24.3% | 36.8% / 36.7% |
| Druid | rolled +skills, weapons | 5.3% / 6.4% | 3.0% / 2.4% | 5.4% / 5.9% |
| Necromancer | +class or +all skills | 1.9% / 1.8% | 1.4% / 1.3% | 1.9% / 1.8% |
| Necromancer | +own tree | 3.2% / 3.3% | 2.2% / 2.2% | 3.1% / 3.2% |
| Necromancer | any +skills, amulets | 38.3% / 38.0% | 25.9% / 26.0% | 37.1% / 37.1% |
| Necromancer | rolled +skills, weapons | 9.9% / 10.3% | 5.4% / 4.2% | 10.1% / 8.9% |
| Paladin | +class or +all skills | 2.2% / 2.3% | 1.6% / 1.6% | 2.3% / 2.2% |
| Paladin | +own tree | 4.1% / 3.9% | 2.8% / 2.8% | 3.9% / 3.7% |
| Paladin | any +skills, amulets | 39.0% / 38.1% | 25.0% / 25.3% | 36.9% / 36.9% |
| Paladin | rolled +skills, weapons | 10.9% / 11.6% | 4.7% / 4.1% | 11.2% / 9.0% |
| Sorceress | +class or +all skills | 2.2% / 2.3% | 1.5% / 1.6% | 2.3% / 2.2% |
| Sorceress | +own tree | 2.5% / 2.6% | 1.5% / 1.5% | 2.4% / 2.3% |
| Sorceress | any +skills, amulets | 37.9% / 38.9% | 25.3% / 25.4% | 37.0% / 36.2% |
| Sorceress | any +skills, weapons | 20.4% / 23.6% | 19.5% / 12.5% | 23.7% / 16.5% |
| Sorceress | rolled +skills, weapons | 11.5% / 12.5% | 6.4% / 5.8% | 12.4% / 10.7% |

On one base (20,000 rolls at item level 32), a magic item's +skills are back to the batch's before: 33% of magic
Scepters, Long Swords, Katars and Amulets, 22% of Circlets, 67% of Eagle Orbs, Short Staves and Wands (main: 13%, 11%,
34%). Rares are a little under (weapons 81%, amulets 89%, circlets 60%; before 100%, 100%, 70%), as said above; that is
most of what is left of the amulets' 1–2 points. `tests/classSkillShare.test.ts` holds the magic shares at item levels
20 and 60.
