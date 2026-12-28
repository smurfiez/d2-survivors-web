import { SimMath } from './simMath.ts';
import { simRandom } from './simRandom.ts';
import { Sprite } from 'pixi.js';
import { ACT_LENGTH, ACTS, phaseAt, stageOf, type ActDef, type Phase, type StageDef, type StageEvent } from './acts/index.ts';
import { FARM_ACT, type FarmLevel } from './acts/cows.ts';
import { FIRESTORM_FLAME, wearsFirestorm } from './gearHooks.ts';
import { isCursed } from './afflictions.ts';
import { ambienceArea } from './areas.ts';
import { bossArrives, DIABLO_SOUNDS, diabloArrives, loadRunSounds, play, playAmbience, playMusic, tauntKey } from './audio.ts';
import { fieldPack, monsterData, monsterType, packDebt, partyKinds, uniqueMinionKind } from './bestiary.ts';
import { waveDelay } from './actPortal.ts';
import { canHurt, championPack, damageEnemy, fallAtActEnd } from './combat.ts';
import { DEBUG, MAX_ENEMIES } from './config.ts';
import { opening } from './deferred.ts';
import { diagnostics } from './diagnostics.ts';
import { CONTINUED_BOSS, continuedRun, densityClock, DIFFICULTY, phaseMonsters, type Difficulty } from './difficulty.ts';
import { spawnMissile } from './effects.ts';
import { dress, dressed, mount, offscreenPoint, spawnEnemy, UBER_RESISTS_AS } from './enemies.ts';
import { FIELD_RADIUS, fieldRadius, inField, viewEdge } from './reach.ts';
import { countField, fieldMinimum, FLOORS, GENTLE, TIER_FLOOR, LEFT_BEHIND, lull, opensThick, openingBatch, openingFloor, openingRangedCap, rangedCap, rangedFull } from './field.ts';
import { COSMETIC_SHEETS } from './cosmetics.ts';
import { addMissile, artIn, demandType, emptyDemand, loadClassMissile, mergeDemand, MOD_MISSILES, type Demand } from './monsterBank.ts';
import { OVERLAY_SHEETS } from './monsterAuras.ts';
import { HERO_OVERLAY_SHEETS } from './playerAfflictions.ts';
import { missileFrame } from './missiles.ts';
import { clearHostileMissiles } from './monsterMissiles.ts';
import { NORMAL_PACE, packRate, paceShare } from './elitePacks.ts';
import { minionMods, RANDOM_UNIQUE_MINIONS, randomMods, randomUniqueMods, randomUniqueName, rollsUnique, type RollsOn } from './randomUniques.ts';
import { farewell, greeting, SMITHS, type SmithId } from './smith.ts';
import { allPossessed, eliteMods, hordeMods, packShare } from './terrorAffixes.ts';
import { craftClock, craftPacks, craftWaveLoot, craftWaves, smithsCome, smithsDemand, smithsFor } from './craftRun.ts';
import { elitesStanding, fieldOf, holdingBoss, lastWave, lastWaveOn, nextWave, refusedOut, standingCount, standingWeight, startWaves, trashWeight, waveBatchNow, waveClock, waveDue, WAVES, type Waves } from './terrorWaves.ts';
import { MAX_ITEM_LEVEL } from './pickups.ts';
import { THIEF_KIND } from './thief.ts';
import { KRAMPUS_KIND } from './krampus.ts';
import { CLONE_KIND, CLONE_LIFE, CLONE_NAME, CLONE_STAND_IN, cloneLevel } from './clone.ts';
import { keyHolderHere, keyOf, uberLevel } from './pandemonium.ts';
import { primesDemand, UberTristram } from './uberTristram.ts';
import { TRAINING_ACT, TRAINING_AREA, updateTraining } from './trainingGround.ts';
import type { Enemy, EnemyKind, World } from './types.ts';

export { ACT_LENGTH, ACTS };

const PROPS = 10;
/** The ring round her the Director spawns on, in this many sectors (ringAngle). */
const SECTORS = 8;
// Most monsters spawned in one frame while topping up to the minimum, so a big top-up doesn't hitch.
const TOP_UP_PER_FRAME = 8;
/** The world seconds the hero's kill pace is smoothed over (Director killPace, HOR-993). */
const PACE_WINDOW = 60;
/** A normal player's kills a minute where `world` plays (elitePacks.ts NORMAL_PACE): a Terror tier's, else its difficulty's. */
const normalPace = (world: World) => NORMAL_PACE[world.terror ? 'terror' : world.difficulty];
/**
 * How far ahead (seconds of act time) the act's monsters are loaded, and how long past their phase they're kept. What's
 * due within NEAR always loads (on a phone as far as it fits too, fieldParts); the rest of LOOKAHEAD comes while it fits
 * the bank's budget (monsterBank.ts).
 */
const LOOKAHEAD = 25;
/**
 * The smiths' lines past Act I's (Charsi's, whom the menu has too): each comes as her act's boss falls and the portal
 * she stands by is on its way (Game.actCleared), rather than with every run (HOR-706).
 */
const LATER_SMITH_LINES = new Set((Object.keys(SMITHS) as SmithId[]).filter((id) => SMITHS[id].act > 0).flatMap((id) => [greeting(id), farewell(id)]));
const NEAR = 10;
const KEEP = 5;
/**
 * On a phone, outside a tier, the act boss's files are fetched this long before his time (MonsterBank.warm, HOR-3418),
 * not decoded: his art itself is asked for within NEAR, when the field gives way to it.
 */
const BOSS_WARM = 60;
/** An event whose art is still loading when its time comes waits for it this many seconds at most, then comes as a stand-in. */
const EVENT_ART_WAIT = 6;
/**
 * A kind of the field whose look the bank asks for but hasn't brought holds its packs this many seconds of world time at
 * most, then comes as stand-ins (its kind's, or its placeholder shape), dressed once its look is in; one whose look
 * failed to load comes so at once (artReady, HOR-3890). Before, the field waited on its art for good: with an act's
 * loads failing, Act II and Act IV had no monsters, a tier's waves never filled and its boss never came.
 */
export const FIELD_ART_WAIT = 15;
/**
 * Seconds a monster in view may be drawn as its placeholder shape (or a stand-in) before the diagnostics say so
 * (Director.askForPlaceholders, HOR-2626). It asks for its art as what the act must have from the moment it's in view
 * (HOR-8104): asked for only past this, its art came 5 s late at best.
 */
export const PLACEHOLDER_ASK = 5;
/**
 * Champions and super uniques keep their art (and so stay) this long after they arrive, or while they're being fought in
 * view up to the longer limit; one left standing in an area the act has moved on from then backs off like its kind, so
 * the bosses of areas long behind don't pile up in memory. Act bosses always stay. Being fought keeps one only until the
 * act is two areas on (Act V's run a super unique every twenty seconds). Once the act boss is on its way, one the hero
 * is still on stays till it falls, as D2's do (HOR-1182: the Smith came 15 s before Andariel and walked off a minute
 * later, unkilled), but behind everything else the bank holds, so the boss's art comes first (Baal's 128 MB arrive as
 * his five waves are still standing): where there's no room for both, it backs off as before.
 */
const ELITE_STAY = 60;
const ELITE_STAY_FOUGHT = 120;
/**
 * Ordinary monsters still on him keep their kind's art this long past the last moment the act asked for it, as far as
 * the bank's budget allows (HOR-111): the horde of the area he just left fights on rather than turning away all at once
 * as the act moves on. What's left of it then backs off like any monster of a dropped look.
 */
export const HORDE_STAY = 25;
/**
 * An act boss whose art is still loading when its time comes (Diablo is 131 MB) waits for it, this many seconds at most,
 * rather than arriving as a stand-in for the whole fight. A light field waits longer (a phone's: its smaller bank asks
 * for him later, over a slower connection, and it has no stand-ins, only placeholder shapes, HOR-93), by the run's field
 * policy, not the machine, so the same run's boss comes at one time on every machine (HOR-1650).
 */
const bossArtWait = (world: World) => (world.monsters.light ? 45 : 15);

/**
 * How long one the ninth wave's boss waits on may stay out of her sight before it's brought into it (Director.bringIn,
 * HOR-3673), and how far in: a share of the way to the view's edge along its bearing.
 */
const UNSEEN_FOR = 10;
const PULL_IN = 0.8;

/**
 * On a phone what the act must have waits for room (monsterBank.ts fitPhone, HOR-1249) this many seconds of world time
 * at most: the act boss's art while the field still in memory backs off, an area's commonest kind while the one she
 * left does. Then it comes whatever else is held, well inside bossArtWait, so he never comes as his placeholder.
 */
const ROOM_WAIT = 15;
/**
 * The longest an act's start holds the run for its opening monsters' art, in real seconds from the act's start (the
 * loading screen's TRAVEL_LOAD_LIMIT, Game.ts, counts in it). Past it the act starts with what's in, and the rest
 * comes as it loads: spawns of a look not yet in wait for it. With no limit, a load that never finished (a request that
 * stalled on a phone's line) held the run still for good, the hero unable to move and no monster coming (HOR-698).
 */
export const START_HOLD_LIMIT = 30;
/** Nests are scenery more than monsters: a couple at a time. */
const MAX_NESTS = 2;
/**
 * An act boss gates the next act, so no build may be stuck on it. It fights at full strength for its difficulty's
 * doomGrace seconds (difficulty.ts); then it wears Amplify Damage's overlay: the damage it takes doubles every
 * DOOM_DOUBLING seconds, and its life ebbs away on its own, slowly at first, so that it falls by doomEnd whatever hits
 * it. A strong build has it down before the curse shows; a weak one finishes it within a minute or so of it.
 */
const DOOM_DOUBLING = 10;
/** Share of its life the boss has lost on its own `s` seconds into its doom. */
const ebb = (s: number, d: Difficulty) => SimMath.pow(Math.min(1, Math.max(0, s / (DIFFICULTY[d].doomEnd - DIFFICULTY[d].doomGrace))), 3);

/**
 * Runs the acts: VS-style waves of the act's monsters by act-minute (in D2's packs: a Fallen Shaman brings his
 * Fallen), scripted rings, swarms, champion packs and super uniques, then the act's boss; plus barrels and urns.
 * It also tells the MonsterBank what the next stretch of the act needs, so only that much monster art is in memory.
 */
