# Terror tiers: the endless endgame after Hell (HOR-531)

**Status:** spec for the user's approval, reviewed once (§6). No code yet; the build tickets are filed once it's approved.

The user (17 Oct): "something like scaling maps from POE with affixes and scaling difficulty." A player asked for an
endless mode to sink 100 hours into, and for "an endless cow level that gets trippier with time".

The north star stays D2 1.14. The numbers come from D2's tables or from D2R's Terror Zones (phase-2's
`docs/design/2026-10-17-pacing-research/d2.md` §6). Path of Exile lends only the frame: a chosen tier, its affixes,
and what they pay.

## 1. What the player sees

- **The unlock.** Hell's Baal opens **Terror tier 1** for the class: **TERROR 1** under Hell at the campfire.
- **The hero.** A tier run starts as the hero who killed Hell's Baal, with the class's gear. HOR-465 keeps no such hero
  today ("Hell's opens none", `meta.ts keepSnapshot`), so this is a new snapshot slot. Each cleared tier updates it.
- **The menu.** D2's stone panel shows three saved offers (Q1), each with its act, affixes and pay.
- **A tier run** is one act of about 6 minutes:
  - The title card names the tier and affixes, which stay listed under the HUD's top bar.
  - The first minute is /players 1 and gentle. Only Act I has that today (HOR-452), so tiers give it to every act.
  - /players climbs by the act's clock (HOR-453). The affixes ride every elite pack, and from tier 6 the horde.
  - At ~6:00 the act's boss comes, or the Cow King.
- **Victory:** "TERROR TIER 7 CLEARED: tier 8 is open", with **NEXT TIER** (new offers, same hero), **CHARSI'S WARES** or
  **END THE RUN**. Chaining is the endless part.
- **Death** ends the run (Q2). Save and Exit resumes it as any run; a run abandoned unsaved counts as a death.
- **The score:** the class's best cleared tier, shown at the campfire and on both end screens and kept in save codes.

## 2. The rules

### 2.1 Monster level

Tier N sets **every area to monster level 85 + N**, as a Terror Zone sets a zone to one level. 85 is Hell's Worldstone
Keep and Throne (levels.txt MonLvl3Ex). Champions keep +2, and uniques and their minions +3 (`ELITE_LEVELS`).

| Tier | Monster | Champion | Unique | monlvl L-HP(H) | L-DM(H) | L-XP(H) |
|---|---|---|---|---|---|---|
| Hell, Act V | 85 | 87 | 88 | 6,182 | 96 | 51,195 |
| 1 | 86 | 88 | 89 | 6,297 | 98 | 52,554 |
| 10 | 95 | 97 | 98 | 7,332 | 107 | 64,785 |
| 14 | 99 | 101 | 102 | 7,792 | 111 | 70,221 |
| 24 | 109 | 111 | 112 | 8,942 | 124 | 83,811 |

- **Tier 1's step depends on the act.** Hell's areas run from 67 to 85. So tier 1 gives Act I's monsters ×1.53 life
  and ×1.29 damage, and Act V's ×1.02. After that, a tier adds about 1.9% life and 1-2% damage.
- **Past 99.** 1.14's monlvl.txt has real rows to 109 (+115 L-HP(H) and +1,359 L-XP a level). Row 110 (10,000 / 130 /
  160,000) breaks the pattern and is skipped. Past 109, each level adds the mean step of rows 100-109. `monlvl.ts`,
  which stops at 99 and clamps, gains those rows.
- **In code** a tier is the Cow Level's override (`acts/cows.ts farmLevel`, `monlvl.ts levelRatio`).
- **Act bosses** stand at the higher of HOR-456's level (the hero's + 5, capped at 99; Hell's Baal is 99 anyway) and
  the tier's + 3, uncapped. They grow only from about tier 11; until then /players and the affixes make the check.
- **The teeth.** Level alone is soft, so:
  1. **/players' top** goes from phase-2's 6 to 7 at tier 2, and to D2's 8 from tier 3. At 8 that's ×4.5 life and
     +43.75% damage.
  2. **The affixes** (§2.2), whose count stops at 5 at tier 12.
  3. **/players past 8, one more a tier from tier 11.** D2's ×(n+1)/2 life and +6.25% damage, read past its table
     as monlvl is past 99. Without it, tiers past 12 differ by 2% and the ladder goes flat. No extra drops.

  D2R's Herald step (+1,000% life, +250% a tier) stays the last resort.
- **Shares:** the continued Hell's (`difficulty.ts`), as HOR-530 leaves them.

### 2.2 Affixes

An affix is a D2 monster mod given to the whole run, as D2R 3.0 rolls one enchant per game (d2.md rates that source C,
community). Each one is already built on phase-2 (`enemies.ts MODS`, `randomUniques.ts`, `monsterAuras.ts`).

