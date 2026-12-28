# The Paladin: his auras, his evolutions and his builds

2026-10-22, on main `2824d9c` (build 20261022.2). A review with no code: it ends in Backlog tickets for the user to pick
from. It started with HOR-2280 (Cain's Six Evolutions can't be done by a Paladin, who has five), and the user asked for a
wider look: his offensive and defensive auras, and new evolutions.

**Decided (the user, 22 Oct, after this review):** never one aura at a time in a game like this. Every pick casts itself, and
his auras all stack, as the Necromancer's curses do. So recommendation 4 below (a cap of two offensive auras, HOR-2289)
is declined, and `working.md` lists it among the user's departures. The rest stands as written.

The rule for every call below is [working.md](../working.md)'s: D2 1.14 first, then the genre (fast, casual, auto-cast,
hordes), and players already find the game too easy and AFK-able.

**Measured** in Node, with no browser:

- **The ladder:** the ladder's own arena (`tools/balance/ladder.ts` `ladder()`, one seed as it plays), all 20 builds on
  today's main, from Normal's Act V to Terror 1.
- **The aura swaps:** a scratch test that plays a ladder build with each passive dropped, or each aura it doesn't hold
  in place of its last passive. Every act of the stage, 3 seeds, 20 s each. That covers the Hammerdin, Zealot and
  Smiter in Nightmare and Hell, and part of the Auradin in Nightmare.
- **Lost to the Mac's reboot:** the rest of the swaps, the one-aura arms, a Zealot holding a holy aura, the two-aura cap
  of recommendation 4, and today's skill ladder. The Mac crashed under other sessions' load at 12:22 and the reboot
  wiped the scratchpad, so those numbers were never read. Each ticket that needs them says so.
- **What the arena can't show:** it measures what the hero deals. Nothing strikes him there, so a defensive aura (and
  Thorns) reads 0 there by construction.

## The short of it

1. **His kit is the narrowest in the game.** 9 base skills, 5 evolutions, no chains: 13 skills he can hold, against 18 to
   24 for every other class. In Hell, with 10 skill slots, every Paladin holds nearly all of them. The ladder's Zealot and
   Smiter are the same hero from Nightmare on (the same 8, then the same 10 skills and auras), and post the same numbers.
2. **His choices are in his auras, and all of them run at once.** D2 lets a Paladin run one of his own. Here each aura is
   a passive, and in Hell he holds 10. That's the genre's stacking, and players expect it (HOR-1762), but the offensive
   stack goes past anything D2 allows: one holy aura beside the Zealot's Fanaticism, Might, Concentration, Blessed Aim
   and Conviction multiplies his boss damage 3.8-5.4× in Hell. That's one card away from every Zealot, and the ladder
   doesn't hold it.
3. **Sanctuary is a trap**: it throws every monster out of his reach and costs every build measured about 44% of its
   kills in Hell (D2's repels only the undead). **Redemption is a dead pick** (3 life a soul; D2's is 25 and up).
   **Meditation and the Faster Cast Rate card do nothing in Hell** for the builds measured: their gear already reaches
   the recharge cap.
4. **Four base skills have no evolution**: Smite, Sacrifice, Vengeance and Conversion. Vengeance is the weakest skill of
   his kit at every stage. Three of them have a clear D2 pairing for a new evolution, which also fixes HOR-2280 for good.
5. **His builds sit at the ladder's median on kills, far above it on bosses.** From Nightmare on, all four are at
   0.86-1.13× the median's kills; the three melee ones deal 4.5-8.3× the median's boss damage.

## 1. His auras

### What D2 does

