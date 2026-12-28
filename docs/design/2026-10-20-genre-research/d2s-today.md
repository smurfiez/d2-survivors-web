# D2 Survivors: what the game already has, against the genre's hooks

Checked at `3ba5155` (main), which carries release 20261020.2. Written for docs/design/2026-10-20-genre-study.md.

**How to read the tags.** Code is the source of truth here.
- **[code]**: confirmed in `src/`, with the `path:line` that shows it.
- **[doc only]**: a doc claims it, but `src/` doesn't have it.
- **[doc stale]**: a doc says something the code no longer does.
- **[code, undocumented]**: the code does it, but README.md doesn't mention it.

Paths are relative to `src/game/` unless they start with `docs/`, `public/` or `tools/`.

---

## 1. Level-up decisions

**How the cards are built**
- **[code]** There are **3 cards**, a number fixed in the call: `Game.ts:2693` calls `rollChoices(build, 3, …)`, and the
  default is set at `upgrades.ts:362`.
  - The pool (`upgrades.ts:1149-1180`) holds:
    - the next level of each held skill or passive, capped by D2's required level, as `levelCap` (`:1141-1143`) does;
    - new skills and passives while slots are free;
    - one respec card once the skill slots are full: a late skill (required level 18+) in place of an early skill of
      its tree (`:1217-1229`);
    - a weapon-mastery swap for the weapon in hand (`:1238-1245`).
  - The weighting is Efraimidis-Spirakis (`:1307-1311`):
    - a pending catalyst passive ×4, an evolving skill ×2, or ×4 once its catalyst is held (`:478-494`);
    - the last free passive slots are kept for pending catalysts for 3 character levels (`:512-522`).
  - A full or level-capped build gets "sink" cards instead: +5 to an attribute, or +1 to a tree up to 3 picks
    (`:460-470`).
  - An offer of nothing but attribute cards doesn't pause: it banks 5 stat points (`upgrades.ts:531-539`,
    `Game.ts:2697-2701`). AUTO STATS can spend them (`upgrades.ts:615-631`).
  - When everything is banished, the offer is a potion or 25 gold (`:376`).
- **[code]** **The first card at 0:00** (`upgrades.ts:398-429`) is one tier-1 skill per tree. A fresh Hell run whose
  first pick is fire gets a second first pick (`:444-457`, `Game.ts:2711`). Until a skill is picked the hero swings D2's
  basic Attack (`attack.ts`).
- **[code]** **Slots** are 6 skills and 6 passives (`config.ts:10-11`), plus 2 of each per difficulty: 8/8 on Nightmare
  and 10/10 on Hell (`config.ts:16`, `upgrades.ts:232-240`).
- **[code]** **Readability.** Each card shows:
  - a subtitle ("New skill 4/6", "Level 3 to 4") (`upgrades.ts:836-844`);
  - its synergy line (`:873-893`);
  - its evolution progress, with each need red until met (`:1089-1111`);
  - a "why" line when only sinks are on offer, such as "Build complete" or "Nova: next level at character level 16"
    (`:935-1008`).

  A catalyst badge sits on each held skill's slot (`d2hud.ts:1494-1499`). All of this is described in
  docs/design/2026-10-15-readable-progression.md, and that doc matches the code.

**Reroll, Skip and Banish**
- **[code]** Each run starts with 2 of each (`upgrades.ts:257-259`).
  - Charsi sells up to 3 more ranks of each (`meta.ts:159-188`, applied at `Game.ts:1706`).
  - A banish removes that card for the rest of the run and rerolls the offer (`Game.ts:2726-2731`).
  - Neither level-ups nor chests ever offer a banished card (`upgrades.ts:381-383`).
- **[code]** Keys: R rerolls, X skips, B banishes; on a pad, X, Y and RB (README:27, 29).
- Gap: a kept hero's runs never get Charsi's extra Reroll, Skip and Banish. That is HOR-1015 in
  docs/audits/2026-10-19-progression.md.

**A fourth card or "luck"**
- **Missing.** No luck stat exists and no path gives more than 3 cards. "of Luck" in `items.ts:2081` is an ordinary
  Magic Find affix.

**Evolutions**
- **[code]** A base skill's `evolution: { passive, into }` names its catalyst passive. The **next chest** evolves the first
  ready skill instead of giving levels (`upgrades.ts:703-714`). Ready means all three of:
  - the base skill is at its max level;
  - the catalyst passive is held;
  - the character has reached the higher of the evolution's and the catalyst's required level (`:1044-1054`).
- **[code]** The catalyst is kept, not used up; the evolution replaces the base in its slot (`ready.id = into`,
  `upgrades.ts:712`).
- **[code]** Chains exist, such as Teeth → Bone Spear → Bone Spirit (`upgrades.ts:1296-1301`).
- **[code]** A `keeps: true` evolution carries what the base did: Raven's pack, the curses, the wereforms. Other bases can
  be learned again at level 1 next to their evolution (`upgrades.ts:1290-1293`).
- **[code]** **Evolution edges per class**, counted from the `evolution: {…}` entries in `classes/<class>.ts`:

  | Class | Evolutions |
  |---|---|
  | Amazon | 10 |
  | Assassin | 14 |
  | Necromancer | 11 |
  | Barbarian | 7 |
  | Paladin | 5 |
  | Sorceress | 10 |
  | Druid | 15 |
  | **Total** | **72** |

  Catalysts are D2-flavoured passives, including the shared ones (FCR, FRW, Vitality, Replenish). Examples from
  `sorceress.ts`: Fire Bolt + Warmth → Fire Ball, then Fire Ball + Enchant → Meteor.
