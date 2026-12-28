# Bone Wall and Lower Resist multiply the Necromancer's spells (HOR-9238, 7-8 Dec 2026)

The owner, 7 Dec: Poison and Bone should be viable beside the Summoner, on the class's own damage (a buff, synergy or passive), never damage that grows with the Terror tier. Then: "why not measure all?", and "make sure there's no fake artificial damage. thats the most important rule". On 8 Dec, on 20%: "then do that". It takes the rule of HOR-9182 ([its record](2026-12-06-sorceress-masteries.md)) and HOR-9203 ([its record](2026-12-06-hammerdin-concentration.md)). No player is named.

## Why
- **The 8 deepest live Necromancers are Summoners.** On the deepest one (T1611) respecced to Poison and Bone, on gear turned to his trees, he killed 0.12 monsters a second at T1300, where the Summoner killed 46.3 and the band was 35.6-59.3.
- **Gear isn't the gap.** The casters' pool already counts gear's +% skill damage (`combat.ts` `elementPool`, HOR-7534): turning his gear to the trees gave ×6-7.
- **The missing mastery is.** Skeleton Mastery multiplies his skeletons, mages and revives by 1 + 20% a level, gear's +skills in: ×46.6 at its level of 228. Bone had only Bone Wall's +10% magic a level, adding to the pool (×2.6 at level 192), and poison nothing.
  - On one monster on the character screen, bone was ×18 short of his mages, poison ×47.
- **The rest is Revive.** A revived monster strikes with its own blow at T300's climb (`summonBodies.ts` `turnedShare`, `TURNED_CEILING_TIER`: ×69 over tier 1's). It's 85% of the Summoner's played damage.

## The change
- **Bone Wall multiplies Teeth, Bone Spear and Bone Spirit by 1 + 20% a level of it, and Lower Resist multiplies Poison Dagger's poison, Poison Explosion and Poison Nova by 1 + 20% a level of it**, gear's +skills in (`necromancer.ts` `boneMore`, `poisonMore`, `SPELL_MASTERY`).
  - The share is Skeleton Mastery's own, so his three trees have masteries of one size.
  - It comes on top of Bone Wall's +% magic and every synergy. Poison Dagger's stab stays physical and out of it.
- **Their cards say it:** "Teeth, Bone Spear and Bone Spirit deal 100% more" and "Your poison spells deal 100% more" at level 5.
- **Nothing grows with the tier.** The deep hero's Bone Wall is about 192 with his gear's +skills, and his Lower Resist about 195: his bone deals ×39.4 what it did, his poison ×40.

## How it was measured
- **On a switch** (branch `measure/necro-mastery` 51434faff, from main 69703145e, never merged), on the owner's Windows PC. Two environment variables set the shares, so none, 8% and 20% played the same code.
  - This build reads the same as the switch at 20% on the character screen (`hero-damage.ts`): Bone Spirit 594k → 23.4M a hit, Teeth 21.1M → 830M a second, Poison Nova 192k → 7.7M; the Summoner's mages (694M), Revive (405M) and Fire Golem (52M) ×1.00.
- **Heroes:** the 7 Dec run's, copied unchanged. The deepest Necromancer respecced to Bone, Poison and Bone + Poison on tree gear (his +Summoning skills and summon lines turned line for line to Poison and Bone), Bone + Poison on his own gear, and the 8 deepest Summoners.
- **Standing:** `live-heroes.ts --play --god`, 12 minutes, 3 seeds (Acts I, III and V), then `--dps`. Kills a second corrected by hand for HOR-9239 (`--dps` sums the running kill count).
- With no share, every hero played exactly as on 7 Dec.

## Numbers

Kills a second at T1300 (the band 35.6-59.3; the Summoner 46.3):

| Variant | none | 8% | 20% | Top two sources at 20% |
|--|--:|--:|--:|--|
| Bone, tree gear | 0.10 | 1.06 | 1.73 | Bone Spirit 43%, Bone Spear 30% |
| Poison, tree gear | 0.00 | 0.30 | 0.43 | Poison Nova 93%, Poison Dagger 6% |
| Bone + Poison, tree gear | 0.12 | 2.90 | 6.58 | Poison Explosion 47%, Bone Spear 19% |
| Bone + Poison, own gear | 0.02 | 0.61 | 1.72 | Poison Explosion 46%, Bone Spear 17% |

The 8 deepest Summoners at T1300, none → 20%: five play the same to the decimal. deep6 (T1078), the one with a real bone spell, goes 25.2 → 39.3 (his Bone Spear 1% → 20% of his damage), still in the band. deep3's +8% and deep7's −3% are the seeds (deep3's is his mercenary's Static Field).

At T500 the tree-gear Bone and Bone + Poison clear each act in about 3 minutes, and the wave pace sets their kills (Bone 44, Bone + Poison 70, the same at 8% and 20%). Poison alone kills 2.7: Poison Nova poisons only the monsters in its reach, slowly, and at T500 those die before the rest walk in.

## Reading it
- **Monster life climbs ×1.0068 a tier past T266** (`rules.ts` `tierLifeScale`), about ×2.1 every 100 tiers. Played damage a kill: 91M at T500, 22.5B at T1300.
- **Kills follow played damage in a line at T1300**, about 28B a kill. So a build k times behind the Summoner walls about ln k / ln 1.0068 tiers before him. These are estimates, not walls played:

| Share | Bone + Poison / Summoner at T1300 | About how many tiers before him |
|--|--:|--:|
| none | 1/380 | 880 |
| 8% | 1/16 | 410 |
| 20% | 1/7 | 290 |

- **20% doesn't make Poison and Bone the Summoner's equal.** Closing the rest would need shares past any the class or the other masteries use, which the owner's rule rules out. It makes it a build that walls around T1000, where it walled around T400.

## The arena ladder's Terror 1 cut
The owner, 6 Dec: "terror tier 1 is not relevant. whats relevant its the capability of push on TZ high tier levels". With Bone Wall and Lower Resist at the cut's 21 (×5.2 each), `tests/ladder.test.ts` reads:
- **The Necromancer over twice the median:** kills 2.77× (Bone), 2.49× (Poison), 2.46× (the Summoner, whose cut kit casts bone spells); boss damage 2.50× (Bone), 2.03× (the Summoner). Pinned in OPEN.
- **Seven unchanged archetypes under half the median boss damage**, as the median rose with him: the Avenger 0.32×, the Whirlwind 0.34×, the Frenzy 0.49×, the Wind and Fire Druids 0.44×, the Fury 0.47×, the Druid Summoner 0.31×. Pinned in OPEN.
- **Five came into the band and out of OPEN:** the Blizzard, Lightning and Meteor Sorceresses', the Martial Assassin's and Poison's boss damage.

## Left
- HOR-9239: `live-heroes.ts --dps` still sums the running kill count.
