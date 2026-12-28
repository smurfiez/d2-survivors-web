// Monsters and the Sorceress → public/d2/units.json + sprites/units/*.png; the acts' blacksmiths, Deckard Cain, Tyrael
// with his wings and the Dark Wanderer → npcs.json + sprites/npcs/*.png (HOR-489, HOR-1632, HOR-3194, HOR-3538); every
// monster look's timings → timings.json (HOR-1650)
import { animFps, column, composite, readAnimData, writeSheet, type AnimRecord, type Context, type SheetInfo } from './lib.ts';
import { parseCof } from '../src/d2/cof.ts';
import type { MonsterTimings } from '../src/game/timings.ts';
import { SMITHS } from '../src/game/smith.ts';
import { extractTyrael, TYRAEL } from './extract-tyrael.ts';

// Game enemy kind → monstats.txt Id. Modes: WL walk, DT death.
export const MONSTERS: Record<string, string> = {
  fallen: 'fallen1',
  quillRat: 'quillrat1',
  zombie: 'zombie1',
  skeleton: 'skeleton1',
  bloodHawk: 'foulcrow2',
  corruptRogue: 'corruptrogue1',
  goatman: 'goatman1',
  brute: 'brute1',
  andariel: 'andariel',
  duriel: 'duriel',
  mephisto: 'mephisto',
  diablo: 'diablo',
  baal: 'baalcrab',
};
const MONSTER_MODES = ['WL', 'DT'];

/**
 * Deckard Cain (HOR-1632): monstats.txt cain2, the Rogue Encampment's Cain (token DC), in his idle (NU) and his walk
 * (WL), for the camp and for his steps out of the gibbet to his portal. TownE1.ds1 doesn't place him, so he's drawn by
 * his monstats.txt Id, as the smiths are. Tristram's Cain, cain1, is the same look (token DC, his one layer TR in its
 * lit variant), so he isn't drawn twice.
 */
export const CAIN: TownNpc = { id: 'cain2', palette: 'act1', modes: ['NU', 'WL'] };
/**
 * The Dark Wanderer (HOR-3538), the switch between Softcore and Hardcore by the camp's bonfire: monstats.txt
 * darkwanderer (hcIdx 368, NameStr youngdiablo, token 1Z), the figure D2's act-break films show walking east, whom D2
 * never places in a level. His idle (NU) faces all 8 ways and his walk (WL) one only (monstats2.txt dNU 8, dWL 1), at
 * Act I's palette, drawn as Cain is.
 */
export const DARK_WANDERER: TownNpc = { id: 'darkwanderer', palette: 'act1', modes: ['NU', 'WL'] };

/** One of the people the camp places by hand, by monstats.txt Id, in the palette and modes it draws her in. */
interface TownNpc {
  id: string;
  palette: string;
  modes: string[];
}
const SORCERESS_MODES = ['RN', 'WL', 'NU', 'SC'];

