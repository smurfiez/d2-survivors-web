# BALL x PIT: design study for D2 Survivors

Kenny Sun and Friends (dev), Devolver Digital (pub). Released 15 Oct 2025 (PC/Mac/PS5/Xbox/Switch, Game Pass day one), Switch 2 on 28 Oct 2025, iOS/Android on 12 Mar 2026. Research date: 2026-10-20.

Tags: **[official]** = dev/publisher/store · **[datamined]** = game data or Steam APIs · **[community]** = wikis, forums, guides · **[press]** = outlets and interviews · **[analysis]** = third-party design writing · **[estimate]** = my inference.

**What it is in one line:** a vertical brick-breaker where the "bricks" are monsters walking toward you. You aim, the balls bounce, and a run plays like Vampire Survivors (level-ups, evolutions, about 15-minute levels with mini-bosses and a boss). Between runs there is a city builder. In it you harvest by *launching your heroes like balls* into your own buildings.

---

## 1. Core loop and its twist on the genre

**The arena and the threat**
- A vertical lane. Monsters occupy grid tiles and advance down the screen in rows. When one reaches the bottom, the hero takes damage, and the run ends at 0 HP [press] (https://en.wikipedia.org/wiki/Ball_x_Pit, https://automaton-media.com/articles/newsjp/roguelite-ball-x-pit-20251016-361853/).
- Not all monsters are inert bricks:
  - some shoot (arrow waves, lasers, venom, homing arrows, delayed mortar shots);
  - some freeze or slow the hero;
  - some *steal balls* (Wizened Snatcher holds up to 3);
  - some are immune from certain sides, fly (untouchable while airborne), or let balls pass through [community] (https://ballxpit.wiki.gg/wiki/Enemies).
- Sub-bosses have about 20x a normal enemy's HP [community] (same page).
- The hero moves inside the bottom zone and dodges. Up/down movement was added in the Nov 2025 patch [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1815580768233693).

**Aiming vs auto-fire: the skill expression**
- Fire is Space or Left Click, and F toggles autofire. On a pad it plays as a near-classic twin-stick [community] (https://deltiasgaming.com/?p=382596, https://deltiasgaming.com/?p=379807) [analysis] (https://teletype.in/@takopus/ballxpit).
- Common advice: turn autofire on and focus on movement. Switch it off to plan shots when enemies cluster [community] (https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/).
- Balls bounce off walls, enemies and the back (top) wall, then come back to the hero.
  - A missed ball is never lost; it returns to your inventory [analysis] (https://howtomarketagame.com/2025/12/01/ball-x-pit-my-game-of-the-year-2025/).
  - A ball that slips past you is "wasted until [it hits] a wall and return[s]" [community] (https://deltiasgaming.com/?p=380774).
- **Catching is the main micro-skill.** Standing close to an enemy lets you re-catch the ball almost instantly and re-fire it: "If you stand very close to an enemy, you can keep catching the ball off of them" [community] (https://steamcommunity.com/app/2062430/discussions/0/725777098877285578/).
- **Geometry is the second skill:**
  - bank shots;
  - clearing a hole so a ball gets *behind* the enemy line and ricochets between the back wall and the monsters;
  - a crit bonus for hitting a tile from the side or rear [press] (https://rogueliker.com/ball-x-pit-review/);
  - [community] (https://steamcommunity.com/app/2062430/discussions/0/725777098877285578/).
- Many passives and characters change the value of a bounce:
  - Repentant: +5% damage per bounce;
  - Argent Stopwatch: 150% damage, then -30% per bounce;
  - Platinum Dumbbell: a bonus until the ball hits the back wall;
  - Inglorious Hammer: a wall or back-wall hit also strikes a random enemy;
  - [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1830163047266499, https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1840310314342323).
- Game Informer: "There's a happy thrill to charting the physics and trajectory of your fire" [press] (https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking).
- **The designer admits the skill ceiling is low.** "I think there is a bit of a skill curve, but I do think it plateaus pretty quickly… Once you get it, there's not much you can do to improve your play." "It is very much a game about pretending that you're getting better by getting better stats, actually." [press] (https://www.gamefile.news/p/ball-x-pit-x-interview, https://kotaku.com/ball-x-pit-vampire-survivors-balatro-roguelike-2000642155)

**Loadout and level-ups**
- **Slots:** 4 ball slots and 4 passive slots [press] (https://automaton-media.com/articles/newsjp/roguelite-ball-x-pit-20251016-361853/) [analysis] (https://teletype.in/@takopus/ballxpit). After demo feedback the team added "more ball and passive slots" and "higher starting levels of balls" [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1802354289696628).
- **Two kinds of ball:**
  - **Baby balls:** plain, identical, no ability. Their count is set by the Leadership stat.
  - **Special balls:** level 1 to 3 within a run [community] (https://ballxpit.wiki.gg/wiki/Balls).
- **Level-ups:** killed enemies drop gems, which fill XP. Each level-up offers **3 random choices** (a new ball, a passive, or an upgrade to one you own) [press] (https://automaton-media.com/articles/newsjp/roguelite-ball-x-pit-20251016-361853/, https://kotaku.com/ballxpit-devolver-kenny-sun-brickbreaker-indie-2000635720).
- **Re-rolls:** the Gambler's Den gives free re-rolls, and the Casino cuts re-roll cost by 20/40/60% [community] (https://ballxpit.wiki.gg/wiki/Casino).
- **The Fusion Reactor:** a drop the hero must walk over, so the player times the pickup. It offers Fission, Fusion or Evolution (see §2).
  - "Wait until you have two Level 3 balls before collecting them," or it just triggers Fission [community] (https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/).
- **Six stats:**
  - Endurance (HP);
  - Strength (direct ball damage);
  - Intelligence (baby-ball and status damage);
  - Leadership (baby balls per shot);
  - Speed (fire rate and movement);
  - Dexterity (crit).
  - [community] (same guide)

**Run structure**
- 8 levels ("layers"), in this order:
  1. BONExYARD
  2. SNOWYxSHORES
  3. LIMINALxDESERT
  4. FUNGALxFOREST
  5. GORYxGRASSLANDS
  6. SMOLDERINGxDEPTHS
  7. HEAVENLYxGATES
  8. VASTxVOID
  - [community] (https://ballxpit.wiki.gg/wiki/Levels)
- Each level has 2 sub-bosses at checkpoints, then a level boss. Examples: Skeleton King, Icebound Queen, Twisted Serpent, Dragon Prince, The Moon [community] (https://ballxpit.wiki.gg/wiki/Enemies) [press] (https://www.stackup.org/post/review-ball-x-pit).
- Boss phases turn into bullet-hell [press] (https://automaton-media.com/articles/newsjp/roguelite-ball-x-pit-20251016-361853/, https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking).
- **Length:** the Normal par time is about 15 minutes, and it shrinks on the Fast tiers, reaching about 5 minutes at the top tier [press] (https://digitalchumps.com/ball-x-pit-review/) [community] (https://steamcommunity.com/app/2062430/discussions/0/595163560549933673/). "Rarely longer than fifteen minutes" [press] (https://www.nintendoworldreport.com/review/72918/ball-x-pit-switch-review).
- **How it got that length:** the turn-based prototype had "runs [that] were 30 minutes long, just like Vampire Survivors… one playtester who said 'This feels way too long!' So from there, I just halved it, but even that still felt too long, so I added a way to change the speed." (Kenny Sun) [press] (https://www.dexerto.com/gaming/ball-x-pit-creator-reveals-how-the-game-was-almost-something-completely-different-3291825/)
- **The speed button:** 3 game speeds, switchable at any time (R1/RB on a pad) [community] (https://deltiasgaming.com/?p=380774). Some reviewers treat slow/normal/fast as a live difficulty dial [analysis] (https://teletype.in/@takopus/ballxpit).
- **Failure is cheap.** Resources gathered in a run are kept, and there is "ZERO penalty for failing" [community] (https://steamcommunity.com/app/2062430/discussions/0/725777098877285578/). A patch fixed "Retry… caus[ing] resources gained in previous run to be lost" [official] (patch URL above).

**Progression gate (the "gears")**
- A level's first clear *by each character* gives a gear. Gears upgrade the Pit Lift (elevator) to reach the next layer [community] (https://ballxpit.wiki.gg/wiki/Levels).
- Layers need 2, 2, 2, 3, 4, 4 and 5 gears, meaning that many *different characters* must clear the previous layer [community] (https://ballxpit.wiki.gg/wiki/Levels).
- This is the main "play other characters" lever, and the main grind complaint (§9).

**Why the twist works [analysis/estimate]**
- It swaps the survivors-like "walk into the swarm" for "angle into the formation."
- Threats arrive as a readable descending wall, as in Space Invaders or Tetris, not a radial swarm.
- Each ball is a persistent, re-usable projectile whose value depends on where it bounces. Positioning means *where you stand to catch and re-fire*, not just kiting.
- Chris Zukowski calls the structure **Easy-Hard-Easy**: a 10-second easy loop (aim and bounce), a hard 10-28 minute run, and a 10-hour base loop that makes runs easier. He argues it "self-balances" across skill levels [analysis] (https://howtomarketagame.com/2025/12/01/ball-x-pit-my-game-of-the-year-2025/).

## 2. Ball fusion and evolution

**Counts**
- At launch, the Steam store said "over 60 balls" [official] (https://store.steampowered.com/app/2062430/BALL_x_PIT/), and one reviewer counted 64 [analysis] (https://teletype.in/@takopus/ballxpit).
- The wiki now lists 21 base balls and 69 evolved balls [community] (https://ballxpit.wiki.gg/wiki/Balls).
- Updates added 8 balls (Regal), 11 (Shadow) and 11 (Naturalist). The paid DLC adds 24 more [official] (Steam news, below).

**The three Fusion Reactor options** [community] (https://ballxpit.wiki.gg/wiki/Fusion_Reactor)
- **Fission:** no requirement. Gives random upgrade levels to balls and/or passives, or Gold if everything is maxed.
- **Fusion:** takes 2 unfused level-3 special balls and makes one ball with *both* parents' abilities, with a combined name (e.g. "Bleed X Freeze"). This frees a slot.
  - A ball can't fuse with itself.
  - If a pair has an evolution, you *must* evolve instead.
  - The wiki counts **7,836 functionally different fused balls** [community] (https://ballxpit.wiki.gg/wiki/Fusion_Mechanics).
  - A guide says the fused result restarts at level 1 [community] (https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/). This is unverified.
- **Evolution:** fixed recipes of level-3 parts. You pick one from a scrolling list, and it frees a slot. Examples [community] (https://ballxpit.wiki.gg/wiki/Balls, https://www.dexerto.com/gaming/ball-x-pit-evolution-tier-list-3270546/):
  - Burn + Iron = Bomb, and Bomb + Poison = Nuclear Bomb (an evolution of an evolution);
  - Vertical Laser + Horizontal Laser = Holy Laser;
  - Inferno + Storm = Armageddon;
  - Sun + Dark/Time = Black Hole;
  - Freeze + Earthquake/Stone = Glacier;
  - Iron + Ghost/Dark = Assassin;
  - 3-ingredient legends such as Nosferatu and Satan.
  - Some evolutions have several valid recipes.
- **Passives evolve too.** There are 54 base and 17 evolved passives [community] (https://ballxpit.wiki.gg/wiki/Passives):
  - Deadeye's Cross = all four jewelled daggers (a "complete the set" recipe);
  - Deadeye's Cross + Gracious Impaler = Deadeye's Impaler (chained);
  - Turret + Hand Fan = Grotesque Artillery.
  - Passive fusions were added after demo feedback [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1802354289696628).

**Where the system came from** [official] (Kenny Sun, PlayStation Blog: https://blog.playstation.com/2026/01/26/ball-x-pit-the-regal-update-launches-today/)
- Each ball's code had three ability categories: status effects, area-of-effect, and unique effects. Being able to combine status with AoE became fusion.
- Evolutions drew on online guides to the *Doodle God* combination games.
- The wiki models the categories as Status, AoE and Spawn, with trigger rules: Spawn fires on-hit/on-damage, AoE on-damage, and Status triggers nothing further [community] (https://ballxpit.wiki.gg/wiki/Fusion_Mechanics).
- [estimate] This is why fusion is open-ended without a combinatorial explosion of bespoke code. Every ball is a bundle of composable components, and a fused ball is just the union.

**Discovery and the encyclopedia**
- The in-game Encyclopedia fills as you discover evolutions [community] (https://steelseries.com/blog/ball-x-pit-evolutions-and-guide). Completing it gives the "Scholar" achievement [community] (https://ballxpit.wiki.gg/wiki/Achievements).
- Icons were switched to full colour in the first patch [official] (patch notes above).
- But "there's no actual list of them in-game" [community] (a recipe guide; the search summary didn't say which one: https://findingdulcinea.com/ball-x-pit-evolution-recipes/ or https://stevivor.com/guides/ball-x-pit-ball-evolutions-guide-all-ball-combinations/). Players say the encyclopedia is hard to use and rely on wikis [analysis] (https://vaporlens.app/app/2062430/ball_x_pit.md).
- The publisher markets evolutions as content: Steam posts "Five Outstanding BALL x PIT Evolutions" and "Breaking BALL x PIT" [official] (https://store.steampowered.com/news/app/2062430).

**Why players love it**
- Fusion is "the creative heart of the game, and it's a lot of fun" [press] (https://rogueliker.com/ball-x-pit-review/).
- The action is at its best "when you hook together balls, character traits, and perks" (GameSpot, via search summary) [press] (https://www.gamespot.com/reviews/ball-x-pit-review-off-the-wall/1900-6418436/).
- Some find it "real simple stuff" [press] (https://monstervine.com/2025/10/ball-x-pit-review/).

## 3. The base-building meta (New Ballbylon)

**The loop**
- After every run, won or lost, you ride the elevator back to New Ballbylon [press] (https://en.wikipedia.org/wiki/Ball_x_Pit).
- You spend Gold, Wheat, Wood and Stone, plus **blueprints** found in specific levels, to place buildings on a free-form grid.
- Buildings unlock characters or give permanent stats. The wiki lists about 84 buildings; the store says "over 70" [community] (https://ballxpit.wiki.gg/wiki/Buildings) [official] (Steam store).

**Harvest: the core verb reused**
- You *launch your heroes like balls* across the base. "For every bounce against a resource they harvest some of that type" [press] (https://www.nintendoworldreport.com/review/72918/ball-x-pit-switch-review).
- Buildings are also *constructed* by bouncing heroes off them, which spends build points [community] (https://ballxpit.wiki.gg/wiki/Buildings).
- Kenny Sun: he wanted meta-progression to fit the core gameplay, unlike the plain resource UI of other survivors-likes. "Buildings could act like bricks in gameplay," and "I wanted this section to stay thematically relevant to the core gameplay." Inspirations: *Loop Hero* and *Metal Gear Solid V* [official] (https://blog.playstation.com/2026/01/26/ball-x-pit-the-regal-update-launches-today/), and *Cult of the Lamb* [press] (https://www.escapistmagazine.com/news-kenny-sun-on-the-happy-chaos-of-ball-x-pit/).
- Layout matters. Gathering buildings' effect zones touch resource tiles, and players build U-shapes or rings so heroes keep ricocheting between nodes [community] (https://www.dexerto.com/wikis/ball-x-pit/best-base-layout/, https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/).
- The Captain's Quarters gives +1 to any stat building that overlaps its zone [community] (https://ballxpit.wiki.gg/wiki/Buildings).

**Building families** [community] (https://ballxpit.wiki.gg/wiki/Buildings)
- **Economy:** Wheat, Wood and Stone tiles, Farm, Lumberyard, Stone Mine, Gold Mine.
  - Market: sell resources for gold.
  - Watch Tower: longer harvest clock.
  - Road Keeper: faster heroes during harvest.
  - Spa: pay gold to harvest again.
- **Warfare, stats:**
  - six +1-to-+5 stat buildings (Clinic for Endurance, Barracks for Strength, Consulate for Leadership, Schoolhouse for Intelligence, Shoemaker for Speed, Gunsmith for Dexterity);
  - six *infinitely upgradeable* stat buildings, whose build-point cost caps at 1050;
  - six "stat scaling" buildings that raise each stat's scaling grade from **E to S**.
- **Warfare, general:**
  - Jeweler: higher starting ball level;
  - Matchmaker: two heroes in one run;
  - Gambler's Den and Casino: re-rolls;
  - Adventurer's Guild: Endless Mode;
  - War Room: auto-runs;
  - Guild Hall: re-roll heroes' harvest upgrades.
- **Trophies:** 8, awarded on a level's first clear and scaling with every character clear (see §6).
- **Housing:** one house per hero, which unlocks that hero. Houses are upgraded by the hero's permanent level, not by resources.

**Idle drift is deliberate**
- **Workers:** a hero assigned to a gathering building makes it produce automatically. The Worker's Guild keeps production going while the game is closed (up to 24 h, at a reduced rate). The Gatherer's Hut auto-launches its worker [community] (https://ballxpit.wiki.gg/wiki/Buildings).
- **War Room:** assign a hero who has cleared a level, and it "completes" that level on a real-time timer (12 to 30 min) for Gold and resources. It gives no XP [community] (https://ballxpit.wiki.gg/wiki/War_Room).
- **The auto-play heroes:** the Cogitator auto-picks upgrades, and the Radical plays the whole run itself (§4).
- Kenny Sun: "I kind of like the idea of having it start off as one thing and then slowly evolve into an idle game… Like, the more you play, the less you play… We just thought it was funny." "Vampire Survivors is all about not playing the game." [press] (https://www.gamefile.news/p/ball-x-pit-x-interview)

**Safety rails**
- Dismantling refunds 100%, and it is "literally impossible to brick your town" [community] (https://ballxpit.wiki.gg/wiki/Buildings, https://steamcommunity.com/app/2062430/discussions/0/725777098877285578/).
- Space is plentiful.

**The designer's own framing** [press] (https://gamerant.com/interview-ball-x-pit-classes-base-building-twitch-devolver-digital/)
- "Mostly because I like base building."
- "The base building section serves to give the player a break between each round of intense combat."
- "The base building is broader than deep, since it mostly serves a supporting role."
- "As you unlock classes, you also gain more workers for your base."

**Praise**
- "A fantastic little palette cleanser… losing to a level boss isn't a total waste of time" [press] (https://rogueliker.com/ball-x-pit-review/).
- "A devilishly brilliant loop," and "this proved to be essential in surviving my later runs" [press] (https://www.nintendoworldreport.com/review/72918/ball-x-pit-switch-review).
- Zukowski: the adjacency bonuses come from Loop Hero, and flinging heroes "echoes the core mechanic" [analysis] (howtomarketagame URL above).

**Criticism**
- GameSpot's "Bad" list calls town building "a mundane task" that breaks momentum (via search summary) [press] (https://www.gamespot.com/reviews/ball-x-pit-review-off-the-wall/1900-6418436/).
- Steam reviews: "Base building is unengaging and time-consuming" (weight 0.11) [analysis] (https://vaporlens.app/app/2062430/ball_x_pit.md).
- Late-game town building can feel stale [press] (https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking).
- The Kotaku reviewer spent less time on the base than the game seems to want, because the brick-breaking is "very hard to put down" [press] (https://kotaku.com/ballxpit-devolver-kenny-sun-brickbreaker-indie-2000635720).

## 4. Characters

**Roster**
- 16 heroes at launch, plus the False Messiah, a Twitch-only (PC) hero who copies another hero's ability while the audience votes.
- Updates added 2 heroes each: Regal (Jan 2026), Shadow (Apr 2026) and Naturalist (Aug 2026). That makes **23 playable heroes** [community] (https://ballxpit.wiki.gg/wiki/Characters).
- The paid DLC *Risen Ballbylon* (12 Nov 2026) adds 8 more [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1844115010499209).
- Only the Warrior starts unlocked. Every other hero is unlocked by **building their house from a blueprint** dropped in a specific level [community] (https://ballxpit.wiki.gg/wiki/Characters, https://www.dexerto.com/wikis/ball-x-pit/all-characters-how-to-unlock-them-2).

**Each hero breaks one rule** [community] (https://ballxpit.wiki.gg/wiki/Characters, https://commonsensegamer.com/ball-x-pit-all-characters-guide-how-to-unlock-starting-ball-for-each/) [official] (Steam news)

| Hero (starter ball) | Rule it breaks | House (level found) |
|---|---|---|
| Warrior (Bleed) | none: the baseline | start |
| Itchy Finger (Burn) | fires 2x as fast and constantly, moves while firing, scattered aim | Sheriff's Office (Bone) |
| Repentant (Freeze) | +5% dmg per bounce; balls hitting the back wall fly back through enemies | Haunted House (Snowy) |
| Cohabitants (Brood Mother) | every ball has a mirrored twin at half damage | Cozy Home (Bone) |
| Cogitator (Vertical Laser) | **picks your upgrades for you** | Villa (Snowy) |
| Embedded (Poison) | balls pierce enemies until they hit a wall | Veteran's Hut (Snowy) |
| Shade (Dark) | fires from the *back* of the screen; 10% base crit | Mausoleum (Liminal) |
| Shieldbearer (Iron) | a large shield bounces balls back; shield bounces double damage | Iron Fortress (Fungal) |
| Spendthrift (Vampire) | fires every ball at once in a wide arc | Mansion (Fungal) |
| Juggler (Lightning) | lobs balls to a target point; they only bounce after landing | Theater (Gory) |
| Empty Nester (Ghost) | no baby balls; each shot fires several copies of a special ball | Single Family Home (Snowy) |
| Flagellant (Egg Sac) | balls also bounce off the *bottom* of the screen (Kenny's favourite, per Game File) | Monastery (Gory) |
| Makeshift Sisyphus (Earthquake) | no direct hit damage; AoE and status damage x4; no baby balls | Rocky Hill (late game) |
| Physicist (Light) | gravity pulls balls toward the back, curving their paths | Laboratory (Fungal) |
| Tactician (Iron) | **turns the game turn-based**: the original prototype ("That was the way it was played") | Captain's Quarters (Smoldering) |
| Radical (Wind) | **plays the whole run by itself** | Campground (Heavenly) |
| Falconer (Lightning) | two falcons fire from the screen's sides | Falconry Hut (Regal) |
| Carouser (Charm) | a gravity field bends trajectories; returning balls orbit the hero | Party House (Regal) |
| Tunneller (Earthquake) | balls wrap through the top and bottom edges | Stone Domain (Shadow) |
| Tiptoer (Horizontal Laser) | undetectable by non-boss enemies, but much less HP | Hidden Temple (Shadow) |
| Ballbearer (Stone) | 2x ball slots, 0 passive slots | Ball House (Naturalist) |
| Hoary Hoarder (none) | 2 ball slots, the rest become passive slots | Unstable Tower (Naturalist) |
| DLC: Sentinel / Stonewaller / Right Hand Man | aims any direction / first wall hit warps to the other side / 2x damage off the right wall, 0.5x off the left | Risen Ballbylon |

**Pairing: the Matchmaker**
- The Matchmaker building (blueprint in FUNGALxFOREST; 200 Wheat, 40 Wood) lets you bring **two heroes into one run**. Their abilities combine into one playable entity, you start with both starter balls, and *both* heroes get the full XP [community] (https://ballxpit.wiki.gg/wiki/Matchmaker).
- Upgrades raise the second hero's starting ball to level 2, then 3. The Jeweler does the same for the main hero. Not all pairs are allowed.
- Popular pairs: Itchy Finger + Repentant (two level-3 starters, so Burn + Freeze give an instant "Frozen Flame" evolution) and Sisyphus + Juggler [community] (https://commonsensegamer.com/best-dual-character-combinations-in-ball-x-pit/).
- One reviewer calls it "a really cool feature, but it makes the game too easy" [press] (https://monstervine.com/2025/10/ball-x-pit-review/).

**Permanent hero levels**
- 1 kill = 1 XP. Each level gives +2 or +3 base stats.
- Harvest upgrades come at levels 3, 6 and 10, with a choice of 2 (e.g. Wood Master or Stonepiercer).
- Housing abilities come at levels 4, 7 and 9. Example: the Tactician's house buffs overlapping stat buildings.
- [community] (https://ballxpit.wiki.gg/wiki/Character_Level_Mechanics, https://ballxpit.wiki.gg/wiki/The_Warrior)
- Even unused heroes help everyone through global stat buildings and trophies, so rotating heroes strengthens the whole roster [community] (https://deltiasgaming.com/?p=380774).

**Designer intent**
- "I tried to design mechanics for them that change the way you play the game, adding some variety to the combat" [press] (Game Rant URL above).
- The heroes were designed as ideas came to him [press] (Escapist URL above).
- On the Cogitator: "Like having a character that picks upgrades for you, I feel like it's not a thing you really see in games." "I definitely felt like I was kind of playing jokes on the player." [press] (https://www.gamefile.news/p/ball-x-pit-x-interview)

**Criticism**
- "Not remotely balanced against each other" (PC Gamer, via search summary) [press] (https://www.pcgamer.com/games/roguelike/ball-x-pit-review/).
- "The repetitive feel… having to level up all of your underpowered characters" [press] (https://rogueliker.com/ball-x-pit-review/).
- The auto-play heroes perform poorly at the top tiers [community] (https://steamcommunity.com/app/2062430/discussions/0/694247195298249544/).

## 5. Juice and feel

**Scale of the chaos**
- The team made the game fire a new ball every second for an hour, reaching **3,000+ balls**: "It didn't break the game, but at that point, the screen was just a beam of light" [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772413595).
- Kenny Sun on how chaos still feels controlled: "99% happy accident" [press] (https://www.escapistmagazine.com/news-kenny-sun-on-the-happy-chaos-of-ball-x-pit/).

**The audio is the most deliberate legibility tool**
- Kenny Sun's write-up [official] (https://kennysun.com/game-dev/the-sound-design-of-ball-x-pit/):
  - Each ball has its own sound, and most effects have 6 variations.
  - Library sounds were sped up 2-3x to be "quicker and snappier."
  - The goal was to keep a mix of hundreds of balls "manageable and readable": "the overall texture of the mix was more important" than any single sound.
- **Techniques:**
  - short sounds with minimal tails, highs and lows trimmed, some kept in mono;
  - **2-4 simultaneous instances per gameplay sound, with a 40-100 ms cooldown**;
  - **FMOD sidechain ducking**: important sounds (bosses, special balls) duck unimportant ones (baby balls, the hero's own shooting);
  - **fake spatialization**: EQ and pan by screen position, distant balls lose their high end, and horizontal panning is exaggerated.
- **Base sounds:** each building is built from material "SFX palettes" (metal, wood, cloth, straw) for pick-up, place and hover, with EQ by building size (small buildings lose low end, large ones gain it). This gives distinct sounds without hand-designing each building.
- Monsters *chant* louder as their numbers on screen grow, which sells them as an army and doubles as a threat-density cue [analysis] (https://exalclaw.com/2025/10/21/ball-x-pit-chanting).
- Another reviewer praises the sound as informative and pleasant "despite around 100 ball-brick/wall hits per second" [analysis] (https://teletype.in/@takopus/ballxpit).
- Amos Roddy's score gives each level its own track [press] (https://mobalytics.gg/news/guides/ball-x-pit-review). It is now on a zoetrope vinyl [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1846018067944382). It was nominated for IGF Excellence in Audio [press] (Wikipedia).

**Visual feedback**
- Game Informer: "the satisfying pop as each enemy clears from the field"; "building the perfect combo is intensely gratifying" [press] (https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking).
- Zukowski singles out the slot-machine-like payoff when a ball gets *behind* the enemy line and rattles between the monsters and the back wall [analysis] (howtomarketagame URL).

**Readability levers**
- Enemies sit on a grid and advance in rows, so the threat state is spatially discrete [estimate].
- Options [community] [analysis] [press] (https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/, https://teletype.in/@takopus/ballxpit, https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking):
  - damage numbers can be turned off;
  - the CRT filter, vignette and chromatic aberration are optional;
  - a hitbox display option.
- Players use the 3 game speeds to slow down when the screen gets busy (same guides).
- **Speed-up as quality-of-life:** the speed toggle applies to harvests too, and a patch fixed "Speeding up harvests… [giving] less resources" [official] (patch notes).

**Art direction**
- 2.5D: low-poly 3D with pixel-art textures, a desaturated grim-dark palette, and 3D models for the base [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1801617199441576).
- "The change in color palette is mostly because I had the budget to hire a team" [analysis] (howtomarketagame URL).
- Zukowski argues the darker style fits Steam tastes better than Sun's earlier cute games (same).

**Where the juice fails**
- Late runs have so many particles that "it's genuinely hard to see what's happening" [press] (a review found by search, probably https://checkpointgaming.net/reviews/2025/10/ball-x-pit-review-fusion-frenzy/; the site refused fetches) [analysis] (howtomarketagame).
- Many effects share similar colours [press] (https://mobalytics.gg/news/guides/ball-x-pit-review).
- "The pixelated art style doesn't really support the level of precision dodging needed" in bullet-hell boss phases [press] (Game Informer).
- Level-up and evolution animations "take longer than playing," and level-up screens can't be skipped [community] (https://steamcommunity.com/app/2062430/discussions/0/694247195298249544/) [analysis] (Vaporlens).

## 6. Difficulty and replay

**Gears: per-hero clears gate the next layer** (see §1)
- Clearing VASTxVOID with 8 heroes unlocks New Game+ [analysis] (https://teletype.in/@takopus/ballxpit) [community] (https://ballxpit.wiki.gg/wiki/Levels: "All New Game+ levels require 8 gears each").

**Speed tiers: Fast to Fast+9**
- Clearing a level on Normal unlocks Fast for it, then Fast+2 and so on up to Fast+9 [community] (https://steamcommunity.com/app/2062430/discussions/0/595163560549933673/, https://www.resetera.com/threads/ball-x-pit-ot-the-balls-cometh.1325503/page-16). A clear also counts for every lower tier.
- Higher tiers spawn more rows per second and "enemy damage definitely scales" [community] (https://steamcommunity.com/app/2062430/discussions/0/725777098877449204/).
- The par timer falls from about 15 to about 5 minutes [press] (https://digitalchumps.com/ball-x-pit-review/).
- A "New Game+ bracket also opens up for every stage, making them harder but also retaining the additional speed options" [press] (same).

**The completion grid, made literal through Trophies** [community] (https://ballxpit.wiki.gg/wiki/Buildings)
- There is one Trophy building per level, each giving a global bonus:
  - Bone: status power
  - Snowy: AoE power
  - Desert: crit
  - Shroom: HP
  - Gory: ball speed
  - Smoldering: baby-ball damage
  - Heavenly: passive power
  - Void: base damage
- **Each trophy grows with every (hero x speed tier x NG+ tier) clear of its level.** Non-base clears count 1/10.
- The theoretical maximum is **261.8x** the base bonus: 22 heroes x 1, plus 22 x 10 Fast tiers x 0.1, plus 9 NG+ tiers x 22 x 11 x 0.1. With the False Messiah it is 273.7x.
- [estimate] That implies a grid of about 22 heroes x 11 speed tiers x 10 NG tiers x 8 levels = about **19,360 cells**, each a small permanent reward. A Steam player wrote: "the various buildings that increase stats with each level complete add up after awhile" [community] (https://steamcommunity.com/app/2062430/discussions/0/595163560549933673/).

**Achievements: 63 in the base game** [datamined] (Steam appdetails API: https://store.steampowered.com/api/appdetails?appids=2062430) [community] (https://ballxpit.wiki.gg/wiki/Achievements)
- 8 level clears;
- 8 "Conquered" (each level with **10 different heroes**);
- 16 hero masteries (every level with one hero, e.g. "True Warrior");
- evolution and fusion achievements (Satan, Nuclear Bomb…);
- 10 resource achievements and 14 base-building achievements (Trophy, S Rank…);
- Scholar (full encyclopedia);
- "Ballbylon Has Risen" (finish).
- The wiki lists 19 more for the DLC, including "Dominated": each DLC level with **30 heroes**.
- Players complain the free updates added no new achievements [analysis] (Vaporlens).

**Endless Mode** (Regal Update, 26 Jan 2026)
- "Each level can now be pushed as far as you can handle, continuing indefinitely as long as you manage to stay alive once finishing the boss" [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1822556746167502).
- It is gated behind the Adventurer's Guild blueprint (Snowy; 1000 Gold, 200 Wheat, 150 Wood) [community] (https://www.dexerto.com/wikis/ball-x-pit/endless-mode/).
- Before that, Kenny had said an endless mode "would be interesting to explore in the future" [press] (Dexerto interview).

**Leaderboards:** Steam leaderboards, and per-hero leaderboards added in the demo [official] (Steam store; https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772480280).

**Time to finish**
- About 20 h to finish the campaign [analysis] (teletype). PC Gamer got about 20 h of fun "before the unlocks slowed" (via search) [press].
- All achievements in about 37 h [community] (Steam beginner thread).
- About 4 runs (1.5 h) to beat the first boss [analysis] (howtomarketagame).

**The difficulty curve falls**
- "Each run is objectively easier than the last," and around 15 h in it can feel "too easy" [analysis] (teletype).
- At the top end the complaint flips: "Beating levels comes down to more RNG than skill" at Fast 5-9 and NG+ [community] (https://steamcommunity.com/app/2062430/discussions/0/694247195298249544/).

## 7. Reception and numbers

**Steam reviews** (all languages, live API, 2026-10-20) [datamined] (https://store.steampowered.com/appreviews/2062430?json=1&language=all&purchase_type=all&num_per_page=0)
- **27,704 reviews, 26,371 positive (95.2%), "Overwhelmingly Positive."**
- English only: 16,898 reviews, 95.6% [datamined].
- The store page shows the last 30 days as Very Positive (92% of 530) [official] (Steam store).
- The demo had 96% positive across 700+ reviews [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1802354289696628).

**Critics**
- **Metacritic:** PS5 88, Switch 89, PC 84 [press] (Wikipedia).
- **OpenCritic:** Top Critic Average 86, 91% recommend, 98 reviews [press] (https://opencritic.com/game/19209/ball-x-pit).
- **Scores:**
  - IGN 9
  - Game Informer 8.75
  - Nintendo Life 9
  - Jimquisition 9.5
  - NWR 9.5
  - Digital Chumps 9
  - PC Gamer 80
  - Eurogamer 4/5 ("a voguish spin on an Atari classic - and it rules")
  - GameSpot 7
  - GamesRadar+ 3.5/5
  - MonsterVine 4.5/5

**Sales**
- 100k in about 24 h, 400k in week 1, 750k in about 3 weeks, 1M in about 6 weeks, 2M in about 10 months [press] (https://wnhub.io/news/investment/item-51689).
- 300k in 5 days [press] (https://www.pcgamer.com/games/roguelike/ball-bouncing-city-building-off-the-wall-roguelike-ball-x-pit-is-a-huge-hit-selling-300-000-copies-in-just-its-first-five-days-on-sale/).
- Week-1 official numbers: 400,000+ units, 4,000+ reviews, **34,000+ peak concurrent**, 1.3M+ hours watched on Twitch, 1,400 streamers used the Twitch integration, 80,000 polls [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1814309641414927).
- Dec 2025: "1,000,000 seekers have played" [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1817483467049022). Press called it 1M sold. Note that Game Pass blurs players vs sales.
- Sep 2026: "One year after release, 2M copies sold" [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1844115010499209).

**Expectations and revenue**
- Devolver expected **300k in year one**. There were 250k wishlists at launch; "we never shoot for the stars" (Nigel Lowrie, GamesIndustry.biz via) [press] (https://gonintendo.com/contents/56013-ball-x-pit-more-than-tripled-devolver-digital-s-full-year-sales-expectations-in-just).
- Devolver's revenue from new games was $37.9M (+218% YoY), with BALL x PIT the standout [press] (https://wnhub.io/news/finance/item-50547).
- AppMagic estimates about $9.8M on Steam early (over $1M on day one) and a DAU peak above 200k on 26 Oct 2025 [press] (https://appmagic.rocks/blog/BallxPit-10M-Steam). Another estimate: over $11M at 750k copies [press] (https://mezha.ua/en/news/ball-x-pit-mobile-308831/).

**Concurrent players**
- 15k+ on day 1 [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388943586).
- **All-time peak about 35.3-35.4k** (Oct 2025) [datamined] (https://steamcharts.com/app/2062430, https://tracker.gg/population/steam/2062430).
- 1,185 online at the time of writing [datamined] (https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=2062430).

**Pre-launch**
- Revealed at Summer Game Fest 2025, and Devolver gave its whole showcase to it [press] (https://www.pcgamer.com/games/action/i-can-see-why-devolver-dedicated-its-whole-show-to-ball-x-pit-its-like-ataris-breakout-meets-vampire-survivors-and-the-demo-is-curing-my-roguelike-fatigue/).
- The demo drew 165k players and 116k wishlists in its first ~10 days, with "DOZENS of hours per player," and demo progress carried over to the full game [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1802354289696628, https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772480280).

**Awards** [press] (https://en.wikipedia.org/wiki/Ball_x_Pit)
- **Won:**
  - NY Game Awards 2026 Excelsior Award;
  - Ultra Game Awards 2025 Best Innovation and Best Independent Game.
- **Nominated:**
  - The Game Awards 2025 Best Independent Game (lost to Clair Obscur) (https://www.techradar.com/gaming/gaming-industry/the-game-awards-2025-winners-list-clair-obscur-expedition-33-makes-history-as-it-takes-home-9-awards-including-game-of-the-year);
  - GDC Awards 2026 Best Debut, Best Design and Innovation (Best Design went to Blue Prince) (https://nintendowire.com/news/2026/03/13/blue-prince-wins-best-design-at-game-developers-choice-awards-2026/);
  - IGF 2026: Seumas McNally Grand Prize honourable mention, Excellence in Audio nominee;
  - BAFTA 2026 Game Design;
  - Steam Awards 2025 Best Game on Steam Deck finalist (Hades II won) (https://fullcleared.com/news/the-2025-steam-awards-winners-revealed/);
  - Gayming Awards 2026 GOTY (https://gaymingmag.com/2026/05/gayming-awards-meet-the-nominees-game-of-the-year-award/).

**Post-launch content through Oct 2026** [official] (https://store.steampowered.com/news/app/2062430; individual posts in Sources)

| Date | Release | Contents |
|---|---|---|
| 5 Nov 2025 | Bug-fix patch | about 60 fixes and QoL changes |
| 26 Jan 2026 | Regal (free) | 2 heroes, 8 balls, 3 passives, 3 buildings, **Endless Mode**, 6 languages |
| 12 Mar 2026 | iOS/Android | free to try with no ads, $9.99 unlock, no microtransactions, all updates included |
| 27 Apr 2026 | Shadow (free) | 2 heroes, 11 balls (time-themed), 4 passives, the Guild Hall |
| 6 Aug 2026 | Naturalist (free, final free update) | 2 heroes, 11 balls, 5 passives, $10 sale |
| 12 Nov 2026 | **Risen Ballbylon** (paid, $6.99) | needs the base game finished; the story goes *up* into the floating old city; 4 battlefields with new bosses, 40+ enemies, 45 passives, 8 heroes, 24 balls, 20 buildings, a new **Crystal** resource |

- Gematsu first reported 6 Nov for Risen Ballbylon; the official Steam post says 12 Nov (https://www.gematsu.com/2026/09/ball-x-pit-expansion-risen-ballbylon-announced).
- Before release, Kenny had said post-launch content "wasn't enough to make anything super substantial, so it didn't make sense for a paid expansion" [press] (Dexerto interview). The paid DLC came a year later.

## 8. Developer intent

**Origin** [official] (https://blog.playstation.com/2026/01/26/ball-x-pit-the-regal-update-launches-today/) [press] (Escapist, Dexerto, Game Rant)
- Nov 2021: on the subway, Kenny Sun saw an ad for *Punball* (Habby), "a roguelike take on *Holedown*." He played past his stop, and "I knew that the core of the game had something special… a few weeks later, I decided to make a version of my own."
- **Punball** was turn-based and full of timers and energy bars [analysis] (teletype). It spiked past $3M of in-app revenue in Nov 2021, then faded. AppMagic blames its turn-based core sitting awkwardly between mid-core and casual players [press] (AppMagic). Sun says he wouldn't recommend it [press] (Escapist).
- **Feb 2022:** Sun played *Vampire Survivors* and switched the game to real time. "The moment I played it in real-time, I knew I'd made the right choice" [press] (Dexerto); "immediately the gameplay clicked" [official] (PS Blog). The Tactician hero keeps the turn-based mode alive.
- Arkanoid "wasn't really an inspiration, but rather games that were inspired by it." "There was never a choice about more conventional combat systems; the ball mechanics were the starting point." He also drew on games with a "one more round" feeling [press] (Game Rant).
- "I studied Vampire Survivors, Peglin, and Loop Hero a bit but mostly played them for fun." Base building drew on Loop Hero, Cult of the Lamb and MGSV; evolutions drew on Doodle God [analysis] (howtomarketagame) [press] (Escapist) [official] (PS Blog).
- I found no evidence that Sun cited *Ballz* or his own *Mr. Sun's Hatbox* (2023, Raw Fury) as inspirations. The mobile lineage he names is Holedown and Punball.

**Process**
- "I usually design by intuition, constantly playing and adjusting based on feel." "I don't think anything really was nailed down when I started." [press] (Escapist)
- **Cut:** "There was a pretty extensive pet system I cut… I don't think it'll make a comeback." [press] (Escapist)
- **Pacing:** 30-minute runs were halved, then a speed control was added, all after one playtester's comment [press] (Dexerto).
- He was building fast enough that the publisher asked him to *slow down* [press] (Stephen Totilo: https://x.com/stephentotilo/status/1986577908710748467).
- **Team:** "This was my first time really leading a team." The core team was 6 collaborators:
  - Sergio "Bini" Alcelay (3D);
  - Fernando Labarta Martin (VFX and shaders);
  - Mohammed Bakir Khawam (pixel textures);
  - Lisa Fasol (concepts);
  - Luka Parascandalo (icons, UI, portraits);
  - Amos Roddy (music).
  - It is "the culmination of everything I've done" in a decade [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1801617199441576).
- **Twitch integration** (viewers vote on upgrades and fusions, curses and blessings, the False Messiah) "was something that Devolver pitched to me" [press] (Game Rant) [official] (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813041031376340).

**Philosophy, and some ambivalence**
- "The more you play, the less you play." "It is very much a game about pretending that you're getting better by getting better stats." "I definitely felt like I was kind of playing jokes on the player." [press] (Game File)
- "The positive-seeming words that people use - 'addictive', 'dopamine rush', 'problem' - don't make me feel like I've made something that has had a positive impact on the world." [press] (Escapist)
- To Bloomberg: "I think the response has been a bit too positive." [press] (via Kotaku)

**No postmortem**
- His blog promised development posts, but the only one so far is about sound design [official] (https://kennysun.com/).
- I found no GDC 2026 talk. GDC appears only as award nominations.
- A Reddit AMA ran on r/xbox on 17 Oct 2025 [official], but I couldn't retrieve its text (Reddit blocked the fetch).

## 9. Criticisms

1. **Repetition, especially late.** "The repetition has a danger of sapping at least some of the fun in the later game" (Game Informer). This is the top Steam complaint (weight 0.27; players say it sets in after 6-40 h) [press] [analysis] (Game Informer; Vaporlens).
2. **Gear gating forces re-clears with weaker heroes.** "Every level has to be beaten several times with different characters" (Game Informer). "You've got to grind their stats one at a time" (Rogueliker). "The meta game… spread just a little bit too thin" [press].
3. **A low skill ceiling and shallow decisions.**
   - "Neither half requires much in the way of strategy or skill… every part of actually playing this game is simplistic and repetitive"; "seeing the numbers go up"; "cynically designed to prey on players' weaknesses" [press] (https://www.avclub.com/beware-of-falling-into-ball-x-pit).
   - PC Gamer: combat "never particularly complex," with its effectiveness "disproportionate to how much depth" it has.
   - Kenny Sun largely agrees (§1).
4. **Top-tier RNG and balance.** "Beating levels comes down to more RNG than skill." Some balls are "complete and utter trash." The first ball can't be re-rolled. Heroes are unbalanced [community] [press].
5. **Animation and UI drag.** Level-up and evolution screens slow play and can't be skipped. The encyclopedia is hard to use, so players go to wikis [community] [analysis].
6. **Base building is mundane for some.** "A mundane task" (GameSpot), "unengaging and time-consuming" (Vaporlens, 0.11) [press] [analysis].
7. **Bosses.** Some are bullet sponges that punish clear-focused builds (GameSpot), and bullet-hell dodging is imprecise with pixel art (Game Informer) [press].
8. **Visual clutter in late runs** [press] [analysis].
9. **Thin endgame and story.** NG+ is "just a more difficult version of the main game… It's just more pit," and tiers are "so incremental it's difficult to tell" (MonsterVine). There is no story (NWR, Press Start) [press]. A slow, hard start (Vaporlens 0.12) gives way to "too easy" after 15 h (teletype).
10. **Longevity.** About 20 h before the unlocks slowed, "not quite the longevity you might have come to expect from the genre." A PC Gamer writer predicted it "will ultimately burn brightly and then fade away." (Free updates, Endless Mode and the DLC respond to this.) [press]

## 10. Takeaways for D2 Survivors [estimate]

All of section 10 is my inference. It assumes D2 Survivors has: D2 classes and skill trees, rarity-tiered gear, 5 acts with bosses, the Rogue Encampment with its NPCs, gambling, a stash, Normal/Nightmare/Hell difficulties, and endless Terror tiers.

**High-value transfers**

1. **Turn D2's own systems into a fusion and evolution layer, with a recipe book players can half-guess.**
   - BxP works because every ball is a bundle of composable categories (status, AoE, spawn). Make D2 skills composable the same way: element or status, delivery, and spawn or summon.
   - Then use **D2's real synergy table as the evolution recipes.** For example, two maxed synergy partners in a run evolve into an "awakened" skill: Fire Bolt + Fire Ball evolves on meeting Meteor's prerequisites, and Charged Bolt + Lightning turns into Chain Lightning that chains further.
   - Fans will "discover" recipes they already half-know. That is the Doodle God effect, with a lore justification.
   - Generic **fusion** of any two maxed skills covers everything else, the way BxP has 7,836 functional fusions with no bespoke code.
2. **Make Horadric Cube pickups the Fusion Reactor.**
   - A rare drop the player *walks to when ready*, offering Fission (random rank-ups), Fusion (combine two maxed skills) or Transmute/Evolve (a recipe).
   - Timing the pickup is a real decision BxP players learn ("wait until two level 3 balls").
   - Cube recipes are canonical D2: 3 gems upgrade a gem, runes upgrade runes.
3. **Make set items and runewords the passive evolutions.**
   - BxP's Deadeye's Cross (all four jewelled daggers) is literally a set bonus.
   - Complete a mini-set in a run to evolve it (e.g., 2 of 3 Sigon's pieces give the set bonus). Socket runes in order and a runeword evolves.
   - This keeps D2's rarity fantasy inside the run.
4. **Build the encyclopedia BxP should have had.**
   - A "Horadric Codex" kept by Deckard Cain: silhouettes for undiscovered entries, ingredient hints once you've owned one parent, and a filter of "craftable with what I have now."
   - BxP players say its encyclopedia is hard to use and they rely on wikis.
5. **Make the town reuse the core verb, and keep it broad, not deep.**
   - Kenny's two lessons: keep the meta "thematically relevant to the core gameplay," and make it a breather that is "broader than deep."
   - In the Rogue Encampment, the natural mapping is **NPCs as buildings**:
     - Charsi: blacksmith stat buildings (Strength/Dex as Barracks/Gunsmith);
     - Akara: HP and resists (Clinic);
     - Gheed: the gamble, which is also BxP's re-roll economy (Gambler's Den/Casino);
     - Kashya: mercenaries;
     - Cain: the codex;
     - the stash: the material bank.
   - Unlock new NPCs or acts' NPCs as "buildings" from blueprints dropped in acts, as BxP heroes come from houses built from level blueprints.
   - Keep BxP's safety rails: full refund on dismantle, no way to brick the camp.
6. **Every class gets one rule-break, and a co-op slot: the Matchmaker as the Mercenary.**
   - D2 classes differ already. BxP's lesson is to give each one a *rule* twist that changes the geometry of play, not just numbers: a Necromancer whose minions are the "baby balls," an Assassin whose traps fire from the arena edge like the Falconer, a Paladin whose aura is a zone, a Druid whose Summon pets orbit like the Carouser.
   - BxP's Matchmaker (two heroes, merged abilities, both starter skills, both get XP) maps onto **hiring a mercenary or a second class**. An Act II Desert Mercenary adds his aura, a Rogue adds her arrows.
   - Sharing XP to both makes "level the weak class" less of a grind, which answers BxP's complaint #2.
7. **Make the class x act x difficulty grid literal through boss Trophies.**
   - BxP's trophies grow with every hero x tier x NG clear, and achievements ask for "10 different heroes" or "every level with one hero."
   - D2 has the grid ready-made: 7 classes x 5 acts x 3 difficulties = 105 cells, plus Terror tiers.
   - Award an **Andariel/Duriel/Mephisto/Diablo/Baal trophy** whose global bonus rises with each new (class, difficulty, tier) clear. Show it as a visible grid in camp; fans love checklists.
   - **Avoid BxP's hard gate** (N different heroes to open the next layer). Make extra classes *optional accelerants* (more trophy power) rather than requirements, or let one class's higher-tier clear count toward the gate.
8. **Map Terror tiers to Fast+N, and add a live speed dial.**
   - BxP's speed tiers raise row speed and enemy damage and cut par time from about 15 to about 5 minutes. That reframes difficulty as *tempo*, cheap to build and legible.
   - Separately, ship a **live 1x/1.5x/2x speed toggle**. Kenny added it after one playtester said 15-minute runs were still too long. This matters more for D2's longer acts.
9. **Endless continuation after each act boss.** BxP's most-requested feature was "keep going after the boss." For D2: after killing Diablo, offer "descend deeper into the Chaos Sanctuary" with escalating Terror until you die, scored on leaderboards.
10. **Use idle features sparingly and transparently.**
    - The War Room (send a hero to auto-clear a beaten level for gold), the Worker's Guild (offline production) and the auto-pick hero (Cogitator) keep low-energy players engaged: "the more you play, the less you play."
    - D2 analogs: send your mercenary on a timed "Cow Level run" for gold, or an "Auto-pick (Cain chooses)" toggle for upgrades.
    - Keep them optional. Critics like AV Club see this as manipulative, and Kenny himself is ambivalent.
11. **Treat the audio mix as legibility.**
    - Copy Kenny's rules: **2-4 instances per sound, 40-100 ms cooldowns, sidechain priority** (boss > uniques/champions > players' spells > trash), and EQ and pan by screen position.
    - D2's short monster sounds and hit sounds will stack badly with hundreds of monsters unless they are capped.
    - Let crowd sounds swell with enemy count, like BxP's chanting: fallen chatter, zombie moans. It is a threat-density cue you can read without looking.
12. **Readability options and fast UI.** Toggles for damage numbers, screen effects and hitboxes. A **skippable or instant level-up and evolution screen**: BxP's top-tier players complain that the animations take longer than playing.

**Ideas that transfer weakly**
- **Ball physics.** D2 Survivors is a free-movement arena, not a lane. Still worth a small dose [estimate]: D2 already has bouncing and returning projectiles. Charged Bolt wanders, Blessed Hammer spirals, Chain Lightning jumps, and Bone Spirit and Guided Arrow home in. Lean into those *as* bounce-skill expression: a passive making projectiles ricochet off arena walls or pillars with +X% per bounce. A "catch the boomerang" mechanic (Glaive/Throwing Axe returning to the Barbarian, re-thrown on catch) would echo BxP's best micro-skill.
- **The heavy city-builder economy** (4 resources, harvest minigame, about 84 buildings). D2 fans expect loot, not farming. Keep the base light: gold and a material or two, such as Gheed's gold and Cube runes.

**Pitfalls BxP shows**
- **Gated repetition.** Don't force re-clears with weak classes.
- **Top-tier RNG.** Add bans or locks: Gheed re-rolls plus "lock one choice," with no un-rerollable first pick.
- **An unbalanced roster.**
- **An endgame that is "just more pit."** Terror tiers need new modifiers (D2-flavoured: Champion/Unique packs, immunities, Uber bosses), not only tempo.
- **A thin story.** D2's acts and lore are an advantage BxP lacks.

**The post-launch cadence that worked**
- Three free content drops at roughly 3-month intervals, each 2 heroes + about 10 balls + 3-5 passives + 1-3 buildings, each launched with a discount. Then a small paid expansion that "goes UP" into new territory.
- For D2 Survivors (non-commercial) the transferable part is the *content unit*: 2 classes or class-twists + about 10 skill or evolution entries + a few passives + 1 camp NPC per drop, and Act V/LoD as the "expansion" beat.

---

## Sources

**Official (developer, publisher, store)**
- Steam store page: https://store.steampowered.com/app/2062430/BALL_x_PIT/
- Steam news index: https://store.steampowered.com/news/app/2062430
- Steam announcements, in date order:
  - Announcing (7 Jun 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1801617199441576
  - Demo thank-you, with stats (16 Jun 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1802354289696628
  - Breaking BALL x PIT, 3,000 balls (30 Sep 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772413595
  - Demo update (2 Oct 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1811772772480280
  - Twitch extension FAQ (14 Oct 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813041031376340
  - Day-1 peak and Reddit AMA (16 Oct 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813674388943586
  - First-week numbers, "Evolution of BALL x PIT" (22 Oct 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1814309641414927
  - November bug-fix patch (5 Nov 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1815580768233693
  - Three updates and 1M players (2 Dec 2025): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1817483467049022
  - Regal Update (26 Jan 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1822556746167502
  - Mobile launch (19 Mar 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1827626365753368
  - Shadow Update (20 Apr 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1830163047266499
  - Naturalist Update (6 Aug 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1840310314342323
  - Risen Ballbylon (20 Sep 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1844115010499209
  - Vinyl (13 Oct 2026): https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1846018067944382
- Kenny Sun, "The Sound Design of BALL x PIT": https://kennysun.com/game-dev/the-sound-design-of-ball-x-pit/
- Kenny Sun's blog index: https://kennysun.com/
- Kenny Sun on the PlayStation Blog (Regal Update and dev history): https://blog.playstation.com/2026/01/26/ball-x-pit-the-regal-update-launches-today/
- Devolver press release (three updates): https://www.cosmocover.com/newsroom/hold-onto-your-balls-the-million-selling-mega-hit-ball-x-pit-is-getting-three-new-content-updates-in-2026/

**Datamined (live Steam APIs and trackers, 2026-10-20)**
- Steam reviews API: https://store.steampowered.com/appreviews/2062430?json=1&language=all&purchase_type=all&num_per_page=0
- Steam current players API: https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=2062430
- Steam appdetails API (achievements): https://store.steampowered.com/api/appdetails?appids=2062430
- SteamCharts: https://steamcharts.com/app/2062430
- Tracker.gg: https://tracker.gg/population/steam/2062430

**Press and interviews**
- Stephen Totilo, Game File interview: https://www.gamefile.news/p/ball-x-pit-x-interview
- Totilo's tweet about the interview: https://x.com/stephentotilo/status/1986577908710748467
- Kotaku, on the dev's comments: https://kotaku.com/ball-x-pit-vampire-survivors-balatro-roguelike-2000642155
- Kotaku review: https://kotaku.com/ballxpit-devolver-kenny-sun-brickbreaker-indie-2000635720
- The Escapist, "Addictive by accident": https://www.escapistmagazine.com/news-kenny-sun-on-the-happy-chaos-of-ball-x-pit/
- Game Rant interview: https://gamerant.com/interview-ball-x-pit-classes-base-building-twitch-devolver-digital/
- Dexerto interview: https://www.dexerto.com/gaming/ball-x-pit-creator-reveals-how-the-game-was-almost-something-completely-different-3291825/
- Wikipedia: https://en.wikipedia.org/wiki/Ball_x_Pit
- OpenCritic: https://opencritic.com/game/19209/ball-x-pit
- Reviews:
  - Game Informer: https://gameinformer.com/review/ball-x-pit/breathtaking-brick-breaking
  - PC Gamer: https://www.pcgamer.com/games/roguelike/ball-x-pit-review/
  - GameSpot: https://www.gamespot.com/reviews/ball-x-pit-review-off-the-wall/1900-6418436/
  - AV Club: https://www.avclub.com/beware-of-falling-into-ball-x-pit
  - Nintendo World Report: https://www.nintendoworldreport.com/review/72918/ball-x-pit-switch-review
  - MonsterVine: https://monstervine.com/2025/10/ball-x-pit-review/
  - Rogueliker: https://rogueliker.com/ball-x-pit-review/
  - Digital Chumps: https://digitalchumps.com/ball-x-pit-review/
  - Checkpoint Gaming: https://checkpointgaming.net/reviews/2025/10/ball-x-pit-review-fusion-frenzy/
  - Mobalytics: https://mobalytics.gg/news/guides/ball-x-pit-review
  - Stack Up: https://www.stackup.org/post/review-ball-x-pit
- Automaton (launch day): https://automaton-media.com/articles/newsjp/roguelite-ball-x-pit-20251016-361853/
- PC Gamer, 300k in five days: https://www.pcgamer.com/games/roguelike/ball-bouncing-city-building-off-the-wall-roguelike-ball-x-pit-is-a-huge-hit-selling-300-000-copies-in-just-its-first-five-days-on-sale/
- PC Gamer, demo and Devolver show: https://www.pcgamer.com/games/action/i-can-see-why-devolver-dedicated-its-whole-show-to-ball-x-pit-its-like-ataris-breakout-meets-vampire-survivors-and-the-demo-is-curing-my-roguelike-fatigue/
- Push Square, 2M sales: https://www.pushsquare.com/news/2026/08/devolvers-brilliant-roguelite-dopamine-factory-ball-x-pit-is-a-smash-hit-at-2-million-sales
- GoNintendo (GamesIndustry.biz / Lowrie): https://gonintendo.com/contents/56013-ball-x-pit-more-than-tripled-devolver-digital-s-full-year-sales-expectations-in-just
- WN Hub, sales milestones: https://wnhub.io/news/investment/item-51689
- WN Hub, Devolver revenue: https://wnhub.io/news/finance/item-50547
- AppMagic: https://appmagic.rocks/blog/BallxPit-10M-Steam
- Mezha: https://mezha.ua/en/news/ball-x-pit-mobile-308831/
- Gematsu, Risen Ballbylon: https://www.gematsu.com/2026/09/ball-x-pit-expansion-risen-ballbylon-announced
- Rogueliker, Risen Ballbylon: https://rogueliker.com/ball-x-pit-risen-ballbylon/
- TechRadar, TGA 2025 winners: https://www.techradar.com/gaming/gaming-industry/the-game-awards-2025-winners-list-clair-obscur-expedition-33-makes-history-as-it-takes-home-9-awards-including-game-of-the-year
- Nintendo Wire, GDCA 2026: https://nintendowire.com/news/2026/03/13/blue-prince-wins-best-design-at-game-developers-choice-awards-2026/
- FullCleared, Steam Awards 2025: https://fullcleared.com/news/the-2025-steam-awards-winners-revealed/
- Gayming Awards 2026: https://gaymingmag.com/2026/05/gayming-awards-meet-the-nominees-game-of-the-year-award/

**Analysis**
- Chris Zukowski, How To Market A Game: https://howtomarketagame.com/2025/12/01/ball-x-pit-my-game-of-the-year-2025/
- takopus (teletype): https://teletype.in/@takopus/ballxpit
- exalclaw, on the chanting: https://exalclaw.com/2025/10/21/ball-x-pit-chanting
- Vaporlens (Steam review mining): https://vaporlens.app/app/2062430/ball_x_pit.md

**Community**
- wiki.gg pages:
  - Main page: https://ballxpit.wiki.gg/
  - Balls: https://ballxpit.wiki.gg/wiki/Balls
  - Fusion Reactor: https://ballxpit.wiki.gg/wiki/Fusion_Reactor
  - Fusion Mechanics: https://ballxpit.wiki.gg/wiki/Fusion_Mechanics
  - Passives: https://ballxpit.wiki.gg/wiki/Passives
  - Characters: https://ballxpit.wiki.gg/wiki/Characters
  - Character Level Mechanics: https://ballxpit.wiki.gg/wiki/Character_Level_Mechanics
  - The Warrior: https://ballxpit.wiki.gg/wiki/The_Warrior
  - Levels: https://ballxpit.wiki.gg/wiki/Levels
  - Enemies: https://ballxpit.wiki.gg/wiki/Enemies
  - Buildings: https://ballxpit.wiki.gg/wiki/Buildings
  - Matchmaker: https://ballxpit.wiki.gg/wiki/Matchmaker
  - War Room: https://ballxpit.wiki.gg/wiki/War_Room
  - Casino: https://ballxpit.wiki.gg/wiki/Casino
  - Achievements: https://ballxpit.wiki.gg/wiki/Achievements
  - Updates: https://ballxpit.wiki.gg/wiki/Updates
- Dexerto wiki:
  - Characters: https://www.dexerto.com/wikis/ball-x-pit/all-characters-how-to-unlock-them-2
  - Endless Mode: https://www.dexerto.com/wikis/ball-x-pit/endless-mode/
  - Base layout: https://www.dexerto.com/wikis/ball-x-pit/best-base-layout/
  - Evolution tier list: https://www.dexerto.com/gaming/ball-x-pit-evolution-tier-list-3270546/
- Common Sense Gamer:
  - Characters: https://commonsensegamer.com/ball-x-pit-all-characters-guide-how-to-unlock-starting-ball-for-each/
  - Mega guide: https://commonsensegamer.com/ball-x-pit-mega-guide-tips-tricks/
  - Dual-character pairs: https://commonsensegamer.com/best-dual-character-combinations-in-ball-x-pit/
- Deltia's Gaming:
  - Beginner tips: https://deltiasgaming.com/?p=380774
  - Autofire: https://deltiasgaming.com/?p=382596
  - Controls: https://deltiasgaming.com/?p=379807
- SteelSeries guide: https://steelseries.com/blog/ball-x-pit-evolutions-and-guide
- Stevivor evolutions guide: https://stevivor.com/guides/ball-x-pit-ball-evolutions-guide-all-ball-combinations/
- Steam discussions:
  - How many Fast levels: https://steamcommunity.com/app/2062430/discussions/0/595163560549933673/
  - What Fast mode changes: https://steamcommunity.com/app/2062430/discussions/0/725777098877449204/
  - Endgame complaints ("AMAZINGLY fun! Until..."): https://steamcommunity.com/app/2062430/discussions/0/694247195298249544/
  - Beginner guide: https://steamcommunity.com/app/2062430/discussions/0/725777098877285578/
- ResetEra OT: https://www.resetera.com/threads/ball-x-pit-ot-the-balls-cometh.1325503/page-16

**Couldn't retrieve:** the Reddit AMA text (Reddit blocks fetches); the full text of the PC Gamer, GameSpot, IGN, Eurogamer, RPS and Polygon reviews (blocked or paywalled; their scores and verdict lines come via OpenCritic and search summaries); the paywalled Rogue interview; any GDC 2026 talk (none found).