| Affix | monumod.txt | From tier | Carried by |
|---|---|---|---|
| Extra Strong, Extra Fast | `strong`, `fast` | 1 | elites; the horde from tier 6 |
| Cursed | `curse` | 1 | elites |
| Fire, Cold or Lightning Enchanted | `fire`, `cold`, `lightning` | 1 | elites; the horde from tier 6 |
| Mana Burn | `manahit` | 1 | elites; the horde from tier 6 |
| Spectral Hit, Stone Skin, Multiple Shots | `spectralhit`, `stoneskin`, `multishot` | 2 | elites (Multiple Shots: shooters only) |
| Possessed | `possessed` (a champion type) | 3 | every champion pack |
| More elite packs | levels.txt MonUMin/MonUMax ×1.5 | 3 | the act |
| Might, Fanaticism, Conviction or Holy Freeze | `aura` (D2MOO `gAuraMods`) | 4 | every unique, in place of its own aura |
| Less life regeneration | (the hero) | 5 | Replenish Life and potions heal 40% less |
| No potions in the belt | (the hero) | 7 | potions heal as they're walked onto |

- **The horde** takes only `MINION_MODS`, at monumod's minion share (`ENCHANT_SHARE`).
- **How many.** 1 at tiers 1-2, 2 at 3-4, 3 at 5-7, 4 at 8-11, and 5 from 12. None twice, at most one aura and one
  Enchanted. An elite that rolled the mod itself doesn't take it twice.
- **Hero penalties** (the survivors twist) count and pay as one affix. Double pay would reward builds that don't care.

### 2.3 Rewards per affix

| Reward | Per affix | D2 lever |
|---|---|---|
| More drops | /players 3, 5, 7 for drops at 1, 2, 3 affixes | NoDrop: a Hell monster's 62.5% falls to 39%, 24% and 15%, so the horde drops ×1.6, ×2.0 and ×2.3 |
| Better drops | +25% Magic Find | D2's MF, diminishing on uniques, sets and rares |
| Experience | +10% | on top of level and /players |
| Gold | +25% Gold Find | Charsi's endless ranks |

Past 3 affixes, drops stay at 7's (D2's table stops at 8). The NoDrop rule isn't built; phase 3 builds it for HOR-463
(Backlog) too.

### 2.4 The ladder

- Clearing N opens N+1, endlessly. The save gains the `terror` snapshot and
  `terror: Record<ClassName, { open; best; offers }>`, with a version bump; save codes carry both, read strictly.
- A tier run sets no best time, so Charsi's stock (`runItemLevel`, at most 85) stays. Her gamble changes (Q3).

### 2.5 The Cow tier

- **The key is Wirt's Leg,** as in D2. A hero carrying it finds one offer turned into **the Moo Moo Farm**, and the leg
  is used if it's taken. Without a leg, 1 offer in 12 is the farm.
- **The run:** a tier's length, level and affixes; Hell Bovines, then the Cow King and his 6 (superuniques.txt: Magic
  Resistant, Lightning Enchanted).
- **Trippier with time,** in three 2-minute steps:
  1. The hue drifts and the moos come oftener.
  2. The herd is Extra Fast and the music wobbles.
  3. The colours cycle and the herd doubles.

  The colours never flash more than 3 times a second, and they hold still under reduced motion.
- **It pays** its affixes and the Cow King's treasure class, and it clears its tier. There's no ×1.5: Griswold gives a
  leg in any run (`cowLevel.ts`), so a bonus would make cows the ladder.

## 3. Design questions

### Q1. One rolled run per tier, or a choice of three?

| Option | For | Against |
|---|---|---|
| A. One rolled run | Simplest; D2R's one zone at a time | A roll against the build (an immune act, Conviction on a caster) is a wall |
| **B. Three offers, pick one** | PoE's choice: the player picks the risk | A panel, and offers kept in the save |
| C. Pick the act | Full agency | One act farmed forever |

**Recommendation: B (kept).** The issue's "somewhere hard that *they choose*": a build steers around its counter. An
offer rerolls only once played.

### Q2. What does death on a tier cost?

| Option | For | Against |
|---|---|---|
| A. Nothing | Gentle | No tension |
| **B. The run's experience and its offer** | D2's feel: death costs progress, not the character | The stake is time |
| C. Drop a tier | PoE's bite | Punishes the veterans the mode is for |

**Recommendation: B (kept).** Gold and stashed finds stay. The levels gained since the last cleared tier are lost, a
little harsher than D2, which never takes a level. The best tier never falls. Six minutes is a fair survivors stake.

### Q3. How do gear rewards stay meaningful when gear works at any level (HOR-490)?

| Option | For | Against |
|---|---|---|
| **A. Item level follows the tier, to 99** | D2's rule (item level = monster level) | Short-lived (below) |
| **B. Quantity and rarity per affix** | More rolls at the perfect item, endlessly | A chase, not power |
| C. Terror-only drops (Sunder Charms) | A clear carrot | D2R 2.5, not 1.14 |

