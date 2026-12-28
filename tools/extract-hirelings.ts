// The mercenaries (HOR-179, docs/design/2026-10-21-mercenaries.md §8): everything of D2's four hirelings in one part,
// so the desktop app and the website extract only it again. The JSON contract is src/game/hirelingArt.ts.
//   public/d2/hirelings.json                          HirelingsManifest
//   public/d2/hirelings/<look>.json                   a look's modes as PackedSheets
//   public/d2/hirelings/<look>-<mode>[-<page>].png    their atlas pages, packed as the monsters' are
//   public/d2/hirelings/portraits/<type>.png, lifebar.png, npcinv.png
//   public/d2/hirelings/sounds/...                    the hit and death sounds
// A merc's look is a monstats.txt unit in the one set of components hireling.txt picks (D2 never dresses him in what he
// wears), so a look is a monster's: no gear layers.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMPONENTS } from '../src/d2/cof.ts';
import { decodeDc6, type Dc6 } from '../src/d2/dc6.ts';
import type { PackedSheet } from '../src/game/catalog.ts';
import type {
  HirelingLook,
  HirelingMode,
  HirelingRow,
  HirelingSkill,
  HirelingSlot,
  HirelingSound,
  HirelingsManifest,
  PetTypeArt,
  D2HirelingType,
  HirelingTypeInfo,
  Rect,
} from '../src/game/hirelingArt.ts';
import { eachPixel, loadAnimation, paintIndices, shiftedPalette, trimmedBounds, type Look } from './extract-monsters.ts';
import { writeSoundGroup } from './extract-town.ts';
import { frameImage, tiles, type Image } from './extract-ui.ts';
import { animFps, decodedOrSkip, drawEffect, packedFrameList, packFrames, readAnimData, skillId, writePng, type AnimRecord, type Context, type Palette } from './lib.ts';
import { writeIndexedPngFile, writePngFile } from './png-workers.ts';
import { readStrings } from './tbl.ts';

type Row = Record<string, string>;

/** The folder under public/d2 the part writes, all of it its own. */
const FOLDER = 'hirelings';
/** The modes a merc plays (HirelingMode): his walk and flinch stay out (§8). */
const MODES: HirelingMode[] = ['NU', 'RN', 'A1', 'A2', 'SC', 'DT'];

/** Each type: hireling.txt's Hireling, its act, its looks (monstats Id, the default first) and its portrait's DC6. */
const TYPES: Record<D2HirelingType, { name: string; hireling: string; act: number; looks: string[]; portrait: string }> = {
  rogue: { name: 'Rogue Scout', hireling: 'Rogue Scout', act: 1, looks: ['roguehire'], portrait: 'rogueicon.DC6' },
  desert: { name: 'Desert Mercenary', hireling: 'Desert Mercenary', act: 2, looks: ['act2hire'], portrait: 'act2hireableicon.dc6' },
  ironWolf: { name: 'Iron Wolf', hireling: 'Eastern Sorceror', act: 3, looks: ['act3hire'], portrait: 'act3hireableicon.dc6' },
  // act5hire1 fights with a sword in each hand, act5hire2 with one two-handed; hireling.txt's rows all name the second.
  barbarian: { name: 'Barbarian', hireling: 'Barbarian', act: 5, looks: ['act5hire2', 'act5hire1'], portrait: 'barbhirable_icon.dc6' },
};

/**
 * Components a look draws in other than hireling.txt's picks say: the Barbarian's picks are all 0, which would give his
 * first listed weapon, an axe, where D2 shows the Act V hirelings with swords (D2R 2.4's Frenzy Barbarian's two).
 */
const LOOK_OVERRIDES: Record<string, Record<string, string>> = {
  act5hire1: { RH: 'lsd', LH: 'lsd' },
  act5hire2: { RH: 'bsd' },
};

/** inventory.txt's Hireling2 places the panel for an 800×600 screen with its corner here. */
export const PANEL_ORIGIN = { x: 80, y: 60 };
/** HirelingSlot → inventory.txt's column prefix. */
const SLOT_COLUMNS: Record<HirelingSlot, string> = { head: 'head', torso: 'torso', rightArm: 'rArm', leftArm: 'lArm' };

/** hireling.txt's Lord of Destruction rows; Version 0 are the classic game's. */
const EXPANSION = '100';

/**
 * D2R's hireling.txt is patch 2.4's, in another shape (the four resistances apart, no component picks or weapon types)
 * and with other numbers. Its sub-types from 30 on are its own (2.4's Nightmare and Hell Desert Mercenaries and
 * Barbarians). The rest goes back to 1.14's here rather than in tools/casc/tables.ts, which every part runs: a change
 * there would have every player extract everything again.
 */
