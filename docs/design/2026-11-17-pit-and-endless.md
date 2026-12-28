# The Pit and Endless (design draft, 17 Nov)

Two modes for the endgame, drafted together: Terror becomes a pushing endgame with no loot before the boss, in the spirit of Diablo IV's Pit (HOR-8179), and a new Endless mode takes the farming, with run-only levels and boons (HOR-8155). With Tools of the Trade, the crafting mode (HOR-8111, [its design](2026-11-16-tools-of-the-trade.md)), each has one job: **push, farm, craft**.

The owner, 17 Nov:

- "convert current TZ into something more like the The Pitt in Diablo 4. No loot or loot only after boss. A true pushing endgame. Somehow true to D2."
- "an Endless game for farming with growing difficulty until death (or else because we need an exit for HC) with Survivors mechanics. Players get extra levels only relevant to that current run: +%type damage, +% cast speed, get skills from other classes, get passives from other classes, with ideas from Hades boons, rarity on the cards, offer 3 pick 1. fixed rerolls per run, expanded in charsi meta ranks."
- And: "beta stability is always priority". Nothing here is built before the owner's yes, and not while the online beta still has open refusals.

This is a draft for the owner's review. Each section says what is proposed. The [open questions](#open-questions-for-the-owner) at the end carry the lead's pick for each, and the owner's answers.

## Decided (the owner, 17 Nov evening)

"all your picks but read my comments". The lead's picks stand for questions 1-3, 5, 7-9 and 11-13, with three changes and one rule over all of it:

- **Endless is named The Siege** (the owner, 17 Nov: "endless is not a good name"; "The Siege and The Infernal Siege"): D2's Act V quest Siege on Harrogath, Baal's armies in waves without end. The design's "Endless" below means The Siege.
- **The Infernal Siege, a deeper start, earned** (the owner): surviving 25 minutes of The Siege (alive at 25:00, or leaving by a blue portal past it) opens a second waypoint row, The Infernal Siege, which starts at Terror 100 with no boons yet. One board for both: the deepest tier reached. At every same minute The Infernal Siege is harder and pays better (the owner): it runs The Siege's curve from where that curve stands at Terror 100 (about minute 14 of the example curve: T280 at its minute 10 against The Siege's T50), starts with no boons, and its drops carry an Infernal bonus on top of the tier's pay (item quality and key chances, as D2's Hell pays over Nightmare's at the same level; measured with the harness).
- **The tier in the top right corner** (the owner: "visible and growing"): "Terror 87" with "88 in 0:42" under it where Terror's rows stand today; each rise flashes in D2's gold, a fast act's jump as "+6 tiers". The run's clock stays where the HUD's clock is.
- **The pace (proposed, to measure): a floor curve plus a fast act's jump.** The clock sets the tier on a curve that speeds up, anchored on the walls HOR-8136 part 3 measured on the harder tiers (docs/balance/2026-11-17-terror-d2a-bosses.md: a mid hero's wall about T150-200, a strong one's about T700, temper2 past T700). For example T20 at 5 min, T60 at 10, T150 at 15, T300 at 20, T500 at 25, T700 at 30, T1000 at 35: a mid hero meets their wall about 15-17 minutes in, a strong one about 30; past the walls the tail only ends the run (the owner: "T900 is perhaps now surreal"). An act cleared under 2:30 moves the clock 2 minutes on, under 1:30 four. The curve is measured with the same harness and heroes as part 3.
- **The three modes ship together, designed to complement each other.** The owner: "endless is not defined. so keys is something that should be thought with all 3 new modes. meaning all 3 new mods need to be released at once. and should be thought to complement eachohter." Terror (the push), Endless (the farm) and Tools of the Trade (the craft, HOR-8111) are one release. What each pays and what each needs (keys, essences, gold, the crafting currency) is designed across the three before any is built.
- **The keys stay in Terror, and come in Endless too** (question 6): "i'd say keep and also endless." Their exact place in each mode is part of the three-mode design above.
- **The treasure thief moves to Endless** (question 4): "move goblin to endless." In a Terror tier the champion packs' chests give potions only: "chest give potions yes."
- **The economy's numbers** ([the measure](../balance/2026-11-17-endgame-economy.md#for-the-owner), 17 Nov night). The Pit's chest pays **a quarter of the clear's gold** (the owner: "Yes, a quarter"; the whole would make the Pit pay gold as fast as The Siege). The lead's other picks there stand: the Pit's key holders at half today's chance (The Siege is the keys' farm); Larzuk's Essence stays on the Pit's boss, Tools of the Trade paying its own; The Siege's curve is the measure's fit (T20 at 4 min, T60 at 8, T150 at 12, T300 at 16, T500 at 20, T800 at 24, T1300 at 28, T2000 at 32), in place of the example under the pace; the gate falls (the field at its cap for 60 s in a row ends a Siege run alive); Tools of the Trade's costs 1/2/3 a tier step and its drop rates, measured again once it plays.
- **The Pit's two open calls** (the owner, 18 Nov: "OK" to the lead's picks): a Pit elite chest still evolves a ready skill, potions otherwise, so builds don't stall until the boss's chest; and players mid-run when the endgame ships are warned first with the update notice, so no tier loot is refused by surprise.
- **The numbers measured in The Siege itself** ([the measure](../balance/2026-11-18-endgame-measured.md), 18 Nov, the same live heroes; no rule changed). The fast act's jump is +2 minutes under 1:55 and +1 under 2:05, in place of the example under the pace (+4 under 1:30, +2 under 2:30): an act can't be cleared much under 1:51, so the example jumped every hero's early acts and put the walls 4-10 minutes before the fit. Kept as measured: the treasure thief behind one door in four, The Infernal Siege's keys ×1.5, the run levels' bar (200 kills, 16% more each) and the boons' colour weights; the damage boons need no ceiling yet. The Pit's chest pays as the economy planned. Found: the gate falls only after 60 s with no kill (HOR-8245), and the keys' bonuses stop counting where the chance reaches 1 (HOR-8246).
- **An Endless run starts at Terror 1** (question 10): "start at 1." Every run climbs from the start, so the curve (question 13) must make the early minutes quick for a strong hero.

