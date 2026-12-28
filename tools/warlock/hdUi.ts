// HOR-4429. The Warlock's HD interface art at D2's sizes and in its palette: his skill icons, his three tree pages, his
// class items' pictures, and the two effect masks (his curse's eye, his binding's chain). The installed HD UI uses
// uncompressed SpA1 RGBA strips. Plain TypeScript (image.ts), synchronous, for the extraction's Warlock part.
import { parseTable } from '../casc/tables.ts';
import type { Palette } from '../lib.ts';
import { encodePng } from '../png.ts';
import { GRIMOIRES, GRIMOIRE_UNIQUES, WARLOCK_SET_ITEMS } from '../../src/game/classes/warlockItems.ts';
import { blank, contain, coverage, crop, grown, over, painted, resize, type Rgba } from './image.ts';

type Inv = { inv: { file: string; width: number; height: number }[] };
type Items = Record<'bases' | 'sets' | 'uniques', Record<string, Inv>>;

const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(at, true);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

export function warlockUI(
  read: (path: string) => Uint8Array,
  palette: Palette,
  files: Map<string, Uint8Array>,
  items: Items,
  missiles: Record<string, unknown>,
  frames: Uint8Array[],
) {
  function sprite(path: string, count = 1) {
    const b = read('hd/global/ui/' + path + '.sprite');
    const height = u32(b, 12);
    const width = u32(b, 8) / count;
    if (ascii(b, 0, 4) !== 'SpA1' || u32(b, 20) !== count || !Number.isInteger(width) || b.length !== 40 + width * height * count * 4 || u32(b, 36) !== 4)
      throw Error('Unsupported HD sprite ' + path);
    const strip: Rgba = { width: width * count, height, data: b.subarray(40) };
    return (frame = 0) => crop(strip, frame * width, 0, width, height);
  }
  // Match Act I colours after resizing. Keep the transparent index out of the nearest-colour search.
  const cache = new Map<number, number>();
  function put(key: string, width: number, height: number, rgba: Uint8Array) {
    const file = 'warlock/' + key + '.png';
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 100) {
        rgba.fill(0, i, i + 4);
        continue;
      }
      const r = rgba[i],
        g = rgba[i + 1],
        b = rgba[i + 2];
      const rgb = (r << 16) | (g << 8) | b;
      let index = cache.get(rgb);
      if (index === undefined) {
        let best = Infinity;
        for (let j = 1; j < palette.length; j++) {
          const [red, green, blue] = palette[j];
          const d = 3 * (red - r) ** 2 + 4 * (green - g) ** 2 + 2 * (blue - b) ** 2;
          if (d < best) {
            index = j;
            best = d;
          }
        }
        cache.set(rgb, index!);
      }
      rgba.set(palette[index!], i);
      rgba[i + 3] = 255;
    }
    files.set(file, encodePng(width, height, rgba));
    return { file, width, height };
  }
  // Match the source masks to D2S's overhead curse and binding flash. No HD particle simulation.
  for (const [id, texture, width, height, originY] of [
    ['warlockeye', 'eye', 32, 32, 96],
    ['warlockchain', 'warlock_chain01', 80, 10, 39],
  ] as const) {
    const alpha = resize(mask(read('hd/vfx/textures/graphic/t_fx_' + texture + '.texture')), width, height).data;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const v = alpha[i * 4];
      if (v > 18) rgba.set(id === 'warlockeye' ? [v, v * 0.38, v * 0.15, 255] : [v * 0.8, v * 0.55, v, 255], i * 4);
    }
    const { file } = put(id, width, height, rgba);
    missiles[id] = {
      file,
      directions: 1,
      framesPerDirection: 1,
      frameWidth: width,
      frameHeight: height,
      originX: width / 2,
      originY,
      fps: 1,
      blend: 'add',
      classes: ['warlock'],
      loopStart: 0,
      loopEnd: 0,
    };
  }
  const icons = sprite('spells/warlock/waskillicon', 60);
  const atlas = blank(480, 288);
  for (let i = 0; i < 60; i++) {
    const frame = resize(icons(i), 48, 48).data;
    for (let y = 0; y < 48; y++) atlas.data.set(frame.subarray(y * 192, (y + 1) * 192), ((Math.floor(i / 10) * 48 + y) * 480 + (i % 10) * 48) * 4);
  }
  put('icons', 480, 288, atlas.data);

  // Reuse the HD stone, socket and level well at native D2 HUD sizes. Scaling an entire
  // HD page distorts all three because D2's row and column spacing differ from D2R's.
  const layer = sprite('spells/skill_trees/waskilltree', 3)(0);
  const stone = sprite('spells/skill_trees/panel_skilltreebg')();
  const background = resize(crop(stone, 70, 130, 875, 1070), 221, 423);
  const socket = resize(crop(layer, 632, 125, 152, 152), 52, 52);
  const level = resize(crop(layer, 786, 214, 60, 62), 16, 18);
  // Use the full install tables for prerequisite links. The base tables omit Warlock.
  function rows(name: string) {
    const { columns, rows } = parseTable(read('global/excel/' + name + '.txt'));
    return rows.map((row) => Object.fromEntries(columns.map((key, i) => [key, row[i]])));
  }
  const descriptions = new Map(rows('skilldesc').map((row) => [row.skilldesc, row]));
  const slots = new Map(
    rows('skills')
      .filter((row) => row.charclass === 'war')
      .map((row) => {
        const desc = descriptions.get(row.skilldesc)!;
        // d2hud.ts TREE, measured at the centre of each 48px button.
        const x = 39 + 69 * (Number(desc.SkillColumn) - 1);
        const y = [38, 106, 174, 242, 311, 379][Number(desc.SkillRow) - 1];
        const parents = [row.reqskill1, row.reqskill2].filter(Boolean);
        return [row.skill, { x, y, page: Number(desc.SkillPage), parents }] as const;
      }),
  );
  const pages = [];
  for (const [page, frame] of frames.entries()) {
    const canvas: Rgba = { width: 320, height: 432, data: Uint8Array.from(frame) };
    const wells: [Rgba, number, number][] = [];
    const links: [number, number][][] = [];
    for (const at of slots.values()) {
      if (at.page !== page + 1) continue;
      wells.push([socket, at.x - 26, at.y - 26], [level, at.x + 25, at.y + 10]);
      for (const parent of at.parents) {
        const from = slots.get(parent)!;
        // Leave room for the rank well on the right of a descending diagonal.
        const x = from.x - (at.x > from.x ? 14 : 0);
        const dx = at.x - x,
          dy = at.y - from.y;
        const angle = Math.atan2(dy, dx);
        const end = Math.hypot(dx, dy) * (1 - 27 / Math.max(Math.abs(dx), Math.abs(dy)));
        // An arrow along +x, its head 10 long and 16 wide, turned to the link and moved to its start.
        const shape: [number, number][] = [[0, -3], [end - 10, -3], [end - 10, -8], [end, 0], [end - 10, 8], [end - 10, 3], [0, 3]];
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        links.push(shape.map(([px, py]) => [x + px * c - py * s, from.y + px * s + py * c]));
      }
    }
    // A light edge a pixel down and right, then the dark arrow with its darker stroke a pixel round it, as librsvg drew the SVG this was.
    const shape = coverage(320, 432, links);
    const lit = coverage(320, 432, links.map((poly) => poly.map(([px, py]): [number, number] => [px + 1, py + 1])));
    // Keep the original frame and right-hand selected tab. Move the close socket to
    // the unused bottom cell, matching TREE_CLOSE_X in d2hud.ts.
    const srcX = [15, 171, 15][page] - 2,
      dstX = [100, 15, 100][page] - 2;
    const close = crop(canvas, srcX, 383, 36, 36);
    over(canvas, background, 5, 4);
    over(canvas, painted(320, 432, lit, [0xad, 0xa4, 0x8c]), 0, 0, 0.58);
    over(canvas, painted(320, 432, grown(320, 432, shape, 1), [0x08, 0x07, 0x06]), 0, 0);
    over(canvas, painted(320, 432, shape, [0x19, 0x18, 0x15]), 0, 0);
    for (const [well, left, top] of wells) over(canvas, well, left, top);
    over(canvas, close, dstX, 383);
    const raw = canvas.data;
    // Fade the last few pixels of stone into the active tab's classic marble.
    const tabY = [330, 222, 116][page];
    for (let y = tabY; y < tabY + 92; y++)
      for (let x = 218; x < 226; x++) {
        const i = (y * 320 + x) * 4;
        for (let c = i; c < i + 3; c++) raw[c] = Math.round((raw[c] * (226 - x) + frame[c] * (x - 218)) / 8);
      }
    pages.push(put('tree-' + (page + 1), 320, 432, raw).file);
  }

  const assets = (kind: string) => Object.assign({}, ...JSON.parse(new TextDecoder().decode(read('hd/items/' + kind + '.json'))));
  const bases = assets('items'),
    uniques = assets('uniques'),
    sets = assets('sets');
  const pictures = new Map<string, Inv>();
  function picture(asset: string) {
    const known = pictures.get(asset);
    if (known) return known;
    const height = asset.startsWith('armor/') ? 84 : 56;
    const data = contain(sprite('items/armor/' + asset)(), 56, height).data;
    const entry = { inv: [put(asset.replaceAll('/', '-'), 56, height, data)] };
    pictures.set(asset, entry);
    return entry;
  }
  const key = (name: string) => name.toLowerCase().replaceAll("'", '').replaceAll(' ', '_');
  for (const g of GRIMOIRES) items.bases[g.name] = { ...items.bases.Buckler, ...picture(bases[g.code].asset) };
  for (const g of GRIMOIRE_UNIQUES) items.uniques[g.name] = picture(uniques[key(g.index ?? g.name)].normal);
  for (const g of WARLOCK_SET_ITEMS) items.sets[g.name] = picture(sets[key(g.name)].normal);
  return pages;
}

// The eye and binding chain are single-channel BC4 masks in the two HD particle effects.
function mask(b: Uint8Array): Rgba {
  const width = u32(b, 8),
    height = u32(b, 12);
  let p = 40 + u32(b, 40);
  if (b[4] !== 63 || width % 4 || height % 4 || p + (width * height) / 2 > b.length)
    throw Error('Unsupported Warlock effect mask');
  const raw = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 4)
    for (let x = 0; x < width; x += 4) {
      const a = b[p],
        z = b[p + 1],
        n = a > z ? 7 : 5;
      const values = [a, z];
      for (let i = 1; i < n; i++) values.push(Math.round(((n - i) * a + i * z) / n));
      if (n === 5) values.push(0, 255);
      let bits = u32(b, p + 2) + (b[p + 6] | (b[p + 7] << 8)) * 2 ** 32;
      for (let i = 0; i < 16; i++) {
        const v = values[bits & 7];
        raw.set([v, v, v, 255], ((y + (i >> 2)) * width + x + (i & 3)) * 4);
        bits = Math.floor(bits / 8);
      }
      p += 8;
    }
  return { width, height, data: raw };
}
