# Survivors-likes: how the genre paces power against threat

Research for the D2 Survivors pacing review, 17 Oct 2026. It covers how nine survivors-likes pace a run, plus four
smaller ones and Vampire Survivors as the baseline, numbers first. It also covers what makes the genre work and how
the Diablo-flavoured games fit loot and difficulty tiers into it.

## The short version

- **The threat is set by the clock, not by the player's level.** Every game here raises the threat by the minute or
  by the wave:
  - HoloCure's Stage 1 regular enemies go from 8 to 3,000 HP in 20 minutes, while XP per kill only goes from 6 to 15.
  - Brotato adds a fixed amount of HP per wave (a Bruiser goes from 20 to 229 HP).
  - 20 Minutes Till Dawn's small enemies go from 24 to 500 HP.
  - Vampire Survivors (VS) swaps 1-HP bats for 500-HP mummies and raises the minimum enemy count on screen from 15
    to 300.

  Only bosses scale with the player's level (VS: HP × level at spawn). Halls of Torment tried tying difficulty to how
  well the player was doing and dropped it because the swings felt bad.
- **Early levels fly by everywhere; what the genre gates is completing the build.** A min-maxed Halls of Torment run
  is level 24 at 2:30 and level 40 at 6:00 (D2 Survivors: 15 at 2:37). But new abilities come only from 11 scroll
  drops per stage, and trait tiers open every 8 levels up to 80. Other gates:
  - VS: evolutions need a boss chest, mostly from bosses that spawn at 10:00 or later.
  - HoloCure: a Collab needs two maxed weapons and a rare anvil; a Super Collab needs level 50.
  - 20 Minutes Till Dawn: evolutions at level 20.
  - DRG: Survivor: overclocks at weapon levels 6, 12 and 18.
- **A full build mid-run is normal; a flat threat after it is not.** VS's build fills around level 50-65 [estimate],
  close to D2 Survivors' (level 49-51 at about 20 minutes). VS is also the genre's softest game: its top negative
  reviews say that with meta upgrades, standing still wins. The games with real tension keep adding threat after the
  build has stopped adding power.
- **Every run ends hard.** VS's Reaper (655,350 HP × level), Halls of Torment's Lord at 30:00, HoloCure's kill screen
  after 30:00, Brotato's wave-20 bosses, Megabonk's Final Swarm. Every endless mode scales faster than linearly: VS adds
  +100% base HP per cycle, Brotato's endless HP grows quadratically, HoloCure's exponentially. Brotato's and 20 Minutes
  Till Dawn's developers both found linear endless scaling too easy.
- **Difficulty tiers are opt-in, modest per step, and pay out more.**
  - Brotato: Danger 5 is +40% HP and damage; Nightmare is +60%.
  - 20 Minutes Till Dawn: Darkness 15 is +75% HP on small enemies, +125% on elites, +150% on bosses.
  - Halls of Torment: +9-11% HP and defence per Torment rank, and players run 15-18 ranks and more.
  - Diablo III's Greater Rifts: ×1.17 HP per level.

  The steps can be small because the base curve is already steep. Tiers also add new kinds of pressure: elite waves, a
  second boss, fewer cards, less healing, hazards that punish standing still.
- **Healing is scarce and defence is capped.** VS's chicken heals 30 HP. HoloCure's food heals 20% of max HP, about
  once per 200 kills. Halls of Torment's potions heal 25 HP + 5%. 20 Minutes Till Dawn regenerates 1 heart per 90 s.
  Brotato's armour reduces damage by armour/(armour+15), and dodge caps at 60%.
- **The Diablo-flavoured games ration loot.**
  - Halls of Torment: you keep 1-3 items per run and buy them back with gold. Rarer items come only at higher Torment,
    which also raises enemy HP.
  - Death Must Die: gear is tiered by act, and higher difficulty stops improving drops at Darkness 30. The developers
    nerf items that bend the level-up economy.
  - Diablo IV's own horde mode drops no loot until the run ends.

## Reading this

- **Tags:**
  - [official]: the developer (in-game text, patch notes, dev blog, store page, interview, Steam's own stats)
  - [datamined]: wiki or tool values taken from game files
  - [community]: player testing, guides, Reddit/Steam threads
  - [press]: critics
  - [analysis]: designer or analyst essays
  - [academic]
  - [estimate]: mine or a researcher's, with the working shown
- **Versions:** survivors-likes patch often. A number holds for the version its source describes; dates are given
  where they matter.
- **Gaps:**
  - The shared web-search budget ran out partway through the research.
  - Several wikis refused fetching: the fandom wikis, hallsoftorment.wiki.gg and Death Must Die's.
  - So did several outlets: PC Gamer article bodies, Rock Paper Shotgun, Polygon, IGN, Ars Technica.
  - Patch notes were read through Steam's news API instead. "Not found" means not reachable in this pass, not that it
    doesn't exist.
  - Press lines marked "via Wikipedia" or "via search snippets" weren't read at the source.
- **Steam post links:** links of the form https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/<id>
  are the URLs Steam's news API gives. They redirect to the post.
- **D2 Survivors' own numbers** come from docs/balance/2026-10-16-pacing.md (main's experience curve, measured
  2026-10-16), README.md, docs/balance/2026-10-16-continued-runs.md and docs/balance/2026-10-15-hard-difficulties.md.

## 1. Comparison tables

Every number in these tables is sourced in its game's section (§3).

**A. Run, levels and build**

| Game | Run and its hard end | Cards per level-up; rerolls/banishes | Build | When the build is complete | Level at the end |
|---|---|---|---|---|---|
| **D2 Survivors** (main, 2026-10-16) | 5 acts; Baal falls at ~33:00; can continue into Nightmare and Hell | 3; rerolls, skips, banishes from Charsi's meta shop | 6 skills ×8 + 6 passives ×5, evolutions; +2/+2 slots per continued difficulty | 19:35-20:49, level 49-51 (Act III-IV) | ~69 (level 10 at 1:32, 15 at 2:37, 40 at 10:13) |
| **Vampire Survivors** (baseline) | 30:00 on 16 stages (20:00 on 6, 15:00 on 4); the Reaper, one more each minute | 3, a 4th by Luck; up to 10 each from meta | 6 weapons ×8 + 6 passives ×5 (~77 picks); an evolution = max weapon + passive + boss chest, mostly from 10:00 | not measured [estimate: level 50-65, minute 20-30 for a base player] | ~45-50 at 30:00 without evolutions (an early-access anecdote) |
| **Halls of Torment** | 30:00 countdown, 3 bosses (~every 8 min), the Lord at 0:00 | 4 traits, never abilities; potions: 10 rerolls, 8 banishes, 3 ability rerolls | 6 abilities; new abilities and upgrades only from 11 scroll drops per stage; trait tiers every 8 levels to 80; no evolutions | min-max: the level-80 gate at 13-14 min | min-max ~135-140 (typical not found [estimate: 70-100]) |
| **HoloCure** | 20:00; a mini-boss about every 2 min, bosses at 10:00 and 20:00; Endless's kill screen after 30:00 | 4; shop: 10 rerolls, 10 eliminates, 5 holds | 6 weapons ×7 (incl. the character's own) + 6 items ×1-5; Collabs; Super Collabs at level 50 or 3 Collabs | not found (fast levellers: before 10:00) | [estimate: 45-55 at 20:00] |
| **Death Must Die** | 1 act per run, ~20 min, the act boss at 20:00 | 3 blessings, 5 rarities; dice from gear | typed blessing slots (1/1/3/3/2/1 + open passives), 3 gods + the Fates; 10 gear slots | a Darkness 30 guide: core damage by 4:00 | ~30 |
| **Brotato** | 20 waves, 20 → 60 s, wave 20 is 90 s (~17.5 min); boss(es) at wave 20 | 4 stat cards at the wave's end; shop rerolls rise per reroll and per wave; 8 item bans | 6 weapons (tiers I-IV, duplicates merge) + unslotted items (241) | community: 4-6 weapons of one type by wave 6 | [estimate: 20-25] |
| **20 Minutes Till Dawn** | survive 20:00 (no final boss); bosses at 5:00 and 15:00 | 5 (4 from Darkness 9); rerolls for one character only | 1 weapon; 25 upgrade trees ×4, 12 synergies; evolutions at level 20 | not found | [estimate: at most 44-45] |
| **Soulstone Survivors** | 5 boss waves in ~13 min, then Endless/Overlord portals | not found; meta: 10 each of rerolls, banishes, locks | 5 skill types, ~6 actives, 350+ skills | not found | ~230 after 60 min of Overlord |
| **DRG: Survivor** | 5 stages gated by elites, 30 s to extract; a Dreadnought last | 3; gold rerolls 5 → 108 | 4 weapons, overclocks at levels 6/12/18; open-ended stat cards | never complete | ~60 |
| **Megabonk** | stages of 10/9/8 min, then the endless Final Swarm | 3; refresh/skip/banish bought with silver | weapons to level 40, tomes to 99, items unlimited; 2 → 4 slots via quests | never complete | [estimate: 100-220 late] |

**B. Threat, tiers, healing and meta**

