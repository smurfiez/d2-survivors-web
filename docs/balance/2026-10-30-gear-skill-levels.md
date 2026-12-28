# Gear's "+N to <skill>": N levels on every class (30 Oct 2026)

HOR-4792. A player's report (Discord, 30 Oct): Trang-Oul's +18 Fire Ball gave a Barbarian a level 1 Fire Ball, level 10 with his +9 all skills. Another class's oskill took its D2 level as a share of the skill's maximum here (`gearHooks.ts` `gearLevel`), and an evolution's maximum is 1, so +18, +13 and +10 all became 1. On her own class's skill an oskill was held to D2's +3 (HOR-1056), so a Sorceress who hadn't learned Fire Ball cast it at 3, above the set's own Necromancer.

The owner's call (30 Oct): "+N to a skill" gives N levels on every class, and a non-caster's grow slower than a caster's. Built as: the line's N is this game's levels, the +3 is gone, and a gear skill that deals damage casts as a learned one does (`gearSkills.ts` `castAt`): its levels up to the skill's maximum on the card, the rest and her +all skills through `softScale` at her class's rate (HOR-4195). Measured with `tools/balance/gear-skills.ts` (tests/gearSkillsRun.test.ts) on main `0a9c0c27` and the branch, the same day, in Node, on the owner's 1.14d extraction.

## Every oskill item, one hero at a time

A level 1 hero with +9 all skills and no other gear, 20 s against a still pack of five; damage a second, to compare the arms with each other. The reference is the skill's own class with it learned.

| Item | Hero | Before | After |
|---|---|---|---|
| Trang-Oul's +18 Fire Ball | Necromancer | level 10, 1,939 | level 27, 8,583 |
| | Barbarian | level 10, 1,939 | level 27, 5,638 |
| | Sorceress, Fire Ball learned | level 13, 6,791 | level 28, 13,861 |
| | Sorceress learned, no set (reference) | 5,378 | 5,378 |
| Trang-Oul's +10 Meteor | Necromancer / Barbarian | 6,442 | 21,142 / 14,219 |
| Dragonscale +10 Hydra | Barbarian / Sorceress | 397 / 338 | 573 / 824 |
| Flamebellow +18 Inferno | Barbarian / Sorceress | 1,263 / 741 | 1,715 / 2,464 |
| Frostwind +14 Arctic Blast | Sorceress / Druid | 4,973 / 3,346 | 10,103 / 10,103 |
| Widowmaker +5 Guided Arrow | Barbarian / Amazon | 1,162 / 1,044 | 514 / 400 |
| Chaos +1 Whirlwind | Sorceress | 2,226 | 685 (a Barbarian's learned at 1: 849) |
| Passion +1 Zeal | Sorceress | 478 | 77 (a Paladin's learned at 1: 79) |
| Kingslayer +1 Vengeance | Sorceress | 378 | 205 (a Paladin's learned at 1: 205) |

- The spells grow 1.4 to 4.4 times, and the same line deals about a third less on a Barbarian than on a caster.
- The attack skills' lines fall to what the same levels learned deal. Before, every level went on the skill's card, so Chaos's +1 Whirlwind on a Sorceress with +9 hit 2.6 times as hard as a Barbarian's learned Whirlwind with the same +9. Harmony's Valkyrie is left out: a summon deals nothing in this arena without its art.

## The leaderboard's level 99 heroes

21 heroes from the live leaderboard (GET `/api/leaderboard/runs/<id>`), the three best level 99 runs of each class at tiers 87 to 105, rebuilt from their records (skills with their modifiers, passives, attributes, trees, gear and charms), each in a Terror horde of Act V at her tier for 20 s, her monsters' life her run's damage over its kills. Played as worn, and with Trang-Oul's three lines on her amulet too. One tier 100 Necromancer wears the whole set; he plays as he is. A gear skill moves the horde's random rolls, so about ±10% on a total is noise.

- **As worn, nothing moves:** all 21 deal the same before and after, the Necromancer in the set 1.3% more.
- **Trang-Oul's skills' share of her damage, before → after:**

| Class | Tiers | Share | Her total with the lines, before → after |
|---|---|---|---|
| Necromancer | 100 (the set), 90, 90 | 0.6-1.1% → 2.2-3.3% | within noise |
| Assassin | 100, 90, 90 | 0.4-0.6% → 1.2-2.1% | within noise |
| Barbarian | 100, 100, 100 | 0.3-0.6% → 0.8-1.4% | within noise |
| Amazon | 100, 99, 97 | 0.3-0.4% → 0.7-1.0% | within noise |
| Druid | 100, 100, 100 | 0.1-0.5% → 0.5-1.9% | within noise |
| Paladin | 100, 100, 100 | 0.1% → 0.2-0.3% | within noise |
| Sorceress | 105, 89, 87 | 0-0.9% → 0-1.5% | 1.10x → 1.24x |

- At level 99 a gear skill stays small beside a hero's own: no synergies, against 20 to 50 million a second.
- The Sorceress is the one who moves: her own learned Fire Ball, Fire Wall and Meteor take +18, +13 and +10 where the +3 held them, about a quarter more damage with the lines on. To wear the set she gives up five slots (Harlequin Crest, Enigma, Arachnid Mesh), so less in play.