The Paladin has 20 auras in two trees, 10 offensive and 10 defensive, and **one of his own is active at a time**: he
switches between them on the right mouse button. An aura can also come from gear (Azurewrath's Sanctuary, and runewords
this game doesn't have, such as Dream's Holy Shock or Beast's Fanaticism) and from the Act II mercenary. An aura never
stacks on itself: the highest level counts. So an endgame D2 Paladin feels two to four auras at once, and at most two
offensive ones, his own and a runeword's.

### What this game does

- **Every aura is a passive card**, drafted like the Sorceress's masteries, in the same passive slots as the five shared
  passives (Vitality, Faster Cast Rate, Faster Run/Walk, Replenish Life, Telekinesis): 25 cards for 6, 8 and 10 slots.
- **Every aura he holds runs at once**, each with its whole effect. Only the drawing keeps D2's one: the strongest aura is
  drawn, and the second faintly under it (`paladin.ts` `SECOND_AURA_ALPHA`). That's why a player asked whether they work
  one at a time (HOR-1762).
- **An aura from elsewhere** (gear, the Desert Mercenary, HOR-1691) never stacks on his own aura of the same id: the
  highest level counts, as in D2. A lift reaches him within D2's radius of its bearer.
- **His catalysts are all auras**: Concentration (Blessed Hammer), Holy Shock (Holy Bolt), Might (Zeal), Vigor (Charge)
  and Defiance (Holy Shield). The draft weights a pending catalyst 4× and keeps the last free slots for it (HOR-153,
  HOR-854).

That every aura runs at once is the biggest departure in his kit, and nobody decided it as such: it came with auras as
passives (HOR-61). Weighed now:

- **D2:** one of his own at a time, plus gear's and the merc's. At most two offensive auras at once.
- **The genre:** passives stack, and that's the draft. A Paladin who had to pick one aura out of the ten he drafted would
  throw nine cards away, and an auto-cast game has no right mouse button to switch on.
- **The numbers:** the defensive stack ends at D2's own caps (resistances at 75%, 95% with the resist auras' maximum),
  so it doesn't go past D2. The offensive stack does: five damage auras at once, plus a holy aura's damage on every blow.
- **Recommendation: keep his auras stacking, and cap the offensive ones at D2's ceiling: his two strongest offensive
  auras work at once, every defensive one works** (recommendation 4). The Hammerdin, who holds two offensive auras, loses
  nothing. The Zealot keeps D2's Dream Zealot (Fanaticism and Holy Shock) and loses the rest of his stack. It's a cut to
  strong builds, so it's the user's call, measured first.

### Each aura, measured

Hell, the ladder's Hammerdin (20.8 kills a second, 326k boss damage a second) and Zealot (21.2 and 1.94M): what each aura
changes, kills / boss damage. "Dropped" is one the build holds, taken off. "Added" is one it doesn't hold, in place of
Faster Run/Walk (which changes nothing for either build).

| Aura | Tree | Hammerdin | Zealot | Note |
| -- | -- | --: | --: | -- |
| Concentration | Offensive | dropped −31% / −45% | dropped −12% / −29% | The Hammerdin's catalyst and his best aura |
| Fanaticism | Offensive | added −1% / +25% | dropped −10% / −46% | |
| Might | Offensive | added +2% / +33% | dropped −9% / −33% | |
| Blessed Aim | Offensive | dropped −16% / −23% | dropped −10% / −28% | |
| Conviction | Offensive | added +4% / +3% | dropped −7% / −53% | |
| Holy Fire | Offensive | added +6% / +99% | **added +7% / +282%** | |
| Holy Freeze | Offensive | added +5% / +64% | **added +9% / +338%** | Also slows the horde by half |
| Holy Shock | Offensive | added +3% / +80% | **added +13% / +442%** | |
| Sanctuary | Offensive | **added −44% / −2%** | **added −45% / 0%** | A trap: below |
| Thorns | Offensive | 0 | 0 | Nothing strikes him in the arena |
| Vigor | Defensive | dropped −18% / −27% | dropped −7% / −19% | His speed and Charge's reach |
| Meditation | Defensive | **dropped 0% / +4%** | **added 0% / 0%** | At the recharge cap: below |
| Redemption | Defensive | added −4% / 0% | added −7% / +4% | 3 life a soul: below |
| Defiance, Prayer, Salvation, Resist Fire, Cold and Lightning, Cleansing | Defensive | 0 | 0 | Defensive: the arena can't show them |

Nightmare tells the same story. The Smiter (the Zealot's same hero there) gains +80% to +118% boss damage from a holy aura
in place of Conviction, and loses 44% of his kills to Sanctuary. The Auradin, who holds three holy auras and Conviction,
loses 8-30% of his boss damage for each holy aura dropped, and 72% without Conviction. **The first holy aura is the
multiplier; the second and third add far less.** So a rule that let only his strongest holy aura add to his attacks would
change little. A cap on the offensive auras would get at the multiplier itself.

A Zealot holding Holy Shock in place of a shared passive, from the swap above: about 10.5M boss damage a second in Hell,
about 30× the stage's boss median, and 1.15× its kills. One card away from the ladder's Zealot. A run with exactly that
build was lost to the reboot.

### Traps and dead picks

- **Sanctuary.** D2's damages and knocks back the undead only. Ours repels every monster from his feet (`paladin.ts`
  `repel`), so a melee Paladin's blows and a Hammerdin's spiral find nothing close: about −44% kills in Hell for every
  build measured, and nothing gained on a boss. A player who takes it plays worse and can't tell why. The fix is D2's
  rule, the undead only: it becomes a real pick in the undead acts (Act I's crypts, Act II's tombs, the Chaos Sanctuary)
  and harmless elsewhere.