export class Director {
  private next = 0;
  /** When (world time) the next event came due while its art wasn't in, for its EVENT_ART_WAIT (HOR-3623). */
  private eventDue: number | null = null;
  /** Looks the field's spawns first waited on (world time), for FIELD_ART_WAIT; let go once in or no longer asked for. */
  private artWait = new Map<string, number>();
  private batchTimer = 0;
  private propTimer = 0;
  private demandTimer = 0;
  /** This frame's count of monsters on the field that fight from afar, and the most it may hold (field.ts rangedCap). */
  private ranged = 0;
  private rangedCap = Infinity;
  /**
   * Why picks were refused since the last batch second (HOR-3673): a look not in (artReady), which no way of fighting
   * brings in, or the ranged cap full, which kills free. Only the first counts toward the ninth's count-out
   * (terrorWaves.ts refusedOut): the second would let a hero who leaves the ranged standing skip the rest of the wave.
   */
  private artHeld = false;
  private rangedHeld = false;
  /**
   * What the ninth's ranged cap gives way by (HOR-3673): held RANGED_HELD seconds in a row though the field had room,
   * as where every pick fights from afar (the Throne's Stygian Furies, the Chaos Sanctuary's Storm Casters), it rises
   * RANGED_GIVE a second, so what it held comes to be fought, never counted out.
   */
  private rangedLift = 0;
  private rangedRow = 0;
  /**
   * The batch seconds in a row the waves' field has stood at its cap (fieldOf: waveField's 80 climbing to 150) once
   * the second's batch has come in, none while no wave comes: what ends a run of The Siege alive, "the gate falls"
   * (HOR-8155, HOR-8245, Game.ts updateSiege, siege/siege.ts SIEGE_RULES.gateFalls). Read by nothing else.
   */
  fieldFull = 0;
  /**
   * Monsters packs of their own kind brought past the frame's budget, this frame's (`debt`) and those the next batches
   * give back (`owed`): bestiary.ts packDebt, HOR-323.
   */
  private debt = 0;
  private owed = 0;
  /**
   * The act's elite packs its field has brought so far and that haven't come yet (HOR-455, elitePacks.ts): a pack
   * comes once it reaches one. Each act's chest pack every CHAMPION_EVERY counts against it.
   */
  private packsDue = 0;
  /**
   * The hero's kills a minute (HOR-993), smoothed over about PACE_WINDOW of world time, against a normal player's
   * (elitePacks.ts NORMAL_PACE): past it, the field's packs come by its curve (paceShare). Each act starts at a normal
   * pace, and `killsSeen` is the world's kills as last counted.
   */
  private killPace = 0;
  private killsSeen = 0;
  /** This frame's kills (trackPace): what a tier's waves earn their elite packs by. */
  private killedNow = 0;
  private bossSpawned = false;
  private bossAt = 0;
  /** The act's seal bosses that have come (HOR-210): while one stands, the field lulls as in a lair (field.ts lull). */
  private seals: Enemy[] = [];
  /** The act boss's Amplify Damage overlay, once its grace runs out. */
  private doom: Sprite | null = null;
  private doomed = false;
  /** The act boss has fallen: the field falls and nothing more comes until the next act (HOR-132, HOR-489). */
  private cleared = false;
  /** A stage without an act boss (the Secret Cow Level) has asked to be cleared: its ending elite fell, or time ran out. */
  private timeUp = false;
  /** Holding the act's start until its opening monsters are in, since this performance.now() (START_HOLD_LIMIT). */
  private waiting = true;
  private waitingSince = 0;
  /**
   * A Terror tier's waves (HOR-3067, terrorWaves.ts): its field comes as a set count in nine waves, and the act's clock
   * follows them. Null in every other run, and in Tristram off a tier's Act I, whose clock is its own.
   */
  private waves: Waves | null = null;
  /** Uber Tristram's fight (HOR-6185, uberTristram.ts): new as each act starts. */
  private finale = new UberTristram();
  /** This second's wave batch still to come: a frame spawns 8 picks at most, so a batch comes over a few frames. */
  private waveDue = 0;
  /** World time since what the act must have has waited for room in the bank (ROOM_WAIT), or null. */
  private roomSince: number | null = null;
  /** When the act last required each look (world time), for HORDE_STAY. */
  private needed = new Map<string, number>();
  /**
   * The D2 area whose ground the hero stands on (Game.updateTerrain, HOR-163), and the act time its stretch of the act
   * ends. The act's clock moves on to the next area as it's laid out around her, but she's in this one until she walks
   * over the border (or it closes in on her): until then its monsters keep coming and its ambience plays, as D2's
   * monsters and sounds are the area's you're standing in.
   */
  here: { name: string; end: number } | null = null;

  constructor(world: World) {
    // The sounds every run plays (level-ups, pickups, drops, shrines), once its opening monsters are in (deferred.ts);
    // the act's monsters' come with their art, and the later acts' smiths' lines with their portals (Game.actCleared).
    opening.later(() => loadRunSounds((key) => !LATER_SMITH_LINES.has(key)));
    // ?t= starts mid-run, in whichever act that time falls.
    const act = Math.min(Math.floor(DEBUG.start / ACT_LENGTH), ACTS.length - 1);
    this.startAct(world, act, Math.min(act * ACT_LENGTH, world.time));
    // Don't replay every event the debug start skipped past on the first frame.
    const actTime = world.time - world.actStart;
    const events = stageOf(world).events;
    while (this.next < events.length && events[this.next].at <= actTime) this.next++;
    // A few props in view so the first seconds aren't empty; none in the training ground (HOR-3185), whose barrels would drop.
    for (let i = 0; i < (world.training ? 0 : 5); i++) {
      const angle = simRandom() * Math.PI * 2;
      const r = 120 + simRandom() * 160;
      spawnEnemy(world, randomProp(), world.player.x + SimMath.cos(angle) * r, world.player.y + SimMath.sin(angle) * r);
    }
  }

  /**
   * False while the monsters the act opens with are still loading (the first act at start-up, or a next act that
   * wasn't preloaded in time): the run holds still until they're in.
   */
  ready(world: World) {
    if (!this.waiting) return true;
    this.demandTimer -= 1 / 60;
    if (this.demandTimer <= 0) this.requestAssets(world);
    // Later loads (the next minute's monsters) never hold the run: their spawns just wait. Nor does one that takes past
    // START_HOLD_LIMIT (HOR-698).
    if (world.monsters.settled || performance.now() - this.waitingSince > START_HOLD_LIMIT * 1000) {
      this.waiting = false;
      // Its requests start over from the act's first frame in play: polled by the loading screen's real clock
      // (Game.ts actReady), the wait left them a different fraction of a second out from one run to the next (HOR-513).
      this.demandTimer = 0;
    }
    return !this.waiting;
  }

  /**
   * The act boss has fallen (HOR-132, HOR-489): the act's end is a breather. The Director sends nothing more (no spawns,
   * packs, events or boss) until the next act, and what's left of the field, elites and all, falls in a short wave out
   * from where he fell (WAVE_SECONDS, actPortal.ts waveDelay), backing off meanwhile; each leaves its experience gem
   * and nothing else (combat.ts fallAtActEnd), so the floor holds only his loot. Their missiles in the air are gone.
   * Its music and ambience play on, and the next act's monsters start loading now, not before (HOR-706: a hero who
   * falls to him, or leaves, never needed them). `at` is where he fell.
   */
  clear(world: World, at: { x: number; y: number } = world.player) {
    this.cleared = true;
    this.endDoom();
    for (const e of world.enemies) this.toFall(world, e, at);
    clearHostileMissiles(world);
    this.requestAssets(world);
  }

  /** Whether the act has been cleared (its boss fallen): the Director sends nothing more until the next act. */
  get done() {
    return this.cleared;
  }

