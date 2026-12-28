# D2 Survivors: pace and difficulty review

2026-10-17, on main 329fead. The user asked for a review of how Vampire Survivors and the genre pace a run, what makes
Diablo II Diablo II, and how to merge the two. They also asked for the decisions to be made and turned into a plan with
tickets. This is that review and that plan. The tickets are in Linear under HOR-446, listed at the end of the plan.

The research behind it:

- [2026-10-17-pacing-research/vs.md](2026-10-17-pacing-research/vs.md): Vampire Survivors, numbers first, 62 sources.
- [2026-10-17-pacing-research/genre.md](2026-10-17-pacing-research/genre.md): nine survivors-likes and the genre's
  design writing.
- [2026-10-17-pacing-research/d2.md](2026-10-17-pacing-research/d2.md): Diablo II's own pacing, its pillars and its
  levers. Rebuilt from the agent's drafts after the scratchpad was lost; its final summary is in this review.
- [../balance/2026-10-17-pacing-today.md](../balance/2026-10-17-pacing-today.md): this game measured on main. 280 new
  harness runs, including heroes who stand still and a gearless first run.

## The verdict

- **Is the idea good? Yes.**
  - Diablo II's click-kill-loot loop is the closest thing in RPGs to a bullet heaven.
  - Halls of Torment, a Diablo-styled survivors game, sold a million.
  - No other game has D2's own monsters, items, acts and sound.
- **Is the pace good? No. The hero outgrows the game in Act I, and from Act II nothing threatens her.**
  - She is level 30 as Andariel arrives (D2 players: 13-15), and 18-28 levels above her monsters for the rest of
    Normal.
  - Every slot is full and maxed at 19:18 of a 33-minute run, and her four evolutions are done by about 10:00.
  - Her power over the threat climbs from 1.0 to 5.2 across Normal, and to 8.9 in Hell.
  - From Nightmare's and Hell's Act II on, the lowest her life goes in a typical minute is 97-100%. Ten of fourteen
    heroes who stand still from Hell's Act V survive to Baal.
- **Why? Three things.**
  - **The threat doesn't grow.** In Vampire Survivors the HP on screen grows more than 10,000 times in a run and contact
    damage 4 times. Here a monster's life grows 34 times across Normal, and its hit stays at 11-40 on every act and
    difficulty while the hero's life grows 6-7 times.
  - **She outruns it.** No act has more than 3% of its field as fast as she is. Kiting erases the walkers, and only
    missiles still reach her.
  - **Her power has four leaks:**
    - an 18-level experience lead that switches off D2's own brake;
    - chests that hand out as many level-ups as her levels do;
    - gear that asks no level, Strength or Dexterity (by design since HOR-260);
    - Nightmare and Hell at a quarter of D2's jump.
- **A first run without gear is about fair.** Power over threat stays at 0.8-1.0 through Act IV, and Act IV is a real
  wall: 7 of 21 gearless runs die there. The gear she finds, the chests and the over-levelling break it from Act II on.
- **The fix: the clock sets the threat, and D2's rules set the hero.**
  - **The threat:**
    - the field thickens across the whole run, and `/players` steps up within each act;
    - elites come at D2's rate with D2's mods, and bosses meet the hero's level;
    - monster hits grow with their level, and the swarm closes in.
  - **The hero:** she levels where D2's character would, her gear can be worn from the start but works from its D2
    level, and her chests are D2's quest rewards.
  - **Nightmare and Hell:** D2's, in full, for the hero who beat the difficulty below.

## A first run today

The opening is the most dangerous minute, then the danger goes. The left column is a new player's first run: the
harness's gearless Barbarian, the one of his three runs that killed Baal. The right is the same class picking up the
gear he finds. I also played the live site as a new Sorceress: I died at 0:11, walking into a pack at level 2.

| Time | Gearless (a first run) | With the gear he finds |
|---|---|---|
| 0:00 | Level 1, Double Swing. 9 monsters on the field, none in view. A hero who stands still here dies in 18 s (median), to Quill Rats' spikes | |
| 1:00 | Level 8, two skills. 64 alive, 17 in view, 9 of them ranged | Level 9 |
| 3:00 | Level 13. 69 alive, 46 in view, 32 ranged | Level 17, a rare helm, a buckler and gloves on |
| 6:00 | Andariel, at level 26 | Level 27, Leap Attack evolved |
| 12:00 | Level 43: five skills (Lacerator evolved), six passives | Level 43, every slot full, five evolutions |
| 18:00 | Level 50, every slot full; all at their max at 19:18 | Ten items worn: rares, Pelta Lunata, Nagelring |
| 24:00 | Level 55. Act IV's wall: 6 lives' worth of damage taken so far, lowest life 24% | |
| 30:00 | Level 63, 77 alive. Baal falls at about 32:30 | 4.8 lives' worth of damage taken in all, lowest life 45% |

