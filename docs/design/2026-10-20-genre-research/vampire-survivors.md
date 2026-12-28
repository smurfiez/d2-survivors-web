# Vampire Survivors beyond pacing: discovery, unlocks, characters, stages, juice, co-op/DLC, philosophy

Research date: 2026-10-20. Scope: everything the Oct 2026 pacing study did not cover (no XP curve, slot counts, chest odds, spawn tables, Reaper or Curse here except where they explain a discovery or unlock mechanic).

Tags: [official] = poncle / Steam / platform data; [datamined] = wiki tables built from game data; [community] = wiki prose, forums, player reports; [press] = journalism and interviews; [analysis] = essays and critics; [estimate] = my inference.

Caveat: wiki counts change with every patch, and several wiki pages contradict themselves. Where they do, both numbers are given.

---

## 0. Key numbers at a glance

| Thing | Count | Tag / source |
|---|---|---|
| Playable characters | 225 total. Base game 56 (34 standard + 22 secret); DLCs 169 (Ode to Castlevania alone has 96) | [community] wiki/Characters |
| Stages | 34 primary (24 base + 10 DLC) + 47 Adventure stages = 81 | [community] wiki/Stages |
| Collection entries | 512 (base "Version 1.0" 132, EXTRA 63, Ode 156, Emerald Diorama 41, ...) | [datamined] wiki/Collection |
| Relics | 48 numbered + 12 "Aspect" fragments + Antipyretic (~61). Only 5 were originally planned | [community] wiki/Relics |
| Arcanas | 22 (0-21) + 13 Darkanas on the page (1.15 added 3 more Darkanas) | [datamined] wiki/Arcana; [press] ingamenews 2026 |
| In-game "Unlocks" | 489 with all DLC (v1.16); the wiki says 283 are needed for Steam 100% | [community] wiki/Unlocks |
| Steam achievements | 243 (54 marked rare) on the Steam global stats page, Oct 2026 | [official] steamcommunity stats |
| Secrets-menu hints | 23 base + 54 Ode + 4 Emerald = 81 | [community] wiki/Secrets |
| Evolutions | about 29 base, plus 3 unions, 2 "gifts" and 4 morphs; every DLC adds more | [datamined] wiki/Evolution |
| HowLongToBeat | Main 15 h, Main+Extras 28 h, Completionist 53 h | [community] HLTB via IsThereAnyDeal (Jul 2026) |
| Sales / playtime | 6M units, 33.8 h average playtime (VG Insights, 2023) | [estimate] via seasonedgaming 2023 |
| Team size | "still only 20 people" (Mar 2024) | [press] Android Police |
| Steam sentiment | 93% positive (aggregated) | [analysis] vaporlens |

---

## 1. Discovery and secrets: the "what does this do?" engine

### 1.1 Relics: stage-found keys that unlock the meta-game itself
- Almost every meta-feature, UI screen and mode is a physical object placed at a fixed spot on a stage, so the game's menus are themselves loot. [community] https://vampire.survivors.wiki/w/Relics
  - Grim Grimoire (due west, Inlaid Library): evolution and union viewer in the pause menu.
  - Ars Gouda (south, Dairy Plant): unlocks the Bestiary.
  - Milky Way Map (south, Dairy Plant): pause-menu map.
  - Magic Banger (NE, Green Acres): music selection.
  - Sorceress' Tears (south, Gallo Tower): Hurry mode.
  - Randomazzo (north, Gallo Tower): Arcanas.
  - Yellow Sign (east, Holy Forbidden): detects hidden items and unlocks rings and Metaglio.
  - Masquerade (Westwoods): Party Mode.
  - Trisection (Astral Stair): Random Events option.
  - Brave Story (Space 54, after 18 min): Random LevelUp option.
  - Roast Chicken with a Clock in the Middle (The Coop): game speed-up button.
  - Darkasso (south, Room 1665): Darkanas.
- Other relics come from achievements or bosses [community] wiki/Relics:
  - Glass Vizard: bought from the Moongolow merchant for 10,000 gold; the Merchant then appears on every stage.
  - Mindbender: fill 50 Collection entries; unlocks cosmetics, a weapon-loadout cap and favourites.
  - Forbidden Scrolls of Morbane: dropped by Sketamari, due south in The Bone Zone; unlocks the Secrets menu.
  - Great Gospel: final enemy of Cappella Magna, needs the Yellow Sign; unlocks Limit Break.
  - Gracia's Mirror ("Too Easy") and Seventh Trumpet ("Too Hard"): chosen in Eudaimonia Machine; unlock Inverse and Endless.
  - Atlas Gate: Boss Rash centre after 7:00, needs the Yellow Sign; unlocks Adventures.
- Relics and coffins are marked by on-screen arrows. Ars Gouda and Grim Grimoire are "marked by a green arrow", and coffin arrows use the achievement icon. Discovery is guided rather than a pixel hunt: you see that something exists, then decide to go and get it. [community] wiki/Bestiary, wiki/Grim_Grimoire, wiki/Coffin
- Self-aware humour: the cheat spells for the Grimoire and Bestiary are "thisshouldhavebeenunlockedbydefault" and "thistooshouldhavebeenunlockedbydefault". [community] wiki/Grim_Grimoire, wiki/Bestiary
- The Eudaimonia Machine (Patch 1.0, 20 Oct 2022) unlocks only after all 10 standard relics. It is a stage with no enemies and an entity (The Directer) who asks whether the game is "Too Easy" or "Too Hard".
  - "Too Easy" sends you back to an inverted title screen (Inverse mode).
  - "Too Hard" sends you back to a title screen with the characters missing (Endless).
  - The third visit has garbled text, then "But enough talk, have at you!" (a Symphony of the Night quote), then the final-boss fight.
  - Beating it gives Greatest Jubilee (fireworks), and rematches pay 100k+ gold. [community] https://vampire.survivors.wiki/w/Eudaimonia_Machine
  - The meta-joke of the menu itself changing is the single most "what just happened?" moment in the game. [estimate]

### 1.2 Collection screen
- 512 entries across versions. Unknown items show as a question mark on a background colour-coded by type (green for pickups, pink for relics). Some items get no slot until first used, so the grid can grow as you play. [datamined] https://vampire.survivors.wiki/w/Collection
- Collection milestones are themselves unlocks:
  - 50 entries → Mindbender (68.2% of Steam players).
  - 60/70/80/90/100 → Banish 1-5 (58.0% → 29.6%).
  - The whole 1.0 section except 5 items → Queen Sigma (12.2%). [official] Steam global stats
- With Seals, the Collection doubles as a blacklist editor (§1.9).

### 1.3 Bestiary
- Unlocked by the Ars Gouda relic, a pun on the Ars Goetia grimoire and on Gouda in a dairy stage.
- Shows each enemy's number, kill count, art on a stage background, flavour text, stats (HP, Power, Speed, resistances, skills) and the stages it appears in.
- Unencountered enemies show "???" and "?" stats. Yellow names mark enemies tied to a character unlock (e.g. 3,000 Skeletons → Mortaccio). [community] https://vampire.survivors.wiki/w/Bestiary
- Prima counted 197 bestiary entries in Jan 2024. [press] https://primagames.com/tips/all-bestiary-members-in-vampire-survivors-listed
- The flavour text was written by YouTuber/critic (James) Stephanie Sterling, who said it was "among the most fun I've had writing in a long time". The entries are jokes, e.g. "Undead Sassy Witch". [community] wiki/Bestiary; [press] https://www.thegamer.com/vampire-survivors-giovanna-is-trans/

### 1.4 Coffins: characters found in the world
- 19 characters across 15 stages are found in coffins.
  - You fight an expanding and contracting ring of enemies around the coffin, then touch it.
  - The rescued character says "Thank you [player], but the vampire is in another coffin!", a Mario joke.
  - The character is then buyable for at least 1,000 gold, rising per coffin purchase. Re-opening an already-opened coffin unlocks "Random". [community] https://vampire.survivors.wiki/w/Coffin
- Steam uptake: Mad Forest coffin 52.1%, Inlaid 55.8%, Dairy 57.4%, Gallo 43.5%, Cappella 37.6%. [official] Steam stats

### 1.5 Secret characters, the Secrets menu and spells
- The 22 base secret characters unlock by "killing certain hidden enemies or finding Easter eggs referencing other franchises". The Secrets menu gives only "somewhat ambiguous hints". [community] https://vampire.survivors.wiki/w/Secret_characters
- How the Secrets menu (Forbidden Scrolls of Morbane) works [community] https://vampire.survivors.wiki/w/Secrets:
  - Typed spells unlock things; a spell works once.
  - There are 23 base secrets, 54 Ode hints (gated behind the Pile of Secrets and Ebony and Crimson Stones relics) and 4 Emerald hints.
  - The menu itself can be opened early by clicking the 9th relic icon 7 times.
