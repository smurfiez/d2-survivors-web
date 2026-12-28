// The leaderboard's book in the camp (HOR-2716): D2's Moldy Tome from the Town part, at its spot set by hand by the
// stash, named under the pointer and lit, in the way as a person is, the pad's interact and a click reaching it, and
// its talk opening the board (docs/reference/camp.md).
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import { floorDistance } from '../src/game/actPortal.ts';
import { arrivalSpot, BOARD, BOARD_ROOM, CAMP_ROLES, CAIN, closeWaysOut, decodeBlocked, heroSpots, NPC_ROOM, walkable, type CampGrid } from '../src/game/camp.ts';
import ko from '../src/game/lang/ko.json';
import type { World } from '../src/game/types.ts';

vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
const LIT = { lit: true };
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => LIT,
}));
const { CampView } = await import('../src/game/campView.ts');

const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));

describe('the book (campView.ts)', () => {
  const tome = new Texture({ source: Texture.WHITE.source, orig: new Rectangle(0, 0, 32, 54) });
  const look = { frames: [tome], anchorX: 0.5, anchorY: 52 / 54, fps: 0, glow: null };
  const size = 200;
  const map: CampGrid = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
  const art = (board: boolean) => ({
    manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [{}], pieces: [], blocked: '', objects: [], npcs: [], ...(board && { board: { sheet: 0 } }) },
    map,
    grid: map,
    looks: [look],
    npcs: new Map(),
    animals: new Map(),
    cain: null,
  });
  const lay = (board: boolean) => new CampView(art(board) as never, { layer: new Container() } as unknown as World);

  test('none in a Town part from before it', () => {
    const view = lay(false);
    expect(view.board).toBeNull();
    expect(view.spotAt(BOARD.x, BOARD.y - 30)).toBeNull();
    expect(view.spots().map((s) => s.id)).not.toContain('board');
  });

  test('at its spot: a click on its picture, the pad, in the way, named and lit under the pointer', () => {
    const view = lay(true);
    expect(view.board).toMatchObject({ x: BOARD.x, y: BOARD.y });
    expect(view.spotAt(BOARD.x, BOARD.y - 30)).toEqual({ id: 'board', x: BOARD.x, y: BOARD.y });
    expect(view.spotAt(BOARD.x + 100, BOARD.y)).toBeNull();
    expect(view.spots().map((s) => s.id)).toContain('board');
    expect(view.obstacles).toContainEqual({ x: BOARD.x, y: BOARD.y, room: BOARD_ROOM });
    view.update({ x: BOARD.x + 300, y: BOARD.y }, 0.016, { x: BOARD.x, y: BOARD.y - 30 });
    expect(view.board!.placed.sprite.filters).toEqual([LIT]);
    expect(view.board!.label.visible).toBe(true);
    view.update({ x: BOARD.x + 300, y: BOARD.y }, 0.016, null);
    expect(view.board!.placed.sprite.filters).toBeNull();
    expect(view.board!.label.visible).toBe(false);
  });

  test('its role and its name, with the Korean', () => {
    expect(CAMP_ROLES.board).toBe('board');
    expect((ko as Record<string, string>).Leaderboard).toBe('순위표');
    expect(game).toContain("if (role === 'board') return this.openLeaderboard();");
  });
});

const TOWN = 'public/d2/town.json';
describe.skipIf(!existsSync(TOWN))('its spot in the Rogue Encampment', () => {
  if (!existsSync(TOWN)) return;
  const town = JSON.parse(new TextDecoder().decode(readFileSync(TOWN)));
  const grid = closeWaysOut({ width: town.width, height: town.height, blocked: decodeBlocked(town.blocked) }, town.file);
  const people = [...(town.npcs as { x: number; y: number }[]), CAIN].map((n) => ({ x: n.x, y: n.y, room: NPC_ROOM }));
  const fire = town.objects.find((o: { kind: string }) => o.kind === 'bonfire');
  const waypoint = town.objects.find((o: { kind: string }) => o.kind === 'waypoint');
  const stash = town.objects.find((o: { kind: string }) => o.kind === 'stash');
  const away = (a: { x: number; y: number }) => floorDistance(BOARD.x - a.x, BOARD.y - a.y);

  test('on the floor, with room round it to walk up', () => {
    expect(walkable(grid, BOARD.x, BOARD.y, people)).toBe(true);
    const near = [0, 1, 2, 3].map((i) => ({ x: BOARD.x + [48, -48, 0, 0][i], y: BOARD.y + [0, 0, 24, -24][i] }));
    expect(near.filter((at) => walkable(grid, at.x, at.y, people)).length).toBeGreaterThanOrEqual(2);
  });

  test("in front of the tent east of the stash, clear of the heroes' ring, of where the hero comes in and of the camp's people", () => {
    // Off the middle of the camp, the owner's spot (24 Oct): no longer beside the stash chest.
    expect(away(stash)).toBeGreaterThan(6);
    const ring = heroSpots(grid, fire, 7, [...people, { x: BOARD.x, y: BOARD.y, room: BOARD_ROOM }]);
    expect(Math.min(...ring.map(away))).toBeGreaterThanOrEqual(3);
    expect(away(arrivalSpot(grid, waypoint))).toBeGreaterThanOrEqual(6);
    expect(Math.min(...people.map(away))).toBeGreaterThanOrEqual(3);
  });

  test("the Town part has the book's look", () => {
    // Last of its sheets but the graves of Hardcore's fallen (HOR-3538), which come after it.
    expect(town.board?.sheet).toBe(town.sheets.length - 1 - (town.graves?.length ?? 0));
  });
});
