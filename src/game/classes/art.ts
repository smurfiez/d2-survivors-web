// Lazy per-class loading. public/d2/classes.json holds every class in every mode (~1.6 GB decoded), so only the
// picked class's own sheets and sounds ever load, once each; its missiles and summons load skill by skill
// (ClassArtBank, skillArt.ts), since a whole class's are 100-300 MB decoded (HOR-128).
import { Texture, type Container } from 'pixi.js';
import { heldTextures } from '../textureHolders.ts';
import type { Art } from '../art.ts';
import { addSoundRules, heroSoundRules, loadSounds, loadVoice } from '../audio.ts';
import { monsterData } from '../bestiary.ts';
import { missileManifest, missileManifestIn, packedCopy, takeMissile, takePackedMissile, type MissileAnim } from '../missiles.ts';
import { fetchD2Json, loadAnim, PAGE_LIMIT, releaseSheets, takeAnim, unloadAnim, type Anim, type AnimSet, type SheetInfo } from '../sprites.ts';
import type { World } from '../types.ts';
import type { EquipSlot, Item } from '../items.ts';
import { compositeLook, hasGear, loadHeroLook, type HeroLook } from './gear.ts';
import type { Kit, SkillId } from './index.ts';
import type { PlayerMode, SkillDef } from './kit.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from './reqLevels.ts';
import { CLASS_ART, GLOBAL_MISSILES } from './skillArt.ts';
import { d2Url } from '../d2url.ts';
import { diagnostics } from '../diagnostics.ts';
import { RETRY_AFTER, RETRY_MAX } from '../monsterBank.ts';
import { minionsOf } from '../minions.ts';
import { lockstepTimed, modesOf } from '../timings.ts';
import { withWarlockRows } from './warlockInstalled.ts';

/** A sound key's skill or unit: fireBolt.cast → fireBolt. */
const soundPrefix = (key: string) => key.slice(0, key.indexOf('.'));

/** The hero's animations by D2 mode (NU, RN, SC...). */
export type HeroAnims = Partial<Record<PlayerMode, Anim>>;

export interface ClassArt {
  /** The composite hero, for a class not extracted in layers; empty when classes/gear.ts draws it (loadHeroLook). */
  anims: HeroAnims;
}

type ClassManifest = Record<string, Record<string, SheetInfo>>;

let manifest: Promise<ClassManifest | null> | null = null;
/** classes.json as it came in, to read at once (summonLook); null until then. */
let manifestIn: ClassManifest | null = null;
const classes = new Map<string, Promise<ClassArt>>();

/** public/d2/classes.json from tools/extract-classes.ts: sheet info only (small); null if not extracted. */
export function classManifest() {
  // Read as the sheets are (sprites.ts fetchD2Json): a body that stops partway rejects instead of hanging for good
  // (HOR-6360). A request that failed or stalled is asked again by the next call, not kept as "not extracted" (HOR-3890).
  manifest ??= fetchD2Json<ClassManifest>(d2Url('classes.json'), PAGE_LIMIT)
    .then((read) => (manifestIn = withWarlockRows('classes', read)))
    .catch(() => {
      manifest = null;
      return null;
    });
  return manifest;
}

// ——— What plays times a summon by (HOR-7090) ———

/** A sheet's timing and anchor, and a blank frame for each of its frames: what a lockstep look draws before its art. */
interface Timed {
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
  fps?: number;
  velocity?: number;
}

const blanks = new Map<string, Texture[][]>();
function blank(directions: number, frames: number): Texture[][] {
  const key = `${directions}x${frames}`;
  let grid = blanks.get(key);
  if (!grid) blanks.set(key, (grid = Array.from({ length: directions }, () => Array.from({ length: frames }, () => Texture.EMPTY))));
  return grid;
}

/**
 * A mode of a lockstep look: `info`'s frames a direction, rate and anchor, which is what the art made from it has, drawn
 * with `drawn()`'s frames once they're in and play the same, a blank frame till then.
 */
