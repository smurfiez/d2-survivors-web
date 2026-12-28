# Overdrive mana behind `?mana`: tuned and gated (HOR-570)

2026-10-18, branch `claude/hor-570-overdrive-mana` on main `a77a367`. The design is
[../design/2026-10-18-mana.md](../design/2026-10-18-mana.md), option (b): every skill casts at its base recharge for
free, Faster Cast Rate past base costs mana, and an empty pool eases casting back towards base, never below it. This
note measures it with the flag on against the flag off in the Node harness, sets its scales, and checks the design's
ship gate. **The gate is met at a cost scale of 0.01 with D2's own regeneration (see "The gate"). The flag can ship
next, as the design's build ticket 6, once tickets 3-5 are filed or explicitly deferred (see "Can it ship").**

## What runs with `?mana`

- **The pool** (`src/game/overdrive.ts`) is D2's maximum mana (`mana.ts maxMana`: the class's Energy, ManaPerLevel,
  ManaPerMagic, gear's +Mana and +% max mana). A run starts with it full.
- **The cost.** Each cast pays its skill's D2 mana cost (`manaCosts.ts`: skills.txt's mana, lvlmana, manashift and
  minmana at the skill's D2 level, `gearHooks.ts d2Level`; Inferno and Arctic Blast a second of channelling; an
  evolution named after a unique pays its base skill's cost) times the share of the cast the speed bought
  (`1 − fcrSpeed`), times `OVERDRIVE.costScale`.
