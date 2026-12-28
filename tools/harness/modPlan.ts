// The career's skill modifiers (HOR-2581, matrix.ts --mod-points): the mods ladder's Hell overall of each option
// (docs/balance/mod-ladder.md, `npm run balance:ladder -- mods`), by which the bot takes each skill's best first, the
// strongest a player who reads the ladder would turn on (driver.ts spendMods). An option the ladder couldn't measure
// (▷ judged by play, ∅ its hook never reached) has none: a skill with only those takes no point. Pure: plain Node can't
// load the game's skill modules, so the page names the options (harnessHand.ts modOptions).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModPlan } from './driver.ts';

/** The ladder's Hell rows: a skill's name and an option's, and its overall × (null where it measured nothing). */
export function hellRows(markdown: string): { skill: string; option: string; overall: number | null }[] {
  const hell = markdown.split(/^## /m).find((part) => part.startsWith('Hell')) ?? '';
  return hell.split('\n').flatMap((line) => {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length !== 7 || cells[0] === 'Skill' || cells[0].startsWith('--')) return [];
    const unmeasured = /[▷∅]/.test(cells[2]);
    const overall = Number(cells[6]);
    return [{ skill: cells[0], option: cells[2].replace(/\s*[⚠∅▷]\s*$/, ''), overall: unmeasured || !Number.isFinite(overall) ? null : overall }];
  });
}

/** The ladder's Hell overall of each measured option, by "Skill|Option" (the page's names), with `points` to spend. */
export function modPlanFor(root: string, points: number): ModPlan {
  const overall: Record<string, number> = {};
  for (const row of hellRows(readFileSync(join(root, 'docs/balance/mod-ladder.md'), 'utf8'))) if (row.overall !== null) overall[`${row.skill}|${row.option}`] = row.overall;
  return { points, overall };
}
