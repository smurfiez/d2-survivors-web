// HOR-2435: Tab in the camp moved the browser's focus ("the game just tabs out") and opened no automap. It's D2's
// town automap now, as in a run: the camp's walls outlined, as Tristram's are where the automap has no D2 cel.
// HOR-2726: those outlines alone looked "completely wrong". The camp's DS1 is the automap's preset room now, drawn with
// D2's own town cels (AutoMap.txt's "1 Town" rows), as Tristram's map is.
import { existsSync, readFileSync } from 'node:fs';
import { Container, Rectangle, Sprite, Texture } from 'pixi.js';
import { describe, expect, test, vi } from 'vitest';
import type { CampGrid } from '../src/game/camp.ts';
import type { World } from '../src/game/types.ts';

// A label draws its text on a canvas, which Node hasn't got; D2's light under the cursor is a filter, which needs a page.
vi.mock('../src/game/worldText.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/worldText.ts')>()),
  worldLabel: () => new Sprite(Texture.WHITE),
}));
vi.mock('../src/game/monsterBar.ts', async (actual) => ({
  ...(await actual<typeof import('../src/game/monsterBar.ts')>()),
  litFilter: () => ({}),
}));
const { CampView } = await import('../src/game/campView.ts');
const { AutomapArt } = await import('../src/game/automapD2.ts');
const { NEEDED, staleParts } = await import('../tools/extract-check.ts');

const source = (file: string) => new TextDecoder().decode(readFileSync(file));

describe("the camp's automap", () => {
  test('its wall pieces are the walls it draws; its floor, shadows and roofs are not', () => {
    const frame = new Texture({ source: Texture.WHITE.source, frame: new Rectangle(0, 0, 1, 1) });
    const look = { frames: [frame], anchorX: 0.5, anchorY: 1, fps: 0, glow: null };
    const size = 40;
    const map: CampGrid = { width: size, height: size, blocked: new Uint8Array(Math.ceil((size * 5) ** 2 / 8)) };
    const piece = (layer: string, x: number, y: number) => ({ sheet: 0, layer, x, y });
    const art = {
      manifest: { gap: 2, file: 'test.ds1', width: size, height: size, pages: [], sheets: [], blocked: '', objects: [], npcs: [], pieces: [piece('floor', 0, 0), piece('wall', 80, 40), piece('shadow', 0, 80), piece('roof', 160, 0), piece('wall', 240, 120)] },
      map,
      grid: map,
      looks: [look],
      npcs: new Map(),
      animals: new Map(),
      cain: null,
    };
    const view = new CampView(art as never, { layer: new Container() } as unknown as World);
    expect(view.landmarks()).toEqual([
      { x: 80, y: 40, block: 0, wall: true },
      { x: 240, y: 120, block: 0, wall: true },
    ]);
    // Its DS1 as the automap's room: cell (0, 0) centred on world (0, 0), tile (0, 0) (HOR-2726).
    expect(view.room).toEqual({ file: 'test.ds1', tx: 0, ty: 0, width: size, height: size });
  });

  test("it hands the automap its room, and the extraction gives the town's cels (HOR-2726)", () => {
    expect(source('src/game/Game.ts')).toContain('return { laidOut: 0, landmarks: () => view.landmarks(), rooms: () => [view.room] };');
    expect(NEEDED.some((n) => n.file === 'automap.json' && n.has({ rooms: { 'Act1/Town/TownE1.ds1': { level: '1 Town', cells: [] } } }))).toBe(true);
  });

  // An extraction older than HOR-2726's has no town map yet (extract-check names it): it waits for the extract.
  const extracted = existsSync('public/d2/automap.json') && existsSync('public/d2/town.json') && !staleParts('public/d2').some((s) => s.startsWith('automap.json'));
  test.skipIf(!extracted)("the camp's map has D2's town cels for its tiles", () => {
    const town = JSON.parse(source('public/d2/town.json')) as { file: string; width: number; height: number };
    const manifest = JSON.parse(source('public/d2/automap.json'));
    const art = new AutomapArt(manifest);
    expect(manifest.rooms[town.file]?.level).toBe('1 Town');
    let celled = 0;
    for (let cx = 0; cx < town.width; cx++) {
      for (let cy = 0; cy < town.height; cy++) {
        const cels = art.cels(cx, cy, null, { file: town.file, cx, cy });
        if (cels && cels.floors.length + cels.walls.length > 0) celled++;
      }
    }
    // Its walls, paths and buildings: a good share of its 57 × 41 cells (711 in 1.14d).
    expect(celled).toBeGreaterThan(500);
  });

  test("Tab opens it in the camp and keeps the browser's focus; it draws there, from the camp's walls", () => {
    const game = source('src/game/Game.ts');
    expect(game).toContain("else if (isKey(e, 'automap') && (this.inRun || this.state === 'camp')) {\n        e.preventDefault();");
    expect(game).toContain('scenery: this.camp ? this.campScenery(this.camp.view)');
    expect(game).toContain('this.inRun || !!this.camp,\n    );');
    // And the touch Automap button stands in the camp too.
    expect(source('src/style.css')).not.toContain('.in-camp #touch-automap');
  });
});
