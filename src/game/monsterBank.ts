import { SimMath } from './simMath.ts';
import type { Texture } from 'pixi.js';
import { heldTextures } from './textureHolders.ts';
import { fieldRadius } from './reach.ts';
import type { Art } from './art.ts';
import { soundKeys, streamSounds, unloadSounds } from './audio.ts';
import { PHONE } from './config.ts';
import { monsterData, monsterType, partyKinds, uniqueMinionKind, type MonsterType } from './bestiary.ts';
import type { MonsterMissileInfo, PackedSheet } from './catalog.ts';
import { loadMonsterMissile, missileManifest, takeMissile, type MissileAnim } from './missiles.ts';
import { cutOutFrame, fetchBlob, loadPackedAnim, PAGE_LIMIT, packedPageBytes, unloadAnim, type Anim, type AnimSet } from './sprites.ts';
import type { Corpse, Enemy, World } from './types.ts';
import { BankTally } from './bankTally.ts';
import { diagnostics } from './diagnostics.ts';
import { d2Url, recolored } from './d2url.ts';
import type { PageRecolor } from './recolor.ts';
import { opening } from './deferred.ts';
import { LIGHTER_BUDGET, startsLighter } from './sessionTrail.ts';

/**
 * The monster art, missiles and sounds in memory. All five acts' monsters decode to several GB, so the bank only keeps
 * what the Director asks for: the act's next minute or so of monsters, the super uniques about to arrive, the boss.
 * Phones kill a tab that holds too much (iOS Safari), so what goes beyond the act's next few seconds is asked for in
 * order of need and comes only while it fits in LOOK_BUDGET beside everything already held.
 *
 *   bank.request(demand, extras)  what must be loaded now, then what would be good to have while it fits; missing
 *                                 pieces start loading
 *   bank.collect(world)   once a second: frees what's no longer asked for and nothing draws; ordinary monsters of
 *                         a dropped look back off out of sight and are let go there, so stragglers never pin a look
 *   bank.anims(look)      a look's animations once every asked-for mode is in, else null (spawns wait or fall back)
 */
export interface Demand {
  /** Look key → modes. */
  looks: Map<string, Set<string>>;
  missiles: Set<string>;
  /**
   * Sound key prefixes: a monster's monsounds set (mon.fallen1.), a hand-tuned monster's own (zombie.), a boss's taunt
   * (taunt.bloodraven).
   */
  sounds: Set<string>;
}

// What D2's unique mods throw around: Cold Enchanted's death nova, Lightning Enchanted's bolts, Fire Enchanted's
// death blast, Cursed's Amplify Damage overlays. Small, and any super unique or champion may need them.
export const MOD_MISSILES = ['coldunique', 'lightunique', 'explodingarrowexp', 'curseamplifydamage', 'curse_hit'];

/**
 * Sheets of the classes' missiles (missiles.json) that monsters draw too: their auras' overlays (monsterAuras.ts
 * OVERLAY_SHEETS). The act asks for them with what it must have (stage.ts requestAssets, as MOD_MISSILES), so it waits
 * for them, and the balance harness with it, and they're kept for the session: seven small sheets, under 3 MB decoded,
 * which the Paladin's own art shares (sprites.ts takeFrames). Loaded the first time a bearer came instead, an aura's
 * sprite turned up a moment late by the real clock, a different step in Chrome than in Node (HOR-632).
 */
const classMissiles = new Map<string, MissileAnim | 'loading' | null>();

/** Starts loading a class missile's sheet monsters draw (classMissiles), once a session unless it fails (HOR-3890). */
export function loadClassMissile(name: string) {
  if (classMissiles.has(name)) return;
  classMissiles.set(name, 'loading');
  void missileManifest()
    .then((manifest) => (manifest?.[name] ? takeMissile(manifest[name]) : null))
    .then((anim) => classMissiles.set(name, anim))
    // A sheet that failed is asked for again by the next call (stage.ts asks every second), not lost for the session.
    .catch(() => classMissiles.delete(name));
}

/** A class missile's sheet once it's in (loadClassMissile); null while loading, or when it isn't extracted. */
export function classMissile(name: string): MissileAnim | null {
  const held = classMissiles.get(name);
  return held && held !== 'loading' ? held : null;
}

function classMissilesLoading() {
  for (const state of classMissiles.values()) if (state === 'loading') return true;
  return false;
}

/**
 * Decoded bytes of monster looks the extras may fill up to, counting everything still held. Monster missiles come on
 * top (15-20 MB), so the whole bank stays under about 250 MB: an act's own field and boss fit in it (Diablo and his
 * Chaos Sanctuary are about 200 MB), and the rest of the room goes to the lookahead, elites and the next act. A phone
 * (HOR-93) holds less, and there the act's field fits in it too, missiles and all (FIELD_YIELDS): only the act boss and
 * the commonest kind of the hero's area come whatever their size (Diablo alone is 137 MB), once what else is in memory
 * has given way to them (fitPhone).
 */
export const LOOK_BUDGET = PHONE ? 150e6 : 225e6;

/**
 * Whether the act's field fits within the budget (request's `field`, HOR-1249): on a phone. There the bank held 206-232
 * MB at Duriel and 216 at Diablo against the phone's 150 (his 137 MB beside the Sanctuary's field), 179-182 as an area
 * changed (two areas' monsters at once, Act V's border up to 239 MB) and 159-179 as the next act opened, and the tabs
 * died there, a lighter start's 100 MB budget no help. So on a phone stage.ts hands the bank the field a monster kind at
 * a time, in the order the hero needs them (the area she stands in, its events, the area ahead, the one behind), and
 * only as much comes as fits beside the boss, the elites and what's still held, missiles included, and what's new only
 * as it fits beside what's in memory now, the looks the field let go of that its monsters still wear too. What doesn't
 * fit waits: the area's other kinds spawn meanwhile (the Director never spawns a kind whose look isn't in), the old area's
 * monsters back off as a dropped look's do, and the rest comes as they go. The desktop's budget has the room, and keeps
 * the field whole as before.
 */
export const FIELD_YIELDS = PHONE;

/**
 * A run's field policy (HOR-1650, the co-op design's §1.3), fixed as it starts: `light`, the field a monster kind at a
 * time as it fits (FIELD_YIELDS' way), or `whole`, the desktop's. A device's own is DEVICE_FIELD; a party plays `light`
 * if any of its machines is a phone, so what spawns never depends on which machine asks.
 */
export type FieldPolicy = 'whole' | 'light';
export const DEVICE_FIELD: FieldPolicy = FIELD_YIELDS ? 'light' : 'whole';

/** The budget of a run of `field`: a phone's 150 MB when light, the desktop's 225 MB when whole. */
export const budgetOf = (field: FieldPolicy) => (field === 'light' ? 150e6 : 225e6);

/**
 * The size a run's monster art is held at (HOR-6842): half on a phone in Uber Tristram, each side, so a quarter of the
 * bytes, decoded and on the GPU; whole everywhere else. Everything the fight has is what it must have (the three, their
 * minions and their missiles: 277 MB held at Terror 57 with the three's art already trimmed, bestiary.ts
 * PHONE_PRIME_MODES, where the phone's budget is 150 MB), and iOS still killed the page seconds in. A phone draws the
 * field at about a device pixel to one of the art's, or less, so half of it shows little. Only how it looks: what plays
 * never reads the art's size.
 */