The returning player is faster still: with Normal's gear and Charsi's ranks she is level 20 at 2:59. A player wrote that
he was "level 21" in under three minutes.

## What makes Diablo II Diablo II

Ten pillars. Seven fit a 30-minute run as they are and are already in. The others are its pacing, its trading and its
hardcore (d2.md §1).

| Pillar | What the player feels | In a 30-minute run? |
|---|---|---|
| The click-kill-loot loop: drop sounds, name colours | A drip of small rewards, anticipation at each kill | Yes: the genre's own loop. In |
| Randomized loot: affixes, rarities, uniques, the one item | The slot machine; the hunt for the item that changes the build | Yes, across runs more than within one. In, but gear asks nothing |
| Builds: trees, synergies, one point a level | Identity (the Hammerdin, the Javazon), planning, payoff that comes online slowly | The form fits; D2's tempo doesn't. The pacing problem lives here |
| Three difficulties carrying one hero | Mastery and return: the same world bites, and the hero who beat it is the proof | As a continued run, or over runs. Not as a level-1 hero on Hell |
| Monsters with mods: champions, uniques, immunities | A named threat in a crowd you read, then fight or flee | Yes: the genre's elite beat, with D2's names. In, at a fifth of D2's rate |
| Acts and their bosses | A journey with a climax each | Yes, and in: five acts of six minutes |
| The dark, gothic tone and the sound | Dread and atmosphere | Yes, and in |
| Farming runs (Mephisto, Baal, Cows) | One more run: a short loop with a lottery at its end | Very well: a survivors run is a farming run. In |
| Hardcore | Real stakes | A run already ends at death; full hardcore is for later |
| Trading | Wealth, status | No: single-player. Charsi's store stands in |

## What makes a bullet heaven work

"Bullet heaven" is the genre's name for itself: the player is the bullets. Valve made it an official Steam tag in May
2026. Its pillars, as Vampire Survivors set them and the genre kept them (genre.md §2):

| Pillar | What it is |
|---|---|
| One input | Movement only; everything fires on its own |
| One decision | The level-up card: pick 1 of 3 |
| Few slots, many candidates | 6 weapons (level 8) and 6 passives (level 5): 77 picks to a full build |
| Goals you can plan | Evolutions: a maxed weapon, its passive and a boss chest from 10:00 |
| A short run with a hard end | 30 minutes, then the Reaper |
| The power curve as the reward | Weak at 1:00, clearing the screen by 15-20:00, while the threat keeps catching up |
| Slot-machine feedback | Gems every second, a card every 10-25 s, chests that spin |
| Meta between runs | Gold buys small permanent boosts; no run is wasted |

**How Vampire Survivors paces a run** (vs.md §10). The numbers below are VS's; the comment after each says how this game
compares.

1. **Early levels are cheap:** level 10 at 2-3 minutes. This game is as fast (1:29), so fast early levels are not the
   problem.
2. **XP per kill stays flat while HP climbs:** regular enemies go from 5 to 500 HP and give 1-3 XP each. Damage sets
   the levelling speed.
3. **The roster changes every minute,** alternating walls (5:00, 16-24:00) and floods (11:00, 28-29:00).
4. **Bosses and some late waves scale with the player's level** (50-250 HP × level), so a boss stays a check.
5. **The build fills at 50-90% of the run.** Strong players finish at about 15:00, average ones at 25-27:00.
6. **Big jumps come from chests, rationed by the clock:** one every 1-3 minutes, and evolutions only from 10:00.
7. **The threat outgrows the player.** Her output grows 400-700 times. The HP on screen grows more than 10,000 times,
   the count from 15 to 300, contact damage 4 times.
8. **Death comes from contact and being trapped:** rings, walls, swarms at speed that push the crowd into you. Healing
   is scarce: 0 regeneration to start, a 30-HP chicken now and then.
9. **The end is a hard cap:** the Reaper at 30:00.
10. **Harder tiers multiply the same content, and pay you to opt in** (Curse, Hyper, Inverse).

