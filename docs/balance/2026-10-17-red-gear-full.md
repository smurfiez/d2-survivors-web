# HOR-490: a sixth setting, `full` (no gear requirement)

> **Shipped as the user's pick (17 Oct):** main has no share setting. It turns the rule off (`items.ts gearLevelRule = false`, 76234e8), which plays exactly as `full` below. The `--red-share` and `?redshare=` switches and the other settings exist only on the unmerged branches `claude/hor-490-red-gear-share` and `hor-490-full`. The raw runs are kept outside the repo, in `d2-survivors-runs/hor490-full/A-full`. This is HOR-530's baseline.

The user asked to compare the five red gear settings (docs/balance/2026-10-17-red-gear.md: `off`, `flat50`, `flat33`,
`ramp`, `ramp25`) against simply deleting the gear requirement. `full` plays every item fully at any level, as before
HOR-451, and no item shows red. It's items.ts RED_SHARES `full`, a flat share of 100, selected with `?redshare=full` or
`--red-share full`.

**The runs:** A's arms, as the cloud ran them for each setting (the newest "Ready for a cloud agent" comment and
"Interim 1 of 5"). Each arm plays its own run count: fresh and gearless 3 a class, the others 2. That's 126 runs, none
errored.

```
node tools/harness/pacing-check.ts --arms replay,fresh,gearless,fresh-nightmare,fresh-hell,fresh-nightmare-naked,fresh-hell-naked,fresh-hell-endgame \
  --red-share full --workers 3 --max-load 16 --port-from 19500 --url http://localhost:5501/ --out tools/harness/reports/hor490/A-full
node tools/harness/red-gear.ts --shared full --settings full
```

These ran on branch `hor-490-full`, off `claude/hor-490-red-gear-share` (241a695), on a Mac on 17 Oct 2026. Power over
threat (P/T) is measured against a fresh Normal hero's Act I (targets.ts PT_ANCHOR), so that act reads 1.00.
red-gear.ts gains `--settings` (which rows to print) and the level-at-minute table. Each of the other five settings
gets its rows from its own folder, when that folder is present.

## Against the control

`off`'s numbers are the cloud's ("Interim 1 of 5"). `full`'s are these runs.

| Arm | `off` P/T, Acts I-V | `full` P/T, Acts I-V | `off` dies | `full` dies |
|---|---|---|---|---|
| The returning player against a fresh hero (target ±25%) | +160% / +129% / +207% / +126% / +69% | +358% / +265% / +327% / +148% / +77% | 0 of 14 | 0 of 14 |
| fresh | 0.75 / 0.76 / 1.25 / 1.70 / 3.33 | 0.79 / 0.71 / 1.05 / 1.73 / 3.43 | 3 of 21 | 3 of 21 |
| gearless | 0.72 / 0.48 / 0.67 / 0.81 / 1.72 | 0.73 / 0.48 / 0.60 / 0.73 / 1.55 | 15 of 21 | 14 of 21 |
| fresh-nightmare | 1.95 / 1.85 / 2.63 / 4.09 / 6.11 | 2.86 / 1.96 / 4.06 / 4.54 / 8.11 | 0 of 14 | 0 of 14 |
| fresh-hell | 0.95 / 0.81 / 1.38 / 1.83 / 3.66 | 1.72 / 1.61 / 2.25 / 2.60 / 5.51 | 0 of 14 | 0 of 14 |
| fresh-nightmare-naked | 0.45 / 0.64 / 1.46 / 2.91 / 4.30 | 0.54 / 0.63 / 1.56 / 2.18 / 3.83 | 2 of 14 | 2 of 14 |
| fresh-hell-naked | 0.14 / 0.23 / 0.40 / 0.71 / 1.15 | 0.15 / 0.27 / 0.75 / 1.15 / 3.56 | 13 of 14 | 9 of 14 |
| fresh-hell-endgame | 0.72 / 0.56 / 0.97 / 1.44 / 3.48 | 2.01 / 1.74 / 2.01 / 2.90 / 7.35 | 4 of 14 | 1 of 14 |

- **The returning player:** with no requirement she's 4.6 times as strong as a fresh hero in Act I (+358%, against
  `off`'s +160%), and still +77% in Act V. This is likely the furthest of any setting from the ±25% target, because her
  finished Normal kit works from minute 1.
- **The carried kits in Nightmare and Hell:** in a finished Normal's kit, a fresh Hell hero's Act I goes from 0.95 to
  1.72. In a finished Hell's kit it goes from 0.72 to 2.01, and her deaths drop from 4 of 14 to 1 of 14, below the
  10-30% band. A fresh Nightmare hero in Normal's kit reads 2.86 in Act I.