export function artScale(finale: boolean, phone = PHONE) {
  return phone && finale ? 0.5 : 1;
}

/**
 * The most size a phone's lighter start loads monster art at (HOR-8104, MonsterBank.size): half each side, a quarter of
 * the bytes, as Uber Tristram's on a phone (artScale). The lighter start exists because the page before was killed for
 * memory, and its 100 MB budget alone didn't hold: in lockstep (HOR-8104) every kind of the area comes whatever the bank
 * holds, and an Act V Terror 7 tier's in view stood at 150-220 MB; solo (HOR-8176) a Terror wave's kinds in view are
 * what the act must have (fitPhone's urgent), and an Act V Terror 100 tier's held 120 MB between waves and peaked at
 * 131-151 MB as one came, where iPhones and iPads were killed again at 119-148 MB (HOR-6075, HOR-8164). The HUD says the
 * start is lighter (LIGHTER_LINE); only how it looks, as with artScale: solo the bank still reckons at the run's own
 * size (MonsterBank.reckon), so the field's kinds fit and wait as they would.
 */
export const LIGHTER_SCALE = 0.5;

/**
 * What else may still be in memory as what's required comes past the budget (fitPhone): the bodies' stills and missiles
 * still in flight, never a look's walk and death worn by the field backing off.
 */
const ROOM_SLACK = 4e6;

interface LookEntry {
  modes: Map<string, Anim | 'loading' | 'failed'>;
  sheets: Promise<Record<string, PackedSheet> | null>;
  anims: AnimSet;
  /** Cut down to what its stragglers, bodies or revived monsters play (keepOnly): nothing new spawns with it. */
  trimmed?: boolean;
  /** Its sheets' index didn't come (a failed or stalled request): fetched again with the next retry. */
  sheetsFailed?: boolean;
  /** Modes whose load failed (HOR-698): how often, and when last (performance.now()), for RETRY_AFTER. */
  failures?: Map<string, { tries: number; at: number }>;
}

/**
 * A mode whose load failed (a request that errored or stalled past sprites.ts PAGE_LIMIT, a decode that never came) is
 * asked for again in the background (HOR-698): RETRY_AFTER after its first failure, twice as long after each one
 * after, up to RETRY_MAX apart, for as long as something asks for it. Before, a failure stood for the session: on a
 * busy server the act boss's look stayed out and he fought the whole act as his placeholder shape. RETRY_MAX was a
 * minute until HOR-3890: a line back from a blip left an act's field waiting up to a minute more for its next try.
 */
export const RETRY_AFTER = 5_000;
export const RETRY_MAX = 20_000;
const now = () => performance.now();

/**
 * The budget the bank fits to now: LOOK_BUDGET, or on a phone's lighter start LIGHTER_BUDGET (sessionTrail.ts, HOR-1249),
 * after a session that ended on screen in a run.
 */
export function lookBudget(field: FieldPolicy = DEVICE_FIELD) {
  const budget = budgetOf(field);
  return startsLighter() ? Math.min(LIGHTER_BUDGET, budget) : budget;
}

/** Whether a monster of `look` may come now: its art is in, or the run doesn't wait on art (MonsterBank.lockstep). */
export const artIn = (world: World, look: string | null | undefined) => !look || !!world.monsters.lockstep || !!world.monsters.anims(look);

/** Whether the field still asks for `look`, or the run doesn't go by what it asks (MonsterBank.lockstep). */
export const kept = (world: World, look: string | null | undefined) => !look || !!world.monsters.lockstep || world.monsters.wants(look);

export class MonsterBank {
  /** The run's field policy (FieldPolicy), set as each run starts (Game.ts). */
  field: FieldPolicy = DEVICE_FIELD;
  /** Whether the run's field comes a kind at a time as it fits. */
  get light() {
    return this.field === 'light';
  }
  /**
   * A lockstep run (HOR-1650: a party's, or ?lockstep): what the simulation does never waits on what this machine's
   * bank holds. Every look counts as in (artIn) and wanted (kept), and no monster is let go for its look's sake; the
   * drawing shows a stand-in until the art comes. Solo waits on the art, as before.
   */
  lockstep = false;
  /**
   * The size the run's art is loaded at (artScale, set as each run starts and as a tier's is put back: Game.ts). What's
   * in already stays at its own until it's let go; the budget reckons everything at this one (byteIndex).
   */
  scale = 1;
  /**
   * The size art loads at now: the run's `scale`, and at most half on a phone's lighter start (LIGHTER_SCALE: HOR-8104
   * in a lockstep run, HOR-8176 solo too).
   */
  get size() {
    return this.light && startsLighter() ? Math.min(this.scale, LIGHTER_SCALE) : this.scale;
  }

  /**
   * The size the budget reckons art at (byteIndex, missileBytes, heldBytes): the size it loads at in lockstep, where
   * nothing that plays waits on the art; solo the run's `scale`, as before the lighter start's half size (HOR-8176). A
   * solo light field spawns only kinds the bank asks for, so what fits decides what comes: reckoned at the size it
   * loads at, a lighter start's field would fit four times the kinds and play otherwise. Its memory is a quarter of
   * what's reckoned instead.
   */
  private get reckon() {
    return this.lockstep ? this.size : this.scale;
  }
  private scaledIndex: { scale: number; from: Record<string, Record<string, number>>; index: Record<string, Record<string, number>> } | null = null;

  /** What it fetched, what of it no monster wore, and the most it held (HOR-201). */
  readonly stats = new BankTally();
  private looks = new Map<string, LookEntry>();
  private missiles = new Map<string, MissileAnim | 'loading' | 'failed'>();
  private sounds = new Set<string>();
  private demand: Demand = emptyDemand();
  /** The part of the demand that must load: the act holds its start for it. */
  private required: Demand = emptyDemand();
  /**
   * Looks something outside the field still draws (a Necromancer's revived monster), until a world time; once nothing
   * else asks for one, it keeps only what that plays.
   */
  private holds = new Map<string, number>();
  /** Animations let go of, until no sprite shows them (flush). */
  private releasing: Anim[] = [];
  /** Bodies of dropped looks that lie as a still of their death's last frame (HOR-367), with that still. */
  private stills = new Map<Corpse, Anim>();
  /** Bodies whose still has been asked for: each is cut once. */
  private cutting = new WeakSet<Corpse>();
  /** Stills still being cut (cutStills): the balance harness waits for them as for art loading (HOR-513). */
  cuts = 0;
  private art: Art;

  constructor(art: Art) {
    this.art = art;
  }

  /** Peak decoded bytes of monster art held at once, for the memory budget. */
  get peak() {
    return this.stats.peak;
  }

  /** Decoded bytes of monster art held now. */
  get bytes() {
    return packedPageBytes();
  }