- **[code]** **Any chest evolves**: a champion pack's, a super unique's or an act boss's, in any act.
  - There is no Act II gate and no boss-only rule (`upgrades.ts:703-714`, `combat.ts:677`).
  - **[doc only]** The pacing review's decision 12 says otherwise: "Evolutions from boss chests, from Act II on" (HOR-426).
    HOR-426 appears nowhere in `src/`, `tools/` or `tests/`.

**Is the recipe list discoverable?**
- **[code]** Partly. There is no separate recipe screen or codex. Instead:
  - The **skill tree panel** shows every evolution, placed under its base skill (`d2hud.ts:1999-2014`). It opens with T
    or the level-up's "Skill Tree" tab (`d2hud.ts:282`, `:1138-1139`).
  - An unheld evolution's hover reads "Evolves from X with Y" (`d2hud.ts:1799-1806`).
  - Cards and the HUD show progress: "Evolves into Lightning Sentry: max 4/8, Faster Cast Rate, from level 24" and
    "Ready: a chest evolves it into …".
  - Gap: the tree opens **only in a run** (`Game.ts:664`, `:692` check `state === 'playing'`). It can't be read in camp
    to plan a build; HOR-1276 is open for that (docs/cloud-sessions/2026-10-20-pm.md §6).
  - Gap: no list of evolutions already achieved survives across runs.

**Synergies and unions**
- **[code]** **D2 synergies**: skills.txt's own figures, scaled by `SYNERGY_SCALE = 0.5` (`classes/kit.ts:154-169`).
  - Read through `synergiesOf` (`skills.ts:131`).
  - 77 `synergies:` blocks across the class files.
  - Shown on cards ("+7% damage per level of Fire Bolt") and in the tree's hovers (`upgrades.ts:873-905`).
- **Missing: unions.** There is no "two skills fuse into one" mechanic; every evolution is base + passive.

**A kept hero's re-draft**
- **[code]** Akara resets a kept hero's build: once free per start, then 1,000 gold (`meta.ts:721-760`). The picks come
  back as bundled cards over about 27 screens (`upgrades.ts:1319-1409`).

---

## 2. Chests and reward moments

**Where chests come from** (`combat.ts:674-677`)
- **[code]** A champion pack drops one chest when its last member falls. The act schedules a pack every 90 s
  (`acts/index.ts:19`, `:27-32`).
- **[code]** A named super unique (rank `boss`) drops one. Random uniques and the extra elite packs (HOR-455) drop none
  (`combat.ts:110-121`).
- **[code]** An act boss drops D2's gold-bound "sparkly" chest (`pickups.ts:108-114`).

**What a chest holds** (`upgrades.ts:686-743`)
- **[code]** First, the evolution of a ready skill.
- **[code]** Otherwise level-ups:
  - an act boss's chest gives 1, 3 or 5: 3% chance of 5, 12% of 3 (`:693-694`);
  - a field chest gives 1 level-up with chance [1, 1, 0.25, 0, 0] by act (`:686`), else one sink pick; attribute picks
    bank as 5 stat points (`:726-729`).
- **[code]** Always 25-50 gold × Gold Find (`:739-741`).
- **[code]** Chests are lit, sorted with the units, named "Chest" over them, and open when walked onto, clicked or blinked
  over (`pickups.ts:47-51`, `:81-104`, `:425-483`). The player feedback doc's claim 5 has been fixed.
- **[doc only]** The pacing review's decision 11 wants act-boss chests to give D2's quest rewards: Den of Evil's skill
  point, Lam Esen's 5 stat points, Izual's 2 points, Anya's resistances (HOR-460). The code still hands out 1/3/5
  level-ups. The progression audit lists HOR-460 as Backlog.

**Opening spectacle**
- **[code]** Essentially none. `Game.openChest` → `hud.chestToast` (`Game.ts:2763-2765`, `hud.ts:525-530`):
  - a column of small notice lines for 4 s;
  - the run doesn't pause;
  - an evolution's line is gold ("X evolved into Y!", `upgrades.ts:711`).
- **Missing**: VS's spinning-chest reveal, a pause, a fanfare, coin bursts, a gamble on how many items.

**Jackpot moments**
- **[code]** Partial:
  - the act boss's 3% roll for 5 level-ups;
  - a unique drop plays D2's `item.unique` sound (`audio.ts:515-521`) and gets a gold-tan floor label
    (`pickups.ts:54`); there's no beam or flash;
  - Charsi's gamble: unique 1/2000, rare 1/10 (`items.ts:4521-4524`).
- **[code]** The act-end clear: when the act boss dies, the whole field falls in a wave out from his body over about 2 s,
  each monster leaving its experience gem (`stage.ts:188-221`, `combat.ts:635-639`). Its gems and gold then fly to the
  hero (`pickups.ts:660-662`). It is the game's most "screen-clear jackpot" moment.

**Gold**
- **[code]** Sources:
  - the horde: 2% chance of 1-3 (`combat.ts:699-700`);
  - a super unique: 50; an act boss: 200 (`combat.ts:679`, `:691`);
  - chests: 25-50; barrels and urns: 5-15 (`pickups.ts:416-422`);
  - D2's four pile sizes (`pickups.ts:62`), bigger on Nightmare and Hell (`pickups.ts:77`).
- **[code]** The HUD shows the run's gold. At the run's end it counts down into the bank with D2's gold sound, and Charsi's
  box counts up "+N" (`goldDeposit.ts:1-16`).

