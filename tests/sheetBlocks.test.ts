// Skill sheets on a GPU that takes 2048 px textures (HOR-1001: Fire Wall on a WebGL1 Firefox). Fire Wall's flames,
// groundfirebig.png, are 37 frames of 66 px, 2442 px across: past such a GPU's limit, a texture it leaves empty. Every
// sheet past the limit is cut into blocks of whole frames within it (sprites.ts sheetBlocks), and a frame past it alone
// is scaled down to fit (textureLimit.ts fitScale).
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { sheetBlocks, type SheetInfo } from '../src/game/sprites.ts';
import { fitScale } from '../src/game/textureLimit.ts';

const LIMIT = 2048;
const FIRE = { frameWidth: 66, frameHeight: 167, directions: 1, framesPerDirection: 37 };

/** Each block within `limit`, the sheet covered once by them, every frame in exactly one. */
function wellCut(info: typeof FIRE, limit = LIMIT) {
  const { cols, rows, blocks } = sheetBlocks(info, limit);
  const frames = new Set<string>();
  for (const b of blocks) {
    const big = b.width > limit || b.height > limit;
    // Only a block of one frame may be past the limit: a frame that alone is (fitScale scales it down).
    if (big) expect(b.width === info.frameWidth || b.height === info.frameHeight).toBe(true);
    if (big) expect(Math.max(b.width, b.height) * fitScale(b.width, b.height, limit)).toBeLessThanOrEqual(limit);
    for (let d = b.y / info.frameHeight; d < (b.y + b.height) / info.frameHeight; d++) {
      for (let f = b.x / info.frameWidth; f < (b.x + b.width) / info.frameWidth; f++) {
        const key = `${d},${f}`;
        expect(frames.has(key)).toBe(false);
        frames.add(key);
        // cutFrames finds a frame's block by these.
        expect([Math.floor(d / rows), Math.floor(f / cols)]).toEqual([b.row, b.col]);
      }
    }
  }
  expect(frames.size).toBe(info.directions * info.framesPerDirection);
}

describe('a sheet past the GPU’s limit (HOR-1001)', () => {
  test('Fire Wall’s flames come in two blocks within 2048', () => {
    const { blocks } = sheetBlocks(FIRE, LIMIT);
    expect(blocks.map((b) => [b.x, b.width, b.height])).toEqual([
      [0, 31 * 66, 167],
      [31 * 66, 6 * 66, 167],
    ]);
    wellCut(FIRE);
  });

  test('tall, wide, and a frame past the limit alone', () => {
    wellCut({ frameWidth: 120, frameHeight: 140, directions: 16, framesPerDirection: 20 });
    wellCut({ frameWidth: 2600, frameHeight: 300, directions: 2, framesPerDirection: 3 });
    wellCut({ frameWidth: 66, frameHeight: 167, directions: 1, framesPerDirection: 37 }, 1024);
  });
});

// The extraction's own sheets, where a checkout has them: every skill's and summon's, and the monsters' missiles.
const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const read = (file: string) => (existsSync(D2 + file) ? JSON.parse(readFileSync(D2 + file, 'utf8')) : null);
const missiles = read('missiles.json') as Record<string, SheetInfo> | null;
const classes = read('classes.json') as Record<string, Record<string, SheetInfo>> | null;

describe.skipIf(!missiles || !classes)('every skill sheet (public/d2)', () => {
  const sheets: [string, SheetInfo][] = [
    ...Object.entries(missiles ?? {}).map(([name, info]) => [`missiles ${name}`, info] as [string, SheetInfo]),
    ...Object.entries(classes ?? {}).flatMap(([unit, modes]) => Object.entries(modes).map(([mode, info]) => [`classes ${unit} ${mode}`, info] as [string, SheetInfo])),
  ].filter(([, info]) => info && typeof info.frameWidth === 'number');

  test('cuts within a 2048 GPU, Fire Wall’s and Blaze’s among them', () => {
    const past = sheets.filter(([, i]) => i.frameWidth * i.framesPerDirection > LIMIT || i.frameHeight * i.directions > LIMIT);
    expect(past.map(([name]) => name)).toEqual(expect.arrayContaining(['missiles firewall', 'missiles blaze']));
    for (const [name, info] of past) {
      try {
        wellCut(info);
      } catch (error) {
        throw new Error(`${name}: ${(error as Error).message}`);
      }
    }
  });
});
