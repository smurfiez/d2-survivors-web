# One Tree's new rule, evaluated, 24 Oct

The owner, on changing any quest's requirement: "do a proper evaluation on the change". This is that evaluation for HOR-2543: Cain's One Tree quests (N6 at Mephisto, H4 at Hell's Baal) went from "every skill held of one tree, at least four" to "one tree's skills deal at least 75% of the act boss's damage" ([the first measurement](2026-10-23-one-tree.md), unseeded). The rule is in batch/next at `fe2454c7` and hasn't shipped.

**Verdict: the rule fixes what players reported, and H4 lands in its band. N6 doesn't, at any share.** N6 pays the Book of Skill, the design's reward for a tier's hardest quest, and the band puts that at about one run in five. The new rule makes N6 one of Normal's easiest quests (78-92% of runs at 75%). No share brings it near one in five without leaving it to the Barbarian, the Paladin and the summoners, who make it in every run at any share. That's the owner's call (below).

## How it was played

Seeded and pinned (`--seed 1 --pin-math`), so a run of the same seed, class and build plays the same on both sides. Base is batch/next before the merge (`0b66ec93`); new is `fe2454c7`. Both sides record each act boss fight's damage by source and whether the old rule held (`tools/harness/job.ts` `watchQuestTimes`, added to base too: harness-only, it changes no play). Node, 2 workers a side, 24 Oct.

| Arm | Runs a side | What it shows |
|---|---|---|
| career | 36: the smart build of all 7 classes, 4 each, plus the Necromancer's and the Druid's Summoners, 4 each | one kept hero from Normal's Act I to Hell's Baal, dying and going again: Normal's Mephisto is the fresh hero's fight, Nightmare's and Hell's the continued hero's |
| fresh | 42: 7 classes × 6, smart | a fresh Normal run that ends at its first death or Baal |
| fresh Hell | 14: 7 classes × 2, smart, `--carry replay` | a fresh Hell hero (H4 without the continued slots) |

Each side's own rule is read at every fight it reaches, before Cain's gate (the career's quests wait on Cain's rescue, which isn't the quest's own rate). The spread is the 95% Wilson interval.

## 1. Today against the new rule

| Quest, heroes | Today (held skills) | 75% of his damage | 95% interval (new) |
|---|---|---|---|
| N6, fresh heroes (careers' Normal Mephisto, 36) | 2 (6%) | 28 (78%) | 62-88% |
| N6, continued heroes (careers' Nightmare and Hell Mephisto, 36) | 0 | 26 (72%) | 56-84% |
| N6, any fight (careers, 36) | 2 (6%) | 33 (92%) | 78-97% |
| N6, fresh Normal runs (42; 29 met Mephisto) | 3 | 23 (55%; 79% of those who met him) | 40-69% |
| H4, continued heroes (careers, 36; 16 met Hell's Baal) | 0 | 12 (33%; 75% of those who met him) | 20-50% |
| H4, fresh Hell heroes (14; 1 met Baal) | 0 | 1 | - |

The share against the line it's read at (careers, 36 runs):

| Share | N6 fresh | N6 continued | N6 any | H4 |
|---|---|---|---|---|
| 60% | 89% | 92% | 97% | 39% |
| 70% | 86% | 89% | 97% | 33% |
| 75% | 78% | 72% | 92% | 33% |
| 80% | 78% | 64% | 89% | 22% |
| 90% | 61% | 28% | 69% | 11% |

## 2. By class

N6, the careers' best fight, then the fresh Normal arm's (of those who met Mephisto):

| Class | Today | 75% careers | 75% fresh runs | 90% careers | 90% fresh runs | Normal Mephisto shares (fresh runs) |
|---|---|---|---|---|---|---|
| Barbarian | 1 / 4 | 4 / 4 | 6 / 6 | 4 / 4 | 6 / 6 | 97-100% |
| Paladin | 0 / 4 | 4 / 4 | 4 / 4 | 4 / 4 | 4 / 4 | 97-100% |
| Necromancer, Summoner | 0 / 4 | 4 / 4 | - | 4 / 4 | - | - |
| Druid, Summoner | 0 / 4 | 4 / 4 | - | 4 / 4 | - | - |
| Assassin | 1 / 4 | 4 / 4 | 4 / 4 | 3 / 4 | 1 / 4 | 88-100% |
| Amazon | 0 / 4 | 4 / 4 | 3 / 5 | 2 / 4 | 2 / 5 | 68-97% |
| Druid | 0 / 4 | 3 / 4 | 3 / 5 | 3 / 4 | 1 / 5 | 60-97% |
| Necromancer | 0 / 4 | 3 / 4 | 2 / 3 | 1 / 4 | 0 / 3 | 53-79% |
| Sorceress | 0 / 4 | 3 / 4 (0 / 4 on Normal) | 1 / 2 | 0 / 4 | 1 / 2 | 50-94% |

- **Free for the Barbarian and the Paladin, at any share.** Every damage skill either has sits on one tree (Combat Skills); the Paladin's auras deal a few percent beside them. No share changes that: it's how their kits are cut, so a quest about one tree is theirs by default.
- **Free for a Summoner:** golems, skeletons and revives are all Summoning, and so are the Druid's wolves and vines.
- **The Sorceress is the farthest the other way:** her smart build spreads over three elements on Normal (0 of 4 careers at Normal's Mephisto, 50% and 94% in the fresh runs). She makes it once continued (3 of 4), when one element has taken over.
- **The Necromancer:** his curses (a tree of their own) and his skeletons sit beside Bone and Poison; 53-79% at Normal's Mephisto.
- **Locked out at 75%: none.** Every class makes N6 in most of its runs. At 90% the Sorceress (0 of 4 careers) and the Necromancer (0 of 3 fresh runs) nearly are.

H4 (careers' Hell's Baal shares): the Barbarian 92-99% (4 of 4), the Druid 59-90%, the Druid Summoner 77-82%, the Assassin 58-78%, the Necromancer 61-76%, the Amazon 82%. The Paladin, the Sorceress and the Necromancer Summoner met Hell's Baal in no career, so H4 for them is unmeasured here.

## 3. Gaming it

How a player could reach 75% without a one-tree build, and what the rule does (`tests/quests.test.ts`, "One Tree, gamed", each case fed through the damage meter as play feeds it):

| Way | How it counts | Test |
|---|---|---|
| Gear's procs, even of her own tree's skill (a Frozen Orb proc for a Cold Sorceress) | no tree's: against the share | gear's procs count for no tree |
| The mercenary, his own skills and an aura he bears (a Desert Mercenary's Holy Freeze) | his: against the share | the mercenary's damage counts against |
| Summons | by the skill that raised them: a Summoner's golems are his tree. That's a one-tree build, not a way round it; golems beside curses and Bone fail | summons count by the tree of the skill |
| An aura | the Paladin's own by its tree (Offensive or Defensive); one from gear or a merc for no tree | an aura counts by its tree |
| A boss who dies fast | the killing blow counts the life he had, never its overkill, and only from his coming: one huge blow of a second tree can't swamp the share | a boss who dies fast |
| A plain attack, Open Wounds, gear's thorns, a shrine, a hit of no source | no tree's; poison is the skill's that laid it | a plain attack... |
| His doom | its blow counts nothing, and a death by doom completes nothing | his doom's blow |

Left open, by design: a hero who respecs (Akara) into one tree before the fight, or banishes off-tree cards, earns it. That's the quest asking for a one-tree build and getting one.

## 4. The target

The design's band (`docs/balance/2026-10-21-cain-rewards.md`): a tier's hardest quest done by about one bot run in five, its easiest by half or more. A tier's rewards go by how hard its quests are, the Book of Skill to the hardest.

- **H4 pays the Potion of Life**, Hell's middle reward: at 75%, 33% of careers (20-50%), between Hell's hardest and easiest. **In its band.** At 80% it would be 22%, the hardest quest's rate, for a middle reward.
- **N6 pays the Book of Skill**, Normal's hardest quest's reward. At 75% it's 78% of fresh heroes and 92% of careers, with Normal's easiest (N4 Andariel at Full Strength, N5 Untouched by Duriel, 55-79% here). **Out of its band, and no share fixes it:**
  - at 90%, N6 is still 61-69%, and the Sorceress and the Necromancer drop to near none;
  - even at 99% it's 39% of careers and 19% of fresh runs, nearly all of them the Barbarian's, the Paladin's and the Summoners' (fresh runs at 99%: Barbarian 5, Paladin 2, Assassin 1, the rest none);
  - old rule: 6%, in the band by its number, but impossible past Normal, and players read it as broken.

**Why 75% stays in batch/next for now:** it's the share where every class makes N6 in most runs and H4 lands in its band. Raising it trades the classes' fairness for a rate that still misses the band. What would put N6 in its band is a change to the quest beyond the share. That's the owner's call:

1. **Keep 75%** and accept N6 as an easy quest that pays the Book. Players get what they asked for: a quest a continued hero can do.
2. **Let N6 pay a lesser reward**, its place in the band, and an existing harder Normal quest the Book. The rewards were to stay as they are, so it's the owner's to change.
3. **Ask more of N6:** 75% and slain in a time, or with no mercenary. Either makes it harder for every class alike rather than by its kit. Untested.
4. **Take it out of batch/next** until one of these is chosen, and players keep today's quest, impossible past Normal.

## 5. Nothing else changes

- **Play is untouched:** all 56 fresh and fresh Hell runs play identically on both sides, seeded and pinned: the same picks, drops, deaths, kills a minute and end. The rule only reads the damage the meter already counts.
- **The other quests:** every one completes in exactly the same runs on both sides (fresh Normal: N4 33, N5 23; fresh Hell: H3 1, M4 1, M5 2, N4 3, N5 3). Only N6 (fresh: 3 → 23; fresh Hell: 0 → 2) and H4 (0 → 1) change.
- **The rewards:** N6 still pays the Book of Skill, H4 the Potion of Life (`quests.ts` `QUESTS`, untouched).
- **A run that doesn't try** still makes it if one tree did three quarters of the boss's damage anyway. That's the fresh Normal arm's 23 of 42, none trying. A career that makes N6 earlier does read its Book earlier: a stronger hero from Nightmare on, as any quest earned is.

The runs stay on the Mac, git-ignored, in the main checkout's `tools/harness/reports/2026-10-24-one-tree-eval/` (`base/` and `new/`).
