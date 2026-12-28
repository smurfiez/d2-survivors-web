// HOR-8700: the stash chest at a Siege act boss's fall (the owner, 27 Nov: "siege being so long and so much loot, we need
// a system to stash items somehow"; "sc only"). The camp's chest beside the blue portal in the Pit's smith's spot,
// Softcore's Sieges alone; a click, a tap or the pad's interact walks the hero up and opens the class's stash beside her
// inventory, the camp's chest's window over the run; what goes in is the stash's for good, through the same save
// actions (and online the same logged screen calls) as a smith's mid-run window.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { chestAtExits, chestWindow, CHEST_NAME, onChest } from '../src/game/stashChest.ts';
import { exitSpots, BLUE_NEAR, SMITH_CLEAR } from '../src/game/exitPortals.ts';
import { loadSave, stashTab } from '../src/game/meta.ts';
import { commit } from '../src/game/saveActions.ts';
import { SCREEN_CALLS } from '../src/game/commands.ts';
import { camp } from './saveActionPicks.ts';
import { CLS } from './saveScenarios.ts';

const game = readFileSync('src/game/Game.ts', 'utf8');

/** The body of Game's method `name`. */
function method(name: string) {
  const start = game.indexOf(`\n  private ${name}(`);
  expect(start, name).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe('where the chest stands (HOR-8700)', () => {
  test("a Softcore Siege's act boss lays it; a Hardcore Siege's, the Pit's and Tools of the Trade's don't", () => {
    expect(chestAtExits(true, false)).toBe(true);
    expect(chestAtExits(true, true)).toBe(false);
    // The Pit, Tools of the Trade, a campaign act: no Siege, no chest, in either mode.
    expect(chestAtExits(false, false)).toBe(false);
    expect(chestAtExits(false, true)).toBe(false);
  });

  test("the level's end asks for it by the run's Siege and the save's mode, in the smith's spot (which the Siege never fills)", () => {
    const open = method('openExits');
    expect(open).toContain('const smith = world.siege || world.craft ? null : this.portalSmith();');
    expect(open).toContain('const chest = chestAtExits(!!world.siege, hardcore());');
    expect(open).toContain('new ExitPortalsView(world, reds.labels, at, spot, !!smith || chest)');
    expect(open).toContain('clearing.chest = new StashChestView(world, spot.x, spot.y);');
    // Its name keeps the end's pile's names off it, as the portals' labels do (HOR-8682).
    expect(open).toContain('exits.keepClear(clearing.chest.label);');
  });

  test('beside the blue portal, clear of its label, as the Pit smith stands', () => {
    const view = { halfW: 640, halfH: 360 };
    const hero = { x: 1000, y: 1000 };
    const layout = exitSpots({ x: 990, y: 1100 }, hero, view, 3, true);
    expect(layout.smith).not.toBeNull();
    expect(layout.smith!.y).toBe(layout.blue.y);
    expect(Math.abs(layout.smith!.x - layout.blue.x)).toBe(layout.blueWidth / 2 + SMITH_CLEAR);
    expect(Math.abs(layout.blue.y - hero.y)).toBe(BLUE_NEAR);
    // Its click box stays off the blue label's span.
    const inner = layout.smith!.x > layout.blue.x ? layout.smith!.x - 29 : layout.smith!.x + 21;
    expect(Math.abs(inner - layout.blue.x)).toBeGreaterThan(layout.blueWidth / 2);
  });

  test('a click finds it by a fixed box round its feet, never its picture: a replay without the art hits the same', () => {
    expect(onChest(0, 0)).toBe(true);
    expect(onChest(0, -30)).toBe(true);
    expect(onChest(-25, 10)).toBe(true);
    expect(onChest(0, -60)).toBe(false);
    expect(onChest(40, 0)).toBe(false);
    expect(onChest(-40, 0)).toBe(false);
  });

  test('it goes with the exits: through a red portal, the blue one, the gate falling, a new run', () => {
    expect(method('leaveSmith')).toContain('this.clearing?.chest?.remove();');
    expect(method('siegeExit')).toContain('this.leaveSmith();');
  });
});

describe('opening it (HOR-8700)', () => {
  test('a call opens it as she comes up (a click, a tap, the pad), never a walk past it', () => {
    const tend = method('tendChest');
    expect(tend).toContain('chestWalkUp?.step(player.x - chest.x, player.y - chest.y, true)');
    expect(tend).toContain('!this.walkUpTrade');
    expect(method('clickSmith')).toContain('this.clearing?.chestWalkUp?.click(onChest(x - chest.x, y - chest.y), onLoot);');
    expect(method('padInteract')).toContain('this.clearing?.chestWalkUp?.padCalls(far(chest), far(gate))');
    expect(method('waitAtExits')).toContain('return this.tendSmith(dt) || this.tendChest();');
  });

  test("its window is the camp chest's, the stash alone beside the hero, over the run", () => {
    const scope = chestWindow();
    expect(scope.only).toBe('stash');
    expect(scope.keeper).toEqual({ name: CHEST_NAME, greeting: null, farewell: null });
    expect(CHEST_NAME).toBe('Stash');
    expect(scope.midRun).toBe(true);
    expect(scope.upgrades).toBe(false);
    expect('resurrects' in scope).toBe(false);
    expect('smith' in scope).toBe(false);
    // The camp's chest opens the same panel under the same name.
    expect(method('openCampTrade')).toContain("? { name: 'Stash', greeting: null, farewell: null }");
  });

  test("mid-run, as a smith's: the run's hero and HUD, the act's music, and nothing of Charsi's rolled", () => {
    expect(method('midRunWindow')).toContain('return !!scope?.smith || !!scope?.midRun;');
    expect(method('openTown')).toContain("!this.midRunWindow(scope) && !this.camp");
    expect(method('openTown')).toContain("if (!this.midRunWindow(scope)) playMusic('town');");
    const show = method('showTown');
    expect(show).toContain('view: this.characterView(this.midRunWindow(scope), cls,');
    expect(show).toContain("const stashOnly = !!scope.midRun && scope.only === 'stash';");
    expect(show).toContain('const shown = cls && !stashOnly &&');
    expect(show).toContain('const stock = cls && !rolling && !stashOnly ? stockFor(save, cls) : [];');
    expect(show).toContain('const offer = cls && !rolling && !stashOnly ? gambleFor(save, cls) : [];');
  });

  test('never in Hardcore, and only in a Siege, whatever calls it', () => {
    const open = method('openSiegeStash');
    expect(open).toContain('if (!world?.siege || hardcore()) return;');
    expect(open).toContain('...chestWindow(),');
  });

  test("its moves are the stash's save actions through the logged screen calls, as a smith's window's", () => {
    for (const call of ['toStash', 'fromStash', 'moveHeld', 'keepHeld', 'collectAll', 'pickUp', 'putDown']) expect(SCREEN_CALLS.gear).toContain(call);
    expect(game).toContain("actions: this.whileForgeIdle(this.gearActions(cls, refresh, !scope.only || scope.only === 'stash')),");
  });
});

describe('what goes in stays (HOR-8700)', () => {
  test('an item of her bag Ctrl-clicked in lands in the save\'s stash, off her bag', () => {
    const save = camp(loadSave(CLS), 7);
    const item = save.inventoryByClass[CLS]![0];
    const r = commit(save, { kind: 'toStash', cls: CLS, item: item.id, page: 'personal', seed: 1 });
    expect(r.ok).toBe(true);
    expect(stashTab(save, CLS, 'personal')).toContain(item);
    expect(save.stashTabs[CLS]).toContain(item);
    expect(save.inventoryByClass[CLS]).not.toContain(item);
  });
});