  /** Marks `e` to fall in the act's last wave, as far behind the first as it stands from `at`. */
  private toFall(world: World, e: Enemy, at: { x: number; y: number }) {
    // The treasure thief runs on to his portal (HOR-2552): his chase ends on its own clock.
    if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || e.thief || e.fallsAt !== undefined) return;
    e.retiring = true;
    e.fallsAt = world.time + waveDelay(SimMath.hypot(e.x - at.x, e.y - at.y), simRandom());
  }

  /**
   * The cleared act's wave (HOR-489): each marked monster falls as its time comes. Anything that comes after him (a
   * shaman's raised, an egg's hatchling, a nest's brood) falls at once in turn: the field stays clear.
   */
  private fall(world: World) {
    for (const e of world.enemies) {
      if (e.dead || e.rank === 'breakable' || e.rank === 'actBoss' || e.thief) continue;
      if (e.fallsAt === undefined) this.toFall(world, e, e);
      if (world.time >= e.fallsAt!) fallAtActEnd(world, e);
    }
  }

  /**
   * Behind the loading screen once the hero takes the portal: clears the field, the fallen act's bodies with it, and
   * opens the next act, or `index` (a saved run's own, resume.ts restoreRun). Its timers start now, as its first
   * monsters load.
   */
  nextAct(world: World, index = world.act + 1) {
    this.clearField(world);
    this.startAct(world, index, world.time);
  }

  /** The act the cow portal was taken from (HOR-375): which, how far into it, and its next event, to go back to. */
  private left: { act: number; actTime: number; next: number; itemLevel?: number; waves?: Waves | null; kills?: number } | null = null;

  /**
   * Through the cow portal where Griswold fell (HOR-375, acts/cows.ts), behind the loading screen as between acts: the
   * act is put aside where it was, the field clears, and the Moo Moo Farm opens at `farm`'s monster level; what drops
   * there rolls at it, as D2's drops go by the monster's.
   */
  enterFarm(world: World, farm: FarmLevel, tristram = false) {
    // A Terror tier's act keeps its own item level (Game.enterTier) to come back to, from Tristram (HOR-2230).
    this.left = { act: world.act, actTime: world.time - world.actStart, next: this.next, ...(world.itemLevel !== undefined && { itemLevel: world.itemLevel }), waves: this.waves, kills: world.kills };
    this.clearField(world);
    // Its own field, whatever the tier's ninth wave stood at (HOR-3529).
    world.gather = false;
    world.lastWave = false;
    world.farm = true;
    // Tristram (HOR-1634) is a side area on the same machinery, its stage its own (acts/index.ts stageOf).
    if (tristram) world.tristram = true;
    world.farmLevel = farm;
    // Up to D2's 99: the Cow tier's (HOR-551) is a Terror tier's level, which climbs past it.
    world.itemLevel = Math.min(MAX_ITEM_LEVEL, farm.level);
    world.cowKing = null;
    this.startAct(world, world.act, world.time);
  }

  /**
   * Out of the farm through its portal (HOR-375): back to the act it was entered from, its clock going on from where it
   * was and its events from the next one. Its monsters come anew, as D2's respawn; a boss that had come comes again.
   */
  /**
   * Out of the Moo Moo Farm into act `index` (The Siege, HOR-8155): a red portal at the Cow King's fall goes on into a
   * new act, never back to one left, as a farm entered from an act would.
   */
  farmToAct(world: World, index: number) {
    this.left = null;
    delete world.farm;
    delete world.tristram;
    delete world.farmLevel;
    world.cowKing = null;
    this.nextAct(world, index);
  }

  leaveFarm(world: World) {
    const left = this.left ?? { act: world.act, actTime: 0, next: 0 };
    this.left = null;
    this.clearField(world);
    delete world.farm;
    delete world.tristram;
    delete world.farmLevel;
    if (left.itemLevel !== undefined) world.itemLevel = left.itemLevel;
    else delete world.itemLevel;
    world.cowKing = null;
    this.startAct(world, left.act, world.time - left.actTime, true);
    this.next = left.next;
    // A tier's act takes up its waves where it left them (HOR-3067); Tristram's kills don't count to them.
    if (left.waves) {
      this.waves = left.waves;
      this.waves.killsAt += world.kills - (left.kills ?? world.kills);
      this.waves.startedAt = world.time;
    }
  }

  /**
   * The tier's waves as the hero plays them (terrorWaves.ts, HOR-3067), or null outside a tier's act, in Tristram too:
   * the wave coming (1-9) and its monsters still to fall, and whether all nine are done (the boss's coming).
   */
  get waveState(): { wave: number; of: number; left: number; done: boolean; elites: number } | null {
    const w = this.waves;
    if (!w) return null;
    // Heads of the wave's own (HOR-3529): one that comes in is one fewer to come, so it only goes down.
    const shown = w.label ?? { wave: Math.min(w.wave + 1, WAVES), of: WAVES };
    return { ...shown, left: Math.max(0, waveDue(w) - w.sent + this.heads), done: w.done, elites: this.elites };
  }

  /** The champions and uniques she can hurt standing as last counted (elitesStanding), for the ninth wave's line: what the boss waits for. */
  private elites = 0;

  /** How many of the waves' own stand as last counted (standingCount, HOR-3529), for the HUD's "left". */
  private heads = 0;

  /**
   * A tier's waves move on (nextWave) and the act's clock follows them (waveClock): world.actStart is held so that
   * the act's time is the waves'. Once the ninth is done the clock stands at the boss's coming and runs on as an
   * act's does, so his art's wait and his doom go by it as ever.
   */
  private followWaves(world: World, waves: Waves, dt: number) {
    // Those backing off (a phone's dropped look, monsterBank.ts collect) are leaving, not to be fought: one held in
    // view counted as standing, and the ninth wave waits for its field to fall (HOR-3319). The rest weigh by rank
    // (HOR-3409): elites left standing hold the next wave back. Only the waves' own count (HOR-3529): an elite pack that
    // came by her kills or one of the act's events raised "left" and held the next wave back, though no wave sent it.
    const field = world.enemies.filter((e) => !e.retiring);
    const own = field.filter((e) => e.ofWave);
    // The boss waits for the rest to fall to WAVE_LEFT and for every champion and unique she can hurt, whatever brought
    // it (HOR-3409).
    const hurts = (e: Enemy) => canHurt(world, e);
    // In a Pandemonium level a monster her side can't hurt weighs nothing either, once she has dealt anything (HOR-6202,
    // the owner's "Ok to sorc fix on Furnace"): a quarter of a level's waves immune to her one element held its uber back
    // for good, and a Sorceress of spells met none of the three. Elsewhere it weighs as ever.
    const holding = world.terror?.uber && hasDealt(world) ? own.filter(hurts) : own;
    const standing = standingWeight(holding);
    const elites = elitesStanding(field, hurts);
    this.heads = standingCount(own);
    this.elites = elites;
    // What the field refused the ninth though it had room is counted out (HOR-3673): nothing more of it is coming.
    if (refusedOut(waves, world.time)) this.waveDue = 0;
    // The ninth's last few out of her sight come to her (HOR-3673). In The Siege, those of every wave (HOR-8996): its
    // waves wait on no stragglers, but its batches wait on the field's room and its gate counts the field, so monsters
    // stuck out of her sight (scattered by a blind or a knockback, kept off past the screen's edge, held by the scenery)
    // held the next wave back and felled the gate on a hero who killed all that came to her, still looking for them.
    this.bringIn(world, (lastWave(waves) || world.siege) && !waves.done ? holdingBoss(field, hurts) : [], dt);
    // The Siege's waves come without the hold (HOR-8155): at the field's pace.
    if (nextWave(waves, standing, world.kills, world.time, elites, trashWeight(holding), !world.siege)) {
      // What a wave cut short by WAVE_MOST still owed doesn't come with the next.
      this.waveDue = 0;
      this.rangedLift = 0;
      this.rangedRow = 0;
      if (waves.done) world.actStart = world.time - ACT_LENGTH;
      // Tools of the Trade's wave is done (HOR-8111): the pick waits (Game.ts), or the final fight, once its picks are.
      // Its essences drop at her feet as it ends (craftRun.ts craftWaveLoot).
      if (waves.done && world.craft && !world.craft.final) {
        world.craft.between = true;
        craftWaveLoot(world, world.craft.wave);
      }
    }
    // Tools of the Trade's clock is its wave's (craftRun.ts craftClock): a phase of Act IV's a wave.
    if (!waves.done) world.actStart = world.time - (world.craft ? craftClock(world.craft.wave) : waveClock(waves, world.kills));
    // The ninth all in, its boss waiting on what's left (HOR-3529): the last few come back near her (World.gather).
    world.gather = ninthIn(waves);
    // The last wave under way (HOR-9420): steering effects leave its champions and uniques walking up to her. Not Tools
    // of the Trade's waves, which don't hold on their elites (lastWaveOn).
    world.lastWave = lastWaveOn(waves);
  }

  /**
   * Tools of the Trade's next wave (HOR-8111, Game.ts after a pick): the craft's wave, at its tier (craftRun.ts
   * waveTier), sized by its handicaps, the act's clock from its start.
   */
  nextCraftWave(world: World) {
    if (!world.craft || !world.terror) return;
    this.waves = craftWaves(world.craft, world.terror.tier, world.kills, world.time);
    world.actStart = world.time - craftClock(world.craft.wave);
    this.waveDue = 0;
    this.heads = 0;
    world.gather = false;
    world.lastWave = false;
    this.requestAssets(world);
  }

  /** Tools of the Trade's final fight begins (HOR-8111): the smiths' art asked for, and they come once it's in. */
  craftFinal(world: World) {
    if (!world.craft) return;
    world.craft.final = true;
    this.finalSince = world.time;
    this.requestAssets(world);
  }

  /** When the final fight began (world time), for its art's wait. */
  private finalSince: number | null = null;

  /** How long each of what the boss waits on has been out of her sight in the ninth wave (bringIn). */
  private unseen = new Map<Enemy, number>();

  /**
   * Brings what the boss waits on (`held`, holdingBoss) into her sight once it has been out of it UNSEEN_FOR (HOR-3673).
   * World.gather brings back only what's past GATHER view radii, just out of view: one that stays out of sight nearer
   * than that, put to flight (Howl, Grim Ward) as it comes back, keeping its distance past a narrow screen's edge or
   * standing where it came in, held the boss for good: "the last monster always runs", 15 monsters on the field and
   * none on screen. It comes in along its own bearing, PULL_IN of the way to the view's edge, its flight let go.
   */
  private bringIn(world: World, held: Enemy[], dt: number) {
    const unseen = new Map<Enemy, number>();
    const { player } = world;
    for (const e of held) {
      if (inView(world, e)) continue;
      const out = (this.unseen.get(e) ?? 0) + dt;
      if (out < UNSEEN_FOR) {
        unseen.set(e, out);
        continue;
      }
      const angle = SimMath.atan2(e.y - player.y, e.x - player.x);
      const r = viewEdge(world.view, angle) * PULL_IN;
      const at = { x: player.x + SimMath.cos(angle) * r, y: player.y + SimMath.sin(angle) * r };
      ({ x: e.x, y: e.y } = world.walls ? world.walls.nearestOpen(at.x, at.y) : at);
      e.heading = null;
    }
    this.unseen = unseen;
  }

  /** Past Baal into the next difficulty's Act I (HOR-375), the run's own clock going on: the field clears, Act I opens. */
  continueTo(world: World) {
    this.clearField(world);
    this.startAct(world, 0, world.time);
  }

  /** The act left behind: its monsters, bodies and missiles go. */
  private clearField(world: World) {
    for (const e of world.enemies) {
      if (e.dead || e.rank === 'breakable') continue;
      e.dead = true;
      e.sprite.destroy();
    }
    for (const c of world.corpses) if (!c.dead) c.sprite.destroy();
    world.corpses = [];
    clearHostileMissiles(world);
    world.remains = [];
  }

  update(world: World, dt: number) {
    // The training ground (HOR-3185) has no field, waves or boss: its dummies, and the Arreat Summit's ambience.
    if (world.training) {
      this.demandTimer -= dt;
      if (this.demandTimer <= 0) this.requestAssets(world);
      playAmbience(ambienceArea(TRAINING_AREA, null), TRAINING_ACT);
      updateTraining(world, world.training);
      return;
    }
    this.trackPace(world, dt);
    const waves = world.tristram ? null : this.waves;
    if (waves && !this.cleared) this.followWaves(world, waves, dt);
    const act = stageOf(world);
    const actTime = world.time - world.actStart;
    this.demandTimer -= dt;
    if (this.demandTimer <= 0) this.requestAssets(world);

    // Density follows the act's own clock (densityClock, on every difficulty since HOR-178); the mix follows the act.
    const seconds = densityClock(world);
    const minute = Math.floor(seconds / 60);
    // Act I's first minute is gentle (field.ts openingFloor, HOR-452) on Normal's fresh Act I alone: a run past Baal,
    // every Nightmare or Hell run (field.ts opensThick, HOR-454, HOR-875) and a Terror tier, whose hero killed Hell's Baal
    // (HOR-872), open at Act III's floor.
    const continued = continuedRun(world);
    const thick = opensThick(world.difficulty, continued);
    const intoActI = world.act === 0 && !world.farm && !thick && !world.terror ? seconds : Infinity;
    const phase = phaseAt(act, this.groundTime(actTime));
    // The hero's area's D2 ambience plays under the music, and the boss's lair's once it's up (a no-op unless it changes).
    playAmbience(ambienceArea(this.here?.name ?? phase.zone ?? act.zone, this.bossSpawned && act.boss ? act.boss.name : null), catalogAct(world));
    // A cleared act falls quiet, and loads what comes next: nothing more comes until the next act (HOR-489).
    if (this.cleared) {
      this.fall(world);
      return;
    }
    // Tools of the Trade's final fight (HOR-8111): its smiths, once their art is in (or ART_WAIT has passed), as Uber
    // Tristram's three come; the field lulls round them.
    if (world.craft?.final && !world.craft.smiths) {
      const waited = world.time - (this.finalSince ?? world.time);
      if (waited >= EVENT_ART_WAIT || smithsFor(world.craft.handicaps).every((s) => artIn(world, monsterType(s.monster).look))) {
        smithsCome(world);
        // Their doom's grace runs from their coming, as an act boss's (doomBoss).
        this.bossAt = world.time;
      }
    }
    // Uber Tristram (HOR-6185, uberTristram.ts): no field, events or boss of an act's; its three and their minions.
    if (world.terror?.finale) {
      this.finale.update(world, dt);
      return;
    }
    // A stage with no act boss (the Secret Cow Level) clears once its ending elite has fallen (the Cow King, HOR-375),
    // as an act does once its boss falls, or once its time is up.
    else if (act.length !== undefined) {
      const slain = !!world.cowKing?.dead && world.cowKing.life <= 0;
      if (slain || actTime >= act.length) {
        if (!this.timeUp) world.events.push({ type: 'actCleared', ...(!slain && { timeUp: true }) });
        this.timeUp = true;
        return;
      }
    }
    const { alive, ranged } = countField(world.enemies);

    // VS spawning: keep at least `minimum` on screen, and add a batch every second on top. In an act boss's lair
    // (HOR-170), and while a Chaos Sanctuary seal boss stands (HOR-210), only the act's opening few
    // are kept up, and no batches come (field.ts lull). Picks of a kind that
    // fights from afar wait while the field holds its share of those (field.ts rangedCap, HOR-208): the next pick may
    // walk up, or the field runs thinner.
    // The lair's lull lasts while its boss stands; once he falls the act is cleared and the Director sends nothing (HOR-489).
    // A tier's field lulls once its nine waves are done (HOR-3067): its boss, or the Cow King, is the tenth.
    const lair = lull(this.bossSpawned, this.seals) || !!waves?.done;
    // While they come there's no floor to top up to: the waves are the field.
    const waving = !!waves && !waves.done;
    // A Terror tier's crowd, the Cow tier's too, at Act V's floor in every act (HOR-872, field.ts TIER_FLOOR).
    const floorOf = world.terror ? { act: TIER_FLOOR, farm: false, continued: thick } : { act: world.act, farm: world.farm, continued: thick };
    const minimum = waving ? 0 : openingFloor(intoActI, fieldMinimum(minute, floorOf, lair));
    this.ranged = ranged;
    // Those that fight from afar are held to the share of a tier's busiest floor (Act V's peak) as ever.
    this.rangedCap = waving ? rangedCap(FLOORS[TIER_FLOOR][1]) : openingRangedCap(intoActI, rangedCap(minimum));
    let spawns = Math.max(0, Math.min(minimum - alive, TOP_UP_PER_FRAME));
    let batch = 0;
    // A wave's batch second: its field, which the gate's count reads once the batch has come in (below, HOR-8245).
    let gate: number | null = null;
    this.batchTimer -= dt;
    if (this.batchTimer <= 0) {
      this.batchTimer = 1;
      // A wave's batch (HOR-3067): a twelfth of it a second, while fewer than its waveField stand (80, climbing to 150
      // by the ninth; past tier 100 more as the wave grows, and more again for a hero killing fast, HOR-8337). A pack
      // past it counts to the wave: it's sent, not owed.
      // Not while a Chaos Sanctuary seal boss stands: the waves wait with the field's lull (HOR-210).
      if (waving && !lair) {
        // Last second's batch still to come though the field had room for it (HOR-3673). Its look not in: refused,
        // counted toward the count-out (terrorWaves.ts refusedOut) in a row, so a second whose batch came, or whose field
        // was full, starts it again. The ranged cap full: never counted out, as kills free it; in the ninth, held
        // RANGED_HELD seconds in a row, the cap gives way RANGED_GIVE a second (rangedLift), and what it held comes.
        gate = this.waveField(world, waves!);
        const room = this.waveDue > 0 && alive < gate;
        if (room && this.artHeld) waves!.refused++;
        else waves!.refused = 0;
        if (room && this.rangedHeld && !this.artHeld && lastWave(waves!)) this.rangedRow++;
        else this.rangedRow = 0;
        if (this.rangedRow >= RANGED_HELD) this.rangedLift += RANGED_GIVE;
        this.artHeld = false;
        this.rangedHeld = false;
        this.waveDue += waveBatchNow({ ...waves!, sent: waves!.sent + this.waveDue }, gate - alive - this.waveDue);
      } else {
        this.fieldFull = 0;
        // Less what packs of their own kind brought past their budget before (owed, HOR-323).
        if (!lair) batch = openingBatch(intoActI, 1 + Math.floor(minute / 3));
        const paid = Math.min(batch, this.owed);
        this.owed -= paid;
        batch -= paid;
      }
    }
    if (waving) batch = this.waveDue;
    spawns = Math.min(spawns + batch, MAX_ENEMIES - alive);
    const planned = spawns;
    this.debt = 0;
    // A pick can bring a whole pack; give up on a frame whose picks are all still loading.
    const before = world.enemies.length;
    for (let tries = 0; spawns > 0 && tries < 8; tries++) {
      const kind = pickMonster(phase, world, waving);
      // A Pandemonium level's kind she can't hurt is sent and never comes, a pack's worth (skipsKind, HOR-6202).
      spawns -= waving && skipsKind(world, kind) ? skippedPack(kind, spawns) : this.spawnPack(world, kind, spawns);
    }
    // What a wave sent is the wave's, what the waves count (HOR-3529).
    if (waving) for (let i = before; i < world.enemies.length; i++) world.enemies[i].ofWave = true;
    // They stand from now, as `sent` counts them from now: the HUD reads "left" before the next frame counts heads, and
    // a batch took its size off "left" for a frame, then gave it back, 130 going back to 150 (HOR-4057).
    if (waving) this.heads += standingCount(world.enemies.slice(before));
    // What they brought past it that leaves the field above its floor and this second's batch is owed. Below the floor
    // it isn't: the next frames' top-up already makes up for it.
    if (waving) {
      waves!.sent += planned - spawns;
      this.waveDue = Math.max(0, this.waveDue - (planned - spawns));
    }
    // The gate's count (HOR-8245): the field as it stands once this second's batch has come in, what stood and what it
    // brought. Read before the batch, one kill in the second left it a monster under its cap and started the count over,
    // so the gate fell only after a minute with no kill and a hero killing a trickle stood for ever. Now a trickle the
    // batch fills again keeps it counting, and a hero whose kills free more room than a batch fills starts it over.
    // What the batch couldn't bring (its look not in, the ranged cap full) isn't counted: the field has room.
    if (gate !== null) this.fieldFull = alive + planned - spawns >= gate ? this.fieldFull + 1 : 0;
    else this.owed += Math.min(this.debt, Math.max(0, alive + planned - spawns - minimum - batch));
    // HOR-455: the area's champion and unique packs come with its field, levels.txt's MonUMin-MonUMax of them to D2's
    // monsters in an area (elitePacks.ts; past Normal HARD_PACKS of them), from the end of Act I's gentle first minute (field.ts GENTLE) until the act's
    // boss or its end.
    // None once a tier's ninth wave has all come in (HOR-3529): what's left is the wave's, not more to chase.
    const packing = !lair && intoActI >= GENTLE && actTime < (act.length ?? ACT_LENGTH) && !(waves && ninthIn(waves));
    // A Terror tier's More Elite Packs (HOR-548): levels.txt's MonU ×1.5.
    // Past a normal player's kill rate, by D2's farming curve (HOR-993, elitePacks.ts pacePay): a hero four times as fast
    // meets 2.2 times the packs, not four.
    // While a tier's waves come (HOR-3067) they come by her kills, not by what's sent: a wave comes in in 12 s, and its
    // dozen packs came with it at each wave's start, where the field topped up as she killed had brought them one by
    // one. The Druid's and Necromancer's harness climbs died to those bursts' uniques 1.5-3 minutes into a tier.
    const fed = waving ? this.killedNow : planned - spawns;
    if (packing) this.packsDue += fed * packRate(this.here?.name ?? phase.zone ?? act.zone, world.difficulty) * packShare(world.terror?.affixes ?? []) * craftPacks(world) * paceShare(this.killPace / normalPace(world));

    const events = act.events;
    while (this.next < events.length && events[this.next].at <= actTime) {
      const event = events[this.next];
      // Like the boss, an event waits a moment for its art rather than arriving drawn as stand-ins: EVENT_ART_WAIT of
      // the world's time from when it came due, not of the act's clock, which a tier's waves run on (HOR-3623): a
      // clock that leapt past its time skipped the wait, and it came at once as its placeholder.
      if (!eventArtIn(world, event)) {
        this.eventDue ??= world.time;
        if (world.time - this.eventDue < EVENT_ART_WAIT) break;
      }
      this.fire(world, event, phase);
      this.next++;
      this.eventDue = null;
    }
    // One at a time, a frame apart; a frame whose phase has none of its monsters' art in yet waits.
    if (packing && this.packsDue >= 1 && this.elitePack(world, phase)) this.packsDue--;
    if (act.boss && !this.bossSpawned && actTime >= ACT_LENGTH && (actTime >= ACT_LENGTH + bossArtWait(world) || this.bossArtIn(world, act.boss))) {
      this.bossSpawned = true;
      const p = offscreenPoint(world);
      // A Pandemonium level's uber (HOR-6176, acts/pandemonium.ts): his act's own boss's numbers at D2's level 110 at the
      // least, his row's damage over that boss's, his life times D2's ratio (`life`); his organ his drop, and no doom.
      const uber = act.boss.uber && world.terror ? act.boss.uber : null;
      const sized = uber ? { sizedAs: ACTS[world.act].boss.monster, tierLevel: uberLevel(world.terror!.tier) } : {};
      const boss = spawnEnemy(world, act.boss.monster, p.x, p.y, { rank: 'actBoss', name: act.boss.name, ...sized });
      boss.life = boss.maxLife *= act.boss.life ?? 1;
      if (uber) boss.organ = uber.organ;
      world.actBoss = boss;
      this.bossAt = world.time;
      world.quests?.bossArrived(world);
      world.events.push({ type: 'banner', text: `${act.boss.name} has come` });
      if (act.boss.name === 'Diablo') diabloArrives();
      else bossArrives(act.boss.name);
      // His art is in: it's required now, for good. The next act's waits till he falls (clear, HOR-706).
      this.requestAssets(world);
    }
    this.doomBoss(world, dt);

    this.propTimer -= dt;
    if (this.propTimer <= 0) {
      this.propTimer = 1;
      this.placeProps(world);
    }
  }

  /** The act time whose phase the hero's ground is in: the act's own, held at the end of the area she hasn't left. */
  private groundTime(actTime: number) {
    return this.here ? Math.min(actTime, this.here.end - 0.001) : actTime;
  }

  /** Whether the act boss's art is in (or isn't coming): it arrives drawn as itself, not as a stand-in. */
  private bossArtIn(world: World, boss: ActDef['boss']) {
    const look = monsterType(boss.monster).look;
    // A pose to draw him in: a look whose loads failed is no art yet (they're asked for again, HOR-698).
    const anims = look ? world.monsters.anims(look) : null;
    return !look || world.monsters.lockstep || !!(anims?.WL ?? anims?.NU);
  }

  /**
   * The most standing for `waves`' batches to come (terrorWaves.ts fieldOf): a tier's grows with the tier past 100 and with
   * the hero's killPace (HOR-8337), the elite packs' own, so a burst of kills doesn't open it and an act starts at its
   * tier's field. The Siege's doesn't. Its gate falls at the field it was measured on (HOR-8245), and an endless run's
   * pace would compound into a field no tier holds.
   */
  private waveField(world: World, waves: Waves) {
    return fieldOf(waves, world.siege ? undefined : this.killPace);
  }

  /** The most standing for the tier's wave now (waveField), or null with no wave coming: what the harness reads (paceTier). */
  fieldCap(world: World) {
    return this.waves && !this.waves.done ? this.waveField(world, this.waves) : null;
  }

  /** The hero's kill pace (killPace): the kills since the last frame, folded in over PACE_WINDOW. */
  private trackPace(world: World, dt: number) {
    const killed = world.kills - this.killsSeen;
    this.killsSeen = world.kills;
    this.killedNow = killed;
    if (dt <= 0) return;
    this.killPace += ((killed / dt) * 60 - this.killPace) * Math.min(1, dt / PACE_WINDOW);
  }

  private startAct(world: World, index: number, start: number, back = false) {
    world.act = index;
    world.actStart = start;
    world.actBoss = null;
    this.next = 0;
    this.eventDue = null;
    this.owed = 0;
    this.packsDue = 0;
    this.killPace = normalPace(world);
    this.killsSeen = world.kills;
    // A tier's act comes in waves (HOR-3067); Tristram off its Act I keeps its own clock (leaveFarm takes them up again).
    // Uber Tristram (HOR-6185) has none: its three and their minions are all of it.
    // Tools of the Trade's (HOR-8111) one at a time, each its pick's (craftRun.ts craftWaves).
    this.waves = world.craft && world.terror ? craftWaves(world.craft, world.terror.tier, world.kills, world.time) : world.terror && !world.tristram && !world.training && !world.terror.finale ? startWaves(world.terror.tier, world.kills, world.time) : null;
    this.finale = new UberTristram();
    this.heads = 0;
    world.gather = false;
    world.lastWave = false;
    this.waveDue = 0;
    this.rangedLift = 0;
    this.rangedRow = 0;
    this.bossSpawned = false;
    this.timeUp = false;
    this.seals = [];
    this.doomed = false;
    this.cleared = false;
    this.endDoom();
    world.quests?.actStarted(world, back);
    this.waiting = true;
    this.waitingSince = performance.now();
    this.roomSince = null;
    this.placeholders.clear();
    this.artWait.clear();
    // On a phone the act left behind is let go before the new one's opening is fitted (HOR-1249): the field cleared, its
    // looks, bodies and missiles go now, not a second after, so the opening isn't fitted beside them, a kind at a time.
    if (world.monsters.light) world.monsters.collect(world);
    // The game shows the act's title card (or its banner) and starts its music as the act comes into view, and while
    // its monsters load.
    world.events.push({ type: 'act', index, ...(world.farm && { farm: true }), ...(back && { back }) });
    this.requestAssets(world);
  }

  /**
   * Past its grace, the act boss takes ever more damage and ebbs away under Amplify Damage (whose overlay gives way to a
   * skill's curse, as D2 shows one curse at a time). The Cow tier has no act boss: its Cow King, whose death ends it, takes
   * the doom in his place (HOR-2152), so no tier can stall for a hero who can't finish him.
   */
  private doomBoss(world: World, dt: number) {
    // Tools of the Trade's smiths (HOR-8111) too, as a tier's boss: the first standing.
    const boss = world.actBoss ?? (world.terror && world.farm ? world.cowKing : null) ?? world.craft?.smiths?.find((e) => !e.dead) ?? null;
    // No doom takes a Pandemonium level's uber (HOR-6176): the tier's 10:00 is his clock, or his organ would come free.
    if (!boss || boss.dead || boss.organ) return this.endDoom();
    // A continued run's boss waits CONTINUED_BOSS.grace longer, its ebb as long (HOR-383).
    const grace = DIFFICULTY[world.difficulty].doomGrace + (continuedRun(world) ? CONTINUED_BOSS.grace : 0);
    const over = world.time - this.bossAt - grace;
    if (over <= 0) return;
    boss.doom = SimMath.pow(2, over / DOOM_DOUBLING);
    if (!this.doomed) {
      this.doomed = true;
      world.quests?.bossWeakened();
      world.events.push({ type: 'banner', text: `${boss.name} weakens` });
      play('curse.amplify');
    }
    // Like poison, only the killing share goes through damageEnemy: no hit flashes or sounds as it ebbs.
    const ebbed = boss.maxLife * (ebb(over, world.difficulty) - ebb(over - dt, world.difficulty));
    // Fully ebbed by the doom's end, whatever crumb the frames' rounding left him (HOR-2152).
    if (boss.life <= ebbed || ebb(over, world.difficulty) >= 1) {
      // A death by doom, which no quest of Cain's counts (HOR-1633).
      world.quests?.bossEbbing(boss);
      damageEnemy(world, boss, Infinity);
      return this.endDoom();
    }
    boss.life -= ebbed;
    // Monster mod art: it comes with the act's monsters, so it may turn up a moment late.
    const anim = world.art.missiles.curseamplifydamage;
    if (!anim) return;
    if (!this.doom) {
      this.doom = new Sprite(anim.frames[0][0]);
      this.doom.anchor.set(anim.anchorX, anim.anchorY);
      this.doom.blendMode = anim.blend;
      world.layer.addChild(this.doom);
    }
    // D2's curse overlays play once; loop it for as long as the fight lasts.
    this.doom.texture = missileFrame(anim, 0, over % (anim.framesPerDirection / anim.fps));
    this.doom.position.set(boss.x, boss.y);
    this.doom.zIndex = boss.y + 2;
    this.doom.visible = !isCursed(world, boss);
  }

  private endDoom() {
    this.doom?.destroy();
    this.doom = null;
  }

  /**
   * Tells the bank what the act needs: the next NEAR seconds and the act boss on his way (and in the fight) for sure;
   * then, while they fit its budget, the act boss further ahead, the elites that just came, the horde of the last area
   * still on him, the rest of the LOOKAHEAD, elites still being fought
   * and, once the act boss has fallen, the next act's opening (while the portal opens and waits: HOR-706). What doesn't
   * fit loads later (the next act under its title card), and an elite left out backs off like its kind.
   */
  private requestAssets(world: World) {
    this.demandTimer = 1;
    // An act boss who came before his art (bossArtWait) takes it as soon as it's in (HOR-698), not the whole fight
    // as his placeholder shape: the white orb Andariel, the star Diablo.
    if (world.actBoss) dress(world, world.actBoss);
    // So does any monster that came before its look: an event's ring or swarm, what a nest or a summoner brought, on a
    // slow line. It came as a stand-in or, where none is loaded (a phone loads none: art.ts standIns), as its white
    // placeholder shape, and stayed so for the rest of its life (HOR-913).
    for (const e of world.enemies) if (!e.dead) dress(world, e);
    const required = emptyDemand();
    const extras: Demand[] = [];
    const field: Demand[] = [];
    // The training ground's dummies (HOR-3185) are all it asks for: the kind they are now.
    if (world.training && monsterData()) demandType(required, world.training.kind, { leads: 'alone' });
    else if (monsterData()) {
      // Uber Tristram's three and what they raise (HOR-6185), all its field is.
      if (world.terror?.finale) mergeDemand(required, primesDemand());
      // Tools of the Trade's smiths (HOR-8111), from the final fight's start.
      if (world.craft?.final) mergeDemand(required, smithsDemand(world));
      for (const name of MOD_MISSILES) addMissile(required, name);
      // And Diablo's flames while her gear casts his Firestorm (HOR-6135: the Hellfire Torch's, firestorm.ts).
      if (wearsFirestorm(world.player)) addMissile(required, FIRESTORM_FLAME);
      // And what the world draws on any monster as it's struck, burns or dies (HOR-4951, cosmetics.ts).
      for (const name of COSMETIC_SHEETS) addMissile(required, name);
      // And the auras' overlays, from the classes' missiles (HOR-632), and those a monster's curse or Conviction puts on
      // her (HOR-3978).
      for (const name of [...OVERLAY_SHEETS, ...HERO_OVERLAY_SHEETS]) loadClassMissile(name);
      const act = stageOf(world);
      const index = catalogAct(world);
      const actTime = world.time - world.actStart;
      // The act boss comes first of all: within NEAR of his time (or once his art is coming, so it's never dropped and
      // loaded again) for sure, and from LOOKAHEAD on ahead of everything else that would fit.
      const coming = act.boss && actTime + LOOKAHEAD >= ACT_LENGTH ? bossDemand(act.boss) : emptyDemand();
      const bossLook = act.boss && monsterType(act.boss.monster).look;
      // On a phone a tier's boss is due only once its nine waves are done (HOR-3319): its clock stands a moment short of
      // his time through the ninth (terrorWaves.ts waveClock), and with him due the field's looks gave way to his, so
      // the ninth wave's packs never came in and he never came. Till then his art waits in the extras, behind the field.
      const waves = world.tristram ? null : this.waves;
      const bossDue = !!act.boss && (world.monsters.light && waves ? waves.done : actTime + NEAR >= ACT_LENGTH || (!!bossLook && world.monsters.has(bossLook)));
      // Not even once the ninth has all come: the field would give way to him, and what's left of the wave back off
      // uncounted. His download goes ahead of him from the ninth's start (MonsterBank.warm), not into memory: it's
      // held 11 s at least (FASTEST_WAVES).
      // Outside a tier his download goes ahead BOSS_WARM before his time (HOR-3418): asked for at NEAR, Diablo's and
      // Baal's files came over a phone's line as the clock ran out, and he came about 10 s late.
      if (world.monsters.light && act.boss && (waves ? !waves.done && waves.wave === WAVES - 1 : !this.cleared && actTime + BOSS_WARM >= ACT_LENGTH)) world.monsters.warm(bossDemand(act.boss));
      // The act's field: what it must have, except on a phone (monsterBank.ts FIELD_YIELDS, HOR-1249), where the bank
      // fits it within the budget, round the boss once he's due; once he has fallen, nothing more comes, and neither it, he nor the act's lookahead
      // is asked for any more: his body keeps what it plays (MonsterBank.collect), and the next act's opening has the
      // room, not Diablo's whole 137 MB and the Sanctuary's knights waiting with his body for the portal.
      const fallen = world.monsters.light && this.cleared;
      // The area the hero hasn't left yet goes on bringing its monsters, though the act's clock has moved past it.
      const ground = this.groundTime(actTime);
      if (!world.monsters.light) {
        for (const part of actParts(world, act, index, actTime - KEEP, actTime + NEAR, this.next)) mergeDemand(required, part);
        if (ground < actTime - KEEP) for (const part of actParts(world, act, index, ground, ground)) mergeDemand(required, part);
      } else if (!fallen) {
        // On a phone the field fits within the budget at every moment, an area's change and the act's opening too
        // (HOR-1249): a kind at a time in the order she needs them, the commonest of her area's for sure (unless the boss
        // is due: then he is what comes whatever his size).
        const parts = fieldParts(world, act, index, ground, actTime - KEEP, actTime + NEAR, this.next);
        if (!bossDue && parts.length) mergeDemand(required, parts.shift()!);
        field.push(...parts);
      }
      // The event due and waiting for its art (EVENT_ART_WAIT) is what the act must have, a phone's budget or not
      // (HOR-3623): in a phone's field it waited behind the area's commonest kind for room the budget never gave. The
      // next one alone: they fire in turn, the others behind it waiting, each then asked for as it comes up. Not on a
      // phone once the boss is due: his art comes first there, and the placeholder's ask (askForPlaceholders) follows.
      const due = act.events[this.next];
      if (!fallen && !(world.monsters.light && bossDue) && due && due.at <= actTime) mergeDemand(required, demandOf(world, due) ?? emptyDemand());
      // The run's treasure thief (HOR-2552, thief.ts): his look within NEAR of his second for sure, from LOOKAHEAD on
      // as it fits; once he's on the field the elites' below keep it.
      const thief = world.thief;
      if (thief && !thief.met && !world.farm && thief.act === world.act && actTime + LOOKAHEAD >= thief.at) {
        const part = emptyDemand();
        demandType(part, THIEF_KIND, { leads: 'alone' });
        if (actTime + NEAR >= thief.at) mergeDemand(required, part);
        else extras.push(part);
      }
      // And Krampus's (HOR-9088), the same way.
      const krampus = world.krampus;
      if (krampus && !krampus.met && !world.farm && krampus.act === world.act && actTime + LOOKAHEAD >= krampus.at) {
        const part = emptyDemand();
        demandType(part, KRAMPUS_KIND, { leads: 'alone' });
        if (actTime + NEAR >= krampus.at) mergeDemand(required, part);
        else extras.push(part);
      }
      // (His sounds stay: his death cry plays as he falls.)
      if (fallen) for (const key of coming.sounds) required.sounds.add(key);
      else if (bossDue) mergeDemand(required, coming);
      else extras.push(coming);
      // Elites still standing keep their art, missiles and sounds while they're new or being fought (but not past the
      // act boss's art coming in: Diablo's 131 MB beside a seal boss fought for two minutes would be too much, and so
      // would Baal's 128 MB beside his five waves). The newest come first.
      const bossComing = !!act.boss && actTime + LOOKAHEAD >= ACT_LENGTH;
      const fresh: Demand[] = [];
      const fought: Demand[] = [];
      // (One already backing off is on its way out for good.)
      const elites = world.enemies.filter((e) => !e.dead && !e.retiring && e.rank !== 'normal' && e.rank !== 'breakable' && staying(world, e, bossComing, ground));
      for (const e of elites.sort((a, b) => b.born - a.born)) {
        const part = emptyDemand();
        // One that came before its art waits for its own colours (dressAs), not its kind's (HOR-2626).
        demandType(part, e.kind, { look: e.look ?? e.dressAs, self: true });
        // The Diablo Clone's Armageddon's rock and blast, which D2 draws from code (HOR-406).
        if (e.clone) for (const name of CLONE_GEDDON) addMissile(part, name);
        if (holding(world, e, ground)) mergeDemand(required, part);
        else (world.time - e.born < ELITE_STAY ? fresh : fought).push(part);
      }
      // A monster in view drawn as its placeholder (or a stand-in) asks for its art as what the act must have, its fails
      // retried as they come due, and says so in the diagnostics once it's still one PLACEHOLDER_ASK after it came
      // (HOR-2626). On a light field what's on screen never waits for room (monsterBank.ts fitPhone, HOR-8104).
      if (!this.cleared) this.askForPlaceholders(world, required);
      // The horde of the area he just left: ordinary monsters in view keep their art while they're on him, up to
      // HORDE_STAY past the act's last need of it.
      for (const look of required.looks.keys()) this.needed.set(look, world.time);
      for (const part of field) for (const look of part.looks.keys()) this.needed.set(look, world.time);
      const horde: Demand[] = [];
      const kept = new Set<string>();
      for (const e of world.enemies) {
        // One still waiting for its look (dress, above) asks for it, so the look comes for it (HOR-913).
        const look = e.look ?? e.dressAs ?? e.type.look;
        if (e.dead || e.retiring || e.rank !== 'normal' || !look || kept.has(look) || required.looks.has(look)) continue;
        if (!inView(world, e) || world.time - (this.needed.get(look) ?? e.born) > HORDE_STAY) continue;
        kept.add(look);
        const part = emptyDemand();
        demandType(part, e.kind, { look, self: true });
        // In a tier on a desktop it's what the act must have (HOR-3430): as extras past the budget, Act V's big kinds
        // backed off mid-fight as the area changed, their kills lost to the race. A phone's budget keeps it an extra.
        if (world.terror && !world.monsters.light) mergeDemand(required, part);
        else horde.push(part);
      }
      // (Not on a phone once he has fallen: nothing more comes, and what's in memory of them would go first, Diablo's
      // 137 MB held for the act's lookahead while Act V's opening waited.)
      if (!fallen) extras.push(...fresh, ...horde, ...actParts(world, act, index, actTime + NEAR, actTime + LOOKAHEAD), ...fought);
      // Once the act boss has fallen, the next act's opening, as far as it fits; not during the fight, which a hero may
      // lose or leave (HOR-706: the next act's bytes for nothing). A Cow run ends in the farm.
      // (On a phone a kind at a time, as much of it as fits beside his body.)
      const next = world.act + 1;
      if (this.cleared && !world.farm && next < ACTS.length) extras.push(...(world.monsters.light ? fieldParts(world, ACTS[next], next, 0, 0, LOOKAHEAD) : actParts(world, ACTS[next], next, 0, LOOKAHEAD)));
    }
    const late = this.roomSince !== null && world.time - this.roomSince >= ROOM_WAIT;
    // What's on screen, for a light field's fitting (HOR-8104): what monsters in view wear, and what they're drawn as
    // their placeholder for want of.
    if (world.monsters.light) world.monsters.see(world);
    world.monsters.request(required, extras, field, late);
    if (world.monsters.light) this.roomSince = world.monsters.waiting ? (this.roomSince ?? world.time) : null;
    // A look's FIELD_ART_WAIT starts over once it's in or no longer asked for.
    for (const look of this.artWait.keys()) if (!world.monsters.wants(look) || world.monsters.anims(look)) this.artWait.delete(look);
    world.monsters.collect(world);
  }

  /** Looks a monster drawn as its placeholder asked for again, noted once an act each (askForPlaceholders). */
  private placeholders = new Set<string>();

  /**
   * HOR-2626: what came before its art (an event's ring, swarm or super unique past EVENT_ART_WAIT, a champion pack, a
   * brood) asked for it only as an extra, and only while its event, ELITE_STAY or HORDE_STAY lasted: on 20261023.2,
   * with the act's loads failing, a phone in Act II's Rocky Waste and a desktop in Act IV's Outer Steppes drew every one
   * as a white disc, and the discs stayed once the loads came back. Each in view now asks for its look in `required`,
   * which comes whatever the budget (on a phone at once, what's not on screen giving way to it: MonsterBank.see,
   * HOR-8104), and once it's still one PLACEHOLDER_ASK after it came its look's state goes into the diagnostics once an
   * act ("not asked for" the first time a look the bank never had is noted: it's noted before the look's first ask). One
   * out of view whose look nothing asks for backs off and goes (MonsterBank.collect).
   */
  private askForPlaceholders(world: World, required: Demand) {
    const index = monsterData()?.index;
    for (const e of world.enemies) {
      if (e.dead || e.retiring || e.rank === 'breakable' || !e.type.look || dressed(e)) continue;
      if (!inView(world, e)) continue;
      // Its own colours where they were extracted, else its kind's (spawnEnemy's choice).
      const look = e.dressAs && index?.[e.dressAs] ? e.dressAs : e.type.look;
      if (!index?.[look]) continue;
      if (!required.looks.has(look)) demandType(required, e.kind, { look, self: true });
      if (world.time - e.born < PLACEHOLDER_ASK || this.placeholders.has(look)) continue;
      this.placeholders.add(look);
      diagnostics.note('warn', `monster art: ${look} drawn as its placeholder past ${PLACEHOLDER_ASK} s, asked for again (${world.monsters.stateOf(look)})`);
    }
  }

  /**
   * Whether the field may spawn a monster of `look` (HOR-3890): its art is in; or the bank asks for it and its pose failed
   * to load, or it has waited FIELD_ART_WAIT, and it comes as a stand-in, dressed once the art is in (requestAssets). A
   * look the bank doesn't ask for (a phone's field waiting for room, FIELD_YIELDS) waits: a stand-in in view asks for its
   * art past the budget (askForPlaceholders).
   */
  private artReady(world: World, look: string | null) {
    // A lockstep run never waits on this machine's art (HOR-1650, monsterBank.ts artIn).
    if (!look || artIn(world, look)) return true;
    if (!world.monsters.wants(look)) return false;
    if (world.monsters.failed(look)) return true;
    const since = this.artWait.get(look);
    if (since === undefined) this.artWait.set(look, world.time);
    return since !== undefined && world.time - since >= FIELD_ART_WAIT;
  }

  /** Spawns a D2 pack of `kind` just off-screen (its group, each with its party); returns how many came. */
  private spawnPack(world: World, kind: EnemyKind, budget: number) {
    const type = monsterType(kind);
    // Not loaded yet (or dropped): wait rather than show it as a stand-in, but not for good (artReady).
    if (!this.artReady(world, type.look)) {
      this.artHeld = true;
      return 0;
    }
    if (type.behaviour === 'nest' && world.enemies.filter((e) => !e.dead && e.type === type).length >= MAX_NESTS) return 0;
    if (rangedFull(type, this.ranged, this.rangedCap + this.rangedLift)) {
      this.rangedHeld = true;
      return 0;
    }
    const p = offscreenPoint(world, fieldAngle(world));
    // Each of the pack brings its party (a Fallen Shaman's Fallen, a Flayer's Flayers, HOR-323) once every minion kind's
    // look is in; with two minion types the members take turns between them (a Flayer Shaman's Flayers and blowgun
    // Flayers, HOR-321). The pack is cut to the frame's budget a member at a time, but a member's party comes whole, as
    // D2 spawns its PartyMin-PartyMax with it: cut to what was left of the budget, a second's batch of two or three left
    // an Oblivion Knight without the Doom Knights it comes with, and the Chaos Sanctuary filled with knights alone
    // (HOR-202). bestiary.ts fieldPack.
    const ready = partyKinds(type).every((kind) => this.artReady(world, monsterType(kind).look));
    const came: Enemy[] = [];
    const pack = fieldPack(type, budget, ready, between);
    this.debt += packDebt(type, pack, budget);
    for (const party of pack) {
      const member = spawnEnemy(world, kind, p.x + (simRandom() - 0.5) * 50, p.y + (simRandom() - 0.5) * 40, hordeOptions(world, kind));
      came.push(member);
      party.forEach((follower, i) => {
        const minion = spawnEnemy(world, follower, p.x + (simRandom() - 0.5) * 70, p.y + (simRandom() - 0.5) * 50, hordeOptions(world, follower));
        // A Siege Beast's first imp rides on its back.
        if (type.behaviour === 'siege' && i === 0) mount(minion, member);
        came.push(minion);
      });
    }
    this.ranged += countField(came).ranged;
    return came.length;
  }

  private fire(world: World, event: StageEvent, phase: Phase) {
    switch (event.type) {
      case 'ring': {
        for (let i = 0; i < event.count; i++) {
          const p = offscreenPoint(world, (i / event.count) * Math.PI * 2);
          spawnEnemy(world, event.monster, p.x, p.y, hordeOptions(world, event.monster));
        }
        break;
      }
      case 'swarm': {
        // A flock that enters on one side and flies straight through where the player is.
        const angle = simRandom() * Math.PI * 2;
        const origin = offscreenPoint(world, angle, 80);
        const heading = { x: -SimMath.cos(angle), y: -SimMath.sin(angle) };
        for (let i = 0; i < event.count; i++) {
          const side = (simRandom() - 0.5) * 180;
          const back = simRandom() * 140;
          spawnEnemy(world, event.monster, origin.x - heading.y * side - heading.x * back, origin.y + heading.x * side - heading.y * back, {
            heading,
            ...hordeOptions(world, event.monster),
          });
        }
        break;
      }
      case 'champion': {
        const all = monstersOf(phase, world, catalogAct(world)).map(idOf).filter((id) => monsterType(id).behaviour !== 'nest');
        // On a phone a kind of the area's whose look didn't fit yet waits (HOR-1249): the pack is of one that's in.
        const dressed = world.monsters.light ? all.filter((id) => artIn(world, monsterType(id).look)) : [];
        const kinds = dressed.length ? dressed : all;
        // Each act's pack every 90 s is a champion pack with its chest; it counts as one of the area's (HOR-455).
        this.championPack(world, pick(kinds), true);
        this.packsDue--;
        break;
      }
      case 'superUnique': {
        // The Diablo Clone a Stone of Jordan called (HOR-406, clone.ts), in the tier's first super unique's place.
        if (cloneIn(world, event)) {
          this.cloneComes(world);
          break;
        }
        const su = monsterData()?.catalog.superUniques[event.id];
        const mods = tierElite(world, superUniqueMods(event, su?.mods ?? [], world.difficulty), true, event.monster);
        // In a tier a key holder comes in as such (HOR-6490): "The Countess is here", in the arrival's gold.
        const here = world.terror ? keyHolderHere(event.id) : null;
        const boss = this.boss(world, event.monster, event.name, mods, su?.sprite ?? null, here ? { ...event, banner: here } : event);
        boss.life = boss.maxLife *= event.life ?? 1;
        if (event.treasure) boss.treasure = event.treasure(world.difficulty, world.itemLevel);
        // The Countess, the Summoner and Nihlathak hold D2's keys (HOR-6157, pandemonium.ts), a Terror tier's to drop.
        const key = keyOf(event.id);
        if (key) boss.key = key;
        if (event.holds) boss.holdsTill = phaseAt(stageOf(world), event.at).until * 60;
        if (event.ends) {
          world.cowKing = boss;
          // The Cow tier's King stands in for its act boss (HOR-2152): his doom runs from his coming, as theirs does.
          if (world.terror) this.bossAt = world.time;
        }
        const minions = this.minions(world, boss, su ? between(su.minions) : 3);
        if (event.seal) this.seals.push(boss);
        if (event.wave) {
          // Baal's summoning bolts burst where his wave steps out; he laughs, and his music takes over the Throne.
          for (const e of [boss, ...minions]) spawnMissile(world, 'baal spawn monsters exp', e.x, e.y, { side: 'foe' });
          play('taunt.baal', { delay: 0.4 });
          playMusic('baal');
        }
        break;
      }
      case 'unique': {
        const boss = this.boss(world, event.monster, event.name, tierElite(world, withExtraMods(event.mods ?? [], world.difficulty, monsterType(event.monster)), true, event.monster), null);
        boss.life = boss.maxLife *= event.life ?? 1;
        this.minions(world, boss, event.minions ?? between(boss.type.party));
        break;
      }
    }
  }

  /**
   * The Diablo Clone (HOR-406, clone.ts) comes in a super unique's place: Diablo's art, AI and skills with his own row's
   * damage, speed and resistances and his Armageddon, a tier's act boss's life of the act times D2's ratio (CLONE_LIFE),
   * at D2's level 110 at the least. No doom ever takes him, and he brings no minions.
   */
  private cloneComes(world: World) {
    world.clone!.met = true;
    const p = offscreenPoint(world, fieldAngle(world));
    const actBoss = ACTS[Math.min(world.act, ACTS.length - 1)].boss.monster;
    const boss = spawnEnemy(world, cloneKind(), p.x, p.y, { rank: 'boss', name: CLONE_NAME, superUnique: true, statsAs: 'actBoss', sizedAs: actBoss, tierLevel: cloneLevel(world.terror!.tier) });
    boss.life = boss.maxLife *= CLONE_LIFE;
    boss.clone = true;
    world.boss = boss;
    world.events.push({ type: 'banner', text: `${CLONE_NAME} approaches`, key: 'arrival' });
    world.events.push({ type: 'cloneCame' });
    bossArrives(CLONE_NAME);
  }

  private boss(world: World, kind: EnemyKind, name: string, mods: string[], look: string | null, o: { banner?: string | null; wave?: boolean } = {}) {
    // One that never walks (Coldworm the Burrower in her lair) is found in view rather than left off-screen, as is one of
    // Baal's waves, which he summons in front of you.
    const near = monsterType(kind).behaviour === 'nest' || o.wave;
    const p = near ? offscreenPoint(world, undefined, -0.45 * FIELD_RADIUS) : offscreenPoint(world, fieldAngle(world));
    const boss = spawnEnemy(world, kind, p.x, p.y, { rank: 'boss', name, mods, look, superUnique: true });
    world.boss = boss;
    world.quests?.namedArrived(world, boss);
    const banner = o.banner === undefined ? `${name} approaches` : o.banner;
    // One arrival at a time, as D2 prints one message at a time: a second replaces the first rather than stacking.
    if (banner) world.events.push({ type: 'banner', text: banner, key: 'arrival' });
    bossArrives(name);
    return boss;
  }

  /**
   * The champion pack that guards Worldstone Shards 6-10 (HOR-3194, shardView.ts), round it at `at` as the hero nears
   * it: one of the area's packs, of a kind of the phase whose art is in, dropping D2's items and no chest, as the
   * field's own champion packs do. False while none of the phase's art is in, or once the act is cleared.
   */
  guardPack(world: World, at: { x: number; y: number }): boolean {
    if (this.done) return false;
    const phase = phaseAt(stageOf(world), world.time - world.actStart);
    const kinds = monstersOf(phase, world, catalogAct(world))
      .map(idOf)
      .filter((id) => {
        const type = monsterType(id);
        return type.behaviour !== 'nest' && this.artReady(world, type.look);
      });
    if (!kinds.length) return false;
    this.championPack(world, pick(kinds), false, at);
    return true;
  }

  /**
   * A champion pack of `kind`, all of one flavour as D2's are; its chest drops from the last of it to fall. Off the
   * screen where the field's packs come, or round `at`.
   */
  private championPack(world: World, kind: EnemyKind, chest: boolean, at?: { x: number; y: number }) {
    // On the emptiest side of the ring round her (HOR-458), as the field's packs come.
    const p = at ?? offscreenPoint(world, fieldAngle(world));
    const rolled = weighted(DIFFICULTY[world.difficulty].champions);
    // A Terror tier's Possessed Champions (HOR-548): every pack is Possessed, and carries the tier's mods.
    const flavour = world.terror && allPossessed(world.terror.affixes) ? 'possessed' : rolled;
    const mods = tierElite(world, [flavour], false, kind);
    const count = 2 + Math.floor(simRandom() * 2);
    const pack: Enemy[] = [];
    for (let i = 0; i < count; i++) {
      pack.push(spawnEnemy(world, kind, p.x + (simRandom() - 0.5) * 50, p.y + (simRandom() - 0.5) * 40, { rank: 'champion', mods }));
    }
    championPack(pack, chest);
  }

  /**
   * One of the area's MonU placements (HOR-455): a random unique four times in five, else a champion pack, of a kind of
   * the phase whose art is in, dropping D2's items and no chest. False while none of the phase's art is in.
   */
  private elitePack(world: World, phase: Phase) {
    const kinds = monstersOf(phase, world, catalogAct(world))
      .map(idOf)
      .filter((id) => {
        const type = monsterType(id);
        return type.behaviour !== 'nest' && this.artReady(world, type.look);
      });
    if (!kinds.length) return false;
    const kind = pick(kinds);
    if (rollsUnique()) this.randomUnique(world, kind, offscreenPoint(world, fieldAngle(world)));
    else this.championPack(world, kind, false);
    return true;
  }

  /**
   * D2's random unique (HOR-358): a gold-named boss of `kind` with the difficulty's random mods (those that roll on its
   * kind) and 3-6 minions, unheralded and at its kind's pace as D2's are (enemies.ts keepsPace), dropping as a unique
   * does but no chest. Its minions are its kind's minion type when that's in (the phase's monsters bring their parties'
   * looks), else more of its kind.
   */
  private randomUnique(world: World, kind: EnemyKind, p: { x: number; y: number }) {
    const mods = tierElite(world, randomUniqueMods(world.difficulty, monsterType(kind)), true, kind);
    const boss = spawnEnemy(world, kind, p.x, p.y, { rank: 'boss', name: randomUniqueName(), mods });
    boss.randomUnique = true;
    championPack([boss], false);
    const minion = uniqueMinionKind(boss.type);
    const look = monsterType(minion).look;
    this.minions(world, boss, between(RANDOM_UNIQUE_MINIONS), artIn(world, look) ? minion : kind);
  }

  /**
   * A unique's minions: its monster's minion type (or more of its own kind), with the mods D2 makes work on a minion
   * (randomUniques.ts minionMods, HOR-412): a Teleportation unique's minions don't blink, a Cursed one's don't curse.
   */
  private minions(world: World, boss: Enemy, count: number, kind: EnemyKind = uniqueMinionKind(boss.type)) {
    const minions: Enemy[] = [];
    const mods = minionMods(boss.mods);
    for (let i = 0; i < count; i++) {
      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      minions.push(spawnEnemy(world, kind, boss.x + SimMath.cos(angle) * 40, boss.y + SimMath.sin(angle) * 30, { leader: boss, mods }));
    }
    return minions;
  }

  /**
   * Keeps barrels and urns scattered just off-screen, so there's always something to kick open as you move. The
   * scenery's containers (HOR-1117) don't count: they come on top of these.
   */
  private placeProps(world: World) {
    let props = 0;
    for (const e of world.enemies) if (!e.dead && e.rank === 'breakable' && e.opens === undefined) props++;
    for (; props < PROPS; props++) {
      const p = offscreenPoint(world, undefined, 40 + simRandom() * 300);
      spawnEnemy(world, randomProp(), p.x, p.y);
    }
  }
}

