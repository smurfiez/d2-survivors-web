// Tyrael for the Shattered Light (HOR-3194, src/game/tyrael.ts and wings.ts): monstats.txt tyrael3, the Tyrael who
// stands in the Worldstone Chamber after Baal (token TY), in his neutral mode (NU), the idle D2 draws him in. Part of
// the Units step (extract-units.ts), into npcs.json beside the smiths and Cain.
//
// His NU is three layers (TYNUHTH.cof): his body (TR) and his wings (LA, RA), the wings drawn as light (the COF's
// draw effect 3) behind him. D2 1.14 holds the wings as DCC but his body only as a DC6, TYTRLITNUHTH.DC6, which D2's
// loader takes where a component has no DCC: so the body is read as DC6 here, and the wings as DCC (each falling back
// to the other format, as D2's does). They're written apart, `NU` his body and `wings` the two wings together in
// colour (each pixel the layers' light added up), so the game draws the wings additively behind him, and on a hero
// who has earned them.
import { decodeDc6 } from '../src/d2/dc6.ts';
import { decodeDcc, unionBox, type Box } from '../src/d2/dcc.ts';
import { parseCof } from '../src/d2/cof.ts';
import { animFps, column, dc6Sheet, decodedOrSkip, drawEffect, layerEffects, readAnimData, writeSheet, type Context, type Palette, type Sheet, type SheetInfo } from './lib.ts';

/** monstats.txt's Tyrael after Baal, the Act V palette he stands in, and his wings' layers. */
export const TYRAEL = { id: 'tyrael3', palette: 'act5', mode: 'NU', wings: ['LA', 'RA'] } as const;

/** One layer of a mode, frames over one box per direction, whichever format the install holds it in. */
interface Layer {
  directions: number;
  framesPerDirection: number;
  /** [direction][frame] palette indices over `box`. */
  frames: Uint8Array[][];
  box: Box;
}

/** `folder\<comp>\<token><comp><variant><mode><weaponClass>`, read as DCC, else DC6 (D2's loader's order). */
function readLayer(ctx: Context, folder: string, file: string): Layer | null {
  for (const ext of ['dcc', 'dc6']) {
    const path = `${folder}\\${file}.${ext}`;
    const layer = decodedOrSkip(path, (): Layer | null => {
      const bytes = ctx.archives.read(path);
      if (!bytes) return null;
      if (ext === 'dc6') {
        const sheet = dc6Sheet(decodeDc6(bytes));
        return { directions: sheet.directions, framesPerDirection: sheet.framesPerDirection, frames: sheet.frames, box: sheet.box };
      }
      // A DCC's directions each have their box: put each frame over their union, as a DC6's are.
      const dcc = decodeDcc(bytes);
      const box = unionBox(dcc.directions.map((d) => d.box));
      const frames = dcc.directions.map((dir) =>
        dir.frames.map((frame) => {
          const out = new Uint8Array(box.width * box.height);
          for (let y = 0; y < dir.box.height; y++) {
            for (let x = 0; x < dir.box.width; x++) {
              const index = frame.pixels[x + y * dir.box.width];
              if (index) out[dir.box.left - box.left + x + (dir.box.top - box.top + y) * box.width] = index;
            }
          }
          return out;
        }),
      );
      return { directions: dcc.directions.length, framesPerDirection: dcc.framesPerDirection, frames, box };
    });
    if (layer) return layer;
  }
  return null;
}

/**
 * `layers` drawn into one sheet over their union box, each by its COF draw effect (`effects`, null for solid) in
 * `palette`'s colours: what's drawn last over what's under it.
 */
function layered(layers: { layer: Layer; effect: number | null }[], palette: Palette, casts: boolean): Sheet {
  const box = unionBox(layers.map((l) => l.layer.box));
  const { directions, framesPerDirection } = layers[0].layer;
  const frames: Uint8Array[][] = [];
  const rgba: Uint8Array[][] = [];
  for (let d = 0; d < directions; d++) {
    const row: Uint8Array[] = [];
    const colourRow: Uint8Array[] = [];
    for (let f = 0; f < framesPerDirection; f++) {
      const out = new Uint8Array(box.width * box.height);
      const colour = new Uint8Array(box.width * box.height * 4);
      for (const { layer, effect } of layers) {
        const pixels = layer.frames[d]?.[f];
        if (!pixels) continue;
        const lb = layer.box;
        for (let y = 0; y < lb.height; y++) {
          for (let x = 0; x < lb.width; x++) {
            const index = pixels[x + y * lb.width];
            if (!index) continue;
            const at = lb.left - box.left + x + (lb.top - box.top + y) * box.width;
            out[at] = index;
            drawEffect(colour, at * 4, palette[index], effect);
          }
        }
      }
      row.push(out);
      colourRow.push(colour);
    }
    frames.push(row);
    rgba.push(colourRow);
  }
  // A body casts its shadow from every pixel (no `shadow`); light casts none.
  return { directions, framesPerDirection, box, frames, rgba, ...(!casts && { shadow: null }) };
}