function timedAnim(info: Timed, drawn: () => Anim | undefined): Anim {
  const empty = blank(info.directions, info.framesPerDirection);
  return {
    get frames() {
      const art = drawn();
      return art && art.directions === info.directions && art.framesPerDirection === info.framesPerDirection ? art.frames : empty;
    },
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    ...(info.fps && { fps: info.fps }),
    ...(info.velocity && { velocity: info.velocity }),
  };
}

/** Lockstep looks made once, each beside what its art comes from. */
const looks = new WeakMap<object, Map<string, AnimSet>>();

/**
 * A look as what plays reads it (HOR-7090): in a lockstep run (an online one and its replay) every mode `sheets` names,
 * timed by the manifest's numbers whatever art this machine has loaded yet, and drawn with `drawn()`'s once it's in;
 * outside lockstep the art itself, as on main, null till it's in. A summon's rise, its swing, a trap's first shot and a
 * Hydra's go by these: timed by the art, a summon raised a tick before or after its art came played on different
 * clocks, so a page whose art was in (a hero's second run in it, or a fast line) parted from its replay.
 */
export function lockstepLook(key: string, at: object, sheets: Partial<Record<string, Timed>> | null | undefined, drawn: () => AnimSet | null | undefined): AnimSet | null {
  if (!lockstepTimed()) return drawn() ?? null;
  if (!sheets) return null;
  let made = looks.get(at);
  if (!made) looks.set(at, (made = new Map()));
  let look = made.get(key);
  if (!look) {
    const set: AnimSet = {};
    for (const [mode, info] of Object.entries(sheets)) if (info) set[mode] = timedAnim(info, () => drawn()?.[mode]);
    made.set(key, (look = set));
  }
  return look;
}

/** A classes.json summon's look (`unit`, its bare modes) as what plays reads it (lockstepLook). */
export function summonLook(world: Pick<World, 'art'>, unit: string): AnimSet | null {
  const sheets = manifestIn?.[unit];
  const bare = sheets && Object.fromEntries(Object.entries(sheets).filter(([mode]) => !mode.includes('-')));
  return lockstepLook(`u:${unit}`, world.art, bare, () => world.art.summons[unit]);
}

/** Missiles.json sheets as a look by mode (a vine's pods, druid.ts vineLook), as what plays reads it (lockstepLook). */
export function missileLook(world: Pick<World, 'art'>, names: Record<string, string>): AnimSet | null {
  const manifest = missileManifestIn();
  const sheets = manifest && Object.fromEntries(Object.entries(names).flatMap(([mode, name]) => (manifest[name] ? [[mode, manifest[name]]] : [])));
  const drawn = () => Object.fromEntries(Object.entries(names).flatMap(([mode, name]) => (world.art.missiles[name] ? [[mode, world.art.missiles[name]]] : []))) as AnimSet;
  return lockstepLook(`m:${Object.values(names).join('|')}`, world.art, sheets && Object.keys(sheets).length ? sheets : null, drawn);
}

/** A class's own sheets by mode (`keys`: mode to classes.json key) as what plays reads them (lockstepLook): the Assassin's shadows. */
export function classLook(at: object, cls: string, keys: Record<string, string>, drawn: () => AnimSet | null | undefined): AnimSet | null {
  const sheets = manifestIn?.[cls];
  const own = sheets && Object.fromEntries(Object.entries(keys).flatMap(([mode, key]) => (sheets[key] ? [[mode, sheets[key]]] : [])));
  return lockstepLook(`c:${cls}:${Object.values(keys).join('|')}`, at, own && Object.keys(own).length ? own : null, drawn);
}

/**
 * A monster's look (`look`, timings.json) as a minion reads it (lockstepLook): a revived or converted monster rises and
 * swings by the timings, drawn with `anims` (the act's bank's) whenever those play the same.
 */
