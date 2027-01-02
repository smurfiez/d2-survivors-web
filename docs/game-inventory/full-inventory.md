# D2 Survivors — Complete Content & Systems Inventory

Prepared 2026-12-24 from the game's own wiki at build **20261222.1** (2026-12-22), the
`changelog.json` (125 builds, 2026-10-15 → 2026-12-22) and this repo's docs. Facts only:
"not stated" marks things the sources do not say, and nothing here is invented.

**How to use this document:** it is an inventory of everything the game already has, so
another AI can propose NEW content without duplicating existing features. Cross-check
every idea against this file; the "Known absences, caps and untouched spaces" section at
the end lists documented gaps as a starting point.

**Caveat on lists:** the wiki's Uniques, Sets and Runewords pages load their item lists
from the player's own Diablo II game files, so individual item lists are not reproduced
here — only counts, drop rules and systems.

## At a glance

- **What it is:** D2 Survivors — an unofficial, free, ad-free survivors-ARPG built on
  Diablo II 1.14/LoD and Diablo II: Resurrected art, sound, monsters, items and rules.
  By framara; © 2026 Horchata Studio; still a beta; site `d2survivors.lol`. A run is
  5 acts × 6:00 through D2 areas with auto-casting skills and move-only controls.
- **Classes (8):** Amazon, Assassin, Barbarian, Druid, Necromancer, Paladin, Sorceress,
  and the Warlock (needs D2R game files). Each has 3 skill trees, shared passives, and
  Horadric Codex skill modifiers.
- **Campaign:** Normal → Nightmare → Hell across Acts I–V with D2 act bosses (Andariel,
  Duriel, Mephisto, Diablo, Baal), level-up card picks, chests, skill evolutions,
  synergies, shrines/wells/barrels, named monsters and super uniques, the Secret Cow
  Level and Tristram. Level cap 99. Loadout: 6+6 skill/passive slots (10+10 in Hell),
  10×4 inventory, 8×4 Charms window, weapon swap sets, 3 gear sets.
