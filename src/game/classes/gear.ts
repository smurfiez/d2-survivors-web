// The hero as D2 draws a player: one layer per body part and piece of gear (HD head, TR torso, LG legs, RA/LA arms,
// RH/LH/SH what the hands hold, S1/S2 shoulder pads...), stacked in the order the COF gives for each direction and
// frame, wearing whatever is equipped. tools/extract-gear.ts extracts the layers; this maps the equipped items to
// layer variants the way armor.txt and weapons.txt do, then loads only those: the current class's, in the modes it
// plays, tinted like D2 tints unique and magic gear. heroView.ts draws the result.
import { BufferImageSource, Rectangle, Texture } from 'pixi.js';
import { artBase, isTwoHanded, itemAffixes, offhandWeapon, upgradedBase, type EquipSlot, type Item } from '../items.ts';
import { setItemColor } from '../itemStats.ts';
import { cofDirection, fetchBlob, fetchD2Json, PAGE_LIMIT, type Anim } from '../sprites.ts';
import type { Kit } from './index.ts';
import type { ClassDef, PlayerMode, SkillDef } from './kit.ts';
import { d2Url } from '../d2url.ts';
import { rebatch } from '../rebatch.ts';
import { describe, diagnostics } from '../diagnostics.ts';
import { RUN_STRIDE } from '../heroView.ts';

/** One layer's picture in one frame, placed relative to the hero's feet. */
export interface LayerFrame {
  texture: Texture;
  x: number;
  y: number;
}

export interface HeroLayer {
  component: string;
  /** By direction * framesPerDirection + frame; null where the layer draws nothing (or isn't worn). */
  frames: (LayerFrame | null)[];
  /** The COF's shadow flag: whether this layer is part of the hero's shadow. */
  shadow: boolean;
  /** A transparent layer's D2 draw effect (0-2: 25/50/75% transparent, 3 modulate, 4 burn, 6-7 mod2x); unset is opaque. */
  blend?: number;
}

/** One mode of the hero (NU, RN, SC...): its layers and, per frame, the order D2 draws them in. */
export interface HeroAnim {
  directions: number;
  framesPerDirection: number;
  layers: HeroLayer[];
  /** Indices into `layers`, back to front, by direction * framesPerDirection + frame. */
  order: Uint8Array[];
  /** D2's own playback rate (animdata.d2: a player's idle is about half the 25 fps of most modes); absent in older extracts. */
  fps?: number;
}

/** Everything the hero needs to be drawn in its current gear. */
export interface HeroLook {
  anims: Partial<Record<PlayerMode, HeroAnim>>;
  /** The weapon class its animations come from (the equipped weapon's, else the class's starting look). */
  weaponClass: string;
  /** Layer variants worn (HD: 'CAP', TR: 'MED', RH: 'OB1'...); empty for the composite fallback. */
  variants: Record<string, string>;
  /** Cache keys of the layer sheets it uses, and their size once decoded (the GPU memory it holds). */
  sheets: Set<string>;
  bytes: number;
  /** How far a planted foot slides a frame of its run (heroView.ts RUN_STRIDE), for runFrames; unset: the default. */
  stride?: number;
}

// ——— Manifests (tools/extract-gear.ts) ———

interface ItemLook {
  layers: Record<string, string>;
  weaponClass?: string;
  /** A two-handed sword's 2HS; its weaponClass (1HS) is the Barbarian's beside a shield. */
  twoHandedClass?: string;
  transform?: string;
}

interface GearManifest {
  classes: string[];
  /** The act 1 palette, 256 RGB triples, base64. */
  palette: string;
  /** colors.txt codes, in row order (a colour map's index). */
  colors: string[];
  /** Colour map files by name: 256 bytes per colors.txt row, base64. */
  colorMaps: Record<string, string>;
  /** Game base name → its look on a character. */
  items: Record<string, ItemLook>;
  /** Normalised unique name (gearName) → colors.txt code it tints its wearer's gear. */
  uniques: Record<string, string>;
  /** Magic affix name → colors.txt code. */
  affixes: Record<string, string>;
}

export interface AnimInfo {
  directions: number;
  frames: number;
  layers: { component: string; weaponClass: string; shadow?: 1; blend?: number }[];
  order: string;
  /** animdata.d2's rate for the COF, in frames a second. */
  fps?: number;
  /** Frame → animdata.d2 event (1 the attack lands, 2 the missile leaves). */
  events?: Record<number, number>;
}