- **Redemption.** 3 life a soul at a 20% chance a level (`REDEMPTION_HEAL`). D2's heals ln(25,5) life and mana a soul
  (the combat audit, 2026-10-18). Nothing in the arena moves for it. At this game's kill pace (20 a second in Hell) D2's
  own number would heal thousands a second, a new AFK hole (HOR-1319, HOR-1083 are already open on heals), so the fix
  isn't D2's number. It's a job: the catalyst of Sacrifice's evolution (Bloodrise, below), as D2's Redemption raises
  Sacrifice.
- **Meditation and the Faster Cast Rate card** do nothing for the Hell Hammerdin (dropping Meditation: 0% kills, −0.4%
  for the card) or the Zealot (adding Meditation: 0%). Their gear, with Fanaticism for the Zealot, already reaches the
  recharge cap (`fcr.ts` `FCR_RATE_CAP`, 200 since HOR-1272). In Nightmare, under the cap, Meditation is still worth
  −23% of the Hammerdin's boss damage when dropped. This is the cap working, as it does for every class's haste, not a
  Paladin bug, and the cap is the user's decision, so no ticket. The hover could say when he's at the cap.
- **Cleansing.** Its chill half overlaps Resist Cold and Salvation, and its poison half is D2's. A weak pick, but D2's.
- **The resist auras** are D2's own numbers: at level 1 they're already 85% (D2's 4 hard points), so in Normal levels 2-5
  add nothing but the maximum. Hell's −100 makes the levels count again. D2's.

## 2. His evolutions

### The five he has

| Base | Catalyst | Evolution | Where the pairing comes from |
| -- | -- | -- | -- |
| Holy Bolt | Holy Shock | Fist of the Heavens | D2's own skill above it, Holy Shock its sky bolt's synergy |
| Blessed Hammer | Concentration | Zakarum's Hand | The Hammerdin's aura; named after a D2 unique |
| Zeal | Might | Passion | The Zealot's aura until Fanaticism; a D2 runeword's name |
| Charge | Vigor | Herald of Zakarum | D2's synergy (Vigor and Might raise Charge); a D2 unique shield |
| Holy Shield | Defiance | Exile (keeps it) | D2's synergy; a D2 Paladin shield runeword |

A small slip: `paladin.ts` says Zakarum's Hand grants Blessed Hammer. The player's 1.14 files (`itemstats.json`) give it
+2 to Holy Freeze and +2 to Holy Shock. The name can stay (it's a Paladin's scepter), but the comment is wrong.

### Against the other classes

Counted from the kits on main:

| Class | Base skills | Evolutions | Of which chained | Bases with none | Skills he can hold | Class passives |
| -- | --: | --: | --: | --: | --: | --: |
| Amazon | 12 | 10 | 2 | 4 | 22 | 9 |
| Assassin | 11 | 14 | 6 | 3 | 24 | 5 |
| Barbarian | 12 | 7 | 2 | 7 | 18 | 12 |
| Druid | 9 | 15 | 7 | 1 | 19 | 8 |
| Necromancer | 13 | 11 | 5 | 7 | 20 | 6 |
| Sorceress | 13 | 10 | 3 | 6 | 22 | 6 |
| **Paladin** | **9** | **5** | **0** | **4** | **13** | **20** |

"Skills he can hold" counts every skill, less the bases whose evolution keeps them (Holy Shield under Exile).

The reason: D2's Paladin has 10 combat skills and 20 auras. Every other class has 30 skills that cast, so this game's
evolutions mostly go to a real D2 skill higher in the same tree (Fire Ball → Meteor). The Paladin's only one is Fist of
the Heavens, so four of his five evolutions are named after D2 items.

**What it does to his builds:** in Hell, with 10 skill slots, a Paladin holds his 5 evolutions, Smite, Sacrifice,
Vengeance, Conversion and one base learned again, whatever his build. A player's Hell Paladin (HOR-844) held 8 skills in
his 10 slots, because nothing else was worth a slot. The ladder's builds tell the same story: the Zealot and the Smiter
hold the same 8 skills and auras in Nightmare and the same 10 in Hell, and post identical numbers.

### New evolutions

The game's rule for a Paladin evolution (`paladin.ts` header): the catalyst is D2's synergy or the aura the build is
played under; where D2 has no skill above the base, the evolution takes the name of a D2 unique or runeword that grants
or raises it. Each candidate follows that rule, and each name is checked against the player's 1.14 files.

| Base (alone, Hell horde / boss, × the median skill) | Catalyst | Evolution | D2 behind it | What it would do |
| -- | -- | -- | -- | -- |
| **Vengeance** (0.33× / 0.17×, the weakest of his kit at every stage) | Conviction | **Rusthandle** | The Avenger: Vengeance under Conviction, D2's elemental melee Paladin. Rusthandle, D2's unique Grand Scepter, grants +1-3 Vengeance and +3 Thorns. | Vengeance's fire, cold and lightning at every monster in reach, the toughest first, as Zeal's blows go round, each burst on those beside it. |
| **Smite** (0.39× / 41×) | Fanaticism | **Alma Negra** | The Smiter: Smite under Fanaticism, D2's boss killer. No D2 item grants Smite; Alma Negra, D2's unique Sacred Rondache, raises every Paladin skill, and Smite is his shield's bash. | Smite's bash on the toughest, as now, and a blessed shockwave through those around it, stunned: the Smiter gets a horde clear, not more boss damage. |
| **Sacrifice** (0.42× / 7×) | Redemption | **Bloodrise** | D2's synergy: Redemption raises Sacrifice. Bloodrise, D2's unique Morning Star, grants +3 Sacrifice. | Sacrifice's blow sweeping those beside it, as Frenzy's does, at the same price: a horde clear for the blood build, and a job for Redemption, a dead pick today. |
| Conversion | none proposed | | No D2 item grants or raises it alone, and it deals no damage of its own. | Left as it is. |

The base skills' numbers are `skill-ladder.md`'s (20 Oct). Today's run was lost to the reboot; HOR-1389, HOR-2038 and
HOR-2068 have moved Holy Bolt, Fist of the Heavens and the holy auras since, but not these four.

What the three do to the kit: 8 evolutions and 16 skills he can hold, so Hell's 10 slots become a choice. The Zealot,
the Smiter and an Avenger each get an evolution of their own. And HOR-2280's quest is done by any Paladin with six
evolutions, as for every other class.

Rules each one must keep:

- **Raise the weak side only.** Each base is a boss tool with little horde clear (Smite deals 41× the median skill on a
  boss, 0.39× in a horde). Its evolution clears the horde and keeps the base's boss blow: the melee Paladins are already
  4.5-8× the ladder's boss median, and players find the game too easy.
- **Catalysts the build already wants.** Conviction, Fanaticism and Redemption catalyse nothing today, so no current
  build loses a slot. All three open at 30 (D2's level), so the three evolutions do too, as Fist of the Heavens does.
- **Names:** HOR-1163 (Backlog) asks whether evolutions should keep the names of uniques that drop in the game. These
  three follow today's rule, and whatever HOR-1163 decides applies to them with the other eight.
- **Rejected:** a chained evolution (Fist of the Heavens → something). D2 has nothing above Fist of the Heavens, and a
  chain adds an evolution without a new build.

## 3. His builds against the ladder's band

Today's main, in the ladder's arena: kills a second / boss damage, as multiples of the stage's median of the 20 builds.
The band is 0.5-2×.

| Build | Normal Act V | Nightmare | Hell | Terror 1 |
| -- | --: | --: | --: | --: |
| Hammerdin | 2.05× / 1.3× | 1.09× / 1.5× | 1.00× / 1.0× | 1.01× / 1.0× |
| Zealot | 0.63× / 5.8× | 0.86× / 4.5× | 1.01× / 5.3× | 0.99× / 5.7× |
| Smiter | 0.62× / 3.9× | 0.86× / 4.5× | 1.00× / 5.3× | 1.01× / 5.7× |
| Auradin | 0.75× / 5.4× | 0.94× / 6.8× | 1.13× / 6.9× | 0.91× / 8.3× |

- **Kills: in the band everywhere, at the median from Nightmare on.** Only the Hammerdin's Normal (2.05×) is past the
  edge, and only just. Against the 20 Oct record (`ladder.md`) the Hammerdin fell from 1.16× to 1.00× in Hell, which is
  HOR-1389's Concentration fix; nothing else moved much.
- **Bosses: the three melee builds deal 4.5-8.3× the median**, the ladder's second to fourth after the Fury Werewolf.
  That's D2's identity for a Smiter and a Zealot (Smite and Zeal hit one monster hard), and the ladder's boss column is
  wide for every class, so this review doesn't propose a cut to their skills, by the user's rule (19 Oct). The offensive
  aura stack is the exception (section 1), because no D2 Paladin can have it.
- **Smiter = Zealot.** From Nightmare on they're the same hero (section 2), so the ladder measures three Paladin builds,
  not four. With Alma Negra the Smiter would be his own build.
- **The Auradin** (HOR-1138) leads the Paladins' boss damage from Nightmare on: three holy auras and Conviction on
  Passion's blows. The Zealot with one holy aura is stronger still (section 1).
- **Fist of the Heavens** isn't a build of its own on the ladder. Alone it was 2.1× the median skill in a Hell horde and
  0.96× on a boss on 20 Oct, before HOR-2038 counted Holy Bolt's levels into it as D2's points.

## Recommended changes, ranked

Each one is a Backlog ticket: HOR-2280, then HOR-2287 to HOR-2291 in this order.

1. **HOR-2280, as filed:** the Six Evolutions quest asks for the class's evolutions or 6, whichever is fewer, now; and
   the One Tree quests stop being free for a Paladin (below). A few lines and a test; it unblocks a quest players hit.
2. **Sanctuary as D2's: the undead only.** A trap today (−44% kills in Hell for every build measured), D2's rule, and a
   few lines.
3. **Rusthandle: Vengeance + Conviction**, his sixth evolution. It gives the weakest skill of his kit a build (D2's
   Avenger) and gives the Paladin the six evolutions other classes have.
4. **Two offensive auras at once, every defensive aura** (the user's call: it cuts strong builds). D2's ceiling, its own
   aura plus a runeword's. It closes the Zealot-with-a-holy-aura hybrid (about 30× the Hell boss median) and leaves the
   Hammerdin as he is. Measure first: the ladder, the hybrid, and the pacing check's AFK arms.
5. **Alma Negra: Smite + Fanaticism.** The Smiter's own evolution: a horde clear, with Smite's boss blow kept. It makes
   the Smiter a different hero from the Zealot.
6. **Bloodrise: Sacrifice + Redemption.** The blood build's horde clear, and Redemption's job.

Not filed:

- **Meditation and the FCR card at the cap**, which is the user's own cap (HOR-1272). At most, the hover could say so.
- **The Zakarum's Hand comment**, which goes in with recommendation 3's change to `paladin.ts`.
- **One aura at a time, as D2 does it.** Rejected for the genre: nine drafted cards thrown away, and no button to switch
  auras on.

## HOR-2280

**The report is correct.** M6 asks for 6 evolved skills held as an act boss falls (`quests.ts`
`QUEST_NUMBERS.evolutions`), and the Paladin's kit has 5. Cain's design
([2026-10-21-cain-challenges.md](2026-10-21-cain-challenges.md), ask 9) says no character is locked out of a quest, so
this breaks the quests' own rule.

**Recommendation: both of the ticket's fixes, in this order.**

1. **Now:** the quest asks for the class's evolutions or 6, whichever is fewer, and its line names the number. It's a few
   lines and a test, it unblocks every Paladin today, and it keeps any future kit from locking a class out.
2. **Then:** Rusthandle (Vengeance + Conviction), the sixth evolution, from this review. Once it's in, the quest asks a
   Paladin for 6 like everyone else.

**The same check on the other count quests found the opposite problem.** N6 One Tree and H4 One Tree in Hell ask for 4
or 5 skills held, all of one tree (`quests.ts` `oneTree`). Every Paladin skill is in his Combat Skills tree (his auras
are passives), so any Paladin holding 4 skills at Act III's boss completes N6, and 5 at Baal completes H4: two of Cain's
rewards for free. D2's Paladin has one skill tree too, so the fix belongs to the quest, not the kit: for a Paladin, the
quest also asks that his auras all come from one tree, Offensive or Defensive.
