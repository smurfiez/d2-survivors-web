// Whether cold takes a monster, by its own kind (HOR-5422): monstats' ColdEffect for the difficulty (bestiary.ts
// MonsterType.coldEffect). D2 1.14d's SUNITDMG_ApplyColdState skips one whose ColdEffect is 0; its freeze and Holy
// Freeze's aura skip any at 0 or more. Hell's wraiths, wisps and bone fetishes and Andariel are blank there, 0: no
// chill, freeze or Holy Freeze takes them. A positive one (Hell's Frozen Horrors, 33) would speed it up in D2; here
// cold takes it no more than a 0. The rest a chill slows by their ColdEffect, as D2's does (-33 is a third; HOR-5422's
// second half, the owner's to take: a nerf to every cold build in Hell).
import type { Enemy } from './types.ts';

type Cold = Pick<Enemy, 'type'>;

/** D2's ColdEffect where there's no monstats record (SUNITDMG_GetColdEffect), and a stand-in's: a chill halves its pace. */
export const COLD_EFFECT = -50;

/** `e`'s ColdEffect: its kind's on this difficulty, COLD_EFFECT where it has none. */
const coldEffect = (e: Cold) => e.type.coldEffect ?? COLD_EFFECT;

/** Whether cold can chill, freeze or Holy Freeze `e` at all: its ColdEffect under 0. */
export const coldTakes = (e: Cold) => coldEffect(e) < 0;

/** Whether `e` is chilled now: a chill on it, and cold takes it. */
export const isChilled = (e: Cold & Pick<Enemy, 'chilledFor'>) => e.chilledFor > 0 && coldTakes(e);

/** The share of its pace `e` keeps under a chill: 1 + its ColdEffect while chilled (0.67 at -33), else 1. */
export const chillPace = (e: Cold & Pick<Enemy, 'chilledFor'>) => (isChilled(e) ? 1 + coldEffect(e) / 100 : 1);