- Spells double as skip-codes. "everywhere" unlocks stages, "allatonce" unlocks Queen Sigma, "accidenti" unlocks Krochi, and the Konami Code unlocks Mortaccio plus 2,800 gold.
  - So every grindy unlock has an opt-out, and the codes are discovered and shared by the community. [community] wiki/Mortaccio, wiki/Krochi_Freetto, wiki/Queen_Sigma
  - Exception: Room 1665 can only be unlocked by casting "forbiddenbox". Its achievement text is "Dare to cast the spell". [community] https://vampire.survivors.wiki/w/Room_1665
- Joke unlock examples [community] (individual character pages):
  - Toastie: kill The Stalker, Drowner or Trickster with an instant-kill effect, then press Down+Enter while a face is in the corner. A Mortal Kombat "Toasty!" gag.
  - Avatar Infernas: inverted Inlaid Library → kill The Trickster at the piano → play D-A-A#-G-C# → a coffin room → fight him.
  - Peppino: "Be a good boy in Il Molise", i.e. heal enemy plants with Celestial Dusting for 100,000 HP.
  - Leda: walk about 43 tilesets down Gallo Tower; the screen darkens and the music becomes wind.
  - Exdash: type "x-x1viiq", the Symphony of the Night luck cheat. Each Little Clover also has a (total clovers / 65535) chance to unlock her.
  - Ode DLC hints are absurd tasks: eat 10,000 frog souls, defeat 3,000,000 Cave Trolls.

### 1.6 Hidden items, evolutions, unions, gifts and morphs
- Yellow Sign: once owned, 4 hidden items (Silver Ring, Gold Ring, Metaglio L/R) appear at fixed compass points on every normal stage. The relic retroactively "re-seeds" old maps with new secrets. [community] wiki/Mad_Forest, wiki/Dairy_Plant
- Grim Grimoire shows obtained evolutions and hides undiscovered ones. It still tells you whether a weapon+passive set produces something, so it hints without spoiling.
  - Yellow Sign recipes stay hidden until you own that relic.
  - Owned items are highlighted, and recipes made impossible by banishes fade. [community] https://vampire.survivors.wiki/w/Grim_Grimoire
- Unions merge maxed weapons and free a slot, e.g. Peachone + Ebony Wings → Vandalier (56.5% of Steam players).
- Gifts: Victory Sword → Sole Solution; Candybox → Super Candybox II Turbo.
- Morphs: a level-80 character plus a relic transforms the character. Mortaccio + Chaos Malachite → Goshadokuro, +2 Armor, +1 Amount, +100 HP. [datamined] https://vampire.survivors.wiki/w/Evolution; https://vampire.survivors.wiki/w/Mortaccio
- "Discover every standard evolution and union" (the Candybox unlock) has been done by only 16.4% of Steam players. [official] Steam stats

### 1.7 Arcanas and Darkanas
- What they are: tarot-style rule modifiers. Each one rewrites a rule rather than adding a stat. [datamined] https://vampire.survivors.wiki/w/Arcana
  - Game Killer (0): "Halts XP gain. Experience Gems turn into exploding projectiles." All chests give at least 3 items.
  - Tragic Princess (III): listed weapons' cooldowns fall while you move.
  - Awake (IV): +3 Revivals.
  - Heart of Fire (XIX): the character explodes when damaged.
  - Silent Old Sanctuary (XX): +3 Reroll/Skip/Banish; every empty weapon slot gives +20% Might and -8% Cooldown. This rewards deliberately not filling slots.
- How you get them in a run: pick one at the start, plus Arcana chests from special bosses at 11:00 and 21:00 (5:00 and 10:00 on short stages). Chests offer 4+ uncollected Arcanas, or 6 plus a free reroll once 23+ are unlocked.
- Unlock structure:
  - Finding the Randomazzo unlocks Sarabande of Healing (VI); 55.2% of Steam players have it.
  - Most others need level 50 with a specific character (e.g. Gemini ← Pugnala) or reaching minute 31 on a specific stage.
  - So the Arcana list doubles as a per-character and per-stage mastery checklist.
  - Arcana achievements are hidden until the Randomazzo is found. [community] wiki/Unlocks
- Darkanas (13 on the wiki page), unlocked by the Darkasso from Room 1665 (Patch 1.11, Aug 2024), have bespoke and silly conditions:
  - "Eat as much as possible with Gazebo" (2.6% of Steam players).
  - "Reach +999% Luck with Chula-Reh" (1.8%).
  - "Find 10 Golden Treasure Chests from Zi'Appunta's ability". [datamined] wiki/Arcana; [official] Steam stats

### 1.8 Limit Break, Golden Eggs, Merchant, Gold Fever, Hurry, Adventures
- **Limit Break** (Great Gospel): once a build is maxed, level-ups stop giving coin bags and chicken and instead offer per-weapon stat increments.
  - Examples: Might +0.3-1%, Area +1-2.5% (caps 400-1000%), Amount +1 (caps 5-30), Pierce +1 (caps 5-10), Crit up to 100%.
  - "RANDOM always" auto-collects them. It keeps level-ups meaningful forever, at the cost of screen readability (§8). [datamined] https://vampire.survivors.wiki/w/Limit_Break
- **Golden Eggs** (Patch 0.6.1, May 2022): each permanently raises one random stat of that character by a small amount from the next run (e.g. +1% Might, -0.5% Cooldown, +1 Max HP).
  - Sources: the Merchant at 10,000 gold each; Atlantean enemies after the Yellow Sign; the Reaper drops 5 if you hold certain evolutions.
  - Hard caps: Might/Area +900%, Cooldown -90%, Amount +10. A per-character count can reach 3.4e38.
  - The **Eggman** NPC appears at 5,000 eggs and 1,000,000 gold (bulk-buys eggs). The **Healer** removes eggs (100 at a time).
  - There is a toggle to disable egg bonuses. Queen Sigma literally kicks eggs away. [datamined] https://vampire.survivors.wiki/w/Golden_Egg
  - Eggs are an infinite, character-specific gold sink with a built-in undo. [estimate]
- **Merchant** [datamined] https://vampire.survivors.wiki/w/Merchant:
  - Moongolow only at first; on every stage after the Glass Vizard (10,000 gold). Once per run, but every cycle in Endless.
  - Sells rare weapons (1,000 each, run-only), Golden Eggs, and in Inverse mode Skips (100), Banishes (500), Rerolls (1,000) and "Pick a Card" (20,000).
  - Other merchants: Giocare (Westwoods wheel spins), Big Troubler, Glaucus (buys back your weapons), Xanthia (DLC disks at 50,000 gold).
- **Gold Fever**: the Gilded Clover (light-source drop from player level 30) hoovers all gold on screen and starts a 10 s fever.
  - Kills drop coins (75% chance, 0.5 each × Greed), and coin bags extend the fever (+5 s / +10 s).
  - Disco of Gold (XV) makes coin bags trigger it too. [datamined] https://vampire.survivors.wiki/w/Gold_Fever
- **Hurry**: double clock speed, +25% XP. **Inverse**: +200% gold, +20% luck, tougher enemies. **Endless**: no Reaper, cycling waves. **Hyper**: per-stage speed and gold boosts, unlocked by beating the stage's 25:00 boss. [datamined] https://vampire.survivors.wiki/w/Stages
- **Adventures** (1.8, 18 Dec 2023): 9 adventures (3 base, 6 DLC), each a linear chain of stages with a fixed roster and a separate save ("no progress carries over").
  - Finishing all of an adventure's unlocks lets you "ascend" it: reset it for a point that buys +25% Luck/Growth/Gold/Curse. [community] https://vampire.survivors.wiki/w/Adventures
  - Galante's reason: "so that if someone wants to have a fresh start with those items, they can." [press] Pocket Tactics 2024
  - Uptake is tiny: A Garlic Paradise 4.2%, World of Light and Dark 3.0%, To End an Ice Age 1.8%. [official] Steam stats
- **Room 1665** (1.11): a 16-room mansion whose rooms open at kill milestones (100, 200 … 1,400, 1,665).
  - Enemies never despawn, and the place gets darker per room, with blood drips and eyes on the walls. The final room holds the Darkasso. [datamined] wiki/Room_1665
- "Eggs-Lit": no such feature found; probably the Golden Eggs / Eggman above. [community]

### 1.9 Seals (player-curated pools)
- Seals ban items from level-ups (and pickups from light sources) before a run, via the Collection. [datamined] https://vampire.survivors.wiki/w/Seal
  - Seal I/II/III/All are PowerUps (10 ranks each, +1/+2/+3/+4 slots per rank, 10,000 gold initial cost), released Nov 2022, Apr 2023, Apr 2024 and Apr 2025.
  - Each tier is unlocked by banishing 10/20/40/80 weapons in one run. "Seal All" is impossible with base content alone (2.2% of Steam players).
  - MEGA SEAL bans a whole DLC's weapons at once.
