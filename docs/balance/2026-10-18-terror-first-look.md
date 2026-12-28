# The Terror tiers, a first look (HOR-836)

2026-10-18. The first numbers for the Terror tiers (HOR-531's spec, `docs/design/2026-10-17-terror-tiers.md` on
`claude/hor-531-spec`, §5), from the new pacing arms. **Nothing is tuned here**: tuning waits for the balance batch on
phase-2. The game is `terror` at `ca15bad` (HOR-558's tiers, HOR-548's affixes, HOR-549's pay, HOR-547's /players climb,
HOR-551's Cow tier, phase-2's HOR-745), the harness this branch's (`claude/hor-836-terror-arms`). Played in Node on a
4-core cloud VM, `--workers 2-3`.

## How it's measured

- **The hero.** A tier run starts as the hero who killed Hell's Baal, as the game keeps her (`meta.ts terrorSnapshot`).
  The `continued` arm (the fresh arm's Normal Act V, then CONTINUE twice) now writes that hero to the checkpoints when
  a run kills him, with the gear she wore and carried and Charsi's ranks
  (`<class>-<build>-<mode>-hell-actbaal-run<i>.json`, `checkpoints.ts TerrorHero`), and its record says her level.
- **A tier run** (`matrix.ts --terror N --affixes a,b`) gives the page's save that hero and tier N open, with three
  offers, and takes the first, as the campfire's TERROR does (`Game.startTerror`): the ladder is the game's own. The act
  rotates by class and run, so 2 runs a class play each act 2-3 times. `--minutes` counts from the tier's start.
- **The climb** (`--climb`) takes NEXT TIER after each clear, into offer `cleared % 3` of the tier it opened, with the
  game's own affixes (and its 1-in-12 Moo Moo Farm), until she dies.
- **The arms** (`targets.ts`): `terror-1` (Fire Enchanted), `terror-4` (Extra Fast, Fire Enchanted), `terror-4-worst`
  (Extra Strong, Might Aura), 2 runs a class; `terror-climb` from tier 1, 1 run a class.

```
npm run balance:pacing -- --arms fresh,continued --runs 2 --workers 3
npm run balance:pacing -- --arms terror-1,terror-4,terror-4-worst,terror-climb --workers 3
```

## The table

P/T is power over threat on the pacing check's scale (fresh Normal's Act I on main is 1). Each act's value is the median
of the runs that played it (3 a tier arm's act, 2 for Act V). Bands are the spec's §5: tier 1's deaths 10-25% and P/T
0.9-1.4; tier 4's reported; kills 200-800 a minute while she lives; bosses 30-90 s; the climb's median between tiers 4
and 10.

| Arm | Deaths | P/T, Acts I-V | Kills a minute, Acts I-V | Boss fight, Acts I-V |
|---|---|---|---|---|
| terror-1 (fire) | **29%** (4 of 14) | **0.42, 0.76, 0.72, 0.71, 0.75** | 284, 270, 348, 312, 719 | 89, **107**, 45, **29**, 64 s |
| terror-4 (fast, fire) | 29% (4 of 14) | 0.40, 0.65, 0.98, 0.67, 0.53 | 213, 290, 303, 331, 712 | 44, **116**, 60, **16**, 46 s |
| terror-4-worst (strong, might) | 29% (4 of 14) | 0.33, 0.97, 0.75, 0.44, 0.51 | **190**, 205, 298, 347, 615 | **160**, **132**, 38, **25**, 61 s |

Outside its band in bold. A cleared tier takes 6-10 minutes (the boss comes at 6:00; the Moo Moo Farm took 11.5).

**The climb** (1 run a class): median **tier 7** reached, inside 4-10; 300 kills a minute over its tiers.

| Class | Hero | Level in → out | Cleared | Died on | Kills a minute |
|---|---|---|---|---|---|
| Sorceress | god, 92 | 92 → 93 | 0 | 1 | 658 |
| Paladin | god, 89 | 89 → 90 | 1 | 2 | 113 |
| Amazon | kiting, 93 | 93 → 95 | 3 | 4 | 1285 |
| Barbarian | god, 91 | 91 → 95 | 6 | 7 | 303 |
| Necromancer | god, 90 | 90 → 95 | 7 | 8 | 287 |
| Assassin | kiting, 88 | 88 → 92 | 10 | 11 | 51 |
| Druid | kiting, 91 | 91 → 97 | 11 | 12 | 300 |

**By class**, the tier arms' runs (act, ✓ cleared, ✗ died):

| Class | Hero | terror-1 | terror-4 | terror-4-worst |
|---|---|---|---|---|
| Amazon | kiting, 93 | IV ✓, V ✓ | IV ✓, V ✓ | IV ✓, V ✓ |
| Assassin | kiting, 88 | I ✓, II ✓ | I ✗, II ✓ | I ✓, II ✓ |
| Barbarian | god, 91 | II ✗, III ✓ | II ✗, III ✓ | II ✗, III ✓ |
| Druid | kiting, 91 | III ✓, IV ✓ | III ✓, IV ✓ | III ✓, IV ✓ |
| Necromancer | god, 90 | III ✓, IV ✗ | III ✓, IV ✗ | III ✓, IV ✓ |
| Paladin | god, 89 | V ✗, I ✗ | V ✗, I ✓ | V ✗, I ✗ |
| Sorceress | god, 92 | I ✓, II ✓ | I ✓, II ✓ | I ✗, II ✓ |

## What it says

- **The hero after Hell's Baal is level 88-93** (kiting median 91), so tier 1's monster level 86 is already below her,
  as the spec's review feared: the climb is the real test.
- **Few heroes get there.** Only 4 of the continued arm's 14 kiting runs killed Hell's Baal (Amazon, Assassin, both
  Druids); the rest died between Nightmare's Act I and Hell's Act II. The other four classes' tier runs start as a
  god-mode continued run's hero (`--modes god --continue 2`: the same build and gear choices, by a hero who couldn't
  die), and the record says so. Those heroes carry most of the deaths: the Barbarian and the Paladin die in the same
  act on every arm, the Necromancer on two.
