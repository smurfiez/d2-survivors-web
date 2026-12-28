// HOR-7419: the character screen's Offense page ran past its box. The page drops from font8 to font6 when its lines
// don't fit, and with more lines than even font6 holds it drew them on past the box's foot: a well-geared hero's last
// lines (Hit Blinds Target, the bleeding of Open Wounds) off the box. A page with more lines than the box holds goes
// on over another page of its title now (statPages.ts fitPages), and d2hud.ts draws the fitted pages.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { fitPages, keepPage, pageShown, pageTitle, type PageLine, type StatPage } from '../src/game/statPages.ts';
import { strikeStats } from '../src/game/strikes.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';

/** The lines the box holds at font6 with the hud's own fallbacks: 316 high, less the title (18 + 6) and its edge (12), 10 a line. */
const FITS = Math.floor((316 - 24 - 12) / 10);

/** A geared Amazon's pages: every element's skills, every strike line and thorns, as the player's build had many. */
function gearedPages(): StatPage[] {
  const p = newPlayer('amazon', {} as HeroView);
  p.allSkills = 2;
  for (const element of ['fire', 'cold', 'lightning', 'poison', 'magic', 'physical'] as const) {
    p.elementSkills = { ...p.elementSkills, [element]: 2 };
    p.thorns = { ...p.thorns, [element]: 10 };
  }
  Object.assign(strikeStats(p), { undead: 0.5, demon: 0.5, pierce: 0.3, freeze: 1, blind: 2, slow: 0.2, flee: 0.25, targetDefense: 0.25, ignoreDefense: 1, preventHeal: 1, knockback: 1 });
  p.lifeAfterKill = 500;
  p.lifeAfterDemonKill = 500;
  const start = CLASS_ATTRIBUTES[p.cls];
  return heroNumbers(p, { skills: [], passives: {} }, { attributes: start, start, gear: [], gold: 0 }).pages!;
}

const heading = (line: PageLine) => 'heading' in line;

describe('a page longer than the box goes on over another (HOR-7419)', () => {
  test('a geared hero has more Offense lines than the box holds at its smallest font', () => {
    const offense = gearedPages().find((page) => page.title === 'Offense')!;
    expect(offense.lines.length).toBeGreaterThan(FITS);
  });

  test('every fitted page holds what the box does, the lines all there in their order, its title naming the part', () => {
    const pages = gearedPages();
    const fitted = fitPages(pages, FITS);
    for (const page of fitted) expect(page.lines.length).toBeLessThanOrEqual(FITS);
    expect(fitted.flatMap((page) => page.lines)).toEqual(pages.flatMap((page) => page.lines));
    const offense = fitted.filter((page) => page.title === 'Offense');
    expect(offense.length).toBeGreaterThan(1);
    expect(offense.map((page) => pageTitle(page))).toEqual(offense.map((_, i) => `Offense ${i + 1}/${offense.length}`));
    // The pages that fit stay whole, their titles as they were.
    expect(pageTitle(fitted.find((page) => page.title === 'Defense' && !page.part) ?? fitted[fitted.length - 1])).not.toMatch(/\d\/\d$/);
  });

  test('no part ends on a heading: it goes over with its first line', () => {
    const lines: PageLine[] = [{ heading: 'A' }, { label: 'a', value: '1' }, { label: 'b', value: '2' }, { heading: 'B' }, { label: 'c', value: '3' }];
    const parts = fitPages([{ title: 'Offense', lines }], 4);
    expect(parts.map((page) => page.lines.length)).toEqual([3, 2]);
    for (const page of parts) expect(heading(page.lines[page.lines.length - 1])).toBe(false);
  });

  test('the open page stays open when gear splits or joins a page under it', () => {
    const lines = (n: number): PageLine[] => Array.from({ length: n }, (_, i) => ({ label: `l${i}`, value: '1' }));
    const long = fitPages([{ title: 'Offense', lines: lines(6) }, { title: 'Defense', lines: lines(2) }], 4);
    const short = fitPages([{ title: 'Offense', lines: lines(3) }, { title: 'Defense', lines: lines(2) }], 4);
    // Defense open as page 3 of the split pages; Offense joins: Defense is page 2 now.
    expect(keepPage(short, 3, pageShown(long, 3))).toBe(2);
    // Offense 2/2 open; Offense joins: Offense, its first.
    expect(keepPage(short, 2, pageShown(long, 2))).toBe(1);
    // Defense open as page 2; Offense splits: Defense is page 3.
    expect(keepPage(long, 2, pageShown(short, 2))).toBe(3);
    // D2's own page stays D2's own, and a page past the end goes back to it.
    expect(keepPage(long, 0, null)).toBe(0);
    expect(keepPage(short, 3, null)).toBe(0);
  });

  test('the character screen draws the fitted pages, its arrows named by them in the player’s language, a part in font6', () => {
    const hud = readFileSync(fileURLToPath(new URL('../src/game/d2hud.ts', import.meta.url)), 'utf8');
    expect(hud).toMatch(/const pages = fitPages\(view\.pages \?\? \[\], this\.statPageFits\(\)\)/);
    expect(hud).toContain('this.statsPage = keepPage(pages, this.statsPage, this.statsPageShown)');
    expect(hud).toContain('pageTitle(page, tr)');
    expect(hud).toContain('pageTitle(pages[page - 1], tr)');
    expect(hud).toContain("!page.part && (this.ui.fonts.font8");
  });
});