export function monsterLook(look: string | null | undefined, anims: AnimSet | null): AnimSet | null {
  if (!lockstepTimed()) return anims;
  const modes = modesOf(look);
  if (!modes) return anims;
  let made = looks.get(anims ?? MONSTER_LOOKS);
  if (!made) looks.set(anims ?? MONSTER_LOOKS, (made = new Map()));
  let set = made.get(`l:${look}`);
  if (!set) {
    set = {};
    for (const [mode, timing] of Object.entries(modes)) {
      // Drawn with the bank's own art for the mode when it plays the same; a pose without its art (an idle, a rise or a
      // blow the field never loaded: a monster that walks up and hits loads no NU, bestiary.ts WALKS_UP) stands on its
      // walk's first frame, as it does out of lockstep (minions.ts show). A blank frame there, a revived or converted
      // monster vanished whenever it stood still in an online run (HOR-8127). Its death stays its own, or nothing.
      const art = () => {
        const a = anims?.[mode];
        if (a && a.framesPerDirection === timing.framesPerDirection) return a;
        return mode === 'DT' ? undefined : standing(anims?.WL);
      };
      const empty = blank(8, timing.framesPerDirection);
      set[mode] = {
        get frames() {
          return art()?.frames ?? empty;
        },
        get directions() {
          return art()?.directions ?? 8;
        },
        get anchorX() {
          return art()?.anchorX ?? 0.5;
        },
        get anchorY() {
          return art()?.anchorY ?? 0.9;
        },
        framesPerDirection: timing.framesPerDirection,
        fps: timing.fps,
        ...(timing.events && { events: timing.events }),
      };
    }
    made.set(`l:${look}`, set);
  }
  return set;
}
/** What monsterLook keeps its looks beside when no art came with the monster. */
const MONSTER_LOOKS = {};

/** Each walk's first frame a direction, as a pose of one frame (monsterLook's stand-in), made once a walk. */
const stills = new WeakMap<Anim, Anim>();
function standing(walk: Anim | undefined): Anim | undefined {
  if (!walk) return undefined;
  let still = stills.get(walk);
  if (!still) stills.set(walk, (still = { frames: walk.frames.map((row) => row.slice(0, 1)), directions: walk.directions, framesPerDirection: 1, anchorX: walk.anchorX, anchorY: walk.anchorY }));
  return still;
}

/** Whether classes.json is in (the game reads it before a run starts, assets.ts). */
export const classManifestIn = () => manifestIn;

/** One class's sheet for `mode`: its kit's loadout first, then the class's default loadout (bare key), then empty-handed. */
export function sheetFor(sheets: Record<string, SheetInfo>, mode: string, weaponClass?: string) {
  return (weaponClass && sheets[`${weaponClass}-${mode}`]) || sheets[mode] || sheets[`HTH-${mode}`] || null;
}

/** Loads a class's hero animations and sounds the first time; later calls share that load. */
export function loadClass(kit: Kit): Promise<ClassArt> {
  let art = classes.get(kit.id);
  if (!art) {
    art = load(kit);
    classes.set(kit.id, art);
  }
  return art;
}

/**
 * The hero of `kit` as a swap shows her (Game.ts swapHero): her layers in `equipped`, else her composite sheets. The
 * parts still loading are in `waiting` (class art, gear look, composite sheets), for the swap's note when it runs late
 * (HOR-6360).
 */
export function loadLook(kit: Kit, equipped: Partial<Record<EquipSlot, Item>>, waiting: Set<string>): Promise<HeroLook> {
  const part = <T>(name: string, promise: Promise<T>) => {
    waiting.add(name);
    return promise.finally(() => waiting.delete(name));
  };
  return Promise.all([part('class art', loadClass(kit)), part('gear look', loadHeroLook(kit, equipped))]).then(async ([art, look]) => {
    if (look) return look;
    return compositeLook(Object.keys(art.anims).length ? art.anims : await part('composite sheets', loadHero(kit)), kit.id);
  });
}

/**
 * The idle of a class drawn whole, not in D2's layers (D2R's Warlock, HOR-4429: his body is one sheet a mode, drawn from
 * its HD model), as a standing hero round the camp's bonfire shows it (Game.ts campLook); null for a class with layers,
 * whose idle is gear.ts loadIdleLook's, or where the sheet didn't load.
 */