- **Tier 4 is barely harder than tier 1 for this sample.** The same 4 runs in 14 die on all three arms; P/T falls a
  little (median 0.72, 0.66, 0.59) and the worst case kills sooner (117-207 s against 176-237 s at tier 1). The deaths
  are the hero and the act more than the tier: 2 runs a class can't separate them.
- **Tier 1's P/T sits under its band** (0.4-0.8 against 0.9-1.4), with deaths a little over (29%): a Hell-level hero
  barely outpaces tier 1's field. Act I is the hardest in all three arms.
- **Bosses:** Duriel stands longest (107-132 s), Andariel 44-160 s, Diablo 16-29 s.
- **Fire Enchanted's death blast** is the top killer at tiers 1 and 4 (4 of the 12 deaths).
- **The climb** ends between tiers 1 and 12, median 7, inside the spec's 4-10. Two climbs met the Moo Moo Farm
  (tier 4 for the Druid, tier 5 for the Necromancer) and cleared it. Past tier 5 the hero penalties come up (Healing
  -40%, No Potions in the Belt); the four deaths past tier 5 came with 3-5 affixes.

## Decided

- **The affixes the tier arms play**, fixed so every run of an arm meets the same: a typical roll is one mod every elite
  takes and one Enchanted, neither of the hardest kinds (tier 1: Fire Enchanted; tier 4: Extra Fast and Fire
  Enchanted). The worst case at tier 4 is the two that raise every elite's damage most: Extra Strong and a Might Aura on
  every unique (Might's +damage at its level is the largest of the auras, `monsterAuras.ts`). Chosen by reading, not
  measured: a sweep of tier 4's rolls would confirm it.
- **The act** rotates by class and run, `(class's index × 2 + run - 1) mod 5`: each act 2-3 times a tier arm.
- **The climb's offer** after a clear is `cleared % 3`, so the acts vary; its affixes are the game's own rolls.
- **A god-mode hero** where no kiting run of the class killed Hell's Baal, noted per run, rather than no number for
  the class.
- **The climb's tier limit:** a tier neither cleared nor lost in 15 world minutes ends the run (`tier limit`), and the
  climb has a 6 GB heap. None of these runs reached the limit.

## Not right yet

- **Memory grows tier after tier in one page.** The Druid's climb: the heap went 202 MB at tier 1, 1.3 GB at tier 4,
  2.1 GB at tier 9, 3.1 GB at tier 12, about 250 MB a tier, and a 6 GB heap ran out 23 real minutes into the climb
  (it finished on a 12 GB one). V8 collects before it runs out, so something keeps each tier's world alive. Seen in
  Node with `?probe&checkpoints`; whether a browser tab without them grows the same is unchecked (a heap snapshot
  across NEXT TIER would say). A player who climbs in one tab would meet it.
- **A god-mode hero is not a survivor.** Four classes' numbers come from heroes whose own kiting runs died in
  Nightmare or Hell; re-measure once more continued runs kill Hell's Baal.
- **2 runs a class** is ±12 points on a death rate (the spec's §5): read the trend, not each step.

Runs: `tools/harness/reports/hor836b` (gitignored), on `afdbca7`/`f55226c` (harness only between them).
