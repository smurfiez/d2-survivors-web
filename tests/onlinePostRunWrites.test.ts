// The screens after an online run's end, and the Training Ground (HOR-7706): the run's world still stands (the
// character screen from Charsi's window after a death or a tier's clear), so `inRun` held, and a Horadric Codex read, a
// quest item used, the weapon sets swapped or a Skill Modifier option set was written on the copy as the run's own. No
// batch carries it there (the run is over, or the Training Ground has none), so the server never got it, and the next
// answered move's check loaded the server's save over the copy: the change undone, a Codex back in the bag. Offline, and
// while an online run is open, it's the run's as before. Game's own methods, on a stand-in for the rest of it.
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';

let here: Record<string, unknown> | null = null;
vi.mock('../src/game/online/page.ts', async (original) => ({ ...(await original<object>()), onlineHere: () => here }));

let Game: { prototype: object };

function stubPage() {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
}
beforeEach(stubPage);
beforeAll(async () => {
  stubPage();
  ({ Game } = (await import('../src/game/Game.ts')) as unknown as { Game: { prototype: object } });
});

const book = { id: 'bookaaaaaaaaaaaa', base: 'Book of Skill', type: 'quest', rarity: 'quest', name: 'Book of Skill', level: 1, mods: [], at: { x: 0, y: 0 } };

/** The character screen opened from Charsi's window after a run (state 'character', the run's world still up). */
function afterTheRun(online: { run: boolean } | null) {
  const game = Object.create(Game.prototype) as Record<string, any>;
  const act = vi.fn(() => ({ ok: true, done: { use: { kind: 'book' } } }));
  here = online ? { client: {}, sync: {} } : null;
  Object.assign(game, {
    kit: { id: 'sorceress' },
    save: { version: 18, gold: 0, heroes: {}, unlocked: {}, inventoryByClass: { sorceress: [{ ...book }] }, equippedByClass: {}, stashTabs: {} },
    world: { player: { cls: 'sorceress' } },
    camp: null,
    stateNow: 'character',
    characterReturn: 'town',
    onlineRun: online?.run ? { over: null } : null,
    act,
  });
  return { game, act };
}

test('online, after the run: a quest item is used through the camp’s save action', () => {
  const { game, act } = afterTheRun({ run: false });
  game.questUse('sorceress', game.save.inventoryByClass.sorceress[0], 1);
  expect(act).toHaveBeenCalledWith({ kind: 'useQuest', cls: 'sorceress', item: 'bookaaaaaaaaaaaa', choice: 1 });
  here = null;
});

test('online, while the run is open: the run’s own, as before', () => {
  const { game, act } = afterTheRun({ run: true });
  game.questUse('sorceress', game.save.inventoryByClass.sorceress[0], 1);
  expect(act).not.toHaveBeenCalled();
  here = null;
});

test('offline: the run’s own, as before', () => {
  const { game, act } = afterTheRun(null);
  game.questUse('sorceress', game.save.inventoryByClass.sorceress[0], 1);
  expect(act).not.toHaveBeenCalled();
});