**Shrines** (`shrines.ts`): 9 kinds (`:29`)
- **[code]** The first comes 20 s into each act, then one every 55-80 s, at most 2 up at once, placed just off-screen
  ahead of the hero (`:32-34`, `:140-195`). The kind is weighted by shrines.txt rarity (`:198-204`).
- **[code]** What each does (`:233-264`):

  | Shrine | Effect |
  |---|---|
  | Refill | full life |
  | Armor | +40 Damage Reduced, timed |
  | Combat | +200% damage, timed |
  | Skill | +1 to all skills, timed |
  | Experience | +XP%, timed |
  | Gem | a gem worth 20 + 40 × act |
  | Fire | a ring of 16 fireballs: a partial screen-clear |
  | Exploding | 5-10 potion blasts |
  | Monster | spawns a champion pack of 4 |

- **[code]** The timed ones last a third of D2's time, one at a time, with D2's overlay over the head and a countdown
  (`:41`, `:267-313`).

**Potions and the belt**
- **[code]** Barrels and urns drop healing potions, rejuvenations and Scrolls of Telekinesis (`pickups.ts:416-422`).
- **[code]** At full life a potion goes into D2's 4-column belt (`belt.ts:1-5`, `pickups.ts:619-623`), drunk with 1-4 or
  the D-pad.

**Vacuum and magnet**
- **[code]** The **Scroll of Telekinesis** pulls every gem on the floor (`pickups.ts:634-636`, `:651-653`).
- **[code]** The act's end pulls gems and gold (`:660-662`).
- **[code]** Pickup radius is `player.pickupRadius` (`:484`); Telekinesis is also a shared passive.

**Screen-clear items**
- **Missing** as a pickup. The nearest things are the Fire and Exploding shrines and the act-end wave. There's no
  Rosary or Nduja equivalent.

**Mid-run shop**
- **[code]** The act's blacksmith (Charsi, Fara, Hratli, Halbu) stands by the portal after each act boss. Her window
  sells, buys, gambles and opens the stash, and the run holds while it's open (`smith.ts:1-14`, README:77).

---

## 3. Meta-progression

**Charsi's permanent ranks** (`meta.ts:59-199`): 12 wares

| Ware | Ranks | Cost (base) | Effect |
|---|---|---|---|
| Strength, Dexterity, Vitality, Energy | 10 each | 100 | +5 starting points per rank |
| Gold Find | 10 | 100 | +10% per rank |
| Magic Find | 10 | 150 | +10% per rank |
| Damage Reduced | 5 | 250 | 2% per rank |
| Replenish Life | 5 | 150 | +0.5/s per rank |
| Reroll | 3 | 300 | +1 per run |
| Skip | 3 | 200 | +1 per run |
| Banish | 3 | 300 | +1 per run |
| Resurrect | 2 | 1000 | come back at half life once more |

- **[code]** Cost is `base × (rank+1)^1.5` (`meta.ts:236-237`).
- **[code]** **Endless ranks** past each attribute, Gold Find, Magic Find, Damage Reduced and Replenish ware, up to 999 extra,
  each worth 0.2/√k (`meta.ts:246-298`).
- **[code]** **Imbue**: a white base made rare, repeatable at a rising price (`meta.ts:475-530`).
- **[code]** Her stock is 6 items (2 rare), new after each of the class's runs (`:313-357`).
- **[code]** Her **gamble** has 12 bases (`:407-470`), priced by the best-reached monster level; a tier run raises it
  (`terror.ts:339`).
- **[code]** **Buy back** covers items sold until the seller's next run (`:536-614`).
- docs/balance/2026-10-16-endless-ranks.md describes the endless ranks and Imbue as the code has them.

**What the gold economy buys**
- **[code]** Charsi's ranks, endless ranks, Imbue, stock, gamble and buy back.
- **[code]** Akara's re-draft: 1,000 gold after the free one (`meta.ts:721`).
- That's all. The town has nothing to build or upgrade (section 8).

**Unlocks**
- **[code]** **Classes**: all 7 are playable from the start (`classes/kits.ts`, `classes/index.ts:26-34`). The `.locked` card
  in `classSelect.ts:76` applies only to a class with no kit.
- **[code]** **Skills**: none are locked by meta. Every skill opens at D2's required level within a run.
- **[code]** **Difficulties**: per class. Baal opens Nightmare, then Hell (`meta.ts:1454-1467`). Hell's Baal opens Terror
  tier 1 (`terror.ts:172-176`).
- **[code]** **Stages**: none locked. Normal, Nightmare and Hell runs always start in Act I (`waypointStarts.ts:1-8`).
  The Cow Level needs Wirt's Leg (section 4).
- **[code]** **Kept heroes**: as Baal falls, the hero is kept to start the next difficulty, with a Terror slot from Hell
  (`meta.ts:703-776`, `Save.snapshots` at `:908`).

**Achievements, quests and challenges**
- **Missing.** No achievement, quest, challenge or milestone system exists anywhere in `src/`.
  - The only "achievements" in the repo are other games' Steam rates, cited in docs/design/2026-10-17-pacing-research/.
  - VS's achievement-driven unlocks are described in `vs.md:225`, `:322`, `:685`, but nothing here is gated by one.