const D2R_FIRST_OWN_ID = 30;
/** What 1.14's rows carry that D2R's dropped, the same in each of a type's rows: by hireling.txt Hireling. */
const D2R_DROPPED: Record<string, Row> = {
  'Rogue Scout': { Head: '2', Torso: '1', Weapon: '2', Shield: '0', WType1: 'bow', WType2: '' },
  'Desert Mercenary': { Head: '2', Torso: '2', Weapon: '2', Shield: '0', WType1: 'pole', WType2: 'spea' },
  'Eastern Sorceror': { Head: '2', Torso: '2', Weapon: '2', Shield: '1', WType1: 'swor', WType2: 'shie' },
  Barbarian: { Head: '0', Torso: '0', Weapon: '0', Shield: '0', WType1: 'swor', WType2: '' },
};
/** D2R's SubType names for 1.14's: the Desert Mercenaries by their auras, the Barbarians as two-handed. */
const D2R_SUBTYPES: Record<string, string> = {
  'Prayer-Normal': 'Comb-Normal',
  'Defiance-Normal': 'Def-Normal',
  'BlessedAim-Normal': 'Off-Normal',
  'Thorns-Nightmare': 'Comb-Nightmare',
  'HolyFreeze-Nightmare': 'Def-Nightmare',
  'Might-Nightmare': 'Off-Nightmare',
  '2hs-Normal': '1hs-Normal',
  '2hs-Nightmare': '1hs-Nightmare',
  '2hs-Hell': '1hs-Hell',
};
/**
 * 1.14's values (by Id/Level) where D2R 2.4 changed them. The Normal rows' are the ones the game's stats come from
 * (design §3.3, "1.14's numbers stand"). Nightmare's and Hell's the game doesn't read, but hirelings.json carries them,
 * and the data hash with it (src/game/dataHash.ts): left 2.4's, a D2R install's extraction hashed otherwise than 1.14's,
 * and the server had no simulation to play its runs online (HOR-7941). D2R's Skill3-6 are 2.4's, so they go, but for
 * the cold Iron Wolves' Ice Blast (KEEPS_SKILL3), which 1.14 has at another Chance.
 */
