// HOR-2206: Magic Find bought at Charsi's in the camp didn't show on the camp's character screen. Her store puts a rank
// on a run's hero alone, past Baal (Game.ts applyBoughtRank), and the camp's screen shows the hero the camp made as it
// was laid, so the screen kept her old Magic Find (and Gold Find, Damage Reduced, Replenish Life...) until the next
// run, which had it all along. The camp's hero now catches up on what was bought as her screen opens (catchUpRanks).
// Game's own methods, on a stand-in for the rest of it (as questRefusals.test.ts).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import '../src/game/skills.ts';
import { buyRank, loadSave, type Save } from '../src/game/meta.ts';
import type { Player } from '../src/game/types.ts';

type Stand = { save: Save; ranksMadeWith: WeakMap<Player, unknown>; makePlayer: (sprite: unknown, cls: string) => Player; catchUpRanks: (p: Player) => void };

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

function stand(save: Save): Stand {
  const game = Object.create(Game.prototype) as Stand;
  Object.assign(game, { save, ranksMadeWith: new WeakMap() });
  return game;
}

describe("the camp's character screen shows what was just bought at Charsi's (HOR-2206)", () => {
  test('Magic Find and the rest, as the next run will have them, and never twice', () => {
    const save = loadSave('amazon');
    save.gold = 1_000_000;
    save.ranks = { magicFind: 2, replenish: 1 };
    const game = stand(save);
    const camp = game.makePlayer({}, 'amazon');
    const before = camp.magicFind;
    expect(buyRank(save, 'magicFind')).toBe(true);
    expect(buyRank(save, 'replenish')).toBe(true);
    // Unchanged until her screen opens, as the store left her.
    expect(camp.magicFind).toBe(before);
    game.catchUpRanks(camp);
    const next = game.makePlayer({}, 'amazon');
    expect(camp.magicFind).toBeGreaterThan(before);
    expect(camp.magicFind).toBe(next.magicFind);
    expect(camp.regen).toBeCloseTo(next.regen, 9);
    // Opened again: nothing more.
    game.catchUpRanks(camp);
    expect(camp.magicFind).toBe(next.magicFind);
  });

  test('only on the camp\'s hero, as her screen opens: a run\'s hero has her purchases from the store', () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const start = game.indexOf('\n  private characterView(');
    const view = game.slice(start, game.indexOf('\n  }\n', start));
    expect(view).toContain('if (live && !inRun) this.catchUpRanks(this.world.player);');
  });
});
