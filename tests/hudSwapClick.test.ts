// HOR-9423: in a run, the control panel's I / II (d2hud.ts HUD_TABS, HOR-8794) swaps on a click, exactly as W does.
// A player on Discord, playing with the mouse alone: make the weapon swap button clickable (+7).
// Until now the I / II there only showed the set worn. A touch screen never shows it (style.css, pointer: coarse): a
// phone swaps with its own I / II toggle (#touch-swap), as before. Both go through one press (Game.ts pressSwap): the same logged `swap` with nothing beside it, so an online run's
// replay swaps where the page did, and refused wherever W is (an item in her hand, the Esc menu, the ticket asked).
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import type { Command } from '../src/game/commands.ts';
import { rollBase, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { STASH_TABS } from '../src/game/itemGrid.ts';
import { activeSet } from '../src/game/weaponSwap.ts';
import { seedRandom } from './random.ts';

const spoken: [string, string][] = [];
vi.mock('../src/game/audio.ts', async (original) => ({
  ...(await original<typeof import('../src/game/audio.ts')>()),
  speak: (cls: string, moment: string) => void spoken.push([cls, moment]),
  itemSound: () => {},
}));

type Bare = Record<string, any> & { command: (call: string, ...args: unknown[]) => unknown; pressSwap: () => boolean };
let Game: { prototype: object };
const CLS = 'sorceress';
const source = (file: string) => readFileSync(file, 'utf8');

beforeAll(async () => {
  // Game.ts reads the desktop app's bridge off `window` as it loads.
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
});

function rolled(base: string, seed: number): Item {
  seedRandom(seed);
  return rollBase(base, 'magic', 30, 30, CLS);
}

/**
 * A bare Game in a run, standing `state`, its log kept: her Sorceress wears a wand (set I) with a staff in set II, and
 * `held` in her hand. The swap is Game's own (swapWeaponSet), her gear changed as the run's.
 */
function inRun(state: 'playing' | 'paused', held: Item | null = null, ticketAsked = false) {
  const save: Save = loadSave(CLS);
  save.equippedByClass[CLS] = { weapon: rolled('Wand', 1) };
  save.weaponSets = { [CLS]: { active: 1, weapon: rolled('Short Staff', 2) } };
  if (held) save.cursor = { item: held, cls: CLS, from: { grid: STASH_TABS[0], x: 0, y: 0 } };
  else delete save.cursor;
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  Object.assign(game, {
    stateNow: state,
    camp: null,
    world: { player: { cls: CLS } },
    kit: { id: CLS },
    save,
    trade: null,
    characterOf: null,
    swapping: false,
    ticketAsked,
    autoSwapState: { out: null },
    autoSwapping: false,
    onlineRun: null,
    input: { release: () => {} },
    cowTrip: { stop: () => {} },
    inputLog: { command: (c: Command) => void commands.push(c) },
    itemIndex: () => ({}),
    hud: { campPanelOpen: false, banner: () => {} },
    changeGear: (_cls: string, mutate: () => void) => mutate(),
    syncWeaponSet: () => {},
  });
  return { game, commands, save };
}

describe("the control panel's I / II in a run (HOR-9423)", () => {
  test('a click swaps her sets, logged as the same `swap` W logs, nothing beside it', () => {
    const w = inRun('playing');
    expect(w.game.command('swap')).toBe(true);
    const click = inRun('playing');
    expect(click.game.pressSwap()).toBe(true);
    expect(activeSet(click.save, CLS)).toBe(2);
    expect(click.save.equippedByClass[CLS]?.weapon?.base).toBe('Short Staff');
    expect(click.commands).toEqual(w.commands);
    expect(click.commands).toEqual([{ game: 'swap', args: [] }]);
    // A second click puts set I back on, as a second W does.
    expect(click.game.pressSwap()).toBe(true);
    expect(activeSet(click.save, CLS)).toBe(1);
  });

  test('refused with an item in her hand, as W is (HOR-8180): D2\'s "I can\'t", nothing swapped', () => {
    spoken.length = 0;
    const { game, save } = inRun('playing', rolled('Cap', 3));
    expect(game.pressSwap()).toBe(false);
    expect(activeSet(save, CLS)).toBe(1);
    expect(spoken).toEqual([[CLS, 'impossible']]);
  });

  test('on the Esc menu: no swap and nothing logged, as W (HOR-8144)', () => {
    const { game, commands, save } = inRun('paused');
    expect(game.pressSwap()).toBe(false);
    expect(activeSet(save, CLS)).toBe(1);
    expect(commands).toEqual([]);
  });

  test("while an online run's ticket is asked: no swap, as W (HOR-8532)", () => {
    const { game, save } = inRun('playing', null, true);
    expect(game.pressSwap()).toBe(false);
    expect(activeSet(save, CLS)).toBe(1);
  });

  test('W and the I / II press through the one door; the tab is pressed while held', () => {
    const game = source('src/game/Game.ts');
    expect(game).toContain('if (this.pressSwap() && this.state === \'playing\') this.wasdNote(e);');
    expect(game).toContain("this.hud.bindSwap(\n      () => void this.command('swap', true),\n      () => void this.pressSwap(),\n    );");
    expect(game).toMatch(/private pressSwap\(\): boolean \{\s*return this\.command\('swap'\) === true;/);
    expect(source('src/game/hud.ts')).toContain('this.d2.onHudSwap = press;');
    const d2 = source('src/game/d2hud.ts');
    expect(d2).toContain("this.hudTabs.addEventListener('click', () => this.onHudSwap?.());");
    expect(d2).toContain("this.hudTabs.addEventListener('pointerdown', () => this.hudTabs.classList.add('pressed'));");
    expect(source('src/style.css')).toContain('#ctrlpnl #hud-tabs.pressed {');
  });
});