**The rest of the genre agrees** (genre.md §5.1):
- The threat is set by the clock, not by the player's level. HoloCure's enemies go from 8 to 3,000 HP in 20 minutes.
- Only bosses follow the player's level. Halls of Torment tried scaling to the player's performance and removed it.
- Every run ends hard; difficulty tiers are opt-in and pay more; healing is scarce and defence is capped.
- Studios answer "too easy" by adding threat, not by taking power away. Soulstone Survivors' one attempt to cut the
  player's power was reverted within two days.

## Who has put Diablo into a horde game

| Game | What it does | What it teaches |
|---|---|---|
| Halls of Torment | Late-90s ARPG look, 30-minute runs, a paper doll with rarities. Abilities only from 11 drops a stage; 1-3 items kept a run, bought back with gold; better rarities only at a higher Torment, which also raises enemy HP | A stronger kit buys a harder tier, not an easier run |
| Death Must Die | Persistent gear tiered by act; rarity rolls on the cards; magic find that also strengthens enemies | Box gear in by act and difficulty. Its warning: patch after patch eased it, and "nearly AFK" builds reach its top tier |
| Diablo III's Greater Rifts | A 15-minute run; each level ×1.17 monster life; the time sets the next level | A multiplicative ladder that pays out |
| Diablo IV's Infernal Hordes | 60-second waves, a boon with a bane after each, no loot until the end | Defer the payout, and let the player choose the risk |
| Diablo II's `/players` | Monster life and experience × (players + 1) / 2, damage +6.25% a player on Nightmare and Hell, fewer no-drops | D2's own difficulty slider: opt-in, and it pays |

## The fit: the genre's parts in Diablo II's terms

D2 has a part for every piece of the genre's structure, and the game uses most of them. Four are missing or misused:
- the threat's clock;
- bosses that meet the hero's level;
- monster hits by level;
- D2's experience brake.

Gear requirements: the user's design (2026-10-17) is that gear can always be worn, but works only from its D2 level.

| The genre's part | Diablo II's part | Today | Decision |
|---|---|---|---|
| A character | A D2 class | In | Keep |
| 6 weapons to level 8 | D2's skills on their trees, with required levels and synergies | In | Keep |
| 6 passives to level 5 | Masteries, auras, passive skills | In | Keep |
| Evolutions from boss chests after 10:00 | D2's late skills over a maxed base and its catalyst | In, but four are done by about 10:00 | From boss chests, from Act II |
| Chests that give levels to what you hold | D2's quest rewards (Den of Evil, Radament, Izual's skill points) and the elites' loot | 59 level-ups from chests a run, beside 65 from experience | Quest rewards at the act bosses; elites drop loot and gold |
| XP flat per kill, levels slowing on their own | D2's experience with its level-difference penalty | Shifted 18 levels (`LEVEL_LEAD`) | D2's penalty, no lead |
| A minute-by-minute stage table | D2's acts and areas, and the super uniques on their schedule | In, but the field starts again each act | The field thickens across the run |
| Enemies that keep up with you | D2's run speed for monsters that chase | The field walks at 32-60% of her base pace | The swarm closes in |
| Contact damage that grows 4 times | monlvl.txt's damage by monster level | 11-40 a hit everywhere (`monsterHitShare`) | D2's hits by level |
| Bosses at HP × the player's level | D2R's Terror Zones: uniques at the hero's level + 5 | Act bosses at their own level, plus a doom timer | Act bosses and super uniques meet the hero's level |
| Opt-in tiers that multiply and pay (Curse) | `/players 1-8`, Nightmare, Hell | Fresh Nightmare and Hell at a quarter of D2's jump | `/players` as the slider; Nightmare and Hell in full |
| The Reaper | Baal | In | Keep |
| PowerUps | Charsi's ranks | In, with endless ranks | Keep; measure the returning player |
| Scarce healing | D2's potions, belt, regeneration, leech | Heroes who stand still get half to all of their damage back | Keep D2's; real incoming damage makes it matter |
| Loot | D2's items with their requirements | No item asks a level, Strength or Dexterity (HOR-260) | Worn from the start, red and inactive until her level reaches it (the user's design) |

## What's wrong today

All from docs/balance/2026-10-17-pacing-today.md unless noted: fresh Normal, smart builds, kiting, with the gear she
finds.

