# Tempering at Charsi (design, approved 3 Nov)

The owner, 3 Nov: "i want to think of a system that allows players to 'improve' they items. think it like D4 tempering and masterworking, or other systems that allow you to update your items. maybe update the whole item. maybe randomly upgrade 1 mod from the item. poe might have similar stuff. should be a bit RNG so players keep pushing. should it be a material/item like the one that creates socket. should involve charsi? system needs to be carefully considered and designed."

The owner on the first draft, 3 Nov: "add the possibility to clean the item to start again, in case you got a bad mod upgraded · we should include skills and auras to +1 level · other mods to +20% · charsi has a window where to put the item and a button with hammer anvil sound · chance to upgrade always shown · all items from character and merc are upgradable · leaderboard needs to be prepared to accept this".

The owner on the second draft, 3 Nov: "when item is placed in 'anvil', highlight which mods are eligible. so users don't push for ineligible mods · i'm not sure i want only 3 rolls, i would do unlimited but with diminishing chance · same mod can be upgraded multiple times. +20% over base, not current value. and skills etc always +1. its fine to break the game like that. · i was even thinking when at a certain point, a gamble roll or something that could brick the item or make to god tier. · server must know about every anvil attempt to avoid scum saving."

Approved by the owner on 3 Nov ("file it"), with the three calls the second draft left open: the system, HOR-2170's base upgrade, and the Forge online only. Filed as HOR-6256.

## What it has to fix

- **Nothing new drops past tier 14.** Item level is 99 there (the Terror audit, HOR-2109, §4.3).
- **The collection ends in days.** Players find nearly every unique and set item in a few days (HOR-3958). A deep hero's kit is finished, and the loot filter sells the twins of what it wears (IN MY COLLECTION, BETTER ONLY).
- **Gold buys little at depth.** Banks hold billions (HOR-5676), and Charsi's endless ranks are made to fade.
- **Players ask for it.** Cube upgrades: HOR-6180 (3 Nov), HOR-3852, HOR-3579, HOR-3386, HOR-2616, HOR-640. The Imbue is called too weak (HOR-5887).

**What deep heroes wear.** The class balance's live-heroes picks of 3 Nov: 12 real heroes, tiers 30 to 200, every class, 114 items worn.

- 82 uniques (72%), 27 runewords (24%), 4 rares (3.5%), 1 set item, no magic item.
- 35 of the 114 are rings and amulets.
- 6 are uniques on a normal or exceptional base: Goblin Toe (twice), Frostburn, Gore Rider, Herald of Zakarum, Jalal's Mane.

So a system for rares (HOR-2170 as written, the Imbue) reaches 4 items in 114 at the top, and D2's base upgrade reaches 6. To keep a deep hero chasing, it has to work on uniques, runewords, rings and amulets.

## What D2 1.14d does