const D2R_PINS: Record<string, Row> = {
  '0/36': { Gold: '100', 'Exp/Lvl': '100' },
  '0/67': { Gold: '100', 'Exp/Lvl': '100', 'Def/Lvl': '22' },
  '1/36': { Gold: '150', 'Exp/Lvl': '105' },
  '1/67': { Gold: '150', 'Exp/Lvl': '105', 'Def/Lvl': '22' },
  '6/43': { Gold: '350' },
  '6/75': { Gold: '350' },
  '7/43': { Gold: '350' },
  '7/75': { Gold: '350' },
  '8/43': { Gold: '350' },
  '8/75': { Gold: '350' },
  '15/15': { 'HP/Lvl': '9', Defense: '80', 'Def/Lvl': '5', Skill1: 'Inferno', Chance1: '60', Chance2: '30', Resist: '25', 'Resist/Lvl': '7' },
  '15/49': { Gold: '1000', 'Exp/Lvl': '110', HP: '466', 'HP/Lvl': '18', Defense: '250', 'Def/Lvl': '13', Skill1: 'Inferno', Chance1: '60', Chance2: '30', Resist: '85' },
  '15/79': { Gold: '1000', 'Exp/Lvl': '110', HP: '1006', 'HP/Lvl': '27', Defense: '640', Skill1: 'Inferno', Chance1: '60', Chance2: '30', Resist: '138', 'Resist/Lvl': '6' },
  '16/15': { 'HP/Lvl': '9', Defense: '80', 'Def/Lvl': '5', Skill2: 'Frozen Armor', Resist: '25', 'Resist/Lvl': '7', Chance3: '240' },
  '16/49': { Gold: '1500', 'Exp/Lvl': '120', HP: '466', 'HP/Lvl': '18', Defense: '250', 'Def/Lvl': '13', LvlPerLvl1: '5', Skill2: 'Frozen Armor', LvlPerLvl2: '10', Resist: '85', Chance3: '240' },
  '16/79': {
    Gold: '1500', 'Exp/Lvl': '120', HP: '1006', 'HP/Lvl': '27', Defense: '640', Level1: '12', LvlPerLvl1: '5', Skill2: 'Frozen Armor', Level2: '23', LvlPerLvl2: '10',
    Resist: '138', 'Resist/Lvl': '4', Chance3: '240',
  },
  '17/15': { 'HP/Lvl': '9', Defense: '80', 'Def/Lvl': '5', LvlPerLvl1: '5', Chance2: '30', Resist: '25', 'Resist/Lvl': '7' },
  '17/49': { Gold: '1000', 'Exp/Lvl': '110', HP: '466', 'HP/Lvl': '18', Defense: '250', 'Def/Lvl': '13', Level1: '10', LvlPerLvl1: '5', Chance2: '30', ChancePerLvl2: '0', Resist: '85' },
  '17/79': { Gold: '1000', 'Exp/Lvl': '110', HP: '1006', 'HP/Lvl': '27', Defense: '640', Level1: '15', LvlPerLvl1: '5', Chance2: '30', Resist: '138', 'Resist/Lvl': '4' },
  ...Object.fromEntries(
    ['24', '25'].flatMap((id) => [
      [`${id}/28`, { HP: '288', 'HP/Lvl': '18', Defense: '180', 'Def/Lvl': '10', Mode1: '5', Level1: '4', Mode2: '5', Level2: '3' }],
      [`${id}/58`, { Gold: '9000', 'Exp/Lvl': '120', HP: '828', 'HP/Lvl': '27', Defense: '480', 'Def/Lvl': '35', Mode1: '5', Level1: '14', Mode2: '5', Level2: '11' }],
      [`${id}/80`, { Gold: '9000', 'Exp/Lvl': '120', HP: '1422', Defense: '1250', 'Def/Lvl': '50', Mode1: '5', Level1: '21', LvlPerLvl1: '0', Mode2: '5', Level2: '17', LvlPerLvl2: '0' }],
    ]),
  ),
  // Nightmare's and Hell's (HOR-7941).
  '2/36': { HP: '308', Defense: '251', Str: '74', Dex: '106', AR: '365', 'Dmg-Min': '8', 'Dmg-Max': '10', Resist: '63', Level1: '11', Chance2: '69', Level2: '11' },
  '2/67': {
    Gold: '6000', 'Exp/Lvl': '110', HP: '866', Defense: '716', 'Def/Lvl': '22', Str: '113', Dex: '168', AR: '1109', 'Dmg-Min': '24', 'Dmg-Max': '26',
    Resist: '118', Level1: '21', Chance2: '69', Level2: '21',
  },
  '3/36': { HP: '308', Defense: '251', Str: '74', Dex: '106', AR: '365', 'Dmg-Min': '8', 'Dmg-Max': '10', Resist: '63', Level1: '11', Chance2: '69', Level2: '11' },
  '3/67': {
    Gold: '7500', 'Exp/Lvl': '115', HP: '866', Defense: '716', 'Def/Lvl': '22', Str: '113', Dex: '168', AR: '1109', 'Dmg-Min': '24', 'Dmg-Max': '26',
    Resist: '118', Level1: '21', Chance2: '69', Level2: '21',
  },
  '4/67': { HP: '779', Defense: '644', 'Def/Lvl': '22', Str: '110', Dex: '163', AR: '998', 'Dmg-Min': '23', 'Dmg-Max': '25', Resist: '115', Level1: '20', Chance2: '69', Level2: '20' },
  '5/67': { HP: '779', Defense: '644', 'Def/Lvl': '22', Str: '110', Dex: '163', AR: '998', 'Dmg-Min': '23', 'Dmg-Max': '25', Resist: '115', Level1: '20', Chance2: '69', Level2: '20' },
  '9/43': { HP: '567', Defense: '377', Str: '113', Dex: '87', AR: '385', 'Dmg-Min': '22', 'Dmg-Max': '29', Resist: '83', Chance1: '120', Level2: '5' },
  '9/75': { Gold: '7900', HP: '1367', Defense: '985', Str: '169', Dex: '135', AR: '1153', 'Dmg-Min': '46', 'Dmg-Max': '53', Resist: '139', Chance1: '152', Level2: '15', LvlPerLvl2: '0' },
  '10/43': { HP: '567', Defense: '377', Str: '113', Dex: '87', AR: '385', 'Dmg-Min': '22', 'Dmg-Max': '29', Resist: '83', Chance1: '120' },
  '10/75': { Gold: '7900', HP: '1367', Defense: '985', Str: '169', Dex: '135', AR: '1153', 'Dmg-Min': '46', 'Dmg-Max': '53', Resist: '139', Chance1: '152' },
  '11/43': { HP: '567', Defense: '377', Str: '113', Dex: '87', AR: '385', 'Dmg-Min': '22', 'Dmg-Max': '29', Resist: '83', Chance1: '120' },
  '11/75': { Gold: '7900', HP: '1367', Defense: '985', Str: '169', Dex: '135', AR: '1153', 'Dmg-Min': '46', 'Dmg-Max': '53', Resist: '139', Chance1: '152' },
  '12/75': { HP: '1230', Defense: '887', Str: '165', Dex: '131', AR: '1038', 'Dmg-Min': '44', 'Dmg-Max': '51', Resist: '136', Chance1: '104', Level1: '22', Level2: '16' },
  '13/75': { HP: '1230', Defense: '887', Str: '165', Dex: '131', AR: '1038', 'Dmg-Min': '44', 'Dmg-Max': '51', Resist: '136', Chance1: '104', Level1: '22', Level2: '16' },
  '14/75': { HP: '1230', Defense: '887', Str: '165', Dex: '131', AR: '1038', 'Dmg-Min': '44', 'Dmg-Max': '51', Resist: '136', Chance1: '104', Level1: '22', Level2: '16' },
  '18/49': {
    Gold: '9500', HP: '419', 'HP/Lvl': '18', Defense: '225', 'Def/Lvl': '13', Str: '88', Dex: '70', AR: '381', 'Dmg-Min': '16', 'Dmg-Max': '22',
    Resist: '82', Skill1: 'Inferno', Chance1: '60', Level1: '16', Chance2: '30', Level2: '14',
  },
  '18/79': {
    Gold: '9500', 'Exp/Lvl': '120', HP: '959', 'HP/Lvl': '27', Defense: '615', Str: '126', Dex: '100', AR: '1101', 'Dmg-Min': '31', 'Dmg-Max': '37',
    Resist: '135', 'Resist/Lvl': '4', Skill1: 'Inferno', Chance1: '60', Level1: '26', Chance2: '30', Level2: '24',
  },
  '19/49': {
    HP: '419', 'HP/Lvl': '18', Defense: '225', 'Def/Lvl': '13', Str: '88', Dex: '70', AR: '381', 'Dmg-Min': '16', 'Dmg-Max': '22', Resist: '82',
    Level1: '6', LvlPerLvl1: '5', Skill2: 'Frozen Armor', Level2: '12', LvlPerLvl2: '10', Chance3: '240', Level3: '16',
  },
  '19/79': {
    Gold: '12000', 'Exp/Lvl': '130', HP: '959', 'HP/Lvl': '27', Defense: '615', Str: '126', Dex: '100', AR: '1101', 'Dmg-Min': '31', 'Dmg-Max': '37',
    Resist: '135', 'Resist/Lvl': '4', Level1: '11', LvlPerLvl1: '5', Skill2: 'Frozen Armor', Level2: '22', LvlPerLvl2: '10', Chance3: '240',
    Level3: '26',
  },
  '20/49': {
    HP: '419', 'HP/Lvl': '18', Defense: '225', 'Def/Lvl': '13', Str: '88', Dex: '70', AR: '381', 'Dmg-Min': '16', 'Dmg-Max': '22', Resist: '82',
    Level1: '9', LvlPerLvl1: '5', Chance2: '30', ChancePerLvl2: '0', Level2: '13',
  },
  '20/79': {
    Gold: '10000', 'Exp/Lvl': '120', HP: '959', 'HP/Lvl': '27', Defense: '615', Str: '126', Dex: '100', AR: '1101', 'Dmg-Min': '31', 'Dmg-Max': '37',
    Resist: '135', 'Resist/Lvl': '4', Level1: '14', LvlPerLvl1: '5', Chance2: '30', Level2: '23',
  },
  '21/79': {
    HP: '863', 'HP/Lvl': '27', Defense: '554', Str: '122', Dex: '96', AR: '991', 'Dmg-Min': '29', 'Dmg-Max': '35', Resist: '132', 'Resist/Lvl': '4',
    Skill1: 'Inferno', Chance1: '60', Level1: '25', Chance2: '30', Level2: '23',
  },
  '22/79': {
    HP: '863', 'HP/Lvl': '27', Defense: '554', Str: '122', Dex: '96', AR: '991', 'Dmg-Min': '29', 'Dmg-Max': '35', Resist: '132', 'Resist/Lvl': '4',
    Level1: '10', LvlPerLvl1: '5', Skill2: 'Frozen Armor', Level2: '21', LvlPerLvl2: '10', Chance3: '240', Level3: '25',
  },
  '23/79': {
    HP: '863', 'HP/Lvl': '27', Defense: '554', Str: '122', Dex: '96', AR: '991', 'Dmg-Min': '29', 'Dmg-Max': '36', Resist: '132', 'Resist/Lvl': '4',
    Level1: '13', LvlPerLvl1: '5', Chance2: '30', Level2: '22',
  },
  '26/58': {
    HP: '745', 'HP/Lvl': '27', Defense: '432', 'Def/Lvl': '35', Str: '155', Dex: '96', AR: '675', 'Dmg-Min': '37', 'Dmg-Max': '41', Resist: '106',
    Mode1: '5', Level1: '13', Mode2: '5', Level2: '10',
  },
  '26/80': {
    Gold: '18000', 'Exp/Lvl': '130', HP: '1339', Defense: '1202', 'Def/Lvl': '50', Str: '197', Dex: '124', AR: '1445', 'Dmg-Min': '59',
    'Dmg-Max': '63', Resist: '145', Mode1: '5', Level1: '20', LvlPerLvl1: '0', Mode2: '5', Level2: '16', LvlPerLvl2: '0',
  },
  '27/58': {
    HP: '745', 'HP/Lvl': '27', Defense: '432', 'Def/Lvl': '35', Str: '155', Dex: '96', AR: '675', 'Dmg-Min': '37', 'Dmg-Max': '41', Resist: '106',
    Mode1: '5', Level1: '13', Mode2: '5', Level2: '10',
  },
  '27/80': {
    Gold: '18000', 'Exp/Lvl': '130', HP: '1339', Defense: '1202', 'Def/Lvl': '50', Str: '197', Dex: '124', AR: '1445', 'Dmg-Min': '59',
    'Dmg-Max': '63', Resist: '145', Mode1: '5', Level1: '20', LvlPerLvl1: '0', Mode2: '5', Level2: '16', LvlPerLvl2: '0',
  },
  '28/80': {
    HP: '1205', Defense: '1082', 'Def/Lvl': '50', Str: '194', Dex: '119', AR: '1301', 'Dmg-Min': '57', 'Dmg-Max': '61', Resist: '142', Mode1: '5',
    Chance1: '70', Level1: '19', LvlPerLvl1: '0', Mode2: '5', Chance2: '70', Level2: '15', LvlPerLvl2: '0',
  },
  '29/80': {
    HP: '1205', Defense: '1082', 'Def/Lvl': '50', Str: '194', Dex: '119', AR: '1301', 'Dmg-Min': '57', 'Dmg-Max': '61', Resist: '142', Mode1: '5',
    Chance1: '70', Level1: '19', LvlPerLvl1: '0', Mode2: '5', Chance2: '70', Level2: '15', LvlPerLvl2: '0',
  },
};
/** The cold Iron Wolves' Skill3 (Ids 16, 19 and 22: Normal, Nightmare and Hell), 1.14's only rows with a third skill. */
const KEEPS_SKILL3 = new Set(['16', '19', '22']);