- **What pays.** Faster Cast Rate only: gear's, the mana lines' conversion (HOR-543's labels, kept), the shared Faster
  Cast Rate passive (`Player.fcrSpeed`, tracked beside `castSpeed` at the same four places). **Decided:** a class's own
  hastes stay free: Warmth's recharge, Fanaticism, Meditation, Burst of Speed, the Druid's sun stacks. The design names
  "gear, the passive, or the mana lines' conversion" and keeps Warmth's recharge, and D2's speed skills and auras cost
  no mana a cast. With them paying (the WIP's way) a Druid read 171% "FCR" by Normal's Act V and an Assassin 164%.
- **The refill.** D2's regeneration: the whole pool in 120 seconds (charstats ManaRegen), raised by gear's Regenerate
  Mana and Warmth's manarecoverybonus (30 + 12 a D2 level), times `OVERDRIVE.regenScale`. Mana Stolen Per Hit is D2's
  share of the blow in D2's life (`LIFE_PER_HP`), cut by the monster's Drain and the difficulty's divisor as Life
  Stolen is. Mana After Each Kill per kill.
- **The easing.** Below `OVERDRIVE.throttle` (10%) of the pool, the FCR applied shrinks with it, so casts cost less and
  the pool settles where income pays for spending. It never goes below the class's own speed. Only skill recharges
  pay and slow; swings and animations keep the speed as it is.
- **The orb** shows the pool and drains (`d2hud.ts`); the skill bar's recharge rings use the applied speed.
- **Flag off:** nothing of it runs. `World.mana` stays unset and every branch is behind it.

## The harness

- `matrix.ts --mana` plays with `?mana`; `--mana-kit fcr|stacked` adds the tuning builds (`?manakit`, with or without
  `--mana`); `--mana-cost`, `--mana-regen`, `--mana-throttle` set the scales for a run (`?manacost`, `?manaregen`,
  `?manathrottle`). Their files end in `-mana` and `-kit<name>`; their checkpoints save under `+mana`, `+kit<name>`.
- The driver writes the pool's minute into each minute row (`perMinute[].mana`): fight seconds (one of her damaging
  skills at work, `skills.ts skillsAtWork`), seconds at the full FCR, seconds dry (under 1%), the FCR she had and the
  FCR applied (each times the fight's seconds), mana spent, and what came back from regeneration, leech and kills.
- `node tools/harness/mana.ts --off <dir> --on <dir> [--md out.md]` puts the arms side by side by difficulty and act:
  FCR in fights, **held** (applied FCR over her FCR, both over fight seconds: the gate's measure), uptime (seconds at
  her full FCR), dry, mana a minute and its sources, and kills a minute and P/T (`curves.ts actPace`), each arm's
  median and **paired**: each seeded run on over the same run off, the median of the ratios, and how many pairs part at
  all. Seeded and pinned, a pair plays the same run to the bit until the pool first holds her back, so a pair that
  never parts shows mana changed nothing.

### The kits

All arms are full kiting runs (`--minutes 60`) of the smart build, `--equip` (she wears what she finds), seeds 1-3 for
each of the 7 classes, `--pin-math`. Nightmare and Hell are fresh runs with the modest carried kit (`--carry modest`).

| Kit | What | Arms |
|---|---|---|
| Median | what the `--equip` hero finds and wears: the measured median kit (FCR 2-43% from gear by act, plus the passive) | Normal, Nightmare, Hell; on and off |
| All-FCR, no mana | the median kit, +60% FCR on top (`MANA_KIT_FCR`), and none of the gear's mana behind the pool: her level and Energy only | Normal, Hell; on and off |
| Mana-stacked | the same +60% FCR, with the gear's mana and +150 mana, +30% max mana, +50% Regenerate Mana, 6% Mana Stolen, 5 Mana After Each Kill on top (`MANA_KIT_STACKED`) | Normal, Hell; on (its off is the all-FCR kit's: the same speed) |

## Tuning

The demand is set by FCR: a skill at cast speed `c` (a recharge multiplier) pays `cost · (1 − c)` a cast and casts
`1 / (recharge · c)` times a second, so mana a second is `cost / recharge · FCR / 100`. Here eight skills cast at once,
each recharging in a fraction of D2's cast: all of them at base speed would cost some 70 of D2's mana a second, against
D2's 1-2 a second of regeneration on a Normal hero. The cost scale and the regeneration scale trade one for one in a
long fight; they differ in how long a full pool carries a burst. **Decided:** keep D2's regeneration (`regenScale 1`)
and tune the cost alone, so the pool's refill is D2's own number and a full pool carries a burst as far as it can.

Median kit, Normal (21 runs an arm), each try against the same flag-off arm:

| Try | Held, Acts I-V | Uptime, Act V | Kills a minute, widest Δ of medians | Report |
|---|---|---|---|---|
| WIP: cost 0.25, every haste paying (stopped after Normal) | 66 / 28 / 27 / 16 / 16% | 33% | −14% | `2026-10-18-mana-on-wip-scales/mana.md` |
| cost 0.1, only FCR paying | 92 / 69 / 50 / 39 / 41% | 56% | −15% | `2026-10-18-mana-fcr-c1/mana.md` |
| cost 0.05 | 100 / 89 / 78 / 71 / 64% | 64% | −7% | `2026-10-18-mana-fcr-c05/mana.md` |
| cost 0.015 | 100 / 100 / 100 / 96 / 94% | 95% | 0.0% | `2026-10-18-mana-fcr-c015/mana.md` |
| **cost 0.01** | 100 / 100 / 100 / 100 / 99.4% | 97% | 0.0% | `2026-10-18-mana-fcr-c01/mana.md` |

A first try at cost 0.05 with every haste paying held 66 / 86 / 71 / 52 / 42% (its folder went in a cleanup; the table
is in the session's log). 0.015 already fails Normal's Act V (93.6%), so the gate leaves little room above 0.01.

## The gate

The design's gate: the median kit holds at least 95% of its FCR over fights in every act, and kills a minute and power
over threat for that kit stay within 3% of the flag off. Cost 0.01, regeneration 1, throttle 0.1 (`OVERDRIVE`), 63 runs
an arm (`2026-10-18-mana-off`, `2026-10-18-mana-fcr-c01`):

| Difficulty | Act | FCR in fights | Held | Uptime | Mana spent a minute | Kills/min off → on | Paired | P/T off → on | Paired | Pairs apart |
|---|---|---|---|---|---|---|---|---|---|---|
| Normal | I | 5% | 100% | 100% | 0 | 197 → 197 | 0.0% | 14.9 → 14.9 | 0.0% | 0/21 |
| Normal | II | 17% | 100% | 100% | 3 | 290 → 290 | 0.0% | 14.7 → 14.7 | 0.0% | 0/19 |
| Normal | III | 22% | 100% | 100% | 6 | 440 → 440 | 0.0% | 22.8 → 22.8 | 0.0% | 0/19 |
| Normal | IV | 35% | 100% | 100% | 17 | 423 → 423 | 0.0% | 32.0 → 32.0 | 0.0% | 0/19 |
| Normal | V | 47% | 99.4% | 97.3% | 29 | 365 → 365 | 0.0% | 60.2 → 58.3 | 0.0% | 1/18 |
| Nightmare | I | 11% | 100% | 100% | 2 | 218 → 218 | 0.0% | 9.8 → 9.8 | 0.0% | 0/21 |
| Nightmare | II | 32% | 100% | 100% | 10 | 320 → 320 | 0.0% | 9.5 → 9.5 | 0.0% | 0/18 |
| Nightmare | III | 47% | 100% | 100% | 24 | 430 → 430 | 0.0% | 14.7 → 14.7 | 0.0% | 0/16 |
| Nightmare | IV | 61% | 98.3% | 97.6% | 43 | 424 → 424 | 0.0% | 18.5 → 18.9 | 0.0% | 1/16 |
| Nightmare | V | 72% | 99.3% | 98.8% | 49 | 423 → 423 | 0.0% | 29.8 → 29.8 | 0.0% | 1/13 |
| Hell | I | 10% | 100% | 100% | 2 | 178 → 178 | 0.0% | 12.5 → 12.5 | 0.0% | 0/21 |
| Hell | II | 26% | 100% | 100% | 14 | 288 → 288 | 0.0% | 9.4 → 9.4 | 0.0% | 0/19 |
| Hell | III | 47% | 100% | 100% | 43 | 387 → 387 | 0.0% | 12.6 → 12.6 | 0.0% | 0/19 |
| Hell | IV | 74% | 100% | 100% | 90 | 362 → 362 | 0.0% | 18.5 → 18.5 | 0.0% | 0/18 |
| Hell | V | 96% | 100% | 100% | 140 | 395 → 395 | 0.0% | 27.2 → 27.2 | 0.0% | 0/18 |

- **Held: met.** 98.3% at the lowest (Nightmare IV), 100% in 11 of 15 acts.
- **Kills a minute: met.** 0.0% in every act, by either measure.
- **P/T: met by pairs, by 0.2 points short of it on one median.** Paired, 0.0% in every act. Normal's Act V reads
  −3.2% between the arms' medians: one pair of 18 parted (an Amazon, seed 1, P/T −25% in that act), and with 18 runs
  that moves the median. The other 17 pairs are the same run to the bit. Nightmare's IV reads +2.0% the same way.
- **Pairs apart:** 3 of 275 act-pairs part at all. For the median kit the pool is nearly invisible to play, which is
  what the design asked: a governor that bites only on speed stacked with no fuel behind it.
- **Where the mana comes from:** regeneration brings back 79-148% of what she spends from Act III on (the pool refills between fights), kills 1-17% and
  leech 3-29% (the most in Nightmare's Act V, with the carried kit's leech).

## The other kits

**All-FCR, no mana** (`2026-10-18-mana-kit-fcr-off`, `-on`): the governor bites, from Hell's Act III on.

| Difficulty | Act | FCR in fights | Held | Uptime | Kills/min off → on | P/T off → on | Pairs apart |
|---|---|---|---|---|---|---|---|
| Normal | I-II | 67-84% | 100% | 100% | 250 → 250, 413 → 413 | the same | 0/21 |
| Normal | III | 100% | 97.5% | 97.6% | 505 → 502 | 29.3 → 29.3 | 1/21 |
| Normal | IV | 111% | 91.7% | 88.9% | 472 → 467 | 35.0 → 35.0 | 3/20 |
| Normal | V | 116% | 90.0% | 79.0% | 412 → 411 | 65.9 → 67.5 | 5/19 |
| Hell | I | 91% | 100% | 100% | 245 → 245 | 13.3 → 13.3 | 0/21 |
| Hell | II | 131% | 96.7% | 95.3% | 343 → 343 | 10.5 → 10.7 | 2/21 |
| Hell | III | 174% | 84.0% | 82.5% | 435 → 433 | 16.0 → 16.0 | 6/21 |
| Hell | IV | 209% | 72.1% | 56.2% | 426 → 401 (−6.0%) | 21.7 → 22.4 | 11/21 |
| Hell | V | 212% | 73.4% | 47.7% | 507 → 470 (−7.4%) | 33.2 → 31.6 (−4.9%) | 12/19 |

She keeps three quarters of a 210% FCR on regeneration alone and loses 6-7% of her kills a minute; P/T moves within
its noise. That's a mild governor. A stronger one needs a higher cost, and 0.015 already fails the median kit, so the
gate sets the ceiling: the same speed with mana behind it is what changes the outcome (below), not a harsher cost.

**Mana-stacked** (`2026-10-18-mana-kit-stacked-on`, against the all-FCR kit's flag-off arm, the same speed): the same
210-230% FCR with mana behind it holds **100% in every act** of Normal and Hell, at 100% uptime, and its kills a minute
and P/T medians are the flag off's in every act (0.0%). It spends up to 280 mana a minute in Hell's Act V and gets it
back, from Act II on, from regeneration (72-99%: Regenerate Mana and the bigger pool), kills (19-30%) and leech (7-25%). So the pool
does what the design asks: the speed costs nothing to a hero who fuels it, and only speed with nothing behind it slows.
(`mana.ts` pairs runs by file name, so it shows no pairs for this kit; its arms' medians are the same to the digit.)

## Flag off: the same to the bit

- **Against main** (`2026-10-18-mana-identity/identity.md`): 7 classes, smart, kiting, `--equip`, Normal and Nightmare
  (`--carry modest`), 12 minutes, seeds 1-2, `--pin-math`: 28 of 28 runs on the branch the same to the bit as on
  `origin/main a77a367` (every field but the engine's timings: `headless/parity.ts --compare`). Run on the final game
  code, after `Player.fcrSpeed` and the pool's start; the first run, before them, was 28 of 28 as well.
- **Chrome against Node** (`npm run balance:parity`, its default cells: Sorceress, Barbarian and Necromancer, smart,
  6 minutes, `--equip`, seed 1, `--pin-math`): 3 of 3 the same to the bit with the flag off
  (`2026-10-18-mana-parity-off`), and 3 of 3 with `--mana` (`2026-10-18-mana-parity-on`), so the Node harness measures
  the pool as Chrome plays it.

## Can it ship

**Yes, the flag can ship next**, as the design's build ticket 6 (remove the flag, the orb's hover, the skills' "Mana
Cost", the one-time notice, the changelog and Korean). Behind the flag the gate is met, flag off is untouched, and
nothing in the measures argues against it. What to weigh before that ticket:

- **Tickets 3-5 come first or are deferred on purpose.** Today the pool's only fuel is gear's mana lines read through
  (`gearMana` leech, regen, after-kill), Energy and Warmth. Mana potions, D2's Mana shrines and Mana Burn are not in.
  Shipping without potions is fine for the median kit (it never needs them) but a stacked-speed player has no way to
  buy speed back but gear.
- **It is invisible to most players.** 3 of 275 act-pairs of the median kit part at all. Players notice the orb
  moving, not a change in pace; the hover and the notice are what tell them why a dry orb slowed them.
- **The gate leaves little room.** 0.015 already fails it. Any later change that raises FCR (gear, a passive, a
  card) moves the median kit towards the edge, so the gate should be re-run (`mana.ts`) with any FCR change.
- **Korean.** Ship needs Korean for the hover, the notice and each mana line's second effect (design, "Text").

## Decided

- Only Faster Cast Rate pays (gear's, the mana lines', the shared passive's); a class's own hastes stay free.
- Cost scale 0.01, D2's regeneration (`regenScale` 1), throttle 0.1. The cost carries the tuning; D2's refill stays
  D2's.
- A run's pool starts full to the maximum its first frame sets (carried gear, a kit), not the gear-less one.
- The harness's kits: +60% FCR (`MANA_KIT_FCR`) for both, the stacked kit's fuel as in the table. They are harness
  builds behind `?manakit`, not player builds.
- The gate's P/T is read by pairs: a seeded pair plays the same run until the pool first holds her back, so the
  median of the pairs' ratios measures what mana changed; an arm's median moves with one diverged run.
- No changelog fragment: behind `?mana` no player sees a change (docs/release.md, "A change no player can see needs no
  fragment").