export interface ClassGear {
  token: string;
  loadouts: { weaponClass: string; layers: Record<string, string> }[];
  bareHands?: true;
  anims: Record<string, AnimInfo>;
  /** Layer sheet key (`<layer>-<variant>-<mode>-<DCC weapon class>`) → the file holding it. */
  sheets: Record<string, string>;
}

interface Gear {
  manifest: GearManifest;
  /** RGBA, one 32-bit pixel per palette index. */
  palette: Uint32Array;
  colorMaps: Map<string, Uint8Array>;
}

const ARMOR_LAYERS = ['TR', 'LG', 'RA', 'LA', 'S1', 'S2'];
/** Layers that are the body itself when nothing is worn on them. */
const BODY_LAYERS = ['HD', ...ARMOR_LAYERS];
/** Armour D2 draws on a character (weapons and shields go with the weapon class; gloves, belts and boots never show). */
const WORN: EquipSlot[] = ['head', 'body'];
/** What the hands hold: a loadout's weapons and shield. */
const HAND_LAYERS = ['RH', 'LH', 'SH'];

/**
 * gear.json's load and each class's gear, kept for the page. They're read as the sheets are (sprites.ts fetchD2Json):
 * a request that fails, or a body that stops partway, rejects instead of hanging, and is dropped then, so the next call
 * asks again (HOR-6360). Before, a stalled gear.json held every later pick of a hero on the page ("art didn't load" on
 * every try), and one that failed was kept as "not extracted".
 */
let gear: Promise<Gear | null> | null = null;
const classGear = new Map<string, Promise<ClassGear | null>>();
/** The manifests as they came in, to read at once (playTimings): the gear's, and each class's. */
let gearIn: Gear | null = null;
const classGearIn = new Map<string, ClassGear>();

/**
 * How this page's loads of the manifests went (HOR-8849), for an online batch's `diag` (pageSession.ts actDiag):
 * `[asks, fails, nulls]`, its requests (a second is a retry after one that failed), those that failed or stalled (asked
 * again by the next call) and those that came back null (a 4xx, or a class not drawn in layers: kept for the page). Only
 * counted: nothing here reads them.
 */
export type Loads = [asks: number, fails: number, nulls: number];
const gearLoads: Loads = [0, 0, 0];
const classLoads = new Map<string, Loads>();
const loadsOf = (id: string) => classLoads.get(id) ?? (classLoads.set(id, [0, 0, 0]).get(id) as Loads);

/** gear.json's loads and class `id`'s on this page, as they stand (HOR-8849): copies, read alone. */
export function gearLoadsOf(id: string): { gear: Loads; cls: Loads } {
  return { gear: [...gearLoads], cls: [...(classLoads.get(id) ?? [0, 0, 0])] };
}

/**
 * Whether playTimings reads real numbers for class `id` now, not null (HOR-8849): gear.json and her class's manifest both
 * in. The frame reads it each tick (Game.ts tick, pageSession.ts noteActTick) without working the timings out.
 */
export function timingsIn(id: string): boolean {
  return gearIn !== null && classGearIn.has(id);
}

/** gear.json, decoded; rejects when its request failed or stalled. */
function gearManifest(): Promise<Gear | null> {
  if (!gear) {
    gearLoads[0]++;
    const load = fetchD2Json<GearManifest>(d2Url('gear.json'), PAGE_LIMIT).then((manifest) => {
      if (!manifest) {
        gearLoads[2]++;
        return null;
      }
      const rgb = decodeBase64(manifest.palette);
      const palette = new Uint32Array(256);
      const bytes = new Uint8Array(palette.buffer);
      for (let i = 0; i < 256; i++) bytes.set([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], 255], i * 4);
      const colorMaps = new Map(Object.entries(manifest.colorMaps).map(([name, data]) => [name, decodeBase64(data)]));
      return (gearIn = { manifest, palette, colorMaps });
    });
    load.catch(() => {
      gearLoads[1]++;
      if (gear === load) gear = null;
    });
    gear = load;
  }
  return gear;
}

/** gear.json, or null when it isn't there or this request of it failed (the hero is drawn from her composite sheets). */
function loadGear(): Promise<Gear | null> {
  return gearManifest().catch(() => null);
}