**Collection, bestiary and item log**
- **Missing.**
  - `bestiary.ts` is monster data, not a screen.
  - `gallery.ts` is a dev-only animation viewer (`?gallery`, `gallery.ts:1-6`).
  - The Save has no record of uniques found, items seen, monsters killed or evolutions made (`meta.ts:821-947`).
  - The code has 368 unique `u(…)` entries, but nothing shows the player which they have found.

**Stats tracking**
- **[code]** **Kills**: per run only (`world.kills`, `combat.ts:659`). Shown in the HUD (`hud.ts:375`) and on the death and
  victory screens. They persist only inside a saved run (`resume.ts:95`); there's no lifetime total.
- **[code]** **Best times**: one per **difficulty, account-wide, not per class** (`meta.ts:849-850`, `Save.bestTimes`).
  - Continued runs keep theirs apart (`continuedBest`, `meta.ts:887`).
  - The best time is the longest run, which Charsi's stock and gamble also go by.
- **[code]** **Per class**:
  - the hardest difficulty opened (`unlocked`, `meta.ts:852`);
  - the hardest Baal slain (`baalSlain`, `:882`);
  - the best Terror tier, its score (`terror.ts:169`).

**Per-class completion**
- **[code, undocumented]** D2's **titles** (`titles.ts:1-20`, HOR-687): Slayer, Champion, Patriarch or Matriarch, by the
  hardest Baal slain.
  - Shown at the campfire and over each kept hero round the camp's bonfire, with her level (`campHeroes.ts:3`, `:44`).
  - That, the best tier and the difficulty open are the whole per-class completion record. There's no checklist.

**Save portability**
- **[code]** Save codes export and import (`meta.ts:1730-1760`, `saveTransfer.ts`).

---

## 4. Discovery and secrets

**The cow level**
- **[code]** Griswold (Act I, about 4:45) drops **Wirt's Leg** as an inventory item that persists between runs
  (`cowLevel.ts:1-17`, `items.ts` `wirtsLeg`). Charsi refuses to buy it (`character.ts:656`).
- **[code]** A hero carrying the leg when Griswold falls gets D2's red portal there. The leg is used up, and the portal
  leads to the **Moo Moo Farm**: 180 s (`acts/cows.ts:38`), Hell Bovines, then the Cow King. Its portal leads back.
- **[code]** In the Terror tiers the leg turns an offer into the **Cow tier**; otherwise 1 offer in 12 is one
  (`terror.ts:119`, `:153-161`). It gets "trippier" in three 2-minute steps of hue, music and colour cycling
  (`cowTier.ts:9-15`).
- **[doc stale]** README:45 says the Cow tier's herd "turns Extra Fast" and "doubles". `cowTier.ts:13-15` says HOR-872
  took both out; only the look and the sound change. The progression audit noted this too.
- Known friction: a leg can't be discarded, and stashed legs pile up (HOR-1271, cloud-sessions doc §6).

**Other secrets and Easter eggs**
- **Missing.** Nothing else is hidden in code: no hidden levels, secret characters, hidden items, Uber keys or Tristram
  trip.
- The Paladin's evolutions borrow runeword and unique names (Passion, Exile, Zakarum's Hand; `classes/paladin.ts:21-22`).
  That's flavour, not a secret.

**Horadric Cube**
- **Missing.** `cowLevel.ts:4-10` says so: "with no town and no cube", the leg + tome transmute is done without it.

**Sets**
- **Missing.** `ItemRarity` has no `set` (`items.ts:43`).
- The gamble rolls a set chance of 1/1000 and turns it into magic: "HOR-174 brings set items … Until then no base has
  one" (`items.ts:4569-4571`).
- README:50's "set 1 in 1000 once sets are in, magic until then" matches the code.

**Runewords, sockets, gems, jewels and charms**
- **Missing.** Nothing in `src/`; "sockets" hits only the UI button frames in `d2screens.ts`.
- Deferred by the user: pacing review "Not doing" (`docs/design/2026-10-17-pacing-review.md:470-471`), and the
  progression audit's "Not findings" ("Sets, runewords, mercenaries and Uber Diablo are deferred").

---

## 5. Run variety

**The structure**
- **[code]** One fixed sequence: **5 acts × 6 minutes of waves** (`acts/index.ts:13`, `:22`), then the act boss.
  - Each act is a list of phases, one D2 area each, about a minute long, with that area's monster roster.
  - Events are scripted to the second: super uniques, rings, swarms and one quest unique.
  - A champion pack with a chest comes every 90 s.
- **[code]** Events per act, counted from `acts/act1-5.ts`:

  | Act | Super uniques | Rings | Swarms | Quest uniques | Notes |
  |---|---|---|---|---|---|
  | I | 9 | 2 | 1 | 1 (Blood Raven) | Corpsefire through the Smith; boss Andariel |
  | II | 10 | 4 | 1 | | boss Duriel |
  | III | 11 | 4 | 1 | | includes the Council; boss Mephisto |
  | IV | 4 | 5 | 1 | 1 (Izual) | the three Chaos Sanctuary seal bosses lull the field (`act4.ts:77-83`); boss Diablo |
  | V | 19 | 3 | 1 | | includes the Ancients and Baal's Throne waves (`wave: true`); boss Baal |

- **[code]** Acts differ in:
  - their monster rosters and AI behaviours: leapers, maggots, priests that heal, Oblivion Knights, Bone Prison and so on
    (`enemies.ts`, README "How to build an act");
  - their ambience and music;
  - their lighting: outdoor acts by day, dark acts (`lighting.ts:45`).
