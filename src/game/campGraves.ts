// The graves of Hardcore's fallen in its camp (HOR-3538, docs/design/2026-10-26-hardcore.md "The fallen"): the newest
// GRAVE_COUNT of Save.fallen (fallen.ts), each a D2 headstone (the Burial Grounds', town.json graves) at its place in
// the graveyard's grid in the camp's south corner (camp.ts graveSpot), lit and named under the pointer as the camp's people are: her level
// and class, where she fell and to what, and when. Pure: what each grave stands for and says; campView.ts draws them.
import { FARM_NAME } from './acts/cows.ts';
import { ACTS } from './acts/index.ts';
import { TRISTRAM_NAME } from './acts/tristram.ts';
import { GRAVE_COUNT } from './camp.ts';
import { ROSTER } from './classes/index.ts';
import { DIFFICULTY_NAMES } from './difficulty.ts';
import type { FallenHero } from './fallen.ts';
import { isChinese, language, type Lang } from './lang/index.ts';
import { trMonster } from './randomUniques.ts';
import { tierName } from './terror.ts';

/** Where a side area's dead fell, by fallen.ts's side, named as the HUD names it (acts/index.ts sideName). */
const SIDES: Record<NonNullable<FallenHero['side']>, string> = { cows: FARM_NAME, tristram: TRISTRAM_NAME };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One grave: the fallen hero's lines under the pointer, and which of the headstones it is. */
export interface Grave {
  lines: string[];
  /** Its headstone among the extracted ones (town.json graves), the same one for her each time. */
  stone: number;
}

/** The graves standing: the newest GRAVE_COUNT of `fallen` (the newest first), each with its lines. */
export function graves(fallen: readonly FallenHero[] | undefined, stones: number, lang: Lang = language()): Grave[] {
  return (fallen ?? []).slice(0, GRAVE_COUNT).map((hero) => ({ lines: graveLines(hero, lang), stone: stones > 0 ? stoneOf(hero, stones) : 0 }));
}

/**
 * What her grave says under the pointer, as the design has it ("Level 48 Sorceress. Fell in Hell, Act IV, to a Venom
 * Lord. 26 Oct 2026"), a line each: her level and class; where she fell (her difficulty or Terror tier, and her act or
 * side area); what slew her, named as the death screen names it ("Slain by Venom Lord", in Korean D2R's name for it),
 * where a blow did; and the day. A hero Hardcore's START OVER laid to rest living says so in place of where she fell.
 * The camp's book says the same of the ladder's dead (HOR-3541, leaderboardView.ts fellLines), from the service's word.
 */
export function graveLines(hero: Pick<FallenHero, 'level' | 'difficulty' | 'tier' | 'act' | 'side' | 'at' | 'by' | 'end'> & { cls: string }, lang: Lang = language()): string[] {
  const cls = ROSTER.find((c) => c.id === hero.cls)?.name ?? hero.cls;
  const level = `Level ${hero.level} ${cls}`;
  if (hero.end === 'startOver') return [level, 'Laid to rest by START OVER', graveDate(hero.at, lang)];
  const on = hero.tier ? tierName(hero.tier) : DIFFICULTY_NAMES[hero.difficulty];
  const place = hero.side ? SIDES[hero.side] : `Act ${ACTS[hero.act - 1]?.numeral ?? hero.act}`;
  return [level, `Fell in ${on}, ${place}`, ...(hero.by ? [`Slain by ${trMonster(hero.by)}`] : []), graveDate(hero.at, lang)];
}

/** The day the hero fell (`at`, seconds since 1970), in the game's language: "26 Oct 2026", "2026년 10월 26일", "2026年10月26日". */
export function graveDate(at: number, lang: Lang = language()) {
  const date = new Date(at * 1000);
  if (isChinese(lang)) return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
  return lang === 'ko' ? `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일` : `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** Her headstone of `stones`, by when she fell: the same each time the camp stands, neighbours mostly apart. */
function stoneOf(hero: FallenHero, stones: number) {
  return Math.abs(Math.floor(hero.at / 7) + hero.level) % stones;
}