| Game | Threat over time | Scales with the player's level? | Difficulty tiers (what they multiply) | Healing and defence | Meta next to a run |
|---|---|---|---|---|---|
| **D2 Survivors** | D2's monsters by area level, act by act; fresh Nightmare/Hell take 0.25 of D2's life jump | no | Nightmare/Hell (D2's own); continued runs | D2's potions, leech, regen | Charsi's ranks, endless past their max |
| **VS** | minute tables: minimum on screen 15 → 300, spawn interval 1.0 → 0.1 s; enemy types 1 → 500 HP; no HP multiplier on Mad Forest Normal | bosses and the Reaper: HP × level at spawn | Curse: +% HP/speed/count/frequency, additive, uncapped; Inverse: +200% HP, +5%/min; Endless: +100% base HP, +50% spawns, +25% damage per cycle; Survarot's Risk: +20% HP, +10% damage, more per card | Floor Chicken 30 HP; +0.2 HP/s per Pummarola level; armour −1 damage per point | PowerUps: +25% Might, +3 armour, +1 Amount… |
| **Halls of Torment** | enemy speed rises; Agony +1 rank every 4m48s (rank V at 24 min); Lords harden over time | one artifact only | Torment Rank = Agony + artifacts: per rank HP ×1.11, defence ×1.10, speed +1.5% (×1.09 since Oct 2025); item rarity rises with it | potions 25 + 5% HP; regen 0-0.5 HP/s | 25 Blessings ×5 levels; quest XP +134% |
| **HoloCure** | hand-authored tables: Stage 1 enemies 8 → 3,000 HP (~375×), XP 6 → 15 per kill; Endless linear from 23:00, exponential after 30:00 | no | Hard stages are their own tables (threats 5-10 min earlier, mini-bosses ~3× HP, bosses ~1.9×, ATK ~1.5×); Halu: +10-30% enemy stats for coins | food 20% HP, ~1 kill in 200; damage reduction stacks multiplicatively | ~1.72M coins: +60% ATK…; full meta ~+114% ATK |
| **Death Must Die** | Darkness ramp across the 20 min (Darkness 100: life +170% → +340%, damage +25% → +66%) | not found | Darkness 0-100; drops stop improving at 30; modifiers (boss life +35% per level, up to +105%, …) | pickups, regen; a no-heal debuff | talents; persistent gear |
| **Brotato** | per wave: HP = base + (wave−1) × increase (Bruiser 20 → 229) | no | Danger 3/4/5: +12/26/40% HP and damage; 1 or 3 elite/horde waves; 2 bosses at 75% HP (Danger 5); Nightmare: +60%, +10% speed + hazards | full HP each wave [inferred]; life steal ≤10 HP/s; fruit 3 HP; armour/(armour+15); dodge cap 60% | unlocks only |
| **20 Minutes Till Dawn** | small enemies 24 → 500 HP (~20×); spawns 4 per 3 s → 26 per s | no | Darkness 1-15, cumulative: at 15, small enemies +75% HP, elites +125%, bosses +150%, ×2 damage, −1 card, −15% XP | 2-7 hearts, 1 lost per hit; ~1 heart regenerated per 90 s | runes (Power: +10% at max) |
| **Soulstone Survivors** | Lord HP grew with time (removed in 2024) | no | 7 curse tiers (intensity up to ~63) + map Danger 0-14; less healing; rewards up to +400% | cut by curses | a big tree (can be switched off) |
| **DRG: Survivor** | 1 → 3 waves per stage; armour's value falls each stage | no | Hazard 1-5 + fixed mutators (e.g. +50% HP, +33% damage, +25% speed) | red sugar, regen; drop-pod heal for gold | shop; gear levels 1-99 |
| **Megabonk** | boss HP grows with time spent in the stage (~7.5k → 31k); the Final Swarm speeds up after 20 min and loses crowd-control limits | no | Difficulty % (enemy count, HP, damage, plus more XP and gold; ~600-700% max); Turbo 5×, Hyper 4×, Swarm 2× count | heart 33% HP; hyperbolic armour/evasion | slots and rerolls from quests |

## 2. What makes a bullet heaven work

### 2.1 Definition and origin

- **The term.** "Bullet heaven" turns bullet hell around: the player is the source of the bullets.
  - Origin: no coiner is documented. The term was in use by November 2022, when a Steam forum thread proposed it as a
    tag. Replies said it was already common in the VS and Rogue Genesia communities and on YouTube
    (https://steamcommunity.com/discussions/forum/10/3543798390544389532/) [community].
  - A "Bullet Heaven Fest" Steam sale has run since November 2023 (https://rogueliker.com/bullet-heaven-fest/) [press].
  - A naming poll run by developers in Nov-Dec 2025 drew 8,023 votes: bullet heaven ~44%, survivors-like ~31%, horde
    survival ~12% (https://automaton-media.com/articles/newsjp/vampire-survivors-bullet-heaven-20251212-370914/)
    [press].
  - Valve made "Bullet Heaven" an official Steam tag around 18-19 May 2026. It defines the tag as the opposite of
    bullet hell, focused on upgrades while attacking hordes automatically
    (https://www.gamingonlinux.com/2026/05/valve-make-adjustments-to-steam-tags-and-they-settled-the-vampire-survivor-like-argument-with-bullet-heaven/,
    https://aftermath.site/valve-steam-tags-bullet-heaven-vampire-survivors/) [press].
  - Other names: survivors-like, horde survival, auto-shooter, reverse bullet hell. VS's own Steam tagline is "Be the
    bullet hell!" (https://store.steampowered.com/app/1794680/) [official].
- **Magic Survival.** LEME's Korean mobile game: spells that cast themselves, 3-4 options per level-up, 20-30 minute
  runs (https://www.taptap.io/post/1741711) [community].
  - Luca Galante has said his first VS prototype was almost a copy of it, re-skinned with a Castlevania-style asset
    pack he already owned. Sources: Vice, 27 Jan 2022
    (https://www.vice.com/en/article/how-vampire-survivors-went-from-obscurity-to-27000-people-playing-at-once/), and
    PC Gamer, 30 Mar 2022, via search snippets.
  - He has also said it was the only one of the genre's mobile games he found fun, with no ads or heavy
    microtransactions. VS kept its movement and auto-attack and experimented with the rest (Android Police, 17 Mar 2024:
    https://www.androidpolice.com/vampire-survivors-developer-interview/) [official, via press].
  - HoloCure's store page names both VS and Magic Survival as inspirations
    (https://store.steampowered.com/app/2420510/) [official].
- **Ancestors.**
  - Crimsonland (2003): kills give XP, and each level offers a choice of perks while the horde closes in
    (https://en.wikipedia.org/wiki/Crimsonland) [estimate: the clearest structural precursor].
  - Indiecator cites Risk of Rain's timer pressure
    (https://indiecator.org/2022/11/30/vampire-survivors-boneraiser-minions-20-minutes-till-dawn-a-new-genre/)
    [analysis].
- **How it spread.**
  - VS's dates: itch.io 31 Mar 2021; Steam early access 17 Dec 2021; 1.0 on 20 Oct 2022
    (https://poncle.itch.io/vampire-survivors) [official].
  - Players at once: 8 at launch, 1,143 on 6 Jan 2022 after SplatterCatGaming's video, 27,000+ by 27 Jan (Vice)
    [press], 70,000+ in Feb 2022 (via Wikipedia).
  - 27M+ players by 2026 (poncle's Matteo Sapio: https://www.thegamebusiness.com/p/the-vampire-survivors-developer-is)
    [official, via press]. 98% of 128,282 English Steam reviews positive (Oct 2026) [official]. BAFTA 2023 Best Game
    and Game Design (https://en.wikipedia.org/wiki/Vampire_Survivors) [press].
  - The wave that followed (dates via Wikipedia) [press]:
    - 20 Minutes Till Dawn, 8 Jun 2022: 220,523 units in four days at ~$3
      (https://howtomarketagame.com/2022/06/14/20-minutes-till-dawn/) [analysis]
    - HoloCure: itch.io 23 Jun 2022, Steam 16 Aug 2023
    - Brotato, 27 Sep 2022
    - Soulstone Survivors, 7 Nov 2022
    - Halls of Torment, May 2023: 1M by Oct 2024
    - Death Must Die, Nov 2023
    - DRG: Survivor, 14 Feb 2024: 1M within a month
    - Megabonk, 18 Sep 2025: 1M in two weeks, 117,336 peak concurrent players
  - No verified count of the genre's games exists. Chasing Carrots called the market saturated in 2024
    (https://www.pieuvre.ca/2024/09/06/videogames-halls-torment-chasing-carrotts-interview/) [official].

### 2.2 Its pillars

| Pillar | What it is | Sources |
|---|---|---|
| One input, auto-fire | Movement only; weapons fire themselves. VS's key move was taking the shoot button out of a shooter. | Game Informer's review, "Single-Stick Masterpiece", 9.75 (https://www.gameinformer.com/review/vampire-survivors/single-stick-masterpiece) [press]; The A.V. Club (https://www.avclub.com/game-theory-deep-rock-galactic-survivor-1851336446) [press]; Valve's tag text [official] |
| One decision | The level-up card: 3, a 4th by Luck. Galante tried 2 (too limiting) and more than 4 (overwhelming). | Android Police interview [official]; https://vampire.survivors.wiki/w/Level_up [datamined] |
| Few slots, many candidates | 6 weapons and 6 passives; once a row is full, no new ones are offered. The combination matters more than any single pick, since declined cards soon come back. | VS wiki [datamined]; JB Oger (https://jboger.substack.com/p/the-secret-sauce-of-vampire-survivors) [analysis] |
| Goals you can plan | Evolutions: a maxed weapon, its passive and a boss chest, mostly from 10:00. They can rescue a bad run. | https://vampire.survivors.wiki/w/Evolution, https://vampire.survivors.wiki/w/Treasure_Chest [datamined]; Game Informer [press] |
| A short run, a hard end | 15/20/30-minute stages; at the limit the Reaper comes, and another each minute. Galante wants natural stopping points. | https://vampire.survivors.wiki/w/The_Reaper [datamined]; Android Police [official] |
| The power curve as the reward | Snowballing against hundreds of monsters. Galante: balance is "completely out of the window", he wants fun. Oger counts a small upgrade about every 23 s and ~12 major items per 30 minutes, with difficulty catching up to keep the pressure on. | Steam page [official]; Pocket Tactics (https://www.pockettactics.com/vampire-survivors/interview) [official]; Oger [analysis] |
| Spectacle and slot-machine feedback | Chests pause the game, spin, and tick up gold, with a different jingle for 1, 3 and 5 items; the first six chests are scripted 1-1-3-1-1-5. Galante worked on back-end tools for slot games and says that background shaped only the chest opening. | https://vampire.survivors.wiki/w/Treasure_Chest [datamined]; Noclip (https://www.youtube.com/watch?v=XQVdR8mJrds) and Android Police [official] |
| Meta between runs | Gold buys permanent boosts, so no run is wasted. | https://vampire.survivors.wiki/w/PowerUps [datamined]; Oger [analysis] |
| A low barrier | $3 in early access; Galante priced it low because of the minimal art, and to reach more players. | Vice [press]; Noclip via Wikipedia [official] |

### 2.3 Why it hooks players

- **"Just one more go" and the near miss.** Peter Howell (University of Portsmouth) reads every run that dies short of
  30:00 as a slot machine's near-win. He frames VS's pacing, easy domination alternating with bigger hordes, as
  keeping players in flow under the PENS model's needs for competence and autonomy
  (https://theconversation.com/vampire-survivors-how-developers-used-gambling-psychology-to-create-a-bafta-winning-game-203613)
  [academic]. He builds on Jamie Madigan's near-miss article
  (https://www.psychologyofgames.com/2016/09/the-near-miss-effect-and-game-rewards/) [analysis].
- **A cycle of fear and elation.** NME's review uses that framing
  (https://www.nme.com/reviews/game-reviews/vampire-survivors-review-3332668) [press]. RPS and Kotaku headlined VS as
  "dopamine" in Jan 2022 (via Wikipedia; Kotaku: https://kotaku.com/castlevania-roguelike-vampire-survivors-steam-itch-io-1848402308)
  [press].
- **Layered rewards** [estimate, from the wiki and Oger]: a constant trickle (gems every second, a card every 10-25 s),
  scripted early jackpots (the 1-1-3-1-1-5 chests), then rare ones (a 3% chance of a five-item chest before Luck).
- **Little to think about.** No story, simple controls, playable when tired
  (https://seasonedgaming.com/2023/07/27/opinion-appreciating-bullet-heavens) [analysis]. Eurogamer called it
  "near-endless RPG popcorn" (via Wikipedia) [press].
- **Hooking without extracting.** Galante: hooking players isn't the problem, taking their money is. Charge up front and
  give natural stopping points (Android Police) [official].

### 2.4 What breaks it

- **Clutter:** imitators make the player harder to pick out from the noise (RPS, Ed Thorn, 23 Nov 2022, via Wikipedia)
  [press].
- **Automation sliding into passivity:** late VS often becomes standing still while the build does the work (The A.V.
  Club) [press]. This is D2 Survivors' "AFK in Hell".
- **Power that comes slowly, behind menus:** RPS found HoloCure slower to deliver its power fantasy (Thorn, 21 Aug 2023,
  via Wikipedia) [press]. Josh Bycer argues that a slow, unrewarding first run is the genre's bigger sin
  (https://www.superjumpmagazine.com/looking-back-and-forward-at-the-success-of-vampire-survivors/) [analysis].
- **Builds that converge:** Destructoid found 20 Minutes Till Dawn's late builds "same-y" (via Wikipedia) [press].
  Death Must Die's developers call their builds "mostly stat-based and similar" (§3.3) [official].
- **Cheap deaths:** RPS felt Brotato killed too easily (via Wikipedia) [press].
- **Thin content and sameness:** IGN on Megabonk's two maps and Ars Technica on Halls of Torment's alike stages (both
  via Wikipedia) [press]. Chasing Carrots: a newcomer needs something new and a good progression system (Pieuvre)
  [official].

### 2.5 How the games that merged it with another fantasy did it

| Game | Fantasy merged in | Kept from VS | Dropped or changed | What it does to pacing |
|---|---|---|---|---|
| **Halls of Torment** | Diablo: a late-90s ARPG look, classes, a paper doll | auto-attacks (aiming optional), level-up cards, a 30-minute run ended by the Lord, hordes, a gold meta | each class has its own main weapon; abilities only from 11 scroll drops per stage; trait tiers gated by level; paired upgrades instead of evolutions; slower movement; 7 item slots with rarities; the Well (1-3 items per run, bought back with gold) | the build's completion is capped by drops and level gates, not by levels alone; difficulty and loot rarity rise together (Torment Rank) |
| **Death Must Die** | Diablo items plus Hades gods | auto-attacks, hordes, 3-card level-ups, a 20-minute run with a final boss, meta | weapons and evolutions become god blessings with rarities, typed slots and a 3-god cap; legendaries by prerequisites; 7 classes with talent trees; a dash; map shrines and curses; persistent gear (10 slots, tiers T1-T3, one per act) | rarity rolls slow the build; loot is boxed in by act tiers and the Darkness 30 reward cap; difficulty patches kept easing |
| **Brotato** | a roguelite shop | auto-fire by default, a horde, stat stacking, runs under 30 minutes | 20 arena waves of 20-90 s with a pause after each; the shop is the build; materials are both XP and money; level-ups give stats only; no evolutions (weapon tiers, merging duplicates); characters that change the rules | every wave's end is a checkpoint; prices, reroll costs and enemy stats step up per wave; tier IV items are capped at 8% |
| **HoloCure** | a fan IP (hololive) | auto-attack, cards, 6+6 slots, evolutions as Collabs, boss chests, a short run ending in a boss, a coin shop | 4 cards; 20 minutes; each character's own main weapon, 3 skills and a special attack; bought reroll/hold/eliminate; stamps, anvils; a gacha roster (G-Rank, Fandom); the Holo House side game | power comes early (main weapon + special), but Collabs and Super Collabs are gated; three meta axes |
| **DRG: Survivor** | mining, extraction | auto-fire, gems, 3 cards | 5 elite-gated stages with extraction; 4 weapons; stat cards in place of passives; mining (destructible terrain, digging costs time); minerals as a second currency; overclocks as evolutions; gear from crates | power comes in steps (shop, overclocks at 6/12/18); the player sets the tempo by stalling; armour weakens each stage |
| **Boneraiser Minions** | a minion army | auto-combat (through minions), choice upgrades with reroll/banish, relics in the role of passives, chests, bosses, meta | the army's mix (bounded by per-type caps) replaces weapon slots and evolutions; a wave count, a final boss and new-game-plus loops replace the 30-minute clock | power is held back by bone income and caps; the threat comes from wave make-up and ×3/×6 HP loops |

The Diablo-flavoured ones are treated in depth in §5.3.

## 3. The games, one by one

### 3.0 Vampire Survivors (poncle): the baseline

poncle (Luca Galante); itch.io 31 Mar 2021, Steam early access 17 Dec 2021, 1.0 on 20 Oct 2022. Values are
vampire.survivors.wiki's (game about 1.15, Oct 2026) [datamined] unless noted. I re-checked the XP, chest, Curse,
Endless, Mad Forest and boss pages myself.

- **Run.**
  - Length: 30:00 on 16 stages, 20:00 on 6, 15:00 on 4.
  - The end: at the limit the screen clears and the Reaper spawns, with one more each minute. It has 655,350 HP × the
    player's level and deals 65,535 damage per hit (https://vampire.survivors.wiki/w/The_Reaper).
  - Mad Forest's minute table: the minimum enemy count on screen runs from 15 (0:00) to 300 (from 21:00), and the
    spawn interval falls from 1.0 s to 0.1 s (https://vampire.survivors.wiki/w/Mad_Forest).
  - Mad Forest's bosses: 5:00 Mantichana, 8:00 Giant Bat, 10:00 Giant Mantichana, 15:00 Giant Werewolf, 20:00 Giant
    Mummy, 25:00 Giant Blue Venus. Treasure bats come throughout, and Arcana bosses at 11:00 and 21:00 (same page).
  - At most 500 enemies on screen (https://vampire.survivors.wiki/w/Curse).
- **Threat.**
  - Regular enemies' HP is fixed per type: Mad Forest goes from 1-5 HP bats to 180 HP werewolves and 500 HP mummies
    (https://vampire.survivors.wiki/w/Pipeestrello, https://vampire.survivors.wiki/w/Werewolf,
    https://vampire.survivors.wiki/w/Big_Mummy).
  - Mad Forest Normal has no time multiplier: enemy health ×1, speed ×1.1 rising 0.005 per minute.
  - [estimate] It runs as a sawtooth: the minimum drops to 10-20 when a tougher type arrives (minutes 5, 10, 12, 17),
    then climbs back to 100-300.
  - Bosses marked "HP × Level" multiply their HP by the player's level when they spawn: Giant Werewolf 200★, Giant
    Mummy 250★, Glowing and Silver Bats 50★ (https://vampire.survivors.wiki/w/Boss,
    https://vampire.survivors.wiki/w/Giant_Mummy) [estimate: a Giant Werewolf met at level 40 has 8,000 HP].
  - Some stages ramp HP by the minute. The Bone Zone is ×1 +0.3 per minute [estimate: ≈×10 at 30:00]
    (https://vampire.survivors.wiki/w/The_Bone_Zone). Others add +50-100% (https://vampire.survivors.wiki/w/Stages).
- **XP.**
  - Level 2 costs 5 XP. Each later level costs 10 more than the last up to 20, 13 more up to 40, and 16 more after.
  - Leaving level 20 costs an extra 600 XP and leaving level 40 an extra 2,400, with +100% Growth while crossing.
  - Cumulative XP: level 10 405, 20 1,805, 21 2,600, 30 5,466.5, 40 9,886.5, 41 12,800, 50 19,208, 60 27,848
    (https://vampire.survivors.wiki/w/Level_up).
  - Cards: 3, plus a 4th by Luck (chance 1 − 1/Luck). Rerolls, skips and banishes come only from PowerUps (+2 per
    rank, up to 10 each).
  - Typical level by minute: not found. Proxies:
    - In early access, one player reached 30:00 at ~level 45-50 without evolutions; the advice was to have one
      evolution by ~10:00 (https://steamcommunity.com/app/1794680/discussions/0/3195868049829675674/) [community].
    - Steam's global achievements: survive 10 minutes 93.5%; 20 minutes 84.0%; level 20 in Mad Forest 88.4%; evolve
      the Magic Wand 78.1% (https://steamcommunity.com/stats/1794680/achievements) [official].
- **Build.**
  - 6 weapons (most max at 8; the Whip goes from 10 to 40 damage) and 6 passives (most max at 5)
    (https://vampire.survivors.wiki/w/Whip, https://vampire.survivors.wiki/w/Passive_items): ~77 picks to fill.
  - Evolutions: a maxed weapon, its passive, and a silver chest. Silver chests mostly come from bosses that spawn at
    10:00 or later, with exceptions; generally one evolution per chest (https://vampire.survivors.wiki/w/Evolution,
    https://vampire.survivors.wiki/w/Treasure_Chest).
  - Chests come only from bosses: 1, 3 or 5 items by per-boss odds × Luck (the 9:00 Silver Bat: 3% / 10% / 50%). The
    first six are scripted 1-1-3-1-1-5. Arcana chests come at 11:00 and 21:00.
  - [estimate] With ~21 boss chests on Mad Forest, a full build needs about level 50-65, reached between minute 20 and
    the end for a base player.
  - Past the cap, Limit Break (0.8.0, Jul 2022) turns level-ups into small per-weapon stat gains. It was capped at 1.0:
    Area 1,000%, Speed 300%, Amount 20 (https://vampire.survivors.wiki/w/Limit_Break). Without it, cards turn into
    gold or chicken.
- **Modes and tiers.**
  - **Curse** adds a percentage to enemy speed, HP, count and spawn frequency. Sources add up with no cap: the
    PowerUp (+10% ×5), Skull O'Maniac (+10% ×5), Torrona's Box (+100%) and more. The HP part applies to new spawns at
    once, the rest from the next minute (https://vampire.survivors.wiki/w/Curse).
  - **Hyper:** +65-75% move speed for both sides, +50% gold. On Mad Forest: enemy speed ×2, minimum count ×1.25
    (https://vampire.survivors.wiki/w/Hyper_mode).
  - **Hurry:** the clock runs twice as fast; +25% XP.
  - **Inverse:** enemies +200% HP, then +5% per minute [estimate: ≈×4.5 at 30:00]; +200% gold, +20% Luck.
  - **Endless:** waves restart at the limit. Each cycle adds +100% of base HP, +50% spawn frequency and count, and +25%
    damage (https://vampire.survivors.wiki/w/Endless).
  - **Survarot's "Risk"** (live 28 Oct 2025): turning it on gives enemies +20% HP and +10% damage. Each card taken then
    adds more: +0.20 for the first two cards, falling to +(0.05 + 0.01 × cards owned) from the 6th. HP takes the full
    multiplier and damage half (https://vampire.survivors.wiki/w/Survarot). The threat is tied to the power taken.
- **Healing and defence.**
  - Floor Chicken heals 30 HP and drops from light sources (https://vampire.survivors.wiki/w/Floor_Chicken).
  - Pummarola gives +0.2 HP/s per level.
  - Armour removes 1 damage per point from each hit, minimum 1. The passive gives +1 ×5 and the PowerUp +1 ×3
    (https://vampire.survivors.wiki/w/Armor_(stat)). Enemy hits run from 5 (bats) to 20 (mummies).
- **Meta.**
  - All PowerUps together: Might +25%, Armour +3, Max Health +33%, Recovery +0.5/s, Cooldown −5%, Area +10%, Amount +1,
    Growth +15%, Luck +30%, Revival 1, 10 each of Reroll/Skip/Banish, Curse +50% (opt-in). Everything costs ~27.1M gold
    (https://vampire.survivors.wiki/w/PowerUps).
  - [estimate] That is small next to one run's passives: Spinach alone gives +50% Might, Duplicator +2 Amount.
  - Oger counts meta, with everything it unlocks, at ~2.5× damage and ≥2× health
    (https://jboger.substack.com/p/the-secret-sauce-of-vampire-survivors) [analysis].
- **Reception and intent.**
  - Galante: balance is "completely out of the window" (https://www.pockettactics.com/vampire-survivors/interview), and
    he has no plans to nerf anything (NME, 3 Feb 2022:
    https://www.nme.com/features/gaming-features/vampire-survivors-creator-luca-galante-talks-quitting-his-job-to-fulfil-his-promise-3153107)
    [official].
  - poncle softened the Dairy Plant's early game for v1.0: the harsher version was too much for most players, and the
    new optional difficulty made it unnecessary
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6402455182523109121)
    [official].
  - Game Informer gave 9.75, and treats surviving to 30:00 as winning [press].
  - Top negative Steam reviews: with meta upgrades, standing still wins, and the game plays itself
    (https://steamcommunity.com/app/1794680/negativereviews/?browsefilter=toprated) [community].

### 3.1 Halls of Torment (Chasing Carrots)

Steam 2218750; early access 24 May 2023, 1.0 on 24 Sep 2024; DLCs since. Patch notes were read in full through
Steam's news API
(https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2218750&maxlength=0&feeds=steam_community_announcements).
The bracketed posts are listed at the end of this section. Both wikis blocked fetching, so the per-minute monster
multipliers and the XP table are not in this report.

- **Run.**
  - A 30:00 countdown. Survive it and the stage's Lord arrives at 0:00 ([DJ3]; the fix "final boss should now always
    appear when the timer hits 0" [h230210]) [official]. The store sells "Quick and casual 30 minute runs"
    (https://store.steampowered.com/app/2218750/) [official].
  - Three bosses come before the Lord, about one every 8 minutes, timed by the clock's remaining time
    (https://steamcommunity.com/sharedfiles/filedetails/?id=3602018839,
    https://steamcommunity.com/sharedfiles/filedetails/?id=3005633351) [community]:
    - Haunted Caverns: Imp Chieftain at 24:00, Skeleton Lord ~16:00, Lich 8:00.
    - Frozen Depths: Basilisk 21:40, Twisted Construct 11:55, Elder Giant 6:00.
  - A new wave every 2 minutes
    (https://steamcommunity.com/app/2218750/discussions/5/4029096058473717882/) [community, attributed to the devs].
  - Stages form a ladder: Caverns → Ember Grounds → Viaduct → Frozen Depths → Chambers of Dissonance → the Vault. The
    designers call Stage 1 "a slow start" and add movement constraints later [DJ3] [official].
  - Movement and enemy speeds were cut in Mar 2023 [h230309] [official].
  - The Vault has no timer: the player triggers its Lord, and Torment rises +1 every 4 minutes, with champions after 30
    minutes ([h10], [h241206]) [official; community].
  - Boglands' Lord comes after 25,000 kills [h251028]. Kill Mode on all stages: 12,000-30,000 kills [h261005]
    [official].
- **Levels and cards.**
  - Level-ups offer 4 traits only (https://celxiusgaming.com/halls-of-torment/) [community].
  - **New abilities never come from level-ups.** They come from Scrolls of Mastery (3 options), dropped by elites and
    bosses, a fixed 11 per stage [h10] [official].
  - Trait tiers are gated by hero level (https://steamcommunity.com/sharedfiles/filedetails/?id=3034282250 [community];
    [h10] [official]):
    - an ability's traits open one tier per 8 levels (Tier I at 8 … Tier X at 80);
    - base traits open at levels 0/5/15/30/50;
    - Stances and Dedications open at 60.

    [estimate] A full build needs about level 80.
  - XP gems are worth 1/10/100/1,000
    (https://steamcommunity.com/app/2218750/discussions/5/4297068552113835587/) [community]. "Level-ups require
    significantly more XP at later levels" [h230217] [official].
  - A min-maxed Agony run (Dec 2023): level 24 at 2:30 elapsed, 31 at 4:00, 40 at 6:00, 88 at 14:00, 115 at 20:00,
    ~135-140 at the end (https://steamcommunity.com/app/2218750/discussions/5/4029096058473717882/) [community].
  - XP farmers reach 136-137 (https://steamcommunity.com/app/2218750/discussions/0/4625853246786845613) [community].
    Typical players' end level: not found [estimate: 70-100]. Quests add XP: 446 quests give +133.8% [community].
  - Rerolls, banishes and similar are Cupbearer potions, unlocked by meta and refilled each run: trait reroll 10,
    banish 8, ability reroll 3, chest reroll 3 ([DJ4] [official]; the guide above [community]).
- **Build.**
  - 6 ability slots; an artifact cuts it to 4.
  - Each ability has 10 trait levels and paired upgrades at ability levels 3 and 6 [h230516] [official].
  - The design rule: "Each ability upgrade should be roughly as powerful as the initial ability itself" [h230427]
    [official].
  - **No evolutions.**
  - In a min-max run the level-80 gate falls at 13-14 minutes [community]. [estimate] 11 scrolls per stage is about 3
    abilities × (1 + 2 upgrades), so the ability side of the build is capped by drops, not by levels.
- **Items.**
  - 7 slots: helmet, body, gloves, boots, necklace, 2 rings [community]. 60 items + 240 higher-rarity variants (store)
    [official]. Rarities: common, uncommon, rare.
  - Bosses drop a chest with a choice of three items. Uncommons come only from Agony champions and chests [h230831]
    [official]. Champions drop a red upgrade chest 20-33% of the time, at most 7 per run [community].
  - **The Well:** send 1 item per run up to town, plus at most 2 more from champions' buckets (1.0), then buy it back
    from the Wellkeeper with gold [h10] [official].
  - Item power, for example: +100% damage and attack speed for 15 s; up to +50% damage [h231124] [official].
  - At 1.0 several items went uncapped with diminishing returns. Artifacts can penalize gear (Burdening Stone: −4%
    movement per item) [official].
- **Threat.**
  - Monster speed rises over time [h230217]. Lords "get stronger over time" [h230609] [official].
  - The Oct 2026 experimental branch makes enemies faster at the start but speeds them up much less over a run. It
    also gives base enemies +50% HP and more spawns "to make up for stronger players"
    (https://store.steampowered.com/news/app/2218750/view/712288224875120624) [official].
  - Only one artifact scales with the player's level: +2 enemy block strength per level.
  - Agony champions first spawn at 90 s [h230913].
  - Slow resistance: champion 25%, elite 50%, boss 66%, Lord 80% [h231030] [official].
- **Difficulty: Agony and Torment.**
  - Agony's history [official]:
    - Aug 2023: performance-based. Kills raised it and living monsters drained it [h230831].
    - Oct 2023: time-based, after "some overly dramatic rubber-banding" [h231030].
    - Dec 2023: decay removed; +1 level every 5 minutes, and a revive costs a level [h231214].
    - Now: a rank every 4m48s, rank V at 24 minutes (in-game text quoted by a player,
      https://steamcommunity.com/app/2218750/discussions/0/4346618033170500747) [community].
  - Since 1.0 the **Torment Rank** = Agony 0-5 + 1 per active artifact. There were 30 artifacts at 1.0, each adding a
    modifier: a 20-minute run, extra enemies, traps… Higher ranks pay more drops, higher rarity and more champions
    ([h10]; Shrine of Torment, 29 Aug 2024:
    https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6240387642453550199) [official].
  - **Per rank** [official]:
    - until Oct 2025: enemy HP ×1.11, defence ×1.10, speed +1.5%;
    - from Oct 2025: ×1.09 / ×1.09 / +1.0% [h251028];
    - Oct 2026 experimental branch: +10% HP and defence per rank, and no speed bonus [h261005].
  - In the Vault, Torment past 30 minutes scaled HP ×1.2 per level until Oct 2024. It was cut to ×1.12 because
    enemies were hitting the game's maximum HP value
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6350729003512729329)
    [official].
  - Whether ranks compound isn't stated. [estimate] At rank 35: 1.09^35 ≈ 20× HP if they compound, 4.2× if they add.
    Players run ranks 15-18 and more [community]; the Vault rework aimed to make 40+ reachable [official].
- **Healing.**
  - Potions heal 25 HP + 5% (Mar 2023) [h230323], doubled in Oct 2026 [official].
  - Base regen is 0-0.5 HP/s (https://steamcommunity.com/sharedfiles/filedetails/?id=2984278062) [community].
  - Block stops attacks of up to a quarter of block strength [h230406] [official]. Defence formula: not found.
  - Revives come from a blessing, and each costs an Agony rank [official].
- **Meta.**
  - 25 Blessings bought with gold, 5 levels each, refundable; percentage bonuses since 1.0. Also Torment Shards and the
    quest XP bonus.
  - Characters gain defensive stats every level and offensive ones every 10 levels [h230731] [official].
  - Size: no number found. Players say runs get "much easier once blessings are maxed"
    (https://steamcommunity.com/app/2218750/discussions/0/7953990088755842331) and, in Jul 2023, called it a
    "borderline AFK simulator" after unlocks
    (https://steamcommunity.com/app/2218750/discussions/0/6643422659553806729) [community].
- **Reception.**
  - Steam achievements, as a share of owners
    (https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=2218750) [official;
    matching the achievement names to bosses is the researcher's reading]:
    - Lord of Pain (stage 1) 72.2%, Frozen Depths' Lord 43.3%, Chambers 31.7%, the Vault 7.8%;
    - Agony quests 20.0% / 10.9% / 3.9%.
  - Press [press]:
    - Games Asylum: surviving 30 minutes "isn't very tricky"; the bosses are (https://www.gamesasylum.com/?p=62867).
    - TheXboxHub: early classes are weak; it gets easy after about 10 upgrades
      (https://www.thexboxhub.com/halls-of-torment-review/).
  - The Frozen Depths was too hard in 2023 and was nerfed [h230905]. Afterwards, in Feb 2024: "too easy… win every run
    even with Agony" (the "much easier" thread above) [community].
- **Developer intent.** [official]
  - "A game you can play casually" [DJ1].
  - They won't kill overpowered builds in a single-player game
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5151600576595745659).
  - Progression must be balanced as a whole: fully unlocked players find the last stage much easier, and opt-in
    challenge comes later
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5159491482909241076).
  - Agony was "the first step in making the game more challenging" [h230731].
  - VS was "the biggest influence"; they aimed for a pocket-sized ARPG like Path of Exile
    (https://www.pieuvre.ca/2024/09/06/videogames-halls-torment-chasing-carrotts-interview/).
  - Paul Lawitzki's talk pitches HoT this way: "if Diablo was a three course meal, Halls of Torment would be a candy
    bar" (https://www.youtube.com/watch?v=WAcCxw64-3I, via Wikipedia).

Halls of Torment posts (each is https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/ +
the ID):

| Key | ID | Key | ID | Key | ID |
|---|---|---|---|---|---|
| DJ1 | 5035621474429844343 | h230309 | 5070528810292760847 | h230913 | 5211283418277167291 |
| DJ3 | 5036749277248077201 | h230323 | 5125698536879963118 | h231030 | 5229301621590571094 |
| DJ4 | 5126832680917421051 | h230406 | 5121196841288022894 | h231124 | 5382426458980229481 |
| h230210 | 5036749277233326522 | h230427 | 5133583642650949485 | h231214 | 7585814657460024836 |
| h230217 | 5059268099240713442 | h230516 | 6557848386959232761 | h10 (1.0) | 6341720536520860655 |
| h230609 | 5129083846342681607 | h230731 | 5124584686261074502 | h241206 | 1785321795635148 |
| h230831 | 5141476355657088929 | h230905 | 5141476355676063710 | h251028 | 1814309641609664 |
| | | | | h261005 | 1845383656393638 |

### 3.2 HoloCure – Save the Fans! (Kay Yu)

Free; itch.io 23 Jun 2022, Steam (2420510) 16 Aug 2023. Version 0.7 Patch 27 (May 2025); 0.8 is not out
(https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2420510&count=40&maxlength=0&format=json). Most
numbers are holocure.wiki.gg's game-file values [datamined]. I re-checked Stage 1's table myself.

- **Run.**
  - A stage is 20 minutes: a mini-boss about every 2 minutes, a boss at 10:00 and the final boss at 20:00. Killing the
    final boss ends the stage; you can't keep playing.
  - Stage 1 (https://holocure.wiki.gg/wiki/Stage, https://holocure.wiki.gg/wiki/Stage_1):
    - mini-bosses at 2:00 (600 HP), 4:00 (1,800), 6:00 (2,500), 8:00 (3,500), 13:00 (5,500), 15:00 (two of 7,500),
      17:30 (11,000);
    - Fubuzilla at 10:00 (8,000) and Smol Ame at 20:00 (25,000).
  - Endless mode runs on: a linear ramp from 23:00, exponential after 30:00 (YAGOO, the "kill screen"), and Angry
    YAGOO at 40:00 (https://holocure.wiki.gg/wiki/Enemy).
  - Other modes: Normal stages 1-5, Hard stages 1-4, Time mode (4,000 kills, fastest wins) and Hardcore (Endless at 1
    HP).
- **Threat by time: hand-authored and steep, with flat XP.**
  - Stage 1's regular enemies go from 8 HP at 0:00 to 125-220 by 5:00-10:00, 650 at 15:00 and 3,000 at 19:00 (~375×).
    ATK goes from 2 to 17. **XP per kill only goes from 6 to 15** (https://holocure.wiki.gg/wiki/Stage_1).
  - No time multiplier applies before 23:00.
  - Endless's formula, read from the game's scripts (https://holocure.wiki.gg/wiki/Enemy,
    https://docs.google.com/document/d/1Trmb3iM3P7uf27egJnglRut2_m5HLIZGUGRY1yg-8yk/mobilebasic) [datamined]:
    - A = max(0, M−23) + 37H, B = max(0, 60H+M−30) + 60·max(0, H−1)
    - HP = (base·(1+0.05A))^(1+B/50); ATK = (base+2A)^(1+B/25)

    [estimate] A 5,000 HP / 15 ATK enemy becomes ~6,750 / 29 at 30:00, ~19,600 / 81 at 35:00, ~57,500 / 232 at 40:00.
  - Nothing scales with the player's level.
  - Final bosses' HP (stage pages) [datamined]:
    - Normal: Stage 1 25k, Stage 2 45k, Stage 3 55k, Stage 4 three bosses ≈165k, Stage 5 100k.
    - Hard: Stage 1 72k, Stage 2 90k, Stage 3 ≈398k, Stage 4 180k plus ≈205k at 10:00.
- **Hard stages are separate tables, not a multiplier** (https://holocure.wiki.gg/wiki/Stage_4,
  https://holocure.wiki.gg/wiki/Stage_4_(Hard)) [datamined; ratios are the researcher's estimate]:
  - Threats arrive 5-10 minutes earlier.
  - Stage 4's mini-bosses have ~3× HP (2,000 → 6,000 … 24,000 → 75,000); the boss ~1.9×; ATK ~1.5×; speed ~1.4×.
  - Stage 1 Hard moves Deadbeat (Q) from 14:00 to 7:15 and Thicc Bubba from 20:00 to 8:42; Fubuzilla goes from 8k to
    15k, and Smol Ame joins at 10:00.
  - The developer's power gate is a recommended shop level per stage: ATK/SPD 2 for Stage 2, 5 for Stage 5 and Stage 1
    Hard, up to 8 for Stage 4 Hard (https://holocure.wiki.gg/wiki/Stage).
- **XP.**
  - Cumulative XP to reach level L ≈ (4L)^2.1; level 2 costs 79. Per-level cost: ~513 at level 10, ~2,900 at 50,
    ~6,150 at 100 (https://holocure.wiki.gg/wiki/Level_Up) [datamined; per-level figures estimated].
  - Cumulative [estimate]: level 10 ~2,300, 20 ~9,900, 30 ~23,000, 50 ~68,000.
  - Level 50 is reachable "during normal play in any Stage"
    (https://steamcommunity.com/sharedfiles/filedetails/?id=3023862734) [community].
  - [estimate] Level 45-55 at 20:00, from ~4,000 kills × ~10 XP plus 16,650 XP from bosses. Level by minute: not
    found.
- **Build.**
  - Slots: 6 weapon slots including the character's own main weapon (max level 7; it "Awakens" at max), and 6 item
    slots (max level 1-5).
  - **4 cards** per level-up. Reroll and Eliminate (10 each) and Hold (5) are bought in the shop. Once everything is
    full, cards fall back to small stat-ups (+8% ATK, +10% HP…), food or coins (https://holocure.wiki.gg/wiki/Weapons,
    https://holocure.wiki.gg/wiki/Items, https://holocure.wiki.gg/wiki/Level_Up).
  - **Collabs** fuse two level-7 weapons at a Golden Anvil, which drops only once you qualify, at (1 + minute/20)% per
    roll. There are 25 Collabs, at most 4 in a build.
  - A **Super Collab** needs a Collab, an item and the Golden Hammer, which appears at player level 50 or with 3
    Collabs, once per run (https://holocure.wiki.gg/wiki/Collabs, https://holocure.wiki.gg/wiki/Golden_Anvil,
    https://holocure.wiki.gg/wiki/Golden_Hammer).
  - Past max level, anvils (1 per 1,301 kills) enhance with falling success: 100%, then −10% per rank, minimum 10%
    (https://holocure.wiki.gg/wiki/Anvil). Stamps go on the main weapon (1 per 780 kills).
  - About 10 boss boxes per Stage 1 run; a box offers something new only 1 time in 10
    (https://holocure.wiki.gg/wiki/Holozon_Box).
  - When the build completes: not found. Roboco, a fast leveller, "can get Super Collabs before the 10-minute mark"
    (https://holocure.wiki.gg/wiki/Roboco-san) [community].
- **Difficulty modifiers** [datamined]:
  - Halu, a curse item you take during a run: enemy ATK/HP/SPD +10-30% by level, for coins paid at the stage's end
    (https://holocure.wiki.gg/wiki/Halu).
  - Free toggles: weapon and item limits, Collab and Super bans, Hardcore at 1 HP. Achievements reward restricted
    clears (https://holocure.wiki.gg/wiki/Upgrades, https://holocure.wiki.gg/wiki/Achievements).
  - Coin multipliers: Normal ×1.0-1.5, Hard ×1.4-1.9 (https://holocure.wiki.gg/wiki/Stage).
- **Healing** [datamined]:
  - Food heals 20% of max HP and drops about 1 kill in 200 (https://holocure.wiki.gg/wiki/Food).
  - Shop Regen: 1-5 HP per 5 s.
  - Damage reduction stacks multiplicatively: Defense Up 15% max, Body Pillow 10% (cut from 25% in 0.6), Breastplate
    25% (https://holocure.wiki.gg/wiki/Damage_modifier).
  - Base HP 44.5-100; revive items such as Chicken's Feather.
- **Meta** [datamined]:
  - The whole shop costs ≈1.72M HoloCoins: ATK +60%, SPD +60%, HP +40, Crit +10%, Defense 15%, EXP +20%. Growth adds
    +0.1 weapon damage per player level per rank, 3 ranks (https://holocure.wiki.gg/wiki/Upgrades).
  - G-Rank (gacha duplicates): at most +20% ATK/SPD.
  - Fandom "Gachikoi": +25% ATK and every skill maxed at the start, ~10 Hard clears away
    (https://holocure.wiki.gg/wiki/Fandom).
  - Fan Letters: +9% ATK/SPD in all.
  - [estimate] Full meta ≈ +114% ATK added together; Amelia's 1.30× becomes ≈2.44×.
- **Reception.**
  - 99% of 40,874 reviews positive (Oct 2026) [official].
  - Themes in 93 recent negative reviews: grind (~25), Holo House/Tower bloat, late-game boredom (~12), too hard (~10:
    Stage 4, Stage 4 Hard's lightning), too easy (~4). A reviewer with 28.7 hours says maxing one character makes you
    "nearly invincible on any difficulty"
    (https://store.steampowered.com/appreviews/2420510?json=1&filter=recent&language=english&review_type=negative&num_per_page=100&purchase_type=all)
    [community].
  - RPS found it a "much slower burn" power fantasy than VS (via Wikipedia) [press].
- **Developer intent.**
  - Kay Yu, in a Nov 2022 tweet quoted by the wiki: Normal stages won't get harder than Stage 2; Hard stages keep
    climbing [official, second-hand]. Later stages contradict this: Stage 5's boss has 100k HP against Stage 2's 45k.
  - Dec 2025: 0.8 brings many balance changes and "no plans of nerfing any character"
    (https://steamcommunity.com/ogg/2420510/announcements/detail/498341245287925983) [official].

### 3.3 Death Must Die (Realm Archive)

Steam 2334730. Early access since 14 Nov 2023, and still early access in Oct 2026 (builds 0.6-0.8). Act 4 is due
"early 2027", with the god system being rebuilt and blessing slots removed
(https://store.steampowered.com/app/2334730/,
https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1840944183787477) [official]. Its
wikis and Reddit couldn't be fetched; patch notes were read through Steam's news API
(https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=2334730&count=100). The difficulty system is
"Darkness"; there is no "Torment".

- **Run.**
  - One act per attempt, ~20 minutes, ending with the act boss at minute 20
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1799088287878405) [official].
  - Three acts are live (Baron, Djinn, Lady of the Lake), five planned. Acts aren't chained; you pick one in the hub.
  - No endless mode yet; an "infinite mode" is planned
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1816849002015682) [official].
  - Act I at launch: phases 0:00-6:59, 7:00-15:00 and 15:00-20:00, a Necromancer around 14:00, the last wave at 18:00
    (https://steamcommunity.com/sharedfiles/filedetails/?id=3123344448, https://steamah.com/?p=121407) [community].
  - Waves have been procedurally generated since Oct 2024
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6931694080290932695)
    [official].
- **Levels.**
  - 3 blessing cards per level-up, in rarities Novice/Adept/Expert/Master/Legendary; Legendary only appears on Master
    offers. Reroll, banish and alteration dice come from gear and the Fates, and refresh each run
    (https://steamcommunity.com/sharedfiles/filedetails/?id=3094610611) [community].
  - Runs reach about level 30 by the boss (thread ?id=3123344448 above) [community]. Launch heroes' bonuses paid every
    3 levels up to the 10th step [community] [estimate: tuned for ~30 levels].
  - XP has been loosened [official]:
    - 0.6.48 cut XP per level ~20% and raised passive XP +50%
      (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5382426458970207889);
    - the Act III hotfix added +15%.
- **Build.**
  - Typed slots: Attack 1, Dash 1, Strike 3, Cast 3, Power 2, Summon 1, passives unlimited. 3 gods per run plus the
    Fates [community].
  - Legendaries need prerequisites (e.g. 3 luck blessings) [community]. Infusions came with Act III [official].
  - A Darkness 30 guide resets any run whose core damage isn't online by 4:00
    (https://gamepretty.com/death-must-die-how-to-beat-the-difficulty-30-with-dash-only/) [community].
- **Items.**
  - 10 slot types: head, torso, hands, waist, feet, weapon, amulet, ring, relic, jewel. Rarities Common, Rare, Epic,
    Mythic, plus Uniques and seasonal Immortals (https://thenerdstash.com/?p=581679) [community].
  - Affixes are bought from a value budget whose costs patches retune [official, 0.6.27].
  - Gear tiers T1/T2/T3, one per act
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5762994032398757084)
    [official].
  - Items are kept on death, in a stash (8 tabs since Act II); blessings are lost
    (https://steamcommunity.com/app/2334730/discussions/0/4036980006266544875/) [community].
- **Threat over time.**
  - The Darkness ramp runs "over the course of the 20 minutes". At Darkness 100 (0.8.4, May 2025), monster life goes
    from +170% to +340% and damage from +25% to +66%. Before that patch, life reached +1,360% and damage +133%
    [official] (the 0.8.4 link above) [estimate: the life ramp went from 8× to 2×].
  - Darkness 0's own ramp: not found. Nothing found scales with the player's level.
  - The developers want difficulty through "faster and smarter" enemies rather than more HP and damage (Dev Log #5)
    [official].
- **Difficulty: Darkness 0-100.**
  - Unlocked per act in steps of 10. The maximum was 30 at launch and has been 100 since Act II.
  - Modifiers include: boss life +35% per level (max +105%), +35% enemy projectile speed, +2 projectiles for elites
    and bosses, an attack slowdown, healing cuts. Darkness also adds enemy HP, speed and damage (+16% damage per point
    in 0.6.27) [official].
  - Additive or multiplicative: not documented.
  - **Rewards stop improving at Darkness 30** ("max item drops"); 31-100 is challenge only
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5756237364320207330)
    [official].
  - **Every big difficulty patch made it easier** [official]:
    - 0.6.48 cut Darkness's enemy HP bonuses 73% and damage 38%;
    - the Act III hotfix cut enemy HP 30% and damage 20%, and doubled item drops;
    - 0.8.2 cut monster damage 10%.
- **Healing** [official]:
  - Heal pickups +50% (0.6.27); regen −33% (0.6.45).
  - A no-heal debuff ("Essence Toxicity") was cut from 80 s to 30 s (0.8.3).
  - Revives come from a torso affix.
  - Armour and evasion formulas: not found. Players report 230-300 evasion ≈ 60% [community].
- **Meta.**
  - Constellarium talents: 30+ per hero, capped at 36 Cosmic Essence [official]. 7 heroes.
  - The main permanent power is persistent gear [community].
- **Reception.**
  - Steam's achievement funnel, as a share of owners
    (https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid=2334730) [official]:
    beat Act I's boss 67.9%, win at Darkness 5 43.8%, at Darkness 10 38.6%, beat Act II's Djinn 13.4%, Act III's Lady
    11.8%.
  - At launch, Darkness 30 was "a breeze" after 9 hours
    (https://steamcommunity.com/app/2334730/discussions/0/4036976577927254244/) [community].
  - Later negative reviews cite boredom, balance, RNG, difficulty spikes, the loot grind, and an endgame of "buffing
    enemies in different ways"
    (https://store.steampowered.com/appreviews/2334730?json=1&filter=all&language=english&num_per_page=100&review_type=negative&day_range=365)
    [community].
  - "Nearly AFK" builds reach Darkness 100 (https://steamcommunity.com/sharedfiles/filedetails/?id=3234388541)
    [community].
  - 91% of reviews positive [official].
- **Developer intent.** [official]
  - Act III hotfix: "we've missed the mark on the difficulty", and they track no metrics on players' gear
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1797820624532108).
  - 0.8.4: made easier at high Darkness "to support more builds".
  - The Nov 2025 roadmap calls builds "mostly stat-based and similar" and plans a deliberate "0-button AFK" play style.

### 3.4 Brotato (Blobfish; developed by Evil Empire since Sep 2025)

Steam 1942280; early access 27 Sep 2022, 1.0 on 23 Jun 2023. Numbers from brotato.wiki.spellsandguns.com, the datamined
wiki [datamined], and patch notes through Steam's news API
(https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1942280&count=100&maxlength=0&format=json&feeds=steam_community_announcements).

- **Run.**
  - 20 waves. They last 20 s, rising 5 s per wave to 60 s at wave 9; waves 10-19 last 60 s and wave 20 lasts 90 s
    (https://brotato.wiki.spellsandguns.com/Waves) [estimate: ~17.5 minutes of combat]. The store says "under 30
    minutes" (https://store.steampowered.com/app/1942280/Brotato/) [official].
  - Elite/horde waves: none on Danger 0-1, one (wave 11 or 12) on Danger 2-3, three (11/12, 14/15, 17/18) on Danger 4-5
    (same page).
  - Wave 20: the Predator or the Invoker, both on Danger 5. Boss HP was changed in 1.0.0.3 from 28,000 + 100 per wave
    to 15,000 + 750 per wave, i.e. 29,250 at wave 20
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5124581515257925041)
    [official].
  - You win by killing the bosses or surviving the 90 s.
  - Endless: 60 s waves, both bosses every 10th wave, one more elite per 10 waves
    (https://brotato.wiki.spellsandguns.com/Endless_Mode).
- **XP and level-ups.**
  - XP to reach a level is (level+3)² (https://brotato.wiki.spellsandguns.com/Experience). [estimate] Cumulative:
    level 10 805, level 20 4,310, level 25 7,700.
  - Materials are both XP and money. Their drop chance falls 1.5 points per wave from wave 5, floor 50%
    (https://brotato.wiki.spellsandguns.com/Materials).
  - Level-ups are taken at the wave's end: +1 Max HP and one stat card out of 4. Tier II cards are guaranteed at level
    5, III at 10/15/20, IV at 25 (https://brotato.wiki.spellsandguns.com/Upgrades).
  - Locks are free; item bans (up to 8, since Oct 2025) unlock after a Danger 3 win
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1814309641572669) [official].
  - Typical level at wave 20: not found [estimate: 20-25]. 71.0% of players have reached level 20, against 72.9% who
    won Danger 0
    (https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=1942280&format=json)
    [official].
- **Build** (https://brotato.wiki.spellsandguns.com/Weapons, https://brotato.wiki.spellsandguns.com/Shop):
  - 6 weapon slots (with exceptions: One Armed 1, Multitasker 12). Weapons have tiers I-IV, and two identical weapons
    merge into the next tier. There are 241 items, many with stack limits.
  - The shop has 4 slots, 65% item / 35% weapon.
  - Tier odds: II from wave 2, +6% per wave, cap 60%; III from wave 4, +2% per wave, cap 25%; IV from wave 8, +0.23% per
    wave, cap 8%. Each is multiplied by (1 + Luck), up to the cap.
  - Prices: base + wave + 0.1 × base × wave. [estimate] A 30-material item costs 34 at wave 1 and 110 at wave 20.
  - Rerolls cost more with each reroll and each wave [estimate: 11/15/19 at wave 10].
  - Community advice: 4-6 weapons of one type by wave 6
    (https://steamcommunity.com/app/1942280/discussions/0/3807278817576012744/) [community].
- **Threat.**
  - Per wave, linear: HP = base + (wave−1) × per-wave HP, and damage grows the same way; speed never changes
    (https://brotato.wiki.spellsandguns.com/Enemies). [estimate] At wave 20: Baby Alien 3 + 2/wave → 41; Bruiser
    20 + 11 → 229; Pursuer 10 + 24 → 466; Slasher 50 + 25 → 525.
  - Nothing scales with player level. New enemy types join at set waves.
  - Elites have 750 HP, spawning at 75% HP on wave 12 or earlier, and drop a tier IV item plus a 100 HP heal.
  - [estimate] Boss check: killing the 29,250 HP boss within 90 s needs ~325 DPS; Danger 5's two bosses need ~680.
    Otherwise you can simply survive the timer.
- **Danger and Nightmare** (https://brotato.wiki.spellsandguns.com/Danger_Levels). Each level's percentage is the
  total, not a running sum:

  | Danger | Enemy HP and damage | Elite/horde waves | Bosses |
  |---|---|---|---|
  | 0-1 | +0% (1 adds new enemies) | 0 | 1 |
  | 2 | +0% | 1 | 1 |
  | 3 | +12% | 1 | 1 |
  | 4 | +26% | 3 | 1 |
  | 5 | +40% | 3 | 2, each at 75% HP |

  - Nightmare (12 May 2026): +60% HP and damage and +10% speed. It adds bullets that cross the arena, fog on some
    waves and new enemies. It unlocks after 10 Danger 5 wins with different characters or zones
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1832065502824117) [official].
  - Accessibility sliders multiply with Danger since 1.1.0.0.
  - Endless: with n = wave − 20 and F = (n(n+1)/2)/100 × (2 + 0.2 × max(0, wave − 35)), damage is ×(1 + F) and HP
    ×(1 + 2.25F). That is HP +248% at wave 30 and +1,418% at wave 40: quadratic, steeper after wave 35
    (https://brotato.wiki.spellsandguns.com/Endless_Mode).
- **Healing and defence** (https://brotato.wiki.spellsandguns.com/Armor and its HP Regeneration, Dodge, Life Steal and
  Consumables pages):
  - Armour: damage reduction = armour/(armour + 15). 5 armour blocks 25%, 15 blocks 50%, 50 blocks 77%.
  - Dodge cap 60%.
  - Regen: HP/s = Regen/11.25 + 1/9.
  - Life steal heals 1 HP per hit, at most 10 HP/s.
  - Fruit heals 3 HP.
  - Each wave starts at full HP [inferred: the wiki's Weird Ghost item reads "Start the next wave with 1 HP",
    https://brotato.wiki.spellsandguns.com/Max_HP].
- **Meta:** unlocks only (characters for Danger wins, items, bans, Nightmare); no permanent stat upgrades found.
- **Reception.**
  - 96% positive of 32,578 English reviews [official].
  - Win rates by Danger (Steam stats, link above) [official]: 72.9 / 61.0 / 54.7 / 48.7 / 42.4 / 36.5% for Danger
    0-5, and 4.7% for the internal "difficulty_6" achievement [estimate: Nightmare].
  - Experienced players call Danger 5 "too easy" (https://steamcommunity.com/app/1942280/discussions/0/3781372149102116087/)
    [community].
  - Adrian Hon: the game is "very easy", yet beginners don't reach wave 20 on their first try. When it feels too easy,
    the wave ends and the next one is harder (https://adrianhon.substack.com/p/brotato) [analysis].
  - Early-access patches mostly eased the game (0.5.9-0.5.11c: fewer enemies on some waves, less damage, Danger 5
    bosses −25% HP, +1 Max HP per level) [official].
- **Developer intent.** [official]
  - Nightmare is for players "breezing through Danger 5", and not meant to be the new default way to play (beta post,
    7 Apr 2026: https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1828894815567315).
  - Thomas Gervraud: players can unlock everything without the hardest difficulty; HP, damage and speed sliders came
    from early-access feedback
    (https://news.xbox.com/fr-fr/2024/02/09/entretien-exclusif-avec-thomas-gervraud-brotato-le-jeu-qui-a-de-la-patate/).
  - 0.6.0.7 (Oct 2022) turned the Danger II and IV modifiers from economic penalties into more elites and hordes
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/4706851091185533716).

### 3.5 20 Minutes Till Dawn (flanne)

Steam 1966900; early access 8 Jun 2022, 1.0 on 8 Jun 2023. Values from 20minutestilldawn.wiki.gg [datamined]; patch
notes through https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=1966900&count=100&maxlength=0&format=json.

- **Run.**
  - Standard is survive 20 minutes, with no final boss; Quickplay is 10; Endless has no limit
    (https://20minutestilldawn.wiki.gg/wiki/Modes).
  - Forest: bosses at 5:00 (2,500 HP) and 15:00 (35,000 HP); elites at 3:00 (1,000), 11:20 (10,000) and 16:00 (18,000)
    (https://20minutestilldawn.wiki.gg/wiki/Forest).
  - A boss fight traps you behind a barrier for 1 minute. Bosses drop a Tome (pick 1 of 3, many with drawbacks).
- **XP and level-ups** (https://20minutestilldawn.wiki.gg/wiki/Experience):
  - 10L−5 per level to 19, 16L−8 at 20, 13L−6 for 21-39, 16L−8 for 40-59, L² from 60. [estimate] That is VS's curve
    up to level 40.
  - Small enemies give 1 XP each.
  - 5 cards per level-up, 4 from Darkness 9. Rerolls only for Shana. Weapon evolutions at level 20
    (https://20minutestilldawn.wiki.gg/wiki/Weapon_Evolutions).
  - [estimate] Killing everything the Forest table spawns gives ~12,700 XP by 20:00, roughly level 44-45, with level
    20 around minute 8.
- **Build** (https://20minutestilldawn.wiki.gg/wiki/Upgrades): one weapon; 25 upgrade trees of 4 with prerequisites;
  12 synergies; 40 character upgrades from elite chests; 12 Tomes; 11 weapons × 3 evolutions. Single upgrades are big:
  Power Shot +40% bullet damage, Rapid Fire +25%.
- **Threat** (Forest page):
  - Tentacle HP: 24 at 0-2 min, 60 at 6, 80 at 8, 250 at 16. Lamprey HP: 200 at 10 min, 500 at 18.
  - Spawns go from 4 per 3 s to 26 per second at 16-18 minutes [estimate: ~20× HP, 40-80× spawn rate].
  - Patches smoothed it: 0.6.3 cut enemy HP from minute 10 to 18 "for a smoother difficulty ramp"
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6214419130144571935)
    [official].
  - Nothing scales with player level.
- **Darkness 1-15**: cumulative; each level keeps all earlier effects (https://20minutestilldawn.wiki.gg/wiki/Darkness):

  | Level | Adds | Level | Adds | Level | Adds |
  |---|---|---|---|---|---|
  | 1 | small-enemy spawns +25% | 6 | boss damage ×2 | 11 | XP −15% |
  | 2 | small-enemy HP +25% | 7 | small-enemy speed +15% | 12 | small-enemy HP +75% total |
  | 3 | elite HP +50% | 8 | elite speed +25% | 13 | elite HP +125% total |
  | 4 | boss HP +50% | 9 | one fewer card | 14 | boss HP +150% total |
  | 5 | elite damage ×2 | 10 | small-enemy damage ×2 in the last 5 min | 15 | boss attack frequency +80% |

  [estimate] Increases to the same stat add up; different stats compound. Small-enemy HP to clear per minute is about
  1.75 × 1.25 ≈ 2.2× normal; Shoggoth goes from 35,000 to ~87,500 HP.
- **Healing** (https://20minutestilldawn.wiki.gg/wiki/HP):
  - 2-7 hearts; a contact hit costs 1 heart, or 2 under Darkness 5/6/10.
  - Regeneration: 1 HP every 90 s. A rune drops a 1-HP heal every 1,000-1,500 kills.
  - Holy Shield blocks a hit and recharges in 2 minutes. The dodge cap is 60%.
- **Meta:** 24 runes, 5 ranks each (https://20minutestilldawn.wiki.gg/wiki/Runes). At max rank, Power gives +10%
  damage [estimate: a quarter of one in-run Power Shot].
- **Reception.**
  - ~92% of 13,534 reviews positive [official].
  - Achievements (https://steamcommunity.com/stats/1966900/achievements/?l=english) [official]: survive 20 minutes
    73.2%, Darkness 1 57.9%, Darkness 5 31.2%, Darkness 10 18.6%, Darkness 15 11.8%.
  - RPS framed tanking the framerate with your own bullets as the "real" win condition [press, via the Steam feed].
- **Developer intent.** [official]
  - 0.6.1 (Jun 2022): the game was "slightly too hard especially at lower Darkness levels", so +1 HP for every
    character and fewer spawns.
  - Endless was "too easy and uninteresting later on" (Jul 2022). It was rebalanced to prevent multi-hour runs, then
    replaced with loops that keep your upgrades (Mar 2024)
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/7309977427436333347).
- **Kept/dropped.** Manual aiming with ammo and reloads (an auto-aim toggle since 0.7.4 "for a more casual
  experience"); one weapon plus upgrade trees and synergies instead of weapon-plus-passive evolutions; hearts instead
  of an HP bar. [estimate] Aiming, reloads and a whole heart per hit keep the threat from reaching zero even when
  damage is huge.

### 3.6 Soulstone Survivors (Game Smithing)

Steam 2066020; early access 7 Nov 2022, 1.0 on 17 Jun 2025. Its wiki blocked fetching; per-curse values weren't
found.

- **Run.**
  - An arena is a series of waves, each ending in a Lord of the Void. Clearing all 5 bosses in under 13 minutes opens
    the exit, Overlord and Endless portals
    (https://www.gamepressure.com/newsroom/soulstone-survivors-endless-cycle-mode/zd4c60) [community, 2022].
  - Endless and Overlord have no end
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5749481331437537172)
    [official].
  - A strong Curse VII build clears in under 13 minutes; weak builds need ~25 minutes per map
    (https://steamcommunity.com/app/2066020/discussions/0/3809531058957520764/) [community].
- **Levels and build.**
  - 350+ skills (store) [official]. Each character has 5 skill types; endgame builds run ~6 actives
    (https://steamcommunity.com/app/2066020/discussions/0/6892266032684188695/) [community].
  - Rerolls, banishes and locks come from the meta tree: 10 each since Apr 2024, up from 5
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5756237364326943757)
    [official].
  - One 60-minute Overlord run ended near level 230
    (https://steamcommunity.com/app/2066020/discussions/0/4365751613881701035/) [community].
  - XP curve and cards per level: not found.
- **Threat.**
  - Before Mar 2024, Lord HP grew with match time, an implicit damage check.
  - The Mar 2024 update "A New Beginning" removed that, capped Endless attack and move speed, added enemy armour
    penetration, and cut XP and power. It was reverted within two days and then re-released with the old XP formula,
    curses and Endless scaling restored
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5749481331444541539)
    [official].
  - Overlord bosses ≈1.5 billion HP at cycle 4, 11 billion at cycle 5, 75 billion at cycle 6 [community; estimate:
    ≈×7 per cycle].
- **Curses.**
  - 7 tiers of toggleable curses: more enemies and bosses, artillery pillars, meteors on enemy death, a chasing Void
    Hunter, reduced healing, Elite Curses, Council of Lords (+1 boss).
  - Summed intensity reached 62-63 in 2024; 36 unlocks everything. Maps also carry a fixed Danger, from 0 (map 1) to 14
    (map 5) (https://steamcommunity.com/app/2066020/discussions/0/603018051014667712/) [community].
  - Rewards depend on how many curses are on in each tier, with prestige multipliers above +400% [community].
  - Healing debuffs compound: going from Endless 3 to 4 (30% → 40%) removes ~14% of the healing still left
    (https://steamcommunity.com/app/2066020/discussions/0/3725071921958800457/) [community].
- **Healing.** Higher curse means less healing; at high curse the game becomes a "dashing simulator"
  (https://steamcommunity.com/app/2066020/discussions/0/3779120753783271853/) [community]. Dash cooldown 2 s.
  Percentage armour is weak at high curse.
- **Meta.**
  - A large skill tree bought with Soulstones; A New Beginning cut its central power and its cost by ~35% [official].
  - Since Aug 2024 a Fight panel can switch individual meta pieces off
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5963413728350416010)
    [official].
- **Reception and intent.**
  - Curse 0 feels too easy. Veterans say the base is kept low on purpose, so curses carry the challenge (the curse
    thread above) [community]. 91% of 12,341 reviews positive [official].
  - Dev Talk #1 (Oct 2023): difficulty was the most requested change, and Endless goes stale because players end up
    either immortal or killed instantly
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5229301621580813946)
    [official].
  - Dec 2025: power ramps up so fast that co-op would be a performance problem
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1818118366173253) [official].
- **Kept/dropped.** Kept auto-firing skills, gems, cards and the horde. Added an action-RPG layer: a dash, block,
  telegraphed boss AoE that becomes a bullet hell at high curse, ascensions, weapon crafting. Replaced the 30-minute
  clock with a 13-minute boss-wave arena plus endless modes. Difficulty is Hades-style opt-in heat.

### 3.7 Deep Rock Galactic: Survivor (Funday Games / Ghost Ship Publishing)

Steam 2321470; early access 14 Feb 2024, 1.0 on 17 Sep 2025, Endless mode 30 Apr 2026.

- **Run.**
  - An Elimination mission is 5 stages. Stages bring 1, 2, 3 and 3 waves, then each stage's elite; stage 5 brings 4
    elites, then a Dreadnought or the Twins (https://deeprockgalactic.wiki.gg/wiki/Survivor:Elimination) [community].
  - After the stage's elite dies, the player has 30 s to reach the drop pod or the run fails
    (https://www.analogstickgaming.com/game-reviews/2025/9/17/deep-rock-galactic-survivor) [press].
  - The 30 s only starts when the elite dies, so players can stall and farm
    (https://steamcommunity.com/app/2321470/discussions/0/4304949638715527762/) [community].
  - A shop opens between stages, and there is one supply pod per stage.
  - Endless (2026): stages 1-10 are shorter and denser, difficulty rises sharply from stage 11, and artifacts are
    capped at 15
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1830797770235497) [official].
- **Levels and build.**
  - 3 cards. Rerolls cost gold: 5, 7, 10, 14, 20, 28, 39, 55, 77, 108 (~×1.4 each)
    (https://deeprockgalactic.wiki.gg/wiki/Survivor:Mid-dive_Upgrades) [datamined].
  - 4 weapons (sometimes 5). Overclocks at weapon levels 6, 12 and 18, a choice of 1 from 2 each time; the level-18
    ones are unstable
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5519792046252062668)
    [official].
  - Open-ended stat cards replace passives.
  - Runs end near level 60: a class-mod goal is "Level 60", and a win was reported at 62
    (https://steamcommunity.com/app/2321470/discussions/0/4289188517341223488/) [community].
  - Mining earns XP; players farm stage 1 to level 20-24 before calling its elite [community].
  - [estimate] The build never "completes"; overclocks are its milestones.
- **Threat.**
  - Biomes add +5% / +10% / +15% enemy HP and damage (https://deeprockgalactic.wiki.gg/wiki/Survivor:Biomes).
  - Alien Threat rises 1 per minute in the boss fight
    (https://deeprockgalactic.wiki.gg/wiki/Survivor:Hazard_Level).
  - **Armour's value falls every stage:** damage reduction = armour / (armour + 10 × (stage + 2))
    (https://deeprockgalactic.wiki.gg/wiki/Survivor:Stats) [datamined].
  - Faster boss kills earn a better chest (1.0) [official].
  - Per-hazard multipliers: not found. Hazard 1 was cut ~10% in Feb 2024
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/8033928544492759009)
    [official].
- **Difficulty.**
  - Hazard 1-5 per biome, unlocked with Biome Points. From Hazard 2, each level carries a fixed mutator
    (https://deeprockgalactic.wiki.gg/wiki/Survivor:Mutators) [community], for example:
    - Omega Elites: +50% HP, +33% damage, +25% speed;
    - Steel Bones: +500% max HP, −100% healing.
  - Daily Vanguard Contracts (1 good + 2 bad mutators) and weekly Lethal Operations (1 good + 3 bad) pay better gear.
  - Each first Hazard 2-5 clear adds +3 gear levels (https://deeprockgalactic.wiki.gg/wiki/Survivor:Gear)
    [community].
- **Healing.** Red sugar, regen and heal on level-up; a 50% heal at the drop pod costs 30 gold [community]. Players
  call armour a "trap stat" (~24 armour from upgrades)
  (https://steamcommunity.com/app/2321470/discussions/0/7607215003621904597/) [community].
- **Meta.**
  - A gold/nitra meta shop; 42 weapon masteries and 12 class-mod masteries.
  - Gear (1.0): 6 slots, 4 rarities, levels 1-99; stat = StatScaling × GearScaling × (10 + level) (the gear page)
    [datamined].
  - At 1.0 the meta shop was reset, made cheaper and slightly weaker, and some raw stats moved into gear [official].
- **Reception and intent.**
  - Early access: the "Game is too hard" thread (131 comments) found Hazard 2 brutal
    (https://steamcommunity.com/app/2321470/discussions/0/6292161380815773812/) [community].
  - Veterans: everything below Hazard 5 is easy, and normal Hazard 5 is easy once the meta is unlocked
    (https://steamcommunity.com/app/2321470/discussions/0/4632609289965460149/) [community].
  - PC Gamer 90 [official, store page].
  - 1.0: hazards were rebalanced so late challenges stay meaningful as gear fills out; players should warm up on
    Hazard 3-4 [official].
- **Kept/dropped.** Kept auto-fire, gems and 3 cards. Dropped the single clock (5 elite-gated stages with extraction)
  and passive slots (stat cards). 4 weapons. Added mining (terrain becomes escape routes and chokepoints; digging costs
  time), minerals as a second currency, supply pods, artifacts, gear, and overclocks as evolutions.

### 3.8 Megabonk (vedinad)

Solo developer; Steam 3405340; released 18 Sep 2025; 93% of 58,582 reviews positive
(https://store.steampowered.com/app/3405340/) [official]. Official documentation is thin; most numbers come from
Steam guides [community].

- **Run.**
  - Stage timers of 10, 9 and 8 minutes, with mini-bosses at 7:00 and 2:00.
  - At 0:00 the endless **Final Swarm** begins, with ghost waves at −1, −6 and −12 minutes. Tier 3's final boss has a
    10-minute limit (https://steamcommunity.com/sharedfiles/filedetails/?id=3571240516,
    https://steamcommunity.com/sharedfiles/filedetails/?id=3588811651).
  - A portal summons the stage boss early, so the player chooses when to fight it.
- **Levels and build.**
  - 3 cards. Weapons max at 40, tomes at 99, and items stack without limit [community].
  - Weapon and tome slots start at ~2 and unlock to 4 through quests [community + estimate]. Refresh, skip and banish
    are bought with silver.
  - The XP Tome was cut from 9% to 7% per level in v1.0.12
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1813041031176676) [official].
  - [estimate from patch notes] Late runs reach level 100-220.
  - Rarity weights: Common 70, Uncommon 15, Rare 6, Legendary 1.5 [datamined, via guide].
- **Threat.**
  - A **Difficulty %** run stat raises enemy count, HP and damage, and pays more XP, silver and gold. Greed Shrines add
    +5%, charge shrines can roll +8%, and the practical maximum is ~600-700%
    (https://www.destructoid.com/what-does-difficulty-do-in-megabonk/) [press].
  - Stage-boss HP grows with the time spent in the stage (~7,500 early to 31,000+)
    (https://gamerblurb.com/articles/megabonk-difficulty-and-duration-guide) [community].
  - Dec 2025 [official]: after 20 minutes of Final Swarm the ghosts speed up, and the crowd-control cap (normally 15
    stuns or freezes before immunity) shrinks to nothing.
  - Toggles: Turbo (5× enemy scaling, −96% chest price), Hyper (4× scaling, 2× XP and gold), Swarm (2× count, 0.75×
    XP) [community].
- **Healing.** A heart restores 33% HP; 60 HP Regen = 1 HP/s; armour and evasion stack hyperbolically [community].
- **Reception and intent.**
  - Final Swarm survival, from Steam's stats
    (https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=3405340)
    [official]: 60 s 96.0%, 2 min 60.0%, 6 min 23.9%. Forest Tier 1 completed: 92.4%. A final boss beaten twice:
    23.3%.
  - Reviews: RNG and balance complaints; the fun drops after 5-10 hours
    (https://vaporlens.app/app/3405340/megabonk.md) [community].
  - v1.0.12 (Oct 2025) [official]:
    - The Final Swarm was made harder because top times came from ~5-hour runs at ~1.5 fps, which was "never
      intended".
    - An item that could reach 20,000% damage in 10 s was capped.
  - Dec 2025: the "flying meta" was removed, and the Final Swarm silver multiplier went from 16× to 8× [official].
- **Kept/dropped.** Kept auto-attack, gems, 3 cards, chests, and a Reaper-like end (but the swarm is survivable,
  endless and pays out). Dropped the 30-minute map and the 6+6 cap. Added 3D movement and jumping, Risk of Rain-style
  difficulty over time, shrines as a risk/reward route, unlimited items, and bosses timed by the player.

### 3.9 Shorter: Army of Ruin, Spirit Hunters, Magic Survival, Boneraiser Minions

- **Army of Ruin** (Milkstone Studios, not Ancient Forge; early access 27 Oct 2022, 1.0 on 8 Jun 2023; 88% of 1,372
  reviews positive: https://store.steampowered.com/app/1918040/) [official].
  - Build (https://steamcommunity.com/sharedfiles/filedetails/?id=2884398071) [community, 2022-23]: weapons and
    trinkets max at level 5; character level caps around 115-120. An evolution needs the base weapon at 5, two
    trinkets carrying the required elements, and a chest. Only elites drop items.
  - The developer tunes difficulty rises so new stages arrive at the pace gold is spent on upgrades: the pacing is
    gated by the meta economy. Bosses and chests spawn far away on purpose
    (https://steamcommunity.com/app/1918040/discussions/0/563660860618290606/) [official].
  - Players call it slow and grindy, though one says you get strong unreasonably fast
    (https://steamcommunity.com/app/1918040/discussions/0/4848777451366884081/) [community].
  - Slot counts, run timer and difficulty values: not found.
- **Spirit Hunters: Infinite Horde** (Creature Cauldron; 1.0 on 20 Jun 2023:
  https://www.metacritic.com/game/spirit-hunters-infinite-horde/) [official].
  - An early-access review: no evolutions; upgrades to +5 and +15; the Oracle meta shop unlocks abilities,
    characters, maps and stats. Its main complaint was grind: one stat upgrade for one weapon takes several runs
    (https://moviesgamesandtech.com/2022/05/31/review-spirit-hunters-infinite-horde/) [press].
  - Run length, slots and scaling: not found.
- **Magic Survival** (LEME, mobile; still pre-1.0, v0.9941 in Sep 2026).
  - One-finger movement; a witch who fires at enemies in range; XP unlocks new magic; short, intense rounds where a
    few hits kill you (https://magic-survival.en.uptodown.com/android) [press/listing].
  - Recent patches add Ultimate Magics, Artifacts and Synergies (https://apkpure.com/magic-survival/com.vkslrzm.Zombie)
    [official via listing].
  - [estimate] VS kept its core (movement only, auto-attack, XP picks) and added passives with chest-gated evolutions,
    the 30:00 clock with the Reaper, and a gold shop.
- **Boneraiser Minions** (Anthony Case / caiysware; early access 5 Aug 2022, 1.0 on 9 Mar 2023; 96% of 4,020 reviews
  positive: https://store.steampowered.com/app/1944570/) [official].
  - Combat: the necromancer doesn't attack; raised minions fight, and he dashes with invincibility frames.
  - Raising (https://steamcommunity.com/sharedfiles/filedetails/?id=3230038269) [community, v36]: each "boneraise"
    costs 5 + 20/3 × (level − 1) bones and offers a choice with rerolls and banishes. A run is ~70-80 boneraises.
    Minion caps start at one of each type, raised by relics and meta.
  - About 9 wave stages, then King Gigald. Waves 1-5 are easy, 6 is a spike, 8-9 the hardest.
  - New-game-plus loops within a run: the second sets enemy HP to 300%, speed +12.5%, healing ×0.9; the third 600%,
    +25%, ×0.7. "Blessed" enemies have ×2 HP, +20% speed, +40% damage.
  - Player HP targets: ~250 by the end of loop 1, 500 by Gigald 2, 750+ for Gigald 3
    (https://steamcommunity.com/sharedfiles/filedetails/?id=2978952352) [community].
  - Players say the early game is overloaded (~20 choices in the first 10 minutes) and slow until meta upgrades
    (https://steamcommunity.com/app/1944570/negativereviews/?browsefilter=toprated) [community].

## 4. Design writing on pacing

What designers and analysts say, by theme. No GDC design talk on VS was found: the only VS session in the GDC Vault is
about community management (https://www.gdcvault.com/play/1028861/Community-Management-Summit-Surviving-Vampire). No
Game Maker's Toolkit video on VS surfaced. Paul Lawitzki's Halls of Torment talk exists
(https://www.youtube.com/watch?v=WAcCxw64-3I) but wasn't readable.

**The intended shape of power against threat.**
- JB Oger, Mar 2023 [analysis] (https://jboger.substack.com/p/the-secret-sauce-of-vampire-survivors):
  - Many small upgrade tiers (8 per weapon, 5 per passive) give a reward about every 23 s instead of every 2.5 minutes.
  - Power trickles up, spikes now and then, and difficulty catches up after each spike to restore pressure.
- Peter Howell [academic]: comfortable domination alternates with tension when bigger groups arrive.
- Halls of Torment's developers [official]:
  - the main stages count down 30 minutes toward certain doom (Dev Journal #3);
  - they replaced the first Lord's kill timer with a Lord that gets harder the longer the fight lasts
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5129083846342681607);
  - in Oct 2026 they raised base enemy HP +50% to match stronger players, flattened the speed ramp, and buffed
    abilities.
- Josh Bycer [analysis]: VS's appeal is 15-30 minutes of rapid progression toward goals. He quits imitators whose
  first run bores him within 10 minutes.

**Keeping late-game tension once the build is complete.**
- VS [official/datamined]:
  - The Reaper ends the run.
  - Endless replays the waves with stronger enemies
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/4613399405944101375).
  - Inverse is pitched as a proper hard mode where enemies grow stronger over time
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6402455182508476007).
  - Limit Break gives a maxed build something to take.
  - Curse is aimed at experienced players
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/4246335198900982502).
- Halls of Torment [official]:
  - The Shrine of Torment (Aug 2024) adds opt-in artifacts to make the game difficult again, paid in rarer items.
  - The Oct 2024 rework cut Vault Torment's HP scaling from ×1.2 to ×1.12 per level and raised damage scaling from 4%
    to 5%, so Torment 40+ became reachable without hitting the HP ceiling.
  - Kill Mode ends strong runs at a kill target.
- Megabonk [official]: the Final Swarm became unsurvivable for long after 5-hour runs; crowd-control immunity grows
  after 20 minutes.
- 20 Minutes Till Dawn [official]: scrapped Endless, which flanne found neither balanced nor satisfying, for an
  optional loop with special upgrades.
- Brotato [official]: moved Danger II/IV from economic penalties to elite and horde waves, so the late challenge comes
  from elite checks.

**Level scaling against time scaling.**
- Halls of Torment's Agony is the documented case [official]:
  - It first scaled monster count, HP and XP to the player's kill performance (Aug 2023).
  - Two months later it moved to time, because of "overly dramatic rubber-banding" (Oct 2023).
  - Then decay was removed for +1 level every 5 minutes (Dec 2023). The developers accepted that some players would
    die from it.
  - Its automatic difficulty scaling had been disabled in the demo era (Mar 2023).
- VS applies "HP × Level" to the Reaper and some bosses only (https://vampire.survivors.wiki/w/Boss) [datamined]. No
  poncle rationale was found; players read it as making the Reaper unbeatable and as rewarding low-level play.
- Nothing else in this survey scales enemies to the player's level.

**The power fantasy against challenge.**
- Galante [official]: balance isn't a goal, fun is; no nerfs, buff the weak instead (Pocket Tactics, NME). New content
  is balanced on the vanilla character
  (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/4292505348840890032).
- Halls of Torment [official]:
  - They won't kill overpowered builds in a single-player game.
  - Progression is balanced as a whole: fully unlocked players find content easy, and that is what the separate
    difficulty dial is for.
  - Weak heroes are raised to the strong ones' level (https://store.steampowered.com/news/app/2218750/view/667245886315692737).
  - Balancing is mostly playing a lot and gut calls, with spreadsheets to plan progression; hitboxes are sized in the
    player's favour (https://fullcleared.com/features/inside-halls-of-torment-an-interview-with-chasing-carrots/).
- Brotato [official]:
  - Thomas Gervraud: everything can be unlocked without the hardest difficulty; each player sets their own challenge.
  - Nightmare arrived because Danger 5 had become the default way to play
    (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/1832065502824117).
- Kay Yu [official]: 0.8 promises no character nerfs, and the team studies old streams for pain points
  (https://www.pcgamesn.com/holocure/update-0-8-plans).

**What makes a run feel too easy or boring.**
- Megabonk: hours-long, unkillable runs, treated as a design bug.
- 20 Minutes Till Dawn: runes that locked a build in before the run started; freeze upgrades overpowered in almost
  every build; an unsatisfying Endless.
- Death Must Die: stat-based, samey builds; hunting for one god decided runs before they began; rerolls masked deeper
  problems.
- Halls of Torment: maxed builds won't struggle on a new stage unless Agony is on
  (https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/8033928544507261522).
- Oger: skill matters little, declined options soon come back, and meta stats inflate power.
- Bycer: the opposite failure, slow and unrewarding early runs.
- Galante: 3-4 options is the sweet spot, and runs should give natural breakpoints.
- Soulstone: power scales so fast that co-op would hurt performance.

**Principles the genre agrees on:**
- time is the threat clock, with a hard stop at the end;
- don't take power away, add threat;
- difficulty is opt-in, tiered, pays more, and is unlocked by mastering the tier below;
- late pressure changes in kind (elite and horde waves, champions, bosses that harden, crowd-control immunity, faster
  swarms), not only in HP;
- rubber-banding to the player's performance feels bad;
- base content is tuned for natural progression, and maxed players get a separate dial.

**Open disagreements:**
- the early pace: Bycer wants fast starts;
- capping broken power: Galante and Halls of Torment don't, Megabonk does when sessions break;
- scaling bosses to the player's level: VS does it, Halls of Torment scales purely by time;
- endless designs: cycles with multipliers (VS), loops (20 Minutes Till Dawn), exponential Torment (Halls of
  Torment);
- whether the base game is soft and challenge optional (VS), or the top tier has to be made hard again (Halls of
  Torment and Brotato, after their top tier became the default).

## 5. Synthesis

### 5.1 Where the genre agrees

1. **The threat is set by the clock.**
   - Within one run, regular enemies' HP grows ~20× (20 Minutes Till Dawn), 5-47× (Brotato, by enemy) or ~375×
     (HoloCure Stage 1).
   - VS reaches 1 → 500 HP by swapping types, while its minimum count goes 15 → 300 and its spawn interval 1.0 → 0.1 s.
   - XP per kill stays nearly flat (HoloCure 6 → 15) while per-level costs rise, so levels slow down on their own as
     the run goes on.
   - Nothing in this survey scales regular enemies to the player's level. Bosses are the one exception (VS's HP ×
     level), so that a boss remains a check however far ahead the player has levelled.
   - Halls of Torment tried scaling to the player's performance and removed it.
2. **A hard end, and an endless mode that compounds.**
   - The Reaper; Halls of Torment's Lord; HoloCure's final boss, and its kill screen after 30:00; Brotato's wave 20;
     Megabonk's Final Swarm.
   - Endless modes grow faster than linearly: VS +100% base HP, +50% spawns and +25% damage per cycle; Brotato's HP
     +248% by wave 30 and +1,418% by wave 40; HoloCure's exponent after 30:00; the Vault's +1 Torment every 4 minutes.
   - Both Brotato's and 20 Minutes Till Dawn's developers found linear endless scaling too easy. Megabonk, Soulstone
     and 20 Minutes Till Dawn all acted against multi-hour runs.
3. **The build's completion is gated by time, drops or level, not by how often cards come.** Early levels are fast
   almost everywhere: VS's level 2 costs 5 XP, Brotato fits 9 waves into ~6 minutes, a min-maxed Halls of Torment run
   is level 40 at 6:00. The gates:
   - VS: evolutions from boss chests, mostly from 10:00;
   - Halls of Torment: abilities from 11 scroll drops; trait tiers every 8 levels to 80;
   - HoloCure: two maxed weapons and a rare anvil for a Collab; level 50 or 3 Collabs for the Super Collab's hammer;
   - 20 Minutes Till Dawn: evolutions at level 20;
   - DRG: Survivor: overclocks at weapon levels 6/12/18;
   - Death Must Die: typed slots and rarity rolls;
   - Brotato: tier IV odds capped at 8%, with prices and rerolls rising per wave.
4. **Difficulty tiers are opt-in, modest per step, and pay more.** Brotato +12/26/40% (Nightmare +60%); 20 Minutes
   Till Dawn +25-150% by enemy class at Darkness 15; Halls of Torment ×1.09-1.11 HP and defence per rank (players run
   15-18 ranks and more; the Vault aims at 40+); Diablo III ×1.17 HP per Greater Rift level.
   - Each tier is unlocked by clearing the one below (Brotato's Danger, 20 Minutes Till Dawn's Darkness, DRG:S's
     Biome Points, Death Must Die's steps of 10).
   - Tiers pay out: coins (HoloCure ×1.4-1.9), rarity (Halls of Torment, Death Must Die up to 30), gear levels
     (DRG: Survivor), unlocks (Brotato, 20 Minutes Till Dawn).
   - The good tiers add a kind of pressure, not only bigger numbers: elite/horde waves, a second boss, fewer cards
     (20 Minutes Till Dawn Darkness 9), less XP (Darkness 11), less healing (Soulstone, DRG:S's Steel Bones),
     cross-arena bullets and fog (Brotato's Nightmare), lightning (HoloCure's Stage 4 Hard).
   - Stacking: same-stat increases add (20 Minutes Till Dawn, VS's Curse sources); different stats and separate
     systems multiply (Brotato's sliders × Danger since 1.1; Halls of Torment's per-rank ×1.09). Few games document
     which.
5. **Healing is scarce and defence is capped or decays.**
   - VS's chicken 30 HP; HoloCure's 20% per ~200 kills; Halls of Torment's 25 + 5%; 20 Minutes Till Dawn's 1 heart
     per 90 s; Brotato's 3-HP fruit, life steal capped at 10 HP/s, and armour/(armour+15) with a 60% dodge cap.
   - DRG: Survivor's armour loses value every stage; Megabonk's armour is hyperbolic; Diablo IV's Torment tiers take
     250 armour and 25% resistances each.
6. **Meta is real, but most studios answer "too easy" by adding threat, not taking power away.** Galante, Kay Yu and
   Chasing Carrots all say so. Soulstone's one attempt to cut XP and power was reverted within two days.

### 5.2 Where games differ, and why

- **Run length** goes from ~13 minutes (Soulstone) to 30 (VS, Halls of Torment). [estimate] Shorter runs need steeper
  curves: HoloCure packs ~375× into 20 minutes.
- **How the threat is authored:**
  - hand-written minute tables (VS, HoloCure, 20 Minutes Till Dawn);
  - formulas (Brotato's linear per-wave HP; Halls of Torment's per-rank multipliers; Death Must Die's Darkness ramp);
  - timing set by the player (DRG:S's elite trigger, Megabonk's boss portal, Soulstone's under-13-minute clear).

  The tables give designed peaks and troughs: VS's sawtooth, HoloCure's mini-boss every 2 minutes. The formulas are
  easier to stack tiers on.
- **Capped against uncapped builds.**
  - Capped 6+6 builds (VS, HoloCure) need something to take after the cap: Limit Break, enhancement, stat-ups.
    They still drift into "standing still wins" late.
  - Uncapped builds (Brotato's items, Megabonk's tomes to 99, DRG:S's stat cards) never finish, but need a hard
    ending ramp (Megabonk's Final Swarm) or a short run (Brotato's ~17.5 minutes).
- **Cards per level-up:** 3 (VS, Death Must Die, DRG:S, Megabonk), 4 (HoloCure, Halls of Torment, Brotato), 5 (20
  Minutes Till Dawn). More cards make builds come together sooner. 20 Minutes Till Dawn's Darkness 9 removes one as
  a difficulty step.
- **Healing models:** Brotato refills HP every wave but caps every healing stat; 20 Minutes Till Dawn makes every hit
  count (hearts); the rest rely on rare pickups.
- **Meta size:** from Brotato (unlocks only) to Soulstone (a huge tree, now switchable). HoloCure's full meta ≈ +114%
  ATK, and its top Fandom rank starts a run with every skill maxed. VS's PowerUps add +25% Might.
- **Philosophy:**
  - VS keeps the base soft and makes challenge optional.
  - Halls of Torment and Brotato later had to make their top tier hard again (+50% base HP in 2026; Nightmare),
    because players settled there.
  - Death Must Die eased every tier with each patch.

  Why [estimate]: casual positioning and a fan audience (HoloCure, VS) against a challenge audience (Brotato's
  Danger 5 players, Halls of Torment's Agony questers), and the cost of tuning many builds. Death Must Die eased
  Darkness "to support more builds".

### 5.3 What a Diablo-flavoured survivors game does

The two Diablo-like ones split the problem differently.

- **Halls of Torment keeps items a side axis.**
  - Abilities and traits carry the build. Items are a 7-slot paper doll with three rarities. Bosses offer a choice of
    three items; champions drop upgrade chests (at most 7 per run).
  - Items are mostly conditional boosts (for example +100% damage and attack speed for 15 s, or up to +50% damage),
    with diminishing returns since 1.0.
  - **Persistence is rationed:** 1 item per run up the Well, plus at most 2 from champions' buckets, bought back with
    gold.
  - **Rarity is paid for with difficulty:** uncommons come only from Agony champions and chests; better rarities need
    more artifacts (guides: uncommon guaranteed with 7+ artifacts at Agony V, rare at 19+). Every artifact adds a
    Torment rank of ×1.09-1.11 enemy HP and defence.
  - A stronger kit therefore buys a harder tier, not an easier run.
- **Death Must Die makes gear the main meta, then boxes it in.**
  - Gear persists in a stash: 10 slots, Common to Mythic plus uniques, affixes bought from a value budget.
  - It is tiered by act (T1/T2/T3).
  - Higher difficulty stops improving drops at Darkness 30.
  - The developers nerf what bends the level-up economy: XP affixes −60%, no more offer-rarity, extra-offer or
    level-up-offer affixes, dice split by item type.
  - Gods replace weapons: 3 per run, typed slots, Legendaries by prerequisite. Rarity rolls on the cards slow the
    build.
  - Its record is a warning: every big patch eased the difficulty, "nearly AFK" builds reach Darkness 100, and the
    developers admit they track no data on players' gear.
- **Diablo's own templates** (Blizzard built timed, tiered and horde content into Diablo itself):
  - **Diablo III's Greater Rifts:** a 15-minute run with a guardian at the end
    (https://maxroll.gg/d3/resources/greater-rift-explained) [datamined/community].
    - Each level multiplies monster life by 1.17, so life doubles about every 4.5 levels. Damage rises more slowly:
      ×1.132 per level (1-25), ×1.072 (26-70), ×1.023 (71-150).
    - Clearing in 0-5 / 5-10 / 10-15 minutes unlocks +3 / +2 / +1 levels.
    - Item quality rises with the level until about GR 100. Torment I-XVI correspond to GR 10-75.
  - **Diablo IV's Infernal Hordes** (Aug 2024), a wave-survival mode [official]
    (https://news.blizzard.com/en-us/article/24123440/diablo-iv-1-5-0-patch-notes,
    https://news.blizzard.com/diablo4/24119591; https://www.purediablo.com/diablo4/Infernal_Hordes [community]):
    - Waves last 60 s (90 s on the test server): 6 waves at compass tiers 1-3, 7 at 4-5, up to 10 at tier 8.
    - After each wave you may take one of three Infernal Offers, each a boon with a bane (e.g. +25% normal-monster
      damage). They stack for the rest of the run and the final boss (three of the five Fell Council).
    - **No loot drops during the waves.** Kills pay Burning Aether, spent on chests at the end (20 Aether each; 60 for
      a guaranteed Greater Affix).
    - Higher tiers raise starting difficulty and give fewer revives.
  - **Diablo IV's Torment I-IV:** each tier takes 250 armour and 25% resistances from the player (Torment IV: −1,000,
    −100%), with XP bonuses of 300-600% (https://www.pcgamesn.com/diablo-4/world-tiers [press];
    https://maxroll.gg/d4/resources/experience [community]).
  - **Diablo II's /players n:** monster life × (n+1)/2 (×4.5 at /players 8), experience × (n+1)/2, monster damage and
    attack rating +6.25% per player past the first (+43.75% at 8), and fewer "no drop" results
    (https://maxroll.gg/d2/resources/player-settings) [community]. An opt-in, D2-native difficulty slider that pays
    out in experience and loot.
- **The pattern** [estimate]. Four ways the Diablo-flavoured designs keep loot from eating the curve:
  1. Keep any single item's power small next to the build's.
  2. Ration what survives between runs, or tier it by act.
  3. Tie rarity to a difficulty that also raises the threat.
  4. Defer or cap the payout: rewards stop improving at Darkness 30; Diablo IV pays only at the end.

  The classes stay; Diablo's character screens survive as paper dolls, talents and class weapons. Both games give
  each class its own weapon and identity and let the cards (traits or blessings) carry the run.

### 5.4 Read against D2 Survivors' numbers (my estimate)

The D2 Survivors figures come from docs/balance/2026-10-16-pacing.md (main's curve) unless noted. This section is
inference, not data.

- **The early pace is genre-normal; the ungated build isn't.**
  - D2 Survivors reaches level 10 at 1:32 and 15 at 2:37. A min-maxed Halls of Torment run is faster (24 at 2:30), and
    Brotato's first 9 waves take ~6 minutes.
  - What differs is that in D2 Survivors every early card goes straight into one of the 78 slot levels (6×8 + 6×5),
    with only D2's required levels as a gate. Halls of Torment's levels buy traits only, and its abilities come from
    11 drops per stage.
- **The build's fill time is close to VS's; the threat after it isn't.**
  - D2 Survivors fills at 19:35-20:49 (level 49-51); VS's estimate is level 50-65, minute 20-30.
  - Within a run the genre's regular-enemy HP grows ~20-375×, and density keeps climbing.
  - On D2 Survivors' Normal, the pacing doc's power-over-threat measure goes from 1.0 in Act I to about 3.6 in Act V:
    the hero outgrows the threat almost four times over. In fresh Nightmare and Hell it reaches 5.2-5.6 by Act V.
  - That gap, not the fill time, matches what players report.
- **Tier size.**
  - The genre's tier steps are small (+12-60% per Brotato step, +9-11% per Halls of Torment rank) because the base
    curve is steep.
  - D2's own Nightmare jump is large: the median Act I monster has 512 HP on Nightmare against Normal Act V's 234
    (monstats, per the pacing doc). Fresh runs take only 0.25 of it.
  - Diablo's own answers to "a strong kit" are multiplicative tiers that also pay out more: /players' (n+1)/2 life and
    experience, the Greater Rift's ×1.17 per level.
- **Continued runs are the genre's "endless".**
  - Every endless mode here compounds: VS +100% base HP per cycle; Brotato's HP ×3.5 at wave 30 and ×15 at wave 40;
    HoloCure's exponent after 30:00; the Vault's +1 Torment every 4 minutes.
  - Every one adds density and eventually ends the run. None lets a full build coast.
  - The shipped HOR-383 rules moved continued Nightmare and Hell to 1.2-2.0 and 0.9-1.5 power over threat: D2's life
    jump in full on Nightmare and 0.9 of it in Hell, with act bosses at 4× life. That is a step jump; the genre adds
    a climb inside the segment as well.
- **AFK.** The genre's anti-AFK tools:
  - density that rises every minute;
  - bosses scaled to the player's level;
  - hazards that hit a standing player (Brotato Nightmare's bullets and fog, HoloCure Stage 4 Hard's lightning);
  - crowd-control immunity (Megabonk);
  - healing cuts (Soulstone, DRG:S);
  - a run-ender (the Reaper, the Final Swarm).
- **Healing and defence.**
  - The genre's healing is small and slow. D2's potions, life leech and regeneration may be far more generous per
    minute; worth measuring with the harness.
  - Defence in the genre is capped (Brotato's armour/(armour+15), 60% dodge) or decays (DRG:S per stage, D2's own −40
    and −100 resistance penalties on Nightmare and Hell).
- **Loot.**
  - In D2 Survivors no item asks a level, Strength or Dexterity; gear drops magic or better; half the super uniques
    and a third of the champions drop one; act bosses drop two rares or better; and the stash carries everything
    between runs (README.md). A fresh run can therefore start in end-game gear.
  - The Diablo-flavoured genre games ration persistence (Halls of Torment's 1-3 items per run, paid in gold), tier it
    by act (Death Must Die), tie rarity to difficulty, or defer the payout (Diablo IV).

## 6. Gaps and caveats

- **Not found:**
  - Halls of Torment's XP table, per-minute monster multipliers, defence formula and Blessing values;
  - Soulstone's per-curse values and XP curve;
  - DRG: Survivor's per-hazard multipliers and stage timers;
  - typical players' level by minute in any game except the min-maxed Halls of Torment run and D2 Survivors' own
    harness.
- Typical levels for VS, HoloCure, Brotato and 20 Minutes Till Dawn are estimates or anecdotes.
- **Version-sensitive:** Halls of Torment's Oct 2026 numbers are from an experimental branch 12 days old. Death Must
  Die is still in early access and its god system is being rebuilt. Megabonk's guides predate some patches.
- **Unverified press lines:** several quotes rest on search snippets or Wikipedia's citations: PC Gamer's Galante
  interview, RPS on HoloCure and Brotato, Destructoid, IGN, Ars Technica.
- **Contradictions noted:**
  - Halls of Torment's Agony cap (IV or V);
  - 20 Minutes Till Dawn's endless scaling (additive on the wiki, "exponential" in patch notes) and its dodge cap (60
    or 70%);
  - DRG:S's overclock levels (6/12/18 officially; 8/12/18 in some guides) and stage count (5; one review says 4);
  - Brotato's Predator page still shows the old boss formula's 29,900 HP;
  - VS's Inverse speed ramp (two values on the wiki).
