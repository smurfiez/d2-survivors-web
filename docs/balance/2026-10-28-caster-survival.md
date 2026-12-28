# Casters survive from Hell to Terror (HOR-4164), 28 Oct 2026

The 20261027.1 leaderboard (the report): the Sorceress clears Hell
with 1,896 life, 14 lowest resistance and about 4.3k effective life against elements, the Necromancer with 6.2k, where
the Paladin has 19k and the Barbarian 42k. Only 21% and 29% of those who clear Nightmare go on to clear Hell (the
Paladin 48%). Within each class more effective life means fewer deaths at the same tiers (the Sorceress's thirds 22, 18
and 13 deaths per 100 clears; the Necromancer's 16, 11 and 9; the Paladin about 11-13). This record is the two buffs
that came of it and how they were sized. Buffs only; the Sorceress's life and the 50% Damage Reduced cap stay.

## What killed them

The bot's heroes die as the live boards say: of single elemental blows bigger than their life. In the base arms below,
53 of the casters' 56 deaths were lightning, and 52 of the 56 one blow from full life: Gloams' bolts and Lightning Enchanted
uniques for 1,600-3,700 on 2,000-2,500 life (Burning Souls, Gloams, Izual's 8,000 once).

- **Energy Shield** takes 75% of a hit at level 5, at D2's price: 2 D2 mana a D2 point, 0.75 with Telekinesis's 20,
  so 1 mana a point of her life (0.375). Its pool is her D2 mana, a few hundred to 1,500, which refills in 120 s (67 s
  with Warmth). A Hell hit of 1,000-1,900 costs 750-1,400 mana: it soaks about one, and less every Terror tier, while
  her mana stays where her level and gear put it. In the base arms she still died 23 times, 19 of them to one blow.
- **Bone Armor** was physical Damage Reduced alone (up to 40%, in the 50% cap). Elements went straight to his life.

## The changes

**Energy Shield: no hit costs it more than 400 mana** (`sorceress.ts` `SHIELD_HIT_MOST`, `shieldHitMost`;
Telekinesis's 20 cut it as they cut the price, to 150). A small hit still costs D2's price; a big one costs 400 and
the shield still takes its 75%. So it holds its share of the biggest hits for as many as her mana pays for, at every
difficulty and tier, and more mana lasts longer: a Hell Sorceress with 1,500 mana takes four Terror bolts at a quarter,
then refills.

- D2: the shield takes its share at a price in mana; D2's Sorceress keeps it up with potions and mana leech, which an
  auto-cast run doesn't have, and monsters' hits don't outgrow her mana there as Terror's do.
- Genre: a shield that blocks a few big hits and comes back, the survivors' way of protecting a fragile caster.
- Choice: D2's share and price, capped per hit, so mana and Telekinesis still count.

**Bone Armor's bone** (`necromancer.ts` `boneArmorAbsorb`, `BONE_SHARE`, `BONE_REGROW`, `boneHit`): D2's absorb on top
of the Damage Reduced, skills.txt's 20 D2 points and 10 more a level, +15% a hard point of Bone Wall (as D2's synergies
count, gear's +skills left out; Bone Prison's synergy stays out, an active skill here), in his life's points. It takes
half of every hit, of every element, until it's spent, and grows back whole in 30 s. Bone Armor 5 and Bone Wall 5 make
1,680; gear's +3 make Bone Armor's own 2,640.

- D2: Bone Armor soaks all of a physical hit until spent, then he casts it again.
- Genre: an auto-cast game recasts it; fire, cold and lightning are what kill him from Hell on.
- Choice: D2's size and synergy, against every element, half of each hit, regrowing.

Both are layers of a new `absorbs.ts`, as gear can give either to any class (a proc or charge of Bone Armor gives
any hero its passive for 30 s): each takes its share of what the one before left, and Bloodbond goes in front of them all. The
card, the wiki and Korean say the new numbers.

## Measured

Node, on this Mac, 28 Oct. The base `3df225a7` (batch/next) and the branch, the same day, each side 9 runs a class an
arm (seeds 1-9, `--pin-math`, 20 world minutes), from the 27 Oct balance gate's career heroes, three a class and the
same files on both sides: the Sorceress's from `2972a8ef`, the Necromancer's from `c678813b`, the Paladin's from
`c678813b` and `85c1500e`. The arms:

- Hell: `matrix.ts --from-save hell`, Hell's Act I as Nightmare's Baal kept her;
- tier 10 and tier 15: `--from-save terror --climb` from the Hell's-Baal save, its Terror record set to the tier (open,
  three offers of it, no affixes), climbing until she dies.

Tier 25 was tried on the base and dropped: every hero of the three classes ran out of time in it, a damage wall and not
a survival one. Nightmare has no career save to start from; the Hell arm starts where Nightmare ends, and both changes
work the same from the moment the passive is picked.

**Deaths** (9 runs each, base → branch):

| | Hell | Tier 10 | Tier 15 | In all |
|---|--:|--:|--:|--:|
| Sorceress | 4 → 2 | 11 → 4 | 8 → 3 | 23 → 9 (−61%) |
| Necromancer | 4 → 2 | 10 → 6 | 19 → 10 | 33 → 18 (−45%) |
| Paladin (code unchanged) | 11 | 14 | 13 | the same runs to the bit |

**Damage to life a minute**, base → branch: the Sorceress 480 → 486, 679 → 599, 534 → 395 (the shield already took
most of the chip; what changed is the one big blow); the Necromancer 1,701 → 1,041, 4,941 → 2,314, 4,051 → 2,124.
**Tiers cleared** didn't move: the Sorceress 24 → 24, the Necromancer 32 → 32. Deaths per 100 tier clears at tiers 10
and 15: the Sorceress 79 → 29, the Necromancer 91 → 50. The bot's Paladins (2,200 life, against 8,200 on the live
boards) died 159 times per 100 there, so the harness can't place the casters against the live Paladin; the live
gradient does.