## In short

- **Terror stays the ladder, and becomes a push.** The same tiers, waves, 10-minute limit, +1/+2/+3 jumps and boards. Monsters drop nothing during the tier: no items and no gold. The reward comes at the end, from the boss: a chest of D2's treasure classes and Burning Essences, sized by the tier. Magic Find counts only there.
- **The push's reward feeds the push.** Burning Essences pay Charsi's Forge, so tempering is to the Pit what masterworking is to Diablo IV's. Deeper tiers pay more essences, and essences make the hero go deeper.
- **Endless takes the farming.** One long run whose difficulty grows until death. Loot, gold and experience drop all run, as in a Hell run. The hero earns run-only levels, each a pick of 3 boons with D2's item colours as their rarity: +% damage of a type, +% cast speed, another class's skill (D2's oskills) or passive.
- **An exit for everyone.** Each act boss in Endless opens a portal: leave with everything, or go on. A death ends the run; in Softcore the loot carried stays, in Hardcore the hero dies for good.
- **What moves:** the treasure thief, the Cow tier and the stray essence move from Terror to Endless. The Countess's, Summoner's and Nihlathak's keys stay in Terror and drop in Endless too (decided). Act bosses' drops (essences, organs, the Torch, Annihilus) stay as the push's end rewards.
- **One release with crafting.** Push, farm and craft ship together, each paying for the others (decided).
- **Online gets simpler in Terror and harder in Endless.** A Terror tier's loot is one seeded chest at its end, easy to check. An Endless run can be long, and today's replay box can't prove a run past about 1.5 hours (HOR-8168). Endless needs that fixed first, or a length the box can prove.

## What the game has today

Terror today is a push and a farm at once ([progression.md](../reference/progression.md#the-terror-tiers)):

- **The push:** a tier opens on a clear, +2 under 5:00 and +3 under 3:30; a death costs the tier; the best tier is the class's score on the boards; every boss must fall within 10:00.
- **The farm:** loot falls all tier at Hell's chances grown +2% a tier, Magic Find +3% a tier to 40 then +1% a tier, gold +3% then +1%, and REPLAY TERROR N replays a cleared tier in one press. Its keys, organs, essences, the Diablo Clone's Annihilus and the Cow tier all live there.
- **The clock binds at the top:** the waves take 108 s of every clear, so the strongest clear every tier in about 2:00-2:30, and +3 is near universal. Bosses fall in 1-9 s ([the pace record](../balance/2026-11-17-terror-pace.md)). Part 3 of HOR-8136 (on a branch, not merged) adds monsters past T100 and harder bosses.
- **What already fits the Pit:** the Pandemonium levels and Uber Tristram pay only from their bosses (the organs, the Torch); a tier's boss always drops Burning Essences ([items.md](../reference/items.md)), more every 50 tiers; a clear's gold has a fixed size by tier (`src/leaderboard/find.ts` `clearGold`).

## What the genre does

- **Diablo IV's Pit:** a timed push. Kill to fill a bar, the guardian, then the reward at the end. Monsters drop nothing. Clearing fast upgrades the next tier by more. The reward is mostly masterworking materials, the gear-upgrade currency, so the push feeds itself. Pit depth is the season's measure.
- **Diablo III's Greater Rifts:** the same shape. No loot from monsters, the guardian, then a gem upgrade and a loot shower at the end; the time decides the upgrade. Players farmed normal rifts for gear and pushed Greater Rifts for depth. This split is the model here: Endless is the normal rift, Terror the Greater Rift.
- **Survivors games (Vampire Survivors, Brotato, Megabonk):** a run's power is its own: level-ups offer 3, pick 1, with rerolls, skips and banishes from meta progress. The run ends at death or a set time.
- **Hades' boons:** each god's boon comes in rarities (Common, Rare, Epic, Heroic), the same boon with a bigger number; Duo boons need two gods. The deck is the build.
- **Risk of Rain:** difficulty climbs with time, not with progress, so a slow run gets harder anyway. That fits "growing difficulty until death".
- **Path of Exile's Simulacrum and Delirium:** waves that keep coming, harder each one, a reward that grows, and a choice to leave.

## The split

| | Terror (the push) | Endless (the farm) | Tools of the Trade (the craft) |
|---|---|---|---|
| Goal | depth on the boards | items, gold, experience, keys | one truly unique item |
| Loot during the run | none | all run, Magic Find counts | very rare; essences |
| Reward | the boss's chest at the end | what's picked up, kept on an exit (and on a Softcore death) | the item, kept on a leave |
| Difficulty | the tier, chosen by the climb | climbs with time | climbs each wave |
| Run-only power | none | levels and boons | none (handicaps instead) |
| Board | best tier, clear time | time survived, depth reached | none |
| Unlocks | Hell's Baal (today) | Hell's Baal, or a tier to choose | Terror 100 (approved) |

## The three modes as one system (audit, 17 Nov evening)

The owner, 17 Nov: "we need to verify that the 3 modes complement each other and the whole system feels complete. my idea is: charsi run to craft; pit to push, pure hero power; endless farm items and survivor like with extra powers and effects." And: "how to interact with [each] method. how does it fit to target farm key/organs, etc. how to access? does current Waypoint require rework? do we need new elements in town?" A proposal, for the owner's review.

### Each mode the one source of something

A mode another can stand in for becomes optional, so each is the one source of what it pays (the genre's lesson: Diablo III's rifts paid gems only in Greater Rifts, gear mostly in normal ones).

| | The Pit (push) | Endless (farm) | Charsi's run (craft) |
|---|---|---|---|
| Its fantasy | pure hero power: no boons, no loot till the boss | Survivors: boons, other classes' skills, a screen of loot | one truly unique item, risk against reward |
| Its own source of | **Burning Essences** (the Forge's tempers), the organs and the Torch (the ubers), the boards' depth | **items, gold and most keys**, the thief, the Cow level | **crafted items**, its currency, Larzuk's Essence and the two new essences (its design) |
| Also pays | the boss's quest drop, the clear's gold, experience | experience | none |
| Needs from the others | gear (Endless, Charsi's run), tempers (its own essences), Charsi's ranks (Endless's gold), keys (Endless) to open the ubers | a strong hero (all three) | its unlock at the Pit's tier 100; a strong hero for its waves |

**The loop:** Endless pays gear, gold and keys → gold buys Charsi's ranks, keys open the Pit's ubers → the Pit pays essences, organs and the Torch → essences temper the gear at the Forge → deeper Pit → at Pit 100 Charsi's run opens → crafted items, tempered with the Pit's essences, make the push and the farm stronger. No mode stands alone: the Pit without gear is a wall, the Forge without the Pit is empty, crafting is unlocked by the Pit and paid off in both.

### The audit: five gaps and the fix proposed for each

1. **Exclusive sources.** Burning Essences: the Pit alone (its bosses as today, one more every 50 tiers; none in Endless, none in Charsi's run). Items in volume: Endless alone; the Pit's boss pays one quest drop, a reward, not a farm. Gold: Endless in volume, the Pit's clear its fixed sum. Larzuk's Essence and the new essences: Charsi's run (its approved design).
2. **Crafting's ingredients.** Keep Charsi's run self-contained, as its design has it (its currency earned in it), with one link: a crafted item is tempered at the Forge like any item, so the Pit's essences finish what the craft made. No Endless base needed: the first pick is the base. Simple, and still tied in.
3. **Keys, ubers and organs: target farming.**
   - Keys: Endless is their farm. Its next act is picked at each act boss's red portals, each naming its key holder, so a player after Nihlathak's key picks Act V: the Countess (Act I), the Summoner (Act II) and Nihlathak (Act V) cost the same to reach, at D2's Hell chances grown by Endless's tier. In the Pit they drop too (decided), as today, a bonus on an Act I, II or V offer.
   - The ubers stay in the Pit: a key set turns a Pit offer into a Pandemonium level (as today), whose uber drops its organ; an organ set turns one into Uber Tristram (as today), which drops the Torch. They're boss-only already, the Pit's own rule. The Diablo Clone stays the Pit's too (a sold Stone of Jordan, Annihilus).
   - So the chase reads: farm keys in Endless, spend them in the Pit, push the ubers there.
4. **Hardcore in each mode.** The Pit as today: a death is for good, a time-up ends the run alive. Endless: a death is for good; each act boss's portal is the way out. Charsi's run: a pick ends each wave, so leaving is always one press away; a death loses the item and, in Hardcore, the hero, as a death anywhere does (open question 16).
5. **Experience.** The Pit and Endless give it; Charsi's run gives none (a craft, not a climb). Endless is where a restarted or new hero levels fastest (its loot and its run levels make the early tiers easy).

### How each is reached: the waypoint and the camp

The camp's rule stays: the waypoint is the one way into a run ([camp.md](../reference/camp.md)); people open their services.

- **The Pit:** the waypoint's Terror rows, as today: three offers under their acts, the replay row of cleared tiers, a key set's or organ set's offer turning into its uber level. No change but the name, if the owner wants one (open question 14).
- **Endless:** a new row on the waypoint's Act V tab, "Endless" under the Worldstone Keep (Endless is the Worldstone's corruption without end, Baal's own act), opened by Hell's Baal with the Pit. Its hover box says the best depth and time the hero has reached and what drops there (keys, the thief). A one-time notice as it opens names it, as Terror's does.
- **Charsi's run:** Charsi's menu, as its design has it (Trade, Forge, and Tools of the Trade), her "!" when it opens at Pit 100.
- **Rework the waypoint?** Light, not a rework. It gains one row (Endless) and keeps its five act tabs, D2's own. What grows is information: each row's hover box saying what that mode pays.
- **New in the camp:** nothing new to walk to. Two additions to what's there: the leaderboard's book gains Endless's boards beside the Pit's, and the inventory's key row (today's) says where each key drops in both modes. A red portal by the bonfire (D2's Cow Level way) was looked at for Endless and left out: it would make a second door into runs.

## Terror as the Pit

### The run

- **The same tier run:** the hero from the bank, Terror's monster level and /players, its caps, its affixes, its nine waves and the act boss as the tenth, the 10:00 limit and the jumps. HOR-8136's harder curve (part 3: more monsters past T100, bosses that take 20-45 s at the hero's frontier) is the first step. With no loot during the tier, the boss fight becomes the moment the tier pays, so it should be a real fight.
- **Monsters drop nothing:** no items, no gold piles, no Burning Essence by chance, no keys. Two exceptions, both D2's rules for survival rather than loot:
  - **Potions still drop** as they do now (D2's own rate, "not like crazy", HOR-5297). Without them, the No Potions in the Belt affix and Healing -40% stop being choices.
  - **Experience still comes** from kills. A push that gave none would push heroes to farm Endless for levels before every attempt. Open question 3.
- **Shrines stay** (D2's), as a push's tactical moment.
- **Elite packs, the treasure thief and chests:** the champion packs' chests give potions only (decided). The treasure thief moves to Endless (decided): no thief in a Terror tier.

### The end reward: the boss's chest

- **The boss drops it as he falls**, D2-style: his quest drop. D2 pays more for an act boss's quest kill (treasureclassex.txt's Andarielq and its kin, a Unique column of 995 against 983), and the game already rolls it as an act boss's first drop (`src/game/combat.ts` `UNIQUE_BOOST.actBossQuest`, `src/game/items.ts`). A tier's boss always drops as on a quest kill. That's the D2-native "chest".
- **Its size grows with the tier, not with farming it.**
  - Items: the quest kill's picks, plus one pick every N tiers (to measure; HOR-7024's essences already take one every 50).
  - Burning Essences: as today (one, plus one every 50 tiers, plus Act III's and IV's), but now the main payment. Their count is the lever that sets the climb's pace through Charsi's Forge.
  - Gold: one sum, a quarter of the clear's gold (`clearGold`'s piles over 4, times her Gold Find; decided 17 Nov), so Charsi's ranks keep an income and The Siege stays gold's farm.
  - Magic Find and Gold Find count on the chest alone.
- **The clear's time may add to it**, as Diablo III's Greater Rift time decided the upgrade. Today the time decides the jump (+1/+2/+3) already. Open question 2.
- **REPLAY TERROR N stays.** Without loot it's a practice tool, and a farm only of the chest. Replaying a lower tier pays the lower tier's chest, so pushing pays more than replaying. Open question 5.

### Pandemonium, Uber Tristram, the Clone and the Cow tier

- **The Pandemonium levels and Uber Tristram** already pay only from their bosses (organs, the Torch). They stay as Terror runs, unchanged. Their keys and organs come from where they drop (below).
- **The Diablo Clone** stays Terror's: he walks after a Stone of Jordan is sold, drops Annihilus and holds nothing back. A super unique's drop is a boss's, so it fits the rule.
- **The keys** drop from the Countess, the Summoner and Nihlathak in a tier, by kill, and stay (decided: "keep and also endless"), the one mid-tier drop besides potions. They drop in Endless too. How the two sources share them is part of the three modes' design.
- **The Cow tier** (Wirt's Leg turns an offer into the Moo Moo Farm) is a farm by nature. It moves to Endless as one of its stretches, or stays in Terror with no loot, which would make it pointless. Open question 7.

### What the server and the boards change

- **Online Terror gets easier to check.** A tier's loot is one seeded drop at the boss's fall, from the run's ticket seed, so the replay and the server can recompute it exactly. The gold limit (`runLimits.ts` `gainsMost`), the items-a-minute luck flag (HOR-8158) and the claims check have far less to read. Anti-cheat gains a lot: a forged item can only claim to come from one chest.
- **The boards** stay as they are: best tier and clear time. Whether to reset them at the switch is open question 9; HOR-8136 part 3 resets past T100 in the beta already, with the owner's word.

## Endless

### The run

- **One long run** with the class's banked hero, gear, mercenary and Charsi's ranks, as a tier run starts. It begins at Terror 1, every run (decided). The climb with time must make the early minutes quick for a strong hero (open question 13).
- **The difficulty climbs with time**, as in Risk of Rain: the run's tier rises one step every interval, whatever the hero does (for example +1 tier a minute, to measure). The field is Terror's waves without the hold. A wave follows the last at the field's pace, so a fast killer meets more monsters, not an empty screen.
- **A run is a chain of acts the player picks** (the owner, 17 Nov: in a fixed order Act I's key would drop far more than Act V's, as fewer runs reach Act V). Each stretch is one act with its own roster, areas, events and act boss, at the tier the clock has reached. Which act comes next is the player's choice at each act boss (below), so every act, and every key holder, costs the same to reach: the difficulty climbs with time, not with the act. The first stretch is Act I.
- **Loot, gold and experience drop all run**, as in a Hell run at the run's current tier: D2's drops grown by the tier's pay, Magic Find and Gold Find counting. Keys drop from the Countess, the Summoner and Nihlathak when their act comes round. The treasure thief runs in Endless, as he runs in a Hell act today (decided: he leaves Terror). No Burning Essence drops in Endless: the Pit is their one source (the three modes' map, below).
- **The bosses are the doors: a blue portal out, three red portals on** (the owner, 17 Nov). As an act boss falls, four portals open by him, D2's own two kinds:
  - **The blue one leaves:** D2's Town Portal, home to the camp with everything carried. It opens nearest the hero, so a Hardcore hero's way out is the closest.
  - **Three red ones go on**, each into one of three acts rolled as Terror's offers are (`terror.ts`'s offers: three acts, never the same twice), D2's red portal as between acts. Over each, in D2's portal label, the act and what it holds: "Act V · Nihlathak · Key of Destruction", "Act I · the Moo Moo Farm" (a Wirt's Leg turns one, as it turns a Terror offer today), "Act II · the treasure thief".
  - **A click or a tap takes a portal, never a step into it:** a wrong one costs a whole act here (the act's red portal took the hero on contact till HOR-3782).
  - **The clock runs while she chooses:** standing at the portals costs depth, so the choice stays quick.
  - Online, the portal taken is a logged command, seeded like the offers, so the replay walks the same chain.
  - Each act boss is also a checkpoint the boards count.
- **A death ends the run.** In Softcore everything picked up stays, as a run's death keeps it today. In Hardcore the hero dies for good, as anywhere; the portal is Hardcore's way out, and leaving at a boss is the safe play. Open question 11.
- **Time:** a run has no limit. A long run is the farm's point, but see [Online](#online-security-and-the-replay-box) for the replay's limit.

### Run-only levels and boons

- **Endless experience is its own:** kills fill a run-only bar, its levels shown beside the hero's own (the hero's own experience still comes too). Each run level pauses on 3 boon cards, pick 1, as a level-up's cards do today ([runs.md](../reference/runs.md)): 1-3 or a click.
- **Rerolls, skips and banishes:** a fixed number a run, more through Charsi's Reroll, Skip and Banish ranks, as the run's level-up cards use them today. The owner's spec: "fixed rerolls per run, expanded in charsi meta ranks".
- **The boons**, each card one of:
  - **+% damage of a type:** fire, cold, lightning, poison, magic or physical, as D2's "+N% to Fire Skill Damage" (item stat `passive_fire_mastery` and its kin);
  - **+% cast speed:** D2's Faster Cast Rate, on its breakpoints;
  - **another class's skill:** D2's oskill, "+N to <skill>", given for the run ([items.md](../reference/items.md): HOR-180 already gives a worn oskill's skill to any class, Enigma's Teleport, Call to Arms' Battle Orders);
  - **another class's passive:** a passive from another class's kit at a level, as the run's own passives are taken (Critical Strike, the Barbarian's masteries, Fade, the Druid's Lycanthropy and so on);
  - later, from the genre: D2-flavoured ones (an aura when equipped, a chance to cast, -% to enemy resistance, life leech), as the crafting mode's unique lines.
- **Rarity is the item colours**, D2's: white, blue (magic), yellow (rare), gold (unique), the boon's number growing with each, as Hades' Common, Rare, Epic and Heroic do. Green (set) could be Hades' Duo boons: two boons of a pair together give a bonus. Magic Find could weigh the rarity, as the crafting mode's draft does. Open question 12.
- **Kept to the run.** A boon ends with the run, as its name says. Nothing of it banks.
- **The pool's limits:** an oskill's art (its missiles, its cast) must load like any skill's, so each other-class skill is checked to play on another class's body before it joins the pool. The pool starts small (the oskills D2's items already give) and grows.

### The boards

- **Endless boards:** a run's place is the deepest tier it reached, which is its time survived, as the tier climbs with the clock: shown "Terror 87 · 52:10". Ties go to more kills. Per class and mode, Softcore and Hardcore, as Terror's are. A death and a blue portal's exit count the same, so a Hardcore hero who leaves safely ranks for the depth reached.
- A run's place counts only on an exit or a death, never mid-run.

## Online, security and the replay box

The owner, 17 Nov: "have you also thought about online, security, anti cheat and replay box?" Each mode opens its own surface. The rules that stand for all: every run proven by its replay before it ranks (docs/reference/replay.md), moderation on evidence only, nothing a player reads explains the anti-cheat.

### The Pit: the easiest to secure

- **Rewards at one moment.** No loot before the boss, so a tier's whole pay comes at his fall: his quest drop, his essences (`items.ts` `bossEssences`) and the clear's gold (`clearGold`). The server can bound those claims exactly at the boss's batch, before any replay: the item count, the essences, the gold. Today's per-minute flood bounds (`runLimits.ts` `gainsMost`) become exact ones, and a forged claim has one place to hide.
- **The boards are the prize,** so every ranked clear stays proven by replay, as now. Deep tiers' replay cost was checked with HOR-8136 (about 80 s of box time a run at worst against a 600-780 s limit).

### Endless: the hardest

- **Length.** A run can last hours; the box can't prove one past about 1.5 hours today (HOR-8168). Endless needs proof in parts: each act, boss to boss, proven on its own from the state the last proof agreed on (the act's checkpoint), so no job replays the whole run. This is the biggest piece of infrastructure the three modes need, and it comes first.
- **The box's cost.** About 8 s of replay for a minute played (15 Nov): an hour's run is 8 minutes of a worker, against 4 workers on the CCX23 and no new servers (the owner's cost rule). Proposed: every Endless run that places on its board or claims a rare find is proven; the rest are sampled, as unranked runs are today (`replayCost.ts` dials).
- **Slow motion.** Endless ranks by time survived. A page that runs the game slower than real time gives its player more time to react, and today's clock check (`runs.ts` `speed`) catches only a game clock that runs ahead. Endless adds the other side: game time too far behind real time, less pauses and loading, ends the run as `speed` does.
- **Bots.** A farm invites farming bots. The input-pattern evidence (HOR-8088) applies; and a ceiling on an account's Endless loot a day bounds what a bot can take while it's looked at.
- **Other classes' skills (the boons)** are new code paths the replay must play the same way: each one audited art-independent before it joins the pool (HOR-8157's rule: art never decides what plays) and played by the chaos harness (HOR-8181). Each pick, reroll, skip, banish and portal taken is a logged command seeded like today's cards.
- **Limits** by the run's current tier, as the Pit's follow its tier (kills, gold, items, experience a minute).
- **Its exits:** the blue portal is a logged command; a page closed mid-run (`silence`, `left`) is never an exit, and keeps the run to continue (open question 11).

### Charsi's run: the most valuable items

- **The server makes the item.** The page never hands over a finished item: the account object builds it from the proven run's seeded picks (base, lines, tiers, handicaps), so the item is what the replay made or nothing. Its currency's rerolls and upgrades are save actions the account object rolls, as the Forge's tries are online today (`saveActions.ts` `forge`).
- Runs are short (7 waves, 8-10 minutes): no length risk.

### For all three

- **One release, tested together:** the candidate stage (HOR-7871, HOR-7872) plays honest and cheating bots through all three modes, and the chaos harness (HOR-8181) adds each mode's runs, before players see them.
- **Rollback safety:** new save fields and server tables must be read safely by the build before (HOR-8106's lesson: an older Worker dropped what it didn't know).
- **The automatic triage** (HOR-8182) learns each mode's known refusal shapes before the release, so the owner's goal holds: a refusal with a known cause labelled with no one looking.

## What it takes to build, in order

1. **The beta's stability first:** the held update out, refusals near zero (the owner's rule). Nothing here starts before.
2. **One design across the three modes** (decided): what Terror, Endless and Tools of the Trade each pay and need, keys, essences, gold and the crafting currency included, then one release. The steps below are built on one branch line and ship together.
3. **Terror as the Pit:** the drop rule (no monster loot in a tier but potions), the boss's quest-kill drop with the tier's extra picks, the keys' and Cow tier's move, the chest seeded online, HOR-8136 part 3's curve and bosses. Measured in the harness: the climb's pace (essences an hour by tier), gold an hour against Charsi's costs. Small next to Endless: most of it is a rule in `pickups.ts` and `items.ts`.
4. **Endless:** the run (time-driven tier, acts in a loop, exits at bosses), the run-only levels and the boon cards (built on the level-up cards), the oskill pool checked skill by skill, the boards, and online proof in parts. The biggest of the three.
5. **Tools of the Trade** (approved) ships with them; it shares the boon cards' picking.

## Open questions for the owner

Each with the lead's pick first.

1. **No gold during a tier either?** Pick: none; the chest pays the clear's gold at once. Charsi's ranks keep their income, and the rule stays simple. Or: gold piles stay, items go.
2. **Does the clear's time add to the chest?** Pick: no; the time already decides the jump (+1/+2/+3), and that's the push's reward. Or: under 3:30, one more pick.
3. **Experience during a tier?** Pick: yes, as now. A push with no experience sends heroes to Endless before every attempt.
4. **The treasure thief and the champion packs' chests in a tier?** Pick: the thief carries gold to the chest's sum (he runs, so he's a choice), and the packs' chests give potions only. **Decided:** the thief moves to Endless; the chests give potions only.
5. **REPLAY TERROR N?** Pick: keep it; it pays the replayed tier's chest, so pushing pays more than replaying.
6. **The keys move to Endless?** Pick: yes, dropped by the Countess, the Summoner and Nihlathak when Endless's act comes round, at D2's chances grown by Endless's tier. Or: they stay as end rewards of Act I, II and V tiers. **Decided:** they stay in Terror and drop in Endless too, placed in the three modes' design together.
7. **The Cow tier?** Pick: it moves to Endless as a stretch Wirt's Leg turns into the Moo Moo Farm.
8. **What starts Endless?** Pick: Hell's Baal, as Terror does, so both open together.
9. **Reset the Terror boards at the switch?** Pick: yes, as the waves did (HOR-3097): a no-loot tier is a different race.
10. **Where does an Endless run start?** Pick: Terror 1 or any tier the hero has cleared, chosen at the start. **Decided:** at Terror 1, every run.
11. **A death in Endless:** Softcore keeps what's picked up? Pick: yes, as a run's death does. A page killed mid-run (a crash, a closed tab): pick: the run is kept to continue, as a saved run is, not a death.
12. **Boon rarity by Magic Find?** Pick: no; Magic Find is a farm stat and Endless is the farm, so it would double-count. Rarity by the run's depth instead: deeper levels offer better colours.
13. **How fast does Endless climb?** To measure with the harness: a pace where a hero at the depth they can push in Terror lasts about 20-40 minutes past it.
14. **The Pit's name.** Pick: keep "Terror" on the waypoint and the boards (D2 Resurrected's own word, and the players' ladder); "the Pit" stays the design's word. Or rename it.
15. **Endless on the waypoint.** Pick: one row under Act V's Worldstone Keep. Or a camp portal of its own.
16. **A death in Charsi's run in Hardcore.** Pick: the hero dies too, as anywhere in Hardcore; leaving is one press at every pick. Or only the item is lost.

## Out of scope

- Seasons, and any reset of heroes or stash.
- New classes' skills: the boon pool takes only D2's existing skills.
- The Necromancer's Corpse Explosion fix (the owner, 17 Nov: on hold). The push's curve (HOR-8136 part 3) is measured with him as he is.