**Recommendation: A and B, not C (kept, corrected).** A runs out early:
- Hell's Diablo and Baal already drop at item level 94-99, and Hell's uniques at 88.
- The game's D2 affix rows stop at level 86 (`items.ts`, of the Vampire). An elite base (qlvl 70) rolls to affix level
  71 at Hell's 85 and to 86 at item level 93 (`affixLevel`), which is tier 8.

So tiers 1-8 open the top rows (Scorching, Shocking, 7-8% leech) to every pack.

**Added:** Charsi's gamble follows the best cleared tier's monster level, to 99, as D2's gamble follows the character's
level.

Past tier 8, tiers pay in B, experience, gold and the score: D2's endgame chase.

## 4. Build plan

Big gameplay work ships as a batch on an integration branch (docs/release.md): `phase-3`, from main once phase-2's
batch is in. Each phase is a ticket with its targeted check. Players get the batch after phase 3's full check and a
`/next/` playtest, so no score from a half-built ladder reaches a save. HOR-530 lands first: tier 1 is read against its
Hell.

1. **Tiers and the climb:** the terror snapshot and save; TERROR starting a random act at 85 + N; monlvl past 99 and
   the bosses' cap; /players to 8 and past it; the gentle minute in every act; NEXT TIER and the score; the harness kit.
2. **Affixes:** the pool, count and stacking, the title card and HUD list, and tests per affix.
3. **Rewards and the pacing check:** the NoDrop rule, MF, experience, gold and the gamble, then tiers 1-10 measured.
   This is the issue's "Done when".
4. **Three offers:** the panel and the kept offers.
5. **The Cow tier.**

Phases 4 and 5 can ride the batch or follow it.

## 5. How it's measured

- **The hero:** the `continued` arm's at Hell's Baal, from a checkpoint it writes once a class. `fresh-hell-endgame`
  is the wrong hero: a level-1 Hell start, level 41 at 12:00 (docs/balance/2026-10-17-red-gear-full.md).
- **The arms:**
  - `terror-1`, `-4`, `-7` and `-10`: 2 runs a class. The acts rotate, so each act plays 2-3 times a tier. The affixes
    are fixed by seed at a typical roll, and one worst-case roll is reported beside it. About 6 hours of play.
  - `terror-climb`: from tier 1 on NEXT TIER until death, 1 run a class. It reports the tier reached.
- **Each tier reports**, by act, its deaths, kills a minute, power over threat, life lost a minute, the boss's time, and
  drops by rarity and item level.
- **The bands:**
  - **Tier 1:** deaths 10-25% (HOR-530's Hell band), power over threat 0.9-1.4.
  - **Tiers 1-10:** deaths rise across the four arms. At 14 runs a death rate is ±12 points, so read the trend, not
    each step.
  - **By tier 10:** half the runs die, and the climb's median ends between tiers 4 and 10. Kills stay at 200-800 a
    minute while the hero lives.
  - **Bosses:** 30-90 s through tier 7.
- **Levers, in order:** the affix count, /players' top step, a level step of 2 a tier, /players past 8 sooner, and
  last the Herald step.
- **Screenshots:** the panel, a title card and the victory score, on desktop (`--lang ko`).

## 6. Review, 17 Oct 2026

Checked cb3ae0b against 1.14's tables (blizzhackers/d2data `1.14d`), main, phase-2 and HOR-530's ticket (its branch
isn't on origin).

**Corrected:**
- **The hero:** Hell's Baal keeps no snapshot. The "Hell snapshot" is the hero who beat Nightmare.
- **Bosses:** HOR-456 puts them at the hero's level + 5, capped at 99, not at the tier's + 3. Hell's Baal is already
  99 (monstats Level(H)).
- **Tier 1's step** is small only in Act V. In Act I it's ×1.53 life.
- **D2R:** terrorized champions are +4 and uniques +5 over the character, not the area. The Herald starts at +1,000%
  life. The 3.0 enchant rests on a community source.
- **Elsewhere:**
  - Charsi's item level follows best times (at most 85).
  - The gentle minute is Act I's alone (HOR-452).
  - Q3's item-level gain ends near tier 8, not 14.
  - The drop rewards need a NoDrop rule that isn't built.

**Confirmed:** monlvl's rows, the 85s, the monumod mods, the Cow King, /players' numbers, NoDrop's 3/5/7, the affix
level formula and the 87 bases.

**Changed:** /players past 8; single pay for penalties; no ×1.5 cows; abandoning as death; the gamble; NEXT TIER in
phase 1; the `phase-3` batch; the measurement's hero, tiers, climb and act rotation.

**For the user:**
- **The gamble** changes Charsi, whom the draft left alone.
- **/players past 8** reads D2's formula past its table. Is that too far from 1.14?
- **Experience from higher monsters:** D2 cuts it to ×clvl/mlvl past 5 levels (Arreat Summit), and `killExperience`
  doesn't. Check D2MOO before phase 1.
- **The hero's level after Hell's Baal** hasn't been measured since HOR-450. Tier 1's 86 may already be above it, so
  the climb is the real test.