- Design reading [estimate]: once the pool becomes huge, the player gets tools to prune it back to their chosen deck. This is a direct answer to "too many cards dilute the build".

---

## 2. Unlocks as a goal list

### 2.1 Mechanism
- In-game "Unlocks" mirror platform achievements. Each one grants an item, character, stage, feature or gold, and every character, weapon, passive, stage and mode is gated behind one. [community] https://vampire.survivors.wiki/w/Unlocks; [community] https://rogueranker.com/vampire-survivors-achievements/
- The unlock screen has filters, page navigation and "filter out obtained". Some unlocks pay gold (e.g. 77,777 gold for an evolution row). [community] wiki/Unlocks
- Some unlocks are deliberately hidden: Arcana unlocks stay hidden until the Randomazzo, the Yellow Sign's is "I can't see anything...", and the Forbidden Scrolls' shows "???". [community] wiki/Unlocks
- Collab DLC unlocks are not platform achievements because of licensing, and could become unobtainable. [community] wiki/Unlocks

### 2.2 The unlock list as tutorial

Early unlocks each teach one verb and reward it with a new card for the pool. [datamined] wiki/Unlocks; percentages are Steam global, [official]:

| Condition | Reward | Steam % |
|---|---|---|
| Survive 1 min | Hollow Heart | 97.8 |
| Reach L5 / L10 | Wings / Crown | 97.2 / 95.4 |
| Survive 10 min | Peachone | 93.5 |
| Find an Orologion | Clock Lancet | 92.9 |
| Hold 6 different weapons | Empty Tome | 92.7 |
| Kill 5,000 total | Lightning Ring | 90.9 |
| Find a Rosary | Cross | 88.8 |
| Get King Bible to L4 | Bracer | 87.5 |
| Find a Little Clover | Clover | 87.1 |
| Destroy 20 light sources | Fire Wand | (not in the 243 listed) |
| Get Magic Wand to L7 | Duplicator | 84.7 |
| Evolve the Magic Wand | Holy Wand | 78.1 |
| Kill 100,000 total | Krochi | 74.4 |
| Hold 6 evolutions at once | Torrona's Box | 44.7 |
| Banish 10 weapons in one run | Seal I | (not in the 243 listed) |

- Pattern [estimate]:
  - Conditions name a specific item ("find a Rosary") or a specific character ("survive 5 min with Pasqualina"), pushing players to try things they would skip.
  - The reward is always more content, so finishing the to-do list grows the deck.
  - Kill-count unlocks (5k, 100k, 3,000 Skeletons) tick over passively and arrive as surprises.

### 2.3 The macro chain (stages)
- Normal stages unlock by player level reached on the previous stage. [datamined] wiki/Inlaid_Library, wiki/Dairy_Plant, wiki/Gallo_Tower, wiki/Cappella_Magna
  - Mad Forest L20 → Inlaid Library (88.4%)
  - Inlaid L40 → Dairy Plant (78.5%)
  - Dairy L60 → Gallo Tower (62.3%)
  - Gallo L80 → Cappella Magna (45.4%)
- Hyper mode for each stage comes from beating its 25:00 boss. The number of hypered stages then unlocks bonus and challenge stages:
  - 1 → Il Molise (76.3%)
  - 2 → Green Acres (71.9%)
  - 3 → The Bone Zone (58.2%)
  - 4 → Moongolow (49.1%)
  - 5 → Boss Rash (35.5%)
- Reaching L80 on Inverse versions of the normal stages unlocks the late challenge stages: Bat Country 13.7%, Tiny Bridge 13.4%, Astral Stair 12.5%, Mazerella 3.5%. [official] Steam stats
- Later funnel [official] https://steamcommunity.com/stats/1794680/achievements (parsed 2026-10-20):

| Unlock | Steam % |
|---|---|
| Milky Way Map | 72.3 |
| Grim Grimoire | 68.7 |
| Ars Gouda | 61.2 |
| Randomazzo | 55.2 |
| Glass Vizard | 35.1 |
| Yellow Sign | 34.4 |
| Great Gospel | 27.3 |
| Game Killer (beat The Ender) | 27.1 |
| Forbidden Scrolls | 24.2 |
| Eudaimonia Machine unlocked | 21.8 |
| Atlas Gate | 15.6 |
| Greatest Jubilee (beat The Directer) | 14.4 |
| Queen Sigma | 12.2 |
| Room 1665 | 6.5 |