  /**
   * Each look's modes' decoded bytes (monsters.json's index) at the size the budget reckons art at (`reckon`): a quarter
   * of them at half. Undefined until the index is in.
   */
  private byteIndex(): Record<string, Record<string, number>> | undefined {
    const from = monsterData()?.index;
    const reckon = this.reckon;
    if (!from || reckon === 1) return from;
    const scaled = this.scaledIndex;
    if (scaled?.from === from && scaled.scale === reckon) return scaled.index;
    const area = reckon * reckon;
    const index = Object.fromEntries(Object.entries(from).map(([look, modes]) => [look, Object.fromEntries(Object.entries(modes).map(([mode, bytes]) => [mode, Math.round(bytes * area)]))]));
    this.scaledIndex = { scale: reckon, from, index };
    return index;
  }

  /** Gameplay numbers of a monster missile, when extracted. */
  missileInfo(name: string): MonsterMissileInfo | null {
    return monsterData()?.missiles[name] ?? null;
  }

  /**
   * Asks for exactly `required`, plus each of `extras` in turn (most needed first) while the looks it adds fit in
   * LOOK_BUDGET beside the rest; what's missing starts loading, and what's left out goes at the next collect().
   *
   * `field` is the act's field on a phone (stage.ts, FIELD_YIELDS), in its order of need: fitted in that order ahead of
   * the extras, and what of it fits the act holds its start for, as for `required`. The boss comes whatever his size,
   * then as much of the field as fits beside him, and the extras (the elites, the lookahead) only after.
   *
   * On a phone (FIELD_YIELDS) what's new of it all loads only as it fits beside what's in memory now (fitPhone), and
   * `required` waits for room too, unless `late` (stage.ts ROOM_WAIT): `waiting` says it did.
   */
  request(required: Demand, extras: Demand[] = [], field: Demand[] = [], late = false) {
    if (this.light) [this.required, this.demand] = this.fitPhone(required, field, extras, late);
    else {
      this.required = required;
      this.demand = this.fit(required, extras);
    }
    const demand = this.demand;
    // Sounds first: they need no art index. A run's opening monsters' wait for their art (deferred.ts, HOR-201): on a
    // slow connection a MB of them held up the look the run's start waits for.
    const sounds = [...demand.sounds].filter((prefix) => !this.sounds.has(prefix));
    for (const prefix of sounds) this.sounds.add(prefix);
    if (sounds.length) opening.later(() => streamSounds(sounds.filter((prefix) => this.sounds.has(prefix))));
    const index = this.byteIndex();
    if (!index) return;
    for (const [look, modes] of demand.looks) {
      if (!index[look]) continue;
      let entry = this.looks.get(look);
      if (!entry) {
        entry = { modes: new Map(), sheets: fetchSheets(look), anims: {} };
        this.looks.set(look, entry);
      }
      entry.trimmed = false;
      let bytes = 0;
      for (const mode of modes) {
        if (!index[look][mode] || (entry.modes.has(mode) && !retryDue(entry, mode))) continue;
        bytes += index[look][mode];
        if (entry.sheetsFailed) {
          entry.sheetsFailed = false;
          entry.sheets = fetchSheets(look);
        }
        this.loadMode(look, entry, mode);
      }
      this.stats.fetch(look, bytes, this.required.looks.has(look));
    }
    for (const name of demand.missiles) if (!this.missiles.has(name) && !this.art.missiles[name]) this.loadMissile(name);
    const missiles = [...demand.missiles].map((name) => `missile.${name}.`);
    if (missiles.length) opening.later(() => streamSounds(missiles));
  }

  /** Keeps a look loaded until world time `until`, for art drawn outside world.enemies (revived monsters). */
  hold(look: string | null, until: number) {
    if (look) this.holds.set(look, Math.max(until, this.holds.get(look) ?? 0));
  }

  /** Each look's art as a monster raised from a body reads it (raisedArt), made once a look. */
  private raised = new Map<string, AnimSet>();

  /**
   * The art a monster of `look` raised from a body is drawn with (Revive, HOR-6939): whatever the bank holds of the look
   * now, read as it's drawn. The art the body fell in won't do: noted with the body for 3 s, its look may be let go in
   * that time (its last monster fallen, the bodies cut to stills) and loaded anew, and the old pages are freed. A
   * revived monster drew those as solid black boxes ("addressModeU" of null, HOR-8055, the live app's Cow tier). With
   * the look not in the bank it has no art (an online run raises it whatever the bank holds, kept) until it comes again.
   */
  raisedArt(look: string | null | undefined): AnimSet | null {
    if (!look) return null;
    let art = this.raised.get(look);
    if (!art) {
      const now = (): AnimSet => this.looks.get(look)?.anims ?? NO_ART;
      art = new Proxy<AnimSet>(
        {},
        {
          get: (_, mode) => Reflect.get(now(), mode),
          has: (_, mode) => Reflect.has(now(), mode),
          ownKeys: () => Reflect.ownKeys(now()),
          getOwnPropertyDescriptor: (_, mode) => {
            const held = Reflect.getOwnPropertyDescriptor(now(), mode);
            return held && { ...held, configurable: true };
          },
          set: () => false,
          deleteProperty: () => false,
        },
      );
      this.raised.set(look, art);
    }
    return art;
  }

  /**
   * Whether the pose a look is drawn in (WL, else NU) failed to load and waits to be asked for again (HOR-3890): its
   * monsters come as stand-ins meanwhile rather than not at all (stage.ts artReady).
   */
  failed(look: string) {
    const modes = this.looks.get(look)?.modes;
    return !!modes && (modes.get('WL') ?? modes.get('NU')) === 'failed';
  }

  /** Whether a look is loaded or loading in full (not cut down to what stragglers play). */
  has(look: string) {
    const entry = this.looks.get(look);
    return !!entry && !entry.trimmed;
  }

  /** Whether the current demand asks for a look (what's merely still drawn is on its way out). */
  wants(look: string) {
    return this.demand.looks.has(look);
  }

  /**
   * Whether the current demand asks for a missile. One the playing class already holds isn't loaded again here, so the
   * class keeps its own while monsters still want it (classes/art.ts).
   */
  wantsMissile(name: string) {
    return this.demand.missiles.has(name);
  }

  /**
   * A look's animations once all the modes asked of it are in; null while loading, when it isn't extracted, or while
   * the pose it's drawn in (WL, else NU) failed to load and waits to be asked for again (HOR-1185). Before, a look whose
   * walk and neutral had failed came back as a set with neither: every check here passed, and the field's packs, events
   * and broods spawned it as its white placeholder disc until the retry came (spawnEnemy draws a set's WL or NU).
   */
  anims(look: string | null): AnimSet | null {
    if (!look) return null;
    const entry = this.looks.get(look);
    if (!entry || entry.trimmed) return null;
    for (const state of entry.modes.values()) if (state === 'loading') return null;
    if (!entry.modes.size) return null;
    const posed = entry.modes.has('WL') || entry.modes.has('NU');
    return posed && !(entry.anims.WL ?? entry.anims.NU) ? null : entry.anims;
  }

  /** Whether any look or missile is still loading (for a stall's line in COPY DIAGNOSTICS). */
  get loading() {
    for (const entry of this.looks.values()) for (const state of entry.modes.values()) if (state === 'loading') return true;
    for (const state of this.missiles.values()) if (state === 'loading') return true;
    return classMissilesLoading();
  }