export function extractHirelings(ctx: Context) {
  const started = performance.now();
  rmSync(join(ctx.out, FOLDER), { recursive: true, force: true });
  mkdirSync(join(ctx.out, FOLDER, 'portraits'), { recursive: true });
  mkdirSync(join(ctx.out, FOLDER, 'pets'), { recursive: true });
  const table = (name: string) => ctx.readTable(`data\\global\\excel\\${name}.txt`);
  const monstats = new Map(table('monstats').map((r) => [r.Id, r]));
  const monstats2 = new Map(table('monstats2').map((r) => [r.Id, r]));
  const lookByClass = new Map([...monstats.values()].map((r) => [r.hcIdx, r.Id]));
  const rows = parseHirelingRows(asExpansionRows(table('hireling')), (hcIdx) => lookByClass.get(hcIdx) ?? '');
  const strings = readStrings(ctx.archives);
  const palette = ctx.palette('act1');
  const animData = readAnimData(ctx.archives);
  const dc6 = (path: string): Dc6 | null => {
    // One that doesn't decode is left out, as one the install lacks (HOR-2747).
    return decodedOrSkip(path, () => {
      const data = ctx.archives.read(path);
      return data ? decodeDc6(data) : null;
    });
  };
  const save = (file: string, image: Image) => {
    writePng(join(ctx.out, FOLDER, file), image.width, image.height, image.rgba);
    return `${FOLDER}/${file}`;
  };

  // The looks, each in its type's picks (its first row's: they're the same in every row of a type).
  const looks: Record<string, HirelingLook> = {};
  for (const type of Object.values(TYPES)) {
    const first = rows.find((row) => row.hireling === type.hireling);
    for (const id of type.looks) {
      const stats = monstats.get(id);
      const shape = stats && monstats2.get(stats.MonStatsEx);
      if (!stats || !shape) {
        console.warn(`hirelings: no ${id} in monstats`);
        continue;
      }
      const picks = first ? { HD: first.head, TR: first.torso, weapon: first.weapon, SH: first.shield } : {};
      const components = lookComponents(shape, picks, LOOK_OVERRIDES[id]);
      const listed = componentLists(shape);
      const look: Look = {
        key: id,
        token: stats.Code,
        weaponClass: shape.BaseW.toUpperCase(),
        // The pick first; the rest of what monstats2 lists only if its DCC is missing.
        variants: Object.fromEntries(Object.entries(components).map(([c, v]) => [c, [v, ...listed[c].filter((other) => other !== v)]])),
        modes: MODES.filter((mode) => shape[`m${mode}`] === '1'),
        transLvl: Number(stats.TransLvl) || 0,
        utrans: 0,
      };
      const palshift = ctx.archives.read(`data\\global\\monsters\\${look.token}\\COF\\palshift.dat`);
      const { sheets, bytes } = renderLook(ctx, look, shiftedPalette(palette, palshift, look.transLvl), animData);
      const file = `${FOLDER}/${id}.json`;
      writeFileSync(join(ctx.out, file), JSON.stringify(sheets));
      looks[id] = {
        id,
        token: look.token,
        weaponClass: look.weaponClass,
        components,
        sheets: file,
        bytes,
        velocity: Number(stats.Velocity) || 0,
        run: Number(stats.Run) || 0,
      };
    }
  }

  // Their hit and death sounds, by monsounds.txt Id: the Barbarian's are the guard's (monstats MonSound act2hire).
  const monsounds = new Map(table('monsounds').map((r) => [r.Id, r]));
  const soundRows = table('sounds');
  const soundAt = new Map(soundRows.map((row, i) => [row.Sound, i]));
  const sounds: Record<string, HirelingSound> = {};
  const soundOf = (set: string, event: 'hit' | 'death', name: string | undefined) => {
    const key = `${set}.${event}`;
    if (!name) return undefined;
    if (!sounds[key]) {
      const sound = writeSoundGroup(ctx, soundRows, soundAt.get(name), `${FOLDER}/sounds`);
      if (!sound) return undefined;
      sounds[key] = sound;
    }
    return key;
  };

  const types = {} as Record<D2HirelingType, HirelingTypeInfo>;
  for (const [type, info] of Object.entries(TYPES) as [D2HirelingType, (typeof TYPES)[D2HirelingType]][]) {
    const own = rows.filter((row) => row.hireling === info.hireling);
    const set = monstats.get(info.looks[0])?.MonSound ?? '';
    const sound = monsounds.get(set);
    const portrait = dc6(`data\\global\\ui\\HIREABLES\\${info.portrait}`);
    const names = own.length ? nameKeys(own[0].nameFirst, own[0].nameLast).flatMap((key) => strings.get(key) ?? []) : [];
    types[type] = {
      name: info.name,
      hireling: info.hireling,
      act: info.act,
      looks: info.looks.filter((id) => looks[id]),
      portrait: portrait ? save(`portraits/${type}.png`, frameImage(portrait.frames[0][0], palette)) : '',
      sounds: { hit: soundOf(set, 'hit', sound?.HitSound), death: soundOf(set, 'death', sound?.DeathSound) },
      hitDelay: Number(sound?.HitDelay) || 0,
      deathDelay: Number(sound?.DeaDelay) || 0,
      names,
      rows: own,
    };
  }

  // The life bar under a party portrait: partybar.dc6's narrow frame (its other, 255 wide, is the party screen's).
  const partyBar = dc6('data\\global\\ui\\MENU\\partybar.dc6');
  const bar = partyBar?.frames[0].find((frame) => frame.width === 46) ?? partyBar?.frames[0].at(-1);
  const npcInv = dc6('data\\global\\ui\\PANEL\\NpcInv.dc6');
  const panel = npcInv && npcInv.frames[0].length >= 4 ? tiles(npcInv.frames[0].slice(0, 4), palette) : null;
  const inventory = table('inventory').find((r) => r.class === 'Hireling2');

  // The summons' portraits beside his (HOR-3187), as D2's Hireables.cpp draws them: pettype.txt's rows with an icon in
  // ui\HIREABLES (baseicon), and the ones a monster class of the type takes instead (mclass1-4 and micon1-4: the blood,
  // iron and fire golems' against the clay's), by its monstats Id. icontype 2 counts the many; drawhp gives a life bar.
  const icon = (name: string) => {
    const art = name ? dc6(`data\\global\\ui\\HIREABLES\\${name}.dc6`) : null;
    return art ? save(`pets/${name.toLowerCase()}.png`, frameImage(art.frames[0][0], palette)) : '';
  };
  const pets: Record<string, PetTypeArt> = {};
  for (const [at, row] of table('pettype').entries()) {
    const type = row['pet type'];
    const idx = petIdx(row, at);
    // 7 is the hireling's own, drawn as his portrait.
    if (!type || idx === '7') continue;
    const base = icon(row.baseicon ?? '');
    if (!base) continue;
    const byClass: Record<string, string> = {};
    for (const n of [1, 2, 3, 4]) {
      const id = lookByClass.get(row[`mclass${n}`] ?? '');
      const file = id ? icon(row[`micon${n}`] ?? '') : '';
      if (id && file) byClass[id] = file;
    }
    pets[type] = { order: Number(idx) || 0, icon: base, counted: row.icontype === '2', life: row.drawhp === '1', ...(Object.keys(byClass).length > 0 && { byClass }) };
  }

  const manifest: HirelingsManifest = {
    types,
    looks,
    sounds,
    pets,
    lifeBar: bar ? save('lifebar.png', frameImage(bar, palette)) : '',
    panel: panel ? { file: save('npcinv.png', panel), width: panel.width, height: panel.height } : { file: '', width: 0, height: 0 },
    slots: inventory ? hirelingSlots(inventory) : ({} as Record<HirelingSlot, Rect>),
  };
  ctx.writeManifest('hirelings', manifest);
  const decoded = Object.values(looks).map((look) => `${look.id} ${(Object.values(look.bytes).reduce((n, b) => n + b, 0) / 1e6).toFixed(1)} MB`);
  console.log(
    `hirelings: ${Object.keys(looks).length} looks (${decoded.join(', ')} decoded), ${rows.length} rows, ` +
      `${Object.values(types).reduce((n, t) => n + t.names.length, 0)} names, ${Object.keys(sounds).length} sounds in ${((performance.now() - started) / 1000).toFixed(1)} s`,
  );
}