- **[code]** Bosses meet the hero's level. A boss that's still up after its grace starts its "doom": Amplify Damage,
  doubling every 10 s, and its life ebbing away (`stage.ts:77-90`). Grace and end are 90/170 s on Normal, 95/180 on
  Nightmare and 100/190 on Hell (`difficulty.ts:253-288`).
  - **[doc stale]** README:77 says "after a minute … falls at 2:20". The code's Normal numbers are 1:30 and 2:50.

**Randomness within a run**
- **[code]** Which phase monsters spawn and where.
- **[code]** Elite packs: D2's rate of champion and unique packs, random uniques with D2 names and mods, auras
  (`elitePacks.ts`, `randomUniques.ts`, `monsterAuras.ts`).
- **[code]** Shrine kinds, drops, and the first card per tree.
- **[code, undocumented]** **The terrain is the same every run.** Each area's scenery and preset rooms come from a hash
  seeded by the area set's name alone (`scenery.ts:327-333`, `:745-763`; `presets.ts:1-9`). The layout per area never
  changes; only the hero's path through it does.

**Route, map or act choice**
- **Missing for Normal, Nightmare and Hell.** Every new run starts in Act I (`waypointStarts.ts:1-8`). Branches, a map
  and stage select don't exist.
- **[code]** The only choice is in the **Terror tiers**: 3 offers, each a different act with its own affixes
  (`terror.ts:124-140`).

**The Terror tiers** (`terror.ts`, `terrorAffixes.ts`)
- **[code]** Tier N sets every area to monster level 85 + N (`terror.ts:30`, `:50`), with no top (`MAX_TIER` is 9999).
- **[code]** Clearing a tier opens the next and re-rolls the offers (`:219-228`).
- **[code]** A death costs the offer, which is rolled anew, plus 10% of the kept hero's level experience; the best tier
  never falls (`:235-249`).
  - **[doc stale]** README:43's "what the hero gained in it" leaves out the 10% experience loss.
- **[code]** The affix pool has 20 entries (`terrorAffixes.ts:44-63`):
  - D2 monster mods: Extra Strong, Extra Fast, Cursed, the three Enchanteds, Mana Burn, Spectral Hit, Stone Skin,
    Multiple Shots;
  - Possessed Champions and More Elite Packs;
  - four auras;
  - two hero penalties: Healing -40% and No Potions in the Belt.
- **[code]** How many affixes: 1 at tiers 1-2, 2 at 3-4, 3 at 5-7, 4 at 8-11, 5 from 12 (`:78-80`).
- **[code]** Each affix pays +25% Magic Find, +10% experience, +25% gold, and more drops by D2's NoDrop
  (`:198-214`).
- docs/design/2026-10-17-terror-tiers.md isn't in this checkout. It lives on the `claude/hor-531-spec` branch (read
  through GitHub). It is a pre-build draft, and the code since differs from it in:
  - the cow herd (HOR-872);
  - the death penalty: the spec says "levels gained since the last cleared tier are lost", the code takes 10% XP;
  - the Hell snapshot.

**Difficulty modifiers**
- **[code]** Normal, Nightmare and Hell use D2's tables (`difficulty.ts`). D2's `/players` steps up within each act
  (HOR-453).
- **[doc only]** The pacing review's decision 17 wants **`/players` as an opt-in slider** at the campfire (HOR-463). It
  isn't in `src/`.
- **Missing.** Hardcore (`titles.ts:4` says "the game has no hardcore heroes"), VS-style toggles (Curse, Hyper,
  Inverse) and challenge stages.

**Daily or seeded runs**
- **Missing.** Seeds exist only for the balance harness and cosmetics (`terrorAffixes.ts:102`, `cosmeticRandom.ts`). A
  player can't enter a seed and no daily run exists.

---

## 6. Classes

- **[code]** **Seven**, all of D2's: Amazon, Assassin, Necromancer, Barbarian, Paladin, Sorceress, Druid
  (`classes/index.ts:26-34`). None is locked.
- **[code]** How each plays differently, from each class module's header:

  | Class | What sets it apart |
  |---|---|
  | Amazon | crits ("a gold glint") and pierce on every hit (`strikes.ts`); Valkyrie and Decoy companions; Dodge, Avoid and Evade sidesteps; javelin loadout swaps (`amazon.ts:1-14`) |
  | Assassin | traps as turrets, 5 at once; charge-up martial arts with release finishers; dual claws (`assassin.ts:1-14`) |
  | Necromancer | corpses as a resource (Corpse Explosion, Poison Explosion); curses on packs, several at once; skeletons and golems; Bone Prison (`necromancer.ts:1-14`) |
  | Barbarian | dual wield; masteries per weapon kind, with a card to swap one; war cries as timed buffs; Whirlwind and Leap move him (`barbarian.ts:1-14`) |
  | Paladin | 20 auras as passives with per-frame effects; Charge; Holy Shield (`paladin.ts:1-14`) |
  | Sorceress | Hydra turrets, armours that react to hits, Teleport away from crowds, freezes (`sorceress.ts:15-25`) |
  | Druid | wereforms (their caveat: no spells); a growing summon pack that keeps every beast; spirits as boons (`druid.ts:1-14`) |

- **[code]** Starting differences:
  - each class's starting weapon for Attack (`attack.ts`);
  - the Paladin's Blessed Hammer and the Barbarian's Double Swing are their first-card exceptions, open from level 1
    (`classes/reqLevels.ts` `FIRST_CARD_EXCEPTIONS`).
