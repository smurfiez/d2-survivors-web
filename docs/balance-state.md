---
date: 2026-10-24
generated: 2026-10-24T18:04:39.880Z
build: 20261024.2
commit: 67f1fa16
schema: 1
json: balance/state-latest.json
sources:
  - {id: leaderboard, status: ok, trust: real-players, n: {runs: 14027, players: 4859, players:normal: 3439, players:nightmare: 1198, players:hell: 695, players:tier-1: 615, players:tier-5: 386, players:tier-10: 253, players:tier-20: 86}, period: 2026-10-24..2026-10-24}
  - {id: analytics, status: empty, trust: none, n: {}, period: -..-}
  - {id: push, status: ok, trust: bot, n: {runs: 28}, period: 2026-10-23..2026-10-23}
  - {id: career, status: ok, trust: bot, n: {runs: 36}, period: 2026-10-24..2026-10-24}
  - {id: ladder, status: ok, trust: bot, n: {archetypeRows: 110, skillRows: 640}, period: 2026-10-24..2026-10-24}
  - {id: linear, status: ok, trust: player-reports, n: {tickets: 40, open: 25}, period: 2026-10-18..2026-10-24}
---

# The state of the balance

<!-- covers:
  tools/balance/state*.ts
-->

The newest balance report: every source by class and skill, the classes ranked, and buff proposals (HOR-2954). Written by `npm run balance:state`; the snapshot of this run is [2026-10-24-state.md](balance/2026-10-24-state.md), the data [balance/state-latest.json](balance/state-latest.json). Regenerate: `npm run balance:state` (Linear through `LINEAR_API_KEY`, or `-- --linear <file>` written from the Linear MCP; see `tools/balance/state.ts`).

## Rules