/**
 * Whether an elite holds its ground whatever, its art what the act must have: the act boss, the Cow King (whose death
 * ends a Cow run), the Search for Cain's Treehead or Rakanishu while it waits on them (HOR-2094), the treasure thief, Krampus,
 * Uber Tristram's three (HOR-6185), a Terror tier's key holder (the Countess, the Summoner, Nihlathak: HOR-6425, as
 * D2's stay till they fall), and one that holds its area (the Ancients) while the hero's `ground` (act time, stage.ts
 * groundTime) is short of its end (HOR-5167).
 */
function holding(world: World, e: Enemy, ground: number) {
  return (
    e.rank === 'actBoss' ||
    e === world.cowKing ||
    !!e.questHeld ||
    !!e.thief ||
    !!e.krampus ||
    !!e.clone ||
    !!e.prime ||
    (!!e.key && !!world.terror) ||
    (e.holdsTill !== undefined && ground < e.holdsTill)
  );
}

/**
 * Whether an elite still holds its ground: those holding it whatever (holding) always, others while new, or while hurt
 * and in the field (reach.ts) until the act is two areas past where they came; with the act boss on its way, while hurt
 * and in the field however long that takes (HOR-1182), its art the bank's last call. `ground` is the act time of the
 * hero's ground (stage.ts groundTime): the act's own clock unless the stage says otherwise.
 */