export async function compositeIdle(kit: Kit): Promise<HeroLook | null> {
  if (await hasGear(kit.id)) return null;
  const sheets = (await classManifest())?.[kit.id];
  const info = sheets && sheetFor(sheets, kit.modes.idle, kit.weaponClass);
  const anim = info && (await loadAnim(info).catch(() => null));
  return anim ? compositeLook({ [kit.modes.idle]: anim }, kit.id) : null;
}

async function load(kit: Kit): Promise<ClassArt> {
  // Only the sounds of skills the kit has (D2 gives each class 30), plus the hero's own hit, death and lines.
  const skills: [string, SkillDef][] = Object.entries(kit.skills);
  const units: string[] = kit.units ?? [];
  // The hero's own, her lines, her summons' and her first tier's now, what the run's first card offers (upgrades.ts
  // firstChoices, HOR-420). The rest of her skills' (most of a class's sounds, about 1 MB) come skill by skill as a card
  // offers one or the build has it (ClassArtBank want and keep, HOR-706), with the skill's art: nothing casts them
  // before that, and most runs never meet most of them.
  const first = skills.filter(([id, def]) => !def.evolved && (REQ_LEVELS[id as SkillId] === 1 || id === FIRST_CARD_EXCEPTIONS[kit.id]));
  const now = new Set([kit.id, ...first.map(([id, def]) => def.sound ?? id), ...units]);
  loadSounds((key) => now.has(soundPrefix(key)));
  loadVoice(kit.id);
  addSoundRules({ ...heroSoundRules(kit.id), ...kit.soundRules });
  const anims = await hasGear(kit.id).then((layered) => (layered ? {} : loadHero(kit)));
  return { anims };
}

/**
 * The modes the class plays (idle, run, cast, death, the kick: kick.ts, the get-hit: combat.ts hitRecovery) plus any
 * its skills ask for (skill.mode), from its composite sheets: a class not extracted in layers, or one whose layers
 * didn't load (Game.ts, HOR-408).
 */
export async function loadHero(kit: Kit): Promise<HeroAnims> {
  const sheets = (await classManifest())?.[kit.id];
  if (!sheets) return {};
  const skills: SkillDef[] = Object.values(kit.skills);
  const modes = new Set<PlayerMode>([
    ...Object.values(kit.modes),
    'KK',
    'GH',
    // D2's Attack with her weapon (attack.ts, HOR-420).
    'A1',
    ...(kit.extraModes ?? []),
    ...skills.flatMap((s) => (s.mode ? [s.mode] : [])),
  ]);
  const anims: HeroAnims = {};
  await Promise.all(
    [...modes].map(async (mode) => {
      const info = sheetFor(sheets, mode, kit.weaponClass);
      // A sheet that fails to load leaves the hero on whatever else did (or the placeholder).
      const anim = info && (await loadAnim(info).catch(() => null));
      if (anim) anims[mode] = anim;
    }),
  );
  return anims;
}

// ——— The class's missiles and summons, skill by skill ———

/** Seconds of world time art stays after the build stops needing it: what a skill left behind (a Volcano, an Armageddon) plays out. */
const GRACE = 15;
/** Seconds between collects. */
const COLLECT_EVERY = 1;

/** One piece of class art: a missiles.json name ('m:' key) into Art.missiles, or a classes.json unit ('u:') into Art.summons. */
interface Piece {
  loading: boolean;
  missile: MissileAnim | null;
  unit: AnimSet | null;
  /** World time it goes at, once nothing the build has or may take needs it; null while needed. */
  dropAt: number | null;
  /**
   * Its load failed (HOR-3282): how often, and when last (performance.now()). It's asked for again as the monster bank's
   * looks are (monsterBank.ts RETRY_AFTER, HOR-698), its skill firing meanwhile; before, a failure stood for the run, a
   * phone's Hurricane striking unseen to its end.
   */
  failed: { tries: number; at: number } | null;
  /** The size a summon ('u:') was loaded at (ClassArtBank.scale). */
  scale?: number;
}