/**
 * hireling.txt's Lord of Destruction rows in 1.14's shape. A D2R install's (patch 2.4's, D2R_FIRST_OWN_ID) lose the
 * sub-types 2.4 added, take its fire resistance as the one Resist (2.4 keeps all four the same) and the columns it
 * dropped (D2R_DROPPED), 1.14's sub-type names (D2R_SUBTYPES), and 1.14's numbers (D2R_PINS).
 */
export function asExpansionRows(rows: Row[]): Row[] {
  const expansion = rows.filter((row) => row.Version === EXPANSION);
  if (!expansion.length || 'Resist' in expansion[0] || !('ResistFire' in expansion[0])) return expansion;
  return expansion
    .filter((row) => Number(row.Id) < D2R_FIRST_OWN_ID)
    .map((d2r) => {
      const subType = d2r.SubType ?? d2r['*SubType'] ?? '';
      const row: Row = { ...d2r, SubType: D2R_SUBTYPES[subType] ?? subType, Resist: d2r.ResistFire, 'Resist/Lvl': d2r['ResistFire/Lvl'], ...D2R_DROPPED[d2r.Hireling] };
      for (const i of [3, 4, 5, 6]) {
        if (i === 3 && KEEPS_SKILL3.has(row.Id)) continue;
        for (const column of ['Skill', 'Mode', 'Chance', 'ChancePerLvl', 'Level', 'LvlPerLvl']) row[`${column}${i}`] = '';
      }
      return { ...row, ...D2R_PINS[`${row.Id}/${row.Level}`] };
    });
}