1. **The threat barely grows.**

   | | Vampire Survivors, one run | D2 Survivors, Normal |
   |---|---|---|
   | A regular monster's life | ×100 (5 → 500) | ×34 (181 → 6,172 by act, as met) |
   | A regular monster's hit | ×4 (5 → 20) | ×2 (11 → 18-26) |
   | Monsters on the field | 15 → 300, held across the run | 64-111, back to the act's opening each act |
   | HP on screen over the run | ×10,000-25,000 | about ×50 [estimate] |
   | The player's output over the run | ×400-700 | hundreds of times |

   - **Power over threat by act:**
     - fresh Normal: 1.0 / 1.1 / 2.1 / 2.2 / 5.2;
     - fresh Nightmare: 1.8 → 7.1;
     - fresh Hell: 1.9 → 8.9;
     - continued Nightmare: 1.4-2.0;
     - continued Hell: 1.0-1.7.
   - **History:** before HOR-144, toughening ran on across acts. By Act V the average monster had about 30,000 life
     against Act I's 200, and kill rates fell to a tenth. So the threat has to grow mostly through the field, elites,
     bosses and hits, not by inflating every monster's life.

2. **Monster hits stay flat.**
   - **The rule:** a monster past Normal level 10 hits for a share of its D2 damage (`difficulty.ts monsterHitShare`):
     0.8 at level 14, 0.5 at 24-27, 0.4 at 39. Fresh Nightmare and Hell add a quarter of D2's jump on top.
   - **The result:** the field hits for 11-40 in every act on every difficulty, while her life grows 6-7 times and her
     gear and passives take two thirds off each hit. An average monster needs 16 hits to kill her in Normal's Act I and
     96-112 in Act V.
   - **Why it's wrong:** the share stands in for the Vitality a fresh hero lacks. But she is 18-28 levels over her
     monsters, so she isn't short of it.

3. **She outruns everything.**
   - Her pace is 155-401 against the field's 88-134, and no act has more than 3% of its field as fast as she is. The
     fodder walks at 32-60% of her base pace.
   - Melee is 0-19% of the damage she takes; missiles are 66-95%, mostly chip with nothing within 60 units of her.
   - In Vampire Survivors the swarm walks near the player's speed and closes in from every side.

4. **She levels 18-28 above her monsters.**

   | Act's end | I | II | III | IV | V |
   |---|---|---|---|---|---|
   | Her level minus her monsters' (fresh Normal) | +18 | +24 | +26 | +28 | +13 (Baal's Throne) |
   | A D2 player kills the act boss at | 13-15 | ~17-20 | 20-25 | ~25 | 26-31 (Blizzard advises ~40) |

   `experience.ts LEVEL_LEAD = 18` shifts D2's level-difference penalty 18 levels. It only starts to bite 24 levels
   over her monsters, which is where she sits. In D2 the penalty holds a character near her monsters.

5. **Chests double the cards.**
   - A Normal run opens 64 chests: 59 level-ups and 4 evolutions, beside her 65 level-ups from experience. A champion
     pack's chest is a skill point, which D2 never gives for a champion.
   - The skill slots fill at 14:30, the passive slots at 7:30, and every slot is maxed at 19:18 (Act III). Four
     evolutions come, the first at about 4:00 and the last by 9:00-10:40.
   - HOR-416, now merged, stops field chests' level-ups from Act III and moved the fill to 25:44 in its measurements.

6. **Gear asks nothing, and gear decides the run.**
   - No item asks a level, Strength or Dexterity (README). The user removed requirements on purpose on 2026-10-15
     (HOR-260): every run starts at level 1, and red, unwearable gear got in the way.
   - The gear she finds within a run takes power over threat from the gearless run's 0.8-1.0 to 2.1-5.2 in Acts III-V.
   - The stash carries everything between runs, so a returning hero wears her Hell gear in the Blood Moor: level 20 at
     2:59.

7. **The danger is at the wrong end.**
   - **The opening:** a level-1 hero who stands still dies in 18 s (median), to Quill Rats' spikes. The field lets in up
     to 30 ranged monsters from the first second (`field.ts RANGED_FLOOR`).
   - **After it:**
     - a kiting hero loses 7-26% of her life a minute;
     - from Nightmare's and Hell's Act II on, the median minute's lowest life is 97-100%;
     - 10 of 14 heroes who stand still from Hell's Act V survive to Baal;
     - 4 of 14 stand through all of a continued Hell (36-37 minutes).
   - **What keeps a standing hero alive:** what comes back to her. Prayer, leech, Find Potion and regeneration give her
     half to all of what she loses.