export function staying(world: World, e: Enemy, bossComing: boolean, ground = world.time - world.actStart) {
  const age = world.time - e.born;
  if (holding(world, e, ground) || age < ELITE_STAY) return true;
  const act = stageOf(world);
  const areas = act.phases.indexOf(phaseAt(act, world.time - world.actStart)) - act.phases.indexOf(phaseAt(act, e.born - world.actStart));
  if (areas >= 2) return false;
  // In the field, not the screen (reach.ts, HOR-3421): one hurt 500 units to her side held on 16:9 and backed off on 4:3.
  const fought = inField(world.view, e.x - world.player.x, e.y - world.player.y) && e.life < e.maxLife;
  return fought && (bossComing || age < ELITE_STAY_FOUGHT);
}

function inView(world: World, e: Enemy) {
  return Math.abs(e.x - world.player.x) < world.view.halfW && Math.abs(e.y - world.player.y) < world.view.halfH;
}

/**
 * The events a request asks for (HOR-3623): those between act-times `from` and `to`, and every one not yet fired (from
 * `next`, the Director's) whose time is by `to`. A tier's clock follows its waves (terrorWaves.ts waveClock) and leapt
 * a request's window between two requests: an event it leapt was never asked for, and came drawn as its placeholder
 * ("not asked for" in the diagnostics: Toorc Icefist, the Infector of Souls on 20261026.4's phones).
 */