/**
 * A pettype.txt row's idx: 1.14's column, its place in the table, which D2R's table keeps with no idx column (HOR-7941:
 * read as idx alone, a D2R install drew its summons in no order, the hireling as one of them).
 */
export const petIdx = (row: Row, at: number) => row.idx ?? String(at);

/** hireling.txt's rows (asExpansionRows) as the contract has them; `lookOf` turns its Class (monstats hcIdx) into a monstats Id. */
export function parseHirelingRows(rows: Row[], lookOf: (hcIdx: string) => string): HirelingRow[] {
  return rows.map((row) => {
    const num = (column: string) => Number(row[column]) || 0;
    const skills: HirelingSkill[] = [];
    for (let i = 1; i <= 6; i++) {
      const skill = row[`Skill${i}`];
      if (!skill) continue;
      skills.push({
        skill,
        id: skillId(skill),
        mode: num(`Mode${i}`),
        chance: num(`Chance${i}`),
        chancePerLevel: num(`ChancePerLvl${i}`),
        level: num(`Level${i}`),
        levelThirtySecondsPerLevel: num(`LvlPerLvl${i}`),
      });
    }
    return {
      hireling: row.Hireling,
      subType: row.SubType ?? '',
      id: num('Id'),
      look: lookOf(row.Class),
      act: num('Act'),
      difficulty: num('Difficulty'),
      level: num('Level'),
      gold: num('Gold'),
      expPerLevel: num('Exp/Lvl'),
      hp: num('HP'),
      hpPerLevel: num('HP/Lvl'),
      defense: num('Defense'),
      defensePerLevel: num('Def/Lvl'),
      str: num('Str'),
      strEighthsPerLevel: num('Str/Lvl'),
      dex: num('Dex'),
      dexEighthsPerLevel: num('Dex/Lvl'),
      ar: num('AR'),
      arPerLevel: num('AR/Lvl'),
      dmgMin: num('Dmg-Min'),
      dmgMax: num('Dmg-Max'),
      dmgEighthsPerLevel: num('Dmg/Lvl'),
      resist: num('Resist'),
      resistQuartersPerLevel: num('Resist/Lvl'),
      weaponTypes: [row.WType1, row.WType2].filter(Boolean),
      defaultChance: num('DefaultChance'),
      skills,
      head: num('Head'),
      torso: num('Torso'),
      weapon: num('Weapon'),
      shield: num('Shield'),
      nameFirst: row.NameFirst,
      nameLast: row.NameLast,
    };
  });
}

