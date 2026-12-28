# The Assassin's under-picked modifier options made a fair choice, 26 Oct

HOR-3518, under HOR-3515. On the leaderboard of 26 Oct (108,850 runs), 13 of the Assassin's options on skills with 300 or more modifier picks get under half their fair share of those picks. This record says why each loses to its siblings, what changed and what it measures before and after. The rules are HOR-3515's: a horde option best on the horde, a boss option best on the boss, an even option within 0.9-1.1 overall, none more than 10% above its best sibling, and no cut to the option players prefer.

**Sources:**
- **Shares and tiers:** the audit, [docs/audits/2026-10-26-skill-modifiers.md](../audits/2026-10-26-skill-modifiers.md), its Assassin table. "Share" is the option's share of its skill's modifier picks; a fair share is a third.
- **The ladder:** `npm run balance:ladder -- mods --classes assassin --stages hell,terror4`, in Node, on batch/next with the modifier bug fixes (HOR-3481 to HOR-3496), before and after, the same evening. Each option plays alone at its skill's max level in Act III against the skill with no option. Figures are horde × / boss × = overall × (their geometric mean), Hell then Terror 4. The regenerated `mod-ladder.md` was put back: the numbers are here.
- **The code:** `src/game/classes/assassin.ts` and the options' lines in `src/game/skillModTable.ts`.

**How far to trust the ladder.** Each option plays 12 seconds. A change that shifts the run's random rolls (a chaos ice's swerve) moves a side by up to 0.09 with nothing else changed: Rebirth's boss side read 1.09, then 1.00 after a change that can't reach the boss. The arena's horde is one kind of monster at one life, so a blow just over or under that life flips a whole skill's horde figure: Twin Kick's Hell horde read 0.75 at 0.49 a kick and 1.23-1.44 at 0.52-0.55. Terror 4's figures are the steadier. The arena has no corpses (Chain Blast reads exactly 1.00) and nothing strikes her shadows, so Pyre's corpses and Martyr are judged by their code.

## Summary

- **Changed:** 8. Numbers or logic: Quick Drain, Twin Kick, Static, Embers, Searing, Rebirth, Martyr, Pyre.
- **Text only:** 4. Already fair or strong, and undersold: Pounce, Frostfire, Storm Claw, Echo.
- **Left as it is:** 1. Burst is the strongest Blade Shield option already.

## Every option