**Sizing**, the same arms (Hell / tier 10 / tier 15 deaths):

| Try | Sorceress | Necromancer |
|---|--:|--:|
| Base | 4 / 11 / 8 | 4 / 10 / 19 |
| Energy Shield at most 100 a hit | 1 / 3 / 0 | |
| at most 200 | 1 / 3 / 3 | |
| **at most 400** | **2 / 4 / 3** | |
| Bone takes all of a hit, regrows in 10 s, Bone Wall's +skills in | | 1 / 0 / – (damage to life −92-96%) |
| the same, 60 s | | 2 / 8 / – (−76%) |
| all of a hit, 30 s, Bone Wall's hard points | | 1 / 10 / 15 |
| **half of each hit, 30 s** | | **2 / 6 / 10** |

The bone that takes all of a hit was spent on a horde's chip before the bolt that kills him came: three quarters less
of the chip and a quarter fewer deaths. Half of each hit lasts until the bolt, and halves it. Bone Wall's synergy
counted gear's +skills at first, which D2's never does: a +3 Necromancer's bone was 3,800.

## Against the live boards

What the live median tier-10 hero has from it, against elements (lowest resistance):

- **Sorceress** (1,918 life, 21 lowest resistance, about 1,500 mana, Energy Shield 5): her first four big hits cost her
  a quarter each, about 9.7k effective life against a burst where she had 4.3k, then the pool refills in 67 s. The
  Paladin has 19k and the Barbarian 42k. Her top third today (13 deaths per 100 clears) is where the rest should land.
- **Necromancer** (3,260 life, 23 lowest resistance, Bone Armor and Bone Wall 5): 1,680 of bone takes half of each hit
  until spent, about 6.4k effective life against a burst where he had 4.2k, every 30 s. His top third today dies 9
  times per 100 clears.

The next measure is the live boards after the owner's balance release. The bot's casters die less than its Paladin
already, so a harness target past this one would be the bot's, not the players'.