  /** True when nothing the act must have is still loading: the act can start. */
  get settled() {
    for (const [look, modes] of this.required.looks) {
      const entry = this.looks.get(look);
      if (!entry) continue;
      for (const mode of modes) if (entry.modes.get(mode) === 'loading') return false;
    }
    for (const name of this.required.missiles) if (this.missiles.get(name) === 'loading') return false;
    return !classMissilesLoading();
  }

  /**
   * `required` with as many of `extras` as fit: each adds the look modes it brings that aren't in yet, and comes only
   * while those, the required ones and whatever else is still held (monsters backing off, bodies, revived monsters) fit
   * in LOOK_BUDGET. Extras already in memory go first, in their order, then new ones: nothing loaded is let go to make
   * room for something merely wanted (it would come back a moment later), only when what's required grows. (A phone's
   * is fitPhone.)
   */
  private fit(required: Demand, extras: Demand[]) {
    const index = this.byteIndex();
    if (!index || !extras.length) return required;
    const demand = copyDemand(required);
    const budget = lookBudget(this.field);
    const asked = new Set([...required.looks.keys(), ...extras.flatMap((extra) => [...extra.looks.keys()])]);
    let bytes = lookBytes(index, required.looks);
    for (const [look, entry] of this.looks) if (!asked.has(look)) for (const mode of entry.modes.keys()) bytes += index[look]?.[mode] ?? 0;
    const inMemory = (extra: Demand) =>
      [...extra.looks].every(([look, modes]) => {
        const entry = this.looks.get(look);
        return [...modes].every((mode) => !index[look]?.[mode] || (entry && !entry.trimmed && entry.modes.has(mode)));
      });
    const held = extras.filter(inMemory);
    for (const extra of [...held, ...extras.filter((extra) => !held.includes(extra))]) {
      let more = 0;
      for (const [look, modes] of extra.looks) for (const mode of modes) if (!demand.looks.get(look)?.has(mode)) more += index[look]?.[mode] ?? 0;
      if (more && bytes + more > budget) continue;
      bytes += more;
      mergeDemand(demand, extra);
    }
    return demand;
  }

  /**
   * Whether the last request held back looks of what it must have, for room (fitPhone): the act boss's art while the
   * field still in memory gives way to it, or an area's commonest kind while the one she left does.
   */
  waiting = false;

  /** Looks warm() has fetched the files of, once a bank each. */
  private warmed = new Set<string>();

  /** Looks monsters in view wear, as of the last see(). */
  private worn = new Set<string>();
  /** Looks monsters in view are drawn as their placeholder for want of, as of the last see(): its own colours or its kind's. */
  private looking = new Set<string>();
  /** When a look was last on screen (world time), worn or wanted by a monster in view: fitPhone lets go of the stalest first. */
  private drawnAt = new Map<string, number>();
  /** The world time of the last see(). */
  private seenAt = -Infinity;

  /**
   * Notes what's on screen (HOR-8104), for the next request on a light field (fitPhone): the looks monsters in view wear,
   * and those they're drawn as their placeholder for want of, the player is looking at; and when each look was last on
   * screen. The Director calls it each second before it asks (stage.ts requestAssets).
   */
  see(world: World) {
    const index = this.byteIndex();
    this.worn.clear();
    this.looking.clear();
    this.seenAt = world.time;
    const { halfW, halfH } = world.view;
    for (const e of world.enemies) {
      if (e.dead || !e.type.look || Math.abs(e.x - world.player.x) >= halfW || Math.abs(e.y - world.player.y) >= halfH) continue;
      if (e.look !== null && (e.anims?.WL ?? e.anims?.NU)) {
        this.drawnAt.set(e.look, world.time);
        // (One backing off is on its way out: what it wears goes with it, not into the plan.)
        if (!e.retiring) this.worn.add(e.look);
        continue;
      }
      if (e.retiring || e.rank === 'breakable') continue;
      // Its own colours where they were extracted, else its kind's (stage.ts askForPlaceholders' choice).
      const look = e.dressAs && index?.[e.dressAs] ? e.dressAs : e.type.look;
      if (!index?.[look]) continue;
      this.looking.add(look);
      this.drawnAt.set(look, world.time);
    }
    for (const look of this.drawnAt.keys()) if (!this.looks.has(look) && !this.looking.has(look)) this.drawnAt.delete(look);
  }

  /**
   * Fetches the files of `demand`'s looks ahead without decoding them (HOR-3319), so that when they're asked for they
   * come from the browser's cache: d2/ files are kept for good under their hash (deploy/Caddyfile.d2survivors). On a
   * phone a Terror tier's boss can't be held beside its ninth wave's field (Diablo is 137 MB decoded, past a lighter
   * start's whole bank), so his art is asked for only once the wave is done; his download (Diablo's 7 MB) goes ahead.
   */
  warm(demand: Demand) {
    for (const [look, modes] of demand.looks) {
      if (this.warmed.has(look) || this.looks.has(look)) continue;
      this.warmed.add(look);
      void fetchSheets(look).then((sheets) => {
        for (const mode of modes)
          for (const file of sheets?.[mode]?.pages ?? []) {
            // (A page drawn from another in other colours is that page's PNG: sprites.ts fetchRecolored.)
            const recolor = sheets?.[mode]?.recolors?.[file];
            void fetch(recolor ? d2Url(recolor.base, '', { png: true }) : d2Url(file))
              .then((response) => response.body?.pipeTo(new WritableStream()))
              .catch(() => {});
          }
      }, () => {});
    }
  }