- **Partial: no VS-style rule-bending.** No class has a unique meta passive that grows per level, or a character-only
  weapon. Each class's identity is its D2 skill set. Every class shares Vitality, FCR, FRW, Replenish and Telekinesis
  (README "Adding a class").
- **Unlock conditions**: none (above).

---

## 7. Juice and feedback

**Hit feedback**
- **[code]** A hit-flash tint of 0.08 s on monsters (`combat.ts:23`, `:340`; `enemies.ts:818`) and on summons
  (`minions.ts:436`).
- **[code]** D2's monster **get-hit** animation on a hit of 1/8 of max life or more (`enemies.ts:744-747`).
- **[code]** The hero flinches (GH) on a big hit (`combat.ts:538-553`).
- **[code]** Weapon-class blow sounds (`blowSounds.ts:36-55`) and D2 blood; chill, freeze and poison tints.

**Damage numbers**
- **Missing.** Nothing draws floating numbers. `worldLabel` is used only for floor names, shrines, NPCs and the camp
  (`worldText.ts:1-2`; its callers are `pickups.ts:98`, `shrines.ts:185`, `smithView.ts:57`, `campView.ts`). It's a
  deliberate D2-faithful choice, but a genre gap.

**Screen shake and hit-stop**
- **Missing.** No camera shake, trauma or freeze-frame code exists.
- **[code]** Gamepad rumble on a hit taken and an act boss's death (`combat.ts:471`, `Game.ts:2139`).

**Kill counter**
- **[code]** "N kills" in the HUD (`hud.ts:375`; the D2 HUD at `d2hud.ts:294`), and on the death and victory screens.

**Gold and XP pickup feel**
- **[code]** Experience gems come in 9 tiers by worth, chipped up to perfect skull (`pickups.ts:56-60`), and merge
  (`MAX_GEMS`).
- **[code]** Gold uses D2's pile sizes (`:62`), with `pickup.<kind>` sounds (`:625`).
- **[code]** Gems magnetise inside the pickup radius and fly in (`:484-495`).
- **[code]** The end-of-run gold counts down and up (`goldDeposit.ts`).

**Level-up fanfare**
- **[code]** Minimal: `play('levelUp')` (`Game.ts:2682`), then the cards' pause. D2's level-up overlay isn't played, and
  there's no flash or burst. Worn gear that comes on gets a banner and its sound (`Game.ts:2677-2680`).

**Boss intros**
- **[code]** An **act title card** as each act begins: its numeral, name and zone; a Terror tier's tier and affixes too
  (`frontend/actCard.ts:1-14`).
- **[code]** A boss gets D2's boss sound, his taunt and his music (`audio.ts:535-554`), plus an "X approaches" banner.
- **[code]** The elite bar at the top shows his name, life, kind, enchantments and immunities (`monsterBar.ts`).
- **Missing**: a dedicated boss intro card or camera moment.

**The SKILL EFFECTS slider**
- **[code]** In VIDEO OPTIONS. It fades only the hero side's effects, down to 20% opacity; monsters' attacks, items,
  labels and the HUD stay full (`effectOpacity.ts:1-9`, `:41-43`).

**Readability**
- **[code]** What exists:
  - the SKILL EFFECTS slider;
  - a magic item's name shows only near the hero, and Alt (SHOW ITEMS) shows all (`pickups.ts:28-32`, `showItems.ts`);
  - chest names and lights;
  - the elite bar, with uniques in gold and champions in blue;
  - D2's light radius, 13 subtiles around the hero (`lighting.ts:10`).
- **Missing**: a hero outline, a highlight or ring under her, or a crowd-dimming option. The hero isn't made to stand out
  beyond D2's own light.

**Sound design hooks**
- **[code]** Rich and D2-sourced (`audio.ts`):
  - per-sound voice limits, crossfades;
  - per-area ambience, area music, boss music and taunts;
  - item drop sounds by base, the unique drop sound;
  - shrine sounds, NPC and smith voices, the level-up sound;
  - a master at -2 dB with a limiter (README:49).

---

## 8. The hub: the Rogue Encampment

- **[code]** It is **the default** between runs (`camp.ts:328-332`): the camp, unless `?campfire`, `?class=` or a browser
  under automation.
  - The campfire stays as a fallback without the camp's art (`Game.ts:894-912`).
  - Shipped in 20261020.2 (`public/changelog.json`, its first lines).
  - **[doc stale]** README:21 still says "On the `hub` branch (HOR-843, not released)".
  - **[doc stale]** README:22 and :50 describe the campfire-era flow: Charsi's upgrades in the campfire's INVENTORY, and
    leaving her shop going to the main menu. In the camp, the death screen's Esc goes to the camp (`Game.ts:4326-4330`).
- **[code]** What each NPC does (`camp.ts:29-46`, `Game.ts:1202-1206`):

  | NPC | Role |
  |---|---|
  | Charsi | store, permanent ranks, buy back |
  | Gheed | gamble |
  | Akara | resets a kept hero's build for a re-draft |
  | Kashya | "Mercenaries: Soon™" over her head (HOR-179, deferred) |
  | Warriv | greets the hero |
  | Stash chest | the stash |
  | Waypoint | the only way out: D2's panel of starts per act (`waypointStarts.ts`, `waypointPanel.ts`) |

- **[code]** The other classes' kept heroes stand round the bonfire. Clicking one swaps to play her (`campHeroes.ts`,
  `Game.ts` `swapHero`).
- **Missing.** Base building, town upgrades, anything unlocked in the town, NPC dialogue or quests: the camp is one
  fixed DS1 map (`camp.ts:1-4`).
  - The skill tree doesn't open in camp (HOR-1276).
  - There's no Deckard Cain or identify, and no quest giver.