/** Whether a piece whose load failed is due to be asked for again (RETRY_AFTER, doubling to RETRY_MAX). */
function retryDue(piece: Piece) {
  const { failed } = piece;
  return !!failed && !piece.loading && performance.now() - failed.at >= Math.min(RETRY_MAX, RETRY_AFTER * 2 ** (failed.tries - 1));
}

/** What a class loads: always, and by skill (piece keys). */
interface ClassPlan {
  always: string[];
  skills: Map<SkillId, string[]>;
  /** What each skill draws of `always`, lent with it to gear's casts (skillArt.ts SkillArt.lent). */
  lent: Map<SkillId, string[]>;
}

/**
 * The playing class's missiles and summons in memory: those it always draws, the build's skills', and those of skills it
 * may take next (offered on a level-up, an evolution that's ready), so they're in by the time they're picked.
 *
 *   start(kit, skills)  a run's class: resolves once its always-loaded art and the starting skills' is in
 *   want(skills)        starts loading what these skills draw, and their sounds
 *   ready(skill)        whether a skill's art is in; a skill whose art is still loading waits to fire (it starts loading)
 *   keep(skills, world) what the build needs now (its skills' sounds load if they haven't); the rest goes GRACE
 *                       seconds on, once nothing on screen shows it
 *   collect(world)      every frame (it runs once a second): lets go of what's due
 */
export class ClassArtBank {
  private pieces = new Map<string, Piece>();
  /** The loads of pieces still loading, by key. */
  private loads = new Map<string, Promise<void>>();
  private plans = new Map<Kit, Promise<ClassPlan>>();
  private plan: ClassPlan = { always: [], skills: new Map(), lent: new Map() };
  /** The run's class (start), whose skills' sounds want and keep load. */
  private kit: Kit | null = null;
  /** Piece keys the gear's skills draw (borrow), and which borrow they're from (the gear may change as they plan). */
  private borrowed: string[] = [];
  /** The borrowed keys of each skill the gear casts, until its plan is in. */
  private lent = new Map<SkillId, string[]>();
  private borrowing = 0;
  /**
   * Every other class whose skills the gear has lent (borrow), the gear taken off too: what they raised may stand on
   * (Carrion Wind's Poison Creeper), and their `drawing` names what it draws (HOR-3154).
   */
  private lenders = new Set<Kit>();
  /**
   * Animations let go of, until no sprite shows them (flush): a missile's, or all of a summon's modes together (a
   * skeleton still fighting shows its attack now and its idle later).
   */
  private releasing: Anim[][] = [];
  private nextCollect = 0;
  /**
   * The size summons load at (classes.json's units, a form's among them: Wolfhowl's werewolf on a Barbarian), the run's
   * monster art's (monsterBank.ts artScale, HOR-8264): half each side on a phone in Uber Tristram, whole elsewhere.
   * Only how they look. Set with setScale, which loads those in at another size again.
   */
  private scale = 1;

  private art: Art;
  /** The monster bank: a missile monsters still ask for stays (it wouldn't load its own while the class's is there). */
  private monsters: { wantsMissile(name: string): boolean };

  constructor(art: Art, monsters: { wantsMissile(name: string): boolean }) {
    this.art = art;
    this.monsters = monsters;
  }

  /**
   * Summons load at `scale` from now on (HOR-8264), and those in at another size load again at it: the old let go at
   * once where nothing shows it (a hero who came from the camp, where his gear's werewolf was borrowed at full size),
   * else once nothing does. Before, a phone's Uber Tristram held its three at half size and Wolfhowl's werewolf and
   * wolves beside them at full: 114 MB, where the three's art is 71 MB, and iOS closed the page as he turned.
   */
  setScale(scale: number, world?: World) {
    if (scale === this.scale) return;
    this.scale = scale;
    for (const [key, piece] of [...this.pieces]) this.rescale(key, piece);
    const root = world?.stage ?? world?.layer;
    if (root) this.flush(root);
  }