  /**
   * On a phone (FIELD_YIELDS, HOR-1249): what the act must have and what it would like, fitted by two counts.
   *
   * - **The plan:** what the bank means to hold (`required`, then the field in its order, then the extras, the ones in
   *   memory first), their missiles too, stays within the budget. A part that fits the plan keeps its room in it while
   *   it waits to load, so what it's to take the place of (the area behind her, the field before the boss) is let go
   *   and doesn't come back meanwhile.
   * - **Memory:** nothing new starts loading unless it fits beside everything held now (heldBytes): with the looks the
   *   plan no longer asks for that monsters backing off and bodies still wear, what's let go and waits for its sprites,
   *   the missiles and the stills. In a browser those took a lighter start's 100 MB bank to 102-120 MB as the field
   *   changed, and with Diablo's art to 184-193 MB, where he alone is 154.
   *
   * `required` comes whatever its size, the act boss's 140 MB too, but once what else is in memory has given way to it:
   * until then its looks that aren't in wait (`waiting`), unless `late`. But what's on screen (see, HOR-8104) never
   * waits: the looks monsters in view are drawn as their placeholder for want of come now, what nothing on screen wears
   * or wants giving way to them, the longest off screen first; and in lockstep the looks monsters in view wear are
   * required too. Returns what's required and what's asked.
   */
  private fitPhone(required: Demand, field: Demand[], extras: Demand[], late: boolean): [Demand, Demand] {
    const index = this.byteIndex();
    this.waiting = false;
    if (!index) return [required, required];
    const budget = lookBudget(this.field);
    const heldModes = (look: string) => {
      const entry = this.looks.get(look);
      return entry && !entry.trimmed ? entry.modes : null;
    };
    const inMemory = (look: string, mode: string) => {
      const state = this.looks.get(look)?.modes.get(mode);
      return state !== undefined && state !== 'failed';
    };
    const missileHeld = (name: string) => {
      const state = this.missiles.get(name);
      return (state !== undefined && state !== 'failed') || !!this.art.missiles[name];
    };
    // The bytes `part` adds to `into`: all of them (the plan), or only those not in memory either (what it loads).
    const adds = (part: Demand, into: Demand | null, loads: boolean) => {
      let bytes = 0;
      for (const [look, modes] of part.looks)
        for (const mode of modes) if (!into?.looks.get(look)?.has(mode) && !(loads && inMemory(look, mode))) bytes += index[look]?.[mode] ?? 0;
      for (const name of part.missiles) if (!into?.missiles.has(name) && !(loads && missileHeld(name))) bytes += this.missileBytes(name);
      return bytes;
    };
    // What's on screen (see, HOR-8104). In lockstep the monsters in view stand in their looks whatever the field asks
    // for (HOR-7938 keeps a look whole while one does): those looks are what the act must have, so the plan holds them
    // first and lets go of the field's kinds that aren't on screen, rather than counting them as something else in
    // memory the field fits beside. (Solo, a monster of a look the field no longer asks for backs off and goes.)
    const looking = this.looking;
    if (this.lockstep && this.worn.size) {
      required = copyDemand(required);
      for (const look of this.worn) {
        const modes = heldModes(look);
        if (modes) addLook(required, look, [...modes].filter(([, state]) => state !== 'failed').map(([mode]) => mode));
      }
    }
    // The looks the player is looking at, monsters in view drawn as their placeholder for want of them, never wait for
    // room: they come now, and what's not on screen gives way to them (below).
    const urgent = emptyDemand();
    for (const [look, modes] of required.looks) if (looking.has(look)) addLook(urgent, look, [...modes]);
    let memory = this.heldBytes(index);
    const need = adds(required, null, false);
    const demand = emptyDemand();
    const coming = adds(required, null, true);
    const urgentComing = adds(urgent, null, true);
    // What's in memory besides what's required: the field, missiles and bodies it would come beside. Past the budget
    // on its own (the act boss), it comes once no look of the field is left in memory, but for a body's still or a
    // missile in flight (ROOM_SLACK).
    const besides = memory - (need - coming);
    let looksBesides = pagesBytes(this.releasing) * this.reckoning();
    for (const [look, entry] of this.looks) if (!required.looks.has(look)) looksBesides += modeBytes(index, look, [...entry.modes].filter(([, state]) => state !== 'failed').map(([mode]) => mode));
    const crowded = need > budget ? looksBesides > 0 || besides > ROOM_SLACK : besides + need > budget;
    if (coming > urgentComing && !late && crowded) {
      // It waits for room: what of it is in memory whole stays; its missiles and sounds come (small, and the act's
      // mods' are among them). Whole but for modes whose load failed, which wait for their retry, not for room
      // (HOR-6425): dropped for a failed A2, the look a tier's Nihlathak stood in went, and he backed off, key and all.
      this.waiting = true;
      const failed = (look: string, mode: string) => this.looks.get(look)?.modes.get(mode) === 'failed';
      for (const [look, modes] of required.looks) {
        if (urgent.looks.has(look)) continue;
        const kept = [...modes].filter((mode) => !failed(look, mode));
        if (kept.length < modes.size && !kept.some((mode) => index[look]?.[mode] && inMemory(look, mode))) continue;
        if (kept.every((mode) => !index[look]?.[mode] || inMemory(look, mode))) addLook(demand, look, kept);
      }
      mergeDemand(demand, urgent);
      for (const name of required.missiles) demand.missiles.add(name);
      for (const key of required.sounds) demand.sounds.add(key);
      memory += urgentComing + adds({ ...emptyDemand(), missiles: required.missiles }, null, true);
    } else {
      mergeDemand(demand, required);
      memory += coming;
    }
    // Room for what the player is looking at: past the budget with it, the looks in memory that nothing on screen
    // wears or wants and nothing required asks for are let go, the longest off screen first (drawnAt), until it fits.
    // What the field and the extras would keep of them waits (stale), and collect frees them this same second.
    const stale = new Set<string>();
    if (urgentComing && memory > budget) {
      const off = [...this.looks.keys()].filter((look) => !required.looks.has(look) && this.drawnAt.get(look) !== this.seenAt);
      off.sort((a, b) => (this.drawnAt.get(a) ?? -Infinity) - (this.drawnAt.get(b) ?? -Infinity));
      let freed = 0;
      for (const look of off) {
        if (memory - freed <= budget) break;
        stale.add(look);
        freed += modeBytes(index, look, [...this.looks.get(look)!.modes].filter(([, state]) => state !== 'failed').map(([mode]) => mode));
      }
    }
    // The plan reserves the whole of what's required, waiting or not.
    const plan = copyDemand(required);
    let planned = need;
    const take = (part: Demand) => {
      if (stale.size && [...part.looks.keys()].some((look) => stale.has(look))) return false;
      const more = adds(part, plan, false);
      if (more && planned + more > budget) return false;
      planned += more;
      mergeDemand(plan, part);
      const loads = adds(part, demand, true);
      // (Nothing new while what's required waits: it has the first of the room as it frees.)
      if (loads && (this.waiting || memory + loads > budget)) return false;
      memory += loads;
      mergeDemand(demand, part);
      return true;
    };
    for (const part of field) take(part);
    const fieldDemand = copyDemand(demand);
    const whole = (part: Demand) => [...part.looks].every(([look, modes]) => [...modes].every((mode) => !index[look]?.[mode] || !!heldModes(look)?.has(mode)));
    const held = extras.filter(whole);
    for (const extra of [...held, ...extras.filter((extra) => !held.includes(extra))]) take(extra);
    return [fieldDemand, demand];
  }

  /**
   * Decoded bytes in memory now (fitPhone): each look's modes loaded or loading (by the index), what's let go and waits
   * for its sprites, the missiles (those loading by their sheets) and the bodies' stills.
   */
  private heldBytes(index: Record<string, Record<string, number>>) {
    let bytes = 0;
    for (const [look, entry] of this.looks) for (const [mode, state] of entry.modes) if (state !== 'failed') bytes += index[look]?.[mode] ?? 0;
    for (const [name, state] of this.missiles) if (state === 'loading') bytes += this.missileBytes(name);
    return bytes + this.otherBytes();
  }

  /** A monster missile's decoded bytes before it's in: its pages, each as far as its frames reach. */
  private missileBytes(name: string) {
    const held = this.missiles.get(name);
    if (held && typeof held === 'object') return pagesBytes([held]) * this.reckoning();
    const info = this.missileInfo(name);
    if (!info) return 0;
    const reach = info.pages.map(() => [0, 0]);
    for (let i = 0; i + 4 < info.frames.length; i += 7) {
      const page = reach[info.frames[i]];
      if (!page) continue;
      page[0] = Math.max(page[0], info.frames[i + 1] + info.frames[i + 3]);
      page[1] = Math.max(page[1], info.frames[i + 2] + info.frames[i + 4]);
    }
    // At the size the budget reckons (artScale, reckon).
    return reach.reduce((sum, [w, h]) => sum + w * h * 4, 0) * this.reckon * this.reckon;
  }