---

## 9. Sessions and friction

**From opening the game to the first kill** (not measured anywhere)
- **[code]** The path:
  1. A first desktop visit goes to the **setup screen** first (`ownFiles/gate.ts:1-12`), to use your own Diablo II files
     or the hosted ones (`public/site.json` `{"hostedFiles": true}`).
  2. LoD's title: any key (`frontend/index.ts:130`).
  3. The main menu, and the developer's note once (`betaNote.ts`).
  4. PLAY leads to the camp.
  5. Walk to the waypoint or click it, then click Normal.
  6. The loading screen.
  7. The first card pauses at 0:00 (`upgrades.ts:398`). Attack swings even before it (`attack.ts`).
- The first minute is gentle by design (docs/balance/2026-10-17-first-minute.md, HOR-452).
- Friction: the hosted-files cut-off is planned (README "Your own files"). After it a player needs their own Diablo II
  files.

**Restart after death**
- **[code]** The death screen's PLAY AGAIN (Enter) starts a new run at once (`Game.ts:3251-3254`, `:3260-3279`).
  - Charsi's wares are on T; Esc goes to the camp or the main menu.
  - With a kept hero for that difficulty, PLAY AGAIN starts her.

**Speed-up**
- **Missing as an option.** `?speed=N` is a debug URL knob (`config.ts:50-58`), not gated to dev builds, but nowhere in
  the UI.

**Pause and resume**
- **[code]** Esc pauses.
- **[code, undocumented in README]** A hidden page auto-pauses, saves the hero as she stands, and banks the run's gold
  (`Game.ts:712-719`).
- **[code]** SAVE AND EXIT keeps the run. CONTINUE restarts its act with the hero's level, build, gear and belt
  (README:46, `resume.ts`). A checkpoint is written every 15 s when something changed.

**Run length**
- **[code]** 5 × 6 min of waves (`acts/index.ts:13`), plus each boss fight (doom ends at 170-190 s) and up to 90 s at each
  portal. That's about 33 minutes, the pacing review's figure. The Cow Level adds 180 s.

**The death screen** (`deathScreen.ts:29-52`, `Game.ts:2807-2847`)
- **[code]** It shows:
  - what killed her (`deathCause.ts`, HOR-963);
  - act, difficulty, time and level;
  - monsters slain and gold banked;
  - "New best time" or "Best time" only when the run is new or close;
  - the best tier on a tier run.
- **Missing**:
  - damage per skill, or a build recap;
  - DPS, or items found;
  - "next goal" or "unlocks progress" lines. The victory screen does say which difficulty opened (`Game.ts:2994-3005`).

---

## 10. Social and competition

- **Missing**: leaderboards, ladders, daily challenges, co-op or multiplayer, and sharing a run, a build or a screenshot.
  `server/` holds only the REPORT endpoint (`server/report.ts`).
- **[code]** What exists:
  - save codes, for moving progress between browsers (`saveTransfer.ts:144`, clipboard);
  - REPORT, which sends bugs and ideas to Linear with the run's context (README:47);
  - the main menu's DISCORD and WEBSITE stones (`frontend/screens.ts:244-330`).
- `docs/balance/ladder.md` and `skill-ladder.md` are internal **power ladders** for balance, not player leaderboards.

---

## 11. Endgame

- **[code]** The **Terror tiers** are the endless ladder past Hell (section 5). The class's score is its best tier, shown
  at the camp and campfire, on both end screens, and in save codes (`terror.ts:169`, `:430`).
- **[code]** Terror drops roll at the tier's level up to item level 99 (`terror.ts:84`, `combat.ts:684-685`). The unique
  boost in Hell and the tiers is HOR-1135 (`pickups.ts:192-195`).
- **[code]** Charsi's endless ranks and repeatable Imbue are gold sinks without end. Her gamble follows the best tier's
  level (`terror.ts:339`).
- **[code]** Akara's re-draft lets a kept hero rebuild (section 1).
- **Missing**:
  - Ubers and Diablo Clone (deferred; `d2.md` §7.2 researched them);
  - set and runeword chases;
  - a unique collection log;
  - seasons and ladder resets;
  - hardcore.

  So someone who has beaten Hell is left with exactly two things to do: climb the tiers and roll gear.

---

## Docs already written: what to build on, not repeat

- **docs/design/2026-10-17-pacing-review.md**, the plan (HOR-446).
  - Its verdict: the D2-plus-genre idea is good, but the hero outgrew the threat. Its fix: let the clock set the threat.
  - Its genre section (`:90-129`) and its fit table (`:141-167`) already map the genre's pillars onto D2's parts. Do
    not repeat them.
  - Tickets, phase by phase:
    - phase 0: HOR-447;
    - phase 1: HOR-448 to 452 and HOR-420;
    - phase 2: HOR-453 to 458;
    - the playtest: HOR-459;
    - phase 3: HOR-460 (quest rewards), HOR-426 (evolutions from Act II), HOR-461, HOR-472, with HOR-416 done;
    - phase 4: HOR-462 to 465 (HOR-463 is the `/players` slider);
    - phase 5: HOR-418, 419, 429, 430;
    - others: HOR-466 to 468, HOR-470.
  - HOR-460, HOR-426 and HOR-463 are **not in code**.
  - "Not doing" (`:454-471`): sets, runewords and mercenaries (deferred), and threat scaled to the hero everywhere.