  /**
   * A needed summon in at another size than `scale` loads again at it, the old let go (flush). One still loading does
   * as it comes in (take); one no longer needed goes as collect lets it.
   */
  private rescale(key: string, piece: Piece) {
    if (!key.startsWith('u:') || piece.loading || piece.dropAt !== null || (piece.scale ?? 1) === this.scale) return;
    if (this.pieces.get(key) !== piece) return;
    const name = key.slice(2);
    if (piece.unit) {
      if (this.art.summons[name] === piece.unit) delete this.art.summons[name];
      this.releasing.push(Object.values(piece.unit).filter((anim) => !!anim));
    }
    this.pieces.delete(key);
    void this.take(key);
  }

  async start(kit: Kit, skills: SkillId[]) {
    this.kit = kit;
    let plan = this.plans.get(kit);
    if (!plan) this.plans.set(kit, (plan = planClass(kit)));
    this.plan = await plan;
    const keys = [...this.plan.always, ...skills.flatMap((id) => this.plan.skills.get(id) ?? [])];
    await Promise.all(keys.map((key) => this.take(key)));
  }

  want(skills: SkillId[]) {
    for (const id of skills) for (const key of this.plan.skills.get(id) ?? []) void this.take(key);
    this.loadVoices(skills);
  }

  /** These skills' sounds, for good once asked for (audio.ts loadSounds), as the class's first tier's are (load). */
  private loadVoices(skills: SkillId[]) {
    const defs = this.kit?.skills as Record<string, SkillDef> | undefined;
    if (!defs || !skills.length) return;
    const voices = new Set(skills.map((id) => defs[id]?.sound ?? id));
    loadSounds((key) => voices.has(soundPrefix(key)));
  }

  ready(skill: SkillId) {
    const keys = this.plan.skills.get(skill);
    if (!keys) return true;
    let ready = true;
    for (const key of keys) {
      const piece = this.pieces.get(key);
      if (!piece || piece.dropAt !== null || retryDue(piece)) void this.take(key);
      if (!piece || piece.loading) ready = false;
    }
    return ready;
  }

  /**
   * What the hero's gear casts from another class's kit (gearSkills.ts, HOR-171): those skills' art, and `missiles`
   * (a gear aura's), kept for as long as the gear has them, and their sounds. Starts loading them.
   */
  borrow(skills: [kit: Kit, id: SkillId][], missiles: string[]) {
    void this.lend(skills, missiles);
  }

  private async lend(skills: [kit: Kit, id: SkillId][], missiles: string[]) {
    const borrowing = ++this.borrowing;
    const keys = missiles.map((name) => `m:${name}`);
    const lent = new Map<SkillId, string[]>();
    for (const [kit, id] of skills) {
      if (kit !== this.kit) this.lenders.add(kit);
      let plan = this.plans.get(kit);
      if (!plan) this.plans.set(kit, (plan = planClass(kit)));
      const { skills: drawn, lent: also } = await plan;
      const own = [...(drawn.get(id) ?? []), ...(also.get(id) ?? [])];
      lent.set(id, own);
      keys.push(...own);
    }
    if (borrowing !== this.borrowing) return;
    this.borrowed = keys;
    this.lent = lent;
    for (const key of keys) void this.take(key);
    const voices = new Set(skills.map(([kit, id]) => (kit.skills as Record<string, SkillDef>)[id]?.sound ?? id));
    if (voices.size) loadSounds((key) => voices.has(soundPrefix(key)));
  }

  /**
   * Whether a skill the gear casts has its art in (borrow), as ready() for the class's own: a summon raised before its
   * animations load would stay a placeholder. Not before borrow has planned it.
   */
  lentReady(skill: SkillId) {
    const keys = this.lent.get(skill);
    if (!keys) return this.plan.skills.has(skill) && this.ready(skill);
    return keys.every((key) => {
      const piece = this.pieces.get(key);
      return !!piece && !piece.loading;
    });
  }