export function wantedEvents<E extends { at: number }>(events: readonly E[], next: number, from: number, to: number): E[] {
  return events.filter((event, i) => event.at <= to && (event.at >= from || i >= next));
}

/**
 * What `act` needs between act-times `from` and `to`, in the order it's needed: one part per phase (its monsters on
 * the run's difficulty, by the catalog's act `index`) and per event, then its boss.
 */
function actParts(world: World, act: StageDef, index: number, from: number, to: number, next = Infinity) {
  const parts: { at: number; demand: Demand }[] = [];
  let start = 0;
  for (const phase of act.phases) {
    const end = phase.until * 60;
    if (start <= to && end >= from) {
      const demand = emptyDemand();
      for (const m of monstersOf(phase, world, index)) demandType(demand, idOf(m));
      parts.push({ at: start, demand });
    }
    start = end;
  }
  for (const event of wantedEvents(act.events, next, from, to)) {
    const demand = demandOf(world, event);
    if (demand) parts.push({ at: event.at, demand });
  }
  parts.sort((a, b) => a.at - b.at);
  if (act.boss && to >= ACT_LENGTH) parts.push({ at: ACT_LENGTH, demand: bossDemand(act.boss) });
  return parts.map((p) => p.demand);
}

/**
 * On a phone (FIELD_YIELDS, HOR-1249): what `act` needs between act-times `from` and `to`, a part per monster kind (with
 * its party and what it brings), in the order the hero needs them, for the bank to fit within its budget in that order:
 * the area she stands in (`ground`), its commonest kind first; the events (super uniques, rings, swarms), in their time;
 * the area ahead; the area behind her last, so as she walks into the next area the old one's looks give way to its.
 * An area's kinds go by how often they come: what waits is what she'd meet least.
 */