export async function extractUnits(ctx: Context) {
  const palette = ctx.palette('act1');
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  const manifest: Record<string, Record<string, SheetInfo>> = {};

  for (const [kind, id] of Object.entries(MONSTERS)) {
    const stats = monstats.find((r) => r.Id === id);
    const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
    if (!stats || !looks) {
      console.warn(`skip ${kind}: ${id} not in monstats`);
      continue;
    }
    const token = stats.Code;
    // monstats2 lists the variants each layer can use; take the first real one.
    const variant = (component: string) => {
      if (column(looks, component) !== '1') return null;
      const first = column(looks, `${component}v`).replace(/"/g, '').split(',')[0];
      return first && first !== 'nil' ? first : null;
    };
    for (const mode of MONSTER_MODES) {
      const sheet = composite(ctx.archives, `data\\global\\monsters\\${token}`, token, mode, looks.BaseW, variant);
      if (sheet) (manifest[kind] ??= {})[mode] = writeSheet(ctx.out, `sprites/units/${kind}-${mode}.png`, sheet, palette);
    }
  }

  // The Sorceress in light armor, empty-handed.
  for (const mode of SORCERESS_MODES) {
    const sheet = composite(ctx.archives, 'data\\global\\chars\\SO', 'SO', mode, 'HTH', (c) => (c === 'SH' ? null : 'LIT'));
    if (sheet) (manifest.sorceress ??= {})[mode] = writeSheet(ctx.out, `sprites/units/sorceress-${mode}.png`, sheet, palette);
  }

  ctx.writeManifest('units', manifest);
  console.log('units:', Object.keys(manifest).length);
  extractSmiths(ctx);
  await extractTimings(ctx);
}

/** Fallbacks when a mode has no COF for the monster's base weapon class, as the Monsters part's (extract-monsters.ts). */
const WEAPON_CLASSES = ['HTH', '1HS', '1HT', '2HS', '2HT', 'BOW', 'XBW', 'STF', 'HT1', 'HT2'];

/**
 * Every monster look's timings (HOR-1650, src/game/timings.ts), read whole before a run starts so a monster's blows
 * and casts land on the same tick on every machine of a party, whatever art each has loaded: each mode the Monsters
 * part drew, its frames a direction (its COF's, as that part's sheet has them), its rate and its animdata.d2 events.
 * The looks and their modes come from that part's monsters.json, a super unique's monster from its catalog.
 */
export async function extractTimings(ctx: Context) {
  const index = await ctx.input<Record<string, Record<string, number>>>('monsters');
  const catalog = await ctx.input<{ superUniques: Record<string, { monster: string }> }>('monster-catalog');
  if (!index || !catalog) {
    console.warn('timings: no monsters.json or monster-catalog.json to read; extract the Monsters part first');
    return;
  }
  const monstats = new Map(ctx.readTable('data\\global\\excel\\monstats.txt').map((r) => [r.Id, r]));
  const monstats2 = new Map(ctx.readTable('data\\global\\excel\\monstats2.txt').map((r) => [r.Id, r]));
  const animData = readAnimData(ctx.archives);
  const looks: MonsterTimings['looks'] = {};
  for (const [look, modes] of Object.entries(index)) {
    const id = look.startsWith('su-') ? catalog.superUniques[look.slice(3)]?.monster : look;
    const stats = id ? monstats.get(id) : undefined;
    const shape = stats && monstats2.get(stats.MonStatsEx);
    if (!stats || !shape) continue;
    const token = stats.Code;
    for (const mode of Object.keys(modes)) {
      let cof: Uint8Array | null = null;
      let weaponClass = '';
      for (const candidate of new Set([shape.BaseW.toUpperCase(), ...WEAPON_CLASSES])) {
        cof = ctx.archives.read(`data\\global\\monsters\\${token}\\COF\\${token}${mode}${candidate}.cof`);
        weaponClass = candidate;
        if (cof) break;
      }
      if (!cof) continue;
      const record: AnimRecord | undefined = animData.get(`${token}${mode}${weaponClass}`.toUpperCase());
      const events = record && Object.keys(record.events).length ? { events: record.events } : {};
      (looks[look] ??= {})[mode] = { framesPerDirection: parseCof(cof).framesPerDirection, fps: animFps(record), ...events };
    }
  }
  ctx.writeManifest('timings', { version: 1, looks } satisfies MonsterTimings);
  console.log('timings:', Object.keys(looks).length, 'looks');
}

/**
 * The act's blacksmith who stands by its portal (HOR-489, src/game/smith.ts): Charsi, Fara, Hratli, Halbu and Larzuk,
 * each in D2's neutral mode (NU), the idle they stand in around town, in her act's palette and at its animdata.d2 rate.
 * Their monstats.txt rows (Id = the smith's id) name their token (CI, OF, HR, 20, XR) and monstats2.txt their layers.
 */
function extractSmiths(ctx: Context) {
  const monstats = ctx.readTable('data\\global\\excel\\monstats.txt');
  const monstats2 = ctx.readTable('data\\global\\excel\\monstats2.txt');
  const animData = readAnimData(ctx.archives);
  const manifest: Record<string, Record<string, SheetInfo>> = {};
  for (const [id, smith] of Object.entries(SMITHS)) {
    const stats = monstats.find((r) => r.Id === id);
    const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
    if (!stats || !looks) {
      console.warn(`skip ${id}: not in monstats`);
      continue;
    }
    const token = stats.Code;
    const variant = (component: string) => {
      if (column(looks, component) !== '1') return null;
      const first = column(looks, `${component}v`).replace(/"/g, '').split(',')[0];
      return first && first !== 'nil' ? first : null;
    };
    const sheet = composite(ctx.archives, `data\\global\\monsters\\${token}`, token, 'NU', looks.BaseW, variant);
    if (!sheet) {
      console.warn(`skip ${id}: no ${token} NU`);
      continue;
    }
    const info = writeSheet(ctx.out, `sprites/npcs/${id}-NU.png`, sheet, ctx.palette(`act${smith.act + 1}`));
    const record = animData.get(`${token}NU${looks.BaseW}`.toUpperCase());
    manifest[id] = { NU: { ...info, fps: animFps(record) } };
  }
  for (const npc of [CAIN, DARK_WANDERER]) {
    const modes = extractTownNpc(ctx, npc, monstats, monstats2, animData);
    if (modes) manifest[npc.id] = modes;
  }
  // Tyrael after Baal, and his wings (HOR-3194, the Shattered Light).
  const tyrael = extractTyrael(ctx, monstats, monstats2, animData);
  if (tyrael) manifest[TYRAEL.id] = tyrael;
  ctx.writeManifest('npcs', manifest);
  console.log('npcs:', Object.keys(manifest).length);
}

/**
 * One of the camp's people set by hand (Deckard Cain, the Dark Wanderer) in her modes, at her palette and animdata.d2's
 * rate; her walk with monstats.txt's Velocity (subtiles a second), as the camp's animals' (tools/extract-town.ts). Null
 * without her NU.
 */
function extractTownNpc(ctx: Context, npc: TownNpc, monstats: Record<string, string>[], monstats2: Record<string, string>[], animData: ReturnType<typeof readAnimData>) {
  const stats = monstats.find((r) => r.Id === npc.id);
  const looks = stats && monstats2.find((r) => r.Id === stats.MonStatsEx);
  if (!stats || !looks) {
    console.warn(`skip ${npc.id}: not in monstats`);
    return null;
  }
  const token = stats.Code;
  const variant = (component: string) => {
    if (column(looks, component) !== '1') return null;
    const first = column(looks, `${component}v`).replace(/"/g, '').split(',')[0];
    return first && first !== 'nil' ? first : null;
  };
  const modes: Record<string, SheetInfo> = {};
  for (const mode of npc.modes) {
    if (column(looks, `m${mode}`) !== '1') continue;
    const sheet = composite(ctx.archives, `data\\global\\monsters\\${token}`, token, mode, looks.BaseW, variant);
    if (!sheet) continue;
    const record = animData.get(`${token}${mode}${looks.BaseW}`.toUpperCase());
    const velocity = mode === 'WL' ? Number(stats.Velocity) || 0 : 0;
    modes[mode] = { ...writeSheet(ctx.out, `sprites/npcs/${npc.id}-${mode}.png`, sheet, ctx.palette(npc.palette)), fps: animFps(record), ...(velocity && { velocity }) };
  }
  if (!modes.NU) console.warn(`skip ${npc.id}: no ${token} NU`);
  return modes.NU ? modes : null;
}