- **Endgame:**
  - **Terror tiers** — endless scaling (1–9,999; 10:00 clock, 9 waves + act boss, 3
    offers per waypoint, per-tier monster affixes from tier 1, keys from Countess /
    Summoner / Nihlathak, global leaderboards).
  - **The Siege** and **The Infernal Siege** — one long escalating-clock run with boons,
    blue/red act doors, Cow Level access via red portal or Wirt's Leg.
  - **Ubers** — Pandemonium levels (Matron's Den, Forgotten Sands, Furnace of Pain) →
    organs → Uber Tristram (Hellfire Torch + Standard of Heroes); Diablo Clone → Annihilus
    (spawn by selling a Stone of Jordan).
  - **Tools of the Trade** — 7-wave River of Flame draft (pick 4 cards per wave, up to 6
    lines + handicaps) to craft a custom orange item; unlocked by Terror 100.
  - **Charsi's Forge** — Temper / Undo / Clean / Hellforge / Upgrade using Burning
    Essence of Terror; **Larzuk's Essence** sockets items; **Imbue** upgrades white
    bases to uniques; **Gheed's gamble**; **Charsi ranks**.
  - **Training Ground** — Larzuk's dummies (1–50 or boss-rank, tier 1–1,000) with a full
    damage meter and A/B compare.
  - **Hardcore** — separate save, one life, own titles (Destroyer / Conqueror / Guardian),
    own Ladder and "By level" board, graves in camp.
- **Items:** 393 uniques (all D2 1.14 except Rainbow Facet, plus D2R additions), 130 set
  items (all 127 of D2 1.14's 32 sets plus Bane's Garments and Horazon's Splendor), 94
  runewords (78 D2 + 16 D2R; drop pre-made), charms (Small/Large/Grand, skillers, 6
  Sunder Charms, Annihilus, Hellfire Torch, Gheed's Fortune), jewels (magic/rare with
  caster rows), quivers, sockets, ethereal items. Uniques tab collection has 628 places.
- **Mercenaries (5):** Rogue Scout, Desert Mercenary, Iron Wolf, Barbarian, and the
  event Frost Grump — each with picks, gear slots and resurrection.
- **NPCs:** Akara (potions, caster weapons, respec/re-draft/start over), Charsi (trade,
  Resurrect, Imbue, Forge, Tools of the Trade, ranks), Kashya (mercenaries), Gheed
  (gamble), Deckard Cain (24 quests + Quest Log), Dark Wanderer (Hardcore), Larzuk
  (Training Ground).
- **Quests/meta:** 24 Cain quests (6 per difficulty, 6 for Terror) plus Search for Cain
  and The Shattered Light (10 Worldstone Shards → Tyrael cosmetic wings); seasonal
  Christmas event (Krampus, 12-present reward chain, Frost Grump, daily tree present).
- **Saves/online/platform:** browser fork with in-browser D2/D2R extraction gate, OPFS
  generations, P2P asset sync (WebRTC + manual zip), PWA/Add to Home Screen, touch-first
  support; desktop Electron app; online accounts, cloud saves, verified Ladder runs
  (client-side replay verification), anti-cheat/attestation; offline/online save copies.
  Four languages: English, Korean, Simplified Chinese, Traditional Chinese. Keyboard,
  mouse, controller and touch input.
- **Explicitly not in the game (documented):** Horadric Cube, Tome of Town Portal,
  Rainbow Facet, runes/white bases as items, gem socketables, an Act IV mercenary,
  durability, hero stat/level requirements. See the absences section at the end.

## Contents

1. Part 1 — Modes, Progression & Endgame
2. Part 2 — Classes, Skills & Combat
3. Part 3 — Items, Gear & Crafting
4. Part 4 — Camp, Economy, Quests & Mercenaries
5. Part 5 — World, Monsters, UX, Events & Identity
6. Part 6 — Platform, Online & Technical Systems
7. Known absences, caps and untouched spaces

---

## Part 1 — Modes, Progression & Endgame

Source: D2 Survivors wiki, build 20261222.1.

### Campaign (Getting started, A run, Difficulties, Glossary)

8 classes (Warlock added 20261216.2, changelog), one hero each. Run = 5 acts × 6:00 through D2 areas, bosses Andariel, Duriel, Mephisto, Diablo, Baal. Boss at 6:00, weakens (damage doubles/10 s, life ebbs), falls by 2:50/3:30/3:40 (weakening 1:30/2:05/2:10, Difficulties). Nightmare/Hell bosses ×4 life; bosses/super/quest uniques rise to level+5 (caps 74/99; Normal cap 48).

Difficulty: Nightmare on Normal Baal, Hell on Nightmare Baal, endgame on Hell Baal; `/players` 1→4/8/8; resistances 0/−40/−100; slots 6+6/8+8/10+10. Continuing past Baal adds +2 skill/+2 passive slots as cards; Akara re-draft banishes stay banished.

Level-ups: 3 cards (new skill/passive or a level); 1–3 pick, R reroll, X skip, B banish; 2 each/run. Chests give level-ups, evolve a ready skill, or gold; field chest without level-up = 5 stat points or +1 tree, else an item. Boss fall: red portal at 4.5 s (auto-takes 90 s); gems/gold/keys/organs/essences fly in; gear/chests land around. Baal screen: CONTINUE TO NIGHTMARE/HELL, CHARSI'S WARES, END THE RUN; Hell opens Terror + The Siege. Waypoint: Normal/Nightmare/Hell + Continue (Act I); Terror, Siege, Training Ground (Act V); Tools from Charsi.

### Terror tiers (Terror tiers, Ubers, Difficulties)

Open on Hell Baal. Waypoint offers 3 tiers at once, each a different act with own affixes (offers always acts). One act, 9 waves + boss tenth; 2,565 monsters at tier 1, split equally. Standing caps waves 1–9: 80/89/98/106/115/124/133/141/150; past 100 field grows to 3× by 1,000. Next wave once prior arrived and ≤40% alive; ≥11 s each (fastest 1:39); waves 1–8 cap 60 s. Champion 3, unique 5, thief/Clone 0. Boss waits for all arrived, ≤15% besides elites. Clock 10:00 ("4:12 / 10:00", red final minute, paused in menus/cards); expiry loses tier as dead.

Climb: clear +1; <3:30 +3; <5:00 +2; skipped count; Uber Tristram +1. Death/timeout: tier −1 (floor 1), −10% level XP; best never falls. Replay cleared tiers (death costs XP only). Portals: blue home; red "Terror N+1" per plain-act offer; red "Replay Terror N" (new affixes).

Scaling: mlvl 85+tier; `/players` 8+tier−1; monsters 4,230/5,904/8,361 at 100/300/700; past 100 boss +7 players/tier; past 266 +0.68% life/tier. Affixes (from tier): Extra Strong, Extra Fast, Cursed, Fire/Cold/Lightning Enchanted, Mana Burn 1; Spectral Hit, Stone Skin, Multiple Shots 2; Possessed Champions, More Elite Packs 3; Might/Fanaticism/Conviction/Holy Freeze Aura 4; Healing −40% 5; No Potions in the Belt 7. Elite packs carry them; all monsters from tier 6.

Milestones (tier/mlvl/monsters/life/damage/XP/affixes): 1/86/2,565/1.00/1.00/1.00/1; 100/185/4,230/33.7/12.1/3.56/5.

Loot: elite chests level-up/gold/item; Horadric Codex own roll; boss quest+ordinary drop, gold, chest, Burning Essence (always 1, +1/50 tiers, 3 at 100, +1 Acts III–IV); items at tier mlvl up to 99. Cow tier: via Siege red portal; Cow King weakens 2:10, gone 3:40.

### The Siege and Infernal Siege (The Siege, Glossary)

Opens on Hell Baal (Act V tab); banked hero + merc; "Best: Terror 87 · 52:10". Starts Act I Hell Terror 1; clock minutes 0/4/8/12/16/20/25/30 → 1/26/94/251/438/601/808/1,042; Infernal 300/469/638/803/983/1,205/1,553/2,001. Fast boss ≤1:55 adds 2 min, ≤2:05 adds 1. 9 waves + boss; next wave once prior arrives; field 80→150. No affixes/time limit; elites at 50% Hell odds (Terror 40%); keys at tier odds; bosses drop Burning Essence + Larzuk's Essence; Softcore Resurrects work.

Doors per boss: blue "Town Portal · leave with everything" + 3 red portals to different acts; 1 in 12 "Act I · The Secret Cow Level"; Wirt's Leg converts one random red portal. Blue → camp with gold/chests; Softcore Stash chest, Hardcore none. Infernal Siege: opens at Terror 300 clear (Hardcore closes with hero); items ×1.25, keys ×1.5.

Run levels: first 400 kills, +16% each; 3 boon cards. Boons run-only: +% type damage +10/+15/+25/+40 (Normal/Magic/Rare/Unique); FCR next breakpoints (Sorceress 9/20/37/63/105/200) 1/2/3/4; other class skill +1/+2/+3/+5 (≤20) or passive +1/+2/+3/+4; deeper levels favour better colours. Pools: other classes' D2 item skills/passives; never own class. Reroll/Skip/Banish 2 each, +1/Charsi rank (max 5); golden elite chests ~6% (~1/run) give one card.

Ends: death (Softcore keeps carried, −10% level XP; Hardcore permanent, erases Siege record, shuts Infernal Siege); blue portal exits alive; field full 60 s → "The gate fell", alive. Best run: deepest tier, kills, time; no board.

### Ubers (Ubers, Terror tiers)

Keys/organs save-wide (Softcore/Hardcore separate); keys drop only in Terror/Siege: Key of Terror (Countess, Act I wave 8), Key of Hate (Summoner, Act II wave 8), Key of Destruction (Nihlathak, Act V wave 4); holders stand ground. By tier 1→100: Countess 10→29%, Summoner 13→38%, Nihlathak 12→34%; two 16%, three 4%.

One of each key adds a Pandemonium level beside the 3 offers (open-tier run, cap Terror 100); fixed while held, done only when uber falls, once each before repeating: Matron's Den (Act I; Lilith 5.5× Andariel's life → Diablo's Horn), Forgotten Sands (Act II; Duriel 5.1× Duriel's → Baal's Eye), Furnace of Pain (Act IV; Izual 4.2× Diablo's → Mephisto's Brain). Taking spends keys (death/timeout loses keys, not level; SAVE AND EXIT waits for CONTINUE; other start loses keys). 9 waves + uber (mlvl ≥110, never weakens, always drops organ); 10:00 limit/fast-clear skips; at cap from deeper tier opens none; death −1 tier.

Brain+Horn+Eye adds Uber Tristram under Act I; spends organs; open-tier run, cap 100, D2 Tristram map, no waves. Mephisto (4.5× life; raises skeletons/archers/mages), Diablo (4.2×; Demon holes → Pit Lords), Baal (1.0×; wraiths/vampires): boss strength, mlvl ≥110, never weaken, minions no XP. Immunities: Mephisto lightning/poison, Diablo fire, Baal cold. All three within 10:00; last drops Hellfire Torch + Standard of Heroes.

Diablo Clone: sell Stone of Jordan (Charsi/Gheed/act smith/AUTO SELL) with Terror open ("1 Stones of Jordan Sold to Merchants", "Diablo Walks the Earth") → first super unique of next Terror tier; never Cow King/Pandemonium/Uber Tristram/Siege/Tools. Boss strength + 4.1× Diablo's life, mlvl ≥110, never weakens, always drops Annihilus; one per hero; Stone spent; pre-Terror Stones do nothing. Annihilus (small) / Hellfire Torch (large, +3 class skills, 5% cast lvl 10 Firestorm): Charms window only, one each. Standard of Heroes inert, sells to Charsi. Pandemonium/Uber Tristram never rank.

### Tools of the Trade (Tools of the Trade, Glossary)

Opens on Terror 100 clear; Charsi "!" until first run/while item waits; free, banked hero + merc, no board. Up to 7 waves on River of Flame, ~940 monsters each: wave 1 = Terror 100, +25 tiers/wave, wave 7 = Terror 250; ends when most fallen or 150 s, stragglers stay, then pick. No XP/gold; potions drop; items 1/3,000 kill, 1/600 elite; no Burning Essence. Pick = 4 cards. First = base: exceptional armour/class item, class weapon kind, Ring/Amulet (1.5× weight), or class quiver. Later = one line, max 6 (magic affix, unique line, crafting line, sockets); no duplicates. Tiers (Normal/Magic/Rare/Unique) set numbers; MF raises cards without removing Normal. Charged Essence of Hatred = Reroll (1); Festering Essence of Destruction = Raise one tier (1/2/3); cell-free, shared count, drop only here.

Handicaps per line, run-long, stacking (Normal/Magic/Rare/Unique; Most): one damage type −10/−15/−25/−40 (−75); FCR/IAS −10/−20/−30/−40 (−80); all res −5/−10/−20/−30 (−60); life regen −25/−50/−75/−100 (−100); healing −10/−20/−30/−40 (−80); FRW −5/−10/−15/−25 (−50); plus monster buffs — more monsters/damage/life per wave, elite Terror affixes, more elite packs, unique auras, No Potions in the Belt (Unique), Griswold then Hephasto joining (Rare/Unique).

After 7th pick or Face The Smith: Smith at Terror-boss strength for tier reached (+Griswold/Hephasto if handicaps), weakening over time; early exit = weaker. Victory: item → inventory/stash/Charsi (Collect); floor gear enters bag; nothing drops after. Portals: Town Portal, "Craft Again" once held. Death loses item+essences (Hardcore: hero). Output: orange Crafted quality; Forge works; elite Upgrade 6 Burning Essence of Terrors; Larzuk's Essence sockets only if none and base allows.

### Training Ground (The camp, Glossary)

Act V waypoint last row; opens with Terror ("Beat Hell's Baal to open" before). Hero as is; saved run untouched. Arreat Summit, 10 stationary dummies at open-tier stats; revive after 1 s with corpses; no XP/gold/items. Larzuk menu: 1/5/10/20/50 dummies or one boss-rank/Baal-life; Hell Bovine or single-element-immune; tier 1–1,000; "Unkillable: Yes"; full DPS meter ("Since reset", top skills); "Keep this result" A/B compare. No death/board; only gear persists.

### Hardcore (Hardcore)

Separate save (nothing crosses; Loot Filter copied; no export/import). One life; no Resurrect ("Not in Hardcore"); only MAIN MENU, "Your deeds of valor will be remembered". SAVE AND EXIT/tab close/crash not death. Siege death permanent; blue portal/gate-fall alive; Terror timeout costs Softcore death but not the hero. Titles Destroyer/Conqueror/Guardian; newest 12 graves. Death takes hero, level/XP/build/bank/saved run/best tier, gear, Charms, Nightmare/Hell access, Baal kills/title, Terror tiers, Akara resets, unbanked gold, merc gear, Siege record; keeps banked gold, Charsi upgrades, stash, keys/organs, quests, skill modifiers, mercs, filter. Next hero level 1 Normal. Disconnect never kills; final-seconds replay decides.

### Leaderboards (Leaderboard rules, Hardcore)

Online only. Board per Terror tier by clear time, top 100 per class; ties lower level, then earlier finish. None for Normal/Nightmare/Hell, Siege, Infernal Siege, Tools, Pandemonium, Uber Tristram, Training Ground. Server replays inputs; would-place clears "Pending" till proven. Rank needs boss fall (Cow King ok), ≤10 min pause (hidden tabs count, cards don't), real-time speed, disconnect ≤10 min Softcore / ≤1.5 min Hardcore, page open, hero not started elsewhere, legit stats/items. No cheats/bots/edited saves; "ACCOUNT CLOSED".

### Quests (Quests)

24 quests: 6 Normal/Nightmare/Hell/Terror. The Search for Cain = D2 Act I chain (Treehead → Key → Cairn Stones at Rakanishu → 2:00 Tristram); Akara pays ring (magic ilvl 7; rare 28/49); first rescue frees Cain for all. Others are run feats paid by Cain as permanent class gifts.
Normal: Act I by Name → Horadric Malus; The Secret Cow Level → Lam Esen's Tome; Andariel at Full Strength → Potion of Life; Untouched by Duriel → Scroll of Resistance; One Tree → Book of Skill.
Nightmare: The High Council → Token of Absolution; Duriel in Thirty → Lam Esen's Tome; Untouched by Mephisto → Potion of Life; The Chaos Sanctuary → Scroll of Resistance; Six Evolutions → Book of Skill.
Hell: Pindleskin → Horadric Malus; Rite of Passage → Lam Esen's Tome; One Tree in Hell → Potion of Life; Untouched by Diablo → Scroll of Resistance; Baal in a Minute → Book of Skill.
Terror: The Cow Tier → Horadric Malus; Every Act → Token of Absolution; Terror 10 → Lam Esen's Tome; Three in a Row → Potion of Life; No Potions → Scroll of Resistance; Terror 15 → Horadric Scroll.
Gifts: Potion of Life +40 Life (×4), Scroll +10 four res (×4), Tome +5 attribute, Book +1 tree skills (×3), Token free re-draft, Horadric Scroll +1 All Skills, Malus pays one Imbue.

### Limits/absences

No Cow offer in Terror; no Cube/Tome; keys only Terror/Siege; Tool essences only Tools; no Burning Essence or XP/gold in Tools; Hardcore has no Resurrect, no Siege stash chest, no test-page runs; essences stack 99; only online Terror and Hardcore "By level" rank; Pandemonium, Uber Tristram, Training Ground never rank; Hardcore saves not exportable; Tools at Terror 100, Infernal Siege at 300.

---

## Part 2 — Classes, Skills & Combat

Sources: `wiki/skills/` (index, 8 class pages, Warlock skills), `wiki/{skill-systems,attributes,stats,damage,numbers}/`, `changelog.json`. Build **20261222.1**. "Not stated" = absent from these pages.

### The eight classes

Skills auto-cast on individual recharges. Slots **6**+**6** (Normal), **8**+**8** (Nightmare), **10**+**10** (Hell); past Baal **+2** each. Caps: skill **8**, evolution **1**, passive **5** (Warlock's **Demonic Mastery 10**).

**Shared passives (all classes, lvl 1, max 5):** Vitality (+20 life, +3% max life/lvl), Faster Cast Rate (+10%/lvl), Faster Run/Walk (+10%/lvl), Replenish Life (0.5/s, +0.2% max life/s), Telekinesis (+22%→+174% pickup radius). No +skills except Sorceress's Telekinesis.

1. **Amazon** — *Bow and Crossbow* (6+5 evolutions), *Passive and Magic* (Valkyrie + 9 passives), *Javelin and Spear* (5+5 evolutions). Volleys home; spare shots re-aim. Arrows/javelins crit and pierce (Widowmaker excepted); poison, burning ground and Charged Strike bolts never crit. Valkyrie 1232→4224 life (lvl 1→8), +704/Decoy lvl; Decoy half your life (+10%/D2 lvl).
2. **Assassin** — *Traps* (4+6 evolutions), *Shadow Disciplines* (3 active + 2 evolutions + 5 passives), *Martial Arts* (4+6 evolutions). 5 traps stand (+1 per other kind); FCR places traps, standing ones fire at own pace. Traps/charge releases take Str/Dex/masteries and 100% of weapon Attack Damage past base; traps +50% over D2, more for top and fire traps. Charge-ups hold 3 charges; their 4th blow releases them, finishers release all charges. One shadow (Warrior 50%, Master 100% of your last cast).
3. **Barbarian** — *Combat Skills* (6+5 evolutions), *Masteries* (10 passives), *Warcries* (6+2 evolutions + Find Potion/Find Item passives). Innate +30% physical at lvl 1, +1%/lvl. Dual-wield allowed, each hand its own weapon. Masteries match weapon kind (+28%, +5%/D2 lvl; card level = 4 D2 levels, +skill = 2.5). Double Swing opens lvl 1 (D2: 6).
4. **Druid** — *Summoning* (3+7 evolutions + item-passives Ravenlore/Spirit Keeper), *Shape Shifting* (2+3 evolutions + 5 passives), *Elemental* (4+5 evolutions + Cyclone Armor passive). All held wereform bonuses apply at once; form never expires or blocks casting/summoning; blows use weapon damage and IAS/weapon speed. Summons: ravens, wolves, grizzly, creepers, Oak Sage/Heart of Wolverine/Spirit of Barbs. Twister/Tornado stun, can crit.
5. **Necromancer** — *Curses* (6+3 evolutions + Lower Resist passive), *Poison and Bone* (4+4 evolutions + Bone Armor/Bone Wall passives), *Summoning* (3+4 evolutions + 3 passives). Curses deal no damage, appear 40% as often; different curses stack (Amplify Damage/Decrepify exclusive); mind-control curses last half/quarter on Nightmare/Hell, never taking bosses/Ubers/Diablo Clone. Bone Wall multiplies magic spells; Lower Resist poison +20%/lvl.
6. **Paladin** — *Combat Skills* (9+8 evolutions), *Offensive Auras* (10, drafted as passives), *Defensive Auras* (10, passives). Every drafted aura runs at once. Holy Fire/Freeze/Shock strike every 2 s (merc 1 s), Sanctuary twice a second. Same-kind auras don't stack. No summons; Conversion turns monsters. Blessed Hammer opens lvl 1 (D2: 18).
7. **Sorceress** — *Fire* (3+3 evolutions + Hydra + 3 passives), *Lightning* (5+2 evolutions + 2 passives), *Cold* (4+5 evolutions + Cold Mastery). FCR and Warmth shorten every recharge, including Blizzard/Meteor/Frozen Orb/Hydra. Only summon: Hydra (up to 6; newest sinks oldest). Masteries raise damage and lower enemy resistance (breaks immunity). Freezes last 60%/35%/15% on champ/unique/boss.
8. **Warlock** (D2R files only) — *Demon* (3+5 evolutions + 2 passives), *Eldritch* (2+3 evolutions + 5 passives), *Chaos* (3+6 evolutions + 1 passive). **Bind Demon** (Engorge's evolution, catalyst Demonic Mastery) binds one injured demon in reach: 3× life, +50% damage; options Dominate (2, 60% life/damage), Thrall (5× life, 35% bind chance), Hellbound (half fire); can't bind Uber Prime Evils, Diablo Clone or Tools of the Trade smiths (`changelog`). Demonic Mastery (max 10): demons +8% damage, +6% life/lvl; +1 demon at lvls 5/10. Grimoires (off-hand, 15 bases): uniques Measured Wrath, Ars Dul'Mephistos, Ars Tor'Baalos, Ars Al'Diabolos; set Horazon's Splendor; runewords Authority, Void, Coven, Vigilance, Ritual.

### Cards, slots, evolutions, catalysts, synergies

Hands hold **3** cards; tiers **1/6/12/18/24/30**; skill level ≤ character level − required + 1. **First card:** one lvl-1 per tree (damaging skill, random among two, else non-damaging, else first-tier passive; mastery = starting weapon). Hell avoids fire, granting a second first card if fire is still picked.

**Evolutions** never come on cards: the next chest evolves a maxed skill with its catalyst at both required levels (chest then holds only gold). Takes the base's slot at lvl 1; **32** skills re-evolve. Base returns at lvl 1 separately unless the evolution carries its function (e.g. Shadow Warrior, Raise Skeleton, Shout, Frozen Armor, Werewolf, Summon Goatman). Base beside its evolution can't evolve.

**Catalysts:** one passive can serve several evolutions (FCR: **8**); last free passive slots are reserved for them.

**Synergies:** **50%** of D2's % per learned source level (min **1%**, round down); no +skills. Class passives count each of 5 levels as 4 D2 points; most classes 2.5 D2 points/level, evolution = **20**; Amazon/Barbarian 1 point/level, never own evolutions.

**Banish** until past Baal; +1 to a tree caps **3/tree/run**; full slots can swap an early skill for a same-tree late (18+) one at its levels.

### +skills

Sources: +All Skills (items, shrines, Cain's Scroll, Battle Command), +class, +tree, +Fire/Cold/Lightning, +N to one skill (grants and casts unlearned skills/passives), Cain's **3** Books of Skill (+1 tree each). Damage past max: +1 = **4** D2 levels for Sorceress/Necromancer/Druid/Assassin spells, traps, summons and Paladin spells; **2.5** for Amazon/Barbarian spells; weapon skills 5 Barbarian, 4 Amazon, 6 Druid; evolutions at least +15% per level; item skills use the item's share of 20, capped at max. Damaging skills keep learned level for recharge, projectiles, reach, duration; non-damaging skills cast at raised level except recharge. No +skill shortens recharge except haste passives.

### Horadric Codex skill modifiers

Every skill, evolution and Paladin aura has **2–3** options; one point enables one option on one skill (switching reuses the point, clicking the active one frees it). Unheld-skill points stay spent and return free when a re-draft drops the skill. Each class has up to **10** points, persistent across all runs, movable anytime from the skill tree (T).

**Drops:** Normal onward from champions/uniques/act bosses (never summoned), ≤1/run; in Terror tiers only the act boss (The Siege, Pandemonium, Uber Tristram, Cow excepted); none in Tools of the Trade. Base: champion 0.12%, unique/super unique 0.4%, act boss 1.2%; +12% of base per dry run, to **4×** at 25 runs; Magic Find ×1/×1.71/×2.11/×2.36/×2.67/×3 at 0/100/200/300/500/1000%. Read from inventory; unreadable at 10/10.

**Options:** extra projectiles, wider blast, half damage converted to another element, harder-hitting summons, tradeoffs (e.g. Fire Arrow's Trail/Frostfire/Kindle; Paladin's Rally; `changelog`).

### Summons

Summons fight near you, returning if left behind. Monsters target the nearest of you/mercenary/summons (ordinary walkers, shooters, missile casters; other skill-users and act bosses keep to you). Summon resistances ignore difficulty penalty; Terror life **3.0×** at tier 30, **12.1×** at tier 100. Summons pass immune monsters; Defiance, Prayer, Thorns and Fanaticism auras (not Meditation/Redemption) and an item's Heart of Wolverine buff them. Only Valkyrie and shadows crit. Limits: Valkyrie 1232/4224 life; one shadow; 6 Hydras; Druid beast count unaffected by +skills (except +Raven); Necromancer skeletons/mages **8** at max alone, **18** at +30, **48** at +120.

### Recharge and casting speed

No mana cost (Energy Shield: max **400** mana/hit, less with Telekinesis). No valid target = no cast, no recharge. Right-click/hold a slot to rest a skill. **Attack** swings only if no damaging skill cast in the last **1.5 s**.

Spells use FCR (items, half IAS, mana lines, FCR passive +10%/lvl, Paladin Meditation); weapon attacks use IAS + weapon speed. Diminishing returns, **no FCR breakpoints**; cap **50% shorter** at 200%; soft cap at half value to **60% shorter** (2.5×) for Sorceress/Necromancer/Druid/Assassin and all weapon attacks; others stop at 50%. Hastes (Warmth, Fanaticism, Burst of Speed, Solar Creeper) multiply under the cap. Charsi FCR (+4%/rank, 5 ranks) adds outside the curve, raising the cap: **58%**, casters **67%**.

Chance-to-cast rests **0.35 s**; **5 s** for Static Field, Revive, Corpse Explosion, Iron Maiden, Spirit of Barbs, Iron Golem, which spend charges (max 1/5 s, **40** per skill per run); other charges never run out. Mana Burn sets recharges back.

### Attributes, respec, caps

**Strength** +1% physical/point (weapon-weighted; also summons, physical spells, Assassin traps/releases). **Dexterity** +0.2% crit and +0.6% weapon damage/point (weapon-weighted), sets block, ¼ Dexterity to Defense. **Vitality** life by class (×2 in Terror). **Energy** +1% elemental/magic damage (+1.5% Necromancer), also physical spells and Necromancer/Druid summons. Str/Dex weapon shares: bows/crossbows 0/100; claws/daggers/javelins/throwing 75/75; Amazon spears/javelins 80/50; hammers 110/0; others 100/0. Life 2× D2, mana D2; no stat requirements.

| Class | Start Str/Dex/Vit/En | Life@1 / lvl / Vit | Mana@1 / lvl / En |
|---|---|---|---|
| Amazon | 20/25/20/15 | 100 / 4 / 6 | 15 / 1.5 / 1.5 |
| Assassin | 20/20/20/25 | 100 / 4 / 6 | 25 / 1.5 / 1.75 |
| Necromancer | 15/25/15/25 | 90 / 4 / 6 | 25 / 2 / 2 |
| Barbarian | 30/20/25/10 | 110 / 4 / 8 | 10 / 1 / 1 |
| Paladin | 25/20/25/15 | 110 / 4 / 6 | 15 / 1.5 / 1.5 |
| Sorceress | 10/25/10/35 | 80 / 4 / 6 | 35 / 2 / 2 |
| Druid | 15/20/25/20 | 110 / 3 / 4 | 20 / 2 / 2 |
| Warlock | 15/20/25/20 | 110 / 4 / 6 | 20 / 1.5 / 2 |

**Points:** attribute cards/all-attribute hands give **5**; chests may give 5. Cap 5/level past first + 5 per difficulty with Act III reached = **505** at lvl 99 Hell. Charsi +5/rank, 10 ranks. Lam Esen's Tome +5 chosen attribute permanently (4 quests). **Respec:** Akara's re-draft (skills + stats; free once per difficulty beaten, then 1,000 gold rising 1,000 to 20,000), Token of Absolution (free full re-draft) (`numbers`, `changelog`).

**Caps:** res -100% to 75% (95% with +% Maximum Resist); penalty 0/-40/-100; Terror 87.5%/97.5%. Damage Reduced 50% (75% Terror). Absorb ≤40%. Block 75% (25% moving), needs shield and >15 Dex. Monster hit chance 5–95%. FRW <150% (diminishing); slow floor 25% base speed. FHR at ≥1/12 max life never interrupts; FHR/FBR breakpoints on character screen, FCR none. Blows always land: +1% AR = +0.08% crit; Ignore Target's Defense = +27% weapon damage instead; -% Target Defense gives part. Crit = 2× physical only (not Impale, Smite, Sacrifice, Vengeance, kicks); Deadly Strike rolls if crit misses: 1−(1−crit)(1−deadly).

### Damage, resistances and combat systems

**Six types:** physical, fire, cold, lightning, poison, magic; dual types exist (Fire/Cold Arrow physical shot + element — fire-immune still takes 32% of a lvl 1 Fire Arrow, 4% at lvl 8; Corpse Explosion half physical/fire).

**Resistance reducers:** Necromancer curses (Amplify Damage/Decrepify: physical), Conviction (fire/cold/lightning), Lower Resist (fire/cold/lightning/poison), -% Enemy Resistance (items, Sorceress masteries, Charsi: all types). Full below 100%, **one fifth (rounded down)** against immune monsters (can break immunity); -% Enemy Resistance applies last. Sunder Charm sets its element's immunity to **95%**. Battle Cry/Inner Sight/Cloak amplify but never break immunity.

**Physical riders:** Crushing Blow = **1/4** current life (**1/8** act boss/super unique, half from missiles), reduced past Terror 266 (~1/2 at 600, 1/12 at 1000, 1/55 at 1300). Open Wounds bleeds **8 s**, level-scaled, half on champions/uniques, full on act bosses, unresisted. Life Stolen heals from physical only at **0.5×** percent after resistance and difficulty cuts (half Nightmare, third Hell). Mana Stolen = **+1%** FCR per point and refills Energy Shield.

**Mitigation order:** avoid (Dodge/Avoid/Evade, Weapon Block, armors) or block → Damage Reduced → Magic Damage Reduced (**2** life/point) → resistance → Absorb → Energy Shield / Bone Armor (absorbs all of a physical hit; regrows **30 s**) / Cyclone Armor. Defense = armor + charms + ¼ Dex, boosted by Iron Skin, Shout, Defiance, Holy Shield, Werebear, Armor Shrine. Monster Amplify Damage −100 DR and Decrepify −50 + slow apply before the 50% cap. You hold one curse at a time; Cannot Be Frozen stops chills/freezes (not Holy Freeze).

**Control:** Slows Target max **90%** normal / **50%** elite; Weaken/Decrepify/Taunt floor monster damage at **10%**; blind/flee items hit normal monsters/minions only; Knockback never affects act bosses or frozen monsters.

**Not stated:** per-skill tables (see individual skill pages), exact FHR/FBR frames.

---

## Part 3 — Items, Gear & Crafting

Sources: `wiki/{items,charsis-forge,tools-of-the-trade,quests,glossary}` (English column), `changelog.json`, and `wiki/{camp,a-run,difficulties}` where those defer; `items/uniques` and `items/sets` are file-loaded (no lists in HTML; none invented). Build `20261222.1`.

### Rarities, affixes, requirements (items)

- Colours: normal white, magic blue, rare yellow, set green, unique gold, crafted orange (Tools of the Trade only). Only four normal items drop — Larzuk's Essence, Burning Essence of Terror, Charged Essence of Hatred, Festering Essence of Destruction; all other drops are magic+.
- Magic: prefix 50%, suffix 75%, or both. Rare: 3–6 affixes (≤3 each side), short only when ilvl opens too few; two D2 rare words.
- Class skill affixes: playing class only (or another class's own items), except Grand Charm skillers (any class). One +skills affix max; Amazon own weapons may add one from base. Base +skills on class sceptres/wands/heads/staves/orbs/helms/pelts/claws: +1–+3 to up to 3 class skills, magic/rare/runeword only, later skills at higher ilvl.
- Charms are magic or unique, never rare. No rune items; sockets take jewels only. No durability. No hero level/Str/Dex requirements (Required Level still shows); only class-own items refuse other classes — mercs excepted.

### Drops and item level (items, glossary)

- Plain monster: occasional item, max 1 per 3 min (Siege t1 5.9 → t100 2). Champion 33%, unique monster 50%, super/quest unique 50% (Siege t1 26%). Act boss always 2 items, rare+. Cow King always one magic+ by D2 treasure class. Barrels/urns/chests/scenery 1%. Caught thief: 4 items (champion roll, +300% MF) + Burning Essence stack.
- Elite share / champion / unique: Normal 40/13/20%; Nightmare 70/23/35%; Hell 75/25/38%; Siege t1 38/13/19%; t100 113/38/56%.
- Ubers: Diablo Clone → Annihilus; Pandemonium ubers → organs; Uber Tristram → Hellfire Torch + Standard of Heroes; Countess/Summoner/Nihlathak → keys.
- Other classes' weapon kinds/own items drop 50% as often; staves, armour, jewellery universal. Terror/Siege drop all run (Terror 40% of Hell +2%/tier, Hell at t75; Siege 50% +2%/tier, t100 150%, Infernal ×1.3).
- ilvl = monster level (area on NM/Hell), +2 champion, +3 unique, act boss own, cap 99; bases by D2 treasure class. Areas·boss: I 1–11·12 / 36–42·49 / 67–72·75; II 14–18·22 / 43–49·55 / 75–82·88; III 21–25·26 / 49–55·59 / 79–83·87; IV 26–28·40 / 56–58·62 / 82–85·94; V 24–43·60 / 58–68·75 / 80–87·99.

### Rarity roll and Magic Find (items)

- Order: unique → runeword → set → rare → magic; none in reach: unique→rare, set→magic (act boss → rare). Hell ×1.5 unique/runeword/set; Terror/Siege ×1.9. Sets half as often as uniques. Unique/rare multipliers: plain 1×/3×; champion 4.6×/4.6×; unique or super unique 8×/4.6×; act boss 1st 35.3×/1×, 2nd 25×/1×; Cow King 5.9×/25×.
- MF from gear/charms, Charsi ranks, Terror/Siege tier (+3%/tier to 40, +1% after), Cow tier +100% (Stone of Jordan 4× there), lvl-99 Experience Shrine +200%; never below D2 floors; no gamble effect; merc's counts on his kills. k: rare 600, set 500, unique/runeword 250. MF→rare/set/unique: 100→85/83/71; 300→200/187/136; 1000→375/333/200.

### Uniques and sets (items)

- Uniques: all D2 1.14 but one — **Rainbow Facet** (jewel) left out — plus D2R's Wraithstep, Hellwarden's Will, Gheed's Wager, Sling and its Sunder Charms: **393 in all**, Annihilus and Hellfire Torch included. Changelog 20261216.2: Grimoires, four Warlock-skill uniques, Horazon's Splendor and new runewords only with D2R files. (Totals here and for sets/runewords below are the wiki's own key-numbers table, build 20261222.1.)
- Unique roll: any unique in ilvl reach on any base in treasure-class reach; weight √(D2 rarity) (Nagelring 3.9× Stone of Jordan); 75% class-own; >25 levels under ilvl → 25% as often. Always ethereal: Ghostflame, Ethereal Edge, Wraith Flight, Shadow Killer.
- Sets: **130** set items in all — all 127 items of D2 1.14's **32 sets**, plus D2R's Bane's Garments and the Warlock's Horazon's Splendor (D2R files only, 20261216.2). Any set item in reach on its own base, weighted by D2 rarity (7 Civerb's Icons per Tal Rasha's Adjudication), same frequency at any ilvl. Green bonuses at 2, 3… pieces (Civerb's Ward keys to pieces); duplicate ring counts once; merc's pieces count only for his own set.

### Runewords, charms, jewels, quivers (items, camp)

- Runewords: **78** D2 1.14 (ladder included) + **16** D2R (Mist, Obsession, Plague, Mosaic, Metamorphosis, Unbending Will named; rest on the Runewords page) = **94**. Drop pre-made (gold name, runes in sockets); no rune or white-base items. Roll after unique at 25% of its bonus (~1 per 4.5 uniques in Hell).
- Charms: Small 1×1 (−14 ilvl), Large 1×2 (−7), Grand 1×3 (−0); all D2 affixes; magic or unique. Count only in the **8×4 Charms window** (H); stash/inventory/merc give nothing. Gheed's Fortune (Grand, lvl 70) drops as any unique of its level; Sunder Charms (Cold Rupture, Flame Rift, Crack of the Heavens, Rotting Fissure, Bone Break, Black Cleft) are lvl 75 Grands breaking one immunity to 95% at a cost to your own resistance; Annihilus/Hellfire Torch ubers only; one each of the three counts. ~1 item in 139; skillers +1 to any class's tree at affix level 50, 26× D2 weight (~37% of Grands at ilvl 50+).
- Jewels: magic or rare, D2 jewel affixes, ~1 item in 104; strongest rows magic-only; caster rows +% Skill Damage 20–25% (40–50% magic, ilvl 66+) and −% Enemy Resistance 2–4% (5–8% magic). Filter JEWELS defaults KEEP; Gem Shrine jewel rare 1 in 4 (a-run).
- Quivers: Arrows (bows)/Bolts (crossbows), shield hand; magic or rare with weapon affixes; ~1 in 42; no ammo; no block, no sockets; only Gheed's gamble (Amazon); never exceptional/elite; Rogue Scout wears Arrows.

### Sockets, Larzuk's Essence, gear slots (items)

- Weapons, shields, helms, circlets, body armour take base sockets at ilvl; rings, amulets, charms, jewels, throwing weapons none. Native-socket uniques/sets drop socketed. Jewels insert by drop and are replaceable.
- Larzuk's Essence (replaces the socket quest): Terror/Siege act boss own roll 12% (0% MF) / ~28% (300%); Tools wave end 3%, The Smith 25% after 7 waves. Click beside keys, then item: 1–2 sockets magic, 1 others; refuses socketed items, runewords, unsocketable bases.
- Inventory 10×4; weapon sets I/II (W swaps; set II starts empty; only held set counts; AUTO SWAP casts set II buffs/curses/summons). Barbarian/Assassin can take a second weapon in the shield slot.

### Charsi's Forge — Burning Essence of Terror (charsis-forge)

- Burning Essence stacks to 99 beside the keys (no cell, save-wide). Drops: every Terror boss 1 (+1/50 tiers; +1 Acts III/IV; plus Larzuk's chance), Siege act bosses, ~1 in 550 of any Terror/Siege item, thief stack, Cow King in Cow tier; nothing else.
- Temper/Clean/Hellforge: anything you or your merc can wear except magic items, charms, jewels; Upgrade: magic, rare, runeword, crafted weapons and armour only.
- Temper (1 essence): random temperable line rises — skill/aura/skill-level +1, others +40% of rolled value (min 1). 2 tempers per temperable line, cap **10** (6 with 3 lines, 8 with 4); **20** after a god-tier Hellforge. Chance: 0→100, 1→80, 2→67, 4→50, 6→40, 8→33, 9→31, 10→none. Never raised: yes/no lines, sockets, light radius, set/jewel lines, base damage/defense, dead properties. Fail spends the essence.
- Undo (3): last landed temper only, confirms. Clean (1): all tempers off, next temper 100%, reopens Hellforge. Hellforge (1): at cap only; 30% all off, 70% all double; once until Clean; never destroys. Upgrade: Normal→Exceptional 3, Exceptional→Elite 6; keeps lines/tempers, adopts new base damage/defense; not uniques/sets/rings/amulets/charms/jewels; merc needs new Str/Dex. Crafted item: sockets line, Cannot Be Frozen, Knockback count toward cap but can't be tempered.

### Tools of the Trade — crafted items (tools-of-the-trade)

- Unlocked per class at **Terror 100** (Charsi menu, free, unranked). Up to **7 waves** in the River of Flame (~940 monsters; Terror 100→250; 150 s), almost no item drops (1/3000; 1/600 elites), potions only, no XP/gold.
- Picks: 4 cards. First = base: exceptional armour/class item, a weapon kind your class wields, Ring/Amulet (1.5×), or quiver for bow/crossbow classes. Then up to **6** line picks: D2 magic affix, D2 unique line for that kind, D2 crafting-recipe line, or sockets. No line twice; some pairs block each other; useless/weak lines excluded. Tiers Normal/Magic/Rare/Unique, fixed numbers; MF shifts tiers up; socket line counts elite base.
- Charged Essence of Hatred: reroll the 4 cards (1). Festering Essence of Destruction: raise a tier, 1/2/3 (N→M/M→R/R→U). Drop at wave ends (4%×wave; 7th 28%), from The Smith (always Festering, 25% Charged, 25% Larzuk after 7 waves), always from Griswold/Hephasto after 7 waves.
- Handicaps: each picked line adds a run-long drawback (e.g. −damage, −FCR/IAS, −res, +% monster life/damage, unique auras, No Potions in the Belt, extra bosses); base none. The Smith comes after the 7th pick or on demand; death/leaving loses the item. Crafted item (orange, D2 rare words, base + lines + sockets) → bag, else stash, else Charsi's Collect. Forge works; Upgrade E→Elite 6; Larzuk's sockets only if base allows (never rings/amulets/quivers).

### Imbue, gamble, stash, filter (camp, items, glossary)

- Imbue: white base of class kinds (never ring/amulet) → unique of that base at your **gamble level** (rare if none in reach); repeatable; new base per Imbue/run; first costs 3 gambles on its base, then ×2.8 (2nd), ×11.2 (5th), ×31.6 (10th), save-wide; Horadric Malus pays one (no price rise); Charsi only.
- Gamble: 12 unidentified bases for your class incl. ring + amulet; D2 gamble list + orbs, staves, wands, sceptres, Arrows/Bolts, Barb helms, Druid pelts; exceptional/elite upgrade scales with gamble level; Unique 1/2000, Set 1/1000, Rare 1/10, Magic rest (fallback rare/magic); MF no effect; ilvl gamble level −5..+4 (min 5); ring 460→1560, amulet 620→2090 gold (lvl 1→99); Reroll, repeat-buy.
- Stash: 10×12 personal tab per hero + 6 shared tabs + **Uniques tab**; opens at camp chest, Charsi post-run, after Baal/Terror tier, act smiths mid-run; search box, Collect, three gear sets (stones 1–3: worn gear, set II, Charms window).
- Uniques tab: one of each unique, set item, runeword + Standard of Heroes (**628**), save-wide, 25 slot categories; runeword one copy per base kind; per-card Keep/Sell; swaps in upgraded/tempered/better-rolled/ethereal copies; Annihilus, Hellfire Torch, Gheed's Fortune unsellable.
- Loot filter: PICK UP / KEEP / HIDDEN / SELL / HIDE AND SELL; priority KEEP > HIDDEN > HIDE AND SELL > SELL > PICK UP; CHARMS and JEWELS start KEEP; lines MAGIC/RARE ITEMS, IN MY COLLECTION, RUNEWORDS, NOT FOR MY CLASS, CHARMS, JEWELS, HORADRIC CODEX, BY KIND; BETTER ONLY, ETHEREAL UNIQUES, ETHEREAL RUNEWORDS, CHASED JEWELS; presets incl. HIDE MAGIC, SELL MAGIC, MY CLASS ONLY, RARES FOR MY CLASS; never quest items (but Codex/Standard) or Wirt's Leg.

### Mercenary, potions, quest items (items, a-run, quests)

- Mercenary (O): D2's four slots (weapon, helm, body armour, left hand) + amulet + 2 rings. Rogue Scout bow+Arrows; Desert Merc polearm/spear/javelin; Iron Wolf 1H sword+shield; Barbarian sword+2nd 1H sword; Frost Grump axe/mace/club+2nd 1H. Held to D2 Required Level/Str/Dex (red until met; ethereal −10); own sets count; no charms.
- Potions/belt: D2 grades at a quarter of D2's drop share; healing instant, 2× D2 points (+50% Amazon/Paladin/Assassin, 2× Barbarian); merc heals from your potions. Belt: 4 columns, one potion kind each; depth 1 no belt / 2 Sash·Light Belt / 3 Belt·Heavy Belt / 4 any other; auto-belt at full life.
- Quest items: 24 quests (6 per difficulty + 6 Terror), class-wide. Rewards: Book of Skill (+1 to a chosen tree; 3), Lam Esen's Tome (+5 attribute; 4), Potion of Life (+40 life; 4), Scroll of Resistance (+10 all res; 4), Token of Absolution (free re-draft; 2), Horadric Malus (pays one Imbue; 3), Horadric Scroll (+1 All Skills; 1), Scroll of Inifuss, Key to the Cairn Stones. Akara's Search for Cain ring: magic ilvl 7 / rare 28 / 49. Horadric Codex 2×2 (+1 Skill Modifier Point, max 10) and Standard of Heroes 1×1 shared, sellable; keys 1×2, organs 1×1, essences are cell-less counts; Wirt's Leg unsellable.

### Explicit absences (documented)

No rune items, white bases or rune drops; no gem socketables (only jewels; gems = experience gems/Gem Shrine); no Horadric Cube or Tome of Town Portal (difficulties); no crafting recipes beyond Tools of the Trade; no durability; no hero requirements; no Larzuk socket quest (essence instead); no one-time Imbue quest; charms count only in the window; no rare charms; no crafted drops; no tempering magic items; no sockets on rings/amulets/charms/jewels/throwing weapons; no vendor uniques/runewords/charms/quivers; no gambling for charms; Gheed's Fortune/Annihilus/Hellfire Torch unsellable. Not stated: D2R-file unique/set totals, full file-loaded lists.

---

## Part 4 — Camp, Economy, Quests & Mercenaries

Wiki (`camp`, `saves`, `quests`, `mercenaries`, `hardcore`, `charsis-forge`, `glossary`, `getting-started`, build 20261222.1) + `changelog.json`. "Not stated" = unknown.

### 1. Rogue Encampment

Hub between runs: D2's Act I town, no monsters, no clock. START (last hero) or SOFTCORE/HARDCORE on PLAY ONLINE enters it; every run ends here; camp saves nothing. Bridge past east gate closed; chickens and cows are scenery; guard rogues untalkable. [camp]

Softcore: daylight, bonfire, torches, town music, rain. Other classes' heroes round the bonfire; hover shows class, D2 title once earned, level; click to swap. [camp]

**Waypoint:** way into a run (other: Charsi's Tools of the Trade). Rows: Normal/Nightmare/Hell (Act I), saved Continue, Terror offers with affixes, Pandemonium/Uber Tristram; Act V: The Siege, The Infernal Siege, Training Ground, Replay a cleared tier. TERROR 7 on a death screen returns here with panel open. [camp]

**Fixtures:** Warriv greets only; stash chest; Ladder book (online only); seasonal Christmas Tree by waypoint; Dark Wanderer south-west of bonfire; Cain east of bonfire once freed; Tyrael at Baal's portal after 10 Worldstone Shards (cosmetic wings). "!": Akara, Cain, Charsi (reward/quest/craft waiting). [camp][quests]

**Hardcore camp:** night, faint red, Tristram's music; "Hardcore" in red; bonfire names red with Hardcore titles; newest 12 dead as graves in south corner (hover: level/class, where fell, slayer, day; START OVER: "Laid to rest by START OVER"). No Charsi Resurrect, no Akara swap. [camp][hardcore]

### 2. NPCs

**Akara** [camp]: Potions 1,000 g: Healing (Healing/Greater/Super by hardest difficulty open), Antidote (+50% Poison Resist/+10% max, 30 s), Thawing; Sorceress also mana potion; belt-limited. Weapons: 6 magic caster weapons, Charsi pricing. Reset stats refunds Str/Dex/Vit/Energy, same cost as re-draft. Re-draft refunds stat picks, redrafts skills/passives/trees (Tomes/Books return to Cain); free once per Nightmare/Hell/Terror opened, then 1,000 g +1,000 per paid reset/re-draft to 20,000; undoable once ("Restore your last build") until next Baal/Terror clear; Token of Absolution = free re-draft; after first Baal; second click. Start over level 1 free: keeps gear/stash/mercenary/Cain's gifts/quests; closes Nightmare/Hell/Terror (reopens tier 1; Siege/Tools close); retires hero to Earlier heroes (up to 8; free swap); 99 → glow "Restarted at 99"; Hardcore: no swap. Search for Cain: asks Scroll of Inifuss, gives Key to Cairn Stones, pays rings.

**Charsi** [camp][charsis-forge]: Buy 6 magic/rare items (≥2 rare), never unique/runeword, rerolled each run; asks 4× pay. Sell via panel/Shift-click; worn/merc asks "Sell X?"; pays price +10% per Sell Price rank; Stone of Jordan sold to her/Gheed with Terror open summons Diablo Clone. Buy Back: newest first, her price. Imbue: white class base (never ring/amulet) → unique at gamble level (else rare); 3 gambles on base first, then ×2.8, ×11.2 (5th), ×31.6 (10th); Horadric Malus pays instead. Ranks (save-wide, banked gold; endless ranks past cap): Str/Dex/Vit/Energy +5 start stat and Gold Find +10%: 10 ranks, 100–3,160. Magic Find +10%: 10, 150–4,740. Damage Reduced 2%: 5, 250–2,800. Replenish Life +0.25/s: 5, 150–1,680. Reroll/Skip/Banish +1/run: 3 each (300/850/1,560; 200/570/1,040; 300/850/1,560). Resurrect (half-life revive/run): 2, 1,000/2,830, "Not in Hardcore". Run/Walk +5%, Potion Healing +10%: 5, 150–1,680. Cast Rate +4% & cap: 5, 200–2,240. Sell Price +10%: 5, 100–1,120. Experience +2%: 5, 250–2,800. Five damage-type Pierce −2% (1/5 vs immune), Merc Life +6%, Res +5, Def +10%: 5, 200–2,240. Past max (except Reroll/Skip/Banish/Resurrect): kth worth 0.2/√k ranks (100 = 3.7), max 999. Forge (Burning Essence): Temper 1 (100/80/67/50/40/33/31%, none at 10; +40% value or +1 skill; cap 10); Undo 3; Clean 1; Hellforge 1 at cap (30% wipe/70% double; god tier closes till Clean); Upgrade 3 normal→exceptional, 6 exceptional→elite. Tools of the Trade opens at Terror 100; crafted item waits.

**Gheed** [camp]: Gamble only (also Charsi/smith tab): 12 unidentified bases, ring+amulet always; D2 list plus class items (orbs, staves, wands, scepters, Arrows/Bolts, Barbarian helms, Druid pelts). Odds: unique 1/2,000, set 1/1,000, rare 1/10, magic rest; exceptional 0.9%/level past exceptional +0.01%, elite 0.33%/level past elite +0.01%; MF irrelevant. Gamble level = highest of open difficulties' longest-run drop level and best Terror tier's monster level (cap 99); item level −5/+4, min 5. Price: ring 460–1,560 g, amulet 620–2,090 g (level 1–99). Free Reroll; Shift/Ctrl-click repeats; vendor discount applies.

**Deckard Cain** [camp][quests]: east of bonfire once freed; hands rewards (one slot each), opens Quest Log; unfit rewards wait; duplicates do nothing; Token needs first Baal.

**Larzuk (Training Ground)** [camp]: last Act V row, opens with Terror tiers; saved run untouched. 1–50 dummies or one boss-rank with Baal's life; Hell Bovine or immune to one damage type; tier 1–1000; "Unkillable: Yes"; Trade opens stash. DPS meter with "Keep this result" comparison.

**Dark Wanderer** [camp][saves][hardcore]: toggles Hardcore/Softcore camp (first Hardcore switch warns in red, second click; Safari outside Home Screen always asks). Reloads into other camp. HC copies only SC's LOOT FILTER.

### 3. Gold

Sources: drops, chests; loot-filter sales; sold items; treasure thief; run gold banks at run end/leave. Quests pay no gold. Uses: Charsi ranks/gear/Imbue/Buy Back; Akara potions, weapons, paid resets; Gheed gamble; Kashya hire/Resurrect. Gheed's Fortune/"Reduces all Vendor Prices" discounts gear, gambles, Imbue, Buy Back, Akara weapons — not ranks, potions, or sale prices.

### 4. Stash and Save Model

- **Stash:** personal tab per hero (10×12) + six shared tabs 1–6 + Uniques tab (last, shared: one each unique, set item, runeword on own base/rune stone; missing dark; search, Keep/Sell, Swap). **Collect** moves missing uniques/sets/runewords to Uniques tab (inventory only; excludes tempered/upgraded). **Three gear sets per hero**, one-click equip (20261130.1). [saves][glossary][changelog]
- **Save holds:** banked gold; Charsi ranks/Imbues; stash + Uniques tab; gear sets; one hero per class; best times; Terror tiers; best Siege run; Tools craft; mercenaries; Cain's quests; skill modifiers; keys/organs; LOOT FILTER. Shared: gold, Charsi ranks, shared stash. Per class: worn gear, inventory, Charms, personal tab. [saves]
- **Storage:** browser or disk (desktop app: disk save, SC backup). Softcore export/import; Hardcore never. **Copy to Offline** (PLAY ONLINE → ACCOUNT) copies online save to offline per mode, replacing offline save after confirmation; nothing returns online. Offline: no boards. HC needs persistent storage. [saves][hardcore]

### 5. Quests

Cain has 24 quests (6 Normal, 6 Nightmare, 6 Hell, 6 Terror). **The Search for Cain** (Akara's; once per class per difficulty) appears on each: Treehead WoodFist drops Scroll of Inifuss → Akara gives Key to Cairn Stones → 5 stones at Rakanishu's circle open portal to Tristram (2:00) → free Cain → Akara pays ring (magic ilvl 7 / rare 28 / rare 49). First rescue frees Cain for all heroes. [quests]

| Difficulty | 5 quests: Name → Reward |
|---|---|
| Normal | Act I by Name → Horadric Malus; The Secret Cow Level → Lam Esen's Tome; Andariel at Full Strength → Potion of Life; Untouched by Duriel → Scroll of Resistance; One Tree → Book of Skill |
| Nightmare | The High Council → Token of Absolution; Duriel in Thirty → Lam Esen's Tome; Untouched by Mephisto → Potion of Life; The Chaos Sanctuary → Scroll of Resistance; Six Evolutions → Book of Skill |
| Hell | Pindleskin → Horadric Malus; Rite of Passage → Lam Esen's Tome; One Tree in Hell → Potion of Life; Untouched by Diablo → Scroll of Resistance; Baal in a Minute → Book of Skill |
| Terror | The Cow Tier → Horadric Malus; Every Act → Token of Absolution; Terror 10 → Lam Esen's Tome; Three in a Row → Potion of Life; No Potions → Scroll of Resistance; Terror 15 → Horadric Scroll |

**Rewards:** Potion of Life +40 max life (max 4); Scroll of Resistance +10 all res (max 4); Lam Esen's Tome +5 chosen attribute (max 4); Book of Skill +1 all skills of chosen tree (max 3); Horadric Scroll +1 All Skills (max 1); Token of Absolution free re-draft; Horadric Malus pays one Imbue. Rewards are class-bound; merc kills count, but merc damage is excluded from One Tree. [quests]

**The Shattered Light:** 10 Worldstone Shards per save (not items); all 10 → Tyrael after Baal gives cosmetic wings. [quests]

**Christmas: The Stolen Presents (Dec 6–Jan 1):** snow + lit tree by waypoint; Krampus once per run at most (~4 champions' life; not Cow/Tristram/Siege/Tools), drops unique-grade loot + present. 12 → Krampus's Horns (unique Grim Helm); +12 → Krampus's Mask (merc Death Mask); +12 → Krampus's Lash (unique Knout); +12 → Krampus's Hide (unique Demonhide Armor); 48 unlocks one-time "Write to Diablo" wish. Tree gives one free daily present (ilvl 85). From Jan 2 2027 all four drop anywhere at SoJ rarity. [quests]

### 6. Mercenaries

| Type | Captain | Opens | Hire | Joins |
|---|---|---|---|---|
| Rogue Scout | Kashya | Start | 10 | 3 |
| Desert Mercenary | Greiz | Act II | 35 | 9 |
| Iron Wolf | Asheara | Act III | 100 | 15 |
| Barbarian | Qual-Kehk | Act V | 900 | 28 |
| Frost Grump | Kashya | Christmas only (Jan 1) | 100 | 15 |

Act IV opens none. Gold prices 1/10 of D2's. First Rogue Scout free once class kills Blood Raven if never hired one. One active per class; hiring another parks old one with Kashya ("yours · free" retake); class keeps one per type; replacement asks second click, returns gear to inventory/stash. Names rerolled each class run. [camp][mercenaries]

- **Rules:** level = hero's (cap 98), never below join level. D2 hireling stats all difficulties; full life from Nightmare (50% Normal). Two picks from type pool, at most one aura; changeable in camp only. Gear: weapon, helm, armour, amulet, 2 rings; left hand for Rogue (Arrows), Iron Wolf, Barbarian, Frost Grump (dual-wields axe/mace/club, no shield, helm/pelt). [mercenaries]
- **Picks:** Rogue: Inner Sight, Fire/Exploding/Cold/Freezing Arrow. Desert: Jab + one aura (Prayer, Defiance, Blessed Aim, Thorns, Holy Freeze, Might). Iron Wolf: Inferno, Fire Bolt/Ball, Enchant, Glacial Spike, Ice Blast, Frozen/Chilling Armor, Charged Bolt, Lightning, Static Field. Barbarian: Bash, Stun, Frenzy, Battle Cry, Taunt, Iron Skin. Frost Grump (cold res +25): Arctic Blast, Maul, Shock Wave, Heart of Wolverine, Hurricane, Cyclone Armor. [mercenaries]
- **Death/Resurrect:** falls at 0 life; self-revives after 30 s at full life. Kashya, act smith, or Charsi (after Baal/Terror) resurrects early. Cost = 0.75 × level, cap 5,000: lvl 5=19, 10=75, 20=300, 30=675, 40=1,200, 50=1,875, 60=2,700, 70=3,675, 82+=5,000. [camp][mercenaries]
- **Hardcore:** death takes active merc's gear; he waits for class's next hero at fallen hero's level; parked mercs keep gear. [mercenaries][hardcore]

### 7. Hardcore, Titles, Leaderboards

- **Hardcore:** separate save, death permanent; death screen: "Your deeds of valor will be remembered". Death takes hero (level/build/bank/saved run/glow/best Terror tier), worn/carried gear and Charms, difficulties past Normal, Baal kills/title, free resets, run gold, active merc gear, Infernal Siege access. Keeps banked gold, Charsi ranks/Imbues, stash tabs, keys/organs, Cain's freedom/quests, skill modifiers, hired mercs, LOOT FILTER, Shattered Light shards/wings; unread Cain rewards return to him. SAVE AND EXIT isn't death. [hardcore][saves][quests]
- **Titles** (earned at Baal's fall per class/difficulty): Softcore Normal Slayer, Nightmare Champion, Hell Patriarch (men)/Matriarch (women); Hardcore Destroyer, Conqueror, Guardian. [camp][hardcore]
- **Cosmetics:** Tyrael's Wings; permanent golden glow for 99-restarted heroes (no power). [camp][quests]
- **Ladder/book:** online only; camp book + website. Class tabs open on hero's class; Terror-tier boards per tier (top 100; website top 20 by deepest tier then time); Find tab. Hardcore: own boards + "By level" (HC heroes by level/XP, deepest tier; dead in red with fall date; "Living only" filter; server-proven level; row opens latest clear). Offline: no boards. (Normal/Nightmare/Hell boards removed 20261103.1; Siege board 20261130.2.) Edited/unverified runs don't rank. [glossary][hardcore][saves][changelog]

---

## Part 5 — World, Monsters, UX, Events & Identity

Sources: wiki pages `{monsters,difficulties,stats,numbers,camp,a-run,getting-started,changes,glossary,terror}` under `work/deminified/web/wiki/` (wiki as of build **20261222.1 ·64d7f79a4**) and `work/deminified/web/changelog.json` (125 builds, 2026-10-15 → 2026-12-22; 529 "new" lines grouped in §9).

### 1. Identity and site
**D2 Survivors** — unofficial, free, ad-free survivors-ARPG on Diablo II 1.14/LoD or D2: Resurrected art, sound and rules. By **framara** (@framara on X, framara.net); © 2026 **Horchata Studio**; unaffiliated with Blizzard; "still a beta" (20261017.15). Site d2survivors.lol: `/play/`, Wiki (offline in desktop app), Ladder, FAQ, privacy/legal (EN+KO), NEWS, SAVES, Discord, Ko-fi; save backups (20261024.2). Desktop browsers (≈1.1 GB own D2 files; hosted files ending, phones/tablets excluded) and self-updating desktop app (macOS, Windows, Linux beta incl. Steam Deck); online play (20261120.1): Softcore/Hardcore boards, COPY TO OFFLINE.

### 2. World structure (A run, Difficulties, Terror, glossary)
A run is **5 acts × 6:00**; areas advance ~1/min off-screen; the stamina bar doubles as act clock (boss at 6:00 under a banner). Areas → boss:
- Act I · The Sightless Eye: Blood Moor, Cold Plains, Stony Field, Dark Wood, Tamoe Highland, Catacombs → Andariel.
- Act II · The Secret of the Vizjerei: Rocky Waste, Dry Hills, Far Oasis, Lost City, Valley of Snakes, Claw Viper Temple, Arcane Sanctuary, Tal Rasha's Tomb → Duriel.
- Act III · The Infernal Gate: Spider Forest, Great Marsh, Flayer Jungle, Lower Kurast, Kurast Bazaar, Upper Kurast, Kurast Causeway, Travincal, Durance of Hate → Mephisto.
- Act IV · The Harrowing: Outer Steppes, Plains of Despair, City of the Damned, River of Flame, Chaos Sanctuary → Diablo.
- Act V · Lord of Destruction: Bloody Foothills, Frigid Highlands, Arreat Plateau, Crystalline Passage, Frozen River, Nihlathak's Temple, Halls of Vaught, Glacial Trail, Frozen Tundra, Ancients' Way, Arreat Summit, Worldstone Keep, Throne of Destruction → Baal.

Side areas: Secret Cow Level (3:00; Wirt's Leg from Griswold at 4:45; Cow King at 1:00) and Tristram (Search for Cain, 2:00). Normal → Nightmare → Hell from Baal; Hell Baal opens Terror tiers (9 waves + boss, 10:00 clock, ML 85+tier, 3 offers, best tier ≤9,999) + The Siege. N/H: −40/−100 resists, /players 8, boss ×4 life, slots 8+8/10+10.

### 3. Light, weather, audio (A run, Camp; 20261030.2, 20261214.1)
- **Light**: per-area D2 lighting (Act IV darkens, Act V greyer, dungeons 41%); ~25 min day cycle (white day, mauve dusk, blue night, orange dawn; night floor 57%); torches/braziers light, shrines flare; uniques and some monsters carry light. Softcore camp: daylight, town music. Hardcore camp: night, faint red, Tristram music, graves of newest 12 dead.
- **Weather** (toggle): rain in camp, Act I Blood Moor–Tamoe Highland, Tristram, Cow Level, Act III Spider Forest–Travincal; snow in Bloody Foothills, Frigid Highlands, Arreat Plateau, Frozen Tundra; fixed blizzard on Arreat Summit and Nihlathak's Temple; 1 storm in 4 rains instead in the first three. Clear 5–10 min, rain 2–4; cosmetic.
- **Audio**: positional stereo; swarms hum, monsters call out, Fallen scream; per-area D2 music; night crickets/howls; footsteps by ground and class weight; SOUND OPTIONS sliders; M mutes.

### 4. Monsters (Monsters, Difficulties, Terror)
- **Ranks**: horde; champions (blue, 2–3 packs, +2 levels); random uniques (gold, 3–6 minions, +3 levels, 1/2/3 mods N/N/H); super uniques (D2 named, own mods +1/+2 N/H); act bosses; 4 in 5 field packs are uniques. Life ×8/×6.67/×5.33 (champion), ×12/×9/×6 (unique; boss-tier quest names ×3), minions ×2/×1.75/×1.5. Flinch at ≥⅛ life; chilled deaths shatter 1 in 5; unique death styles. Champion flavours (1 in 5): Champion; Ghostly (80% phys resist, chill hit); Fanatic (+20% pace); Possessed (2× life); Berserker (¼ life, +85% phys dmg).
- **13 elite mods**: Extra Strong, Extra Fast, Cursed (Amplify Damage 6 s), Magic Resistant (+40% fire/cold/lightning, not Normal), Fire/Cold/Lightning Enchanted (+75% resist, melee element; death blast/nova or 8 charged bolts when hit), Mana Burn (rolls back cooldowns, +20% magic resist), Teleportation, Spectral Hit (chill chance, +20% resists), Stone Skin (+50% phys resist), Multiple Shots, Aura Enchanted. 7 auras: Might, Fanaticism, Blessed Aim (inert), Conviction, Holy Freeze, Holy Fire, Holy Shock; Lord De Seis always Fanaticism.
- **Mechanics**: kiting archers/casters; swooping birds; crow nests; maggot eggs; leaping Leapers; rushing Vipers/Siege Beasts/Reanimated Horde; shaman/Radament raising; Zakarum/High Council healing; spider webs (not cold); Inferno breathers; corpse-eating Corpulents/Corpse Spitters; Flesh Spawners/Stygian Hags; blinking Imps; Death Mauler spikes; Frozen Creeper Arctic Blast; exploding Frenzied Ice Spawn; Vile Witch/Stygian Fury Amplify Damage; Oblivion Knight poison skulls/Bone Spirits + Decrepify. Only monster curses: Amplify Damage 6 s, Decrepify 5 s.
- **Bosses**: hit for D2's share of your life; N/H ×4 life, rise to level+5 (caps 74/99); no flinch/knockback/healing; weaken at 1:30/1:35/1:40 (damage taken doubles each 10 s), fall by 2:50/3:00/3:10. Andariel: poison spray/nova. Duriel: Holy Freeze + charge. Mephisto: lightning/cold/poison spells (60% boss life). Diablo: Red Lightning Hose, Fire Nova, Firestorm, Cold Touch, Bone Prison. Baal: Hoarfrost, Incineration, Mana Rift, Festering Appendages; 30% clone <85%; teleports.
- **Named monsters** at fixed clocks under banners (Corpsefire, Blood Raven, Griswold, Countess, Summoner, High Council, Izual, Hephasto, Pindleskin, Nihlathak, Ancients, Baal's generals). Rules: Blood Raven raises zombies; Coldworm static; Summoner has no mod; Icehawk/Wyand blink; Izual Frost Nova; Hephasto ⅓ life; seal bosses lull the field; Nihlathak corpse-bursts/teleports; Ancients ½ life (Whirlwind/Leap/axes + Shout 25% DR); generals ⅓ life.
- **Immunities** ≥100%; Hell Act I opens fire-immune Fallen/shamans; mods never add an existing immunity nor past 2; breakers count at one fifth. Top-centre bar lists immunities in D2 colours and live 6-type resistances. /players: Normal 1→4 per act, N/H 8. Cow King: Lightning Enchanted + Magic Resistant. Cow tier (Siege portal): +100% Magic Find, Stone of Jordan 4× as likely; gets "trippier" every 2 min.

### 5. Objects and interactables (A run; 20261030.2, 20261023.3)
- **Shrines** (at 0:20, every 55–80 s, max 2): Refilling 20%; Armor/Combat/Skill/Fire 13% (32 s buffs; fireball ring); Experience (+50% XP 48 s; +200% MF at 99), Gem (gem XP + jewel, rare 1 in 4), Exploding, Monster (4 champions with chests) 7%.
- **Wells** (Act III jungle/Kurast, Act V wilds; ≤4/area): 50% life/mana, cure ailments, heal allies; 2 drinks, 30 s.
- **Barrels/urns** (10 off-screen): 5–15 gold Normal, potions, sometimes Full Rejuv or a gem-vacuum scroll, rarely magic item; Sorceress finds mana potions. Scenery (caskets, corpses, stashes, jars etc.) opens on contact, 23% non-empty. Field chests 1 in 3 Blood Moor→2 in 3 Tamoe, none Act IV. Cocoons/evil urns release 4 harmless spiders.
- **Portals**: act portal opens 4.5 s after boss; click/tap/pad or stand 1 s; auto-takes at 90 s. Endgame: blue Town Portal home + named red portals (Terror N+1, Replay, Craft Again), click-twice confirm. Act smiths stand by portals.
- **Chests** (boss/super-unique/timed-pack): evolve a ready skill, else level-ups + gold.
- **Treasure thief** (20261024.1): one act at 0:45–5:00; 2% chance/run, +1.4% per miss; portal in 16 s, gone at 20 s; 20× life, no resists, 8% max hit; edge arrows/map marks. Caught: gold burst, 4 items +300% MF, Burning Essences; never Tristram/Cow/ToT.

### 6. Camp, meta-world and events (Camp; 20261020.2, 20261027.2, 20261205.1–20261216.2)
- **Rogue Encampment**: no monsters/clock. Kashya mercs; Akara potions, caster weapons, re-drafts, resets; Charsi gear, ranks, Imbue, Forge, Tools of the Trade; Gheed gamble; Deckard Cain rewards + Quest Log; stash; online Ladder book; Dark Wanderer (Softcore↔Hardcore, Diablo voice); bonfire heroes; chickens, mooing cow.
- **Waypoint**: act tabs; Normal/Nightmare/Hell rows; Continue; Terror offers; Pandemonium/Uber Tristram rows; Replay cleared tiers (tabs of 10); Act V holds The Siege, Infernal Siege and **Training Ground** (Arreat Summit; Larzuk sets 1–50 or boss-rank Baal-life dummies, immunity choice, tier 1–1000, unkillable, Keep-result A/B compare; full damage meter).
- **Hardcore**: separate save, night camp, no Resurrect/swap, marked graves, HC titles. **Worldstone Shards**: 10 hidden across acts and higher difficulties; all 10 → Tyrael grants cosmetic wings.
- **Christmas event** (20261205.1/.3, 20261207.1, 20261216.2): **6 Dec–1 Jan**; snow, lit tree by waypoint. **Krampus** attacks once per run holding 12 stolen presents; kills return one. Per 12 presents the tree gives: **Krampus's Horns** (unique helm, +3 All Skills; later level 12 Holy Freeze and +3 Blizzard), **Krampus's Mask** (merc helm, life steal, 2 sockets), **Krampus's Lash** (Frost Grump flail, level 12 Conviction), **Krampus's Hide** (Frost Grump armor, Lower Resist); at 48 presents a "letter to Diablo" gift choice. Daily tree click: free present. **Frost Grump**: Kashya event hireling who stays; afterward all four drop anywhere at Stone-of-Jordan rarity.

### 7. UI / HUD (Getting started, Stats, A run, Camp, glossary)
- **In-run**: D2 bottom panel — life globe (green while poisoned), full mana globe, 4-column belt, skill buttons, XP bar, stamina/act clock, mini panel (Character, Inventory, Skill Tree, Party, Automap, Quest Log, Game Menu), build strip (slots + gear-cast skills), top-right rows (area, act/tier, kills, wave, Resurrects, affixes, gold, fast-clear), monster bar, damage meter (OFF/SIMPLE/DETAILED, top 5 sources, peak; L/option/R3/tap clock).
- **Automap** (Tab: overlay → corner → off, remembered): fog-of-war; marks for monsters, quest/key names, boss, thief, loot tiers, KEEP gear, charms, jewels, essences, keys/organs, chests, shrines, portals.
- **Character screen** (C/I; H opens 8×4 Charms window): level/XP, attributes, PlugY pages (Offense, Defense, Finds & Breakpoints), weapon sets I/II, mercenary panel (O), wings toggle.
- **Inventory/stash**: 10×4; 10×12 tabs — personal, **6 shared** (from 3 on 20261120.1), **Uniques tab** (unique/set/runeword collection, 628 slots, search, Collect, Swap, Keep/Sell); Shift compare.
- **Quest Log** (Q): Cain's 24 quests, Normal/Nightmare/Hell/Terror tabs. **Ladder book** (online camp + website): difficulty/Terror/Siege tabs, class row, top 100, Find, build icons, verified runs.
- **End screens**: death names killer/blow, cost, place/time/level, kills, gold, best time; PLAY AGAIN (R on Terror), CHARSI'S WARES, menu; Hardcore: "Your deeds of valor will be remembered".

### 8. Options, input, languages, fonts (Getting started, Camp; changelog)
- **Menus**: PLAY ONLINE / PLAY OFFLINE / OPTIONS → START/SAVES; NEWS; Esc: RESUME, OPTIONS, REPORT (in-run bug/idea report with screenshot, 20261017.18), SAVE AND EXIT (confirms).
- **Options**: VIDEO — skill-effects fade (20261019.1), summons/mercenary fade (20261214.1), SHOW DAMAGE, WEATHER, full screen, stat ranges. SOUND — sound/music sliders. GAME — GAME FILES, AUTO UPDATE, HELP CHECK RUNS, AUTO STATS, loot filter (replaced AUTO SELL, 20261024.1), PULL LOOT (20261120.1), AUTO SWAP (off by default, 20261209.1), START OVER, CONTROLLER. KEYBOARD — two keys per action, rebind all (conflicts red), MOVE WITH WASD (+E swap), reset; Esc fixed. CONTROLLER — on/off, rumble, dead zone 5–50% (default 20%), rebinding.
- **Input**: mouse click/hold or arrows; W swap, Esc/P menu, Space closes/confirms, C/I, H, O, T, Q, Tab, 1–4, Alt labels, M mute, L meter; right-click slot to Rest; level-up 1–3/R/X/B (1.2 s guard). Touch: tap, drag, hold "+" for all stats. Gamepad: full control, D-pad belt, LB compare, rumble.
- **Languages/fonts**: English, Korean (20261016.21), Simplified Chinese (20261124.1), Traditional Chinese (20261125.1); Options or auto-detect. Desktop app **Font** menu loads a custom font; D2 font restores (20261209.1).

### 9. Changelog "new" themes and limits
529 `new` lines grouped: foundation/QoL (Continue, automap, Rest, NEWS, Cow Level, Charsi ranks, Auto Stats, Korean, desktop app); world/audio (lighting, weather, day/night, sound, music, footsteps, gore, props, shrines); camp (Encampment, waypoint, mercs, Quest Log, Cain); endgame (Terror, Cow tier, ubers, Siege, boons, Forge); items (unique/set/runeword/charm/jewel/Sunder roster, Warlock D2R); UI (stash, Uniques tab, loot filter, damage meter, pull loot, auto swap); controls/locale (controller, rebinding, touch, Chinese, font); meta (Ladder, Hardcore, backups, online, Christmas).
**Limits**: level 99; 8 classes (Warlock needs D2R files); 5 acts × 6:00; Terror 10:00, best tier 9,999; 3 cards; 2 rerolls/skips/banishes (+1/rank, ≤5); 10×4 inventory, 8×4 charms, 10×12 stash (personal + 6 shared + Uniques), 393 uniques, 130 set items, 94 runewords; resistance −100→75% (95% max-resist; 87.5/97.5 Terror), DR 50% (75% Terror), block 75%; 999 Charsi over-ranks; Akara re-drafts 1,000→20,000 gold.

---

## Part 6 — Platform, Online & Technical Systems

Sources: `README.md`, `docs/superpowers/specs/2026-12-24-browser-port-design.md`, `tools/browser/README.md`, `tools/browser/deploy/linux/README.md`, `docs/notes/browser-bundle-trace.md`, `work/deminified/web/wiki/{saves,leaderboard-rules,hardcore,getting-started,changes}/index.html`, `work/deminified/web/changelog.json`.

### What this project is

- **d2-survivors-web** is a browser port (fork) of D2 Survivors, a survivors ARPG on Diablo II's art, sound and rules (8 classes, 5 acts of 6 minutes, auto-casting skills, move-only controls). Implemented on `feat/browser-port`; cut from stock build 2026.1222.1 (`20261222.1 ·64d7f79a4`) with its own client, server, build ids and auth flow.
- **Desktop app vs web.** The Electron app (macOS 13+, Windows, Linux/Steam Deck) extracts D2/D2R once, keeps its save on disk, carries the wiki offline in a window and auto-updates. The website runs in the browser, reads the player's own D2/D2R install, and updates by reload ("A new build is ready: click to reload"); `/next/` is a preview build with its own save.
- **Browser-only runtime.** Game logic, extraction, replay execution, storage and bridging all run in the browser. Node is only the dev harness (`tools/browser/serve.mjs`), private server and `node --test` runner.
- **Bridge shim.** `window.d2app`, `window.d2desktop`, `window.d2update` are reimplemented in plain ES modules. `boot.js` replaces the game-module script tag in `play/index.html`, awaits `initShim()`, then imports the bundle. Saves/graves/font/session live in IndexedDB `d2s-web` behind a synchronous memory mirror; options/language belong to the browser, not the save. No auto-update (`d2update` is a no-op/reload); the web client watches `build.json`.

### Extraction gate and OPFS generations

- **Gate.** No active OPFS generation (or, per design goal G1, a signed-in account with the extracted-once attestation) means no play: boot redirects to `/setup.html`. The service worker answers `/d2/*` from the active generation only, no network fallback; missing pointer/file returns 404 and the game fails closed.
- **In-browser extractor.** The shipped `extract-worker.cjs` (read-only CASC/MPQ reader) runs unmodified in a Web Worker. A broker does async `FileSystemDirectoryHandle` reads while the worker blocks on `Atomics.wait` over a `SharedArrayBuffer` (fallback: `<input webkitdirectory>` File slices). Output uses OPFS `FileSystemSyncAccessHandle` in a new generation. Audio encodes to AAC-LC `.m4a` via WebCodecs `AudioEncoder` + vendored `mp4-muxer`, falling back to PCM `.wav` with a size warning and "no music" toggle; never `afconvert`/`ffmpeg`.
- **OPFS generations.** Data at `d2/g-<ts>/<path>`; `d2/active.json` = `{build, manifestHash, gen, at}` written last. Older generations are deleted on activation; failed extraction/import/seed leaves the old pointer active.
- **Inputs and isolation.** Classic D2 1.14 MPQ or D2R CASC; browser storage ~1.1 GB, persistent storage requested (not Firefox). COOP/COEP (SharedArrayBuffer) are set only on `/setup.html`, `/setup/*` and `/shim/extract/extractor.worker.js`; `/play/*` is never cross-origin isolated (Turnstile/third-party scripts break under COEP).

### P2P asset sync, pack format, attestation

- **Pack `d2s-asset-pack/1`.** Deterministic zip: root `manifest.json` (`{format, build, totalBytes, files:[{path,size,sha256}]}`, sorted) + `/d2/`-relative files; fflate streaming, level 0 binaries, level 6 JSON. Import rejects traversal, duplicates, missing/extra entries, size/SHA-256 mismatch. One codec for P2P and manual download/import.
- **P2P.** `/shim/sync.html` (or `?sync=<code>`, routed by `boot.js` before the gate): sender shows QR, share URL and 6-character room code. Phones and the Android APK are receive-only (the title menu hides PLAY ON MOBILE there). Private-server `/ws-signal` relays small room/signal JSON only (16 KB max payload, 120 s initial TTL sliding to 30 min with PING, 30 s detach grace, token reattach, 20 conn/min/IP, Origin allowlist `D2S_WEB_ORIGINS` + localhost). Asset bytes move device-to-device over an ordered WebRTC DataChannel (STUN only, no TURN; chunks ≤64 KB, pause >1 MB buffered / resume 256 KB; 20 s connect deadline, 5 s disconnect grace, same-room rebuild + staging RESUME; ACK stall detection; optional LAN retry with microphone permission after STUN failure). Fallback is manual `.zip` import.
- **Manual fallback.** **Download .zip Pack** / **Import .zip File** uses the same validation and generation activation, no connection needed. `navigator.storage.estimate()` is checked against `totalBytes` up front; `QuotaExceededError` is reported without damaging the existing generation.
- **Attestation.** After local extraction only (not P2P/import), best-effort `POST /v1/files/attest {manifestHash, build, installKind, at}`; the server stores the flag on the account and exposes it in `/v1/me` as `account.files`. No game files are stored or served anywhere.

### Add to Home Screen and touch-first support

- **Add to Home Screen.** After a pack installs, the sync page shows an Add to Home Screen card with platform steps (iPhone Safari: Share → Add to Home Screen; Android Chrome: menu → Add to Home screen / Install app) so the game opens fullscreen and works offline. On Safari outside a Home Screen app, site data can vanish after 7 days without a visit (Hardcore warns).
- **Touch-first.** Injected `shim/touch.css` + `shim/touch.js` on `(pointer: coarse)` or `?touch=1` (never a game-bundle edit): landscape-first with rotate hint, `viewport-fit=cover` + safe-area insets, `touch-action: none`, suppressed pull-to-refresh/zoom/long-press, enlarged hit areas, hidden desktop hints. iOS lacks a directory picker, so phones normally receive a pack; Android/Chromium can pick a folder.
- **Single tab / storage.** One tab plays at a time via Web Locks (older browsers allow multiple; Hardcore won't open there). The website keeps save backups (newest 3, last of newest 3 days; restored if storage comes up empty) and asks before Back/F5/tab-close leaves a run.

### Client-side replay verification

- `replay.worker.js` + `replay-manager.js` port `main.cjs`'s replay manager. The game calls `d2app.replays({on, free, server, build, frameP95})`; a FrameGate throttles by frame time (desktop equivalent: HELP CHECK RUNS).
- Flow: `GET /v1/replays/kit/<build>` (`d2s-replay-kit/1`, cached in OPFS) → `POST /v1/replays/lease` → worker runs the kit's `tools/replay/worker.mjs` with `{job, publicDir, d2Dir, due}` over a preloaded virtual FS → `POST /v1/replays/lease/<id>` `{verdict}` returns `{again}` → `POST .../drop` on stop/timeout. Kit `node:` imports are rewritten at serve time to browser shims; `child_process`/`readline` stubs throw. Correctness is server acceptance on other players' real replays (no committed parity harness).

### Private server, online vs offline, build matching

- **Split deployment.** Static client on **Cloudflare Pages** (`/play/`, `/assets/*`, `/setup.html` + `/setup/*`, `/shim/*`, `/boot.js`, `/sw.js`, `/extract-worker.cjs`, `/kit/*`, manifest; `deploy/pages/deploy.sh --api-base --build --project-name` runs `build-web.mjs` then `wrangler pages deploy`). Dynamic server on the **Linux private server** (`~/games/d2-private-server`, `https://d2s-api.smurfiez.com`, `/srv/d2/d2s`, systemd `d2s.service`): auth, saves, runs, leaderboard/Ladder, replay leases/verdicts, attestation, `/ws-signal`; no game files or archive routes.
- **Auth/CORS.** OAuth: `GET /auth/{provider}/start?to=<Pages page>&app=<PKCE challenge>` → `#d2s-signin=<code>` → `POST /v1/auth/handoff` for a bearer token. CORS for the Pages origin is `D2S_CORS_ORIGINS` (credentials included); signaling origin allowlist is `D2S_WEB_ORIGINS` (Pages + local dev). Requests carry `x-d2s-build`.
- **Build matching.** Online requires client fork build == server-accepted build (`window.__d2Build`, `x-d2s-build`; mismatch refused 426-style, client disables online and prompts reload). Offline ignores builds. A new release lets an active run finish and be replayed on its starting build.
- **Online vs offline saves.** Separate: online heroes start from zero and live on the server (runs stream as played); offline saves stay in browser/desktop. Only online runs reach the Ladder. **COPY TO OFFLINE** (PLAY ONLINE → ACCOUNT) copies the online save per mode into offline; nothing goes the other way. If online play closes, PLAY ONLINE opens on that copy or the last locally kept online save if the server is unreachable. Offline clears can be carried to the Ladder by the next online run ("Send my runs").
- **Hardcore online.** The hero lives on the server; a lost connection never kills. Countdown (10 min Softcore / 1.5 min Hardcore); reconnect resumes, else the run ends unranked and the hero waits ("YOUR HERO IS WAITING") while the server replays device-held last seconds; unavailable after 2 min, the server settles and a later death report still stands. Hardcore saves can't be exported/imported; a copied-back or externally changed save never ranks again; graves live outside the save; Hardcore requires persistent storage + Web Locks.

### Leaderboard rules and anti-cheat (the boards / Ladder)

- **Boards.** Online runs only, start to end. One board per Terror tier, ranked by clear time, best run per player per class, top 100; ties: lower level then earlier end. Normal/Nightmare/Hell and The Siege/Infernal Siege have no boards. Softcore and Hardcore boards are separate; Hardcore adds "By level" (proven server level/XP, living and dead). Website boards open on each class's top 20 by deepest tier then time, with player pages, stats and "What the top 20 use".
- **Verification.** Before ranking, the server replays every input; placing clears (class best 100 and faster than own) are replayed, plus runs the hero's gear came from and some earlier runs. Best 10 prioritised; until proven the clear shows only as "Pending" on the You tab. Rules: 10-minute total pause cap (Esc/character screen/hidden page count; level-up cards don't); game must keep real time; server validates level/points/skills/modifiers/items within legal rolls; edited saves, modded games, changed app or play-changing page parameters are refused; Hardcore won't start on test/automation pages. Moderators can remove runs or close accounts (weekly appeal, actions logged); names 2–15 letters (Korean allowed, one `-`/`_` inside, slur list, case-insensitive unique); Find-a-player search in book and website.

### Wiki, website, screenshots, repo ground rules

- **Surfaces.** In-game WIKI (own offline window in desktop app, new tab on web; EN/KO; "Changed this build" table diffs the wiki against the previous release); website `d2survivors.lol` (FAQ, privacy/legal EN+KO, credits/legal/download, Ko-fi note at most once a week on web only, `/next/` preview, `/leaderboards/`); REPORT sends run/build/gear plus a screenshot (shim's `report` logs locally only). Save backups and waiting screenshots compete for browser quota (screenshots/reports yield first).
- **Repo rules.** No game files in the repo or on any server; `work/`, `extracted/`, `data/`, `local/` are gitignored. Client source is the locally generated de-minified tree `work/deminified/web` (`tools/deminify`: Babel scope-aware rename + webcrack); never serve/deploy the minified bundle; never hand-edit `work/deminified/web` or `work/build/web` — patches are anchor-checked serve/build-time transforms (`lib/transform.mjs`, `lib/build-web.mjs`) that throw loudly when an anchor moves. Transforms: boot wrapper + `__d2Build` + runtime config (`__d2ApiBase`, `__d2SignalUrl`) in `play/index.html`; API constant `https://api.d2survivors.lol` rewritten to `--api-base`; setup/sync config; kit `node:` import rewrite. `build-web.mjs` is deterministic and assembles shim/setup/kit/extract-worker plus Pages `_headers`/`_redirects`. No CI/lint; `node --test tools/browser/test/` plus agent-browser smoke (`tools/browser/smoke.mjs`).

---

---

# Known absences, caps and untouched spaces

Documented gaps and limits from the sources above (a starting point for additions, not
an exhaustive list of possibilities):

**Explicitly absent (documented by the wiki/changelog)**
- **Horadric Cube** — absent; also **no Tome of Town Portal**, and no Cube recipes. The
  game does have the Horadric Codex (skill modifier points), Horadric Malus (pays an
  Imbue), Horadric Scroll (+1 All Skills), Horadric Codex books, and Wirt's Leg.
- **Rainbow Facet** — the one D2 1.14 unique left out, because it is a jewel.
- **No rune items, white bases or rune drops** — runewords drop fully made; sockets take
  jewels only.
- **No gem socketables** — "gems" are experience gems and the Gem Shrine; Larzuk's
  Essence makes sockets, jewels fill them.
- **No crafting recipes beyond Tools of the Trade**; crafted items never drop; magic
  items cannot be tempered; no rare charms; no sockets on rings, amulets, charms, jewels
  or throwing weapons; no vendor uniques/runewords/charms/quivers; no gambling for
  charms.
- **No Act IV mercenary** (the four D2 acts' hirelings plus the event Frost Grump;
  Act IV opens none).
- **No durability** and **no hero level/Str/Dex requirements** (only D2 Required Level
  and class-own item restrictions, with mercs excepted).
- **No Cow offer in Terror** (Cow Level sits behind a Siege red portal or Wirt's Leg).
- **No boards** for Normal/Nightmare/Hell, The Siege, Infernal Siege, Tools of the Trade,
  Pandemonium, Uber Tristram or the Training Ground; only online Terror boards (per
  tier) and Hardcore's "By level".
- **No live co-op, player trading or chat documented** — online play is accounts, cloud
  saves, verified Ladder runs and replay-checking; P2P is only for asset sync.
- **Only the D2 content roster**: 5 acts, 8 classes (Warlock only with D2R files), 3 skill
  trees each; no post-D2 acts, classes, monsters, uniques, sets or runewords beyond D2
  1.14 + D2R additions, plus a small set of original systems/items/events (Terror, Siege,
  Tools of the Trade, Forge, Training Ground, Krampus/Frost Grump items).

**Caps and key limits**
- Level 99; difficulty caps 48/74/99; highest Terror tier a save holds 9,999; Terror run
  limit 10:00; 3 level-up cards; 3 skill + 3 passive base slots growing to 10+10; skill
  cap 8, evolution cap 1, passive cap 5 (Warlock Demonic Mastery 10); Horadric Codex up
  to 10 modifier points per class (2–3 options per skill/evolution/Paladin aura).
- Inventory 10×4; Charms 8×4; stash 10×12 personal tab per hero + 6 shared tabs +
  Uniques tab (628 places); 3 gear sets; 4 belt columns.
- Resistances −100% → 75% (95% with +max res; 87.5%/97.5% in Terror), Damage Reduced
  50% (75% in Terror), block 75%, absorb ≤40% (Terror caps in Part 2).
- 393 uniques, 130 set items, 94 runewords, 628 Uniques-tab places; essences stack to 99;
  Keys of Terror/Hate/Destruction and organs shared per save (Softcore and Hardcore
  separate).
- 24 Cain quests + Search for Cain + The Shattered Light; 5 mercenary types; 4 languages.
- Tools of the Trade opens at Terror 100; The Infernal Siege opens at Terror 300; ubers
  cap at Terror 100; Cow King/Cow tier behind The Siege's red portals.
- Terror tier affixes already cover Extra Strong, Extra Fast, Cursed, elemental
  Enchanted, Mana Burn, Spectral Hit, Stone Skin, Multiple Shots, Possessed Champions,
  More Elite Packs, Might/Fanaticism/Conviction/Holy Freeze auras, Healing −40%, No
  Potions in the Belt. Skill modifiers via Horadric Codex and Terror tier affixes are
  already-established systems — new ideas should extend them, not reinvent them.

**Activity map (what exists today)**
- Campaign: Normal / Nightmare / Hell acts, Cow Level, Tristram quest, named monsters and
  super uniques, Search for Cain, The Shattered Light.
- Repeatable endgame: Terror tiers (3 act offers with affixes, keys, Diablo Clone, Cow
  tier), The Siege / Infernal Siege (boons, red portals), Pandemonium levels + Uber
  Tristram, Tools of the Trade, Training Ground, Hardcore.
- Meta/progression: Charsi ranks & Forge, Imbue, Larzuk socketing via Essence, Gheed
  gamble, Akara respec/re-draft/start over, Uniques tab collection, loot filter, Ladder,
  titles (Slayer/Champion/Patriarch/Matriarch, Destroyer/Conqueror/Guardian), Tyrael
  wings, Hardcore graves, Christmas event.
- Platform: browser client + desktop app, extraction gate, P2P asset sync, online
  accounts/saves/verified Ladder, replay verification, 4 languages, controller/touch.