8. **Nightmare and Hell are not D2's.**
   - **A fresh run** starts at level 1, 35 levels below Hell's areas, against monsters given a quarter of D2's jump
     (`difficulty.ts TAKEN`). Normal's gear and Charsi's ranks come with her.
   - **Two Hell rules run backwards (d2.md §4):**
     - `playerAfflictions.ts` shortens the monsters' chills and curses on the hero by 2 and 4. D2 shortens the hero's on
       the monsters, so here a Hell curse lasts a quarter of D2's.
     - `combat.ts isImmune` lets any curse that raises damage taken break every immunity. In D2, Amplify Damage breaks
       only physical immunity, and Lower Resist and Conviction take a fifth of their value off an immune.

**The players say the same** (the r/diablo2 thread and AMA, 2026-10-16):

- From Act III on a hero can stand still and live; a survivors game needs its losses for the power to be felt.
- A Necromancer left alone in Hell never fell to half life.
- Hell's Act V finished at level 76 without a death.
- Nightmare and Hell feel like fighting level 1 monsters.
- An Amazon with Evade is close to untouchable through a full run.

**What works, and stays:**
- the D2 content: acts, areas, super uniques on their schedule, bosses, drops, sound;
- the 6 + 6 slots, the cards, and the evolutions as D2's late skills;
- the continued run, the Cow Level, Charsi;
- a first run without gear, which is close to fair through Act IV;
- the balance harness, which can now measure every decision below.

## The decisions

Taken by me, as the user asked, from the research. Each is the most D2-faithful answer that also follows the genre's
rule.

**The threat**

1. **The run's clock sets the threat, not the hero's level.** That is the genre's rule, and D2's: an area's monsters
   have the area's level.
2. **The field thickens across the whole run.** The floor climbs from Act I into Act V, towards 250-300 alive late (VS:
   15 → 300), instead of starting again at each act. A performance budget gates it.
3. **The first minute is gentle.**
   - At most 2-3 ranged monsters until 1:00, rising to the normal cap by 2:00. Today the cap never falls below 30.
   - The floor climbs from about 8.
   - A new player learns to move before the spikes come (VS opens with 10 one-hit bats).
4. **D2's `/players` replaces the in-act toughening.**
   - `/players` steps from 1 to 8 over each act's six minutes, by D2's own table: life and experience × (n+1)/2, and on
     Nightmare and Hell damage and attack rating +6.25% a player. It replaces `lifeScale`'s ×1 → ×2.8.
   - Each act opens soft and ends hard: the genre's sawtooth.
5. **Elites at D2's rate, with D2's mods.**
   - Champion and unique packs in D2's proportion to the field: about 1 per 100-150 monsters on Normal, and 3-5 and 5-9
     times that on Nightmare and Hell, where today Normal has one every 90 s.
   - D2's dangerous mods: auras (Conviction, Fanaticism, Might, Holy Freeze, Holy Shock, Holy Fire, Blessed Aim),
     Multiple Shots, Mana Burn, the Enchanteds' +75% resistance, Possessed champions.
   - The extra packs drop no chest.