From cubemain.txt (the owner's classic install), the enabled rows:

- **Upgrading a base,** keeping every stat:
  - a unique weapon: Ral + Sol + a perfect emerald to exceptional, then Lum + Pul + a perfect emerald to elite;
  - a unique armour: Tal + Shael + a perfect diamond, then Ko + Lem + a perfect diamond;
  - a rare weapon: Ort + Amn + a perfect sapphire, then Fal + Um + a perfect sapphire;
  - a rare armour: Ral + Thul + a perfect amethyst, then Ko + Pul + a perfect amethyst.

  No row upgrades a set item, a runeword, a magic item, a ring, an amulet or a charm. D2 raises the item's Required Level, which this game doesn't have (HOR-260).
- **Rerolling:** 3 perfect gems and a magic item make a new magic item of its base. 6 Perfect Skulls and a rare make a new rare at a low level; 1 Perfect Skull, a rare and a Stone of Jordan make one at a high level.
- **Crafting:** a magic base, a jewel, a rune and a perfect gem make a Hit Power, Blood, Caster or Safety item.
- **Charsi's Imbue** (Tools of the Trade) makes a normal item rare, once a difficulty. This game sells it again and again (HOR-380).
- **Nothing takes a stat past its row's maximum.** D2's ranges are the gear's ceiling.
- **Charsi's anvil:** sounds.txt's `charsi_work` (monster\charsi\charsiwork.wav) is her hammer on the anvil as she works in the camp. The Hellforge's `quest_hellforge_smash` is the Hellforge Hammer's blow.

## What the genre does

- **Diablo IV, masterworking:** 12 ranks. Each raises all the item's affixes a little, and ranks 4, 8 and 12 raise one affix at random by much more. Players reset it to chase the big raises onto the affix they want. Its tempering adds an affix from a recipe, a few tries an item.
- **Path of Exile:** one currency item per action, dropping on its own roll. The Chaos Orb rerolls a rare, the Divine Orb rerolls values within their ranges, the Exalted Orb adds an affix, and the Vaal Orb has a random outcome that can ruin the item.
- **Last Epoch:** each item has forging potential. Each craft raises an affix the player picks and costs a random share of it. The item is finished when it runs out.
- **Diablo III:** the Mystic rerolls one stat the player picks. Kanai's Cube rerolls a whole legendary.
- **Korean MMOs' 강화** (Lineage, MapleStory): +1 at a time, with a chance of success that falls at each step. Many of the game's players are Korean.

What the design takes: one material (HOR-2101: no inventory micromanagement), a random line raised at a chance that falls (Diablo IV's masterworking, 강화), a reset (Diablo IV's), and a gamble on the tempers (the Vaal Orb's risk, without its seal). What it doesn't: several currencies, and affixes added to uniques.

## The design

Charsi's Forge, a page in her store, with four of her services paid with one material: Temper, Clean, the Hellforge and Upgrade. Charsi is D2's smith and already imbues; Larzuk sockets with his essence, and Charsi tempers with hers. The leaderboard service rolls and records every try (the owner: "server must know about every anvil attempt to avoid scum saving").

### Burning Essence of Terror, the material

- **D2's own item** (misc.txt `bet`), with its name and picture. The game doesn't use it (Larzuk's Essence is drawn as the Twisted Essence of Suffering, and the Token of Absolution is the re-draft). Its name says where it drops, and D2R has its Korean.
- **Drops only in Terror,** as Larzuk's Essence does (the owner, 3 Nov: "only TZ, only drop by TZ boss, MF related"): a tier's boss always drops one, and a second at Larzuk's Essence's chance (12% at no Magic Find, about 28% at 300%, never past 42%).
- **And as a rare drop,** as a charm drops (the owner, 4 Nov: "rare drops too, like a charm"): any kill in a Terror tier can drop one, on the charms' type weight (`CHARM_WEIGHT`, 0.06 beside the gear's 7). That's about 1 in 12 tier clears.
- **Stacks to 20,** as Larzuk's Essence does, and the loot filter always picks it up. Charsi buys it for a small price and sells none. A right-click does nothing.
- **Never carried to her:** the Forge counts every essence in the hero's inventory and the stash tabs the hero reaches.

### Charsi's Forge

- **Where:** a Forge page in Charsi's store, beside Ranks, Buy and Buy Back, in every window of hers: the camp, after a run, at Baal's or a tier's wares. Only Charsi tempers.
- **The anvil:** the hero puts an item down on it, from the inventory, a stash tab, the paper doll or the mercenary's slots. Worn gear goes back to its slot when it's taken out. The item stays on the anvil between tries, so trying again is one click.
- **The lines it can raise are lit:** on the anvil, the item's box draws each line a temper can raise in its own colour, with how many tempers it holds, and every other line in D2's grey. A player sees what can rise before spending an essence. The item's own box, everywhere else, stays D2's ([Its box](#its-box)).
- **Beside it:** the essences the hero has, and one button for each service with its price and, for Temper and the Hellforge, its chances: "Temper: 33%". The chance is on the button before every click.
- **Sounds, all D2's:** each try plays Charsi's own anvil (`charsi_work`). A temper that takes plays the Hellforge's flash (`quest_hellforge_flash_1`), and the Hellforge plays its smash (`quest_hellforge_smash`). They're added to the audio extraction.
- **Online only:** the service rolls each try. With no connection, the buttons are greyed and say "Charsi's Forge needs a connection. Your item is unchanged."
- **A new screen:** the owner sees a build of it first, drawn from D2's own art (a vendor's panel and the Horadric Cube's grid are the first candidates).

### Temper: one line, at random, again and again

- **What it raises:** one of the item's lines that a temper can raise, at random, each line alike. A line can be raised again and again.
  - A skill, an aura or an item's skill rises 1 level each time: +1 to all skills, a class's skills, a tree or one skill, an item's own skill (+1 to Teleport on Enigma), an aura it gives (Faith's Fanaticism), and a chance to cast's or a charge's level.
  - Any other line rises by 20% of its value as the item rolled it (at least 1), in the direction that helps, never 20% of what it is now. A damage range rises at both ends.
- **No limit an item.** The chance falls with each temper the item holds: 100% for the first, then 1 in (1 + n/4) for an item holding n. That's 80% at 1, 50% at 4, 33% at 8, 20% at 16 and 10% at 36. It never reaches 0.
- **A temper that doesn't take** uses its essence and changes nothing else.
- **Which lines:** every line that is an amount (damage, Enhanced Damage, Defense, life, mana, attributes, resistances, the four speeds, leech, Crushing Blow, Deadly Strike, Open Wounds, Magic Find, Gold Find, -% to Enemy Resistance, +% Skill Damage, absorb, Damage Reduced) and every level above.
- **Never:** a yes/no (Indestructible, Cannot Be Frozen), sockets, set bonuses (the green lines), the base's own damage or defense, or a stat that does nothing in the game.
- **The caps still hold:** resistances, Damage Reduced, cast rate, Terror's caps (HOR-5902).
- **What it works on:** every item the hero and the mercenary wear, in every slot and both weapon sets, of every rarity: white, magic, rare, set, unique and runeword, rings and amulets too.
- **Left out:** charms and jewels. A hero holds up to 20 cells of charms, so tempering them would multiply every gain by the charms a hero fits. A jewel sits in an item whose own lines are tempered.
- **Examples:** Harlequin Crest's +2 to all skills is +3 after one temper on it, +4 after two. Last Wish's 350% Enhanced Damage rises 70 each time. The Stone of Jordan's +20 to mana rises 4.

### Clean: start again

- **What:** Charsi takes every temper off. The item is as it rolled, and its next temper's chance is 100% again. An upgraded base stays upgraded.
- **Price:** 1 essence.
- **A second click:** the button asks again, naming what goes ("Clean: 12 tempers come off"). Players lost items to one-click buttons before (HOR-4615).

### The Hellforge: brick or god tier

The owner: "a gamble roll or something that could brick the item or make to god tier". D2's Hellforge is where the Hellforge Hammer smashes Mephisto's Soulstone.

- **When:** on an item holding 10 tempers or more.
- **Price:** 1 essence, with a second click that names the stake ("Hellforge: 14 tempers at stake").
- **The outcomes,** shown on the button:
  - **40%, bricked:** every temper comes off.
  - **45%, it holds:** nothing changes.
  - **15%, god tier:** every line's tempers are doubled, so a line with 3 holds 6.
- **Nothing seals it** (the owner, 4 Nov, "no brik, this feels better"): a god-tier item can be tempered on, and a bricked one starts again from none, its chance 100%. The Hellforge can be tried again on any item holding 10 tempers.
- **Bricked, not destroyed:** the item stays, as it rolled. A destroyed item reads as "my item vanished" in reports, and empties its place in the collection.

### Upgrade: a stronger base

- **What:** any weapon or armour, of any rarity, goes from normal to exceptional to elite, keeping every line and its tempers: white, magic, rare, set, unique and runeword (the owner, 4 Nov: "i want the feature to work on any item"). D2's Horadric Cube does it for uniques and rares alone. The new base is the next in its chain (`items.ts` `GAMBLE_CHAINS`, the gamble's normal, exceptional and elite).
- **Paid with essences** in place of D2's runes and perfect gem: 3 to exceptional, 6 to elite.
- **Never** a ring, an amulet, a charm or a jewel (the owner, 4 Nov: "no charms nor jewels"): none has a stronger base. An elite item has none left.

### Its box

- Each tempered line shows its new number.
- The box ends in "Tempered (n)", after "Socketed (n)", as D2's boxes end.
- Nothing else is added (docs/working.md: an item box shows D2's text).

## How it keeps players pushing

- **The first temper** comes with the first tier cleared.
- **An item at 10 tempers** costs about 21 essences, at 25 about 100, at 50 about 350: twice the tempers cost about four times the essences.
- **A whole kit at 10 tempers an item** (the hero's 10 slots and the mercenary's 4): about 300 essences, about 250 tier clears.
- **Clean** early, when the first tempers land on lines the build doesn't use.
- **The Hellforge** for a jackpot: from 10 tempers, 15% of the time the item's tempers double, and it can be tried again.
- **The twins:** each twin of a worn item is another start, with its own rolls to raise.

## The power, and the measures before any code

- **The owner's call:** stats past D2's maximum, with no ceiling but the falling chance ("its fine to break the game like that"). The hero's power still doesn't grow with the tier: a temper is a fixed number on an item, the same at tier 1 and tier 500 (HOR-5902).
- **A departure from D2,** recorded in docs/working.md's "Departures the user chose" once it ships.
- **Phase 0, before any game code:** the live heroes' wall test (`tools/harness/live-heroes.ts --deep`) plays each class's deepest heroes as they are and with every item at 10 and at 25 random tempers (2 seeds). It reads how much deeper each class climbs and where its damage and survival come from. It isn't a gate. It tells the owner and players what tempering does, and it sets the leaderboard's ceilings ([below](#the-leaderboard-and-the-server)).
- **What to watch:** +skills levels carry casters' and summoners' damage, Enhanced Damage carries physical builds', and Crushing Blow takes a share of a Terror monster's life.
- **No balance tag:** it adds power, as the jewels did, and the boards keep their runs.

## The leaderboard and the server

The service rolls every try and keeps each item's record. The service's record is the truth, as it is for a Hardcore hero's death (HOR-3540). It ships before the site, so no tempered run waits refused in the queue.

- **Every try is a call:** `POST /forge` with the save's anonymous id, the item's id and its roll as dropped, the head of its forge record, and the service (Temper, Clean, Hellforge or Upgrade). The service rolls the outcome with its own random numbers, stores the try, and answers the outcome with the record's new head. Nothing is rolled in the game, so nothing can be read ahead from the save or the code.
- **A reload undoes nothing:** a try on an item whose head isn't the service's latest is refused (`409 stale`) with the service's record, and the game sets the item's tempers to it, nothing else of the item or the save. A save put back after a brick gets the brick back at its next try.
- **The id:** the save's anonymous leaderboard id (`leaderboardId.ts`), made at the first try if there's none. With SEND MY RUNS off, the Forge still sends its tries; nothing of them shows anywhere.
- **Kept for good:** an item's record stays as long as the item can be worn (a row an item, a few dozen bytes). A removal on request takes its save's rows with its runs (`leaderboardRemove.ts`).
- **Runs:** the record carries each worn item's forge head (`pack.ts`). The `gear` rule holds the item's lines to its roll plus the tempers the service holds, and its head to the latest. A worn item with a stale or unknown head is refused for a new reason, `forge`.
- **Upgraded bases:** an upgraded item is held on its new base: its lines to its own row (a unique's, set item's or runeword's), its defense and damage to the new base's, and its chain to the base it dropped on.
- **Ceilings:** `attack`, `find`, `numbers` and `pace` count the service's tempers in the gear's most, as they count jewels. The flat ceilings (3,000% Magic Find, +100,000% Attack Damage, 300 million damage a second on a difficulty, 4,000 kills a minute) are read on phase 0's tempered kits and raised where a legit one reaches them.
- **Essences, watched:** the service counts each save's tries against the essences its tier clears could have dropped, and logs a save past them, never refusing (as the wealth is watched, HOR-6054). A rule comes only from those numbers, on the owner's word.
- **Limits:** a few tries a second a save, so a script can't flood it, well above a player's clicks.
- **Proved before it ships:** `tests/legitFuzz.test.ts` rolls tempered, cleaned, Hellforged and upgraded items on every path, `tests/legitLives.test.ts` plays tempered saves through the real service, and `tools/leaderboard-guard.ts` runs the live database's runs under the new rules ([docs/release.md](../release.md#the-leaderboard-guard)): no legit player refused.

## What else it touches

- **Saves:** a tempered item stores its tempers and its forge head. The save's version goes up; an older build keeps the save aside, as for version 16. Old saves are loaded and round-tripped in the tests.
- **Item checks:** `rollMatches` checks the item's own roll as now; its tempers sit on top, as sockets do, and `baseRollProblem` reads the lines less their tempers.
- **The Uniques tab and the loot filter:** `rollsBetter`, `betterTwin` and `collectAll` count tempers, so a tempered copy is never swapped out or sold for an untempered twin. BETTER ONLY's hint says a twin can be tempered.
- **Korean:** every line in D2R's words. The Korean session words Temper, Clean and the Hellforge (강화 is the word Korean players use).
- **The wiki** (Charsi's page) and the changelog.

## Left out

- **Adding an affix** (Diablo IV's tempering, the Exalted Orb): it changes what a unique is, puts +skills on anything, and breaks the leaderboard's row checks.
- **Rerolling a unique's ranges** (the Divine Orb): the deep kits' uniques are mostly fixed (the Stone of Jordan, Bul-Kathos' Wedding Band, Harlequin Crest), and twins already do it.
- **Destroying an item:** the Hellforge's brick takes its tempers off instead.
- **Charms and jewels** ([above](#temper-one-line-at-random-again-and-again)).
- **Gold as the price:** gold buys Charsi's ranks, and at depth a bank holds billions.

## Decisions

**The owner's, 3 Nov:**
- Clean; +1 level to skills and auras; +20% to other lines; Charsi's window with an anvil and its sound; the chance always shown; every item of the hero and the mercenary; a leaderboard ready for it.
- The lines a temper can raise lit on the anvil; no limit, with a falling chance; a line raised again and again, by 20% of its roll, levels by 1; a gamble that bricks or makes god tier; the server knows every try.
- The system itself ("file it"), with HOR-2170's base upgrade (deferred by the owner on 22 Oct) coming in for uniques too, paid with essences, its rare reroll still out; and the Forge online only, so a desktop player with no connection can't temper.
- 4 Nov: the essence also drops rarely from any Terror kill, as a charm does. Upgrade works on any weapon or armour, set items and runewords too; never charms or jewels.

**Decided, to veto:** the chance, 1 in (1 + n/4); the Hellforge from 10 tempers at 40% bricked, 45% holds and 15% god tier; bricked means its tempers off, not destroyed; Clean at 1 essence with a second click; charms and jewels left out; the material and its drop.

## Phases

0. **Measure,** no game code: the wall test at 10 and 25 tempers an item, for the leaderboard's ceilings and the owner's read of the power.
1. **The essence:** its drop, stack, loot filter line, Korean, and Charsi's sounds in the audio extraction.
2. **The leaderboard service:** `POST /forge`, the forge records, the `forge` rule and the ceilings, live before any site that tempers.
3. **Temper, Clean and the Hellforge:** the item's tempers, the box, saves, the item checks, Charsi's Forge, the Uniques tab and the loot filter.
4. **Upgrade** on the Forge.
5. **Later, if asked:** D2's rare and magic rerolls.

Size: L. Most of it is phases 2 and 3, and the care is in the saves and the service.
