# The project's rules

The rules the game was built to: what it is, how balance is judged, how calls get made, and what running it live taught. Most are decisions of the project's first maintainer, called "the owner" or "the user" here and all through the code and docs, with the date and the ticket. New maintainers may change any of them. Read why first: the reason is beside most of them, and [the decisions](history/decisions.md) has the rest.

**Where things live:**
- **How the game and its tools work:** the living docs, indexed in [docs/README.md](README.md).
- **Why something is the way it is:** [the history](history/README.md), its ticket in [the ticket index](history/tickets.md), and the dated records in `docs/design/` and `docs/balance/`.
- **What's still broken or was never built:** [the open problems](history/open-problems.md) and [the ideas](history/ideas.md).
- **How to write it down:** [docs/writing.md](writing.md), for every doc, ticket, changelog line, comment and commit.
- **How to send a change:** [CONTRIBUTING.md](../CONTRIBUTING.md).

## The game

- **The north star:** as close to Diablo II: Lord of Destruction 1.14 as possible, with its art, sounds, rules and words taken from the player's own files. The intended differences:
  - it plays in a browser and in the desktop app;
  - it has the survivors loop: auto-cast, hordes, level-up picks, evolutions, chests and the camp.

  Phones are not a platform: never design, test or write player text for them (the owner, 30 Nov).

  Ask "what does D2 do?" before designing anything. The answer comes from D2's `.txt` tables first; for what the tables don't say (a formula, an AI, a missile's function), from how the original game behaves ([below](#what-d2-really-does)).
- **Fast and casual, not D2's grind:**
  - Set drop and chase targets in runs (a run is about 30 minutes) and in a few hours of play. For example, a given Elite unique takes about 5-10 Hell runs, and every run finds a unique.
  - Keep D2's relative weights, and scale the absolute rates to the game's pace.
  - Loot is tuned through the loot model's knobs (HOR-993): the normal kill pace, the pace curve, the elite shares and Magic Find. Never ad hoc multipliers.
- **Players find it too easy.** Casual means short sessions and generous loot, not toothless monsters.
  - The AFK arms are the hard gate for difficulty. The bot's death bands are a floor, not the target.
  - Never cut monster damage below D2's to rescue a bot's band.
- **Lean, D2-like text:**
  - An item box shows D2's text and nothing else: no comparison or helper lines.
  - Detail lives where a player asks for it: the stats panel, and a skill's own hover.
- **A curated D2, except uniques:**
  - "Add all of D2's X" is scoped to what a player finds, wields or feels. Skip near-duplicates.
  - Uniques are the exception: every one of them goes in (HOR-866).
- **Departures the user chose:**
  - Curses stack on a monster, each different curse at once (HOR-1110), each one's own D2 overlay showing over it in turn, a loop at a time (HOR-5980).
  - The Paladin's auras all work at once, every one he has drafted, as curses stack. Never one at a time, as D2 has it;
    every pick casts itself (the user, 22 Oct, on `docs/design/2026-10-22-paladin-review.md`).
  - Items have no level requirements (HOR-260, HOR-884).
  - The gamble offers Arrows and Bolts (HOR-715's quivers) beside D2's gamble.txt, which has none, so a bow's off-hand can be farmed there (the owner, 8 Nov, HOR-7242: "Add quivers and bolts"). It offers the Barbarian's helms and the Druid's pelts too, each to its own class, so the two classes whose head slot is class-only can gamble it (the owner, 1 Dec, HOR-8935: "add them to gamble"). Ethereal gambles stay as D2's: none.
  - Charsi's Forge improves items past Diablo II's rolls (HOR-6256, the owner, 3 Nov: "its fine to break the game like that"): a temper raises a line by 40% of its roll (a fifth until HOR-7514, 9 Nov) or a skill by a level, with no limit but a chance that falls; the Hellforge doubles or takes the tempers and seals nothing (4 Nov); Upgrade takes a magic, rare, runeword or crafted weapon or armour to its exceptional and elite bases, where D2's Cube upgrades only uniques and rares; never a unique or a set item, whose base is its own (the owner, 5 Nov: "not unique and sets, as those are predefined"). Paid with D2's Burning Essence of Terror, which only Terror's bosses and the treasure thief drop here (HOR-8313, the owner, 19 Nov). The hero's power still never grows with the tier: a temper is a fixed number on an item ([items.md](reference/items.md#charsis-forge)).
    - A brick no longer uses up the Hellforge (HOR-9015, the owner, 3 Dec: "lets not brick items and "unbrick" existing items"): tempered back to its cap, the item tries again, as often as it bricks; a god tier stays once an item (5 Nov), and items bricked before it got their Hellforge back.
    - A doubled item Cleaned goes to the Hellforge again (HOR-9247, the owner, 8 Dec: "yes", to "Allow the Hellforge again: Clean takes all 20 tempers off, so the item can only climb back to 20"): an item never holds more than one doubling, and items Cleaned before it reopened. A failed Hellforge leaves no line on the item (the owner, 8 Dec: "Remove it: the item shows nothing after a failure"); players read "Hellforge Failed" as a brick that stayed.
  - Charms count only from each hero's own Charms window, an 8×4 grid in her inventory's paper doll's place (5×4, the owner's, till HOR-9458's Sunder Charms) while it's open, never from anywhere in the inventory as D2's do, so the inventory stays free (the user, HOR-1367, HOR-2101). Every other rule is D2's: their affixes, magic or unique only, one Gheed's Fortune.
  - A magic charm's name on the floor, and its automap ring, are in D2's orange, the crafted items' and runes' colour (neither is in the game), where D2's are magic blue: they were lost among the magic gear on the floor (the owner, 26 Oct, HOR-3574). Its item box keeps D2's blue. Revisit if runes or crafting come.
  - A Grand Charm's skiller rolls 26 times as often as D2's frequency 1 gives: one of any class about 1 in 8 Hell runs, the hero's own about 1 in 50, the plan's target where D2's would be 1 in 70 and 1 in 480 (HOR-1367, [the record](balance/2026-10-25-charms.md)).
  - The Sorceress has the median class's life a level and a point of Vitality (charstats.txt's 8 and 12 fourths, the Amazon's), where D2's 4 and 8 are the least of the seven: she died twice as often as the median class (the user, 24 Oct, HOR-2962: "sorcerer (and others?) need better help in survival").
  - The Necromancer has the median class's life a level and a point of Vitality too (8 and 12 fourths, where D2's are 6 and 8): from Hell on his life was three quarters of the median class's (the user's same call, 24 Oct, HOR-2963).
  - The Assassin's trap evolutions (Wake of Fire, Wake of Inferno, Lightning Sentry, Death Sentry) deal 1.5 times D2's ratio, and her shadows walk through her rather than stall at her back (the user, 24 Oct, HOR-2964).
  - A set item drop picks any set item in reach, as a unique drop picks any unique, on the set item's own base, where D2's keeps to the base that dropped (the user, 25 Oct, HOR-3105, [the record](balance/2026-10-25-set-pick.md)).
  - A Druid's forms gate nothing: every skill fires on its own timer and he holds every form's bonuses (the user, 25 Oct, HOR-3151: "do whats best for druid in an autocast game. d2 rules dont apply here"). His spells and summons fire from a form as from himself, the werewolf's and the werebear's blows both, and a form is only how he's drawn; D2's shifted Druid casts no spells and has one form at a time.
  - The Shattered Light (HOR-3194, the owner, 25 Oct): ten Worldstone Shards found by exploring, one at a time, and with all ten Tyrael after Baal grants his wings, a cosmetic for the whole save worn hero by hero. D2 has no such quest or cosmetic ([quests.md](reference/quests.md#the-shattered-light)).
  - Every -% to an element's resistance can break that element's immunity, at a fifth of it as curses and auras do, gear's -% to Enemy Resistance too, where D2's never lowers an immune's. The Sorceress's Fire, Cold and Lightning Mastery are all -% to Enemy Resistance of their element, where D2's Fire and Lightning Mastery are +% damage (the user, 22 Oct, HOR-2408).
  - An elite's mods add no resistance to an element it's already immune to: the Enchanteds' +75%, Stone Skin's +50%, Mana Burn's +20% and Poison Strike's +75% skip it, as Magic Resistant's +40% has since HOR-1010, where D2 adds them on top and a Lightning Enchanted lightning immune never broke (the owner, 28 Oct, HOR-4173).
  - Sockets come from Larzuk's Essence (HOR-4663, the owner, 29 Oct and 3 Nov), a drop of its own roll as Path of Exile's currency drops, only off a Terror tier's boss and raised by Magic Find, that stacks to 20 and is right-clicked to use, where D2 has Larzuk's quest once a difficulty; it gives Larzuk's sockets. A stack's count is drawn small in its icon's corner, where D2's box alone says it. Jewels drop a little more often than charms (the owner, 3 Nov) and carry this game's caster rows, +% Skill Damage and -% Enemy Resistance, which no D2 jewel has ([items.md](reference/items.md#sockets-and-jewels)). A gem shrine also drops a jewel beside its experience, rare 1 in 4, where D2's upgrades a gem the hero carries (the owner, 5 Nov, HOR-6686: "i meant jewels drop from shrines. not gems"). A jewel put down on a filled socket replaces the one there, which comes back to the hand, where D2 1.14 never takes one out (the owner, 3 Nov, HOR-6137).
  - An item's skill (a proc, a charge, an oskill, an aura, its spirit or summon) is that skill alone at the item's level, as D2's: none of our evolution's extras, its base's carried power or the hero's options; a class's own skills and evolutions are unchanged (the owner, 1 Nov, HOR-5261: "items that give skills should give that skill and only that skill at that level"). One exception, as D2's: her own class's "+N to <skill>" she hasn't learned deals the damage synergies of her learned points, never one that raises life, defence, absorb or a summon (the owner, 7 Dec, HOR-9242: "ok build it"). And it takes her option on it and casts on its own recharge, with no 5 s rest (the owner, 9 Dec, HOR-9296: "if you 'have' the skill it should 'be blue' and you can apply a mod").
- **No nerfs from a D2 comparison** (the user, 24 Oct, on the D2-code audits in `docs/audits/2026-10-24-d2-*.md`):
  - A departure from D2 whose fix would weaken a hero, a skill or a build, or make monsters tougher, stays as it is, above all for undertuned classes. Fix only what makes the player stronger or doesn't move power.
  - Kept that way: HOR-2829, HOR-2831, HOR-2832, HOR-2836, HOR-2837 (monsters), HOR-2840, HOR-2841, HOR-2844 to HOR-2851 (the hero's damage) and HOR-3918 (Vengeance is a fire skill, where D2's EType is cold: +Fire Skills and Rusthandle's builds count on it). Also the records' unfiled nerf-side findings: Tornado's and Spirit of Barbs' crits and procs, Immolation Arrow's double synergy, the Iron Wolf's resistance column, Decrepify, Cursed and Extra Strong on the hero, the Assassin's double Weapon Block roll, and act bosses' 4× experience.
  - A Rejuvenation Potion heals her whole life and mana; D2's heals 35% (the user, 24 Oct).
  - Brought to D2's on the owner's word, nerfs though they are: a critical strike (Critical Strike, Deadly Strike, Attack Rating's crit) doubles a hit's physical part alone, spells never crit, and a summon crits from its own source alone, the Valkyrie at the Amazon's Critical Strike (the owner, 28 Oct, HOR-4161: Deadly Strike leaderboard reports).
  - Brought to D2's on the owner's word, a nerf to most dual wielders: each weapon's damage-related stats (leech, Crushing Blow, Deadly Strike, Attack Rating, elements, poison, procs on striking...) count only for its own hand's blows, and its attack speed at half; Whirlwind with a weapon in each hand strikes with both, a buff (the owner, 29 Oct, HOR-4644: "fix to match d2").
  - Brought to D2's on the owner's word, a nerf to late gambles: the gamble offers D2 1.14's gamble.txt bases (no other classes' items but the Assassin's claws; this game's orbs, staves, wands and scepters came back beside them, HOR-6240, the quivers, HOR-7242, and the Barbarian's helms and the Druid's pelts, HOR-8935), normal ones each upgraded to exceptional or elite at D2's chances as the offer is laid out and shown as what's bought (the owner, 1 Nov: decided when the window fills, as D2's), where it offered each kind's highest tier, all elite late (the owner, 1 Nov, HOR-5561: "D2's list").
  - An outlier is revisited only with a balance measure behind it, and only with the user.
- **Deferred by the user, never started unasked:** D2R's HD graphics (HOR-1407) came back on the owner's word, 20 Dec, as a study only (after a player's 3D prototype); building any of it waits on his read of the study. The ubers came in on the owner's word, 3 Nov ("Start step 1"), built step by step in HOR-2136's order: the two charms and the chase ledger first (HOR-6135), then the Diablo Clone (HOR-406, on "continue work", 3 Nov), the keys and organs (HOR-6157, on "Start step 3", 3 Nov), the Pandemonium offers (HOR-6176, on "Start step 4", 3 Nov) and Uber Tristram (HOR-6185, on "Start step 5", 3 Nov), each started on his word. Set items (HOR-174) came in on the user's word, 24 Oct, and runewords (HOR-180) on 28 Oct: they drop finished, as uniques do, with no runes or white bases as items ([items.md](reference/items.md#runewords)). D2R 2.4's and 2.6's sixteen runewords came on 11 Nov (HOR-7670, "can we do only 2.4 and 2.6 rw then?"), their rows carried in the repo (`tools/d2r-runewords.ts`) since no classic install has them: the one place D2's table rows are the repo's. Reign of the Warlock's five wait on a Warlock. Sockets and jewels came on the user's word, 29 Oct (HOR-4663, [items.md](reference/items.md#sockets-and-jewels)).
- **Every language:**
  - Every line a player reads ships with its Korean in `src/game/lang/ko.json`, in D2R's Korean words (원소술사, 피해, 생명력), not the 2000 client's transliterations.
  - And with its Simplified Chinese in `src/game/lang/zh.json`, in D2R's zhCN words (巫师, 伤害, 生命) (HOR-8561, the owner's yes on 23 Nov).
  - And with its Traditional Chinese in `src/game/lang/zh-TW.json`, in D2R's zhTW words, Taiwan's (魔法使, 傷害, 準確率) (HOR-8586, the owner's call on 24 Nov, for Taiwan's players).
  - Text no player reads goes in `src/game/lang/english-only.json`.
  - `tests/koreanCoverage.test.ts`, `tests/chineseCoverage.test.ts` and `tests/traditionalCoverage.test.ts` hold it.
- **Free, unofficial, no Blizzard branding:**
  - The game is free. Its tip link lives on the site. Two asks, and nothing else nags for it: the website's Ko-fi panel on PLAY, at most once a week (the owner, 13 Nov, HOR-7852), and in the desktop app a D2 popup on the main menu's PLAY ONLINE, never on the first press, then at most once every 3 days, saying it's one developer paying for the servers (the owner, 29 Nov, HOR-8775, `src/game/frontend/kofiAsk.ts`). Never in a run or the camp.
  - Blizzard's marks stay out of the project's public names. `LEGAL.md` has the notices.

## Class balance

The owner's goal and rules for balancing the classes (HOR-4942, 30-31 Oct). Every balance session works to these without being told again.

**The goal:**
- Find what stops each class from climbing deeper in Terror (live furthest on 31 Oct: Barbarian 220, Druid 170, Paladin 152, Sorceress 133, Necromancer 121, Assassin 117, Amazon 107), and fix it.
- Every class has good damage and good survival.
- Every class has two viable build archetypes, each on a different main skill.
- A build's damage isn't carried by one or two skills; low-kill builds get the help they need.
- **Kill speed in one band** (the owner, 31 Oct: the Amazon at 800 kills a minute and the Necromancer at 250 can't both reach the same depth; not the same potential, but a narrower range). On the live wall test (each class's deepest heroes with their mercenary and Cain's gifts), every class's kills a minute at its best tier sits near the others: within about ±25% of the band's middle, and near what its live players kill today (700-1,000 a minute with the old multipliers), so the boards don't drop. The Amazon (836, no multiplier ever) is the reference; the others come up to her, not she down to them.
- **Damage that scales, not damage that's added.** Classes reach the band through the progression a character earns: synergies, Energy's spell damage (it may rise for casters, the owner's 31 Oct call), summons that grow with their master's stats, skills and gear, gear and skill levels that count as they should. D2's own mechanics first; where D2 has no answer, a scaling of that kind, reasoned in the commit. Never a flat multiplier, a "% of monster life" cut or any damage that doesn't come from the character.

**How:**
- **Fix the cause, with D2 1.14d's own mechanics.** Ask "what does D2 do?" first: its skills, synergies, level curves, defenses. A missing or wrong D2 mechanic is a fix; a made-up shortcut isn't.
- **No shortcuts:** no flat per-class multipliers (Terror's `TIER_CLASS_DAMAGE` is gone and nothing replaces it), and no invented mechanics bolted onto skills to hit a number. The "% of monster life" cuts on Poison Nova, Blade Fury, the sentries, Blessed Hammer and Strafe were rejected (31 Oct: "a crushing blow mechanic ... because of potato") and reverted.
- **Measure where players are:** at the tiers players reach, on real players' heroes (the live heroes' wall test, `tools/harness/live-heroes.ts --deep`: each class's deepest live heroes at their best tier and past it), with the arena beside it. Not T10-60 on one kit. Say what stops a class: deaths (and what kills it) or kill speed. Read a formula's change on those heroes first, in seconds (`tools/harness/hero-damage.ts --heroes <wall>/heroes --against origin/main --parity`, HOR-6469: each skill's damage, live against yours), then play the wall test against live (`--play --against origin/main`, `--report --base livecode`). Two seeds a hero leave a class's ratio about ±10-25% wide, so read the range, not just the ratio.
- **Compare classes by their predicted live speed, never by the bot's raw kills.** The bot plays classes very differently well: on live code (31 Oct, the wall test with mercenary and gifts) it reached 0.95 of the Amazon players' kills a minute, 0.83 of the Druid's, 0.76 of the Sorceress's, 0.66 of the Assassin's, 0.63 of the Necromancer's, 0.51 of the Paladin's and 0.37 of the Barbarian's. So every wall test plays a `livecode` label too (main's src, the same heroes), and a class's predicted speed is its live players' kills a minute × the geometric mean, over its heroes, of each hero's kills a minute (both seeds) ÷ the same hero's on livecode. Never the median of all runs: a class's deep heroes play different builds, and a median of eight runs from four heroes picked the winners (31 Oct: the Barbarian read ~1,300 by median and ~875 hero by hero). The band in "The goal" is on that predicted speed.
- **Nerfs where one skill carries a build** (the owner, 31 Oct): a skill doing around 40% of a build's damage may come down, with the class's other skills raised so the build spreads, as in D2. A nerf for any other reason waits on the owner, with its numbers. No `"balance": true` without the owner's word.
- **Reason every call as the owner would.** No shortcuts; each change says why it's right for the game (D2 first, then the genre), not just that it moves a number. The owner doesn't need to approve each step.
- **Report in plain words** with a few numbers: what changed, what it did, what's left.

**The owner's calls so far** (31 Oct):
- The Paladin's auras all at once stay.
- Energy stays spell damage, and gives mana and mana regeneration; its spell damage may rise if casters fall behind.
- Increased Stamina and every stamina stat on items and charms are life regeneration, not life (HOR-5223).
- Defense is its own stat, as D2's: monsters roll to hit against it, and it no longer counts as Damage Reduced (HOR-5089, 1 Nov: "take defense as separated").
- Monsters attack summons, and summons have the life to hold (HOR-5200); Bone Armor is D2's (HOR-5201).
- Each class's damage skills and synergies get checked against D2's, every class (HOR-5249).
- Energy Shield keeps its 400-mana ceiling a hit; the Sorceress gets D2's mana potions to keep it up (HOR-5265).
- Monsters drop potions as in D2, but at a modest rate ("not like crazy"), and Akara sells mana potions (HOR-5297).
- The hireling's Holy Freeze stays as D2's, slow and reach, though it holds the pack back from heroes who need it close (31 Oct, "Keep D2's"); D2's ColdEffect skip is added, and a chill slows by the monster's own ColdEffect as D2's does ("should behave as it does in D2").
- 1 Nov: monster auras stop at D2's level-99 strength past it; gear's Spirit of Barbs and Iron Maiden as D2's; Corpse Explosion's kills explode again, as D2's ("enable chain"); Defense is its own stat again, D2's hit roll, apart from Damage Reduced ("take defense as separated"). Death Sentry's level cut and Claw Mastery's claw-only rule stay held while the Assassin is lowest at depth.
- 1 Nov: the release that ships this pass resets the Terror leaderboards ("lb will be reset", `"balance": true`), and players keep the Terror tiers they've unlocked ("Keep it").
- 1 Nov: Defense as its own stat (HOR-5089) ships in this release ("should be included in this one"); the Barbarian's survival gap it opened closes with D2's own mechanics first.
- The Barbarian's weapon masteries take D2's numbers (HOR-5255), lifting his 28 Oct no-buffs call for them; the rest of HOR-5255 still waits on him.
- 2 Nov, the rule for Terror (HOR-5902): "the same hero should do same damage and defense and be the same hero in TZ1-TZinfinte ... if that rule is not standing, then is artificial damage or defense." Monsters hitting harder each tier is fine; nothing of the hero's damage or defense grows with the tier ("i dont want defenses to grow with TZ"). The mercenary's and summons' life, which take the tier's climb (HOR-2224, HOR-5200), stay for now ("Keep it for now").
- 2 Nov, Terror's caps released, fixed (HOR-5902, `terrorCaps.ts`): in a tier run each of D2's defensive caps lets through half of what D2's does (Damage Reduced 75%, max resistance 87.5% and 97.5% hard, Dodge/Avoid/Evade's tops 82.5%/87.5%, Energy Shield 97.5%) and a point of Vitality gives twice its life; Defense's hit roll and block's 75% stay D2's.
- 25 Nov, the Barbarian far ahead (HOR-8664): "i dont want to nerf it but i want to elevate classes that are behind ... all classes to be valid options on par with barb with no fake damage or survivability", with good synergies and every class viable at high tiers. The classes behind come up to him through their own kits, and nothing grows with the tier. Every class's Lure draws by Grim Ward's law (`classes/lure.ts`, [the record](balance/2026-11-26-class-lure.md)).
- 26 Nov, the calls that followed (HOR-8656, HOR-8669, HOR-8672): gear's elements on weapon skills flat as D2's, shipped with the class Lures ("do C with the Lures"); a summon's blows grow with its summoner, never the Terror tier, its life with the tier's blows so it survives at depth (the summon rule: revived and converted monsters hold T300's strength past it); Cloak of Shadows' ceiling held (HOR-8037: the Assassin is the lowest class now). A build may be a mid-game one (the summoner Druid: "mid-game build is fine as long as there's a viable druid build for endgame"): every class needs at least one viable endgame build, not every archetype.

## Deciding

- **Whoever does the work decides** the design, balance and scope calls inside it.
  - Weigh each option against D2 1.14 first, then against the genre: fast, casual, auto-cast, random loot, hordes. Pick what fits both.
  - Write three lines on the ticket: the D2 rule, the genre's need, the choice.
- **Only these go to the maintainers first:**
  - legal or Blizzard exposure;
  - money and accounts;
  - credentials;
  - anything public beyond the game itself;
  - reversing one of the decisions written here.
- **A maintainer reviews new screens and big redesigns first:** a new menu, the landing, a new flow. They get one build at one URL, never several ports. Small UI fixes inside an existing flow don't wait.
- **Check the history before filing:**
  - Search git log, [the ticket index](history/tickets.md) and [the lessons](history/lessons.md) for the area first.
  - A report that predates its fix is closed with a pointer to the fix.
- **Two checks on every report, idea or finding,** from players, audits or agents:
  1. Is it correct? Reproduce it, or measure it.
  2. Does it make sense for the game?

  Players often misdiagnose what they see, so say which check failed, and why.
- **Our own planned backlog comes before player reports,** unless a report is critical: a crash, a lost save or progress, a game that won't load or play, or many players hit at once.
- **A report is never closed alone because it wasn't reproduced.** It joins its symptom's ticket, which stays open and `Unverified` and counts its reports (HOR-5951: 12 reports of Six Evolutions, HOR-5910, were each canceled on their own).
- **Discord feedback** becomes a ticket with the `discord` label once both checks pass.
- **A quest's requirement changes only with an evaluation** (the user, 23 Oct). It's a dated record in `docs/balance/` with a summary on the ticket, covering:
  - the quest's completion rate before and after, in seeded Node harness runs, fresh and continued heroes, with the run count and spread;
  - each class: none locked out, none given it free;
  - the ways to game the new rule, each with a test;
  - where the quest lands in its tier's band (`docs/balance/2026-10-21-cain-rewards.md`);
  - and that nothing else moved.
  
  If no version of the rule fits the band, the change stops there and goes back to the user.

## Shipping

- **A person starts a release, never a script or an agent** by itself. [Make a release](start-here/make-a-release.md) is the short version, [Releasing](release.md) the whole.
- **Big packs, not drips.** Merged work waits for the next release. A release of its own is only for something critical.
- **Before every release:** the wiki's stale pages are rewritten (`npm run wiki:stale`); `deploy.sh` refuses while any is ([Releasing](release.md#the-wiki)).
- **After every live deploy:** stamp the wiki (`node tools/wiki/stamp.ts <build>`, commit `src/wiki/published.json`).
- **Live windows and hotfixes** (the 5 December lessons, [docs/audits/2026-12-05-release-lessons.md](audits/2026-12-05-release-lessons.md)):
  - **One person drives the window.** They watch its log and check the server after it opens.
  - **Check the notice after any stopped window.** A stopped `update-live.sh` can leave its update notice up, and once its time passes the server refuses every run start. Within a minute, check `npm run online:mod -- update --env live`, and clear it.
  - **During an incident, the machine is the incident's.** Stop every heavy job and start none.
  - **Settle the design first.** A fix that changes numbers players see answers the design question before any code is written.

## Heavy work on one machine

The harness, a full test run, a headless Chrome and a desktop build each use most of a laptop. Several at once froze a 10-core, 16 GB Mac.

- **Take turns.** A heavy step runs between `tools/heavy-lock.sh acquire <who>` and `tools/heavy-lock.sh release <who>`, the same `<who>`. It has two places. Each pair wraps one step, never a queue of them. A place whose shell has died is cleared by the next waiter.
- **Light checks take no place:** `npx tsc`, or vitest on a few named files with `--maxWorkers 2`, run after `tools/heavy-lock.sh light`, which waits only until the load is under 10.
- **Prefer the Node harness** to a browser ([below](#measuring-balance)), with `--workers 3 --max-load 16` on a laptop.
- **Leftover browsers:** kill orphaned `chrome-headless-shell` processes (parent pid 1) after a harness run and before a deploy. Every browser a script starts is muted with `--mute-audio`.
- **Worktrees** (`git worktree add`) go outside the checkout, each with its own `node_modules`. Never edit one while a harness plays it: its workers read the source again.

## Measuring balance

- Use a fresh, empty `--out`.
- Read each arm's `matrix.json` (the commit, and played > 0) before quoting a number.
- Compare a batch with its merge base, played the same day on the same machine.
- Reuse saved baselines, and run at most two matrices a change.
- Before a release, the balance check plays every class from fixed heroes against the live build's numbers, in minutes ([Releasing](release.md#the-balance-check)).
- Report a few numbers per act or tier, not big tables.

## What D2 really does

The game follows Diablo II 1.14d, so "what does D2 do?" comes up every day.

1. **Its tables first.** The extraction reads them from your own install, and [this page](cloud.md#d2s-data-tables-without-the-mpqs) says where to read them without one.
2. **Then the original game**, watched and measured.
3. **Then what the community has worked out**: the Phrozen Keep's guides and forums, and the public reconstructions of the game's code. Some of this project's rules were written after reading such reconstructions to learn what the original does.

Write the code fresh from the behaviour, and check it against the tables and in play. **Never copy, port line by line, commit, link or quote the original's code** in the repository, a ticket or a changelog: a ticket says "D2 1.14d does X" in words. A folder called `reference/` at the top of the checkout is ignored by git, and `tests/noGameFiles.test.ts` fails if anything in it is ever committed.