6. **Bosses meet the hero's level.**
   - Act bosses and super uniques stand at max(their D2 level, the hero's level + 5), D2R's Terror Zone rule for
     uniques, up to the difficulty's cap. Their life, damage and experience come from monlvl.txt at that level.
   - The genre's one level-scaled rule: a boss is a check however far ahead the hero is. The doom timer stays, as the
     backstop for weak builds.
7. **Monster hits grow with their level, as D2's do.** `monsterHitShare` goes once the hero levels where D2's character
   would (decision 9): she then has D2's life for her monsters' level, so nothing needs standing in for it. Measured in
   steps.
8. **The swarm closes in.**
   - Monsters that chase use their D2 run speed while they chase, instead of the average of walk and run.
   - The field spawns all round her, so walking away walks into the next pack.
   - Item Faster Run/Walk follows D2's diminishing returns. Check D2MOO's rule; the commonly cited one is
     150 × FRW / (150 + FRW).

**The hero**

9. **She levels where D2's character would.** `LEVEL_LEAD` goes from 18 to 0: D2's 5 free levels, then
   81/62/43/24/5%.
   - Levels stay fast early and slow once she is ahead of her area, by D2's own rule.
   - Target: Andariel at about 18-22, Baal at about 45-52.
10. **Gear can be worn from the start, but works from its D2 required level** (the user's design, 2026-10-17). Every
    run starts at level 1, so nothing refuses to be worn (HOR-260's point). An item above her level is worn but
    inactive, shown in red, giving nothing. It switches on by itself the moment she reaches its level: a mid-run spike
    she earns, with no menu. A worn weapon still inactive falls back to the swap set's (II). Level only: Strength and
    Dexterity stay out (HOR-175).
11. **Chests are D2's quest rewards.**
    - Champions' and uniques' chests give loot and gold, never a level-up. HOR-416, now merged, is the first step.
    - An act boss's chest gives its act's quest reward:
      - Andariel: 1 skill point (the Den of Evil);
      - Duriel: 1 (Radament);
      - Mephisto: 5 attribute points (Lam Esen's Tome);
      - Diablo: 2 skill points (Izual);
      - Baal: +10 to all resistances (Anya), once a difficulty.
12. **Evolutions from boss chests, from Act II on.** From a super unique's or an act boss's chest, at D2's required level
    (HOR-426), never in Act I. That is Vampire Survivors' 10:00 rule, in acts.
13. **Charsi's ranks stay** (the genre's meta: no run wasted). The harness's returning player (`--replay`) is measured
    against the targets; if the endless ranks push a run out of band, they get a cap.
14. **Drops follow D2's quality rolls more closely, only if gear still dominates** after phase 2: measured first
    (HOR-461).

**Nightmare and Hell**

15. **Nightmare and Hell are D2's, for the hero who beat the difficulty below.**
    - The continued run meets D2's jump in full: Hell's life 0.9 → 1.0, measured.
    - A fresh Nightmare or Hell run from the menu starts as the class's hero who last beat Baal on the difficulty below,
      with her level, build and gear. It no longer starts a level-1 hero against softened monsters.
    - `TAKEN`'s softening goes.
16. **Hell's rules as D2's:**
    - the difficulty divisors the right way round;
    - immunities broken only as D2 breaks them;
    - the elites' added resistances.
17. **`/players` becomes an opt-in slider** at the campfire, 1-8, paying experience and drops by D2's breakpoints: the
    genre's Curse in D2's terms. It's how a strong account finds a challenge on Normal.

**How**

18. **The harness's pacing check gates every change.** The targets below become an automated check, run on fresh
    Normal, continued Nightmare and Hell, the gearless first run, the returning player and the hero who stands still. No
    pacing change merges without its numbers.
19. **Class outliers wait for the new curve.**
    - HOR-418 (the Smiter), HOR-419 (the bow Amazon), HOR-429 (the Necromancer's Act I stall) and HOR-430 (the
      Sorceress's Act I deaths) are measured again once phases 1-2 land.
    - HOR-420 (D2's basic Attack outside the slots, and picking the first skill) comes with phase 3, since it changes
      the opening.

## A run under the plan

The same five acts and the same 33 minutes, but the threat leads and the hero catches up.

| Time | What happens | What it asks of you |
|---|---|---|
| 0:00 | A handful of Fallen and Zombies in the Blood Moor, few ranged. The first level within seconds | Learn to move |
| 0:35-5:15 | Corpsefire, Bishibosh, Rakanishu, Griswold and the Countess on their schedule, each at the hero's level + 5 with D2's mods; the field climbs | Pick a direction |
| 6:30 | Andariel at about level 18-22 + 5: a 40-65 s fight. Her chest: the Den of Evil's skill point | |
| 7:00 | Act II opens soft (`/players 1`), its monsters a step up in D2's levels; the field starts thicker than Act I's | |
| 9-13:00 | Champion packs with auras; the swarm runs when it chases. The first evolution, from Radament's or Duriel's chest | Plan the evolution |
| 13:30-26:00 | Acts III-IV: the field climbs towards 200, every act's last minutes at `/players 8`. Mephisto's Tome, Izual's two points | Answer the elites |
| 26-33:00 | Act V at 250-300 alive; the build fills about now. Baal at the hero's level + 5 | Survive the Throne |
| After | Continue into Nightmare: D2's jump in full. Its first act hurts, then she catches up with 8 + 8 slots | Go on, or bank the run |

## The plan, phase by phase

Each phase ships playable, measured by phase 0's pacing check. Each ticket is measured alone and tuned to land in the
band, not to stack blindly.

| Phase | What | Size | Gate |
|---|---|---|---|
| 0. The yardstick | The targets as an automated harness check, and a baseline of main | S | It runs on main and reports today's numbers |
| 1. D2's own rules, where the game breaks them | Hell's divisors; immunities; D2's experience penalty with no lead; gear that works from its level; the gentle first minute; D2's basic Attack and the first pick (HOR-420) | M-L | Each ticket meets its targets and breaks no guard rail |
| 2. The threat clock | `/players` within each act; the field across the run; elites at D2's rate with D2's mods; bosses at the hero's level; hits by level; the swarm that closes in | L | Power over threat 0.8-2.0 in every act of fresh Normal |
| Playtest | The user plays three runs: fresh Normal, continued Nightmare, Hell | - | If it isn't harder and more fun, stop and rethink |
| 3. The hero in D2's units | Quest rewards at the act bosses; evolutions from Act II; drops and Charsi's ranks, measured; the mana spike | M | The build fills at 26-33:00; the first evolution from 10:00 |
| 4. Nightmare and Hell, D2's | The full jump for the continued hero; fresh Nightmare and Hell as the hero who beat the difficulty below; `/players` as the slider; the returning player's ranks | M-L | Power over threat 0.8-1.8 in every act of a continued run; a hero who stands still dies on Hell |
| 5. Classes on the new curve | HOR-418, 419, 429 and 430, measured again and fixed | S each | Every class within 0.5-2× the median |

**The tickets** (Linear, under HOR-446; each is blocked by the ones it needs):

- **Phase 0:** HOR-447, the pacing targets as an automated harness check, with a baseline of main.
- **Phase 1:**
  - HOR-448: Hell's divisors the right way round;
  - HOR-449: immunities broken only as D2 breaks them;
  - HOR-450: D2's experience penalty with no lead;
  - HOR-451: gear worn from the start, working from its D2 level (the user's design);
  - HOR-452: a gentle first minute.
  - HOR-420: D2's basic Attack and the first pick, moved up from phase 3 after the AMA (a player asked, and the user promised it).
- **Phase 2:**
  - HOR-453: `/players` within each act;
  - HOR-454: the field across the run;
  - HOR-455: elites at D2's rate with D2's mods;
  - HOR-456: bosses meet the hero's level;
  - HOR-457: monster hits by level;
  - HOR-458: the swarm closes in.
  - HOR-454's performance gate includes the desktop app (HOR-466 reviews the Windows desktop app's performance).
- **The playtest:** HOR-459, for the user.
- **Phase 3:**
  - HOR-460: D2's quest rewards at the act bosses;
  - HOR-426: evolutions from boss chests from Act II;
  - HOR-461: drops, measured (uniques per run against D2's chances);
  - HOR-472: a spike on D2's mana as the casting resource, with the mana orb as its meter.
  - HOR-416 is done: the first step of the chests, merged on 2026-10-17.
- **Phase 4:**
  - HOR-462: continued Hell's full jump;
  - HOR-465: fresh Nightmare and Hell as the hero who beat the difficulty below;
  - HOR-463: `/players` as the slider;
  - HOR-464: the returning player and Charsi's ranks.
- **Phase 5:** HOR-418, HOR-419, HOR-429 and HOR-430.
- **Outside the phases, from the AMA (2026-10-16):**
  - HOR-466: a review of the Windows desktop app's performance;
  - HOR-470: a review of the sound and music levels;
  - HOR-467: a fresh Nightmare or Hell run's slots;
  - HOR-468: the HUD lost after Baal.

## How we'll know it works

The harness's pacing check (`npm run balance:pacing`, HOR-447; the targets are `tools/harness/targets.ts`): smart builds,
7 classes, 2-3 runs each, kiting unless noted. Today is its baseline on main 3b4b4f1
([../balance/2026-10-17-pacing-baseline.md](../balance/2026-10-17-pacing-baseline.md)): fresh Normal with gear unless
noted, power over threat with that run's Act I as 1.

| Measure | Today | Target |
|---|---|---|
| Level at Andariel / at Baal (fresh Normal), as each arrives | 29 / 67 | 18-22 / 45-52 |
| Her level minus her monsters', any act (its median minute) | +13 to +28 | at most +8 |
| Level 10 at | 1:45 | 1:30-3:00 |
| The build full (median; a Baal kill without it counts as later) | 25:19 (17 of 21 filled) | 26:00-33:00 |
| The first evolution / the last | 4:35 / Act II | from 10:00 / Act IV or later |
| Power over threat, every act of fresh Normal | 1.0-5.0 (1.0 / 1.1 / 1.8 / 2.8 / 5.0) | 0.8-2.0 |
| Power over threat, fresh Normal without gear | 0.7-2.7 (0.8 / 0.7 / 1.0 / 1.2 / 2.7) | 0.7-1.6 |
| Life lost a minute (kiting), Acts II-V | 0.05-0.12 | 0.15-0.40 |
| Kiting runs that die (fresh Normal) | 1 of 21 (with gear), 10 of 21 (without); 1 of the 42 in the first 3 minutes | 10-30% with gear, 30-50% without, none in the first 3 minutes |
| A hero who stands still: Act I start | dies in 19 s (median; 0 of 14 last 60 s) | survives the first 60 s |
| A hero who stands still, from Act II on | Normal Act II: 14 of 14 dead within 3:00 (median 0:47); Act V: 8 of 14 (median 2:35), 4 stand to Baal. A continued Hell's Act I: 0 of 14 dead within 90 s (median 4:23), 3 stand to its end | dies within 3 minutes on Normal, 90 s on Hell, on every act |
| Melee's share of the damage she takes | 1-22% | 25-50% |
| Monster hit, Act I → Act V (fresh Normal) | 11 → 19 (×1.7) | grows with D2's levels, ×3 or more |
| Kills a minute | 306-527 | 200-800: the spectacle stays |
| Act boss fight | 10-36 s (Andariel 36, the others 10-18) | 30-90 s, the doom timer a backstop only |
| Continued Nightmare/Hell, power over threat | 1.3-2.2 / 1.2-1.8; neither's first act its hardest | 0.8-1.8, each difficulty's first act its hardest |
| Returning player (`--replay`), power over threat | 1.7 (Act V) to 6.9 (Act I) times a fresh hero's | within 25% of a fresh hero's |
| Frame time at the field's peak | Act IV budget (docs/perf); not in the check, whose runs draw no frames. The field peaks at about 91 alive (Act I) | within the same budget at 300 alive |

## Risks, and what we're not doing

- **Too hard at once.** Phases 1 and 2 both take power from the hero or add threat. Each ticket is measured alone, and
  the later ones tune to the band: `/players` can top out at 4 instead of 8, and the field at 200.
- **Levels that stop feel bad.** D2's penalty stops levels when the hero is ahead, which survivors players don't
  expect. The target keeps level 10 at 1:30-3:00, and the field's growth keeps experience coming. Watch the per-minute
  curve.
- **Nerfs feel bad** (Soulstone's lesson). Most of this plan adds threat. The hero-side changes are D2's own rules (the
  penalty, quest rewards), and the changelog says so.
- **Performance at 300 alive.** Gated by the perf budget; the field's growth stops where the budget does.
- **Fresh Nightmare and Hell as a snapshot start** changes how players reach Hell. It needs the snapshot saved when
  Baal falls, and the menu to show which hero starts.
- **Not doing:**
  - the threat following the hero's level everywhere (Terror Zones on every monster): levels would feel pointless, and
    Halls of Torment removed it;
  - D2's experience curve (HOR-394 measured it starving Act I);
  - slowing the cards' rate;
  - sets, runewords and mercenaries (deferred by the user).

## Sources

- **Vampire Survivors:** vs.md. The wiki's XP module and stage tables, Steam's achievement percentages, Luca Galante's
  interviews (PC Gamer, Android Police, Pocket Tactics), reviews (IGN, Ars Technica, Eurogamer, Rock Paper Shotgun).
- **The genre:** genre.md. Halls of Torment, HoloCure, Death Must Die, Brotato, 20 Minutes Till Dawn, Soulstone
  Survivors, DRG: Survivor and Megabonk, from their wikis, patch notes and developer interviews. JB Oger's and Peter
  Howell's analyses. Diablo III's Greater Rifts and Diablo IV's Infernal Hordes.
- **Diablo II:** d2.md. The Arreat Summit, D2MOO (the 1.10-1.14 code reconstruction), the repo's extracted 1.14
  tables, Erich Schaefer's postmortem, and Brevik and Schaefer interviews.
- **This game:**
  - docs/balance/2026-10-17-pacing-today.md (280 runs on main), 2026-10-16-pacing.md, 2026-10-16-build-length.md
    (HOR-416) and 2026-10-16-player-feedback.md;
  - the code (experience.ts, difficulty.ts, enemies.ts, field.ts, upgrades.ts, combat.ts, playerAfflictions.ts);
  - the live site, played on 2026-10-17;
  - the r/diablo2 thread of 2026-10-16, and players' posts on X.