  /** Keeps what `skills`, the class always and the gear (borrow) draw; everything else goes `grace` seconds of world time from now. */
  keep(skills: SkillId[], world: World, grace = GRACE) {
    this.loadVoices(skills);
    const needed = new Set([...this.plan.always, ...this.borrowed, ...skills.flatMap((id) => this.plan.skills.get(id) ?? [])]);
    for (const [key, piece] of this.pieces) {
      if (needed.has(key)) piece.dropAt = null;
      else piece.dropAt = Math.min(piece.dropAt ?? Infinity, world.time + grace);
    }
    if (grace === 0) this.collect(world, true);
  }

  collect(world: World, now = false) {
    if (!now && world.time < this.nextCollect) return;
    this.nextCollect = world.time + COLLECT_EVERY;
    // What the class's summons still on the field draw stays, all of it (HOR-2988): a vine's pods went one by one as
    // nothing showed each, its death's while it crept on. The gear's too, the gear taken off (HOR-3154): another
    // class's hero whose Carrion Wind raised a creeper.
    const drawn = new Set([this.kit, ...this.lenders].flatMap((kit) => kit?.drawing?.(world) ?? []));
    // A summon's own stays while one stands that draws it, dying ones too (HOR-9137): what the gear raised fights on
    // once it's off (HOR-7679), and in lockstep its look reads the art here each frame (summonLook), so an Assassin's
    // Grizzly from Beast on her swap weapon, swapped back, kept its portrait and drew blank frames.
    const standing = new Set(minionsOf(world, undefined, true).map((m) => m.def.anims));
    const stands = (name: string, unit: AnimSet) => standing.size > 0 && (standing.has(unit) || standing.has(summonLook(world, name)));
    for (const [key, piece] of this.pieces) {
      if (piece.dropAt === null || piece.dropAt > world.time || piece.loading) continue;
      const name = key.slice(2);
      if (piece.missile) {
        if (this.monsters.wantsMissile(name) || drawn.has(name)) continue;
        if (this.art.missiles[name] === piece.missile) delete this.art.missiles[name];
        this.releasing.push([piece.missile]);
      }
      if (piece.unit) {
        if (stands(name, piece.unit)) continue;
        if (this.art.summons[name] === piece.unit) delete this.art.summons[name];
        this.releasing.push(Object.values(piece.unit).filter((anim) => !!anim));
      }
      this.pieces.delete(key);
    }
    this.flush(world.stage ?? world.layer);
  }

  /**
   * Starts loading a piece if it isn't in or coming (or failed and is due again), and marks it needed; resolves once
   * it's in (or failed).
   */
  private take(key: string): Promise<void> {
    const held = this.pieces.get(key);
    if (held && !retryDue(held)) {
      held.dropAt = null;
      return held.loading ? this.loads.get(key)! : Promise.resolve();
    }
    // What a summon's failed load did bring goes once nothing shows it; the new load brings all of it.
    if (held?.unit) this.releasing.push(Object.values(held.unit).filter((anim) => !!anim));
    const piece: Piece = { loading: true, missile: null, unit: null, dropAt: null, failed: held?.failed ?? null };
    this.pieces.set(key, piece);
    const name = key.slice(2);
    const load = (key.startsWith('m:') ? this.loadMissile(piece, name) : this.loadUnit(piece, name))
      .then(
        () => {
          piece.failed = null;
        },
        (error: unknown) => {
          const tries = (piece.failed?.tries ?? 0) + 1;
          piece.failed = { tries, at: performance.now() };
          if (tries === 1) diagnostics.note('warn', `class art: ${name} didn't load (${error instanceof Error ? error.message : String(error)}), asked for again in ${RETRY_AFTER / 1000} s`);
        },
      )
      .finally(() => {
        piece.loading = false;
        this.loads.delete(key);
        // The run's size changed as it loaded (setScale).
        this.rescale(key, piece);
      });
    this.loads.set(key, load);
    return load;
  }
  private async loadMissile(piece: Piece, name: string) {
    const info = (await missileManifest())?.[name];
    if (!info) return;
    // Its packed copy when monsters fire it too (HOR-2773: Poison Nova's uniform sheet killed an iPhone's tab), else its
    // own sheet, as when that copy's pages don't load.
    const copy = packedCopy(info, monsterData()?.missiles);
    piece.missile = copy ? await takePackedMissile(info, copy).catch(() => takeMissile(info)) : await takeMissile(info);
    // Over a monster's copy, if the bank loaded one: the bank lets its own go once nothing flies it.
    this.art.missiles[name] = piece.missile;
  }

