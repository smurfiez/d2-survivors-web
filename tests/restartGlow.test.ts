// HOR-2278: a hero restarted from level 99 wears D2's full-set glow for good (states.txt fullsetgeneric's overlay1,
// overlay.txt aura_fanatic), in the camp and in runs, and on her as she stands round the campfire unplayed (HOR-4646);
// a restart from any lower level earns nothing.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { GLOW_OVERLAY } from '../src/game/glow.ts';
import { bankHero, glowing, loadSave, readSaveCode, restartHero, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { freshTierHero } from '../src/game/terror.ts';

function hero(level: number): SavedRun {
  const h = freshTierHero('sorceress');
  return { ...h, run: { ...h.run, level, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}
const at = (level: number): Save => {
  const save = { ...loadSave('sorceress'), unlocked: { sorceress: 'hell' as const } };
  bankHero(save, hero(level));
  return save;
};

describe('the restart glow', () => {
  test('a restart from level 99 earns it; from 98, nothing', () => {
    const top = at(99);
    restartHero(top, 'sorceress');
    expect(glowing(top, 'sorceress')).toBe(true);
    const short = at(98);
    restartHero(short, 'sorceress');
    expect(glowing(short, 'sorceress')).toBe(false);
  });

  test('for good: through her next climb, its Baal, a lower restart, the save and its codes', async () => {
    const save = at(99);
    restartHero(save, 'sorceress');
    bankHero(save, hero(40));
    expect(glowing(save, 'sorceress')).toBe(true);
    restartHero(save, 'sorceress');
    expect(glowing(save, 'sorceress')).toBe(true);
    writeSave(save);
    expect(glowing(loadSave('sorceress'), 'sorceress')).toBe(true);
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && glowing(read.save, 'sorceress')).toBe(true);
    // A code saying a hero glows with anything but true is no code of the game's.
    const bad = await readSaveCode(await saveCode({ ...save, heroes: { sorceress: { glow: 'yes' } } } as unknown as Save));
    expect('error' in bad).toBe(true);
  });

  test("D2's own overlay, extracted with the shared overlays and drawn behind her each frame", () => {
    expect(GLOW_OVERLAY).toBe('aura_fanatic');
    expect(readFileSync('tools/extract-missiles.ts', 'utf8')).toContain("const OVERLAYS = ['light_cast_1', 'hit_holyfire', 'charge', 'aura_fanatic'];");
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('this.glow.overlay.update(on ? GLOW_OVERLAY : null, player.x, player.y, dt, true, GLOW_ALPHA, GLOW_SCALE);');
    expect(game).toContain('    this.renderGlow(player);');
    // Its art loads on its own the first time she glows: the camp loads no skill's art (found in the browser check).
    expect(game).toContain('if (on && !this.world.art.missiles[GLOW_OVERLAY]) this.loadGlow();');
  });

  test('round the campfire she glows by the same rule as in play, her own earned record, and no one else does', () => {
    // The played hero is the necromancer; the sorceress stands by the fire. Only a restart from 99 lights her.
    const top = at(99);
    restartHero(top, 'sorceress');
    expect(glowing(top, 'sorceress')).toBe(true);
    expect(glowing(top, 'necromancer')).toBe(false);
    const short = at(98);
    restartHero(short, 'sorceress');
    expect(glowing(short, 'sorceress')).toBe(false);
    const game = readFileSync('src/game/Game.ts', 'utf8');
    // The standing heroes take the glow from glowing() alone, as her hover's "Restarted at 99" does.
    expect(game).toContain('if (glowing(this.save, kit.id)) camp.glows.set(hero, new RidingOverlay(this.world, { fades: false }));');
    expect(game).toContain('glow.update(GLOW_OVERLAY, hero.x, hero.y, dt, true, GLOW_ALPHA, GLOW_SCALE);');
    expect(game).toContain('for (const glow of camp.glows.values()) glow.remove();');
  });
});
