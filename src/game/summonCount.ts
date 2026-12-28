// How many of a summon stand as gear's +skills climb (HOR-8773, the owner, 29 Nov: "raise skeleton/mage is the best
// curve for all summons except for unique summons. so revive, raven and wolfs"). D2 1.14d's skills.txt petmax: Raise
// Skeleton and Skeletal Mage lvl<4 ? lvl : 2+lvl/3; Revive lvl; Raven and Spirit Wolf min(lvl,5); Dire Wolf min(lvl,3);
// golems, the Grizzly, the spirits and the vines one. D2's gear reaches about +30; here it reaches +100-240, so the
// Necromancer's counts follow Raise Skeleton's curve past its 20 points, gear's levels counting one a level as D2's +1
// to a skill does, with no top: its factor over a maxed card's count, 1 at none, 2.25 at +30, 11 at +240. Each summon
// then carries its share of the army's blow (necromancer.ts armySpread) and its whole life (SPLIT_LIFE).
// The Druid's ravens and wolves stay D2's 5, 5 and 3 (the owner, 29 Nov, on the measure): grown, a deep Grizzly Druid
// fell from T858-T1,336 to T420-T597, some 68 beasts between him and the monsters, his own Fury and Shock Wave 10 to
// 100 times less; with them at D2's counts he plays as today. Imports nothing.

/** D2's petmax for Raise Skeleton and Raise Skeletal Mage at D2 level `d2`. */
export const d2Petmax = (d2: number) => (d2 < 4 ? d2 : 2 + Math.floor(d2 / 3));

/** D2's level a maxed card stands for (gearHooks.ts D2_LEVELS). */
const D2_MAX = 20;

/** Raise Skeleton's growth at `gear` levels of gear's +skills over a maxed card's count: 1, 2.25 at +30, 11 at +240. */
export const summonGrowth = (gear: number) => d2Petmax(D2_MAX + Math.max(0, gear)) / d2Petmax(D2_MAX);


/**
 * Whether a summon's life is split over the grown count as its blow is (HOR-8773): not. Measured on the live boards'
 * deep summoner Necromancers in The Infernal Siege, 5 seeds each: split, the army's whole life the same on paper, they
 * ended shallower (medians T754 and T822 against today's T817 and T988), many bodies each a slice dying to single blows;
 * each with its whole life, as deep as today (T954 and T1,005). Their blows are split, so their damage is today's.
 */
export const SPLIT_LIFE = false;

/** The share of its life a summon keeps as gear grows its count by `spread` (its blow's share). */
export const lifeShare = (spread: number) => (SPLIT_LIFE ? spread : 1);