  /** What a page's bytes as loaded count for in the budget: 4 for a solo lighter start's half-size art (reckon), else 1. */
  private reckoning() {
    const ratio = this.reckon / this.size;
    return ratio * ratio;
  }

  /** Decoded bytes of the monster missiles and bodies' stills the bank holds (their pages, each counted once). */
  private otherBytes() {
    const anims: Anim[] = [...this.stills.values(), ...this.releasing];
    for (const state of this.missiles.values()) if (typeof state === 'object') anims.push(state);
    return pagesBytes(anims) * this.reckoning();
  }

  /**
   * Frees looks and missiles nobody asked for once nothing draws them; lets off-screen monsters of dropped looks go.
   * A dropped look that monsters backing off or bodies on the ground still draw keeps only what they can still play
   * (a walk away, a death, what's showing), so a horde slow to leave doesn't hold its attacks and casts too.
   */
  collect(world: World) {
    const { player } = world;
    const offscreen = fieldRadius(world.view) + 60;
    const busy = new Map<string, Enemy[]>();
    // In lockstep, the looks its monsters still stand in (HOR-7938).
    const fighting = new Set<string>();
    for (const e of world.enemies) {
      if (e.look && !e.dead) this.stats.wear(e.look);
      if (e.dead || !e.look || this.demand.looks.has(e.look)) continue;
      // In lockstep the monsters stay whatever this machine's bank drops: they're the party's (artIn). They never back
      // off or go off-screen, so they fight on in their look, kept whole below.
      if (this.lockstep) {
        fighting.add(e.look);
        continue;
      }
      // Even a super unique backs off once nothing asks for it (stage.ts lets go of elites left behind); act bosses stay,
      // and on a phone so does what falls in a cleared act's wave (stage.ts toFall), which asks for its field no more
      // (FIELD_YIELDS): each still leaves its experience gem.
      const elite = e.rank === 'actBoss' || (this.light && e.fallsAt !== undefined);
      if (!elite && SimMath.hypot(e.x - player.x, e.y - player.y) > offscreen) {
        e.dead = true;
        e.sprite.destroy();
        continue;
      }
      if (!elite) e.retiring = true;
      const list = busy.get(e.look) ?? busy.set(e.look, []).get(e.look)!;
      list.push(e);
    }
    // What's held only for revived monsters, for the tally (HOR-308).
    const index = this.byteIndex();
    // Every texture a sprite in the world shows now, worked out once when something asks.
    let shown: Set<Texture> | undefined;
    const showing = () => (shown ??= shownTextures(world));
    let holding = 0;
    for (const [look, entry] of this.looks) {
      if (this.demand.looks.has(look) || [...entry.modes.values()].includes('loading')) continue;
      // A lockstep run's monster still standing in it (HOR-7938): the look stays whole, attacks and casts too, till the
      // last of them has fallen. Let go or cut to a walk and a death (keepOnly, for monsters backing off), online
      // monsters fought on as white discs: "let go while a zombie1 wearing it stands", then "(cut down)".
      if (fighting.has(look)) continue;
      const held = (this.holds.get(look) ?? 0) > world.time;
      if (!held) this.holds.delete(look);
      const anims = new Set(Object.values(entry.anims));
      const standing = busy.get(look) ?? [];
      if (held || standing.length || world.corpses.some((c) => !c.dead && (anims.has(c.anim) || (c.lying && anims.has(c.lying))))) {
        // A fallen act boss's body keeps only its death (DT) while it falls: his whole look would otherwise stay into
        // the next act, Diablo's 131 MB as Act V's first monsters load. Once fallen, it and every other body lie as a
        // still of the one frame they show, and the death goes too.
        this.cutStills(world, anims);
        this.keepOnly(entry, world, standing, held, showing);
        if (held) holding += modeBytes(index, look, entry.modes.keys());
        continue;
      }
      for (const anim of anims) if (anim) this.release(anim);
      this.looks.delete(look);
      this.stats.drop(look);
      // Worn still by a monster the bank didn't count (flush keeps it for that one): noted once, to find who (HOR-1249).
      const wearer = world.enemies.find((e) => !e.dead && e.anims === entry.anims);
      if (wearer && !this.uncounted.has(look)) {
        this.uncounted.add(look);
        diagnostics.note('warn', `monster bank: ${look} let go while a ${wearer.kind} wearing it stands (look ${wearer.look ?? 'none'})`);
      }
    }
    for (const [name, state] of this.missiles) {
      if (this.demand.missiles.has(name) || state === 'loading') continue;
      if (state !== 'failed') {
        if (world.hostiles.some((m) => !m.dead && m.anim === state) || world.missiles.some((m) => !m.dead && m.anim === state)) continue;
        if (this.art.missiles[name] === state) delete this.art.missiles[name];
        this.release(state);
      }
      this.missiles.delete(name);
    }
    const dropped = [...this.sounds].filter((prefix) => !this.demand.sounds.has(prefix));
    for (const prefix of dropped) this.sounds.delete(prefix);
    if (dropped.length) unloadSounds(dropped.flatMap((prefix) => soundKeys(prefix)));
    // A still goes with its body (faded, taken, or swept off with the act's field).
    const lying = new Set(world.corpses);
    for (const [c, still] of this.stills) {
      if (!c.dead && lying.has(c) && c.anim === still) continue;
      this.stills.delete(c);
      this.release(still);
    }
    this.stats.holding(world.act, holding);
    this.notePeak(world.act);
    this.flush(world, shown);
  }

  /**
   * Gives each body of these animations that has fallen (it shows its death's last frame, which it shows until it's
   * gone) a still of that frame (HOR-367): the same pixels on a page of their own, a few KB, where its look's whole
   * death is 2 to 10 MB (every direction's every frame) and would otherwise stay up to CORPSE_STAY for it. Only for
   * looks the field no longer asks for: a body of one the field still wears keeps its death, as Revive, a shaman's
   * raising and the Druid's vines only take those, and the look holds its death anyway.
   */
  private cutStills(world: World, anims: Set<Anim | undefined>) {
    for (const c of world.corpses) {
      if (c.dead || !anims.has(c.anim) || this.cutting.has(c)) continue;
      const from = c.anim;
      const { direction } = c;
      const last = from.framesPerDirection - 1;
      if (c.sprite.destroyed || c.sprite.texture !== from.frames[direction]?.[last]) continue;
      this.cutting.add(c);
      this.cuts++;
      void cutOutFrame(from, direction, last).then(
        (still) => {
          this.cuts--;
          if (!still) return;
          if (c.dead || c.anim !== from || c.sprite.destroyed || !world.corpses.includes(c)) return unloadAnim(still);
          c.anim = still;
          c.sprite.texture = still.frames[direction][last];
          this.stills.set(c, still);
        },
        () => void this.cuts--,
      );
    }
  }