- liveIndex = geomean(reachHell, reachTier10, hellSpeed), each over the class median. reachHell = smoothed(players hell / players normal); reachTier10 = smoothed(players tier-10 / players hell); hellSpeed = 1 / median Hell time. smoothed(k, n) = (k+1)/(n+2).
- botIndex = geomean(push kills/min, smoothed careers' Hell Baal kills, ladder best archetype geomean(killsX, bossX) over nightmare, hell, terror1), each over the class median; a god-mode push is left out.
- standing: trails < 0.8, leads > 1.25 liveIndex. A board with < 30 players of a class is low-n.
- skill global / inClass = geomean over nightmare, hell, terror1 of geomean(horde, boss) against the stage's median skill / the class's median skill (skill ladder, max level, alone).
- class-damage: a trailing class's held skills (hellShare >= 0.25; share when it has < 30 Hell clears) with global < 0.9, up to 3: multiplier = 1 / global, capped 1.5.
- class-survival: a trailing class whose careers die >= 1.5x the median class: CHARSTATS lifePerLevel and lifePerVitality to the classes' median.
- class-unexplained: a trailing class with neither: no lever, a harness run named.
- skill-damage: any damage skill that isn't a base (one that evolves) with inClass < 0.5: multiplier = min(1 / inClass, 1 / global), capped 2, to the lower of its class's and the global median, never the top.
- multipliers round to 0.05; under 1.1, none. Every multiplier scales the lever's damage result. A gap past 3× carries a note: a mechanic to check before scaling.
- confidence: high = live n >= 30 and botIndex < 1; medium = one of them (a skill: unplayed, share < 0.15); low = neither.
- No nerfs: a leader is listed under Leaders, with no proposal.

## Classes

| rank | class | standing | liveIndex | botIndex | players n/nm/h/t1/t10 | reachHell | reachT10 | hell median s | median level | top tier | push kpm | career deaths/run | career Hell Baal | ladder best | tickets |
|--:|---|---|--:|--:|---|--:|--:|--:|--:|--:|--:|--:|--:|---|---|
| 1 | sorceress | trails | 0.36 | 0.50 | 816/153/41/44/2 (low-n: tier-5,tier-10,tier-20) | 0.051 | 0.070 | 2192 | 67 | 19 | 574 god | 4.25 | 0/4 | meteor 1.00 | HOR-2086 HOR-2661 HOR-2376 HOR-2484 HOR-1945 HOR-2156 |
| 2 | necromancer | trails | 0.50 | 0.76 | 628/82/25/19/5 (low-n: hell,tier-1,tier-5,tier-10,tier-20) | 0.041 | 0.222 | 2151 | 66 | 28 | 161 | 2.00 | 3/4 | bone 0.99 | HOR-2660 HOR-2773 HOR-2715 |
| 3 | druid | trails | 0.76 | 1.15 | 354/124/67/37/10 (low-n: tier-5,tier-10,tier-20) | 0.191 | 0.159 | 2021 | 83 | 39 | 361 | 0.00 | 4/4 | fury 1.22 | HOR-2173 HOR-2155 HOR-2645 HOR-2487 HOR-2069 HOR-2779 |
| 4 | assassin | par | 1.09 | 0.55 | 327/111/73/58/29 (low-n: tier-10,tier-20) | 0.225 | 0.400 | 2044 | 94 | 38 | 64 | 0.25 | 4/4 | martial 0.74 | HOR-2046 HOR-2919 HOR-2176 HOR-1316 HOR-2587 HOR-2760 HOR-2661 |
| 5 | paladin | par | 1.11 | 0.72 | 750/178/137/124/68 | 0.184 | 0.496 | 1943 | 97 | 117 | 369 god | 5.00 | 0/4 | auradin 2.07 | HOR-2919 HOR-1495 HOR-1106 HOR-2069 HOR-2587 HOR-2703 HOR-2013 |
| 6 | amazon | par | 1.14 | 1.10 | 933/453/239/225/93 (low-n: tier-20) | 0.257 | 0.390 | 1988 | 95 | 64 | 1008 | 3.25 | 1/4 | bowazon 0.96 | HOR-1608 HOR-1524 |
| 7 | barbarian | par | 1.23 | 1.21 | 415/180/145/131/52 (low-n: tier-20) | 0.350 | 0.361 | 1972 | 96 | 86 | 404 | 0.50 | 4/4 | frenzy 1.26 | HOR-2272 HOR-813 HOR-2161 HOR-2587 HOR-2013 |

## Leaders

- none

## Proposals

| id | kind | target | lever | current | change | gap → after | evidence | confidence | harness |
|---|---|---|---|---|---|---|---|---|---|
| P1 | class-damage | sorceress:chainLightning | src/game/classes/sorceress.ts:chainLightningHit (line 618) | CHAIN_LIGHTNING=45 | ×1.50 (capped) | ladder.global (skill vs the stage median skill): 0.38 → 0.57 (median 1.00) | leaderboard.liveIndex=0.363 n=962; leaderboard.reachHell (players hell/normal)=0.051 n=816; leaderboard.reachTier10 (players tier-10/hell)=0.070 n=41; ladder.chainLightning.global=0.379; leaderboard.chainLightning.hellShare=0.902 n=41 | high | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P2 | class-damage | sorceress:lightning | src/game/classes/sorceress.ts:lightningHit (line 611) | - | ×1.50 (capped) | ladder.global (skill vs the stage median skill): 0.62 → 0.93 (median 1.00) | leaderboard.liveIndex=0.363 n=962; leaderboard.reachHell (players hell/normal)=0.051 n=816; leaderboard.reachTier10 (players tier-10/hell)=0.070 n=41; ladder.lightning.global=0.617; leaderboard.lightning.hellShare=0.707 n=41 | high | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P3 | class-damage | sorceress:frozenOrb | src/game/classes/sorceress.ts:frozenOrbShard (line 617) | FROZEN_ORB_REACH=10; FROZEN_ORB_SHARD=95 | ×1.45 | ladder.global (skill vs the stage median skill): 0.69 → 1.00 (median 1.00) | leaderboard.liveIndex=0.363 n=962; leaderboard.reachHell (players hell/normal)=0.051 n=816; leaderboard.reachTier10 (players tier-10/hell)=0.070 n=41; ladder.frozenOrb.global=0.691; leaderboard.frozenOrb.hellShare=0.878 n=41 | high | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P4 | class-damage | necromancer:poisonNova | src/game/classes/necromancer.ts:poisonNovaDps (line 279) | POISON_TIME=3; PLAGUE_WAVE={ radius: 340, share: 0.95 }; VENOM_RING={ radius: 140, share: 1.13 }; NOVA_POISON=60 | ×1.50 (capped) | ladder.global (skill vs the stage median skill): 0.36 → 0.55 (median 1.00) | leaderboard.liveIndex=0.500 n=705; leaderboard.reachHell (players hell/normal)=0.041 n=628; leaderboard.reachTier10 (players tier-10/hell)=0.222 n=25; ladder.poisonNova.global=0.364; leaderboard.poisonNova.share=0.322 n=937 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P5 | class-damage | necromancer:bloodGolem | src/game/classes/necromancer.ts:golemHit (line 286) | BLOOD_GOLEM={ life: 1400, damage: 280, heal: 0.1 }; GOLEM_ATTACK=1 | ×1.50 (capped); gap 5.6×: check the skill works before scaling it | ladder.global (skill vs the stage median skill): 0.18 → 0.27 (median 1.00) | leaderboard.liveIndex=0.500 n=705; leaderboard.reachHell (players hell/normal)=0.041 n=628; leaderboard.reachTier10 (players tier-10/hell)=0.222 n=25; ladder.bloodGolem.global=0.180; leaderboard.bloodGolem.share=0.270 n=937 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P6 | class-damage | necromancer:revive | src/game/classes/necromancer.ts:skeletonHit (line 281) | ARMY_LEVEL=10; ARMY_SKELETONS=skeletonCap(SKILL_LEVELS); SKELETON_ATTACK=0.75 | ×1.10 | ladder.global (skill vs the stage median skill): 0.89 → 0.98 (median 1.00) | leaderboard.liveIndex=0.500 n=705; leaderboard.reachHell (players hell/normal)=0.041 n=628; leaderboard.reachTier10 (players tier-10/hell)=0.222 n=25; ladder.revive.global=0.891; leaderboard.revive.share=0.793 n=937 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P7 | class-damage | druid:vines | src/game/classes/druid.ts:creeperDps (line 2225) | PACK_CREEPER_LEVEL=8; CREEPER_POISON_TIME=4; PACK_CREEPERS=2; SPIRIT_MASTERY=0.12 | ×1.50 (capped); gap 50.0×: check the skill works before scaling it | ladder.global (skill vs the stage median skill): 0.02 → 0.03 (median 1.00) | leaderboard.liveIndex=0.762 n=470; leaderboard.reachHell (players hell/normal)=0.191 n=354; leaderboard.reachTier10 (players tier-10/hell)=0.159 n=67; ladder.vines.global=0.020; leaderboard.vines.hellShare=0.808 n=73 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P8 | class-damage | druid:arcticBlast | src/game/classes/druid.ts:arcticHit (line 2203) | ARCTIC_SHARDS=5 | ×1.30 | ladder.global (skill vs the stage median skill): 0.76 → 0.98 (median 1.00) | leaderboard.liveIndex=0.762 n=470; leaderboard.reachHell (players hell/normal)=0.191 n=354; leaderboard.reachTier10 (players tier-10/hell)=0.159 n=67; ladder.arcticBlast.global=0.755; leaderboard.arcticBlast.hellShare=0.603 n=73 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P9 | class-damage | druid:moltenBoulder | src/game/classes/druid.ts:boulderHit (line 2208) | - | ×1.15 | ladder.global (skill vs the stage median skill): 0.88 → 1.01 (median 1.00) | leaderboard.liveIndex=0.762 n=470; leaderboard.reachHell (players hell/normal)=0.191 n=354; leaderboard.reachTier10 (players tier-10/hell)=0.159 n=67; ladder.moltenBoulder.global=0.876; leaderboard.moltenBoulder.hellShare=0.767 n=73 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P10 | class-survival | sorceress | src/game/life.ts:CHARSTATS.sorceress (line 32) | lifePerLevel=4; lifePerVitality=8 | lifePerLevel=8 lifePerVitality=12; departs from D2 charstats.txt | career deaths a run vs the median class: 4.25 → - (median 2.00) | leaderboard.liveIndex=0.363 n=962; leaderboard.reachHell (players hell/normal)=0.051 n=816; leaderboard.reachTier10 (players tier-10/hell)=0.070 n=41; career.deathsPerRun=4.250 n=4; career.hellBaal=0/4 | medium | `mkdir /tmp/d2s/d2s-heavy.lock && node tools/harness/matrix.ts --classes sorceress --builds smart --difficulties normal --career --minutes 240 --career-deaths 3 --timeout 100 --runs 4 --modes kite --equip --seed 1 --pin-math --workers 2 --max-load 12 --out tools/harness/reports/2026-10-24-sorceress-career; rmdir /tmp/d2s/d2s-heavy.lock` |
| P11 | skill-damage | amazon:impale | src/game/classes/amazon.ts:impaleHit (line 340) | - | ×2.00 | ladder.inClass (skill vs its class median skill): 0.25 → 0.50 (median 1.00) | ladder.impale.inClass=0.251; ladder.impale.global=0.501; leaderboard.impale.share=0.099 | medium | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P12 | skill-damage | assassin:cobraStrike | src/game/classes/assassin.ts:cobraDamage (line 210) | - | ×2.00 (capped); gap 3.1×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.33 → 0.65 (median 1.00) | ladder.cobraStrike.inClass=0.326; ladder.cobraStrike.global=0.139; leaderboard.cobraStrike.share=0.729 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P13 | skill-damage | assassin:mindBlast | src/game/classes/assassin.ts:mindBlastHit (line 448) | - | ×2.00 (capped); gap 3.1×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.33 → 0.65 (median 1.00) | ladder.mindBlast.inClass=0.326; ladder.mindBlast.global=0.139; leaderboard.mindBlast.share=0.463 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P14 | skill-damage | assassin:shadowMaster | src/game/classes/assassin.ts:masterHit (line 389) | SHADOW_BLOWS=4 / 3; MASTER_ATTACK=0.45; MASTER_BLOW=Math.ceil((warriorDamage(SKILL_LEVELS) * MASTER_ATTACK) / WARRIOR_ATTACK) | ×2.00 (capped); gap 3.8×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.26 → 0.53 (median 1.00) | ladder.shadowMaster.inClass=0.264; ladder.shadowMaster.global=0.144; leaderboard.shadowMaster.share=0.661 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P15 | skill-damage | barbarian:stun | src/game/classes/barbarian.ts:stunHit (line 247) | REACH=48 | ×2.00 (capped); gap 7.5×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.13 → 0.27 (median 1.00) | ladder.stun.inClass=0.134; ladder.stun.global=0.102; leaderboard.stun.share=0.559 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P16 | skill-damage | barbarian:warCry | src/game/classes/barbarian.ts:warCryHit (line 253) | - | ×2.00 (capped); gap 7.3×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.14 → 0.27 (median 1.00) | ladder.warCry.inClass=0.137; ladder.warCry.global=0.104; leaderboard.warCry.share=0.737 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P17 | skill-damage | paladin:exile | src/game/classes/paladin.ts:exileBlast (line 447) | SHIELD_LEVELS=8 | ×2.00 (capped); gap 23.3×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.02 → 0.04 (median 1.00) | ladder.exile.inClass=0.021; ladder.exile.global=0.043; leaderboard.exile.share=0.645; linear.tickets=HOR-1106 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P18 | skill-damage | sorceress:frostNova | src/game/classes/sorceress.ts:frostNovaHit (line 612) | - | ×2.00 (capped); gap 5.1×: check the skill works before scaling it | ladder.inClass (skill vs its class median skill): 0.20 → 0.39 (median 1.00) | ladder.frostNova.inClass=0.195; ladder.frostNova.global=0.164; leaderboard.frostNova.share=0.438 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P19 | skill-damage | amazon:fend | src/game/classes/amazon.ts:fendHit (line 346) | FEND_MOST=12; FEND_REACH=REACH + 26 | ×1.50 | ladder.inClass (skill vs its class median skill): 0.33 → 0.50 (median 1.00) | ladder.fend.inClass=0.331; ladder.fend.global=0.661; leaderboard.fend.share=0.198 | low | `npm run balance:ladder -- skills --stages nightmare,hell,terror1 && npm run balance:state` |
| P20 | skill-damage | paladin:fistOfTheHeavens | src/game/classes/paladin.ts:fistBolt (line 433) | - | ×1.10 | ladder.inClass (skill vs its class median skill): 0.45 → 0.49 (median 1.00) | ladder.fistOfTheHeavens.inClass=0.449; ladder.fistOfTheHeavens.global=0.924; leaderboard.fistOfTheHeavens.share=0.448; linear.tickets=HOR-2069 | low | no |

## Sources

| id | status | trust | n | period | where | notes |
|---|---|---|---|---|---|---|
| leaderboard | ok | real-players | runs=14027 players=4859 players:normal=3439 players:nightmare=1198 players:hell=695 players:tier-1=615 players:tier-5=386 players:tier-10=253 players:tier-20=86 | 2026-10-24..2026-10-24 | https://d2survivors.example/api/leaderboard/stats, /stats?board=<normal\|nightmare\|hell\|tier-1\|tier-5\|tier-10\|tier-20> | flagged runs excluded by the service (HOR-2866); a run is a clear; deaths send nothing, so reach is clears by board, not survival; selection: heroes kept progress from before the board opened (build 20261024.1), so a board counts who cleared it since, not who could; selection: which class a player picks, and how far they play it, is the player's |
| analytics | empty | none | - | -..- | src/ and play/index.html searched for an analytics client: play/index.html | page views only, no events: no runs, deaths or class picks; suggestedEvents lists what would fill the gaps; sending events changes what the privacy page says (privacy/index.html), the owner's call |
| push | ok | bot | runs=28 | 2026-10-23..2026-10-23 | tools/harness/reports/baseline/push-20261023.1.json (build 20261023.1, commit e0871ee6) | the gate's Terror push: 4 runs a class, Node harness bot; paladin: god-mode career hero (no kiting career killed Hell's Baal), not judged; sorceress: god-mode career hero (no kiting career killed Hell's Baal), not judged |
| career | ok | bot | runs=36 | 2026-10-24..2026-10-24 | main checkout: tools/harness/reports/2026-10-24-one-tree-eval/new/career (commit fe2454c7) | the smart build of each class, Normal Act I to Hell's Baal, dying and going again (matrix.ts --career); deaths are the bot's, which kites and never drinks by choice |
| ladder | ok | bot | archetypeRows=110 skillRows=640 | 2026-10-24..2026-10-24 | tools/harness/reports/ladder (npm run balance:ladder; the checkout's code, not the live build) | an arena: each build or skill alone against a horde and a boss for seconds; damage, not survival; stages read: nightmare, hell, terror1 |
| linear | ok | player-reports | tickets=40 open=25 | 2026-10-18..2026-10-24 | Linear MCP, 24 Oct: open D2 Survivors issues naming a class, a skill or balance, and [Balance] player reports of 17-24 Oct | player reports: often a misdiagnosis (docs/working.md#deciding, two checks on every report); counted, never sized from |

## Skills by class

Damage skills on the ladder, by global standing. share: of the class's live runs; hellShare: of its Hell clears; base: it evolves into another skill.

### sorceress

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | meteor |  | 3.89 | 4.63 | 0.37 | 0.73 | HOR-2086 |
| 2 | fireWall |  | 3.63 | 4.32 | 0.19 | 0.32 | HOR-2086 |
| 3 | blizzard |  | 2.68 | 3.19 | 0.55 | 0.85 | - |
| 4 | fireBall | yes | 2.25 | 2.68 | 0.27 | 0.27 | - |
| 5 | inferno |  | 1.52 | 1.80 | - | 0.10 | - |
| 6 | thunderStorm |  | 1.22 | 1.46 | 0.47 | 0.78 | - |
| 7 | frozenOrb |  | 0.69 | 0.82 | 0.58 | 0.88 | - |
| 8 | iceBlast | yes | 0.69 | 0.75 | 0.07 | 0.15 | - |
| 9 | lightning |  | 0.62 | 0.73 | 0.52 | 0.71 | - |
| 10 | hydra |  | 0.56 | 0.67 | 0.35 | 0.51 | - |
| 11 | fireBolt | yes | 0.56 | 0.67 | - | 0.10 | - |
| 12 | glacialSpike | yes | 0.55 | 0.66 | 0.33 | 0.51 | - |
| 13 | nova | yes | 0.46 | 0.55 | 0.14 | 0.10 | - |
| 14 | chainLightning |  | 0.38 | 0.45 | 0.69 | 0.90 | - |
| 15 | blaze | yes | 0.34 | 0.46 | - | - | - |
| 16 | chargedBolt | yes | 0.31 | 0.37 | 0.17 | 0.24 | HOR-2661 |
| 17 | iceBolt | yes | 0.20 | 0.23 | 0.18 | 0.12 | - |
| 18 | frostNova |  | 0.16 | 0.20 | 0.44 | 0.46 | - |

No ladder damage (utility, or needs another skill): staticField, teleport, frozenArmor, shiverArmor, chillingArmor.

### necromancer

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | boneSpirit |  | 1.93 | 4.20 | 0.63 | 0.84 | - |
| 2 | raiseSkeletalMage |  | 1.49 | 3.25 | 0.66 | 0.80 | - |
| 3 | teeth | yes | 1.33 | 2.90 | 0.16 | 0.44 | - |
| 4 | boneSpear | yes | 1.08 | 2.35 | 0.40 | 0.60 | - |
| 5 | fireGolem |  | 0.97 | 2.11 | 0.37 | 0.68 | - |
| 6 | revive |  | 0.89 | 1.94 | 0.79 | 0.88 | - |
| 7 | raiseSkeleton | yes | 0.39 | 0.84 | - | - | - |
| 8 | poisonNova |  | 0.36 | 0.79 | 0.32 | 0.68 | HOR-2773 |
| 9 | bloodGolem | yes | 0.18 | 0.39 | 0.27 | 0.04 | - |
| 10 | ironGolem | yes | 0.17 | 0.37 | - | - | - |
| 11 | poisonDagger | yes | 0.12 | 0.26 | - | 0.08 | - |
| 12 | clayGolem | yes | 0.12 | 0.26 | 0.07 | - | - |

No ladder damage (utility, or needs another skill): corpseExplosion, bonePrison, amplifyDamage, weaken, dimVision, ironMaiden, terror, lifeTap, poisonExplosion, decrepify, confuse, attract.

### druid

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | shockWave |  | 12.90 | 7.88 | 0.41 | 0.59 | - |
| 2 | wearbear | yes | 7.35 | 4.49 | - | - | HOR-2173 |
| 3 | summonGrizzly |  | 7.17 | 4.38 | 0.57 | 0.75 | HOR-2069 |
| 4 | fury |  | 6.62 | 4.04 | 0.36 | 0.44 | - |
| 5 | wearwolf | yes | 5.02 | 3.07 | - | 0.04 | - |
| 6 | maul | yes | 4.47 | 2.73 | - | - | - |
| 7 | tornado | yes | 4.12 | 2.51 | 0.42 | 0.64 | - |
| 8 | twister | yes | 3.55 | 2.17 | 0.38 | 0.49 | - |
| 9 | armageddon |  | 1.86 | 1.14 | 0.50 | 0.67 | - |
| 10 | summonFenris | yes | 1.73 | 1.05 | 0.11 | 0.07 | - |
| 11 | volcano | yes | 1.04 | 0.63 | 0.60 | 0.70 | - |
| 12 | summonSpiritWolf | yes | 1.01 | 0.61 | - | - | - |
| 13 | hurricane |  | 0.90 | 0.55 | 0.61 | 0.74 | - |
| 14 | moltenBoulder |  | 0.88 | 0.54 | 0.67 | 0.77 | - |
| 15 | arcticBlast |  | 0.76 | 0.46 | 0.52 | 0.60 | - |
| 16 | firestorm | yes | 0.48 | 0.29 | 0.40 | 0.51 | - |
| 17 | eruption | yes | 0.19 | 0.11 | 0.33 | 0.41 | - |
| 18 | raven | yes | 0.11 | 0.07 | 0.10 | 0.06 | HOR-2069 |
| 19 | plaguePoppy | yes | 0.03 | 0.02 | 0.08 | - | HOR-2645 |
| 20 | cycleOfLife | yes | 0.02 | 0.01 | 0.12 | 0.12 | - |
| 21 | vines |  | 0.02 | 0.01 | 0.60 | 0.81 | - |

No ladder damage (utility, or needs another skill): oakSage, heartOfWolverine, spiritOfBarbs.

### assassin

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | dragonTail | yes | 1.83 | 4.30 | 0.42 | 0.53 | - |
| 2 | bladeShield |  | 1.32 | 3.10 | 0.53 | 0.66 | - |
| 3 | bladesOfIce |  | 1.08 | 2.54 | 0.76 | 0.93 | - |
| 4 | bladeFury | yes | 0.99 | 2.33 | 0.15 | 0.17 | HOR-2046 |
| 5 | royalStrike |  | 0.95 | 2.22 | 0.80 | 0.93 | - |
| 6 | dragonClaw | yes | 0.78 | 1.83 | 0.20 | 0.29 | - |
| 7 | dragonFlight |  | 0.74 | 1.73 | 0.76 | 0.88 | - |
| 8 | clawsOfThunder | yes | 0.73 | 1.72 | 0.54 | 0.62 | - |
| 9 | lightningSentry | yes | 0.60 | 1.41 | 0.10 | 0.16 | - |
| 10 | bladeSentinel | yes | 0.59 | 1.39 | - | - | - |
| 11 | infernoSentry |  | 0.59 | 1.39 | 0.32 | 0.37 | - |
| 12 | deathSentry |  | 0.58 | 1.36 | 0.46 | 0.49 | HOR-2661 |
| 13 | tigerStrike | yes | 0.49 | 1.14 | 0.38 | 0.43 | - |
| 14 | fistsOfFire | yes | 0.48 | 1.12 | 0.27 | 0.26 | HOR-1316 |
| 15 | dragonTalon | yes | 0.38 | 0.88 | 0.09 | 0.08 | - |
| 16 | shockField |  | 0.35 | 0.82 | 0.26 | 0.29 | - |
| 17 | wakeOfFireSentry | yes | 0.20 | 0.47 | 0.12 | - | - |
| 18 | shadowMaster |  | 0.14 | 0.26 | 0.66 | 0.87 | - |
| 19 | cobraStrike |  | 0.14 | 0.33 | 0.73 | 0.76 | - |
| 20 | mindBlast |  | 0.14 | 0.33 | 0.46 | 0.50 | - |
| 21 | psychicHammer | yes | 0.12 | 0.28 | - | - | - |
| 22 | fireTrauma | yes | 0.11 | 0.25 | - | - | - |
| 23 | chargedBoltSentry | yes | 0.06 | 0.14 | - | 0.04 | - |
| 24 | shadowWarrior | yes | 0.01 | 0.01 | - | - | - |

No ladder damage (utility, or needs another skill): cloakOfShadows.

### paladin

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | fanaticZeal |  | 8.28 | 4.02 | 0.81 | 0.92 | - |
| 2 | hammerOfZakarum |  | 7.12 | 3.46 | 0.67 | 0.67 | - |
| 3 | holyCharge |  | 6.65 | 3.23 | 0.73 | 0.88 | - |
| 4 | blessedHammer | yes | 4.36 | 2.12 | 0.46 | 0.43 | HOR-1495 |
| 5 | almaNegra |  | 3.56 | 1.73 | 0.78 | 0.89 | - |
| 6 | charge | yes | 2.98 | 1.45 | 0.48 | 0.56 | - |
| 7 | bloodrise |  | 2.51 | 1.22 | 0.42 | 0.63 | - |
| 8 | rusthandle |  | 1.52 | 0.74 | 0.60 | 0.76 | - |
| 9 | zeal | yes | 1.32 | 0.64 | 0.57 | 0.66 | - |
| 10 | smite | yes | 1.10 | 0.54 | 0.38 | 0.41 | - |
| 11 | sacrifice | yes | 0.96 | 0.47 | 0.39 | 0.47 | - |
| 12 | fistOfTheHeavens |  | 0.92 | 0.45 | 0.45 | 0.44 | HOR-2069 |
| 13 | holyBolt | yes | 0.18 | 0.09 | 0.28 | 0.26 | HOR-2069 |
| 14 | vengeance | yes | 0.16 | 0.08 | 0.45 | 0.44 | - |
| 15 | exile |  | 0.04 | 0.02 | 0.65 | 0.81 | HOR-1106 |

No ladder damage (utility, or needs another skill): holyShield, conversion.

### amazon

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | strafe |  | 4.52 | 2.26 | 0.93 | 0.95 | HOR-1608 |
| 2 | immolationArrow |  | 4.33 | 2.17 | 0.66 | 0.75 | - |
| 3 | lightningFury |  | 3.71 | 1.86 | 0.55 | 0.69 | - |
| 4 | seekerArrow |  | 3.44 | 1.72 | 0.81 | 0.94 | - |
| 5 | freezingArrow |  | 3.01 | 1.51 | 0.64 | 0.76 | - |
| 6 | guidedArrow | yes | 2.67 | 1.34 | 0.50 | 0.49 | - |
| 7 | magicArrow |  | 2.64 | 1.32 | 0.37 | 0.38 | - |
| 8 | iceArrow | yes | 2.55 | 1.28 | 0.52 | 0.55 | - |
| 9 | explodingArrow | yes | 2.42 | 1.21 | 0.46 | 0.46 | - |
| 10 | coldArrow | yes | 2.23 | 1.12 | 0.21 | 0.21 | - |
| 11 | fireArrow |  | 2.15 | 1.08 | 0.49 | 0.55 | - |
| 12 | lightningBolt | yes | 1.80 | 0.90 | 0.24 | 0.36 | - |
| 13 | plagueJavelin |  | 1.74 | 0.87 | 0.30 | 0.35 | - |
| 14 | multipleShot | yes | 1.56 | 0.78 | 0.50 | 0.60 | - |
| 15 | lightningStrike |  | 1.39 | 0.70 | 0.33 | 0.47 | HOR-1524 |
| 16 | chargedStrike | yes | 1.22 | 0.61 | 0.19 | 0.26 | HOR-1524 |
| 17 | poisonJavelin | yes | 1.08 | 0.54 | 0.08 | - | - |
| 18 | fend |  | 0.66 | 0.33 | 0.20 | 0.23 | - |
| 19 | jab | yes | 0.51 | 0.25 | - | - | - |
| 20 | impale |  | 0.50 | 0.25 | 0.10 | 0.14 | - |
| 21 | powerStrike | yes | 0.31 | 0.16 | - | 0.14 | HOR-1524 |

No ladder damage (utility, or needs another skill): valkyrie.

### barbarian

| rank | skill | base | global | inClass | share | hellShare | tickets |
|--:|---|---|--:|--:|--:|--:|---|
| 1 | frenzy |  | 5.45 | 7.15 | 0.94 | 0.96 | - |
| 2 | whirlwind |  | 2.17 | 2.84 | 0.88 | 0.91 | - |
| 3 | leapAttack |  | 1.68 | 2.21 | 0.44 | 0.52 | - |
| 4 | concentrate | yes | 1.46 | 1.92 | 0.43 | 0.50 | - |
| 5 | berserk |  | 1.38 | 1.82 | 0.66 | 0.77 | - |
| 6 | whirlingAxes |  | 1.37 | 1.80 | 0.65 | 0.71 | - |
| 7 | doubleSwing | yes | 0.77 | 1.01 | 0.57 | 0.57 | - |
| 8 | doubleThrow | yes | 0.52 | 0.69 | 0.47 | 0.48 | - |
| 9 | bash | yes | 0.28 | 0.37 | 0.23 | 0.23 | - |
| 10 | warCry |  | 0.10 | 0.14 | 0.74 | 0.87 | - |
| 11 | stun |  | 0.10 | 0.13 | 0.56 | 0.60 | - |
| 12 | leap | yes | 0.08 | 0.10 | 0.09 | 0.12 | HOR-2161 |

No ladder damage (utility, or needs another skill): howl, taunt, shout, battleCry, grimWard, battleOrders, battleCommand.

## Tickets

| id | open | asks | classes | skills | title |
|---|---|---|---|---|---|
| HOR-2660 | yes | other | necromancer | - | [Balance] Necromancer summons stopped doing damage and revived monsters behaved wrongly |
| HOR-2046 | yes | buff | assassin | bladeFury | Trapsin and Blade Fury Assassins are the ladder's weakest in Hell (0.39× and 0.18× the median), and her traps land far from her |
| HOR-1608 | yes | nerf | amazon | strafe | Strafe Bowazon kills 16.6× the median in Normal Act V and 3.5× in Nightmare (ladder) |
| HOR-2173 | yes | buff | druid | wearbear | Nightmare Druid: an elemental build deals about a quarter of a Werebear's damage (one player, unmeasured) |
| HOR-2155 | yes | other | druid | - | A Druid kept hero has 7,300-8,000 life at level 92, 4-7× every other class's: check it against D2 |
| HOR-2272 | yes | other | barbarian | battleOrders | The Barbarian's life at Hell and Terror is 3.5-6× the casters': Battle Orders and Increased Stamina with +skills, check against D2 |
| HOR-2919 | yes | other | assassin paladin | - | At the next balance gate, check the audit buffs: the Assassin's push with D2-share potions, and the Paladin's |
| HOR-1495 | yes | other | paladin | blessedHammer | Blessed Hammer takes all of Concentration; D2 gives it half (needs the user's call: cuts the Hammerdin ~18%) |
| HOR-2505 | yes | other | - | - | [Balance] Cleansing should shorten curses |
| HOR-813 | yes | other | barbarian | - | Make the Barbarian's weapon masteries his evolution catalysts |
| HOR-2645 | yes | other | druid | plaguePoppy | [Bug] the poison creeper summon did not appear or attack |
| HOR-2086 | yes | other | sorceress | fireWall meteor | Meteor drops on three random monsters in range; aim it at packs, as Fire Wall's (HOR-788) |
| HOR-1524 | yes | other | amazon | lightningStrike chargedStrike powerStrike | The Javazon's spear thrusts (Power Strike, Charged Strike, Lightning Strike) are dealt wholly as lightning; D2's thrust is the weapon's physical blow |
| HOR-1106 | yes | other | paladin | holyShield exile | Holy Shield's "+35% Chance to Block" is 3% when it opens and 1% from level 45 on the Paladin's 20 Dexterity, and Exile smites for 40 against its 57 |
| HOR-2161 | yes | buff | barbarian | taunt leap | A Normal Barbarian with only Leap and Taunt deals no damage (Act I, needs a repro) |
| HOR-2487 | yes | buff | druid | - | A wereform Druid with no spells turns back to human whenever nothing is in claw reach for 2 s, then stays human 4 s |
| HOR-2176 | yes | other | assassin | - | [Bug] Assassin blade skills did not trigger on-striking item effects |
| HOR-1316 | yes | other | assassin | fistsOfFire | Fists of Fire's release by D2's cumulative charges (after HOR-1029) |
| HOR-2069 | yes | other | paladin druid | fistOfTheHeavens summonGrizzly holyBolt raven | An evolution loses its base's "+N to <skill>" from gear: Holy Bolt's goes dead under Fist of the Heavens, while Summon Grizzly keeps Raven's |
| HOR-2587 | yes | other | assassin barbarian paladin | - | Buffs wait for a monster in range: the Barbarian's shouts and the Assassin's buffs aren't kept up before a fight, unlike the Paladin's casts |
| HOR-2760 | yes | other | assassin | - | [Bug] an Assassin would not attack or kick a particular elite wraith |
| HOR-2661 | yes | other | assassin sorceress | deathSentry chargedBolt | [Bug] traps stopped firing after a second bolt skill was taken and evolved |
| HOR-2773 | yes | other | necromancer | poisonNova | [Bug] Every time i try to upgrade to poison nova game crushes, safari,… |
| HOR-2643 | yes | other | - | - | [Balance] Act IV was too long, especially its last area |
| HOR-1367 | yes | other | - | - | [Balance] Feature: D2's small, large and grand charms with their own charm window |
| HOR-2715 | no | buff | necromancer | - | [Balance] the summoning Necromancer was still far too weak |
| HOR-2376 | no | buff | sorceress | - | [Balance] the Sorceress was very weak |
| HOR-2484 | no | buff | sorceress | - | [Balance] the Sorceress suffered because monsters were all immune |
| HOR-2222 | no | buff | - | - | [Balance] summons were still useless |
| HOR-1565 | no | buff | - | - | [Balance] summons were very weak |
| HOR-1607 | no | other | - | - | [Balance] summons did very little damage |
| HOR-2703 | no | nerf | paladin | - | [Balance] heavy lag, and the Paladin played itself |
| HOR-1945 | no | buff | sorceress | - | [Balance] Sorceress damage scaling was far too low, with top spells capped |
| HOR-2779 | no | other | druid | - | [Balance] a Druid could not pass Hell using only one skill tree, blocking a quest |
| HOR-2156 | no | other | sorceress | - | [Balance] monsters immune to both of a Sorceress's elements piled up and felt wrong |
| HOR-2013 | no | other | barbarian paladin | - | [Balance] most classes could not reach enough resistance to survive elemental damage |
| HOR-2764 | no | other | - | - | [Balance] Charsi's upgrades gave less and cost far more at higher ranks |
| HOR-2612 | no | other | - | - | [Balance] the no-damage quest was impossible for melee characters |
| HOR-2185 | no | other | - | - | [Balance] chill lasted far too long |
| HOR-2791 | no | other | - | - | [Balance] Windforce dealt no more damage than weaker bows despite higher max damage |

## Analytics

- clients: play/index.html; events sent: none.
- events that would fill the gaps (a note, not built):
  - `run_start {class, difficulty|tier, level, continued, build_id}`
  - `run_end {class, difficulty|tier, act, outcome: death|clear|quit, seconds, level, kills, killer_kind}`
  - `skill_pick {class, skill_id, level, offered[]} and skill_skip`
  - `class_pick {class, new|swap|start_over}`
  - `death {class, difficulty|tier, act, killer_kind, life_max, resistances}`