/**
 * The wings' frames a row of their sheet: one direction of 60 frames 379 px wide is 22,740 px in a row, past what a
 * WebP (16,383) or many a GPU's texture (4,096 on the smallest) holds, so they're laid in rows of this many, each row a
 * "direction" of the sheet (6 of 10: 3,790 × 888). The game reads them back in order (wings.ts).
 */
export const WINGS_ROW = 10;

/** A one-direction sheet's frames laid `perRow` to a row, each row a direction of the sheet. */
function inRows(sheet: Sheet, perRow: number): Sheet {
  const all = sheet.frames[0];
  const colour = sheet.rgba?.[0];
  const rows = Math.ceil(all.length / perRow);
  const blank = () => new Uint8Array(sheet.box.width * sheet.box.height);
  const cut = <T>(list: T[], fill: () => T) => Array.from({ length: rows }, (_, r) => Array.from({ length: perRow }, (_, c) => list[r * perRow + c] ?? fill()));
  return {
    ...sheet,
    directions: rows,
    framesPerDirection: perRow,
    frames: cut(all, blank),
    ...(colour && { rgba: cut(colour, () => new Uint8Array(sheet.box.width * sheet.box.height * 4)) }),
  };
}

/**
 * Tyrael's body and wings (TYRAEL) as npcs.json's `tyrael3`: `NU` his body, `wings` his wings, each at animdata.d2's
 * rate for his NU. Null without his COF or his body (an install without them: the game draws a stand-in).
 */
export function extractTyrael(ctx: Context, monstats: Record<string, string>[], monstats2: Record<string, string>[], animData: ReturnType<typeof readAnimData>): Record<string, SheetInfo> | null {
  const stats = monstats.find((r) => r.Id === TYRAEL.id);
  const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
  if (!stats || !looks) {
    console.warn(`skip ${TYRAEL.id}: not in monstats`);
    return null;
  }
  const token = stats.Code;
  const weaponClass = looks.BaseW || 'hth';
  const folder = `data\\global\\monsters\\${token}`;
  const cofPath = `${folder}\\COF\\${token}${TYRAEL.mode}${weaponClass}.cof`;
  const cof = decodedOrSkip(cofPath, () => {
    const data = ctx.archives.read(cofPath);
    return data && { cof: parseCof(data), effects: layerEffects(data) };
  });
  if (!cof) {
    console.warn(`skip ${TYRAEL.id}: no ${cofPath}`);
    return null;
  }
  const palette = ctx.palette(TYRAEL.palette);
  // monstats2.txt's variant column for each layer (TRv, Rav, Lav: its first), lit where it names none.
  const variant = (component: string) => {
    const first = column(looks, `${component}v`).replace(/"/g, '').split(',')[0];
    return first && first !== 'nil' ? first : 'lit';
  };
  const layers = new Map<string, Layer>();
  for (const { component, weaponClass: wc } of cof.cof.layers) {
    const layer = readLayer(ctx, `${folder}\\${component}`, `${token}${component}${variant(component)}${TYRAEL.mode}${wc}`);
    if (layer) layers.set(component, layer);
    else console.warn(`${TYRAEL.id}: no ${component} layer`);
  }
  const body = layers.get('TR');
  if (!body) return null;
  const record = animData.get(`${token}${TYRAEL.mode}${weaponClass}`.toUpperCase());
  const fps = animFps(record);
  const out: Record<string, SheetInfo> = {
    NU: { ...writeSheet(ctx.out, `sprites/npcs/${TYRAEL.id}-NU.png`, layered([{ layer: body, effect: null }], palette, true), palette), fps },
  };
  const wings = TYRAEL.wings.flatMap((c) => {
    const layer = layers.get(c);
    return layer ? [{ layer, effect: cof.effects.get(c) ?? 3 }] : [];
  });
  if (wings.length) out.wings = { ...writeSheet(ctx.out, `sprites/npcs/${TYRAEL.id}-wings.png`, inRows(layered(wings, palette, false), WINGS_ROW), palette), fps };
  return out;
}