| Skill | Option (lean) | Share | Why it loses | Change | Before | After | Siblings after |
| -- | -- | --: | -- | -- | -- | -- | -- |
| Tiger Strike | **Pounce** (even) | 2% | Its line reads as a 22% loss, but its lightning half meets less resistance than her blows: the boss takes 1.03-1.06 times the plain skill's. It never says what it's for | Text: it hurts monsters immune to physical damage | 0.82/1.06 = 0.94; 1.08/1.03 = 1.06 | the same | Shockwave 1.01, 1.17; Patience 0.95, 1.06 |
| Blades of Ice | **Frostfire** (even) | 2% | The best Blades of Ice option overall, sold as a 10% loss with no word of the cold immunes it hurts | Text: it hurts monsters immune to cold | 1.22/1.04 = 1.12; 1.16/1.03 = 1.09 | the same | Shards 1.07, 1.04; Deep Cold 0.93, 0.91 |
| Dragon Tail | **Searing** (even) | 3% | Its burst at 70% cost the pack 12-18% for a burn only its target took: a weaker Focused Tail | Burst in full (was 70%), burn 25% (was 60%): its target takes 1.25 times the fire, where it took 1.3 | 0.82/1.15 = 0.97; 0.88/1.15 = 1.01 | 1.05/1.13 = 1.09; 1.04/1.12 = 1.08 | Wide Tail 1.08, 1.04; Focused Tail 0.93, 0.91 |
| Shadow Master | **Martyr** (even) | 3% | 30% less life for a burst only as it's slain: a frailer Master fights less | The Master's Martyr keeps all its life (the Shadow Warrior's still has 30% less) | by play | by play | Legion 1.17, 1.17; Stalker 1.08, 1.08 |
| Dragon Claw | **Storm Claw** (even) | 5% | Strong already, sold as a 25% loss: its lightning half hurts physical immunes and keeps the boss even | Text: it hurts monsters immune to physical damage | 1.93/1.02 = 1.41; 1.25/0.99 = 1.12 | the same | Cleave 1.17, 1.00; Slayer 1.13, 0.86 |
| Death Sentry | **Pyre** (even) | 6% | Its nova cost a shot and that shot's corpse: 4 corpse blasts of 5. The arena has no corpses and reads the nova alone | As it ends it blows up a corpse with its nova: 5 corpses in all, as the plain sentry | 1.22/0.94 = 1.07; 1.31/0.94 = 1.11 | the same in the arena; one corpse blast more a trap in play | Overcharge 1.14, 1.16; Chain Blast by play |
| Claws of Thunder | **Static** (even) | 6% | The release at 90% lost more than 3 zaps of 20% on single monsters gave back | Release in full (was 90%) | 0.98/0.96 = 0.97; 0.94/0.96 = 0.95 | 1.02/1.00 = 1.01; 1.03/1.00 = 1.01 | Chain 1.01, 1.00; Thunderclap 0.94, 0.96 |
| Fists of Fire | **Embers** (even) | 7% | It gave up the burning ground for three small bursts: Flare's horde gain with a worse boss side (0.90 against 0.97) | The fourth blow sets the ground burning again; each small burst 35% (was 55%) | 1.11/0.90 = 1.00; 1.11/0.90 = 1.00 | 1.03/1.01 = 1.02; 1.02/1.01 = 1.02 | Flare 1.03, 1.00; Sear 0.96, 0.97 |
| Cobra Strike | **Quick Drain** (even) | 9% | Every third blow at two thirds drained 11% less and healed 26-41% less than the plain fourth blow: no upside | Each drain is a full one, drain and healing: a third more of both | 0.96/0.97 = 0.97; 0.96/0.97 = 0.97 | 1.05/1.08 = 1.07; 1.02/1.08 = 1.05 | Spit 1.07, 1.07; Fang 1.04, 1.04 |
| Dragon Flight | **Twin Kick** (even) | 10% | Two kicks of 49% are 98% of one: nothing gained | 55% a kick, 110% in all | 0.75/0.94 = 0.84; 1.00/0.94 = 0.97 | 1.23/1.06 = 1.14; 1.05/1.06 = 1.05 | Arrival 1.00, 1.00; Hunter 1.17, 1.03 |
| Mind Blast | **Echo** (even) | 12% | At par already (best overall of three), but its line said "34% less damage", which reads as a loss of a third | Text: two blasts of 66% then 33%, each stunning 1 second | 1.07/1.00 = 1.04; 1.07/1.01 = 1.04 | the same | Wide Mind 0.97, 0.97; Focus 1.02, 1.03 |
| Phoenix Strike | **Rebirth** (even) | 14% | Alone it's even (1.04-1.05), but it dropped the release's own effect (the chaos ice again), and a finisher with one charge up let go 1.1 meteors where the plain skill had let go 2 | The release also lets go its own, the last charge's effect again: all the plain skill's four blows would, at 110% | 0.99/1.09 = 1.04; 1.01/1.09 = 1.05 | 1.03/1.00 = 1.01; 1.05/1.00 = 1.02 | Tempest 1.07, 1.08; Ember 1.02, 1.02 |
| Blade Shield | **Burst** (even) | 14% | Not weak: the strongest of three. It lasts 7 s of its 10 s recharge, and its ring makes up for the gap | None | 1.15/1.12 = 1.13; 1.11/1.12 = 1.11 | the same | Storm 0.99, 0.99; Hunt 1.09, 1.08 |

## The changes, in the code's terms

- **Quick Drain:** `cobraReleaseOf` scales the drain and its life steal by the charges over Quick Drain's 2 (`QUICK_DRAIN_CHARGES`), not over 3. A finisher with one charge up lets go half a drain, where the plain skill's lets go a third.
- **Twin Kick:** `TWIN_KICK` 0.49 → 0.55. A second kick at another monster when the first fells its target was tried and dropped: on Hell's arena horde it read 1.42-1.44, over Arrival's 1.26, the horde option's.
- **Static:** `STATIC_RELEASE` 0.9 → 1. With the cost gone it sits beside Chain (1.01 against 1.00-1.01). Its zaps at 20% are unchanged.
- **Embers:** `fistsReleaseOf` sets Embers' burning ground on the fourth blow, as the plain skill's; `EMBERS` 0.55 → 0.35. At 0.45 it read 1.13 and 1.12 overall, over the 1.1 an even option may reach.
- **Searing:** `SEARING_FIRE` 0.7 → 1, `SEARING` 0.6 → 0.25. At 0.3 it read 1.10 overall at Hell, at the even option's edge.
- **Rebirth:** `rebirthOf` ends with `phoenixReleaseOf` at 110%. Alone at the fourth blow it lets go the meteor, the chain lightning and the chaos ice twice, as the plain skill does over four blows. Let go early by a finisher, it gives 1.1 times the plain skill's, where it gave about half.
- **Martyr:** `shadowDef` gives the Master's Martyr its whole life. The Master kicks every third attack (0.45 s each), so its burst comes every 1.35 s; a Martyr's death lets three go at once, 4 seconds of them. At 30% less life it died sooner and fought less between. The Shadow Warrior's Martyr (0 of 4 picks, too few to judge) keeps its cost.
- **Pyre:** its `fall` blows up a corpse as well as its nova (`deathSentryBlast`). Its line now says so. The arena can't see it, so the ladder reads as before.

## What the changes don't touch

Every other Assassin option read the same before and after, to the hundredth. No option that players prefer was changed. Deep Cold's and Blade Fury's Return lines are HOR-3497's and were left alone.

## Tests

`tests/assassinMods.test.ts`, "the under-picked options made a fair choice (HOR-3518)": Quick Drain's drain and healing per drain match the plain skill's, every third blow; Embers' fourth blow leaves the ground burning; Rebirth let go by a finisher with one charge deals more than the plain skill, under 1.1 times; the Master's Martyr keeps its life and the Warrior's doesn't; Pyre blows up 5 corpses, as the plain sentry does.