/** Class `id`'s gear, or null where she isn't drawn in layers, or this request of it (or gear.json's) failed. */
function loadClassGear(id: string): Promise<ClassGear | null> {
  let entry = classGear.get(id);
  if (!entry) {
    const load = gearManifest().then((g) => (g?.manifest.classes.includes(id) ? fetchD2Json<ClassGear>(d2Url(`gear/${id}.json`), PAGE_LIMIT) : null));
    load.catch(() => {
      if (classGear.get(id) === load) classGear.delete(id);
    });
    classGear.set(id, (entry = load));
    const loads = loadsOf(id);
    loads[0]++;
    // Kept to read at once (playTimings) once it came in; settled either way (holdsPlay). Counted (HOR-8849).
    void load.then(
      (c) => {
        if (c) classGearIn.set(id, c);
        else loads[2]++;
        settledGear.add(id);
      },
      () => {
        loads[1]++;
        settledGear.add(id);
      },
    );
  }
  return entry.catch(() => null);
}

/** The classes whose gear has settled once on this page (HOR-8381): came in, or never will (not in layers, or failed). */
const settledGear = new Set<string>();

/**
 * Whether a lockstep run holds still before its first tick for her class's gear (HOR-8381, Game.ts actHeld), asking for
 * it if it hasn't been: her flinch, block, kick and modes are its numbers (playTimings), and until it came in the page
 * played on whatever look it had loaded, where the replay had the manifest. Only until it has settled once: in, or never
 * coming (a class not drawn in layers, or a request that failed, PAGE_LIMIT at most), which plays on as before, so it
 * never holds a run for good, and never again mid-run when a new look asks for it afresh. Offline, never.
 */
export function holdsPlay(lockstep: boolean, classId: string): boolean {
  if (!lockstep || settledGear.has(classId)) return false;
  void loadClassGear(classId);
  return !settledGear.has(classId);
}

/** Whether the class was extracted in layers; if not, the hero falls back to its composite sheets (classes.json). */
export async function hasGear(classId: string) {
  return !!(await loadClassGear(classId));
}

// ——— Items → layer variants ———

/**
 * The colors.txt code D2 tints an item's character graphic with: a unique's own, a set item's (its setitems.txt
 * chrtransform, from itemstats.json: HOR-174), else its first coloured affix's.
 */
function itemColor(manifest: GearManifest, item: Item): string | undefined {
  if (item.rarity === 'unique') return manifest.uniques[gearName(item.name)];
  if (item.rarity === 'set') return setItemColor(item.name);
  for (const affix of itemAffixes(item)) if (manifest.affixes[affix]) return manifest.affixes[affix];
  return undefined;
}