- **docs/design/2026-10-17-pacing-research/** (`vs.md`, `genre.md`, `d2.md`): deep research on VS (62 sources), nine
  survivors-likes, and D2's pillars and levers.
  - The levers are ranked in `d2.md` §0.2; Uber finale and hardcore are costed in §1.9 and §7.2.
  - Achievement funnels and VS's achievement unlocks are in `vs.md`.
  - A new study should cite these rather than redo them.
- **docs/audits/2026-10-19-progression.md**: eight findings, the S1s being kept heroes silently dropped from the save.
  - Tickets: HOR-1017, 1003, 1005, 1011, 1008, 1015, 1016, 1018.
  - It confirms the level-up, evolution, chest, Charsi and Terror rules against D2.
  - Its "Not findings" list HOR-460 as Backlog, sets, runewords, mercenaries and Uber Diablo as deferred, and HOR-546
    (the ×clvl/mlvl experience rule).
  - HOR-1008 is fixed in code (`terror.ts:235`, now 0.1).
- **docs/audits/2026-10-19-ui.md**: eight findings, all Korean, pad, touch and overflow; none is about the genre's hooks.
  - Tickets: HOR-1069, 1076, 1077, 1078, 1079, 1080, 1081, 1082, plus HOR-1025 (the run summary at the top right).
  - It covers the HUD, menus, level-up and death screens at every size.
- **docs/balance/2026-10-16-player-feedback.md**: seven player claims checked. Its fixes:
  - +skills now reach passives (`upgrades.ts` `syncPassives`, HOR-386);
  - chests are lit and sparkly (HOR-388);
  - attribute-only level-ups bank (HOR-389);
  - evolutions grow with +skills (HOR-387).

  It shows players care about evolutions out-damaging, or failing to out-damage, their bases, and about reward
  visibility.
- **docs/design/2026-10-15-readable-progression.md** (HOR-352, then HOR-354 and HOR-355): slot rows, card subtitles,
  the "why" line, catalyst badges. The code matches it. It's the readability baseline for the level-up.
- **docs/cloud-sessions/2026-10-20-pm.md**: seven parallel prompts for build 20261020.2's follow-ups. None touches the
  genre's hooks:
  - D2 melee rules (HOR-1259);
  - aura elements (HOR-1029, HOR-1138);
  - an FCR cap of 200% (HOR-1272, HOR-1151);
  - monster bursts (HOR-1241, 1164, 1004, 1242);
  - small bugs: HOR-1205, HOR-1276 (no skill tree in camp), HOR-1271 (Wirt's Leg can't be dropped), HOR-1182, HOR-1248,
    HOR-1285, HOR-1217;
  - robustness (HOR-1250 to 1255).
- **Also relevant**:
  - The Terror-tiers spec (HOR-531), on branch `claude/hor-531-spec`: PoE-style tiers with three offers, affixes that
    pay, the Cow tier. Built as HOR-558, 548, 549, 547, 551; HOR-836 is its measurement.
  - docs/balance/2026-10-18-terror-first-look.md: first Terror numbers, not tuned.
  - docs/balance/2026-10-16-endless-ranks.md: HOR-380.
  - docs/balance/2026-10-17-first-minute.md: HOR-452.
  - docs/balance/2026-10-17-players.md: HOR-453.

**Ticket numbers for the genre's features**

| Feature | Ticket | State |
|---|---|---|
| Mercenaries | **HOR-179** | deferred; "Soon™" at Kashya (`camp.ts:45-46`) |
| Sets | **HOR-174** | not built (`items.ts:4569`) |
| Runewords, Uber Diablo | none | named as deferred in the pacing review and the audit |
| D2 quest rewards from act bosses | **HOR-460** | Backlog |
| Evolutions only from Act II boss chests | **HOR-426** | not built |
| `/players` opt-in slider | **HOR-463** | not built |
| Experience ×clvl/mlvl | HOR-546 | Backlog |
| Terror measurement | HOR-836 | |
| Achievements, collection or bestiary, co-op, leaderboards, daily or seeded runs | none | no ticket number in any doc |

---

## Where the docs and the code disagree

1. README:21 says the camp is on the unreleased `hub` branch. It's the default (`camp.ts:328-332`) and shipped in
   20261020.2.
2. README:22 and :50 describe the campfire flow. With the camp, Charsi's upgrades are hers in camp, and Esc after a run
   goes to the camp (`Game.ts:4326-4330`).
3. README:45 says the Cow tier herd turns Extra Fast and doubles. HOR-872 removed both (`cowTier.ts:13-15`).
4. README:77 has the boss doom at "after a minute … falls at 2:20". Normal's is 90 s grace, falling by 170 s
   (`difficulty.ts:253-254`).
5. README:43 describes a Terror death's cost without the 10% experience loss (`terror.ts:235-245`).
6. Pacing review decisions 11, 12 and 17 (quest-reward chests, evolutions from Act II boss chests only, the `/players`
   slider) are planned but not in code. Any chest evolves, in any act (`upgrades.ts:703-714`).
7. The Terror spec (branch) differs from the code in the cow herd, the death penalty and the hero snapshot.
8. The code does these, and README doesn't mention them:
   - D2 titles per class (`titles.ts`, HOR-687);
   - the death cause on the death screen (`deathCause.ts`, HOR-963/964);
   - auto-pause on a hidden page (`Game.ts:712-719`);
   - SHOW ITEMS / Alt (HOR-726);
   - terrain that's identical every run (`scenery.ts:327-333`).