function fieldParts(world: World, act: StageDef, index: number, ground: number, from: number, to: number, next = Infinity): Demand[] {
  const here = phaseAt(act, ground);
  const kinds = (phase: Phase) => {
    const weights = new Map<string, number>();
    for (const m of monstersOf(phase, world, index)) weights.set(idOf(m), (weights.get(idOf(m)) ?? 0) + (typeof m === 'string' ? 1 : m.weight));
    return [...weights].sort((a, b) => b[1] - a[1]).map(([id]) => {
      const demand = emptyDemand();
      demandType(demand, id);
      return demand;
    });
  };
  const ahead: Demand[] = [];
  const behind: Demand[] = [];
  let start = 0;
  let passed = true;
  for (const phase of act.phases) {
    const end = phase.until * 60;
    if (phase === here) passed = false;
    else if (start <= to && end >= from) (passed ? behind : ahead).push(...kinds(phase));
    start = end;
  }
  const events: Demand[] = [];
  for (const event of wantedEvents(act.events, next, from, to)) {
    const demand = demandOf(world, event);
    if (demand) events.push(demand);
  }
  const [first, ...rest] = kinds(here);
  return [...(first ? [first] : []), ...events, ...rest, ...ahead, ...behind];
}

/**
 * Where on the ring round her the next pack comes in (HOR-458): the emptiest of SECTORS sectors, counting the monsters
 * within `reach` of her (props and the ones backing off apart), at a random angle inside it, the first of the emptiest
 * from a random start on a tie. The field closes in from every side: walking away from the crowd at her back walks into
 * the next pack, where a random angle sent half of them in behind her to trail a hero they couldn't catch. enemies.ts
 * still brings the ones left far behind back in ahead of her (field.ts leftBehind).
 */