/** Mirrors tools/extract-gear.ts: "The Stone of Jordan" and "Stone of Jordan" are both "stoneofjordan". */
function gearName(name: string) {
  return name
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

interface Outfit {
  weaponClass: string;
  variants: Record<string, string>;
  /** Layer → `<colour map>:<colour index>` for tinted gear. */
  tints: Record<string, string>;
}

/**
 * What the hero wears, by layer. A helm sets HD and body armour the six armour layers (lit, medium or heavy). The weapon
 * sets its hand's layer and the weapon class (an orb or wand is 1HS, a staff STF, a bow BOW), if the class can draw it;
 * otherwise, and with no weapon, the hero holds the class's starting weapon (one that leaves a hand free when a shield is
 * worn). Gloves, belts, boots and jewellery aren't drawn, as in D2.
 */
function dress(g: Gear, cls: ClassGear, kit: Kit, equipped: Partial<Record<EquipSlot, Item>>): Outfit {
  // A base HOR-220 added, before an extraction lists it, looks like the base it shares D2's art with (items.ts artBase).
  const { items } = g.manifest;
  const lookOf = (base: string): ItemLook | undefined => items[base] ?? items[artBase(base)];
  const idle = kit.modes.idle;
  const layerOf = (weaponClass: string, component: string) =>
    cls.anims[`${weaponClass}-${idle}`]?.layers.find((l) => l.component === component);
  const drawable = (weaponClass: string, component: string, variant: string) => {
    const layer = layerOf(weaponClass, component);
    return !!layer && !!cls.sheets[`${component}-${variant}-${idle}-${layer.weaponClass}`];
  };
  const tint = (item: Item, look: ItemLook) => {
    const color = itemColor(g.manifest, item);
    const index = color ? g.manifest.colors.indexOf(color) : -1;
    return look.transform && index >= 0 && g.colorMaps.has(look.transform) ? `${look.transform}:${index}` : undefined;
  };

  const variants: Record<string, string> = { HD: 'LIT', ...Object.fromEntries(ARMOR_LAYERS.map((l) => [l, 'LIT'])) };
  const tints: Record<string, string> = {};
  const wear = (item: Item, look: ItemLook) => {
    const color = tint(item, look);
    for (const [layer, variant] of Object.entries(look.layers)) {
      variants[layer] = variant;
      if (color) tints[layer] = color;
    }
  };

  for (const slot of WORN) {
    const item = equipped[slot];
    const look = item && lookOf(item.base);
    // Every class has every helm and armour weight; a variant it lacks just draws the bare layer.
    if (look) wear(item, look);
  }

  // The class's starting looks, the kit's own weapon class first.
  const loadouts = [...cls.loadouts].sort((a, b) => Number(b.weaponClass === kit.weaponClass) - Number(a.weaponClass === kit.weaponClass));
  // A weapon in each hand (HOR-374); one alone in the left hand is held in the right.
  const second = equipped.weapon ? offhandWeapon(equipped) : undefined;
  const weapon = equipped.weapon ?? offhandWeapon(equipped);
  if (weapon && second) {
    const dual = dualWield(loadouts, lookOf(weapon.base), lookOf(second.base), layerOf);
    if (dual) {
      Object.assign(variants, dual.loadout.layers);
      // Each hand its own weapon where the weapon class draws it there, else the loadout's (a dagger in the
      // Barbarian's left hand is drawn as his hand axe, as an unextracted weapon class is drawn as the class's own).
      for (const [hand, item, look] of [['RH', weapon, lookOf(weapon.base)], ['LH', second, lookOf(second.base)]] as const) {
        const variant = look?.layers.RH;
        if (!look || !variant || !drawable(dual.weaponClass, hand, variant)) continue;
        variants[hand] = variant;
        const color = tint(item, look);
        if (color) tints[hand] = color;
      }
      return { weaponClass: dual.weaponClass, variants, tints };
    }
  }
  // A two-handed weapon leaves no hand for a shield (equipping either takes the other off, as in D2).
  const shield = (weapon && isTwoHanded(weapon, kit.id)) || equipped.shield?.type !== 'shield' ? undefined : equipped.shield;
  const held = weapon ? lookOf(weapon.base) : undefined;
  const guard = shield ? lookOf(shield.base) : undefined;
  // A two-handed sword in both hands (2HS), or in one beside the Barbarian's shield (1HS).
  const grips = [shield ? undefined : held?.twoHandedClass, held?.weaponClass];
  const grip = grips.find((wc) => wc && Object.entries(held!.layers).every(([layer, v]) => drawable(wc, layer, v)));
  let weaponClass: string;
  if (weapon && held && grip) {
    weaponClass = grip;
    wear(weapon, held);
  } else {
    const loadout =
      (guard?.layers.SH ? loadouts.find((l) => layerOf(l.weaponClass, 'SH')) : loadouts[0]) ?? { weaponClass: 'HTH', layers: {} };
    weaponClass = loadout.weaponClass;
    Object.assign(variants, loadout.layers);
  }
  // A shield on SH; the Necromancer's voodoo head on S3, in place of his shrunken head.
  if (shield && guard && Object.entries(guard.layers).every(([layer, v]) => drawable(weaponClass, layer, v))) wear(shield, guard);
  if (cls.bareHands) {
    variants.RH ??= 'LIT';
    variants.LH ??= 'LIT';
  }
  return { weaponClass, variants, tints };
}

/**
 * The weapon class a weapon in each hand is drawn with (HOR-374), and the class's starting look in one (its loadout with
 * a weapon in either hand: the Barbarian's two hand axes, the Assassin's two katars): D2's by what each hand holds,
 * weaponclass.txt's 1SS, 1JS, 1ST and 1JT (left swing or jab, right swing or thrust) or the Assassin's HT2, where the
 * class was extracted in it (tools/extract-gear.ts), else the loadout's. Null for a class with no such loadout.
 */
function dualWield(
  loadouts: ClassGear['loadouts'],
  right: ItemLook | undefined,
  left: ItemLook | undefined,
  layerOf: (weaponClass: string, component: string) => unknown,
) {
  const loadout = loadouts.find((l) => l.layers.RH && l.layers.LH && layerOf(l.weaponClass, 'LH'));
  if (!loadout) return null;
  const thrust = (look: ItemLook | undefined) => look?.weaponClass === '1HT';
  const d2 = loadout.weaponClass === 'HT2' ? 'HT2' : `1${thrust(left) ? 'J' : 'S'}${thrust(right) ? 'T' : 'S'}`;
  return { loadout, weaponClass: layerOf(d2, 'LH') ? d2 : loadout.weaponClass };
}

// ——— Loading ———

interface LoadedSheet {
  directions: number;
  framesPerDirection: number;
  /** By direction * framesPerDirection + frame. */
  frames: (LayerFrame | null)[];
  sources: BufferImageSource[];
  bytes: number;
}

/** Decoded layer sheets by `<class>/<file>|<tint>`, shared by every look that wears them. */
const cache = new Map<string, Promise<LoadedSheet | null>>();
const loaded = new Map<string, LoadedSheet>();
let loading = 0;

/** What of a hero's animations plays (HOR-7090): her block's, her flinch's and her kick's frames, and her run's stride. */
export interface PlayTimings {
  BL?: number;
  GH?: number;
  /** Her kick's (KK), else her attack's (A1), as Game.kick plays one at a barrel. */
  kick?: number;
  stride?: number;
  /**
   * Whether her look in what she wears has `mode` (HOR-8157): what the layered look would load for it (dressLook), read
   * from the manifest. Whether a cast plays its action (Game.animateCast) asks this in a lockstep run, never the look
   * loaded on this page: a page whose layers failed (a browser without DecompressionStream draws her from her composite
   * sheets, other modes) played casts its replay didn't.
   */
  plays: (mode: string) => boolean;
}

/**
 * `kit`'s hero in `equipped`, as her layered look times what plays (loadHeroLook: her weapon class's BL with a shield,
 * its GH, her kick, her class's stride), read from her class's manifest alone: never waiting on, or changed by, what art this
 * machine has loaded, so a lockstep run (an online one, and its replay on the server, which has no art) plays the same.
 * Null until the manifests are in, or for a class not extracted in layers.
 */
export function playTimings(kit: Kit, equipped: Partial<Record<EquipSlot, Item>>): PlayTimings | null {
  const cls = classGearIn.get(kit.id);
  if (!gearIn || !cls) return null;
  const worn = Object.fromEntries(Object.entries(equipped).map(([slot, item]) => [slot, item?.forge?.up ? { ...item, base: upgradedBase(item) } : item])) as Partial<Record<EquipSlot, Item>>;
  const { weaponClass } = dress(gearIn, cls, kit, worn);
  const info = (mode: string) => (mode.includes('-') ? cls.anims[mode] : (cls.anims[`${weaponClass}-${mode}`] ?? cls.anims[`HTH-${mode}`]));
  const frames = (mode: string) => info(mode)?.frames;
  return { ...(equipped.shield?.type === 'shield' && { BL: frames('BL') }), GH: frames('GH'), kick: frames('KK') ?? frames('A1'), stride: RUN_STRIDE[kit.id], plays: (mode) => !!info(mode) };
}

/**
 * Whether she plays `mode` (a cast's action, her kick, HOR-8157): in a lockstep run (`timed`, playTimings) her class's
 * manifest says, never `look`, the look this page has loaded; outside lockstep (`timed` null) the look, as before. A
 * page drawing her from her composite sheets (her layers refused) has other modes than her layered look, and played
 * casts and kicks its replay didn't.
 */
export function playsMode(timed: PlayTimings | null, look: { anims: Partial<Record<string, unknown>> }, mode: string): boolean {
  return timed ? timed.plays(mode) : !!look.anims[mode];
}

/**
 * The hero of `kit` in the `equipped` gear, in every mode it plays (its kit's modes, its skills' own, the kick), or null
 * when the class wasn't extracted in layers. Only the layers worn load, each once; see `keepOnly` to free the rest.
 */
export async function loadHeroLook(kit: Kit, equipped: Partial<Record<EquipSlot, Item>>): Promise<HeroLook | null> {
  const [g, cls] = await Promise.all([loadGear(), loadClassGear(kit.id)]);
  if (!g || !cls) return null;
  // An item Charsi upgraded (HOR-6256) is worn as its new base looks.
  const worn = Object.fromEntries(Object.entries(equipped).map(([slot, item]) => [slot, item?.forge?.up ? { ...item, base: upgradedBase(item) } : item])) as Partial<Record<EquipSlot, Item>>;
  const outfit = dress(g, cls, kit, worn);
  const skills: SkillDef[] = Object.values(kit.skills);
  // KK: every hero kicks barrels and urns open (kick.ts). BL: a shield blocks (combat.ts blockHit). GH: a heavy hit
  // makes her flinch (combat.ts hitRecovery).
  const modes = new Set<PlayerMode>([
    ...Object.values(kit.modes),
    'KK',
    'GH',
    // A1: D2's Attack with her weapon (attack.ts, HOR-420).
    'A1',
    ...(equipped.shield?.type === 'shield' ? (['BL'] as const) : []),
    // A weapon in each hand: the left hand's own modes (HOR-374).
    ...(equipped.weapon && offhandWeapon(equipped) ? ((kit as ClassDef).dualModes ?? []) : []),
    ...((kit as ClassDef).extraModes ?? []),
    ...skills.flatMap((s) => (s.mode ? [s.mode] : [])),
  ]);

  const look = await dressLook(kit.id, g, cls, outfit, modes);
  // Not a layer of her idle loaded (a browser without DecompressionStream, every sheet refused): she would stand there
  // invisible (HOR-408). Null has the game draw her from her composite sheets instead.
  if (!drawsAnything(look.anims[kit.modes.idle])) {
    diagnostics.note('error', `hero layers: none of ${kit.id}'s ${kit.modes.idle} loaded, drawn from composite sheets`);
    return null;
  }
  return look;
}

/**
 * The hero of `kit` in the `equipped` gear in her idle alone (HOR-1132): the camp's heroes standing round the bonfire,
 * each a fraction of a played hero's art. Null where the class wasn't extracted in layers, or her idle drew nothing.
 */
export async function loadIdleLook(kit: Kit, equipped: Partial<Record<EquipSlot, Item>>): Promise<HeroLook | null> {
  const [g, cls] = await Promise.all([loadGear(), loadClassGear(kit.id)]);
  if (!g || !cls) return null;
  const look = await dressLook(kit.id, g, cls, dress(g, cls, kit, equipped), [kit.modes.idle]);
  return drawsAnything(look.anims[kit.modes.idle]) ? look : null;
}

/** Whether a mode of the layered hero draws anything: some layer has a frame. */
export function drawsAnything(anim: HeroAnim | undefined) {
  return !!anim?.layers.some((layer) => layer.frames.some((frame) => frame));
}

/** The hero of class `id` in `outfit`, in `modes`: only the layers worn load, each once. */
async function dressLook(id: string, g: Gear, cls: ClassGear, outfit: Outfit, modes: Iterable<PlayerMode>): Promise<HeroLook> {
  const look: HeroLook = { anims: {}, weaponClass: outfit.weaponClass, variants: outfit.variants, sheets: new Set(), bytes: 0, stride: RUN_STRIDE[id] };
  loading++;
  try {
    await Promise.all(
      [...modes].map(async (mode) => {
        // A mode naming its loadout ('1HT-TH', the Amazon's javelin throw) plays that loadout's animation: with what the
        // hero holds when that's the loadout's weapon class, else with the loadout's own weapon and shield.
        const loadout = mode.includes('-') ? mode.slice(0, mode.indexOf('-')) : null;
        const hands = loadout && loadout !== outfit.weaponClass ? cls.loadouts.find((l) => l.weaponClass === loadout)?.layers : undefined;
        // The death (and anything else the weapon class lacks) only exists empty-handed.
        const info = loadout ? cls.anims[mode] : (cls.anims[`${outfit.weaponClass}-${mode}`] ?? cls.anims[`HTH-${mode}`]);
        if (!info) return;
        const d2Mode = loadout ? mode.slice(loadout.length + 1) : mode;
        const layers = await Promise.all(
          info.layers.map(async (layer): Promise<HeroLayer> => {
            const sheetOf = (variant: string | undefined) =>
              variant ? cls.sheets[`${layer.component}-${variant}-${d2Mode}-${layer.weaponClass}`] : undefined;
            const hand = hands && HAND_LAYERS.includes(layer.component);
            let file = sheetOf(hand ? (hands[layer.component] ?? (cls.bareHands ? 'LIT' : undefined)) : outfit.variants[layer.component]);
            let tint: string | undefined = hand ? undefined : outfit.tints[layer.component];
            // Some modes only exist bare (the death is always the lit torso): draw the body rather than nothing.
            if (!file && BODY_LAYERS.includes(layer.component)) {
              file = sheetOf('LIT');
              tint = undefined;
            }
            const key = file ? `${id}/${file}${tint ? `|${tint}` : ''}` : null;
            const sheet = key ? await loadSheet(key, d2Url(`sprites/gear/${id}/${file}.bin`), g, tint) : null;
            if (key && sheet) look.sheets.add(key);
            return { component: layer.component, frames: framesFor(info, sheet), shadow: !!layer.shadow, blend: layer.blend };
          }),
        );
        look.anims[mode] = { directions: info.directions, framesPerDirection: info.frames, layers, order: decodeOrder(info), ...(info.fps && { fps: info.fps }) };
      }),
    );
  } finally {
    loading--;
  }
  for (const key of look.sheets) look.bytes += loaded.get(key)?.bytes ?? 0;
  return look;
}

// ——— The dev gallery (gallery.ts) ———

/** A class's gear manifest (its COFs and every layer sheet extracted), or null when it isn't drawn in layers. */
export const galleryGear = (id: string) => loadClassGear(id);

/**
 * The hero of class `id` holding `weaponClass`, in exactly these layer `variants` and untinted, in every mode that weapon
 * class has (and the empty-handed death).
 */
export async function loadGalleryLook(id: string, weaponClass: string, variants: Record<string, string>): Promise<HeroLook | null> {
  const [g, cls] = await Promise.all([loadGear(), loadClassGear(id)]);
  if (!g || !cls) return null;
  const modes = new Set<PlayerMode>();
  for (const key of Object.keys(cls.anims)) {
    const [wc, mode] = key.split('-') as [string, PlayerMode];
    if (wc === weaponClass || (wc === 'HTH' && !cls.anims[`${weaponClass}-${mode}`])) modes.add(mode);
  }
  return dressLook(id, g, cls, { weaponClass, variants, tints: {} }, modes);
}

/** A layer's frames by the COF's direction and frame (a DCC with fewer frames than its COF holds its last one). */
function framesFor(info: AnimInfo, sheet: LoadedSheet | null): (LayerFrame | null)[] {
  const count = info.directions * info.frames;
  if (!sheet || sheet.directions !== info.directions) return new Array<null>(count).fill(null);
  if (sheet.framesPerDirection === info.frames) return sheet.frames;
  const last = sheet.framesPerDirection - 1;
  return Array.from({ length: count }, (_, i) => {
    const d = Math.floor(i / info.frames);
    return sheet.frames[d * sheet.framesPerDirection + Math.min(i % info.frames, last)];
  });
}

/** Looks kept beside whichever keepOnly is given: the camp's heroes standing round its bonfire (HOR-1132). */
let pinned: readonly HeroLook[] = [];

/** Keeps `looks`' sheets through every keepOnly until they're pinned no more (an empty list lets them go at the next). */
export function pinLooks(looks: readonly HeroLook[]) {
  pinned = looks;
}

/**
 * Frees every layer sheet `look` doesn't wear (the gear just taken off, the last class's), nor a pinned look (pinLooks),
 * unless more are loading.
 */
export function keepOnly(look: HeroLook) {
  if (loading > 0) return;
  for (const [key, sheet] of loaded) {
    if (look.sheets.has(key) || pinned.some((p) => p.sheets.has(key))) continue;
    // A layer swapped in place to another sheet may leave this one on a batch (rebatch.ts, HOR-2167).
    rebatch();
    for (const frame of sheet.frames) frame?.texture.destroy(false);
    for (const source of sheet.sources) source.destroy();
    loaded.delete(key);
    cache.delete(key);
  }
}

/**
 * The composite sheets of a class not extracted in layers (classes/art.ts), or of a wereform, as one-layer looks;
 * `unit` (the class or the form's classes.json unit) picks its run's stride.
 */
export function compositeLook(anims: Partial<Record<PlayerMode, Anim>>, unit?: string): HeroLook {
  const look: HeroLook = { anims: {}, weaponClass: '', variants: {}, sheets: new Set(), bytes: 0, stride: unit ? RUN_STRIDE[unit] : undefined };
  for (const [mode, anim] of Object.entries(anims) as [PlayerMode, Anim][]) {
    const frames = anim.frames.flat().map((texture) => ({
      texture,
      x: -Math.round(anim.anchorX * texture.width),
      y: -Math.round(anim.anchorY * texture.height),
    }));
    const one = Uint8Array.of(0);
    look.anims[mode] = {
      directions: anim.directions,
      framesPerDirection: anim.framesPerDirection,
      layers: [{ component: 'TR', frames, shadow: true }],
      order: frames.map(() => one),
      ...(anim.fps && { fps: anim.fps }),
    };
  }
  return look;
}

function loadSheet(key: string, url: string, g: Gear, tint: string | undefined) {
  let sheet = cache.get(key);
  if (!sheet) {
    sheet = fetchSheet(url)
      .then((data) => {
        const [map, color] = tint ? tint.split(':') : [];
        const colorMap = map ? g.colorMaps.get(map)?.subarray(Number(color) * 256, Number(color) * 256 + 256) : undefined;
        const decoded = decodeSheet(data, g.palette, colorMap);
        loaded.set(key, decoded);
        return decoded;
      })
      .catch((error) => {
        // A sheet that fails to load just leaves that layer out; try again next time.
        diagnostics.note('warn', `hero layer ${key}: ${describe(error)}`);
        cache.delete(key);
        return null;
      });
    cache.set(key, sheet);
  }
  return sheet;
}

/**
 * A layer sheet's bytes, inflated. Its download is fetchBlob's (HOR-3890): given up on only when the line stalls, and
 * asked again once if it fails, where a plain fetch hung on a stalled body for good.
 */
async function fetchSheet(url: string) {
  const blob = await fetchBlob(url, PAGE_LIMIT);
  return new Response(blob.stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}

/**
 * A layer sheet from tools/extract-gear.ts (packSheet documents the format): palette indices → RGBA pages, through the
 * item's colour map when it's tinted, then one texture per frame.
 */
function decodeSheet(data: ArrayBuffer, palette: Uint32Array, colorMap?: Uint8Array): LoadedSheet {
  const view = new DataView(data);
  const bytes = new Uint8Array(data);
  const directions = view.getUint8(0);
  const framesPerDirection = view.getUint16(1, true);
  const pageCount = view.getUint8(3);
  let p = 4;
  const sizes: [number, number][] = [];
  for (let i = 0; i < pageCount; i++, p += 4) sizes.push([view.getUint16(p, true), view.getUint16(p + 2, true)]);
  const framesAt = p;
  p += directions * framesPerDirection * 13;

  const sources: BufferImageSource[] = [];
  let total = 0;
  for (const [width, height] of sizes) {
    const rgba = new Uint32Array(width * height);
    for (let i = 0; i < rgba.length; i++) {
      const index = bytes[p + i];
      if (index) rgba[i] = palette[colorMap ? colorMap[index] : index];
    }
    p += rgba.length;
    total += rgba.byteLength;
    sources.push(
      new BufferImageSource({
        resource: new Uint8Array(rgba.buffer),
        width,
        height,
        format: 'rgba8unorm',
        // Every texel is opaque or fully clear, so it's premultiplied as it stands.
        alphaMode: 'premultiplied-alpha',
      }),
    );
  }

  const frames: (LayerFrame | null)[] = [];
  for (let i = 0, q = framesAt; i < directions * framesPerDirection; i++, q += 13) {
    const width = view.getUint16(q + 5, true);
    if (!width) {
      frames.push(null);
      continue;
    }
    const frame = new Rectangle(view.getUint16(q + 1, true), view.getUint16(q + 3, true), width, view.getUint16(q + 7, true));
    frames.push({
      texture: new Texture({ source: sources[view.getUint8(q)], frame }),
      x: view.getInt16(q + 9, true),
      y: view.getInt16(q + 11, true),
    });
  }
  return { directions, framesPerDirection, frames, sources, bytes: total };
}

/**
 * The COF draw order (one hex digit per layer, layer-count digits per frame, its directions in the COF's own clockwise
 * order) by DCC direction and frame, as the layers' frames are (sprites.ts cofDirection, HOR-818).
 */
export function decodeOrder(info: Pick<AnimInfo, 'directions' | 'frames' | 'layers' | 'order'>): Uint8Array[] {
  const n = info.layers.length;
  return Array.from({ length: info.directions * info.frames }, (_, i) => {
    const at = (cofDirection(Math.floor(i / info.frames), info.directions) * info.frames + (i % info.frames)) * n;
    return Uint8Array.from(info.order.slice(at, at + n), (c) => parseInt(c, 16));
  });
}

function decodeBase64(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