- Distribution: of the 243 Steam achievements, 65 have ≥50% uptake, the median is 25%, 189 have ≥10%, and 239 have ≥2%. [official] (my parse of Steam's percentages)
- First ~20 hours [estimate]: HLTB says "main" is 15 h and main+extras 28 h. The Steam funnel suggests a typical engaged player in the first 15-20 h unlocks the 5 normal stages, hypers several, finds the first 5-6 relics and gets Arcanas. The relic-driven deep secrets (Yellow Sign, Eudaimonia, Directer) are reached by about 15-35% of players.

### 2.4 Per-character and per-stage completion tracking
- Character select shows per-stage checkmarks for the selected character (community reading: the stage was cleared with that character). There is no reward attached. [community] https://steamcommunity.com/app/1794680/discussions/0/3765605292809507406
- Characters also carry their own goals: level 50 with X → Arcana; "survive 15/20 min with X" → item; level 80 → morph. Every character therefore has a short personal quest list. [datamined] wiki/Arcana, Steam stats

---

## 3. Characters

### 3.1 Scale
- 225 total, of which the base game has 56 (22 secret).
- DLC: Moonspell 12, Bloodmoon 12, Foscari 8, Emergency Meeting 9, Operation Guns 12, Ode to Castlevania 96 (20 visible, 20 hidden, 56 secret), Emerald Diorama 16, Ante Chamber 4. [community] https://vampire.survivors.wiki/w/Characters
- Most characters are bought with gold after their unlock, and prices scale with how many you have bought. [community] wiki/Krochi_Freetto, wiki/Coffin

### 3.2 How a character changes a run
- Each character is three levers: a starting weapon, a starting stat line, and a growth rule.
- Standard cast examples (secondary guides, [community]: https://gameplay.tips/guides/vampire-survivors-ultimate-basic-guide-weapons-passive-boosts-characters-etc.html; https://gamepretty.com/vampire-survivors-weapons-passive-boosts-characters-maps-and-beginner-tips/):

| Character | Starting weapon | Bonus / growth |
|---|---|---|
| Antonio | Whip | +10% Might every 10 levels, max +50% |
| Imelda | Magic Wand | +10% XP every 5 levels, max +30% |
| Pasqualina | Runetracer | +10% projectile speed every 5 levels, max +30% |
| Gennaro | Knife | Permanent +1 Amount |
| Poe | Garlic | +25% pickup radius, +30 HP |
| Porta | Lightning Ring | +30% Area, temporary cooldown burst at start |
| Arca | Fire Wand | -5% Cooldown every 10 levels, max -15% |

- Exact pages, [datamined]:
  - Krochi (Cross): +1 Revival, a second at L33.
  - Mortaccio (Bone): +1 Amount every 20 levels, max +3; morphs at L80.
  - Christine (Pentagram): starts 1 level up, -50 HP, +30% MS, -35% Might, -25% CD.
- Quirk and joke characters, [datamined] individual wiki pages:
  - **Exdash Exiviiq**: 77 HP, +100% Luck, every other stat worse ("At least they're lucky"); costs 777 gold.
  - **Toastie**: 1 HP, Peachone, +100% Luck.
    - +9,899 Max HP at L100 and +65,520 Armor at L200, so they can tank the Reaper. The only character past the 50-Armor cap.
    - Tagline "So much potential."
  - **Peppino**: -100% Move Speed. He cannot move without speed items, and starts with Soul Eater and -60% Area, growing area on the Fibonacci levels 2/3/5/8/13/21.
  - **Avatar Infernas**: grows +2% Move Speed and -0.25% Cooldown per level without cap. He "grows stronger with every level, but also loses control", so at high level he is too fast to steer.
  - **Leda**: +100% Might, +5 Armor, -80% Greed, -20% MS.
  - **Queen Sigma**: the reward for finishing the 1.0 Collection.
    - 333 HP, +50% almost everything, +108 Reroll/Skip/Banish, +1% Might and Growth per level uncapped.
    - Picks any Arcana at levels 2, 3, 77 and 108; immune to Golden Eggs.
- Duo characters have a follower who shares the upgrade pool and takes turns levelling. [community] wiki/Characters
- Names and tone: the cast's names began as placeholder jokes on Italian pop culture.
  - Examples: Belpaese is a cheese brand; Suor Clerici is presenter Antonella Clerici; Christine Davain is Cristina D'Avena; Big Trouser is Pantalone; Poe Ratcho is from Roman "poraccio".
  - Galante kept them once the game took off, though he "might have thought twice" about obscure memes. [press] https://filmstories.co.uk/features/vampire-survivors-exploring-its-trove-of-italian-cultural-references/ ; [press] https://www.gamingonlinux.com/2023/07/check-out-the-mini-vampire-survivors-documentary/

---

## 4. Stages: gimmicks, items, events, set pieces

### 4.1 Base-game stage gimmicks
All rows [datamined] https://vampire.survivors.wiki/w/Stages plus the individual stage pages.

| Stage | Type / limit | Gimmick |
|---|---|---|
| Mad Forest | Normal, 30 min | Open field. Scripted swarms (table 4.3). Giant Blue Venus at 25:00 unlocks Hyper |
| Inlaid Library | Normal | A hallway bounded by bookshelves; movement is left/right only, and enemies arrive from both ends in vertical crowds. Grim Grimoire 4 tilesets west, guarded by 2 witches. Hag at 25:00 |
| Dairy Plant | Normal | Dairy carts on rails launch and plough through enemies once damaged. "Trap pizza" plates trigger 1 of 9 unavoidable events (20 s cooldown). Milky Way Map 3 tiles south, Ars Gouda 6 south |
| Gallo Tower | Normal | Vertical tower. Floor traps trigger 1 of 7 events (poltergeist roulettes etc.). Secret room through a magic mirror. Giant Enemy Crab at 25:00 (a meme) whose pincers regrow |
| Cappella Magna | Normal | Stained-glass windows release pillars of light. Earlier stages' reapers (Drowner floods the lower map, Stalker, Trickster with fake gems) appear every 5 min. At 30:00 the screen goes black, a 30 s countdown runs, and 5 reapers fuse into The Ender |
| Il Molise | Bonus, 15 min | Enemies don't move, and spawn tiled off-screen (500 per wave), so you must carve space. Anfora swarm at 21:00 is a gold piñata |
| Moongolow | Bonus, 15 min | Merchant, 16 floor passives, amphora gold every 10 s. With 1 of 20 characters: lunar eclipse (red screen, detuned music, fish-eye at 14:00, Moon Trinacria) → the game "freezes" → teleport to Holy Forbidden (2-min stage holding the Yellow Sign) |
| Whiteout | Bonus | Fire weapons deal extra damage |
| The Lycaeum | Bonus | Teleporters; Big Troubler merchant |
| The Coop | Bonus | Map grows every minute; -65% XP |
| Space 54 | Bonus | Unusual allies and enemies; 5 Candelabradors and 5 Empty Tomes on the floor |
| Carlo Cart | Bonus | Racing stage; the map scrolls and you can't stop |
| Green Acres | Challenge | Random waves from all unlocked stages |
| The Bone Zone | Challenge | No item drops, only gold. Enemy HP +0.3×/min uncapped, speed +0.05/min. Sketamari carries the Forbidden Scrolls |
| Boss Rash | Challenge | Boss waves; Atlas Gate at centre after 7 min |
| Laborratory | Challenge | Levers give items or trigger waves |
| Westwoods | Challenge | Casino contraptions; wheel-spin merchant |
| Bat Country | Challenge | Scaling enemies, -75% XP; relics appear at 9:00 and 18:00 on a diamond square |
| Astral Stair | Challenge | Teleporters |
| Mazerella | Challenge | Maze |
| Tiny Bridge | Challenge | A narrow bridge |
| Eudaimonia Machine | Special | See §1.1 |
| Room 1665 | Special | See §1.8 |

- DLC stages mostly import the partner's signature, [datamined] wiki/Stages; [press] https://www.pockettactics.com/vampire-survivors/ode-to-castlevania-dlc-review:
  - Neo Galuga: horizontal run-and-gun (Contra).
  - Hectic Highway: racing.
  - Polus Replica: Among Us tasks; the Rosary triggers on dead crewmates.
  - Ode to Castlevania: a sprawling castle with gates that open areas and fixed boss locations, portals back to "where your last run ended", and "can't be fully cleared in one run".

### 4.2 Stage items, light sources, pickups
- Every normal stage has fixed passive items near spawn (e.g. Dairy: Attractorb NW, Armor NE, Wings SW, Candelabrador SE), plus relics and coffins at fixed tileset offsets. Maps become memorised routes ("go south for the Gouda"). [datamined] wiki/Dairy_Plant
- Light sources are braziers and candles, a Castlevania homage. [datamined] https://vampire.survivors.wiki/w/Light_source
  - 10 HP; they spawn just off-screen; destructible chance per stage is multiplied by Luck (Mad Forest 10% base, 50% cap).
  - Drop weights:

| Pickup | Weight | Available from player level |
|---|---|---|
| Gold Coin | 50 | 0 |
| Floor Chicken | 12 | 12 |
| Coin Bag | 10 | 0 |
| Orologion | 2 | 4 |
| Vacuum | 2 | 12 |
| Rosary | 1 | 8 |
| Gilded Clover | 1 | 30 |
| Rich Coin Bag | 1 | 5 |
| Nduja Fritta Tanto | 1 | 0 |
| Little Clover | 1 | 0 |

- Pickup effects [datamined] https://vampire.survivors.wiki/w/Pickups:
  - Rosary: kill everything on screen.
  - Orologion: freeze all enemies for 10 s.
  - Vacuum: pull every gem on the map.
  - Nduja Fritta Tanto: breathe fire for 10 s. Sorbetto is the ice version.
  - Little Clover: +10% Luck, unlimited.
  - Gold Finger: 14 s invincible frenzy, then a prize based on kills.
  - Several pickups are evolution catalysts (Rosary + Seraphic Cry → Weird Souls Purifier; Vacuum → Lavatrix Machina), so even pickups have hidden depth.

### 4.3 Stage events: the Mad Forest script
[datamined] https://vampire.survivors.wiki/w/Mad_Forest

| Time | Event |
|---|---|
| 2:00 | Bat Swarm (100%, ×3) |
| 5:00 | Flower Wall closes a ring of Venus plants for 30 s |
| 7:00 | Bat Swarm (80%, ×6) |
| 10:00 | Flower Wall, 60 s |
| 13:00 | 2× Ghost Swarm (×21) |
| 15:00 | Flower Wall |
| 20:00 | 2× Bat Swarm (×21) |
| 25:00 | 6 Flower Walls in a row |
| 27:00 | Guaranteed Ghost Swarm |
| 29:00 | Guaranteed Bat Swarm |
| 30:00 | Reaper |

- Event mechanics [datamined] https://vampire.survivors.wiki/w/Events:
  - Map events (swarms crossing the screen, encircling rings) run outside the spawn cycle.
  - Wave events fire at fixed seconds; Luck reduces the chance of hostile events (chance / Luck).
  - Traps on Dairy and Gallo are pressure plates.
  - At 300 live enemies normal spawning stops, and only bosses and map events can still spawn.
- Why they are memorable [estimate]: each one breaks the default "kite in a circle" behaviour.
  - A flower wall cages you.
  - A swarm forces a perpendicular dodge.
  - Floods, traps and the corridor change where you can go.
  - Set-piece bosses at fixed minutes (the 25:00 Hyper boss, the 30:00 Reaper or The Ender) give each stage a "beat sheet" that players retell.

---

## 5. Juice and feel
- Feedback stack, [analysis] Allen 2024 https://mechanicsofmagic.com/?p=31948 and [press] https://www.thevibes.com/articles/lifestyles/53373/vampire-survivors-an-escalating-dopamine-rush-disguised-as-a-retro-game:
  - Enemies flash when hit and crumble to dust when killed.
  - Every gem pickup chimes; walking into a gem pile is a "chorus of chimes" as the XP bar fills.
  - Late game is "a certifiable symphony of sounds"; the experience is "sustained and exponentially growing".
- Gem economy keeps the vacuum fantasy cheap: past 400 gems on the ground, new XP accumulates into a single red gem instead of more sprites. [datamined] https://vampire.survivors.wiki/w/Experience_Gem
- The chest pause is covered by the pacing study. One quote: Galante says slot design involves "a huge attention to detail on the sounds, the animations, and the sequences". A player: "Why would I skip the animation? That's the best part of this game!" [analysis] Allen 2024
- The power fantasy was the explicit test target.
  - Galante "didn't have a vision… I just put elements in to try and make things fun".
  - He spent much testing time with only 2-3 weapons, trying to get as much on screen as possible. [press] PC Gamer (via search summary) https://www.pcgamer.com/uk/vampire-survivors-creator-didnt-have-a-vision-when-he-started-making-the-game-that-allowed-him-to-quit-his-job/
  - The early prototype was "ugly to look at but really fun to play". [press] NME Feb 2022
- Deliberately lo-fi art: the Noclip doc describes downgrading visuals to "make it crappier" and "replicate the exact look of the original game". [press] https://80.lv/articles/vampire-survivors-developer-on-its-design-sudden-success
- Readability argument: "the core challenge is crystal clear, and you can understand the stakes from a single screenshot". The game uses familiar codes (bats, timer, damage numbers). [analysis] JB Oger 2023 https://jboger.substack.com/p/the-secret-sauce-of-vampire-survivors
- Visual and accessibility options [community] https://vampire.survivors.wiki/w/Options:
  - Damage Numbers toggle.
  - Flashing VFX toggle; the Pentagram flash respects it since 1.6.
  - Disable blood and Weapons ScreenShake toggles (1.6).
  - Pixel font; solid or transparent borders; "Less physics, more FPS" (0.4.2).
  - Co-op outlines and indicators.
  - There is a photosensitivity warning at boot. [press] https://smallscreen.beehiiv.com/p/play-vampire-survivors
  - There is **no weapon-VFX opacity slider**. Players recall poncle saying it doesn't intend to add one; this is secondhand. [community] https://steamcommunity.com/app/1794680/discussions/0/4631482569784862180 (Nov 2024)
- Audio:
  - Score by Daniele Zandara, with Filippo Vicarelli and Will Davies. Galante "usually has the vision of a new stage or character and explains the main feeling".
  - The tracks were later re-recorded with the Budapest Art Orchestra (largest session 56 musicians). [press] https://www.nme.com/news/vampire-survivors-soundtrack-vinyl-iam8bit-3599674 ; https://80.lv/articles/vampire-survivors-dropped-videos-of-orchestra-soundtrack-recordings/
  - Music is also a mood switch: the Moongolow eclipse detunes it, Leda's descent replaces it with wind, and the Bestiary has its own track. [community] stage pages

---

## 6. Co-op, DLC and crossovers

### 6.1 Co-op
- **Local** (1.6, 17 Aug 2023, with the Switch launch and the new Unity engine). [community] https://vampire.survivors.wiki/w/Co-op ; [press] https://www.PocketGamer.com/vampire-survivors/co-op/
  - Up to 4 players on one shared screen (no split-screen), each needing their own input. Characters can't be duplicated.
  - XP is shared and players take level-ups in turn. Players can vote on cards, and a Skip passes the level-up to the next player.
  - Chests are random by default, or sequential as an option.
  - A dead player becomes a coffin that refills over time, faster if someone stands near it.
  - Weapon slots shrink with player count: 4 each with 2 players, 3 with 3, 2 with 4.
  - The Friendship Amulet (co-op only) levels a weapon for everyone.
  - "Share Passives" lets players evolve with each other's items.
  - Golden Eggs are disabled. Co-op is never required for any unlock.
- **Online** (Steam beta 4 Aug 2025 → 1.14 on 28 Oct 2025; Switch/Epic 31 Oct). [community] wiki/Co-op; [press] https://www.gameinformer.com/2025/10/28/vampire-survivors-balatro-update-is-out-today-alongside-more-castlevania-content-and
  - 4 players, closed lobbies with a code, no matchmaking, no crossplay.
  - Players roam freely, with coloured arrows pointing to teammates.
  - Dead players spectate; pausing makes you invulnerable.
  - Each player chooses whether to apply the run's progress to their own save.
- Co-op is the weakest-rated area in aggregated Steam reviews: 20 mentions of bugs and server issues. [analysis] https://vaporlens.app/app/1794680

### 6.2 DLC and crossovers

| DLC | Date | Price | Partner | Notable contents |
|---|---|---|---|---|
| Legacy of the Moonspell | 15 Dec 2022 | $1.99 | original | Mt. Moonspell, yokai |
| Tides of the Foscari | Apr 2023 | $1.99 | original | Lake and Abyss Foscari; unlock chains like "With Keitha, break the Seal of the Lake" |
| Emergency Meeting | 18 Dec 2023 | $2.49 | Among Us | 9 characters, 15 weapons, 1 Adventure, 6 tracks, 20 in-game-only achievements; tasks on Polus Replica |
| Operation Guns | 9 May 2024 | $2.49 | Contra | Neo Galuga run-and-gun, Hectic Highway racing, Contra pickups (Barrier, Grenade, Rapid Fire) |
| Ode to Castlevania | 31 Oct 2024 | $3.99 | Konami | 96 characters, the castle mega-map, portals; Pocket Tactics 9/10 |
| Emerald Diorama | 10 Apr 2025 | free | Square Enix / SaGa Emerald Beyond | "Glimmer" (a chance to learn a technique on attack); came about because "Luca … is a huge fan of the SaGa franchise" |
| Ante Chamber | 28 Oct 2025 | free | Balatro | 4 Jokers; Survarots (Balatro-style stat cards); gated behind the Joker Disk, 50,000 gold from Xanthia in Moongolow |
| Legacy of the Bloodmoon | 28 Aug 2026 | $0.99 | original | Red Moon Manor XL, 10+ characters, 16+ weapons, 8 tracks |

- Sources: [press] Wikipedia https://en.wikipedia.org/wiki/Vampire_Survivors; TouchArcade and TechRadar (prices); Pocket Tactics; [press] https://gematsu.com/2025/04/vampire-survivors-free-saga-emerald-beyond-collaboration-dlc-emerald-diorama-now-available; [press] https://www.kitguru.net/gaming/mustafa-mahmoud/free-ante-chamber-update-brings-balatro-to-vampire-survivors/; [press] https://www.siliconera.com/next-vampire-survivors-dlc-expansion-is-legacy-of-the-bloodmoon/ ; https://mp1st.com/?p=313350
- Moonspell's price was later cut to $0.99 to match Bloodmoon. [press] mp1st
- The game was renamed "Vampire Survivors - First Survivaton" (June 2026). "Survivaton" ("survive a ton") is poncle's label for Survivors-built spin-offs; Switch 2 and VR (Meta Quest, Nov 2025) versions followed. [press] https://www.gematsu.com/2026/06/vampire-survivors-dlc-legacy-of-the-bloodmoon-announced-alongside-survivaton-label
- Vampire Crawlers is a deckbuilder spin-off by Nosebleed Interactive, released 21 Apr 2026 at $9.99, Game Pass day one. [press] https://www.rpgsite.net/news/19924-vampire-crawlers-launches-on-april-21-for-ps5-xbox-series-switch-and-pc
- The rule that keeps DLC from splitting the player base: DLC adds only characters, weapons and stages; mechanics go to the base game free. "no key feature will ever be gatekept by a paywall" (end-2022 Steam letter). [official] via [press] https://www.thegamer.com/vampire-survivors-weird-and-big-update-soon/
- Free-update cadence [community] https://vampire.survivors.wiki/w/Updates:
  - A major numbered update about every 2 months in 2023-24: 1.3 Feb, 1.4 Apr, 1.5 Jun, 1.6 Aug, 1.7 Oct, 1.8 Dec 2023; 1.9 Feb, 1.10 Apr, 1.11 Aug 2024.
  - Each update had a headline stage or feature (Whiteout, Adventures, Space 54, Laborratory, Darkasso, Lycaeum). 1.15 (Jun 2026) brought The Lycaeum, 3 Darkanas, 3 relics and multiple save slots.
  - Patch entries per year: 2022 36, 2023 10, 2024 10, 2025 17, 2026 34 (to Oct).
- Crossover lessons, [press] Push Square Nov 2024 https://www.pushsquare.com/features/interview-metal-gear-would-be-too-much-pressure-for-vampire-survivors-maker and Pocket Tactics 2024:
  - Partners only where Galante has a personal connection: "if I don't feel a connection there, I can't really push it to the players."
  - He prefers the obscure: "I'd rather do something very obscure that I'm the only one in the world or in the West who knows."
  - Konami proposed the Contra-then-Castlevania order.
  - The free collabs (SaGa, Balatro) are peer cross-promotion.
  - Gating Ante Chamber behind 50,000 in-game gold turns free content into a goal for veterans. [estimate]
- The risk Galante himself names: "I'm starting to feel like we're doing too many [DLCs] somehow." [press] https://www.pockettactics.com/vampire-survivors/interview

---

## 7. Developer philosophy (Luca Galante / poncle)
- **Fun over balance**: "It's absolutely not balance; balance is completely out of the window. I just want to make stuff that is fun." "Still crazy, still unbalanced, but different for sure." [press] Pocket Tactics, Oct 2024 https://www.pockettactics.com/vampire-survivors/interview
- **A personal project**: "I still treat Vampire Survivors as my little project that is made for me to have fun with." DLC themes "all come from games that I never finished, or … D&D campaigns that I ran years and years ago." [press] Pocket Tactics 2024
- **Feedback sets priorities, not direction**: "I let player feedback affect a lot of decisions, but they're mostly about what to prioritize." [press] Pocket Tactics 2024
- **No public roadmap**: "I don't want to have to put up a roadmap that will just lock me into making decisions." He calls it a "secret roadmap" because "expectations create pressure". Also: "Not plan on nerfing anything." [press] NME, 3 Feb 2022 https://www.nme.com/features/vampire-survivors-creator-luca-galante-talks-quitting-his-job-to-fulfil-his-promise-3153107
- **Emergent theme, no lore**: "I usually start getting blocked by thinking about the lore behind things". The title, items and look were "born out of chance, it's pure random." [press] NME 2022
- **Borrowed instincts**: "settling on three to four options when leveling up felt like the perfect balance." "A lot of it 'just feels right' to me because I've seen it in another game." [press] Android Police, 17 Mar 2024 https://www.androidpolice.com/vampire-survivors-developer-interview/
- **Monetisation**: "if a game is designed around monetization it often is quite predatory." "the problem is not if a game hooks you but if and how it tries to get money out of you once you enjoy it." "making a really fun game is no problem as long as the monetization is upfront and fair." [press] Android Police 2024
- **Price**: "I'd rather find a price that feels fair"; "Poncle is a company with no investors". [press] Push Square 2024. The base game is $4.99. [press] TechRadar
- **No sequel cash-in**: "I feel like I'm cheating the players, really, because I can just make more content for this game." [press] Push Square 2024. A sequel "should offer something radically new". [press] https://80.lv/articles/vampire-survivors-dev-says-the-sequel-to-the-game-is-unlikely/
- **Small and steady**: "We are still only 20 people… it takes a while to get new fun content ready." "We don't really have ambitions to make a super big game." [press] Android Police 2024. "not planning to let go of Vampire Survivors anytime soon" (FGS, June 2026). [press] via search summary
- **"Accidental core pillars"**: the Vampire Crawlers coverage says poncle wants to carry VS's pillars (accessibility, immediacy, affordability, replayability) into other genres. Galante: "hopefully the first in a series of spin-offs!" [press] (Nov 2025, secondhand via checkpointgaming and Xbox Wire coverage; exact wording not verified)
- **Tone as strategy**: poncle's only community manager, Beth Molloy, gave a GDC 2023 talk on the game's "quirky, personal and fun tone" in-game and on socials. [official] https://www.gdcvault.com/play/1028861/Community-Management-Summit-Surviving-Vampire
- **Not found**: no GDC design talk by Galante (only Molloy's community talk); no Game Maker's Toolkit, Design Doc or Jonas Tyroller VS video; no source for the phrases "players should feel smart" or "everything is a reward". Don't attribute them to him.

---

## 8. Criticisms beyond pacing
- **Late-game visual clutter**: with Endless and Limit Break, effects "cover the screen", and some evolutions are singled out as making the map unreadable.
  - Players ask for an opacity slider, projectile caps, per-weapon hide toggles, and boss markers drawn above effects. Turning off damage numbers "helps only a little". [community] Steam thread Nov 2024
  - Aggregated Steam reviews cite "Overwhelming visual effects" and performance drops (26 performance mentions). [analysis] vaporlens
  - The genre version of the complaint: RPS's Ed Thorn wrote (2022) that most clones did a poor job of separating the player from visual clutter. [press] via https://en.wikipedia.org/wiki/Vampire_Survivors%E2%80%93like
- **Photosensitivity**: a boot warning and a flashing toggle, but enemies flash on every hit. [press] smallscreen
- **"Plays itself" / idle-game criticism**:
  - Edge: "an orgy of cheap thrills, easy to pour hours into in a way reminiscent of idle games and slot machines". [press] Edge review via search summary
  - "with a good enough set of fully evolved weapons… it can practically become an idle game"; "everything levels up after successive attempts, so figuring out weapon synergy is completely pointless". [community] backloggd and itch reviews
  - jmduke: "extremely fun, but feels… shallow". [analysis] https://jmduke.com/posts/vampire-survivors.html
  - Defence: level-up choices supply most of the agency. [press] Keengamer
  - Brave Story's "Random LevelUp" and Limit Break's "RANDOM always" options make the automation explicit. [datamined]
- **Repetition and slow start**: 29 Steam-review mentions of "repetitive" and 24 of "slow start". Yet "extensive unlockable content" is the #2 praise (50 mentions). Players do not list "too many unlocks" as a complaint. [analysis] vaporlens
- **DLC grind**: Ode reviews cite "excessive grind, chain-based unlocks, and poor integration of DLC content" and screen clutter. [analysis] https://vaporlens.app/app/3210350/vampire_survivors_ode_to_castlevania
- **Low-uptake systems**: Adventures 1.8-4.2% completion; Seal All 2.2%, which is impossible without DLC unless you seal unseen weapons. Some late systems are built for a tiny audience. [official] Steam stats; [datamined] wiki/Seal
- **Gambling psychology**: critics tie the chest, chimes and near-misses to Galante's slot-machine career. They concede it is "tame compared with real gambling" but warn about players with weak self-regulation. [analysis] Howell 2023 https://theconversation.com/vampire-survivors-how-developers-used-gambling-psychology-to-create-a-bafta-winning-game-203613 ; Allen 2024
- **Dev-side worries**: "too many DLCs"; a crash if you reach level 14 before talking to The Directer (Sammy only), showing that system interactions are hard to test at this scale. [press]/[community]

---

## 9. Genre-wide: why survivors-likes are compelling (non-pacing explanations)

Most-cited explanations, roughly by frequency:

1. **One input moves the skill to positioning and build choice.**
   - The game is "a casual game at heart, where you don't need to be mechanically skilled to feel the thrill of power". [analysis] Oger 2023
   - Automatic attacks mean "players focus on movement and positioning", giving a low learning curve. [analysis] Howell 2023
   - Klein: the genre is defined by build-crafting, not execution, and dashes or telegraphs that demand reaction time are "cowardly design" that "shies away from what makes this genre so different". [analysis] https://danielzklein.com/horde-survivor-survivor/ (Mar 2025)
2. **The power-fantasy inversion ("bullet heaven")**: "you are the boss crushing thousands of ants". The David-vs-Goliath arc flips mid-run. [analysis] Oger 2023
3. **Variable rewards and escalating audiovisual stimulus**, with near misses ("the future of a run always feels like a landscape of limitless potential"). [analysis] Allen 2024; Howell 2023
4. **Nothing is wasted**: "No run ever feels wasted", because gold and unlocks carry over; players credit their skill for gains that are mostly meta-progression. [analysis] Howell 2023; Oger 2023
5. **A constant drip of goals and mastery**: VS "is not a game that 'hides the fun'"; "yes, you survived a run, now how do you break it?" [analysis] Bycer, Game Wisdom, Feb 2025 https://game-wisdom.com/critical/success-vampire-survivors
6. **Accessibility**: price, short sessions, low specs and Steam Deck ("Low system requirements" 26 and "Steam Deck" 18 praise mentions). [analysis] vaporlens; [analysis] Tampere PlayLab blog
7. **Readable from one screenshot**, which suits streaming and YouTube discovery (the game took off via YouTubers in early 2022). [analysis] Oger; [press] Wikipedia
8. **Personality and humour**: Megabonk was described as "a slot machine for gags disguised as a Vampire Survivors-like" and sold 1M copies in 2 weeks (2025). [press] PC Gamer headlines, via Wikipedia's Survivors-like article
9. **Iteration is a virtue**: "gaming is an inherently iterative medium". [press] A.V. Club 2024 via Wikipedia

Peer data points relevant to D2 Survivors:
- **Halls of Torment** (the "Vampire Survivors x Diablo" one; Diablo I/II-inspired visuals, 1M+ sold by Oct 2024):
  - Items found in a run can be stored in a well and bought for permanent use. Bosses drop ability scrolls and a choice of 1 of 3 gear pieces.
  - Achievements are quests (300 → 500 at 1.0), and they unlock content.
  - Agony mode is endless escalation after beating a stage's Lord, with Champion enemies and green "Uncommon" item variants.
  - Design rule: "the player should always stay in direct control of the character and be able to move in a precise manner."
  - Sources: [press] https://en.wikipedia.org/wiki/Halls_of_Torment ; https://fullcleared.com/features/inside-halls-of-torment-an-interview-with-chasing-carrots/ ; [community] https://primagames.com/gaming/halls-of-torment-what-is-agony-mode ; https://dotesports.com/indies/news/all-halls-of-torment-achievements-and-how-to-get-them
- **Brotato**: characters unlock by winning on Danger 0-5. Character × difficulty forms a completion grid, plus cumulative-kill unlocks (300 → 20,000). [community] https://commonsensegamer.com/brotato-how-to-unlock-all-characters/
- **Megabonk**: 236 quests (Sep 2025), plus a scarce "Silver" meta-currency. Some unlocks are criticised as RNG grind. [community] https://www.dexerto.com/wikis/megabonk/all-characters-how-to-unlock-them
- **Deep Rock Galactic: Survivor**: added objectives (mine, kill quota, 30-s extraction).
  - After a month adding missions: "we found the game was more complicated, but not more fun", so they pulled back.
  - Use the IP for identity (weapons, Bosco), not as a checklist. [press] NME Jun 2023 https://www.nme.com/features/deep-rock-galactic-survivor-finds-joy-in-breaking-the-rules-of-vampire-survivors-3461649

---

## Takeaways for a Diablo II survivors game [estimate]

All of this section is my inference.

1. **Make the meta-UI loot, using D2's own quest items as relics.** VS hides its map, bestiary, music player, evolution viewer, modes and Arcanas inside relics placed at fixed map spots with arrows. D2 already has a perfect set:
   - Horadric Cube → evolution and recipe viewer (Grim Grimoire role), later "transmute".
   - Scroll of Inifuss → opens Tristram as a secret stage.
   - Wirt's Leg → cow level.
   - Horadric Malus → Charsi's permanent upgrades.
   - Book of Skill / Golden Bird / Lam Esen's Tome → small permanent stat unlocks.
   - Khalim's Will → Act III secret.
   - Hellforge Hammer → a rune or socket system.
   - Mephisto's Soulstone → an endless-mode toggle.

   Place them at fixed compass offsets per act, show an arrow, and guard each with a set-piece. That makes each relic a "first run to fetch X" goal, the way 55-72% of VS players went and fetched the Randomazzo or the Milky Way Map.
2. **Use D2's quest log as the unlock list, and let rewards be D2's actual quest rewards.**
   - Den of Evil → Akara's respec (D2's real reward). Sisters' Burial Grounds → a mercenary companion. Tools of the Trade → Charsi imbue. Radament → a skill point. Lam Esen → stats.
   - Then layer VS-style teach-a-verb unlocks: "Find a Shrine" → shrine pickups enter the pool; "Hold 6 skills" → +1 slot; "Evolve a skill" → the next catalyst.
   - Keep per-class goals, VS's "L50 with X" pattern: e.g. "Kill Andariel with the Necromancer" → that class's Arcana-equivalent.
   - Show a **7 classes × 3 difficulties × 5 acts checkmark grid**, the Brotato danger grid plus VS's per-character stage checks. It is a free, long-lived to-do list with no new content needed.
3. **Build a Collection grid ("Horadric Codex") and a Bestiary ("Monster Lore", Deckard Cain's voice).**
   - Grid columns: skills, evolutions, uniques, sets, runes, shrines and relics, with "???" silhouettes colour-coded by rarity (D2's white/blue/yellow/gold/green).
   - Milestones unlock things (50 entries → stash tab or cosmetics).
   - Bestiary entries should be funny, and should flag monsters tied to unlocks: "Kill 3,000 Fallen" → a Fallen-shaman joke character. VS outsourced its bestiary voice to a known writer, and that was good press.
4. **Use super-uniques as VS's hidden enemies.**
   - Bishibosh, Rakanishu, Griswold, Pindleskin, the Countess, the Cow King and Uber Tristram are natural "hidden enemy → unlock" targets, like Leda at the bottom of Gallo Tower or Sketamari in The Bone Zone. The Cow King → a cow character is the obvious joke unlock.
   - The Secrets menu could be "Stay a while and listen": Cain's vague hints, plus typed spells that are also skip-codes for grindy unlocks. VS shows that codes can give accessibility and community lore at once.
5. **Give each act stage a VS-style gimmick plus a scripted beat sheet drawn from D2 geography.**

   | D2 location | Gimmick | VS analogue |
   |---|---|---|
   | Maggot Lair / Arcane Sanctuary corridors | Movement restricted to a corridor | Inlaid Library |
   | Arcane Sanctuary | Teleport pads | Lycaeum, Astral Stair |
   | River of Flame | Narrow bridge | Tiny Bridge |
   | Tal Rasha's 7 tombs | One of seven is real | |
   | Kurast | Docks and water | Drowner flood |
   | Chaos Sanctuary | Five seals; opening all calls Diablo | Cappella Magna's reapers fusing into The Ender |
   | Ancients | Three bosses at once | |

   - Use D2's shrines as light-source pickups, not just barrels: Experience, Gem (gem vacuum), Skill, Monster and Exploding shrines.
   - Add D2-flavoured stage events: Quill Rat volleys, Fallen packs that shamans revive, an Andariel poison ring like VS's flower walls, and Duriel's tiny-room jump-scare.
6. **Keep the boss-at-fixed-minute structure for memorability.** A 25:00-style "beat it to unlock Hyper" boss per act maps onto Nightmare and Hell unlocks. Act bosses with set entrances become the stories players retell.
7. **Let run modifiers rewrite rules, not add stats.**
   - VS Arcanas change rules: XP turns into projectiles; empty slots give power. D2 candidates: runewords (pick at start, earn at the act-boss chest), Horadric Cube recipes as mid-run choices, or Terror-tier affixes the player accepts for more loot.
   - Unlock them through class and act mastery so they double as goals.
8. **Plan for endless runs and readability from day one.**
   - VS's worst late-game complaint is unreadable screens after Limit Break and Endless.
   - Ship an effects-opacity slider (own and ally), a "hide my persistent auras" option and damage numbers off.
   - Draw elite and unique name-plates and boss crests above VFX. D2's coloured names already provide this.
   - Merge XP orbs past a cap, as VS does at 400 gems.
   - Endless "+skill" growth past level 20 (D2 allows it) should remain a choice per level-up, like Limit Break's stat picks. Don't auto-roll it, or the game "plays itself".
9. **Golden-Egg-style infinite sinks need an undo and an off switch.** Charsi's permanent upgrades and Gheed's gamble are D2's version. Add a toggle to disable permanent bonuses, a respec or refund, and per-class tracking. Keep Gheed playful and transparent (no real money, odds shown) so the slot-machine critique doesn't apply.
10. **Make seals and banish meta-unlocks once the pool grows.** With 7 classes × 3 trees, the card pool explodes. VS's Seals and MEGA SEAL let veterans curate it; unlock them by banishing N cards in one run, as VS does.
11. **Humour and personal voice are a feature.** VS's placeholder jokes, Toastie, a Mario coffin line and an inverted title screen are what players share. D2 has its own deep joke canon to draw on: "there is no cow level", Wirt's leg, Gheed's greed, "Stay a while and listen", the Hell Bovine, the Diablo Clone / "Stone of Jordan sold" event. Use at most one big meta-joke, like the Eudaimonia title-screen flip.
12. **Ship content like VS: steady free "act" drops, mechanics free, never gated.** A small team should favour a headline stage or system every ~2 months over big expansions. DRG Survivor's lesson applies too: test whether added objectives (D2 quests) make the game "more complicated, but not more fun", and keep the auto-shooter core.
13. **Co-op later, shared screen first.** VS's local co-op used shared XP, turn-taking level-ups, coffin revives and fewer slots per player. That is cheap and fun. Online came 2 years later, without crossplay, and is the most-criticised area. Don't require co-op for any unlock.
14. **Don't over-build ultra-late systems.** VS Adventures reach 2-4% completion and Seal All 2%. Spend effort where the funnel is: the first ~15-20 h (5 acts, Normal → Nightmare, first relics, the first secret stage). The secret cow level should sit around VS's Yellow Sign tier, about 1 in 3 players.

---

## Sources

Wiki and data (vampire.survivors.wiki unless noted)
- https://vampire.survivors.wiki/w/Arcana
- https://vampire.survivors.wiki/w/Unlocks
- https://vampire.survivors.wiki/w/Secrets
- https://vampire.survivors.wiki/w/Relics
- https://vampire.survivors.wiki/w/Characters
- https://vampire.survivors.wiki/w/Secret_characters
- https://vampire.survivors.wiki/w/Stages
- https://vampire.survivors.wiki/w/Collection
- https://vampire.survivors.wiki/w/Bestiary
- https://vampire.survivors.wiki/w/Adventures
- https://vampire.survivors.wiki/w/Limit_Break
- https://vampire.survivors.wiki/w/Merchant
- https://vampire.survivors.wiki/w/Seal
- https://vampire.survivors.wiki/w/Golden_Egg
- https://vampire.survivors.wiki/w/Light_source
- https://vampire.survivors.wiki/w/Events
- https://vampire.survivors.wiki/w/Gold_Fever
- https://vampire.survivors.wiki/w/Pickups
- https://vampire.survivors.wiki/w/Experience_Gem
- https://vampire.survivors.wiki/w/Options
- https://vampire.survivors.wiki/w/Co-op
- https://vampire.survivors.wiki/w/Evolution
- https://vampire.survivors.wiki/w/Grim_Grimoire
- https://vampire.survivors.wiki/w/Coffin
- https://vampire.survivors.wiki/w/Updates
- https://vampire.survivors.wiki/w/Eudaimonia_Machine
- https://vampire.survivors.wiki/w/Moongolow
- https://vampire.survivors.wiki/w/Il_Molise
- https://vampire.survivors.wiki/w/Inlaid_Library
- https://vampire.survivors.wiki/w/Dairy_Plant
- https://vampire.survivors.wiki/w/Gallo_Tower
- https://vampire.survivors.wiki/w/Cappella_Magna
- https://vampire.survivors.wiki/w/Mad_Forest
- https://vampire.survivors.wiki/w/The_Bone_Zone
- https://vampire.survivors.wiki/w/Room_1665
- https://vampire.survivors.wiki/w/Exdash_Exiviiq
- https://vampire.survivors.wiki/w/Queen_Sigma
- https://vampire.survivors.wiki/w/Krochi_Freetto
- https://vampire.survivors.wiki/w/Mortaccio
- https://vampire.survivors.wiki/w/Peppino
- https://vampire.survivors.wiki/w/Leda
- https://vampire.survivors.wiki/w/Avatar_Infernas
- https://vampire.survivors.wiki/w/Toastie
- https://steamcommunity.com/stats/1794680/achievements (global percentages, parsed 2026-10-20)
- https://steamcommunity.com/app/1794680/discussions/0/4631482569784862180 (visibility thread)
- https://steamcommunity.com/app/1794680/discussions/0/3765605292809507406 (checkmarks)
- https://isthereanydeal.com/game/vampire-survivors/info/ (HLTB figures)
- https://vaporlens.app/app/1794680
- https://vaporlens.app/app/3210350/vampire_survivors_ode_to_castlevania
- https://rogueranker.com/vampire-survivors-achievements/
- https://gameplay.tips/guides/vampire-survivors-ultimate-basic-guide-weapons-passive-boosts-characters-etc.html
- https://gamepretty.com/vampire-survivors-weapons-passive-boosts-characters-maps-and-beginner-tips/

Interviews and press
- https://www.pockettactics.com/vampire-survivors/interview (Oct 2024)
- https://www.pushsquare.com/features/interview-metal-gear-would-be-too-much-pressure-for-vampire-survivors-maker (Nov 2024)
- https://www.androidpolice.com/vampire-survivors-developer-interview/ (Mar 2024)
- https://www.nme.com/features/vampire-survivors-creator-luca-galante-talks-quitting-his-job-to-fulfil-his-promise-3153107 (Feb 2022)
- https://www.pcgamer.com/uk/vampire-survivors-creator-didnt-have-a-vision-when-he-started-making-the-game-that-allowed-him-to-quit-his-job/
- https://www.thegamer.com/vampire-survivors-weird-and-big-update-soon/ (Jan 2023, Steam letter)
- https://80.lv/articles/vampire-survivors-developer-on-its-design-sudden-success (Noclip doc, Jul 2023)
- https://www.gamingonlinux.com/2023/07/check-out-the-mini-vampire-survivors-documentary/
- https://80.lv/articles/vampire-survivors-dev-says-the-sequel-to-the-game-is-unlikely/
- https://filmstories.co.uk/features/vampire-survivors-exploring-its-trove-of-italian-cultural-references/ (Apr 2023)
- https://www.gdcvault.com/play/1028861/Community-Management-Summit-Surviving-Vampire (GDC 2023)
- https://en.wikipedia.org/wiki/Vampire_Survivors
- https://en.wikipedia.org/wiki/Vampire_Survivors%E2%80%93like
- https://www.gematsu.com/2026/06/vampire-survivors-dlc-legacy-of-the-bloodmoon-announced-alongside-survivaton-label
- https://www.siliconera.com/next-vampire-survivors-dlc-expansion-is-legacy-of-the-bloodmoon/
- https://mp1st.com/?p=313350 (Bloodmoon launch, $0.99)
- https://www.gameinformer.com/2025/10/28/vampire-survivors-balatro-update-is-out-today-alongside-more-castlevania-content-and
- https://www.nintendolife.com/news/2025/10/vampire-survivors-to-bring-more-chaos-with-online-co-op
- https://www.PocketGamer.com/vampire-survivors/co-op/
- https://www.pockettactics.com/vampire-survivors/ode-to-castlevania-dlc-review
- https://gematsu.com/2025/04/vampire-survivors-free-saga-emerald-beyond-collaboration-dlc-emerald-diorama-now-available
- https://www.kitguru.net/gaming/mustafa-mahmoud/free-ante-chamber-update-brings-balatro-to-vampire-survivors/
- https://www.techradar.com/gaming/consoles-pc/one-of-the-best-roguelike-games-is-finally-coming-to-ps5-and-ps4-this-month (DLC prices)
- https://toucharcade.com/2023/12/06/vampire-survivors-among-us-crossover-dlc-release-date-price-pc-iphone-android-switch-xbox/
- https://toucharcade.com/2023/12/19/vampire-survivors-emergency-meeting-dlc-review-iphone-steam-deck-xbox-series-x-among-us-switch/
- https://www.rpgsite.net/news/19924-vampire-crawlers-launches-on-april-21-for-ps5-xbox-series-switch-and-pc
- https://www.videogameschronicle.com/news/vampire-crawlers-a-first-person-deck-building-vampire-survivors-spin-off-is-coming-next-year
- https://checkpointgaming.net/news/2025/11/vampire-survivors-takes-on-a-new-form-with-vampire-crawlers/ (via search summary)
- https://ingamenews.com/2026/06/vampire-survivors-update-115-and-legacy.html
- https://www.nme.com/news/vampire-survivors-soundtrack-vinyl-iam8bit-3599674
- https://80.lv/articles/vampire-survivors-dropped-videos-of-orchestra-soundtrack-recordings/
- https://www.thegamer.com/vampire-survivors-giovanna-is-trans/
- https://primagames.com/tips/all-bestiary-members-in-vampire-survivors-listed
- https://smallscreen.beehiiv.com/p/play-vampire-survivors

Analysis and essays
- https://theconversation.com/vampire-survivors-how-developers-used-gambling-psychology-to-create-a-bafta-winning-game-203613 (Howell, Apr 2023)
- https://mechanicsofmagic.com/?p=31948 (Allen, May 2024)
- https://jboger.substack.com/p/the-secret-sauce-of-vampire-survivors (Oger, Mar 2023)
- https://danielzklein.com/horde-survivor-survivor/ (Klein, Mar 2025)
- https://game-wisdom.com/critical/success-vampire-survivors (Bycer, Feb 2025)
- https://seasonedgaming.com/2023/07/27/opinion-appreciating-bullet-heavens
- https://jmduke.com/posts/vampire-survivors.html
- https://www.thevibes.com/articles/lifestyles/53373/vampire-survivors-an-escalating-dopamine-rush-disguised-as-a-retro-game
- https://blogs.tuni.fi/playlab/game-related-media/vampire-survivors-a-humble-game-that-took-the-video-game-industry-by-storm/
- https://aywren.com/2026/08/18/i-finally-played-vampire-survivors

Peer games
- https://en.wikipedia.org/wiki/Halls_of_Torment
- https://fullcleared.com/features/inside-halls-of-torment-an-interview-with-chasing-carrots/ (Sep 2024)
- https://primagames.com/gaming/halls-of-torment-what-is-agony-mode
- https://dotesports.com/indies/news/all-halls-of-torment-achievements-and-how-to-get-them
- https://www.nme.com/features/deep-rock-galactic-survivor-finds-joy-in-breaking-the-rules-of-vampire-survivors-3461649 (Jun 2023)
- https://commonsensegamer.com/brotato-how-to-unlock-all-characters/
- https://www.dexerto.com/wikis/megabonk/all-characters-how-to-unlock-them
- https://pcgamer.com/games/roguelike/megabonk-review

Unreachable or truncated (cited only via search summaries or Wikipedia): Eurogamer (Survivaton), Rock Paper Shotgun (Thorn clutter essay), PC Gamer full texts, TechRadar "everything I resent", Edge review, Epic Games Store news.