  /** A summon in every mode classes.json has for it (its bare NU, WL, A1, S1, DT... keys). */
  private async loadUnit(piece: Piece, unit: string) {
    const scale = (piece.scale = this.scale);
    const modes = Object.entries((await classManifest())?.[unit] ?? {}).filter(([mode]) => !mode.includes('-'));
    const set: AnimSet = {};
    let failed = 0;
    await Promise.all(
      modes.map(async ([mode, info]) => {
        const anim = await takeAnim(info, scale).catch(() => null);
        if (anim) set[mode] = anim;
        else failed++;
      }),
    );
    piece.unit = set;
    if (Object.keys(set).length) this.art.summons[unit] = set;
    if (failed) throw new Error(`${failed} of ${modes.length} modes`);
  }

  /**
   * Unloads the released animations no sprite in the world still shows: summons the build no longer raises keep fighting
   * (and dying) until they're gone, and a missile already flying plays out. The rest wait for the next collect.
   */
  private flush(root: Container) {
    if (!this.releasing.length) return;
    // The whole stage (HOR-994): the units' shadows and the hero's are drawn outside the world layer.
    const shown = heldTextures(root);
    const waiting: Anim[][] = [];
    for (const anims of this.releasing) {
      if (anims.some((anim) => anim.frames.some((row) => row.some((frame) => shown.has(frame))))) waiting.push(anims);
      // A packed missile (takePackedMissile) holds pages, the rest uniform sheets.
      else for (const anim of anims) (anim.pages ? unloadAnim(anim) : releaseSheets(anim));
    }
    this.releasing = waiting;
  }
}

/**
 * A class's pieces: what it always loads and what each skill adds (skillArt.ts). Every missile brings what it bursts into
 * and leaves on what it hits; one a skill claims that something always loaded links to loads always too.
 */
async function planClass(kit: Kit): Promise<ClassPlan> {
  const missiles = (await missileManifest()) ?? {};
  const plan = CLASS_ART[kit.id];
  const linked = (names: Iterable<string>) => {
    const found = new Set<string>();
    const queue = [...names];
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (found.has(name) || !missiles[name]) continue;
      found.add(name);
      for (const link of [missiles[name].explosion, missiles[name].overlay]) if (link) queue.push(link);
    }
    return found;
  };
  const claimed = new Set(Object.values(plan.skills).flatMap((art) => art?.missiles ?? []));
  const claimedUnits = new Set(Object.values(plan.skills).flatMap((art) => art?.units ?? []));
  const unused = new Set(plan.unused ?? []);
  const own = Object.entries(missiles).flatMap(([name, info]) => (info.classes?.includes(kit.id) ? [name] : []));
  const extras: string[] = kit.missiles ?? [];
  const always = linked([...own, ...extras, ...(plan.shared ?? []), ...GLOBAL_MISSILES].filter((name) => !claimed.has(name) && !unused.has(name)));
  const units: string[] = kit.units ?? [];
  const skills = new Map<SkillId, string[]>();
  const lent = new Map<SkillId, string[]>();
  for (const [id, art] of Object.entries(plan.skills) as [SkillId, (typeof plan.skills)[SkillId]][]) {
    const names = [...linked(art?.missiles ?? [])].filter((name) => !always.has(name));
    skills.set(id, [...names.map((name) => `m:${name}`), ...(art?.units ?? []).map((unit) => `u:${unit}`)]);
    if (art?.lent) lent.set(id, [...linked(art.lent)].map((name) => `m:${name}`));
  }
  return {
    always: [...[...always].map((name) => `m:${name}`), ...units.filter((unit) => !claimedUnits.has(unit)).map((unit) => `u:${unit}`)],
    skills,
    lent,
  };
}
