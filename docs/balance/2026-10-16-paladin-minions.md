# The Paladin with gear's +skills, and the Minions of Destruction (HOR-414)

2026-10-16, measured on 1df05ff (main through HOR-408-411). Two players on Reddit found the Paladin far too
strong, and Normal's Minions of Destruction too hard to kill.
HOR-386 had made auras take gear's +skills.

**Verdict.** The Paladin is inside the band on every difficulty, with every build, so nothing about him changed. No
aura dominates. The Minions of Destruction have D2's life, but their wave was 15 times the size of the wave before it,
where D2 has about twice. That was out of band, so their wave is now as long as Baal's other four.

## Runs

- **Full matrix:** `node tools/harness/matrix.ts --classes amazon,assassin,barbarian,druid,necromancer,paladin,sorceress
  --builds hammerdin,zealot,smiter,smart --modes kite,god --difficulties normal,nightmare,hell --runs 2 --equip --carry
  modest --workers 3 --max-load 16`. That is 120 runs, 0 errored, 58 minutes.
- **Act V only:** the same 7 classes, smart, `--from-act 5` from those checkpoints. There were 84 runs before the
  change and 84 after, with the probe's new kills by monster kind (`ProbeAct.slain`).

## 1. The Paladin against the median class

These are kills a minute over the whole run. The median is the median of the 7 classes' smart builds. The band is
0.5x to 2x. Baal kills are in brackets.

| Mode, difficulty | Median | Hammerdin | Zealot | Smiter | Smart | Top class |
|---|---|---|---|---|---|---|
| kite, Normal | 453 | 399 (0.88x, 2/2) | 338 (0.75x, 1/2) | 164 (0.36x, 1/2) | 285 (0.63x, 0/2) | sorceress 594 (1.31x) |
| kite, Nightmare | 471 | 477 (1.01x) | 436 (0.93x) | 472 (1.00x) | 510 (1.08x) | amazon 751 (1.59x) |
| kite, Hell | 376 | 503 (1.34x) | 458 (1.22x) | 318 (0.85x) | 376 (1.00x) | **amazon 1098 (2.92x)** |
| god, Normal | 432 | 392 (0.91x) | 437 (1.01x) | **56 (0.13x)** | 334 (0.77x) | amazon 635 (1.47x) |
| god, Nightmare | 518 | 484 (0.93x) | 408 (0.79x) | 401 (0.77x) | 423 (0.82x) | amazon 728 (1.40x) |
| god, Hell | 555 | 431 (0.78x) | 419 (0.75x) | 410 (0.74x) | 577 (1.04x) | amazon 788 (1.42x) |

- He is never above 1.34x. On Normal he is the weak side. 4 of his 8 kiting runs died in Act IV, where he lost
  0.34-0.35 lives a minute against the median class's 0.19.
- The one class out of band is the **Amazon**: 2.92x kiting on Hell, and 2.2-3.3x in each Hell act. That is HOR-386/387's
  bow line (see 2026-10-16-player-feedback.md, claim 6). It is not this ticket.
- The **Smiter** is out of band low. On Normal in god mode he made 56 kills a minute: both runs all but stopped killing
  in Act I (5 kills from minute 4 to 7) on Smite alone. That needs its own look.

## 2. The auras against D2's skills.txt

Here an aura's 5 levels are D2's 20 hard points, and each further level from gear is 4 D2 levels. The tallied gear
gave +0 to +2 aura levels on Normal and +2 to +6 on Hell by Act V. So his auras run at levels 5 to 11.