  /** What became of a look's loads, for the diagnostics (HOR-2626): in, loading, failed and how often, or not asked for. */
  stateOf(look: string) {
    const entry = this.looks.get(look);
    if (!entry) return 'not asked for';
    const failed = [...entry.modes].filter(([, state]) => state === 'failed').map(([mode]) => `${mode} ×${entry.failures?.get(mode)?.tries ?? 1}`);
    if (failed.length) return `failed: ${failed.join(', ')}`;
    if ([...entry.modes.values()].includes('loading')) return 'loading';
    return entry.trimmed ? 'cut down' : 'in';
  }

  /** Looks whose loads failed, noted once each (HOR-2626): a report then says why its monsters are placeholders. */
  private failedNoted = new Set<string>();

  /** Looks let go while a monster the bank didn't count still wore them, noted once each. */
  private uncounted = new Set<string>();

  /** The act (world.act) as of the last collect, for the tally's peaks. */
  private act = 0;

  private notePeak(act = this.act) {
    this.act = act;
    this.stats.hold(act, this.bytes);
  }

  /** Lets an animation go once no sprite shows it any more (see flush). */
  private release(anim: Anim) {
    this.releasing.push(anim);
  }

  /**
   * Unloads the released animations no sprite in the world still shows, nor any monster or body still wears.
   * Something outside the bank's view may still draw one for a while (Duriel's Holy Freeze under him as he falls,
   * through the next act's loading, when the field doesn't update), and a texture whose atlas page is gone takes the
   * renderer down; it waits for the next collect. And what a monster standing still wears (its AnimSet, `e.anims`)
   * waits too (HOR-1249): the frame it shows now is only what it draws this frame, and its next walk step comes after
   * the bank has had its say. The smoke gate caught that on a phone at Andariel's death, cr_lancer3-WL drawn 5 ms after
   * it was freed, once the field gave way to her. A mode the bank lets go of a look still worn is taken out of its
   * AnimSet first (keepOnly), so no one wears that; what's left worn is a monster the bank didn't count.
   */
  private flush(world: World, shown = shownTextures(world)) {
    if (!this.releasing.length) return;
    const worn = wornAnims(world);
    const waiting: Anim[] = [];
    for (const anim of this.releasing) {
      if (shows(anim, shown) || worn.has(anim)) waiting.push(anim);
      else unloadAnim(anim);
    }
    this.releasing = waiting;
  }

  /**
   * Lets go of a look's modes except those a body on the ground still plays and, for its monsters still standing
   * (backing off), their walk and death and whatever they're playing or showing now; and, while a revived
   * monster is held (`held`), what minions.ts plays for it. Its rise (S1) only while one is rising (`shown`): nothing is
   * raised of a look the field no longer asks for (Revive and Conversion take only those it does), so once the last has
   * risen its rise is drawn no more.
   */
  private keepOnly(entry: LookEntry, world: World, standing: Enemy[], held: boolean, shown: () => Set<Texture>) {
    // A body still playing its death holds the DD it will lie in too (HOR-3018: the smoke gate caught a body drawing a
    // DD the bank had let go of).
    const keep = new Set(world.corpses.flatMap((c) => (c.dead ? [] : c.lying ? [c.anim, c.lying] : [c.anim])));
    const showing = new Set(standing.map((e) => e.sprite.texture));
    for (const e of standing) if (e.anim) keep.add(e.anim);
    for (const [mode, anim] of Object.entries(entry.anims)) {
      if (!anim || keep.has(anim) || (held && REVIVED_MODES.has(mode) && (mode !== 'S1' || shows(anim, shown())))) continue;
      if (standing.length && (RETIRING_MODES.has(mode) || anim.frames.some((row) => row.some((frame) => showing.has(frame))))) continue;
      this.release(anim);
      delete entry.anims[mode];
      entry.modes.delete(mode);
      entry.trimmed = true;
    }
  }

  private loadMode(look: string, entry: LookEntry, mode: string) {
    entry.modes.set(mode, 'loading');
    // At the run's size as it's asked for (artScale).
    const scale = this.size;
    const failed = (error?: unknown) => {
      entry.modes.set(mode, 'failed');
      const failures = (entry.failures ??= new Map());
      failures.set(mode, { tries: (failures.get(mode)?.tries ?? 0) + 1, at: now() });
      // Into the diagnostics once a look (HOR-2626): the reports of white discs said "No errors or warnings".
      if (this.failedNoted.has(look)) return;
      this.failedNoted.add(look);
      diagnostics.note('warn', `monster art: ${look} ${mode} didn't load (${error instanceof Error ? error.message : error ? String(error) : 'no sheet'}), asked for again in ${RETRY_AFTER / 1000} s`);
    };
    void entry.sheets
      .then(
        (sheets) => (sheets?.[mode] ? loadPackedAnim(sheets[mode], scale) : null),
        // Why it didn't come goes into the diagnostics (HOR-3890: they said "no sheet" for a request that stalled).
        (error: unknown) => {
          entry.sheetsFailed = true;
          throw error;
        },
      )
      .then((anim) => {
        // Dropped while loading: let it go straight away.
        if (this.looks.get(look) !== entry) {
          if (anim) unloadAnim(anim);
          return;
        }
        if (!anim) return failed();
        entry.modes.set(mode, anim);
        entry.failures?.delete(mode);
        entry.anims[mode] = anim;
        this.notePeak();
      })
      .catch(failed);
  }

  private loadMissile(name: string) {
    const info = this.missileInfo(name);
    if (!info) return;
    this.missiles.set(name, 'loading');
    void loadMonsterMissile(info, this.size)
      .then((anim) => {
        this.missiles.set(name, anim ?? 'failed');
        if (anim && !this.art.missiles[name]) this.art.missiles[name] = anim;
      })
      .catch(() => this.missiles.set(name, 'failed'));
  }
}

/** A look's art while the bank holds none of it (raisedArt). */
const NO_ART: AnimSet = Object.freeze({});

/** What a monster backing off still plays: its walk away and its death (enemies.ts goes without a hit or idle). */
const RETIRING_MODES = new Set(['WL', 'DT']);
/** What a revived monster plays (minions.ts): rising, standing, walking, its attack, its death. */
const REVIVED_MODES = new Set(['S1', 'NU', 'WL', 'A1', 'DT']);

/** Every texture a sprite in the world shows now. */
function shownTextures(world: World) {
  // The whole stage, every kind of holder (HOR-994): the units' shadows are drawn outside the world layer.
  return heldTextures(world.stage ?? world.layer);
}

/** Every animation a monster still standing, or a body still lying, can show next: its AnimSet's, its own. */
function wornAnims(world: World) {
  const worn = new Set<Anim>();
  for (const e of world.enemies) {
    if (e.dead) continue;
    if (e.anim) worn.add(e.anim);
    for (const anim of Object.values(e.anims ?? {})) if (anim) worn.add(anim);
  }
  for (const c of world.corpses) {
    if (c.dead) continue;
    worn.add(c.anim);
    if (c.lying) worn.add(c.lying);
  }
  return worn;
}