- **The arms the setting barely touches:** fresh, gearless and the naked arms wear only what they find, and their
  Acts I-II differ from `off`'s by about the noise between runs. A found item's requirement rarely sits far above her
  level. The naked Hell hero's later acts read higher (Act V 3.56 against 1.15), but only the 5 of 14 runs that survive
  that long count toward them, and she dies less (9 of 14 against 13 of 14).
- **Her worn gear works fully from minute 1 in every arm,** as the setting intends: the share table is 100% throughout.

## The tables (red-gear.ts, `full`)

### A. The pacing check's arms

#### The returning player's power over threat against a fresh hero's (target: within ±25%)

| Setting | Act I | Act II | Act III | Act IV | Act V | Runs |
|---|---|---|---|---|---|---|
| full | +358% | +265% | +327% | +148% | +77% | 14 |

#### fresh: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 0.79 | 0.71 | 1.05 | 1.73 | 3.43 | 14% (3 of 21) |

#### gearless: power over threat by act (0.8-2.0), and runs that die (gearless wears nothing: one set of runs, full's)

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 0.73 | 0.48 | 0.60 | 0.73 | 1.55 | 67% (14 of 21) |

#### replay: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 3.63 | 2.60 | 4.47 | 4.28 | 6.06 | 0% (0 of 14) |

#### fresh-nightmare: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 2.86 | 1.96 | 4.06 | 4.54 | 8.11 | 0% (0 of 14) |

#### fresh-hell: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 1.72 | 1.61 | 2.25 | 2.60 | 5.51 | 0% (0 of 14) |

#### fresh-nightmare-naked: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 0.54 | 0.63 | 1.56 | 2.18 | 3.83 | 14% (2 of 14) |

#### fresh-hell-naked: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 0.15 | 0.27 | 0.75 | 1.15 | 3.56 | 64% (9 of 14) |

#### fresh-hell-endgame: power over threat by act (0.8-2.0), and runs that die

| Setting | Act I | Act II | Act III | Act IV | Act V | Die |
|---|---|---|---|---|---|---|
| full | 2.01 | 1.74 | 2.01 | 2.90 | 7.35 | 7% (1 of 14) |

### Her level at 3:00, 6:00 and 12:00 (median of the runs still playing, how many in brackets)

#### fresh

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 13 (21) | 20 (20) | 29 (20) |

#### gearless

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 12 (21) | 19 (19) | 28 (19) |

#### replay

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 14.5 (14) | 21 (14) | 30 (14) |

#### fresh-nightmare

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 27 (14) | 32 (14) | 39.5 (14) |

#### fresh-hell

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 29 (14) | 33 (14) | 41 (14) |

#### fresh-nightmare-naked

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 20 (14) | 31 (13) | 39 (13) |

#### fresh-hell-naked

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 14 (11) | 28.5 (6) | 40 (5) |

#### fresh-hell-endgame

| Setting | 3:00 | 6:00 | 12:00 |
|---|---|---|---|
| full | 28.5 (14) | 33 (14) | 41 (13) |

### The share of her worn gear's worth that works, by minute (median of the runs)

#### replay

| Setting | 1:00 | 2:00 | 3:00 | 5:00 | 8:00 | 12:00 | 20:00 |
|---|---|---|---|---|---|---|---|
| full | 100% | 100% | 100% | 100% | 100% | 100% | 100% |

#### fresh-nightmare

| Setting | 1:00 | 2:00 | 3:00 | 5:00 | 8:00 | 12:00 | 20:00 |
|---|---|---|---|---|---|---|---|
| full | 100% | 100% | 100% | 100% | 100% | 100% | 100% |

#### fresh-hell

| Setting | 1:00 | 2:00 | 3:00 | 5:00 | 8:00 | 12:00 | 20:00 |
|---|---|---|---|---|---|---|---|
| full | 100% | 100% | 100% | 100% | 100% | 100% | 100% |

#### fresh-hell-endgame

| Setting | 1:00 | 2:00 | 3:00 | 5:00 | 8:00 | 12:00 | 20:00 |
|---|---|---|---|---|---|---|---|
| full | 100% | 100% | 100% | 100% | 100% | 100% | 100% |

#### fresh

| Setting | 1:00 | 2:00 | 3:00 | 5:00 | 8:00 | 12:00 | 20:00 |
|---|---|---|---|---|---|---|---|
| full | 100% | 100% | 100% | 100% | 100% | 100% | 100% |