/** Each component a monstats2 row draws (its flag set) and the variants it lists (HDv "lit,med"). */
function componentLists(shape: Row): Record<string, string[]> {
  const lists: Record<string, string[]> = {};
  for (const component of COMPONENTS) {
    // The arms' variant columns are spelled Rav and Lav.
    const column = Object.keys(shape).find((c) => c.toUpperCase() === `${component}V`);
    const listed = (column ? shape[column] : '').replace(/"/g, '').split(',').filter((v) => v && v !== 'nil');
    if (shape[component] === '1' && listed.length) lists[component] = [...new Set(listed)];
  }
  return lists;
}

/**
 * The variant each component of a look draws: hireling.txt's Head (HD), Torso (TR), Weapon (RH or LH, the hand that
 * holds one) and Shield (SH) count from 1 in monstats2's list, so the Rogue's Weapon 2 of "sbw,lbw" is her long bow; 0
 * or none is the first, and past the end the last. Every other component draws its first. `overrides` go over them.
 */
export function lookComponents(shape: Row, picks: { HD?: number; TR?: number; weapon?: number; SH?: number }, overrides: Record<string, string> = {}) {
  const components: Record<string, string> = {};
  for (const [component, listed] of Object.entries(componentLists(shape))) {
    const pick = component === 'RH' || component === 'LH' ? picks.weapon : picks[component as 'HD' | 'TR' | 'SH'];
    components[component] = listed[Math.min(Math.max((pick ?? 0) - 1, 0), listed.length - 1)];
  }
  for (const [component, variant] of Object.entries(overrides)) if (components[component]) components[component] = variant;
  return components;
}

/** inventory.txt's Hireling2 rectangles (screen pixels at 800×600) relative to the panel's corner (PANEL_ORIGIN). */
export function hirelingSlots(row: Row): Record<HirelingSlot, Rect> {
  const n = (column: string) => Number(row[column]);
  return Object.fromEntries(
    Object.entries(SLOT_COLUMNS).map(([slot, prefix]) => [
      slot,
      { x: n(`${prefix}Left`) - PANEL_ORIGIN.x, y: n(`${prefix}Top`) - PANEL_ORIGIN.y, width: n(`${prefix}Width`), height: n(`${prefix}Height`) },
    ]),
  ) as Record<HirelingSlot, Rect>;
}

/** The string keys from NameFirst to NameLast: merc01 … merc41, merca201 … merca221, MercX101 … MercX167. */
export function nameKeys(first: string, last: string): string[] {
  const [, prefix, from] = /^(.*?)(\d+)$/.exec(first) ?? [];
  const [, lastPrefix, to] = /^(.*?)(\d+)$/.exec(last) ?? [];
  if (prefix === undefined || prefix !== lastPrefix) return [first];
  return Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => `${prefix}${String(Number(from) + i).padStart(from.length, '0')}`);
}