/** Decoded bytes of these animations' pages, each counted once. */
function pagesBytes(anims: Anim[]) {
  const sources = new Set<Texture['source']>();
  for (const anim of anims) for (const row of anim.frames) for (const frame of row) sources.add(frame.source);
  let bytes = 0;
  for (const source of sources) bytes += source.pixelWidth * source.pixelHeight * 4;
  return bytes;
}

/** Whether a sprite shows one of an animation's frames. */
function shows(anim: Anim, shown: Set<Texture>) {
  return anim.frames.some((row) => row.some((frame) => shown.has(frame)));
}

/** Whether a failed mode of a look is due to be asked for again (RETRY_AFTER, doubling to RETRY_MAX). */
function retryDue(entry: LookEntry, mode: string) {
  if (entry.modes.get(mode) !== 'failed') return false;
  const failure = entry.failures?.get(mode);
  return !!failure && now() - failure.at >= Math.min(RETRY_MAX, RETRY_AFTER * 2 ** (failure.tries - 1));
}

/** A JSON file; a download that stalls for PAGE_LIMIT is given up on (HOR-698), and the promise rejects with why. */
const fetchJson = <T>(url: string): Promise<T> => fetchBlob(url, PAGE_LIMIT).then(async (blob) => JSON.parse(await blob.text()) as T);

/**
 * A look's sheets, with the pages of it that are another page in other colours, where the build found some (HOR-706:
 * recolor.ts draws them from that page). Without the build's list (a preview on the live site's d2/, an older server)
 * each page loads as its own file.
 */
function fetchSheets(look: string): Promise<Record<string, PackedSheet> | null> {
  const sheets = fetchJson<Record<string, PackedSheet>>(d2Url(`sprites/monsters/${look}.json`));
  const found = recolored(look)
    ? Promise.all([sheets, fetchJson<Record<string, PageRecolor>>(d2Url(`recolors/${look}.json`)).catch(() => null)]).then(([found, pages]) => {
        if (pages) for (const sheet of Object.values(found)) sheet.recolors = pages;
        return found;
      })
    : sheets;
  // A failure is each mode's to note (loadMode), whichever asks: none unhandled meanwhile.
  found.catch(() => {});
  return found;
}

export function emptyDemand(): Demand {
  return { looks: new Map(), missiles: new Set(), sounds: new Set() };
}

function copyDemand(demand: Demand): Demand {
  const copy = emptyDemand();
  mergeDemand(copy, demand);
  return copy;
}

/** Adds everything `from` asks for to `into`. */
export function mergeDemand(into: Demand, from: Demand) {
  for (const [look, modes] of from.looks) addLook(into, look, [...modes]);
  for (const name of from.missiles) into.missiles.add(name);
  for (const id of from.sounds) into.sounds.add(id);
}

/** Decoded bytes of these modes of a look (monsters.json's index). */
function modeBytes(index: Record<string, Record<string, number>> | undefined, look: string, modes: Iterable<string>) {
  let bytes = 0;
  for (const mode of modes) bytes += index?.[look]?.[mode] ?? 0;
  return bytes;
}

/** Decoded bytes of these looks' modes (monsters.json's index). */
function lookBytes(index: Record<string, Record<string, number>>, looks: Map<string, Set<string>>) {
  let bytes = 0;
  for (const [look, modes] of looks) for (const mode of modes) bytes += index[look]?.[mode] ?? 0;
  return bytes;
}

/** How a monster comes, for what it brings along (demandType). */
export interface Coming {
  /** Its own look: a super unique's colours. */
  look?: string | null;
  /**
   * An elite already standing: its minions have come or not, and its brood stops at what it spawns itself (Coldworm
   * keeps her Sand Maggots, not their eggs and young, once the Far Oasis is behind).
   */
  self?: boolean;
  /**
   * Who comes with it, as stage.ts spawns them: its party, at the head of a field pack ('pack', the default); up to this
   * many minions, as a unique or super unique; or none ('alone': an act boss, a ring or swarm, what's raised or laid).
   */
  leads?: 'pack' | 'alone' | number;
}

/**
 * Adds a monster type to a demand: its look and modes, missiles (with what they burst into), sounds, what it spawns,
 * and the minions it comes with. Only looks some monster will wear (HOR-309): a unique's second minion type, which D2
 * never spawns with it (Witch Doctor Endugu's blowgun Soul Killers), and a super unique's kind look when no minion of its
 * kind comes (Griswold, Coldworm, Wyand Voidbringer) were fetched and never drawn. A field pack's leader brings both its
 * minion types, as D2 takes turns between them (a Flayer Shaman's party, HOR-321); a pack whose party is more of its
 * kind (the Fallen, Scarabs, Flayers, HOR-323) only its own look.
 */
export function demandType(demand: Demand, id: string, coming: Coming = {}, seen = new Set<string>(), brood = true) {
  if (seen.has(id)) return;
  seen.add(id);
  const { look, self = false, leads = 'pack' } = coming;
  const type: MonsterType = monsterType(id);
  addLook(demand, look ?? type.look, type.modes);
  // A super unique wears its own colours, loaded ahead of it with its event; its kind's look too when its own colours
  // weren't extracted (spawnEnemy falls back to it).
  if (look && look !== type.look && !self && !monsterData()?.index[look]) addLook(demand, type.look, type.modes);
  for (const name of type.missiles) addMissile(demand, name);
  // And what plays over it as it dies (HOR-4954).
  for (const name of type.death ?? []) addMissile(demand, name);
  // A monster without a monsounds set sounds like its hand-tuned kind (enemies.ts monsterSound).
  demand.sounds.add(type.sound ? `mon.${type.sound}.` : `${type.art}.`);
  if (type.uniqueSound) demand.sounds.add(`mon.${type.uniqueSound}.`);
  // What it keeps raising or laying comes along even for an elite already standing (Blood Raven's zombies), each alone.
  if (type.spawns && brood) demandType(demand, type.spawns, { leads: 'alone' }, seen, !self);
  // And what its skills raise (Diablo's Bone Prison).
  for (const summon of type.summons) demandType(demand, summon, { leads: 'alone' }, seen);
  if (self) return;
  const minions = leads === 'pack' ? partyKinds(type) : typeof leads === 'number' && leads > 0 ? [uniqueMinionKind(type)] : [];
  for (const minion of minions) {
    // Minions of its own kind wear the kind's look, not its colours (Rakanishu's Carvers, Geleb Flamefinger's council).
    if (minion === id) addLook(demand, type.look, type.modes);
    else demandType(demand, minion, { leads: 'alone' }, seen);
  }
}

function addLook(demand: Demand, look: string | null, modes: string[]) {
  if (!look) return;
  const set = demand.looks.get(look) ?? demand.looks.set(look, new Set()).get(look)!;
  for (const mode of modes) set.add(mode);
}

/** Adds a missile and everything it links to (explosions, sub-missiles, overlays). */
export function addMissile(demand: Demand, name: string) {
  if (demand.missiles.has(name)) return;
  const info = monsterData()?.missiles[name];
  if (!info) return;
  demand.missiles.add(name);
  for (const link of info.links ?? []) addMissile(demand, link);
}