| Aura | Here at 5 / 7 / 10 | D2 at 20 / 28 / 40 |
|---|---|---|
| Fanaticism, speed | +29% / +43% / +67% recharge, every skill | +35% / +37% / +38% attack speed (dm34, 10 to 40) |
| Conviction | +30% / +40% / +55% to all damage; radius 210 / 240 / 285 | -125% / -150% / -150% fire, cold and lightning resist (capped at 150); fixed 20 radius (ln12, par2 0) |
| Might | +50% / +70% / +100% physical | +230% / +310% / +430% (ln34) |
| Concentration | +50% / +70% / +100% magic | +345% / +465% / +645% (ln34) |
| Meditation | +44% / +66% / +107% recharge | mana regeneration, ln34 |
| Holy Shield, resists, Salvation, Prayer, Vigor | D2's own formulas (HOR-176) | - |

None of them dominates what he deals. His damage comes from his skills: Hammer of Zakarum, Fist of the Heavens, Holy
Bolt and Fanatic Zeal make 80-95% of it in every cell. Conviction is the only aura that shows, at 9% in one cell (smart,
god, Hell) and under 2% elsewhere. Holy Shock and Sanctuary are 1-2%. There is no Sacrifice leech: it costs him 1% of
his life a blow. Two auras go past D2 with +skills:

- **Fanaticism's speed**, from level 7. D2 caps it at 40%, but here it compounds without limit.
- **Conviction**. D2's lowers only fire, cold and lightning, and its radius never grows.

Both are under D2 at 5. Their builds (Zealot and Smiter for Fanaticism, smart for Conviction) aren't above the median,
so they are left as they are, as a watch item if a later change lifts the Paladin.

## 3. The Minions of Destruction

**Life.** monstats gives baalminion1 level 55 on Normal (68 on Nightmare, 92 on Hell). Its hit points are 1713-2395
(Nightmare 6953-7761, Hell 30044-33537). The Throne's other waves are level 40 on Normal, and a Venom Lord has 408-814.
So on Normal a Minion has 3.4x a Venom Lord's life in D2, and 3.2x here (22,309 against 6,906 in play). Each one is
D2's own monster, so its life is unchanged. The Act V roster's other monsters have 1,000-5,500 life by that point.

**The wave.** D2's Lister brings 5 Minions (superuniques.txt MinGrp/MaxGrp 5), and Ventar brings 8 Venom Lords. That
puts about twice the life in Lister's wave. Here, the Minions' phase ran from 5:16 to Baal's death. That is 65 s, where
Baal's other waves last 13 to 18 s. It ended with the field at its 90 cap, all Minions.

Normal kite, 13-14 runs, before → after (Nightmare and Hell alike):

| | Minions slain | Their life | Against Ventar's wave | Seconds each one lives | Share of Act V's slain life |
|---|---|---|---|---|---|
| before | 338 | 7.5 M | 15x (D2: 2.1x) | 12.1 (Venom Lords 5.6, Frozen Scourges 10.2) | 50%, in the act's last 17% |
| after | 144 | 3.2 M | 6.3x | 11.6 | about 30% |

**The change** (`src/game/acts/act5.ts`). Lister's wave now lasts 14 s (5:16 to 5:30), as the others do. Until Baal
comes and through his fight, the field is the Throne's own levels.txt Stygian Furies. Its Death Lords would be 23 MB
more, loading while Baal's 128 MB load. In D2 Baal fights alone in the Worldstone Chamber.

Act V, the median class, before → after:

| | Kills/min | Lives/min | Baal s | Deaths |
|---|---|---|---|---|
| Normal kite | 465 → 452 | 0.11 → 0.13 | 19.5 → 16.8 | 0 → 0 |
| Normal god | 384 → 404 | 0.09 → 0.13 | 25.5 → 21.5 | 0 → 0 |
| Nightmare kite | 425 → 496 | 0.06 → 0.07 | 16.5 → 13 | 0 → 0 |
| Hell kite | 423 → 501 | 0.10 → 0.08 | 16 → 9 | 0 → 0 |
| Hell god | 582 → 585 | 0.06 → 0.06 | 19 → 22 | 0 → 0 |

The Furies shoot, so lives a minute rise a little on Normal, and no run died. Kills on Nightmare and Hell rise 15-17%,
because the act's last minute no longer stalls on a field of Minions at the cap.