/**
 * A look's modes packed as extract-monsters.ts packs a monster's (renderLooks): every frame trimmed and shelf-packed into
 * pages of at most 4096 px, a palette PNG where no layer is see-through. Its sheets, and each mode's decoded bytes.
 */
function renderLook(ctx: Context, look: Look, colors: Palette, animData: Map<string, AnimRecord>) {
  const sheets: Partial<Record<HirelingMode, PackedSheet>> = {};
  const bytes: Partial<Record<HirelingMode, number>> = {};
  const palette = colors.map((color, index) => (index ? color : [0, 0, 0, 0]));
  for (const mode of look.modes as HirelingMode[]) {
    const anim = loadAnimation(ctx, look, mode);
    if (!anim) continue;
    const { cof, box } = anim;
    const perDirection = cof.framesPerDirection;
    const frames = Array.from({ length: cof.directions * perDirection }, (_, i) => trimmedBounds(anim, Math.floor(i / perDirection), i % perDirection));
    const { pages, places } = packFrames(frames);
    const record = animData.get(`${look.token}${mode}${anim.weaponClass}`.toUpperCase());
    const files = pages.map((page, p) => {
      const file = `${FOLDER}/${look.key}-${mode}${p ? `-${p}` : ''}.png`;
      const path = join(ctx.out, file);
      if (anim.translucent) {
        const rgba = new Uint8Array(page.width * page.height * 4);
        frames.forEach((f, i) => {
          if (!f || places[i].page !== p) return;
          const left = places[i].x - f.x;
          const top = places[i].y - f.y;
          eachPixel(anim, Math.floor(i / perDirection), i % perDirection, (x, y, index, layer) =>
            drawEffect(rgba, (left + x + (top + y) * page.width) * 4, colors[index], layer.blend),
          );
        });
        writePngFile(path, page.width, page.height, rgba);
      } else {
        const pixels = new Uint8Array(page.width * page.height);
        frames.forEach((f, i) => {
          if (f && places[i].page === p) paintIndices(anim, Math.floor(i / perDirection), i % perDirection, pixels, page.width, places[i].x - f.x, places[i].y - f.y);
        });
        writeIndexedPngFile(path, page.width, page.height, pixels, palette);
      }
      return file;
    });
    sheets[mode] = {
      pages: files,
      directions: cof.directions,
      framesPerDirection: perDirection,
      frameWidth: box.width,
      frameHeight: box.height,
      originX: -box.left,
      originY: -box.top,
      frames: packedFrameList(frames, places),
      fps: animFps(record),
      ...(record && Object.keys(record.events).length ? { events: record.events } : {}),
    };
    bytes[mode] = pages.reduce((n, page) => n + page.width * page.height * 4, 0);
  }
  return { sheets, bytes };
}