export function ringAngle(
  x: number,
  y: number,
  enemies: readonly Pick<Enemy, 'x' | 'y' | 'dead' | 'rank' | 'retiring'>[],
  reach: number,
  random: () => number = simRandom,
): number {
  const counts = new Array<number>(SECTORS).fill(0);
  const step = (Math.PI * 2) / SECTORS;
  for (const e of enemies) {
    if (e.dead || e.retiring || e.rank === 'breakable') continue;
    const dx = e.x - x;
    const dy = e.y - y;
    if (dx * dx + dy * dy > reach * reach) continue;
    const angle = SimMath.atan2(dy, dx);
    counts[Math.floor((angle < 0 ? angle + Math.PI * 2 : angle) / step) % SECTORS]++;
  }
  const start = Math.floor(random() * SECTORS);
  let best = start;
  for (let i = 1; i < SECTORS; i++) {
    const sector = (start + i) % SECTORS;
    if (counts[sector] < counts[best]) best = sector;
  }
  return (best + random()) * step;
}

/** Whether Nightmare and Hell aim the packs at her emptiest side (step 2 of phase-2 with HOR-530: off, as D2's). */
const RING_AIM = false;

/** She has stood still this long (Player.stillFor, seconds): the Director stops aiming at the emptiest side. */
const STANDING = 2;

/**
 * ringAngle for this frame's field: the monsters short of being left behind (field.ts LEFT_BEHIND). While she stands her
 * ground, a random angle instead: she walks into no side, and the emptiest is the one her summons, traps or auras have
 * just cleared, so aiming there fed every pack into them.
 *
 * On Normal always a random angle, all round her as before HOR-458, since phase-2's re-scope
 * (docs/balance/2026-10-17-phase-2-rescope.md): Normal is the newcomer's and keeps live's fresh numbers (HOR-446,
 * 17 Oct), and HOR-458 found the aim on the emptiest side is what added its deaths. Nightmare and Hell keep the aim.
 */
/** A tier's ninth wave has all come in and its boss isn't due yet (HOR-3529): it waits on what's left. */
/** The ninth's ranged cap gives way once it held its picks this many seconds in a row with room (HOR-3673)... */
export const RANGED_HELD = 15;
/** ...by this many a second: about one pack of those that fight from afar. */
export const RANGED_GIVE = 3;

export const ninthIn = (w: Waves) => !w.done && lastWave(w) && w.sent >= waveDue(w);

export function fieldAngle(world: Pick<World, 'player' | 'enemies' | 'view' | 'difficulty'>) {
  if (!RING_AIM || world.difficulty === 'normal' || world.player.stillFor > STANDING) return simRandom() * Math.PI * 2;
  return ringAngle(world.player.x, world.player.y, world.enemies, fieldRadius(world.view) * LEFT_BEHIND);
}

/** What an act's boss brings: his look and what he summons, his sounds and taunt. */
export function bossDemand(boss: ActDef['boss']) {
  const demand = emptyDemand();
  demandType(demand, boss.monster, { leads: 'alone' });
  demand.sounds.add(tauntKey(boss.name));
  if (boss.name === 'Diablo') for (const key of DIABLO_SOUNDS) demand.sounds.add(key);
  return demand;
}

/** What a pack of `kind` skipped by a Pandemonium level's wave counts as sent: the pack and its parties D2 would bring (fieldPack). */
function skippedPack(kind: string, budget: number) {
  const pack = fieldPack(monsterType(kind), budget, true, between);
  return Math.min(budget, pack.reduce((n, party) => n + 1 + party.length, 0));
}

/** Whether her side has dealt anything yet (World.dealt): before, canHurt says no to everything (HOR-6202). */
const hasDealt = (world: Pick<World, 'dealt'>) => !!world.dealt && Object.keys(world.dealt.elements).length > 0;

/**
 * Whether the Diablo Clone comes in `event`'s place (HOR-406): a super unique of a tier whose hero he waits on, never one
 * whose fall ends the stage (the Cow tier's Cow King, its boss as an act's is: he never ebbs away, so in his place a hero
 * who can't beat him could never leave the farm).
 */
const cloneIn = (world: World, event: StageEvent) => event.type === 'superUnique' && !event.ends && !!world.terror && !!world.clone && !world.clone.met;

/** The Diablo Clone's Armageddon's art (HOR-406, enemies.ts geddonFalls): its tail, its rock and its blast. */
const CLONE_GEDDON = ['diablogeddontail', 'diablogeddonrock', 'diablogeddonexplosion'];

/** The Clone's kind: monstats.txt's diabloclone, or Diablo in an extraction from before HOR-406. */
const cloneKind = () => (monsterData()?.catalog.monsters[CLONE_KIND] ? CLONE_KIND : CLONE_STAND_IN);

/** What the Diablo Clone brings (HOR-406): his look, his Armageddon's art, Diablo's taunt and sounds. */
function cloneDemand() {
  const demand = emptyDemand();
  demandType(demand, cloneKind(), { leads: 'alone' });
  for (const name of CLONE_GEDDON) addMissile(demand, name);
  demand.sounds.add(tauntKey(CLONE_NAME));
  for (const key of DIABLO_SOUNDS) demand.sounds.add(key);
  return demand;
}

/** What an event brings in this world: the Clone's in the place he comes in (cloneIn), else its own (eventDemand). */
const demandOf = (world: World, event: StageEvent) => (cloneIn(world, event) ? cloneDemand() : eventDemand(event));

/** What an event brings (a champion pack is of the phase's monsters, already asked for). */
export function eventDemand(event: StageEvent) {
  const demand = emptyDemand();
  if (event.type === 'ring' || event.type === 'swarm') demandType(demand, event.monster, { leads: 'alone' });
  else if (event.type === 'unique') demandType(demand, event.monster, { leads: mostMinions(event) });
  else if (event.type === 'superUnique') {
    demandType(demand, event.monster, { look: monsterData()?.catalog.superUniques[event.id]?.sprite, leads: mostMinions(event) });
    if (event.wave) addMissile(demand, 'baal spawn monsters exp');
  } else return null;
  if (event.type === 'unique' || event.type === 'superUnique') demand.sounds.add(tauntKey(event.name));
  return demand;
}

/**
 * The most minions a unique or super unique comes with, as fire spawns them: a super unique's from superuniques.txt (3
 * when the catalog isn't extracted), a unique's as its event says, else its monster's party.
 */
function mostMinions(event: Extract<StageEvent, { type: 'unique' | 'superUnique' }>) {
  if (event.type === 'unique') return event.minions ?? Math.max(...monsterType(event.monster).party);
  const su = monsterData()?.catalog.superUniques[event.id];
  return su ? Math.max(...su.minions) : 3;
}

/** Whether every look an event brings is in. */
function eventArtIn(world: World, event: StageEvent) {
  const demand = demandOf(world, event);
  if (!demand) return true;
  for (const look of demand.looks.keys()) if (monsterData()?.index[look] && !artIn(world, look)) return false;
  return true;
}

const idOf = (entry: Phase['monsters'][number]) => (typeof entry === 'string' ? entry : entry.id);

/**
 * A phase's monsters on the run's difficulty: D2's Nightmare/Hell roster where it swaps them (difficulty.ts). A
 * Pandemonium level's champions and uniques leave out any kind her side can't hurt once she has dealt anything
 * (HOR-6202, the owner's "Ok to sorc fix on Furnace"), as its waves' packs never bring one (skipsKind); `waves` reads
 * the whole roster for those.
 */
function monstersOf(phase: Phase, world: World, act: number, waves = false) {
  const all = phaseMonsters(phase, monsterData()?.catalog.acts[act], world.difficulty);
  if (waves || !skipping(world)) return all;
  const hurt = all.filter((m) => hurtsKind(world, idOf(m)));
  return hurt.length ? hurt : all;
}

/** Whether a Pandemonium level leaves out what her side can't hurt now: once she has dealt anything (HOR-6202). */
const skipping = (world: World) => !!world.terror?.uber && hasDealt(world);

/**
 * Whether a Pandemonium level's wave counts a pack of `kind` as sent and brings none (HOR-6202): a kind her side can't
 * hurt. They never fell, filled the field to its cap and left the ninth wave no room to come, so its uber never did; a
 * Sorceress of spells met none of the three. Left out, the rest of the level's mix comes as it would: given their share,
 * a cold Sorceress's Furnace was all Pit Lords and Demon Tricksters, its deadliest two, and she died 56 times a run.
 */
const skipsKind = (world: World, kind: string) => skipping(world) && !hurtsKind(world, kind);

/** The catalog act whose areas the run's stage is in: its act's, or Act I's for the Moo Moo Farm (acts/cows.ts). */
function catalogAct(world: World) {
  return world.farm ? FARM_ACT : world.act;
}

function pickMonster(phase: Phase, world: World, waves = false) {
  return weighted(monstersOf(phase, world, catalogAct(world), waves).map((m) => (typeof m === 'string' ? [m, 1] : [m.id, m.weight])));
}

/**
 * Whether her side can hurt a monster of `kind` as a Pandemonium level sends it (combat.ts canHurt): its own
 * resistances, or the row its level gives it (enemies.ts UBER_RESISTS_AS). A kind not in the data counts as hurt.
 */
function hurtsKind(world: World, kind: string) {
  const uber = world.terror?.uber;
  const as = uber ? UBER_RESISTS_AS[uber]?.[kind] : undefined;
  try {
    return canHurt(world, { type: monsterType(as ?? kind) } as Enemy);
  } catch {
    return true;
  }
}

function weighted<T>(entries: [T, number][]): T {
  let roll = simRandom() * entries.reduce((n, [, w]) => n + w, 0);
  for (const [value, w] of entries) if ((roll -= w) < 0) return value;
  return entries[entries.length - 1][0];
}

function between([min, max]: [number, number]) {
  return min + Math.floor(simRandom() * (Math.max(min, max) - min + 1));
}

function pick<T>(list: T[]): T {
  return list[Math.floor(simRandom() * list.length)];
}

function randomProp(): EnemyKind {
  return simRandom() < 0.5 ? 'barrel' : 'urn';
}

/**
 * An elite's `mods` on a Terror tier (HOR-548, terrorAffixes.ts eliteMods): with the tier's it hasn't, a unique's
 * (`unique`) with its aura. Its own alone in any other run.
 */
function tierElite(world: World, mods: string[], unique: boolean, kind: EnemyKind): string[] {
  return world.terror ? eliteMods(world.terror.affixes, mods, unique, monsterType(kind)) : mods;
}

/** A horde monster's options on a Terror tier from tier 6 (HOR-548, terrorAffixes.ts hordeMods): the tier's minion mods. */
function hordeOptions(world: World, kind: EnemyKind): { mods?: string[] } {
  const mods = world.terror ? hordeMods(world.terror.affixes, world.terror.tier, monsterType(kind)) : [];
  return mods.length ? { mods } : {};
}

/**
 * A super unique's own mods on `difficulty`: its superuniques.txt row's `rowMods` with the difficulty's extra ones
 * (withExtraMods), as D2MOO D2GAME_SpawnSuperUnique_6FC6F690 rolls one per difficulty past Normal. None for one D2
 * places as its plain monster (HOR-2441: the Summoner, whose MONSTERSPAWN_SetupBossMods only starts his quest).
 */
export function superUniqueMods(event: { plain?: boolean; monster: string }, rowMods: string[], difficulty: Difficulty): string[] {
  return event.plain ? [] : withExtraMods(rowMods, difficulty, monsterType(event.monster));
}

/**
 * `mods` and the difficulty's extra random ones (DIFFICULTY extraMods) from monumod.txt's (randomUniques.ts
 * RANDOM_MODS), none it has already, and those that roll on its monster `type` (randomUniques.ts rollsOn).
 */
export function withExtraMods(mods: string[], difficulty: Difficulty, type?: RollsOn): string[] {
  const extra = randomMods(DIFFICULTY[difficulty].extraMods, mods, difficulty, type);
  return extra.length ? [...mods, ...extra] : mods;
}
