# Decisions

The choices that shaped the game and its server, and why. Each says what it replaced where that's known. Where a choice was later reversed, the entry gives the final state and says so. "The owner" is the original project's owner. For how things work now, read [the reference](../README.md); this page is about the reasons. What was tried and given up is in [lessons](lessons.md#tried-and-dropped).

## Game design

- **Vampire Survivors on Diablo II.** Scripted waves, a limited number of skills, chests that evolve them, and permanent upgrades bought with gold. One run goes from Act I to Baal; an early plan ended with Diablo at 30 minutes (HOR-37, HOR-38, HOR-40, HOR-43, HOR-49).
- **As close to D2 1.14 as possible.** This is the standing rule for names, numbers and behaviour. Invented skill names went early (HOR-116). Every departure is a choice and is written down as "D2's rule, the genre's need, the choice" (HOR-1228, HOR-1267, HOR-1268).
- **Casual, not a grind.** Drop odds, deaths and levelling lean towards the player. The game isn't meant to reward idle play (HOR-866, HOR-5885).
- **Skills never move the hero against the steering.** Charges and leaps follow the direction of travel, and melee strikes from where the hero stands (HOR-136, HOR-372). Later, moving skills aim at the biggest pack rather than the nearest monster, because reach was what held melee back (HOR-3411).
- **A skill can be rested from its slot,** because some auto-cast skills, such as Howl, spoil a build (HOR-373).
- **A run starts with D2's Attack, outside the slots, and the player picks the first skill.** It replaced a fixed starting skill that wasted a slot. Starting with nothing was rejected: the hero couldn't level (HOR-420).
- **Points alone don't stop the game.** Level-ups that only give attribute points are banked. They were 6 to 11% of level-up screens (HOR-389).
- **A full build still grows.** Level-ups then offer attribute points and +1 to a tree (HOR-120). Points from chests are capped at D2's total for the level plus Lam Esen's Tome, after one hero had 720 at level 91 against D2's 465 (HOR-1352, HOR-1487, HOR-1648).
- **Champion packs drop one chest, not one each.** Chests had supplied about a third of a full build in every act (HOR-118).
- **The hero carries on into Nightmare and Hell,** with more slots each difficulty (6, 8, 10). It replaced single runs that ended at Baal (HOR-375, HOR-380, HOR-467).
- **A fresh Nightmare or Hell run starts as the saved hero.** Before, a level 1 hero faced much softened monsters, which was neither D2 nor fun (HOR-465, HOR-532, HOR-750).
- **One hero a class,** since save version 10, instead of up to five copies. The copies caused repeated data loss and confusion (HOR-2240, HOR-2275 to HOR-2277). [The design](../design/2026-10-22-one-hero.md).
- **Only Normal keeps the slow first minute** (HOR-875). A new start doesn't bank a saved Normal to Hell run either; only Terror tiers bank, so the death rule can't be dodged (HOR-7682).
- **CONTINUE starts the act again as it began.** Death costs one stated rule, and a restart from level 99 earns a golden glow with no power in it (HOR-314, HOR-2276, HOR-2278).
- **A Terror death costs experience, never a level** (HOR-949, HOR-1008). A closed or killed tab doesn't count as a death: the penalty only hit crashes and phones (HOR-2242).
- **Levels from 90 cost 10% more each, compounding.** Level 99 had come in five to six hours. Twenty times as much from 95 was rejected as far too much (HOR-951).
- **The Rogue Encampment is the home between runs.** The waypoint starts runs, and Charsi, Gheed, Akara and the stash do what the old campfire menu did (HOR-1128 to HOR-1134).
- **A reset is a random re-draft, not a planner,** so a draft game keeps its chance (HOR-1127, HOR-1133). Akara first evolved nothing in it; a day later evolutions became cards, because reset Terror heroes were left weak (HOR-2302). Cain's rewards come back in it too, and a Token of Absolution works anywhere (HOR-3213).
- **Deckard Cain's quests pay in D2's quest items,** once a class and for good, held outside the build (HOR-1609, HOR-1632, HOR-1639). [The design](../design/2026-10-21-cain-challenges.md).
- **Four mercenaries from D2's own art and tables,** at the hero's level, each worth 10 to 20% of a median build. Standing still must not get easier with one (HOR-1679 to HOR-1687). [The design](../design/2026-10-21-mercenaries.md).
- **A mercenary's item aura works round the mercenary,** as in 1.14 (HOR-3549). **Summons fight on after the gear that raised them comes off,** and pets come back once off screen (HOR-7679, HOR-8323).
- **Skill modifiers are never pure upgrades,** because their points move freely (HOR-2581). [The design](../design/2026-10-23-skill-modifiers.md).
- **The treasure thief pays on the spot.** Rewards carried back to town were rejected (HOR-2552).
- **The Shattered Light rewards exploring:** ten shards, one at a time, for Tyrael's wings, which are only for show (HOR-3194).
- **Monsters come from the same distance on every screen,** since narrow phones had made clears faster (HOR-3421). Those left far behind return at a random point round the hero; mirroring them ahead let a player herd the whole field by holding one direction (HOR-3433).
- **Portals wait for the player.** An act's portal opens and waits (HOR-409). It took the hero on contact at first; since 27 October it needs a click or a second's stand, and in the endgame a second click, because accidental steps cost players their loot (HOR-3782, HOR-4616, HOR-8738).
- **Loot left on the floor stays there.** Two features that swept it into the bag were reversed (HOR-1238). Baal's death opens a portal instead of ending the run (HOR-965).
- **A weapon swap on W, as in D2.** Only the active set counts. It was deferred in October and built in November, with key rebinding, since W used to walk (HOR-1074, HOR-5670, HOR-5672).
- **Potions drop well below D2's rate, and Akara sells mana,** because the Sorceress's Energy Shield ran dry in fights (HOR-5265, HOR-5297).
- **The world follows D2's light, weather and sound.** Departures: no lightning flashes, a readable floor of light in dungeons and at night, and shattered corpses that can still be used (HOR-4915 to HOR-4959). [The design](../design/2026-10-30-world.md).
- **The Warlock comes only with D2R's files** that include that class. The game holds no copy of its art (HOR-4429). D2R's other new items drop on any install, except those with Warlock skills (HOR-9458, HOR-9480).
- **Christmas runs by itself from 6 December to 1 January.** Offline reads the device's clock and online the server's stamp, so replays agree (HOR-9085, HOR-9086, HOR-9101, HOR-9204).

## Terror and the endgame

- **Terror tiers are the game after Hell.** One act a tier, D2's monster affixes, three offers after each, and an endless ladder scored by the best tier (HOR-531, HOR-547 to HOR-551, HOR-558). [The design](../design/2026-10-17-terror-tiers.md).
- **Every act is brought to the same mean life and damage at a tier.** With D2's raw monsters the Cow tier had 3.4 times Act I's life (HOR-872).
- **Nine waves, then the boss,** instead of six minutes. The time now measures the build. The number of monsters grows slowly because their life already climbs (HOR-3067). The next wave starts while 40% of the last still stands, because the screen drained between waves (HOR-3408); only the wave's own monsters and its elites count (HOR-3409, HOR-3529).
- **A fast clear opens one to three tiers ahead** (HOR-2134).
- **A 10-minute limit on a tier** came after a tank with life-percentage procs showed it could climb without end. An earlier recorded decision had declined a timer (HOR-3360, HOR-3409, HOR-3477).
- **The waves restarted every climb at tier 1** and kept the rest of each hero (HOR-3097).
- **Terror pays by tier, not by affixes, with no ceiling,** so pushing on is worth it (HOR-5245). Past tier 40 Magic Find and gold were cut to 1% a tier after gold piled up in billions (HOR-5627, HOR-5676).
- **The hero's damage and defence never grow with the tier.** Monsters' hits grow without end and D2's defences stop at caps, so some caps were raised to fixed values, the same at every tier (HOR-5902).
- **Ubers are fought at the open tier, up to Terror 100.** The balance bot cleared none above it, and a failed run spends the keys (HOR-6485). They were built in steps: charms, keys, three small ubers, Uber Tristram (HOR-6157, HOR-6176, HOR-6185, HOR-6202).
- **Three endgame modes with one portal pattern,** blue for home and red for onward: the Pit (Terror tiers, for pushing), The Siege (endless, with boons for the run) and Tools of the Trade (crafting) (HOR-8111, HOR-8155, HOR-8179, HOR-8286, HOR-8626). Designs: [the Pit and the endless mode](../design/2026-11-17-pit-and-endless.md), [Tools of the Trade](../design/2026-11-16-tools-of-the-trade.md).
- **Loot everywhere.** The Pit opened with loot from the boss alone and players asked for it back the first day. It was switched off after a day, and The Siege got essences, so players farm the mode they like. The rule still sits behind one switch in `pit.ts` (HOR-8852).
- **The Siege's pace after the beta:** levels need twice the kills, its tier clock runs 1.25 times as fast, and casters aren't offered weapon skills (HOR-8726, HOR-8766). The Infernal Siege opens at Terror 300 in the Pit rather than by surviving 25 minutes, which the faster clock had made too hard (HOR-8728).
- **A fallen mercenary gets up after 30 seconds of play,** because a long Siege left no way to revive one (HOR-8762).
- **Three red portals a tier, one act each.** A single one always took the lowest act, so Acts IV and V never came up (HOR-9240).
- **Only Terror tiers and Hardcore's ladder have boards.** The Siege's was switched off and removed (HOR-8821, HOR-9021). Normal to Hell runs had left the boards earlier: they filled the database and nobody read them (HOR-5970).

## Hardcore

- **A separate save with its own camp and boards.** Nothing crosses but the options and one copy of the loot filter; the switch reloads the game (HOR-3523, HOR-3532). [The design](../design/2026-10-26-hardcore.md).
- **Death follows D2.** The hero, worn gear and charms go; gold, Charsi's ranks and the stash stay. The death is saved before anything is shown, so a crash can't undo it (HOR-3537).
- **The Dark Wanderer is the switch,** and the camp is made grim with D2's own night, music and gravestones (HOR-3538).
- **A disconnect never kills online.** The hero is locked until the unsent end of the run is replayed, or can be laid to rest after 24 hours (HOR-7089, HOR-7491).

## Classes and balance

- **All 30 D2 skills of every class,** as skills, evolutions or passives, along D2's synergy lines (HOR-103 to HOR-110, HOR-143). They open at D2's levels, because builds were full early in Act II (HOR-117, HOR-119).
- **D2's formulas, not tuned factors.** Combat was audited and fixed in one batch, since the fixes push balance in opposite directions (HOR-732, HOR-745 to HOR-748, HOR-792). Weapon skills moved to D2's formula in November, because Enhanced Damage was worth half of what it should be (HOR-6248, HOR-6337).
- **Gear's +skills raise damage, never recharge or the number of shots.** One Amazon at +17 had fired 13 arrows every 0.04 seconds (HOR-901).
- **Synergies started at half D2's rate** (HOR-121, HOR-133). The highest skills of each tree got D2's points later, and Lightning Mastery D2's whole curve (HOR-1227 to HOR-1229).
- **Knockback only where D2 has it,** because it pushed packs out of reach (HOR-1187, HOR-1233). Volleys fire every shot even at one target, so ranged builds can hurt a lone boss (HOR-1236).
- **Charsi's ranks past the maximum have no cap,** though they make returning players much harder to kill (HOR-1318).
- **Curses stack on a monster,** against D2's one-curse rule (HOR-1110). **Auras run together,** but the same aura counts once, at its highest level (HOR-1691). The exception, added later, is one aura on two worn items, which adds up as in D2 (HOR-6127).
- **Everything that lowers enemy resistance breaks immunity at a fifth, then counts in full.** The Sorceress's masteries became resistance reduction instead of damage (HOR-2408).
- **Raise the weak, don't cut the strong.** "No nerfs from a D2 comparison" is the rule: an outlier goes to the owner with numbers (HOR-1374, HOR-2857, HOR-2919). Exceptions were each approved: Widowmaker (HOR-3382), critical hits on physical damage alone (HOR-4161) and each hand's on-hit stats on its own blows (HOR-4644).
- **No flat class multipliers.** Terror had them for under a week, up to 3.2 times. The owner rejected them, and shares of a monster's life as well: balance must come from each class's D2 mechanics (HOR-3140, HOR-4942, HOR-5249). A few skills kept a life share from before (HOR-5088, HOR-5117).
- **The goal, since November:** each class has at least one build for the endgame, kill speed sits in a band, and damage scales from the hero (HOR-4942). Class balance is judged at high tiers.
- **Every class got a Lure** that gathers monsters, because depth followed gathering and damage. Weak classes were lifted without touching the Barbarian (HOR-8664, HOR-9175).
- **Elemental damage from gear and auras on weapon skills is flat, as D2's.** It had shrunk to 6 to 23% of D2's amount (HOR-8656). Holy auras are measured against one fixed weapon base, so a bigger weapon always hits harder (HOR-9040).
- **Our own numbers where D2 gives none.** Lightning Mastery, Cold Mastery and Concentration multiply by 8% a level, as Enchant does for fire (HOR-9182, HOR-9203).
- **Cast speed goes past D2's cap,** on Charsi's ranks and at half value past 200, up to 250, because gear lines were dead for deep casters (HOR-1272, HOR-4166).
- **Survival comes from D2's own rules:** armour that absorbs, monsters that aim at summons, hit chance against Defense, and a Resurrect that clears missiles and poison (HOR-5085, HOR-5089, HOR-5138, HOR-5139, HOR-5200, HOR-5201, HOR-5212, HOR-5213). The game has no stamina, so stamina became life regeneration (HOR-5223).
- **Revives stop multiplying past 30 levels of gear;** the rest makes each one stronger. One hero had 261 (HOR-8773).
- **Normal is for the newcomer; Nightmare and Hell for the geared veteran** (HOR-530). The pacing copies D2's levers: more players' worth of monsters as an act goes on, elites with D2's modifiers, bosses at the hero's level (HOR-453 to HOR-458). No pacing change merges without numbers before and after (HOR-447). [The review](../design/2026-10-17-pacing-review.md).
- **Paladin evolutions named after uniques.** Rusthandle, Alma Negra and Bloodrise exist because D2 has no skill above their bases (HOR-2288, HOR-2290, HOR-2291). Sanctuary repels only the undead, as in D2, since throwing everything back cost melee 45% of its kills (HOR-2287).

## Items

- **Gear works at any level.** The rule changed four times in five days. Required levels ended as text only, because gear carried between runs forced players to swap or play naked (HOR-175, HOR-260, HOR-451, HOR-490, HOR-884).
- **The base drops first, then its quality, as in D2,** in place of flat odds. Loot had felt free (HOR-973). Drop rates stay generous: every run finds uniques (HOR-866).
- **Extra kills bring less past a normal pace.** One model replaced several patches against loot floods, and Terror pays in quality, not in number (HOR-961, HOR-972, HOR-993).
- **Runewords drop finished,** with no runes or white bases, because juggling an inventory doesn't suit the genre (HOR-180, HOR-2101).
- **Uniques carry every D2 property.** Useless ones showed grey at first, and most got effects later (HOR-164, HOR-171, HOR-754). Class skill modifiers roll only on the bases D2 allows (HOR-223), and a caster weapon's Enhanced Damage counts for attacks, never for spells (HOR-3074).
- **Imbue makes a unique since 20261120.1,** at players' request. D2 makes a rare (HOR-5887).
- **Any set item can drop, at half the uniques' rate,** so elite set pieces can be found at all (HOR-3090, HOR-3105).
- **Sockets come from Larzuk's Essence,** a drop of its own. Jewels fill them, a new jewel gives the old one back (D2 never does), and runewords get none (HOR-4663, HOR-6137). [The design](../design/2026-10-29-sockets-and-jewels.md).
- **"+N to a skill" of the hero's own class grants it,** even undrafted, while +all and +tree only raise what's drafted (HOR-4537). Since December it counts as having the skill, with its modifiers and damage synergies (HOR-9242, HOR-9296). Teleport from gear carries a melee hero to the pack, not away (HOR-4539).
- **Procs and charges rest five seconds only where the skill's power isn't the hero's own.** The first version rested all of them and killed on-strike gear (HOR-3552, HOR-3711, HOR-4058).
- **An item's price comes from where it dropped,** not from the hero's clock, which had inflated prices until items were refused (HOR-2879, HOR-3051).
- **Gamble uses D2's normal bases** with a chance of a better one, after a spell of top bases only (HOR-5561, HOR-5562).
- **The Forge gives finished gear something to chase:** a Terror-only essence and falling odds (HOR-6256). Its limits came the next day: 10 tempers an item, 20 with a Hellforge (HOR-6667, HOR-6698, HOR-6743). Each line then came to give two tempers, so more lines aren't a penalty (HOR-7782, HOR-7784). A failed Hellforge is no longer final (HOR-9015, HOR-9247). [The design](../design/2026-11-03-tempering.md).
- **Crafts read D2's uniques alone for their ranges.** Our own uniques must never enter that table (HOR-8619, HOR-9141). Two single-skill lines may share an item, as in D2 (HOR-8928). Four equal resistances from separate lines stay four lines for the Forge (HOR-9414).
- **D2R's newer runewords ship as data in the repository,** because 1.14's tables lack them and both kinds of install must play the same game (HOR-7670).
- **The stash grew taller, not wider in tabs,** with a new save version, so an older build sets the save aside instead of moving items (HOR-6177, HOR-6390).
- **The loot filter keeps what the collection lacks.** Sets and uniques can only be hidden or sold if the Uniques tab holds one, and KEEP beats SELL (HOR-3090, HOR-3153).
- **Knockback on crafted gloves, rings, amulets and quivers as crafting bases** came from player requests (HOR-8847, HOR-8963, HOR-9424).

## Interface and languages

- **D2's own art and fonts from the player's files.** No font of D2's is shipped but the two for Korean; a web font is built from D2's glyphs as the game runs (HOR-56, HOR-72, HOR-161).
- **D2's look for every cue:** no outlines, no pulsing rings (HOR-4928). Few messages on screen, and only where players need them. End screens lead with the one result that matters (HOR-3126).
- **The hero is "you" or "your hero",** never he or she, in every language (HOR-3905, HOR-4080). Text is written from the code and held to [Writing](../writing.md) by tests (HOR-2870, HOR-3497).
- **Menus are one column,** main action first, way back last, and a destructive action asks (HOR-7616). Selling a worn item asks; selling from the bag doesn't (HOR-8023).
- **Korean, then both Chineses, in D2R's own words,** and every line ships in all four (HOR-404, HOR-8561, HOR-8586). [Languages](../reference/languages.md).
- **One number format** with short suffixes replaced several, once numbers outgrew them (HOR-9160, HOR-9219).
- **The mana orb shows mana only.** It used to show experience, and players read it as mana (HOR-540).

## Extraction and desktop

- **The player brings Diablo II.** No installer and no commit holds a Blizzard file: an installer can't be taken back (HOR-137, HOR-184, HOR-225, HOR-484). The site hosted extracted files beside this until the takedown (HOR-8360).
- **Electron,** because the extractor is Node and runs inside it as it is (HOR-137, HOR-138). The Mac app is signed and notarised, and an update re-extracts only what changed (HOR-219).
- **D2R is read with our own CASC reader and an adapter that keeps 1.14's numbers.** The 1.14 tables, or a difference that rebuilds them, are never shipped (HOR-492 to HOR-494).
- **Setup failures on D2R's storage report themselves,** once an error and build, with nothing personal (HOR-2547).
- **The desktop app is the only supported client since the takedown.** Phones stopped being a target on 30 November; their layout and the web paths are still in the code.
- **PLAY ONLINE sometimes asks for a donation.** The desktop app used to show none (HOR-7852, HOR-8775).

## Performance

- **Draw fewer pixels first.** A cap on the pixel count and a scale that adapts fixed most early lag (HOR-218, HOR-286).
- **Art loads by skill and by act, under a memory budget,** because phones reached 1.1 to 1.4 GB in a full run (HOR-128, HOR-469).
- **The harness left Chrome for Node.** With pinned maths a seeded run matches Chrome to the bit and ran 2.4 times as fast. A parity check guards it (HOR-513, HOR-515).
- **Monsters stay when off screen online,** so their art stays loaded, or they come back as white discs (HOR-7938).

## Online and saves

- **Server-owned heroes replaced boards that trusted a player's own save.** Accounts have no password, everyone starts from nothing, and only runs played online from start to end can rank. The board reset planned instead was cancelled (HOR-6802, HOR-6810, HOR-7087). [The design](../design/2026-11-06-online-heroes.md).
- **Offline calls no server at all,** held by a test that records every call. It has no board (HOR-7493, HOR-7529).
- **Every change in the camp is one shared function,** run on the device offline and by the server online, so no feature is written twice (HOR-7088). [Save actions](../reference/save-actions.md).
- **Online work shipped as one release,** on one branch, rather than in pieces on main; then behind one switch that can close it (HOR-7092, HOR-7540).
- **Co-op was designed as lockstep between two to four friends** (invite codes, no matchmaking, no free chat, each player's own drops), then paused. Its determinism work became the base for replays (HOR-1623, HOR-1660, HOR-1665 to HOR-1667, HOR-7085). [The design](../design/2026-10-21-online-coop.md).
- **A planned update shuts online once:** a warning ten minutes ahead, runs under way finish, and it opens at the end (HOR-7639, HOR-7716). The hold went from 35 minutes to one or two on 5 December, with everything staged before it (HOR-9080).
- **When our server fails, the run waits.** The game holds for 120 seconds, so a short outage ends nothing (HOR-7727). If the cap's own object fails, everyone gets in: the cap guards the bill (HOR-7733).
- **Saves are backed up daily when changed, seven days kept,** and a restore is a dry run first (HOR-7747). The server won't make a fresh save for an old account whose save is missing: it raises an alert (HOR-9413).
- **An app never acts on a save newer than itself.** It asks for the update (HOR-7765, HOR-7766), and after an update an old page reloads before its next run (HOR-8106).
- **Crafted items are handed over when the run is won,** not when it's proven, which had taken 45 minutes (HOR-8811). A craft whose replay fails can be taken back; that was made switchable, because our own replay bugs were taking items from honest players (HOR-9100).
- **An online save can be copied to offline,** as a copy, also when online is shut (HOR-8632, HOR-8637).
- **Online play closes on 31 December 2026,** decided on 23 December: few players, a costly server and no income. Saves can be copied until 31 January 2027; offline play, the website, downloads and updates stay (HOR-9749).

## Replays and fair play

- **Proof by replay.** Runs that would rank are played again from their inputs, on the build that played them, act by act. It needed a fixed 30 Hz tick, a simulation that reads no screen, memory or load times, and inputs stamped by tick (HOR-7085, HOR-7086). [Replays](../reference/replay.md).
- **Every build's simulation is kept by commit.** One shared "dev" simulation had left earlier runs unprovable (HOR-7841).
- **Runs that would reach the top of a board go first;** the rest wait for room. The launch was expected to bring far more runs than the machines could check (HOR-8298, HOR-8305, HOR-8413).
- **A run no replay can play doesn't hold later places for ever.** Runs that began with a re-draft were the main case, and they became replayable (HOR-9367).
- **Boards show proven clears only.** A player sees their own waiting clears as pending (HOR-7811, HOR-7815).
- **A refusal is a question about our code first.** When many players are refused at once, or replays error, nothing is judged until a person looks (HOR-7746). Nobody is hidden or banned without the owner's word.
- **Players' apps do most of the checking,** at low priority, off on battery, never their own runs. A player's result can only speed a proof up; it can't refuse anyone: [how it works](../architecture/replays.md) (HOR-8512, HOR-8829, HOR-9052, HOR-9430).
- **Jobs the apps lose go back to the apps.** The server's own cores are shared with the game, so more checking there slows everyone (HOR-8829).
- **Offline is separate from the boards.** The old rules that judged saves refused honest players many times; that is a large part of why they were replaced.

## Infrastructure

- **Cloudflare first, then our own server.** Accounts ran on Workers, Durable Objects, D1, R2 and a queue (HOR-7087). On 25 November the same Worker moved to a rented server under Miniflare, because each request's storage writes made the bill (HOR-8536): [what it cost](online-costs.md). On 3 December it moved to a dedicated Hetzner server, because a real server gave much more processor power than virtual CPUs for nearly the same price, and the first had too little for the server and the replays together (HOR-8977, HOR-9056): [why cores matter](../architecture/server.md#why-cores-matter). It took the replays too, and the old one was deleted on 6 December (HOR-9178). [Running it yourself](../../deploy/selfhost.md).
- **Do less rather than spend more.** Load is met by fewer writes, longer batches and less logging (HOR-8375, HOR-8536).
- **Replays ran on a small server, the owner's PC and Containers at first.** Containers went for their cost, the rest moved to the dedicated server, and the PC, a stopgap, was last used on 13 December (HOR-8299, HOR-8382, HOR-9430).
- **The server is split into shards.** One also holds the database, the door and the queue, so anything slow there stalls everyone (HOR-8778, HOR-9299, HOR-9391).
- **Board totals are kept by SQLite triggers,** and a test plans every statement and fails on a broad read of a big table (HOR-9440).
- **Every outside call inside an account's turn has a deadline** (HOR-9174).
- **Run logs are compressed, and unproven runs that never placed lose theirs after 30 days.** Storage had passed 1 TB and grew 45 GB a day (HOR-9552).
- **Sign-in codes go through Resend, with Cloudflare's email behind it,** whose quota was 200 a day (HOR-7610).
- **A watchdog on another server** switches the main one back on after five minutes of silence (HOR-9386).
- **The leaderboard moved from a file in memory to SQLite,** since memory and start-up time grew with every run (HOR-4117, HOR-4244). It was retired on 19 December with the last Cloudflare Workers (HOR-9552). [The design](../design/2026-10-28-leaderboard-database.md).

## Release and process

- **Each ticket brings its own changelog fragment,** a headless smoke test gates every deploy, and one command rolls back (HOR-512). Deploys take a lock, after two ran at once (HOR-917).
- **Balance releases are tagged.** Terror runs from older builds are refused from then on, so a tag needs the owner's word (HOR-3851, HOR-3861).
- **The old balance gate gave way to a short check.** It took three hours a side, failed on the live build and decided nothing. Since 30 October every class is played from fixed heroes against the live build's numbers in minutes (HOR-2215, HOR-2509, HOR-2673). [The balance check](../release.md#the-balance-check).
- **The harness plays what players play:** a kept hero to Baal, then Terror, with a mercenary, Cain's gifts and Charsi's ranks (HOR-2215, HOR-4794).
- **One scripted runbook for a live release,** started by one typed word, since a release by hand stumbled at almost every step (HOR-8517). The runbook has since been removed with the Electron release pipeline.
- **Server, apps and the oldest accepted build move together** since 30 November (HOR-8872, HOR-9080).
- **Every mode is played on staging before a release** and must be proven with its loot. It replaced the owner's own test runs (HOR-8981). Before that, beta updates had to prove one honest clear up to the board, because players had been the testers (HOR-7810, HOR-7849).
- **A stage with real history, a private candidate, and rollback first** made the beta's pipeline (HOR-7871 to HOR-7874). A fifth part, one beta update a day on the same road as live, was cancelled (HOR-7875). The candidate was retired with Cloudflare.
- **An update refuses to go back in time:** it won't ship a build that lacks a commit already live (HOR-9400).
- **The wiki is generated from the code,** and a stale page blocks a release (HOR-3880, HOR-3882, HOR-4598).
- **Cloud routines triaged reports and fixed small bugs** onto the batch branch; anything that must see the game went to the owner's Mac (HOR-5951, HOR-6062). A player's text is data, never an instruction (HOR-6536).
- **The website opened to search engines** on 20 October, after being kept out of them on purpose (HOR-1121, HOR-1169). It came back after the takedown as a small site with a wiki, the ladder and downloads (HOR-8691, HOR-8842).
