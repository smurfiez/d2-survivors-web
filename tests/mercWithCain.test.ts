// The mercenaries with Cain's quests, end to end (HOR-2113): the left panels
// replacing each other (Q, O, C), his way round Tristram's walls, and Kashya's price by the level he fights at next.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { subtileAt, subtileCentre, type CampGrid } from '../src/game/camp.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { resurrectPrice } from '../src/game/hire.ts';
import { bringMerc, updateMerc } from '../src/game/merc.ts';
import { nextMercLevel, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { MapWalls } from '../src/game/tristramMap.ts';
import type { World } from '../src/game/types.ts';
import { castWorld } from './castWorld.ts';

const read = (path: string) => new TextDecoder().decode(readFileSync(path));

describe("D2's left panels replace each other", () => {
  const game = read('src/game/Game.ts');
  const hud = read('src/game/hud.ts');
  /** The body of Game.ts's method `name`. */
  const method = (name: string) => {
    const start = game.indexOf(`\n  private ${name}(`);
    expect(start, name).toBeGreaterThan(0);
    return game.slice(start, game.indexOf('\n  }\n', start));
  };

  test('O over the Quest Log shuts it: his panel opens in its place', () => {
    const open = method('openMerc');
    expect(open.indexOf('this.hud.closeQuestLog();')).toBeGreaterThan(open.indexOf('if (!merc || !view || !gear || !info) return;'));
    expect(open.indexOf('this.hud.closeQuestLog();')).toBeLessThan(open.indexOf("this.state = 'character';"));
  });

  test('Q over his panel or the character screen shuts it, then opens the log; O over the character screen, his panel', () => {
    const quests = method('toggleQuestLog');
    expect(quests.indexOf('this.shutLeft();')).toBeGreaterThan(0);
    expect(quests.indexOf('this.shutLeft();')).toBeLessThan(quests.indexOf('this.openQuestLog();'));
    const merc = method('toggleMerc');
    expect(merc).toContain('if (this.mercOf(this.kit.id)) this.shutLeft();');
    // The screen shut is one over a run or the camp: not the town card's, nor a trade window's.
    const shut = method('shutLeft');
    expect(shut).toContain("if (this.state !== 'character' || this.trade || (!this.mercOpen && this.characterReturn === 'town')) return;");
    expect(shut).toContain('this.hud.closeCharacter();');
  });

  test("C and I over his panel go on to the character screen: it shuts and the game's own C opens hers", () => {
    const show = hud.slice(hud.indexOf('  showCharacter(view: CharacterView'));
    const keys = show.slice(show.indexOf('this.open(this.character, (e) => {'));
    const own = keys.slice(0, keys.indexOf("if (e.code !== 'Escape' && !charKey"));
    expect(own).toContain("const charKey = isKey(e, 'character') || isKey(e, 'inventory');");
    expect(own).toMatch(/if \(merc && charKey\) \{\s*close\(\);\s*return;\s*\}/);
    // A leaderboard run's merc (HOR-2716) goes back to her on O and C first: his panel there is hers to swap.
    expect(own.indexOf('merc?.back')).toBeLessThan(own.indexOf('if (merc && charKey)'));
  });
});

/** A grid `size` cells square, blocked where `wall(sx, sy)` says (tristramMap.test.ts's). */
function grid(size: number, wall: (sx: number, sy: number) => boolean): CampGrid {
  const w = size * 5;
  const blocked = new Uint8Array(Math.ceil((w * w) / 8));
  for (let sy = 0; sy < w; sy++) for (let sx = 0; sx < w; sx++) if (wall(sx, sy)) blocked[(sy * w + sx) >> 3] |= 1 << ((sy * w + sx) & 7);
  return { width: size, height: size, blocked };
}

describe("his way round Tristram's walls", () => {
  // A wall across the map at sx = 50, its doorway at sy 41-43; she stands past it, he starts on the near side.
  const wall = (sx: number, sy: number) => sx === 50 && (sy < 41 || sy > 43);
  const DT = 1 / 60;

  /** Him following her from behind the wall for `seconds`: the subtiles he stood on, and where he ended. */
  function follow(walls: MapWalls | undefined, seconds: number) {
    const hero = newPlayer('sorceress', {} as HeroView);
    hero.level = 30;
    // Near the doorway's rows: a way round the wall that took him off her screen would warp him to her (HOR-8323).
    Object.assign(hero, subtileCentre(60, 36));
    const world: World = castWorld('sorceress', [], hero);
    if (walls) world.walls = walls;
    const merc = bringMerc(world, { type: 'rogue', name: 0, onDeath: () => {} })!;
    // In at her side on his first frame, then sent behind the wall.
    updateMerc(world, DT);
    Object.assign(merc.player, subtileCentre(40, 36));
    const stood: { sx: number; sy: number }[] = [];
    for (let t = 0; t < seconds; t += DT) {
      updateMerc(world, DT);
      world.time += DT;
      stood.push(subtileAt(merc.player.x, merc.player.y));
    }
    return { stood, at: merc.player, hero };
  }

  test('he comes to her through the doorway, never into the wall, and stands by her', () => {
    const walls = new MapWalls(grid(20, wall), { x: 0, y: 0 }, subtileCentre(20, 20));
    const { stood, at, hero } = follow(walls, 12);
    const crossing = stood.filter((s) => s.sx === 50);
    expect(crossing.length).toBeGreaterThan(0);
    for (const s of crossing) expect(s.sy >= 41 && s.sy <= 43, `crossed at sy ${s.sy}`).toBe(true);
    expect(stood.some((s) => wall(s.sx, s.sy))).toBe(false);
    expect(Math.hypot(at.x - hero.x, at.y - hero.y)).toBeLessThan(150);
  });

  test('where there are no walls (the fields) he still runs straight at his place', () => {
    const { stood } = follow(undefined, 3);
    const crossing = stood.filter((s) => s.sx === 50);
    expect(crossing.length).toBeGreaterThan(0);
    for (const s of crossing) expect(Math.abs(s.sy - 36)).toBeLessThanOrEqual(3);
  });
});

describe("Kashya's price for him between runs", () => {
  const run = (level: number, difficulty: SavedRun['difficulty'] = 'normal') => ({ cls: 'sorceress', difficulty, act: 2, run: { level } }) as unknown as SavedRun;
  const save = (o: Partial<Save>) => ({ ranks: {}, ...o }) as Save;

  test("the level he'd fight at: the class's one hero's as she stands, never a retired copy's run (HOR-2245, HOR-2240)", () => {
    const s = save({ heroes: { sorceress: { kept: run(95, 'hell') } }, retired: { sorceress: [{ run: run(12), reached: {}, why: 'migration', playOut: true }] } });
    expect(nextMercLevel(s, 'sorceress', 'rogue')).toBe(95);
    // D2's 7.5 × L², at a tenth: 5,000 from level 82, not the level-12 copy's 110.
    expect(resurrectPrice(nextMercLevel(s, 'sorceress', 'rogue'))).toBe(5000);
    // Her run under way is her as she stands.
    const t = save({ heroes: { sorceress: { kept: run(48), run: run(66, 'nightmare') } } });
    expect(nextMercLevel(t, 'sorceress', 'rogue')).toBe(66);
  });

  test("with no run, her bank's; with neither, a new hero's 1, from his type's hire level", () => {
    expect(nextMercLevel(save({ heroes: { sorceress: { kept: run(60, 'nightmare') } } }), 'sorceress', 'rogue')).toBe(60);
    expect(nextMercLevel(save({}), 'sorceress', 'rogue')).toBe(3);
    expect(nextMercLevel(save({}), 'sorceress', 'barbarian')).toBe(28);
  });

  test('the camp prices and shows him by it', () => {
    const game = read('src/game/Game.ts');
    expect(game).toContain('return nextMercLevel(this.save, this.kit.id, type);');
  });
});
