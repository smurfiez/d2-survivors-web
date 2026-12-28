/**
 * The in-page driver the balance harness plays a run with (HOR-140, HOR-193): kite.ts and matrix.ts send it into the
 * page as source, so it keeps to itself (the picker comes in as an argument, sent as source too). Installed as
 * window.__harness, it plays the run to its end and keeps its tallies there.
 *
 * It stops the game's ticker and steps `game.update(1/30)` itself (the game's tick, HOR-1649) while the run is playing,
 * steering every tick through `game.input.moveVector`. It kites: it orbits the horde at `keep` from its nearest edge (a caster at range, a Barbarian,
 * a Paladin or a melee build at its edge: builds.ts BuildDef.melee), backing further off the more it's hurt, stepping
 * sideways out of the line of missiles coming its way, running out from under the monsters that shoot when it's hurt
 * (FLEE), and walking a wide circle when nothing is near. It picks up
 * chests and nearby gems when it's calm, and when hurt goes for potions on the floor or kicks barrels and urns open for
 * them, and drinks from its belt as D2's players do with 1-4. Each level-up takes the first card or the build's (picker.ts decide), with keys as a player presses them
 * (a level-up of attribute cards alone banks its points without a screen, and they're spent by the plan, HOR-389):
 * 1-3, R to reroll, X to skip, B then the card to banish. Between acts ('travel') and while the act's monster art is
 * loading, real time passes as a player's would. It stops when the run ends, at `maxMinutes` of world time, or (with
 * `toAct`) as the run leaves that act through its portal, which she walks straight into as it opens (HOR-409).
 *
 * With the balance probe on (?probe, src/game/balanceProbe.ts) every hit is counted by what dealt it, in god mode too;
 * without it, what the hero takes is read off her life frame by frame. Its last 40 hits (`recent`) and how many of the
 * monster missiles aimed at her hit (`missiles`) go in each run's record (matrix.ts).
 *
 * With `afkFrom` (matrix.ts --afk, the pacing review, HOR-394) she stands still from that act of the run on, as an idle
 * player does: no steering, no drinking from the belt, no walk into the act's portal (it takes her once its wait runs
 * out). Her cards are still picked by the plan, her points still spent, and with `equip` she still wears what she
 * carries.
 *
 * The pacing review's tallies (HOR-394), by the minute: her lowest share of life, what she drank and what came back
 * to her (regeneration, leech, potions), and how many skills and passives the build holds; each hit she takes by what
 * dealt it and where she stood (hitContext); each chest she opened and what it gave; each time a slot filled.
 *
 * With `equip` (matrix.ts and kite.ts --equip, HOR-282) she wears what she finds, as a player does: every EQUIP_EVERY
 * seconds of world time that she carries anything, and as each act begins, she opens the character screen (C), puts on
 * the carried item that most raises her worn set's worth (gear.ts bestUpgrade: loot-ladder.ts's weights, attack-only
 * stats left out for a caster) with the game's own equip (right-click), again while one still does, then picks up
 * each item left in the inventory and drops it at her feet (the game's drop, HOR-213), and closes the screen. The run
 * holds while it's open, as D2's single player does for its panels, so it costs no world time. Leaving what she doesn't
 * wear keeps the inventory from filling by Act III, so the later acts' drops still reach her. What she wears as each
 * act begins (`gear`), each swap (`equips`) and what she left behind (`dropped`) go in the run's record. The way through
 * an act's portal leaves the floor's gear behind (HOR-1238), so before she walks in she walks over the gear on the floor
 * that would raise her worn set, nearest first, while the portal's backstop leaves time (gearToFetch, `fetched`).
 */
import type { decide as Decide, Plan } from './picker.ts';
import type { SimMath } from '../../src/game/simMath.ts';

/**
 * The math the driver steers by: the simulation's own (src/game/simMath.ts, HOR-1651), handed in, so where she walks is
 * the same to the bit in every engine; Math's own where none is given (the unit tests).
 */
type Trig = Pick<typeof SimMath, 'sin' | 'cos' | 'atan2' | 'hypot'>;

export interface DriverOptions {
  maxMinutes: number;
  /** How far from the horde's nearest edge the hero keeps. */
  keep: number;
  /** The build's plan, or null to take the first card every time. */
  plan: Plan | null;
  /** Stops as the run leaves this act (1-5) through its portal, its boss dead: an act-only check (HOR-216, leavingAct). */
  toAct?: number;
  /**
   * Plays on the game's own ticker in real time rather than stepping it (HOR-286, tools/perf/longrun.ts): it steers
   * each frame before the game's update, so frame times are a player's. `window.__harness.realTime` switches it while
   * the run goes on (a stepped run measured in real time now and then).
   */
  realTime?: boolean;
  /** Wears the best of what she finds and leaves the rest behind (HOR-282). Off by default. */
  equip?: boolean;
  /** With `equip`: her spells take nothing from attack-only stats, so they count nothing (gear.ts isCaster). */
  caster?: boolean;
  /** With `equip`: resistances weighed by the life they're worth on the difficulty (gear.ts ResistContext), not the loot ladder's flat 0.5. */
  resists?: boolean;
  /** With `equip`: the D2 item type of the only weapons she wears (builds.ts BuildDef.weapon, gear.ts ofKind). */
  weapon?: string;
  /**
   * Goes on past Baal this many times (HOR-375): CONTINUE TO NIGHTMARE, then Hell, the same run. Its acts on a
   * continued difficulty are numbered on from Normal's: Nightmare's Act I is the record's act 6, Hell's act 11.
   */
  continueRun?: number;
  /**
   * Starts the next difficulty this many times as the hero who beat Baal (HOR-465's saved-hero start, HOR-530): at
   * Baal's screen END THE RUN, then the menu's start of the next difficulty, which puts her back as he fell and on past
   * him (Game.startRun), with Charsi's Resurrects again and the gear the class wears. Numbered as continueRun's acts.
   */
  savedStarts?: number;
  /** Walks into the cow portal where Griswold falls, as soon as it opens (HOR-375). */
  cow?: boolean;
  /**
   * A Terror tier run (HOR-836, job.ts startTier): each tier played is tallied (`tiers`), maxMinutes counts from the
   * tier's start, and its boss's death is a victory. With `climb`, a cleared tier goes on as NEXT TIER does, into the
   * next tier's offer `cleared % 3` (so the acts vary), until she dies. A tier she neither clears nor dies in within
   * `tierMinutes` (world minutes) ends the run: 'tier limit', the field piling up past what a tier run means.
   */
  terror?: { climb: boolean; tierMinutes?: number };
  /**
   * The gate's career (HOR-2215, career.ts): one kept hero from Normal's Act I to Hell's Baal, as a player carries her.
   * Each run's end goes to the camp (`camp`) and on through the waypoint's own start (Game.startRun): the next
   * difficulty as the hero Baal kept, or after a death the same one again (a new level-1 hero on Normal). It stops as
   * Hell's Baal falls, after `minutes` world minutes in all, or at `deaths` deaths on one difficulty. Each run is an
   * `attempts` line; the save as Hell's first start and as Hell's Baal fell, after the camp, are `saves.hell` and
   * `saves.terror`, which the arms from them start as (job.ts). Implies `quests`.
   */
  career?: { minutes: number; deaths: number; camp: CampPlan };
  /**
   * Walks to the Search for Cain's goals when they're up (HOR-2215): the Scroll of Inifuss on the floor, the unlit
   * Cairn Stones, their portal to Tristram, and in Tristram the gibbet and the portal back. Keeps quest items.
   */
  quests?: boolean;
  /** Between a climb's tiers, the camp first (HOR-2215): what NEXT TIER's way back by the waypoint lets a player do. */
  camp?: CampPlan;
  /**
   * Skill modifiers for a run with no camp (HOR-2581, matrix.ts --mod-points): a kept hero standing still spends her
   * points at its start as the career's camp would. A career's or a climb's are its camp's (CampPlan.mods).
   */
  mods?: ModPlan;
  /** `maxMinutes` counts from the run's start, not world time 0: a kept hero's start comes in with her clock run on. */
  fromStart?: boolean;
  /**
   * Stands still from this act of the run on (1-5 Normal, 6-10 a continued Nightmare, 11-15 its Hell, as the record
   * numbers them; HOR-394): no steering, no drinking, no walk into the portal. 1 is the whole run; unset, never.
   */
  afkFrom?: number;
  /** The world stays where the run ended (matrix.ts, HOR-515): no real-time frames after it, so what's read off the
   *  page after (the probe's last act) ends where the run did, in Chrome and in Node alike. */
  hold?: boolean;
  /**
   * Fights inside the pack while her life holds (HOR-5084, the depth test's melee builds: builds.ts BuildDef.wade), as a
   * D2 player of a Zealot or a Frenzy Barbarian does: at WADE_FROM of her life or more she closes to the horde's edge
   * and holds there, her orbit eased to WADE_ORBIT, until it falls under WADE_UNTIL, then kites at `keep` as before to
   * recover. Unset, every melee build keeps to the tip of its weapon, out of the monsters' reach (builds.ts KEEP).
   */
  wade?: boolean;
  /**
   * Standing (afkFrom, the DPS test's --god --step, HOR-4942): a melee hero walks to the nearest monster while none is
   * within this many px of her edge, as a player steps up to swing, and stands once one is. Her blows only reach so far
   * (KEEP.melee, inside every melee class's REACH), and the Druid's stomp stuns the horde where it stands: standing, the
   * Shock Wave Druid swung 16-25 times a minute, where wading he swings 109-138. Unset, she stands still.
   */
  stepIn?: number;
  /**
   * Chases the treasure thief while he runs (HOR-2552), as a player who drops everything for him: he draws her as a
   * chest does, harder. Off by default: the bot kites on as though he weren't there, so no death band moves for him.
   */
  chaseThief?: boolean;
  /**
   * The Siege's red portals as a farming player picks them (HOR-8155, siege-pay.ts --pick): the treasure thief's when
   * one holds him, else a key holder's act (I, II or V), else the first; unset, always the first. 'cow' (HOR-8322): the
   * Moo Moo Farm's when one is offered, else the first, so the Cow Level's pay is read beside the acts'.
   */
  siegePick?: 'farm' | 'cow';
}

/**
 * What the career does in the camp between runs (HOR-2215, career.ts): the mercenary it hires and his picks, as
 * matrix.ts MERC_ROTATION names them (`desert:jab,might`; the Rogue till his type is open and paid for).
 */
export interface CampPlan {
  merc: string;
  /** Skill modifiers (HOR-2581, matrix.ts --mod-points): what she spends, in the camp and as she drafts her skills. */
  mods?: ModPlan;
}

/**
 * The career's skill modifiers (HOR-2581, matrix.ts --mod-points): `points` from the start as if read from Codexes,
 * and the mods ladder's Hell overall of each option by "Skill|Option" (modPlan.ts), by which she takes a skill's best.
 */
export interface ModPlan {
  points: number;
  overall: Record<string, number>;
}

/** Whether the hero stands still in run act `act` (0-based, as runAct counts) with `afkFrom` (DriverOptions). */
export function standsStill(afkFrom: number | undefined, act: number): boolean {
  return !!afkFrom && act + 1 >= afkFrom;
}

/** What hit the hero and where she stood as it landed: one hit's line of the pacing review's tally (HOR-394). */
export interface HitContext {
  /** By the probe's label: a monster's blow, a missile, a burst as something dies, a poison tick, her own Sacrifice. */
  kind: 'melee' | 'missile' | 'burst' | 'poison' | 'self';
  /** The attacker's rank: a unique's minion apart; 'none' for a hit no monster dealt. */
  rank: 'normal' | 'minion' | 'champion' | 'unique' | 'actBoss' | 'none';
  /** Monsters within CLOSE of her, edge to edge, and on how many of the four quarters round her they stand. */
  close: number;
  sides: number;
  /**
   * Where she stood as a blow or missile landed: surrounded (3+ close, on 3+ sides); a blow while walking into its
   * striker, caught walking away from or across it, or standing; a missile with nothing close (ranged chip) or among
   * them (pressed). Bursts, poison ticks and her own Sacrifice are other.
   */
  situation: 'surrounded' | 'into' | 'caught' | 'standing' | 'chip' | 'pressed' | 'other';
}

type Spot = { x: number; y: number; radius?: number };
type Unit = Spot & { dead?: boolean; retiring?: boolean; rank?: string; leader?: unknown };

/**
 * A hit's HitContext from the probe's label for it (balanceProbe.ts), the hero, her step this frame, the monster that
 * dealt it (a missile's shooter) and the monsters on the field. Pure, and sent into the page as source beside the
 * driver, so it keeps everything it uses inside itself.
 */
export function hitContext(label: string, hero: Spot, move: { x: number; y: number }, from: Unit | null, enemies: Unit[], M: Trig = Math): HitContext {
  /** Edge to edge: a pack pressing on her, past a blow's reach (enemies.ts REACH 6, REACH_SLACK 20). */
  const CLOSE = 60;
  const kind: HitContext['kind'] = / \(missile\)$/.test(label)
    ? 'missile'
    : / poison$/.test(label)
      ? 'poison'
      : /\(self\)$/.test(label)
        ? 'self'
        : /enchanted death$| cold touch$| corpse explosion$/.test(label)
          ? 'burst'
          : 'melee';
  const rank: HitContext['rank'] = !from
    ? 'none'
    : from.rank === 'actBoss'
      ? 'actBoss'
      : from.rank === 'boss'
        ? 'unique'
        : from.rank === 'champion'
          ? 'champion'
          : from.leader
            ? 'minion'
            : 'normal';
  let close = 0;
  const quarters = new Set<number>();
  for (const e of enemies) {
    if (e.dead || e.retiring || e.rank === 'breakable') continue;
    const dx = e.x - hero.x;
    const dy = e.y - hero.y;
    if (M.hypot(dx, dy) - (e.radius ?? 0) - (hero.radius ?? 0) > CLOSE) continue;
    close++;
    // Right, below, left and above her: quarters centred on the axes.
    const turn = (((M.atan2(dy, dx) + Math.PI / 4) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    quarters.add(Math.min(3, Math.floor(turn / (Math.PI / 2))));
  }
  const sides = quarters.size;
  const step = M.hypot(move.x, move.y);
  // Where she stood counts for a monster's blow or missile; a burst, a poison's tick or her own Sacrifice is other.
  let situation: HitContext['situation'] = 'other';
  if (kind !== 'melee' && kind !== 'missile') situation = 'other';
  else if (close >= 3 && sides >= 3) situation = 'surrounded';
  else if (kind === 'melee' && from) {
    const dx = from.x - hero.x;
    const dy = from.y - hero.y;
    const cos = step > 0.1 ? (dx * move.x + dy * move.y) / ((M.hypot(dx, dy) || 1) * step) : NaN;
    situation = !(step > 0.1) ? 'standing' : cos > 0.3 ? 'into' : 'caught';
  } else if (kind === 'missile') situation = close ? 'pressed' : 'chip';
  return { kind, rank, close, sides, situation };
}

/**
 * Whether the run is leaving `toAct` (1-5) or an act past it, so the driver stops (HOR-287). `played` is the act (0-4)
 * last in play: Game.ts travel() moves the world to the next act (director.nextAct) while it's still 'travel', so
 * `world.act` there may already be the act being entered. `to` is where the journey leads (Game.travelling).
 * Sent into the page as source beside the driver, so it keeps to itself.
 */
export function leavingAct(state: string, played: number, toAct: number | undefined, to = 'act'): boolean {
  // Through an act's portal only: not into the Secret Cow Level and back, nor on past Baal (HOR-375).
  return state === 'travel' && to === 'act' && !!toAct && played + 1 >= toAct;
}

export function driver(opts: DriverOptions, decide: typeof Decide, leaving: typeof leavingAct, still: typeof standsStill = () => false, context?: typeof hitContext, M: Trig = Math) {
  const { maxMinutes, keep, plan, toAct, equip = false, caster = false, continueRun = 0, savedStarts = 0, cow = false, afkFrom, hold = false, terror, career, weapon } = opts;
  const quests = !!opts.quests || !!career;
  const campPlan = career?.camp ?? opts.camp ?? null;
  const w = window as any;
  const game = w.game;
  // The portals at an endgame level's end (endPortal): how long she stands before them, and The Siege's acts before the
  // blue one (?siegeacts).
  const SIEGE_DOOR_WAIT = 3;
  const SIEGE_ACTS = Number(new URLSearchParams(w.location?.search ?? '').get('siegeacts') ?? Infinity);
  // The act's smith by its portal (HOR-489) never opens her window to the harness: she'd hold the run in 'town', and a
  // player's shopping isn't what the pacing measures. (A build without smiths just takes the field.)
  game.walkUpTrade = false;
  /** The act's index in the whole run: a continued difficulty's acts come after the one before's (HOR-375). */
  const runAct = (world: any): number => world.act + 5 * (world.pastBaal ?? 0);
  let continued = 0;
  let started = 0;
  const h: any = (w.__harness = {
    done: false,
    error: null,
    acts: [] as any[],
    // Each stretch of play in one place (its difficulty, Terror tier and act) as it went, with her level and experience at
    // its start and end: what an act gives a hero, for the Hardcore ladder's ceiling (HOR-3706, tools/harness/xp-ceiling.ts).
    xpActs: [] as any[],
    minutes: [] as any[],
    recent: [] as any[],
    end: null,
    steps: 0,
    arrivals: [] as any[],
    waits: 0,
    picks: [] as any[],
    // The Siege's boon hands (boonPick) and the run as it ended (siegeEnd).
    boons: [] as any[],
    // Each hand the bot took that was up before its hook was (HOR-8303, handShowing): its time, kind and cards.
    unhooked: [] as any[],
    doors: [] as any[],
    siege: null as any,
    drinks: 0,
    // Monster missiles aimed at her (tallyMissiles), and of those how many hit her.
    missiles: { aimed: 0, hit: 0 },
    realTime: !!opts.realTime,
    // With equip: what she wears as each act begins, each swap, and the items she left behind (and left again after
    // picking them back up).
    gear: [] as any[],
    equips: [] as any[],
    dropped: { items: 0, again: 0 },
    // With equip: the floor's gear worth wearing she walked over before an act's portal (HOR-1238, gearToFetch).
    fetched: [] as any[],
    // What dropped (HOR-866): each difficulty's floor items by rarity, and the uniques by name.
    drops: {} as Record<string, Record<string, number>>,
    uniques: [] as { t: number; difficulty: string; act: number; name: string }[],
    // Each floor item's sale (HOR-3051): [world second, difficulty, Terror tier (0 outside), D2 item level, rarity,
    // its level, its sell price], to measure the gold drops are worth by stage.
    sales: [] as [number, string, number, number | null, string, number, number][],
    // Every drop by name (the endgame economy, 17 Nov): [world second, name, rarity, source, its sell price], so a stack
    // (essences, keys) is told by its name and its count read off its price (items.ts sellPrice: a stack's for each).
    loot: [] as [number, string, string, string, number][],
    // The essences dropped (HOR-8179), by name, each stack's count: Burning Essences of Terror and Larzuk's.
    essences: {} as Record<string, number>,
    // With equip (HOR-451): each worn item that waited for her level to reach its Required Level, from when she wore it
    // (or the run began) to when it came on (null: it never did, or came off first).
    waited: [] as any[],
    // Visits to the Secret Cow Level (watchFarm).
    farms: [] as any[],
    // The treasure thieves met (HOR-2552, watchField): his act, the world time he came, and whether he was caught.
    thieves: [] as any[],
    // The pacing review's (HOR-394): each chest opened, each change in the skills and passives held, and by run act the
    // hits she took by kind, rank and situation (hitContext), and while cursed.
    chests: [] as any[],
    slots: [] as any[],
    hits: [] as any[],
    afkFrom: afkFrom ?? null,
    // A Terror run's tiers (watchTier).
    tiers: [] as any[],
    // A career's (HOR-2215): each run, each camp, and the saves its arms start from.
    ...(career && { career: { attempts: [] as any[], camps: [] as any[], saves: {} as Record<string, string> } }),
    // The camps between a climb's tiers.
    ...(!career && campPlan && { camps: [] as any[] }),
  });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  /**
   * The overdrive pool's minute (?mana, HOR-570; overdrive.ts OverdriveTally): seconds in a fight, at the full Faster
   * Cast Rate and dry; the Faster Cast Rate it had and applied, times those seconds; the mana spent and what came back
   * from each source; the pool as the minute closed. Its tally starts again.
   */
  const manaMinute = (o: any) => {
    const t = o.tally;
    const row: any = { pool: Math.round(o.mana), max: Math.round(o.max) };
    for (const k of Object.keys(t)) {
      row[k] = Math.round(t[k] * 10) / 10;
      t[k] = 0;
    }
    return row;
  };

  const actStats = (act: number) => {
    if (!h.acts[act]) {
      const world = game.world;
      h.acts[act] = {
        act: act + 1,
        start: world.time,
        end: world.time,
        levelIn: game.level,
        levelOut: game.level,
        damage: 0,
        bySource: {} as Record<string, number>,
        byElement: {} as Record<string, number>,
        maxLifeSum: 0,
        samples: 0,
        monsterLevelSum: 0,
        monsterSamples: 0,
        monsterLevels: {} as Record<string, number>,
        potions: 0,
        killsIn: world.kills,
        killsOut: world.kills,
        lowestLife: 1,
        dealt: 0,
        fieldLifeSum: 0,
        fieldSamples: 0,
        // The pacing review's (HOR-394): each champion's or unique's seconds from its arrival to its death.
        elites: [] as number[],
        boss: null as null | { name: string; at: number; killed: number | null },
      };
    }
    return h.acts[act];
  };
  let minuteDamage = 0;
  /** What hit her in the frame being stepped (HOR-980's heal tally, tallyHeals). */
  let frameTaken = 0;
  let minuteDealt = 0;
  // The pacing review's tallies (HOR-394), by the minute: what she dealt before the monsters' life capped it (her
  // overkill too), what hit her before her resistances and damage reduction, and the life and number of the monsters
  // that came onto the field; with each elite's time to fall.
  let minuteRaw = 0;
  let minuteTakenRaw = 0;
  let minuteArrivedLife = 0;
  let minuteArrived = 0;
  let minuteElites: number[] = [];
  // HOR-455: the most monster missiles, effects (effects.ts missiles) and sprites on the field's layer alive at once in
  // the minute, sampled each second: what elites' auras and Multiple Shots add for the frame budget.
  let minuteHostiles = 0;
  let minuteEffects = 0;
  let minuteSprites = 0;
  /** The champions' and uniques' minions she killed in the minute (HOR-455). */
  let minuteMinions = 0;
  /** One run act's hits (h.hits): damage by kind, rank and situation, while cursed, and how many. */
  const hitStats = (act: number) =>
    (h.hits[act] ??= { act: act + 1, damage: 0, count: 0, cursed: 0, aura: 0, kind: {}, rank: {}, situation: {}, close: {}, source: {}, blows: {}, burst: 0 });
  // HOR-971: by what hit her and its rank, each act's hardest hit against her most life then (and what the monster
  // carried: its mods, aura and +% damage), the hits that took more than half of it, and the most of them in a second;
  // and the most life all her hits took in any second.
  const within: Record<string, number[]> = {};
  const lastSecond: [number, number][] = [];
  const tallyBlow = (t: any, amount: number, source: string, from: any, world: any, kind: string) => {
    const now = world.time;
    const most = world.player.maxLife || 1;
    const rank = !from ? '' : from.rank === 'normal' ? (from.leader ? ' [minion]' : '') : ` [${from.rank}]`;
    const key = `${source}${rank}`;
    const b = (t.blows[key] ??= { hits: 0, damage: 0, max: 0, maxShare: 0, over50: 0, peak: 0, peakShare: 0, at: null, boosted: 0, boostedMax: 0, boostedOver50: 0 });
    // An element's hit from a monster with +% damage (Enemy.boost), as it was before HOR-971 took the boost off elements.
    const boost = kind !== 'physical' && from?.boost > 1 ? from.boost : 1;
    if (boost > 1) b.boosted++;
    b.boostedMax = Math.max(b.boostedMax, +((amount * boost) / most).toFixed(3));
    if ((amount * boost) > most / 2) b.boostedOver50++;
    b.hits++;
    b.damage += amount;
    if (amount > b.max) b.max = +amount.toFixed(1);
    if (amount / most > b.maxShare) {
      b.maxShare = +(amount / most).toFixed(3);
      b.at = { t: +now.toFixed(1), maxLife: Math.round(most), mods: from?.mods ?? [], aura: from?.aura?.id ?? from?.leader?.aura?.id ?? null, boost: from?.boost ?? 1, might: from ? +from.might.toFixed(2) : null };
    }
    if (amount > most / 2) b.over50++;
    // The most of the monster's kind within a screen of her as one of them hit her.
    if (from?.type) {
      let near = 0;
      for (const e of world.enemies) if (!e.dead && e.type === from.type && Math.abs(e.x - world.player.x) < 700 && Math.abs(e.y - world.player.y) < 400) near++;
      b.near = Math.max(b.near ?? 0, near);
    }
    const times = (within[`${t.act}|${key}`] ??= []);
    times.push(now, amount);
    while (times.length && times[0] < now - 1) times.splice(0, 2);
    b.peak = Math.max(b.peak, times.length / 2);
    let sum = 0;
    for (let i = 1; i < times.length; i += 2) sum += times[i];
    b.peakShare = Math.max(b.peakShare, +(sum / most).toFixed(3));
    lastSecond.push([now, amount]);
    while (lastSecond.length && lastSecond[0][0] < now - 1) lastSecond.shift();
    t.burst = Math.max(t.burst, +(lastSecond.reduce((s, [, a]) => s + a, 0) / most).toFixed(3));
  };
  const tallyHit = (amount: number, source: string, from: any, kind = 'physical') => {
    const world = game.world;
    if (!context || !world) return;
    tallyBlow(hitStats(runAct(world)), amount, source, from, world, kind);
    const c = context(source, world.player, move, from, world.enemies, M);
    const t = hitStats(runAct(world));
    t.damage += amount;
    t.count++;
    t.kind[c.kind] = (t.kind[c.kind] ?? 0) + amount;
    t.rank[c.rank] = (t.rank[c.rank] ?? 0) + amount;
    t.situation[c.situation] = (t.situation[c.situation] ?? 0) + amount;
    // By what hit her, as the hit names it (HOR-933): the monster and its missile or skill.
    t.source[source] = (t.source[source] ?? 0) + amount;
    const near = c.close === 0 ? '0' : c.close <= 2 ? '1-2' : c.close <= 5 ? '3-5' : '6+';
    t.close[near] = (t.close[near] ?? 0) + amount;
    const af = world.afflictions;
    if (af && (af.amplify > 0 || af.decrepify > 0) && c.kind !== 'self') t.cursed += amount;
    if (from?.mods?.includes?.('aura')) t.aura += amount;
  };
  const hurt = (amount: number, kind: string, source: string, raw = amount, from: any = null) => {
    const world = game.world;
    if (!world || !(amount > 0)) return;
    tallyHit(amount, source, from, kind);
    const a = actStats(runAct(world));
    a.damage += amount;
    a.bySource[source] = (a.bySource[source] ?? 0) + amount;
    a.byElement[kind] = (a.byElement[kind] ?? 0) + amount;
    minuteDamage += amount;
    frameTaken += amount;
    if (Number.isFinite(raw)) minuteTakenRaw += raw;
    h.recent.push({ t: +world.time.toFixed(2), amount: +amount.toFixed(1), source, kind });
    if (h.recent.length > 40) h.recent.shift();
  };
  // Her damage by element over the run (the probe's hits): The Siege's boon rule picks her main element by it (boonPick).
  const dealtByElement: Record<string, number> = {};
  // The balance probe's listeners, when the page has it (?probe): every hit by what dealt it, god mode's too.
  const probe = w.__probe;
  if (probe) {
    probe.onTaken = (amount: number, element: string, source: string, raw?: number, from?: any) => hurt(amount, element, source, raw ?? amount, from ?? null);
    probe.onDealt = (amount: number, _source: string, raw?: number) => {
      minuteDealt += amount;
      // By element, as the hit is dealt (world.element): what The Siege's boon rule reads her main element from.
      const element = game.world?.element ?? 'physical';
      dealtByElement[element] = (dealtByElement[element] ?? 0) + amount;
      minuteRaw += Number.isFinite(raw) ? Math.max(amount, raw!) : amount;
      if (game.world) actStats(runAct(game.world)).dealt += amount;
      // A tier's damage by phase (paceTier): the horde's, then the boss's.
      const pace = game.world?.terror && h.tiers[h.tiers.length - 1]?.pace;
      if (pace && !h.tiers[h.tiers.length - 1].outcome) {
        const phase = pace.bossAt === null ? 0 : 1;
        pace.dealt[phase] += amount;
        pace.raw[phase] += Number.isFinite(raw) ? Math.max(amount, raw!) : amount;
      }
    };
  }
  // By the minute (HOR-394): her lowest share of life, what came back to her (regeneration, leech, potions: life
  // gained while her maximum stood still), and the potions she drank from the belt.
  let minuteLowest = 1;
  let minuteHealed = 0;
  let minuteDrinks = 0;
  let healLife = -1;
  let healMaxLife = -1;
  function watchLife() {
    const p = game.world.player;
    minuteLowest = Math.min(minuteLowest, p.life / p.maxLife);
    if (healMaxLife === p.maxLife && p.life > healLife) minuteHealed += p.life - healLife;
    healLife = p.life;
    healMaxLife = p.maxLife;
  }
  // HOR-980, by the minute: the life her Replenish Life gave back (Player.regen: the card, Charsi's ranks, gear and
  // Prayer, which Game.ts gives first in the frame, before anything hits her) and the life every other heal gave (leech,
  // absorb, life after each kill, potions, the class's own heals), from her life either side of a stepped frame and
  // what hit her in it. Frames her maximum changed in (a level, Battle Orders) or she died or revived in count neither.
  let minuteRegen = 0;
  let minuteOtherHeal = 0;
  function healBefore() {
    frameTaken = 0;
    const p = game.world.player;
    return { life: p.life, maxLife: p.maxLife, regen: p.regen, revives: p.revives, time: game.world.time };
  }
  function tallyHeals(before: ReturnType<typeof healBefore>) {
    const world = game.world;
    const p = world?.player;
    const dt = (world?.time ?? before.time) - before.time;
    if (!p || !(dt > 0) || p.maxLife !== before.maxLife || p.revives !== before.revives || p.life <= 0) return;
    // A Terror tier's Healing -40% (terrorAffixes.ts LESS_HEALING) on it, as Game.ts gives it.
    const share = world.terror?.affixes?.includes('healing') ? 0.6 : 1;
    const regen = Math.max(0, Math.min(before.maxLife - before.life, before.regen * share * dt));
    minuteRegen += regen;
    const other = p.life - before.life + frameTaken - regen;
    if (other > 1e-6) minuteOtherHeal += other;
  }
  let frameLife = 0;
  let frameMaxLife = 0;
  /** Without the probe: life lost over a frame, past what regeneration gave back (potions only ever raise it). */
  function lifeTaken() {
    const p = game.world.player;
    const lost = Math.min(p.maxLife, frameLife + p.regen / 60) - p.life;
    if (!probe && frameMaxLife === p.maxLife && lost > 0.01) hurt(lost, 'any', 'unknown');
    frameLife = p.life;
    frameMaxLife = p.maxLife;
  }

  // The hero's move this frame, read by the game through input.moveVector.
  const move = { x: 1, y: 0 };
  game.input.moveVector = () => move;
  // Where she starts circling and which way, from the run's seed (its world's generator, HOR-1647) but apart from its
  // stream (SimRandom.apart): the bot is a player, whose choices draw nothing the run's input log doesn't hold (HOR-7086).
  const choose = game.world.random.apart(0xb07);
  let circle = choose() * Math.PI * 2;
  const turn = choose() < 0.5 ? 1 : -1;
  let lastLife = 0;
  let lastMaxLife = 0;
  /** The act boss: when it came and when it fell, checked every frame. */
  function watchBoss() {
    const world = game.world;
    watchFarm(world);
    const boss = world.actBoss;
    if (!boss) return;
    const a = actStats(runAct(world));
    if (!a.boss) a.boss = { name: boss.name ?? boss.type.name, at: world.time, killed: null };
    if (boss.dead && a.boss.killed === null) a.boss.killed = world.time;
  }
  /**
   * Each visit to the Secret Cow Level (HOR-375): when she went in and came out, at what levels, its kills, its monster
   * level, and when the Cow King came and fell.
   */
  let farm: any = null;
  function watchFarm(world: any) {
    if (world.farm && !farm) {
      farm = { act: runAct(world) + 1, in: Math.round(world.time), levelIn: game.level, killsIn: world.kills, monsterLevel: world.farmLevel?.level ?? null, king: null, kingKilled: null, out: null };
      h.farms.push(farm);
    }
    if (!farm) return;
    if (world.farm && world.cowKing && farm.king === null) farm.king = Math.round(world.time);
    if (world.farm && world.cowKing?.dead && world.cowKing.life <= 0 && farm.kingKilled === null) farm.kingKilled = Math.round(world.time);
    if (!world.farm || world.player.life <= 0) {
      Object.assign(farm, { out: Math.round(world.time), levelOut: game.level, kills: world.kills - farm.killsIn, died: world.player.life <= 0 });
      farm = null;
    }
  }
  let minuteAt = 0;

  /**
   * The field's arrivals and the elites' lives (HOR-394), every frame: each monster's life as it comes onto the field,
   * and a champion's or unique's seconds from then to its death.
   */
  const arrived = new WeakSet<any>();
  const elitesAlive = new Map<any, number>();
  const minionsAlive = new Set<any>();
  /** Each treasure thief met (HOR-2552): his line in h.thieves, till his chase ends. */
  const thieves = new Map<any, number>();
  function watchField() {
    const world = game.world;
    for (const [e, i] of thieves) {
      if (!e.dead) continue;
      thieves.delete(e);
      h.thieves[i].caught = e.life <= 0;
    }
    for (const e of world.enemies) {
      if (arrived.has(e) || e.rank === 'breakable' || e.rank === 'actBoss') continue;
      arrived.add(e);
      // The treasure thief (HOR-2552) is no elite of the field's: he's tallied on his own (watchThieves).
      if (e.thief) {
        thieves.set(e, h.thieves.length);
        h.thieves.push({ act: runAct(world) + 1, t: Math.round(world.time), caught: false });
        continue;
      }
      minuteArrivedLife += e.maxLife;
      minuteArrived++;
      if ((e.rank === 'champion' || e.rank === 'boss') && !e.dead) elitesAlive.set(e, world.time);
      // HOR-455: a champion's or unique's minion, for the elites' share of the kills.
      else if (e.leader && e.leader.rank !== 'normal' && !e.dead) minionsAlive.add(e);
    }
    for (const e of minionsAlive) {
      if (!e.dead && world.enemies.includes(e)) continue;
      minionsAlive.delete(e);
      if (e.dead && e.life <= 0) minuteMinions++;
    }
    for (const [e, at] of elitesAlive) {
      if (!e.dead && world.enemies.includes(e)) continue;
      elitesAlive.delete(e);
      if (!e.dead || e.life > 0) continue;
      const seconds = +(world.time - at).toFixed(1);
      minuteElites.push(seconds);
      actStats(runAct(world)).elites.push(seconds);
    }
  }

  /** How far she looks. */
  const SIGHT = 360;
  /**
   * Below this share of her life she runs out from under the monsters that shoot within SHOT_REACH of her (a Dark Ranger
   * shoots from up to 370 px off: enemies.ts keepDistance), pulled FLEE_PULL to twice that as her life falls, and her
   * orbit round the horde eases to ORBIT_UNDER_FIRE of its pull meanwhile (HOR-228). Act I's archers, Quill Rats and
   * Misshapen walk at 62-125 px/s against her 150, so she outruns them, as a D2 player backs out of a pack of archers to
   * drink rather than circling inside it. Circling on, half the Sorceress's kiting runs died to their arrows in Act I.
   */
  const FLEE = 0.6;
  const FLEE_PULL = 3;
  /**
   * Wading (DriverOptions.wade): in at this share of her life or more, out under WADE_UNTIL, her orbit at WADE_ORBIT,
   * WADE_KEEP from the horde's edge (inside a monster's reach to start a blow, enemies.ts REACH 6).
   */
  const WADE_KEEP = 4;
  const WADE_FROM = 0.7;
  const WADE_UNTIL = 0.45;
  const WADE_ORBIT = 0.15;
  let wading = false;
  const ORBIT_UNDER_FIRE = 0.3;
  const SHOT_REACH = 400;
  /**
   * The monster missiles aimed at her: on a line that would hit her where she stood when she first saw them. Each is a
   * hit or a dodge once it's gone (h.missiles).
   */
  const seen = new WeakSet<any>();
  const aimed = new Set<any>();
  function tallyMissiles() {
    const p = game.world.player;
    for (const m of game.world.hostiles) {
      if (m.dead || seen.has(m)) continue;
      seen.add(m);
      const speed2 = m.vx * m.vx + m.vy * m.vy;
      if (speed2 < 1) continue;
      const t = ((p.x - m.x) * m.vx + (p.y - m.y) * m.vy) / speed2;
      if (t <= 0 || t > m.life) continue;
      if (M.hypot(p.x - m.x - m.vx * t, p.y - m.y - m.vy * t) > m.radius + p.radius) continue;
      aimed.add(m);
      h.missiles.aimed++;
    }
    for (const m of aimed) {
      if (!m.dead) continue;
      aimed.delete(m);
      if (M.hypot(p.x - m.x, p.y - m.y) <= m.radius + p.radius + 8) h.missiles.hit++;
    }
  }

  /**
   * Calls the act's portal or takes the call back, as a click on it does: through the game's command door, so a run's
   * input log holds it (HOR-7086), and only when it changes.
   */
  function call(on: boolean) {
    if (game.clearing?.portal?.entry && game.clearing.portal.entry.called !== on) game.command('portal', on);
  }

  /**
   * The portals at an endgame level's end (HOR-8286, Game.ts takeExit; The Siege's first, HOR-8155): no step takes one, so
   * SIEGE_DOOR_WAIT seconds after they open she takes one through the command door, as a press on it does. The Siege's:
   * the first red one, on into its act, or the blue Town Portal home once the run has cleared `?siegeacts=N` acts
   * (unset: never, the run ends at a death or the gate's fall). A Pit tier's and Tools of the Trade's: the blue one, once
   * the floor's gear worth wearing is fetched (--equip). The game's way after the blue one is held (Game.holdExitWay):
   * the run ends where it stands, and the climb starts its next tier itself. True when she took one.
   */
  function endPortal() {
    const clearing = game.clearing;
    if (!clearing?.exits || game.world.time - clearing.portalAt < SIEGE_DOOR_WAIT) return false;
    // A replay check's case that acts at the portals itself (onlinePlay.ts `holdDoors`): she waits there till it stops
    // her. Its watch looks every quarter second of real time, and the bot's ticks ran the 3 s out first.
    if (game.harnessHoldsDoors) return false;
    game.holdExitWay = true;
    if (!game.world.siege) {
      if (gearToFetch(clearing.exits.portals[0])) return false;
      game.command('exitPortal', 0);
      return true;
    }
    const doors: { act: number; cow?: true; thief?: number }[] = clearing.siege ?? [];
    let red = 0;
    if (opts.siegePick === 'farm') {
      const thief = doors.findIndex((d) => d.thief !== undefined);
      const key = doors.findIndex((d) => !d.cow && [0, 1, 4].includes(d.act));
      red = thief >= 0 ? thief : Math.max(0, key);
    } else if (opts.siegePick === 'cow') red = Math.max(0, doors.findIndex((d) => d.cow));
    const door = game.world.siege.acts >= SIEGE_ACTS ? 0 : 1 + red;
    if (door) h.doors.push({ t: Math.round(game.world.time), act: doors[red]?.act, ...(doors[red]?.thief !== undefined && { thief: true }), ...(doors[red]?.cow && { cow: true }), offered: doors.map((d) => `${d.act + 1}${d.cow ? 'c' : ''}${d.thief !== undefined ? 't' : ''}`) });
    game.command('exitPortal', door);
    return true;
  }

  /** Standing (afkFrom): still, or with stepIn a step toward the nearest monster while none is within it. */
  function stepUp() {
    move.x = move.y = 0;
    if (opts.stepIn === undefined) return;
    const p = game.world.player;
    let to: { x: number; y: number } | null = null;
    let nearest = Infinity;
    for (const e of game.world.enemies) {
      if (e.dead || e.rank === 'breakable' || e.retiring || e.thief) continue;
      const d = M.hypot(e.x - p.x, e.y - p.y) - e.radius - p.radius;
      if (d < nearest) {
        nearest = d;
        to = e;
      }
    }
    if (!to || nearest <= opts.stepIn) return;
    const d = M.hypot(to.x - p.x, to.y - p.y) || 1;
    move.x = (to.x - p.x) / d;
    move.y = (to.y - p.y) / d;
  }

  /** Kiting: flee what's close, circle otherwise; drink potions when hurt, grab chests and nearby gems when safe. */
  function steer(dt: number) {
    const world = game.world;
    const p = world.player;
    // The act's portal waits for her (HOR-409): she walks straight in as it opens, as she was once taken through, so
    // runs stay comparable (Game.ts waitForPortal counts her in once it has opened). Baal's and a Terror tier's boss's
    // too (HOR-965), into his screen. She calls it, as a click on it does (HOR-3782), so she goes through as she
    // reaches it rather than a second later.
    // With equip, she first walks over the floor's gear worth wearing (HOR-1238: the way through leaves it behind).
    const goal = quests ? questGoal() : null;
    // A Pit tier's or Tools of the Trade's end (HOR-8286): she fetches the floor's gear worth wearing, then stands by its
    // portals till endPortal takes the blue one. The Siege's she kites by, as before.
    const exits = game.clearing?.exits;
    if (exits && !world.siege) {
      const to = gearToFetch(exits.portals[0]);
      move.x = move.y = 0;
      if (to && world.walls) game.command('walk', { x: to.x, y: to.y });
      else if (to) {
        const d = M.hypot(to.x - p.x, to.y - p.y) || 1;
        move.x = (to.x - p.x) / d;
        move.y = (to.y - p.y) / d;
      }
      return;
    }
    const portal = game.clearing?.portal;
    if (portal?.entry) call(!gearToFetch(portal));
    // Tristram's streets have walls (HOR-2032): there she's walked as a click walks her, round them, while she's well
    // (hurt, she kites, sliding along them).
    if (world.walls && (goal || portal) && (portal || p.life / p.maxLife > 0.5)) {
      move.x = move.y = 0;
      game.command('walk', { x: (goal ?? portal).x, y: (goal ?? portal).y });
      return;
    }
    // A Terror tier's portal has no backstop (HOR-2527), and a step by the keys takes back a call (HOR-3782): at its foot
    // she stops, so the call holds and she goes through, as a click on it takes a player.
    if (portal?.entry?.called && world.terror && portal.reached(world)) {
      move.x = move.y = 0;
      return;
    }
    if (portal) {
      const to = gearToFetch(portal) ?? portal;
      const dx = to.x - p.x;
      const dy = to.y - p.y;
      const d = M.hypot(dx, dy) || 1;
      move.x = dx / d;
      move.y = dy / d;
      return;
    }
    // How far from the horde's nearest edge she keeps: further the more she's hurt, as a player backs off to recover.
    // Wading, at its edge (inside the monsters' reach) while her life holds.
    if (opts.wade) wading = p.life / p.maxLife >= (wading ? WADE_UNTIL : WADE_FROM);
    const KEEP = wading ? WADE_KEEP : keep + Math.max(0, 0.6 - p.life / p.maxLife) * 300;
    circle += turn * 0.35 * dt;
    // Orbit the horde at about KEEP from its nearest edge, as a player kites: its centre to one side, stepping out when
    // it closes in and back in when it falls behind (out of the skills' reach, and leaving its gems behind).
    let fx = 0;
    let fy = 0;
    let cx = 0;
    let cy = 0;
    let count = 0;
    let nearest = Infinity;
    for (const e of world.enemies) {
      // The treasure thief strikes no one: she kites as though he weren't there (HOR-2552), unless she chases him.
      if (e.dead || e.rank === 'breakable' || e.retiring || e.thief) continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const centre = M.hypot(dx, dy) || 1;
      const d = centre - e.radius - p.radius;
      if (d > SIGHT) continue;
      const rank = e.rank === 'normal' ? 1 : e.rank === 'champion' ? 2 : 3;
      cx += e.x * rank;
      cy += e.y * rank;
      count += rank;
      nearest = Math.min(nearest, d);
      if (d < KEEP) {
        const push = ((KEEP - Math.max(0, d)) / KEEP) ** 2 * rank * 3;
        fx += (dx / centre) * push;
        fy += (dy / centre) * push;
      }
    }
    // Hurt under fire: she breaks off the orbit and runs out from under the monsters shooting at her (FLEE).
    const share = p.life / p.maxLife;
    let orbit = wading ? WADE_ORBIT : 1;
    if (share < FLEE) {
      let sx = 0;
      let sy = 0;
      for (const e of world.enemies) {
        if (e.dead || e.rank === 'breakable' || e.retiring || !e.type.ranged.length) continue;
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const d = M.hypot(dx, dy) || 1;
        if (d > SHOT_REACH) continue;
        sx += dx / d / Math.max(100, d);
        sy += dy / d / Math.max(100, d);
      }
      const s = M.hypot(sx, sy);
      if (s > 0) {
        const w = FLEE_PULL * (1 + (FLEE - share) / FLEE);
        fx += (sx / s) * w;
        fy += (sy / s) * w;
        orbit = ORBIT_UNDER_FIRE;
      }
    }
    if (count) {
      const rx = cx / count - p.x;
      const ry = cy / count - p.y;
      const r = M.hypot(rx, ry) || 1;
      const radial = Math.max(-1, Math.min(0.6, (nearest - KEEP) / KEEP));
      fx += (-ry / r) * turn * orbit + (rx / r) * radial;
      fy += (rx / r) * turn * orbit + (ry / r) * radial;
    } else {
      fx += M.cos(circle);
      fy += M.sin(circle);
    }
    for (const m of world.hostiles) {
      if (m.dead) continue;
      const dx = p.x - m.x;
      const dy = p.y - m.y;
      const d = M.hypot(dx, dy);
      if (d > 160) continue;
      // Only what's coming this way: step sideways out of its line.
      const speed = M.hypot(m.vx, m.vy) || 1;
      if ((m.vx * dx + m.vy * dy) / (speed * d || 1) < 0.5) continue;
      const side = m.vx * dy - m.vy * dx > 0 ? 1 : -1;
      const weight = 6000 / Math.max(30, d) ** 2;
      fx += (-m.vy / speed) * side * weight;
      fy += (m.vx / speed) * side * weight;
    }
    // Pickups: potions when hurt (strongly), chests, gems close by while it's calm.
    const hurtShare = 1 - p.life / p.maxLife;
    for (const pk of world.pickups) {
      if (pk.dead) continue;
      const dx = pk.x - p.x;
      const dy = pk.y - p.y;
      const d = M.hypot(dx, dy) || 1;
      let pull = 0;
      if ((pk.kind === 'potion' || pk.kind === 'rejuvenation') && hurtShare > 0.25 && d < 400) pull = 1.5 + hurtShare * 3;
      else if (pk.kind === 'chest' && d < 500) pull = 1.2;
      else if (pk.kind === 'xp' && d < 250 && nearest > 90) pull = 0.5;
      if (!pull) continue;
      fx += (dx / d) * pull;
      fy += (dy / d) * pull;
    }
    // The treasure thief, with chaseThief (HOR-2552): he draws her as a chest does, harder, while she's well enough.
    if (opts.chaseThief && p.life / p.maxLife > FLEE) {
      for (const e of world.enemies) {
        if (e.dead || !e.thief) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = M.hypot(dx, dy) || 1;
        fx += (dx / d) * 3;
        fy += (dy / d) * 3;
      }
    }
    // The Search for Cain's goal (questGoal) draws her as a chest does, harder while she's well: she kites her way to it.
    if (goal) {
      const dx = goal.x - p.x;
      const dy = goal.y - p.y;
      const d = M.hypot(dx, dy) || 1;
      const pull = p.life / p.maxLife > 0.6 ? 2.5 : 0.8;
      fx += (dx / d) * pull;
      fy += (dy / d) * pull;
    }
    // Potions come out of barrels and urns: hurt, she goes to kick the nearest one open; calm, any close by. The
    // scenery's containers (HOR-1117), mostly empty, she only kicks open on her way.
    let prop: any = null;
    let propD = Infinity;
    for (const e of world.enemies) {
      if (e.dead || e.rank !== 'breakable' || e.type.behaviour !== 'prop' || e.opens !== undefined) continue;
      const d = M.hypot(e.x - p.x, e.y - p.y);
      if (d < propD) [prop, propD] = [e, d];
    }
    const propPull = hurtShare > 0.3 && propD < 400 ? 1.5 + hurtShare * 3 : nearest > 150 && propD < 200 ? 0.4 : 0;
    if (prop && propPull) {
      fx += ((prop.x - p.x) / (propD || 1)) * propPull;
      fy += ((prop.y - p.y) / (propD || 1)) * propPull;
    }
    // Surrounded: the sum cancels out; keep going round the circle rather than standing still.
    const len = M.hypot(fx, fy);
    if (len < 0.05) {
      move.x = M.cos(circle);
      move.y = M.sin(circle);
    } else {
      move.x = fx / len;
      move.y = fy / len;
    }
    // With nothing around she walks on round a wide circle, carrying on from where she was going.
    circle = M.atan2(move.y, move.x) - (turn * Math.PI) / 2;
  }

  /**
   * D2's belt: a healing potion below 40% life, a rejuvenation below 25%, and the Sorceress's mana potion below 40% of
   * her Energy Shield's mana (HOR-5265), as D2's player keeps her shield up, pressed as 1-4, a second apart at least.
   */
  let drankAt = -Infinity;
  function drink() {
    const world = game.world;
    const p = world.player;
    const share = p.life / p.maxLife;
    if (world.time - drankAt < 1 || !world.belt) return;
    const pool = world.mana ?? world.shield;
    const columns: string[][] = world.belt.columns;
    const want = share < 0.25 ? ['rejuvenation', 'potion'] : share <= 0.4 ? ['potion', 'rejuvenation'] : pool && pool.mana < 0.4 * pool.max ? ['mana'] : [];
    for (const kind of want) {
      const column = columns.findIndex((c) => c[0] === kind);
      if (column < 0) continue;
      drankAt = world.time;
      h.drinks++;
      minuteDrinks++;
      const code = `Digit${column + 1}`;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: String(column + 1), code, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keyup', { key: String(column + 1), code, bubbles: true }));
      return;
    }
  }

  // A run of The Siege as last seen in play (sample): the run (World.siege, kept as the object it is), the world time and
  // tier, and the most seconds its field stood at the cap (the gate falls at SIEGE_RULES.gateFalls).
  let siegeSeen: { run: any; time: number; tier: number; fieldFull: number; acts: { t: number; played: number; jumps: number; tier: number }[] } | null = null;
  function sample() {
    const world = game.world;
    const p = world.player;
    if (world.siege) {
      const same = siegeSeen !== null && siegeSeen.run === world.siege;
      const acts = same ? siegeSeen!.acts : [];
      // Each act of The Siege as its boss fell (siege.ts siegeActCleared): the world second, the run's played seconds and
      // the clock's jumps so far, so each act's length and its jump read off the list.
      if (world.siege.acts > acts.length) acts.push({ t: Math.round(world.time), played: Math.round(world.time - world.siege.began), jumps: world.siege.jumps, tier: world.terror?.tier ?? 0 });
      siegeSeen = { run: world.siege, time: world.time, tier: world.terror?.tier ?? 0, fieldFull: Math.max(same ? siegeSeen!.fieldFull : 0, game.director?.fieldFull ?? 0), acts };
    }
    if (world.terror) paceTier();
    const where = `${world.difficulty}:${world.terror?.tier ?? 0}:${world.terror?.cow ? 'cows' : world.act + 1}`;
    let stretch = h.xpActs.at(-1);
    if (!stretch || stretch.where !== where || world.time < stretch.end) {
      stretch = { where, difficulty: world.difficulty, tier: world.terror?.tier ?? 0, act: world.terror?.cow ? 'cows' : world.act + 1, start: world.time, end: world.time, levelIn: game.level, xpIn: game.xp, levelOut: game.level, xpOut: game.xp };
      h.xpActs.push(stretch);
    }
    stretch.end = world.time;
    stretch.levelOut = game.level;
    stretch.xpOut = game.xp;
    const a = actStats(runAct(world));
    a.end = world.time;
    a.levelOut = game.level;
    a.killsOut = world.kills;
    a.maxLifeSum += p.maxLife;
    a.samples++;
    a.lowestLife = Math.min(a.lowestLife, p.life / p.maxLife);
    // The ordinary monsters' average max life on the field, once a second.
    let fieldLife = 0;
    let fieldCount = 0;
    for (const e of world.enemies) {
      if (e.dead || e.rank !== 'normal') continue;
      fieldLife += e.maxLife;
      fieldCount++;
    }
    if (fieldCount) {
      a.fieldLifeSum += fieldLife / fieldCount;
      a.fieldSamples++;
    }
    for (const e of world.enemies) {
      if (e.dead || e.rank !== 'normal' || !e.type.level) continue;
      a.monsterLevelSum += e.type.level;
      a.monsterSamples++;
      const key = `${e.type.name} (${e.type.level})`;
      a.monsterLevels[key] = (a.monsterLevels[key] ?? 0) + 1;
    }
    // Each change in the skills and passives the build holds (HOR-394): when the slots filled.
    const build = game.build;
    const held = { skills: build.skills.length, passives: Object.keys(build.passives).length, of: build.slots ?? 6 };
    const last = h.slots[h.slots.length - 1];
    if (!last || last.skills !== held.skills || last.passives !== held.passives || last.of !== held.of) {
      h.slots.push({ t: Math.round(world.time), act: runAct(world) + 1, level: game.level, ...held });
    }
    // What dropped since the last look (HOR-866): the game logs it while dropLog is set.
    if (!world.dropLog) world.dropLog = [];
    for (const d of world.dropLog.splice(0)) {
      const by = (h.drops[world.difficulty] ??= {});
      by[d.rarity] = (by[d.rarity] ?? 0) + 1;
      by['from ' + (d.source ?? 'other')] = (by['from ' + (d.source ?? 'other')] ?? 0) + 1;
      if (d.rarity === 'unique') h.uniques.push({ t: Math.round(world.time), difficulty: world.difficulty, act: runAct(world) + 1, name: d.name });
      h.sales.push([Math.round(world.time), world.difficulty, world.terror?.tier ?? 0, d.ilvl ?? null, d.rarity, d.level, d.price]);
      // A stack's count last (HOR-8313: siege-pay.ts read it off its price over the cheapest stack's, one stack read as one).
      h.loot.push([Math.round(world.time), d.name, d.rarity, d.source ?? 'other', d.price, d.count ?? 1]);
      if (/Essence/.test(d.name)) h.essences[d.name] = (h.essences[d.name] ?? 0) + (d.count ?? 1);
    }
    // A potion drunk: life jumps by more than regen could give.
    if (p.life - lastLife > p.maxLife * 0.15 && p.maxLife === lastMaxLife) a.potions++;
    lastLife = p.life;
    lastMaxLife = p.maxLife;
    const alive = (list: any[]) => list.reduce((n: number, m: any) => n + (m.dead ? 0 : 1), 0);
    minuteHostiles = Math.max(minuteHostiles, alive(world.hostiles));
    minuteEffects = Math.max(minuteEffects, alive(world.missiles));
    minuteSprites = Math.max(minuteSprites, world.layer.children.length);
    if (world.time - minuteAt >= 60) {
      // The ordinary monsters on the field: their average life, hit and level.
      const field = world.enemies.filter((e: any) => !e.dead && e.rank === 'normal');
      const avg = (f: (e: any) => number) => (field.length ? Math.round(field.reduce((n: number, e: any) => n + f(e), 0) / field.length) : 0);
      h.minutes.push({
        monsterLife: avg((e) => e.maxLife),
        monsterHit: avg((e) => e.damage),
        monsterLevel: avg((e) => e.type.level),
        minute: Math.round(world.time / 60),
        // A run of The Siege (HOR-8155): its tier as the minute ends, and its run level (boons.ts).
        // Its tier's monsters (terrorWaves.ts tierMonsters): the endgame economy's overrun reads a minute's kills against a
        // 10-minute tier's, 1.2 times them over 10 (siege-pay.ts).
        ...(world.siege && { siegeTier: world.terror?.tier ?? null, runLevel: world.siege.boons?.level ?? 0, tierMonsters: WAVES?.tierMonsters ? Math.round(WAVES.tierMonsters(world.terror?.tier ?? 1)) : null }),
        // The world's checksum by section, all of them in one (HOR-1655, src/game/checksum.ts): the parity check
        // sets Chrome's against Node's state as well as the tallies.
        checksum: game.worldChecksum?.() ?? null,
        act: runAct(world) + 1,
        level: game.level,
        life: Math.round(p.life),
        maxLife: Math.round(p.maxLife),
        damage: Math.round(minuteDamage),
        dealt: Math.round(minuteDealt),
        raw: Math.round(minuteRaw),
        takenRaw: Math.round(minuteTakenRaw),
        arrivedLife: Math.round(minuteArrivedLife),
        arrived: minuteArrived,
        elites: minuteElites,
        enemies: world.enemies.filter((e: any) => !e.dead && e.rank !== 'breakable').length,
        kills: world.kills,
        // The gold she holds (the endgame economy, 17 Nov): what the minute's piles paid, at her Gold Find.
        gold: Math.floor(world.gold),
        gems: world.gemCount,
        build: buildLine(),
        // HOR-394: her lowest share of life this minute, life that came back to her, belt drinks, the build's skills and
        // passives held (of its slots each), the field's experience level (the level-difference penalty's), and
        // whether she stood still.
        lowest: +minuteLowest.toFixed(3),
        healed: Math.round(minuteHealed),
        // HOR-980: her regen (life a second) as the minute ends and the Replenish Life card's level, what regen gave
        // back this minute and what every other heal did (tallyHeals).
        regen: +p.regen.toFixed(2),
        card: p.passiveLevels?.replenish ?? 0,
        regenHealed: Math.round(minuteRegen),
        otherHealed: Math.round(minuteOtherHeal),
        drinks: minuteDrinks,
        skills: held.skills,
        passives: held.passives,
        slots: held.of,
        xpLevel: XP && field.length ? Math.round(field.reduce((n: number, e: any) => n + XP.experienceLevel(world, e), 0) / field.length) : null,
        // D2's own level for them on the difficulty (monstats Level(N)/(H)); monsterLevel is always Normal's.
        d2Level: avg((e) => e.type.hardLevel ?? e.type.level),
        // Her walking pace (Faster Run/Walk and gear on it) against the field's: its average, and the share of it that
        // walks as fast as she does or faster (a charge or a leap aside).
        speed: Math.round(p.speed),
        fieldSpeed: avg((e) => e.speed),
        asFast: field.length ? +(field.filter((e: any) => e.speed >= p.speed).length / field.length).toFixed(3) : null,
        afk: still(afkFrom, runAct(world)),
        hostiles: minuteHostiles,
        effects: minuteEffects,
        sprites: minuteSprites,
        minions: minuteMinions,
        // ?mana (HOR-570, overdrive.ts): the pool's minute, then its tally starts again. Unset without the flag.
        ...(world.mana && { mana: manaMinute(world.mana) }),
      });
      minuteHostiles = minuteEffects = minuteSprites = minuteMinions = 0;
      minuteAt = world.time;
      minuteDamage = 0;
      minuteDealt = 0;
      minuteLowest = p.life / p.maxLife;
      minuteHealed = 0;
      minuteRegen = minuteOtherHeal = 0;
      minuteDrinks = 0;
      minuteRaw = minuteTakenRaw = minuteArrivedLife = minuteArrived = 0;
      minuteElites = [];
    }
  }

  /** The build in a line: its skills and passives with their levels ('iceBlast8 fcr1'). */
  function buildLine() {
    const build = game.build;
    return [...build.skills.map((s: any) => `${s.id}${s.level}`), ...Object.entries(build.passives).map(([id, l]) => `${id}${l}`)].join(' ');
  }

  /** Whether any monster art the act has asked for is still on its way: a player's real time would have it in. */
  function loading() {
    const bank = game.world.monsters;
    // Its looks' modes and its missiles, and the stills it cuts of fallen bodies (the looks it keeps hang on them).
    if (!bank.settled || bank.loading || bank.cuts > 0) return true;
    // And all else the world waits on as it plays (HOR-513): the class's skill art (a skill waits to fire until its art
    // is in), and the next area's floor and scenery (its border waits for them). Arriving by the real clock mid-run,
    // they played a seeded run differently from one run to the next.
    for (const piece of game.classArt?.pieces?.values() ?? []) if (piece.loading) return true;
    const scenery = game.scenery?.assets;
    if (scenery) for (const name of scenery.sets.keys()) if (!scenery.ready.has(name)) return true;
    // Its preset rooms too, which load as one comes near (HOR-632).
    if (game.scenery?.roomsLoading > 0) return true;
    const floors = game.ground?.floors;
    if (floors) for (const id of floors.loaded.keys()) if (!floors.ready.has(id)) return true;
    return false;
  }

  // The cards on offer, as the HUD is handed them (hud.ts showLevelUp): their keys say what each is.
  let offer: { views: any[]; counts: any } | null = null;
  const showLevelUp = game.hud.showLevelUp.bind(game.hud);
  game.hud.showLevelUp = (views: any[], counts: any, actions: any, ...rest: any[]) => {
    offer = { views, counts };
    return showLevelUp(views, counts, actions, ...rest);
  };
  /**
   * The hand on the screen: the one D2's screen drew last (d2hud.ts levelUp keeps it, and draws every hand the HUD is
   * handed), else the last the hook above saw. A hand can be up before the driver is (HOR-8303): CONTINUE of a saved
   * run reopens its owed boon hand (Game.offerBoons) or level-up as the run comes back, before this hook is there.
   */
  const handShowing = (): any[] => game.hud.d2?.offer?.views ?? offer?.views ?? [];
  let unhookedViews: any[] | null = null;
  // The cards' grace (HOR-3652, keyRoute.ts CardGrace) holds a player's stray taps, in real time while the world
  // stands still: the harness presses on purpose, so it takes none, or every level-up waits 1.2 s and a run's 5,000
  // presses (levelUps) run out by its twentieth.
  if (game.hud.grace) {
    game.hud.grace.key = () => true;
    game.hud.grace.click = () => true;
  }
  // The game's skills, by the URL the dev server gives the game (the very module it runs).
  let SKILLS: Record<string, any> = {};
  // The game's experience rules (experienceLevel), for the field's level by the minute (HOR-394).
  let XP: any = null;
  // The tier's waves (HOR-3525, paceTier): terrorWaves.ts's waveField, trashWeight and WAVE_LEFT.
  let WAVES: any = null;

  /** The keys the build holds: its skills with the base skills they evolved from, and its passives. */
  function holding() {
    const build = game.build;
    const held = new Set<string>();
    // The bases the build's evolutions came from (HOR-1073): one held again beside its evolution is a skill of its own.
    const evolvedFrom = new Set<string>();
    for (const s of build.skills) {
      for (let id: string | undefined = s.id, n = 0; id && n < 8; n++) {
        held.add(`skill:${id}`);
        if (n > 0) evolvedFrom.add(`skill:${id}`);
        id = Object.keys(SKILLS).find((base) => SKILLS[base].evolution?.into === id);
      }
    }
    for (const id of Object.keys(build.passives)) held.add(`passive:${id}`);
    const own = new Set(build.skills.map((s: { id: string }) => `skill:${s.id}`));
    return {
      held: [...held],
      returned: [...evolvedFrom].filter((key) => !own.has(key)),
      relearned: [...evolvedFrom].filter((key) => own.has(key)),
      skills: build.skills.length,
      // config.ts MAX_SKILLS and MAX_PASSIVES, or a continued run's 8 or 10 (upgrades.ts skillSlots, HOR-375). Counted
      // against 6, a continued Nightmare's new slots read as none free, and the smart pick skipped its new-skill hands
      // (HOR-394: 20 of hor383-continued's 28 runs spent skips on them as Nightmare began).
      skillSlots: (build.slots ?? 6) - build.skills.length,
      passiveSlots: (build.slots ?? 6) - Object.keys(build.passives).length,
      rerolls: build.rerolls,
      skips: build.skips,
      banishes: build.banishes,
      level: game.level,
      ...(plan?.autoStats && { attributes: [game.damageAttribute?.() ?? plan.attributes[0], 'vitality'] }),
    };
  }

  const press = (code: string) => {
    const key = code.replace(/^(Key|Digit)/, '');
    document.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
  };

  /** The level-up: the first card, or what the build's plan decides (a card, a reroll, a skip, a banish). */
  function levelUp() {
    const views = handShowing();
    if (views.length && views !== offer?.views && views !== unhookedViews) {
      unhookedViews = views;
      h.unhooked.push({ t: Math.round(game.world.time), kind: game.boonsOpen ? 'boons' : 'cards', cards: views.length });
    }
    if (game.boonsOpen) return boonPick(views);
    if (!plan || !views.length) return press('Digit1');
    const build = game.build;
    const offers = views.map((v: any) => {
      const [type, id] = String(v.key).split(':');
      const replaced = /^Replaces (.+)$/.exec(v.subtitle ?? '')?.[1];
      const old = replaced && build.skills.find((s: any) => SKILLS[s.id]?.name === replaced);
      return {
        key: v.key,
        subtitle: v.subtitle ?? '',
        // A card's text and its caveat in red (SkillDef.caveat, HOR-498), as the player reads them.
        text: [v.text, v.caveat].filter(Boolean).join('; '),
        catalyst: type === 'passive' && build.skills.some((s: any) => SKILLS[s.id]?.evolution?.passive === id),
        // A mastery swap names what it gives up itself (upgrades.ts ChoiceView.replaces, HOR-1102).
        replaces: v.replaces ?? (old ? `skill:${old.id}` : undefined),
        // A weapon mastery for a weapon she doesn't hold (HOR-1102), as its card says; without --equip, her Hand Axe.
        offWeapon: type === 'passive' && !!GEAR?.offWeapon?.(id, game.world.player.cls, game.equippedOf(game.world.player.cls)),
        // The game's word on whether it deals damage (kit.ts SkillDef.damage), not its card's (HOR-1145).
        damage: type === 'skill' && typeof SKILLS[id]?.damage === 'function',
      };
    });
    const state = holding();
    const decision = decide(plan, offers, state);
    h.picks.push({
      t: Math.round(game.world.time),
      level: game.level,
      offered: offers.map((o: any) => o.key),
      action: decision.action,
      key: 'index' in decision ? offers[decision.index].key : null,
    });
    if (decision.action === 'pick') press(`Digit${decision.index + 1}`);
    else if (decision.action === 'reroll') press('KeyR');
    else if (decision.action === 'skip') press('KeyX');
    else {
      press('KeyB');
      press(`Digit${decision.index + 1}`);
    }
  }

  /**
   * A hand of The Siege's boons (HOR-8155, Game.offerBoons), by one fixed rule, as a player after damage takes them:
   * the damage boon of the element she has dealt most this run (dealtByElement), any colour; else a reroll while she has
   * one; else the card worth most to her damage: a damage boon by its percent times her damage's share in its element,
   * Faster Cast Rate for a caster at a fifth of its percent, any other card nothing, the best colour on a tie. Never a
   * skip or a banish. Each hand goes in `boons`. A hand it can't read (no D2 screen, and up before the driver was): its
   * first card, as `unread`.
   */
  const BOON_CASTERS = new Set(['sorceress', 'necromancer', 'druid']);
  const RARITY_RANK: Record<string, number> = { normal: 0, magic: 1, rare: 2, unique: 3 };
  function boonPick(views: any[]) {
    const boons = game.world.siege?.boons;
    if (!views.length) {
      h.boons.push({ t: Math.round(game.world.time), level: boons?.level ?? 0, main: null, offered: [], action: 'unread', key: null, rarity: null });
      return press('Digit1');
    }
    const total = Object.values(dealtByElement).reduce((a, b) => a + b, 0) || 1;
    const main = Object.entries(dealtByElement).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'physical';
    const valueOf = (v: any) => Number(/\+(\d+)/.exec(String(v.title ?? '') + ' ' + String(v.text ?? ''))?.[1] ?? 0);
    const score = (v: any) => {
      const [, kind, element] = String(v.key).split(':');
      if (kind === 'damage') return ((dealtByElement[element] ?? 0) / total) * valueOf(v);
      if (kind === 'fcr' && BOON_CASTERS.has(game.world.player.cls)) return valueOf(v) / 5;
      return 0;
    };
    let index = views.findIndex((v: any) => v.key === `boon:damage:${main}`);
    let action = 'pick';
    if (index < 0 && (boons?.rerolls ?? 0) > 0) action = 'reroll';
    else if (index < 0) {
      const rank = (v: any) => score(v) * 10 + (RARITY_RANK[v.rarity] ?? 0) / 10;
      index = views.reduce((best: number, v: any, i: number) => (rank(v) > rank(views[best]) ? i : best), 0);
    }
    h.boons.push({ t: Math.round(game.world.time), level: boons?.level ?? 0, main, offered: views.map((v: any) => `${v.key}/${v.rarity}`), action, key: action === 'pick' ? views[index].key : null, rarity: action === 'pick' ? views[index].rarity : null });
    if (action === 'reroll') press('KeyR');
    else press(`Digit${index + 1}`);
  }

  /**
   * A level-up of nothing but attribute cards banks its points without a screen (HOR-389): they go at once by the
   * plan's attributes, three on its first to one on its second (Game.assignStatPoints), as the picker took them from
   * three of the four cards (its first, or its second when the hand lacked the first), so runs stay comparable.
   */
  function assignPoints() {
    if (!game.build?.unspent) return;
    // A plan with autoStats spends them as AUTO STATS does, by the build it holds (HOR-1175).
    const points = game.assignStatPoints(plan?.autoStats ? undefined : plan?.attributes);
    if (points) h.picks.push({ t: Math.round(game.world.time), level: game.level, offered: [], action: 'assign', key: null, points });
  }

  /** The first seconds of each act after the first, twice a second: how the arrival plays out. */
  let traceAt = 0;
  function trace() {
    const world = game.world;
    const into = world.time - world.actStart;
    if (world.act === 0 || into > 15 || world.time - traceAt < 0.5) return;
    traceAt = world.time;
    const p = world.player;
    const near = world.enemies
      .filter((e: any) => !e.dead && e.rank !== 'breakable')
      .map((e: any) => ({ id: e.type.id, d: Math.round(M.hypot(e.x - p.x, e.y - p.y)), mode: e.mode }))
      .sort((a: any, b: any) => a.d - b.d);
    h.arrivals.push({
      act: runAct(world) + 1,
      t: +into.toFixed(1),
      life: Math.round(p.life),
      move: [+move.x.toFixed(2), +move.y.toFixed(2)],
      alive: near.length,
      within200: near.filter((n: any) => n.d < 200).length,
      nearest: near
        .slice(0, 4)
        .map((n: any) => `${n.id}@${n.d}:${n.mode}`)
        .join(' '),
    });
  }

  // ---- --equip (HOR-282): she wears the best of what she finds and leaves the rest behind ----
  /** World seconds between her looks at her inventory. */
  const EQUIP_EVERY = 5;
  /** tools/harness/gear.ts, as the dev server gives it (on the game's own items module). */
  let GEAR: any = null;
  let equipAt = -Infinity;
  let gearAct = -1;
  /** What she has dropped once: picked up again (she walked back over it), it's dropped again. */
  const left = new WeakSet<any>();
  /** The character screen's actions, as the HUD is handed them (hud.ts showCharacter): what its clicks do. */
  let charActions: any = null;
  if (equip) {
    const showCharacter = game.hud.showCharacter.bind(game.hud);
    game.hud.showCharacter = (view: any, actions: any) => {
      charActions = actions;
      return showCharacter(view, actions);
    };
  }
  const tap = (code: string) => {
    press(code);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: code.replace(/^Key/, ''), code, bubbles: true }));
  };

  /**
   * Opens the character screen (C), puts on the carried item that most raises the worn set's worth while one does
   * (right-click: the game's equip), drops what's left in the inventory at her feet (picked up, then put down outside
   * the panels: the game's drop), and closes it (C).
   */
  /** The difficulty and her life now, for gear.ts's resistances (opts.resists), or none: the loot ladder's. */
  function resistContext() {
    return opts.resists ? { difficulty: game.difficulty, life: game.world.player.maxLife } : undefined;
  }

  /** A weapon of another kind than the build's own (DriverOptions.weapon), which she never wears. */
  const offKind = (item: any) => !!weapon && !GEAR.ofKind(item, weapon);

  function wearBest() {
    const world = game.world;
    const cls = world.player.cls;
    if (!game.inventoryOf(cls).some((item: any) => !quests || item.type !== 'quest')) return;
    tap('KeyC');
    if (game.state !== 'character' || !charActions) throw new Error(`--equip: C didn't open the character screen (${game.state})`);
    const tried = new Set<any>();
    for (let n = 0; n < 12; n++) {
      // The build's weapon masteries weigh the weapon in hand (HOR-1102); a build that names its weapon wears no other.
      const up = GEAR.bestUpgrade(game.equippedOf(cls), game.inventoryOf(cls), cls, caster, (item: any) => tried.has(item) || offKind(item), game.build?.passives, resistContext(), game.charmsFor(cls));
      if (!up) break;
      tried.add(up.item);
      charActions.equip(up.item, up.slot);
      if (game.equippedOf(cls)[up.slot] !== up.item) continue;
      h.equips.push({
        t: Math.round(world.time),
        act: runAct(world) + 1,
        level: game.level,
        slot: up.slot,
        name: up.item.name,
        base: up.item.base,
        rarity: up.item.rarity,
        req: GEAR.requiredLevel(up.item, cls),
        gain: Math.round(up.gain * 10) / 10,
        worth: Math.round(up.worth * 10) / 10,
      });
    }
    // Her Charms window (HOR-1367): what of its charms and those she carries is worth most, by the game's right-click,
    // which moves a charm out to the inventory or into the window's first free cell.
    const window = game.save.charmsByClass?.[cls] ?? [];
    const chosen = GEAR.bestCharms(game.equippedOf(cls), window, game.inventoryOf(cls), cls, caster, game.build?.passives, resistContext());
    for (const item of window.filter((charm: any) => !chosen.includes(charm))) charActions.equip(item);
    for (const item of chosen.filter((charm: any) => !window.includes(charm))) {
      charActions.equip(item);
      if ((game.save.charmsByClass?.[cls] ?? []).includes(item)) h.equips.push({ t: Math.round(world.time), act: runAct(world) + 1, level: game.level, slot: 'charm', name: item.name, base: item.base, rarity: item.rarity, req: GEAR.requiredLevel(item, cls), gain: 0, worth: 0 });
    }
    for (const item of [...game.inventoryOf(cls)]) {
      // A career keeps its quest items (the Scroll, the Key, Cain's rewards: HOR-2215), as a player does.
      if (quests && item.type === 'quest') continue;
      charActions.pickUp(item, { grid: 'inventory', x: item.at?.x ?? 0, y: item.at?.y ?? 0 });
      if (game.save.cursor?.item !== item) continue;
      // No drop offered (the screen says she can't): back where it lay, as a player puts it back.
      if (typeof charActions.drop !== 'function') {
        charActions.release?.();
        continue;
      }
      charActions.drop();
      if (left.has(item)) h.dropped.again++;
      else {
        left.add(item);
        h.dropped.items++;
      }
    }
    tap('KeyC');
    if (game.state === 'character') charActions.close();
  }

  /** The worn items waiting for her level (HOR-451), each with its record in h.waited. */
  const waiting = new Map<any, any>();
  let waitLevel = -1;
  let waitWorn = '';
  /**
   * Notes which worn items work (HOR-451): the game's own gear on (Game.ts gearOn) against what she wears. An item worn
   * but not on starts a wait; on, or taken off, it ends.
   */
  function watchWaits() {
    const world = game.world;
    const worn = game.equippedOf(world.player.cls);
    const ids = Object.values(worn)
      .map((item: any) => item?.id)
      .join();
    if (game.level === waitLevel && ids === waitWorn) return;
    [waitLevel, waitWorn] = [game.level, ids];
    const on = new Set(Object.values(game.gearOn ?? {}));
    const now = new Set<any>(Object.values(worn).filter(Boolean));
    const t = Math.round(world.time);
    for (const item of now) {
      if (on.has(item) || waiting.has(item)) continue;
      const record = { name: item.name, rarity: item.rarity, slot: item.type, req: GEAR.requiredLevel(item, world.player.cls), level: game.level, from: t, on: null as number | null, off: null as number | null };
      waiting.set(item, record);
      h.waited.push(record);
    }
    for (const [item, record] of waiting) {
      if (on.has(item)) record.on = t;
      else if (!now.has(item)) record.off = t;
      else continue;
      waiting.delete(item);
    }
  }

  /** Her look at what she carries, every EQUIP_EVERY seconds and as each act begins, when she's recorded as she's dressed. */
  function gearUp() {
    const world = game.world;
    const actStart = runAct(world) !== gearAct;
    if (actStart || world.time - equipAt >= EQUIP_EVERY) {
      equipAt = world.time;
      wearBest();
    }
    watchWaits();
    if (!actStart) return;
    gearAct = runAct(world);
    const cls = world.player.cls;
    h.gear.push({ act: runAct(world) + 1, t: Math.round(world.time), level: game.level, ...GEAR.wornRecord(game.equippedOf(cls), cls, caster, game.level) });
  }

  /** src/game/actPortal.ts, as the dev server gives it: the portal's backstop. */
  let PORTAL: any = null;
  /** Seconds of the backstop she keeps in hand to walk into the portal herself. */
  const FETCH_SPARE = 10;
  /** Gear she went for and didn't get (blocked, or no room): not gone for again. */
  const passed = new WeakSet<any>();
  /** The floor item she's walking to, when she set off, and when she gives up on it (blocked on the way). */
  let fetching: any = null;
  let fetchingFrom = 0;
  let fetchingBy = 0;
  /**
   * Before she takes the act's portal (HOR-1238), the floor's gear worth wearing: the way through no longer carries the
   * act's gear into her bag, so she walks over each item that would raise her worn set (gear.ts bestUpgrade), the
   * nearest first, as a player picks up the drops she wants before going on. Not what she dropped herself, and only
   * what she can walk to and on to the portal with FETCH_SPARE of its backstop left. What she picks up she puts on at her
   * next look (gearUp). Null when there's nothing to fetch: she walks in. Each item fetched goes in `h.fetched`.
   */
  function gearToFetch(portal: any): any {
    if (!equip || !GEAR || !PORTAL) return null;
    const world = game.world;
    const p = world.player;
    const speed = p.speed || 150;
    const left = PORTAL.PORTAL_BACKSTOP - (world.time - game.clearing.portalAt);
    const trip = (pk: any) => (M.hypot(pk.x - p.x, pk.y - p.y) + M.hypot(portal.x - pk.x, portal.y - pk.y)) / speed;
    if (fetching) {
      if (fetching.dead) {
        const cls = p.cls;
        const got = game.inventoryOf(cls).includes(fetching.item) || Object.values(game.equippedOf(cls)).includes(fetching.item);
        if (got) h.fetched.push({ t: Math.round(world.time), act: runAct(world) + 1, level: game.level, name: fetching.item.name, rarity: fetching.item.rarity, seconds: Math.round((world.time - fetchingFrom) * 10) / 10 });
        fetching = null;
      } else if (world.time > fetchingBy || trip(fetching) > left - FETCH_SPARE) {
        passed.add(fetching);
        fetching = null;
      } else return fetching;
    }
    const cls = p.cls;
    const worn = game.equippedOf(cls);
    let best: any = null;
    let bestD = Infinity;
    for (const pk of world.pickups) {
      if (pk.dead || !pk.item || pk.discarded || passed.has(pk)) continue;
      const d = M.hypot(pk.x - p.x, pk.y - p.y);
      if (d >= bestD || trip(pk) > left - FETCH_SPARE) continue;
      if (!GEAR.bestUpgrade(worn, [pk.item], cls, caster, offKind, undefined, resistContext())) continue;
      [best, bestD] = [pk, d];
    }
    if (best) [fetching, fetchingFrom, fetchingBy] = [best, world.time, world.time + bestD / speed + 5];
    return best;
  }
  // ---- end --equip ----

  // ---- The career and Cain's quests (HOR-2215) ----
  /**
   * Where the Search for Cain wants her now (Game.search, cainSearchView.ts), or null: a quest item on the floor (the
   * Scroll of Inifuss at the Tree's foot), the nearest unlit Cairn Stone, their portal to Tristram once open, and in
   * Tristram the gibbet while it hangs shut. Not while the act's portal waits elsewhere: the stones it passes are left.
   */
  function questGoal(): { x: number; y: number } | null {
    const world = game.world;
    const p = world.player;
    for (const pk of world.pickups) if (!pk.dead && pk.item?.type === 'quest' && M.hypot(pk.x - p.x, pk.y - p.y) < 1500) return pk;
    const search = game.search;
    if (!search) return null;
    if (world.tristram) return search.gibbetSpot ?? null;
    // Called, as a click on it does (HOR-3782): through as she reaches it.
    if (search.portalSpot) {
      search.portalSpot.entry.called = true;
      return search.portalSpot;
    }
    const stones = search.stones?.logic;
    if (!stones || stones.done) return null;
    let best: any = null;
    let bestD = Infinity;
    stones.spots.forEach((s: any, i: number) => {
      const d = M.hypot(s.x - p.x, s.y - p.y);
      if (!stones.lit[i] && d < bestD) [best, bestD] = [s, d];
    });
    return best;
  }

  /**
   * The camp between runs (HOR-2215), with the game's own functions (window.__hand, src/game/harnessHand.ts), in a
   * player's order: Akara's rings or Key, Deckard Cain's rewards and each used (a Book to the tree the build's skills are
   * most in, the next free one after; a Tome to the attribute AUTO STATS feeds; the Malus and the Token kept), the
   * mercenary resurrected or hired with his picks (`plan.merc`, the Rogue till his type is open and paid for), then Charsi's ranks, the
   * cheapest next one while the gold lasts. What it did goes in `into`.
   */
  function camp(plan: CampPlan, into: any[]) {
    const hand = w.__hand;
    if (!hand) throw new Error('no window.__hand: the camp needs a dev build (src/game/harnessHand.ts)');
    const did: any = { t: Math.round(game.world?.time ?? 0), difficulty: game.difficulty, goldIn: hand.gold() };
    const akara = hand.akara();
    did.rings = akara.rings;
    if (akara.key) did.key = true;
    did.rewards = hand.cain();
    const used: string[] = [];
    const trees = [1, 2, 3].sort((a, b) => game.build.skills.filter((s: any) => SKILLS[s.id]?.tree === b).length - game.build.skills.filter((s: any) => SKILLS[s.id]?.tree === a).length);
    for (const { item, kind } of hand.questItems()) {
      let use = '';
      if (kind === 'potion' || kind === 'scroll' || kind === 'horadric') use = hand.use(item);
      else if (kind === 'tome') use = hand.use(item, game.damageAttribute() ?? NO_DAMAGE_ATTRIBUTE[game.kit.id] ?? 'vitality');
      else if (kind === 'book') {
        for (const tree of trees) {
          use = hand.use(item, tree);
          if (use !== 'taken') break;
        }
      }
      if (use === 'used') used.push(item.quest);
    }
    if (used.length) did.used = used;
    const merc = hand.merc();
    if (merc?.record.dead && hand.resurrect()) did.resurrected = merc.type;
    const [want, picks] = plan.merc.split(':');
    const now = hand.merc();
    if (now?.type !== want && hand.hireable(want) && hand.gold() >= hand.hirePrice(want) && hand.hire(want)) did.hired = want;
    else if (!now && hand.hireable('rogue') && hand.gold() >= hand.hirePrice('rogue') && hand.hire('rogue')) did.hired = 'rogue';
    // His picks, the loadout's (his panel's chooser), once he's the one wanted.
    const wanted = picks?.split(',') ?? [];
    if (hand.merc()?.type === want && wanted.length === 2 && hand.merc().record.picks.join() !== wanted.join()) {
      for (const [a, b] of [[0, 1], [1, 0]]) if (hand.pick(a, wanted[a]) && hand.pick(b, wanted[b])) break;
      if (hand.merc().record.picks.join() === wanted.join()) did.picks = wanted.join();
    }
    const bought: Record<string, number> = {};
    for (let n = 0; n < 2000; n++) {
      const ware = hand.wares().filter((w: any) => w.cost !== null).sort((a: any, b: any) => a.cost - b.cost)[0];
      if (!ware || hand.gold() < ware.cost || !hand.buyRank(ware.id)) break;
      bought[ware.id] = (bought[ware.id] ?? 0) + 1;
    }
    if (Object.keys(bought).length) did.bought = bought;
    did.goldOut = hand.gold();
    spendMods(did);
    into.push(did);
  }
  /**
   * Skill modifiers (HOR-2581, CampPlan.mods): her points topped up to the plan's, each Horadric Codex she carries read,
   * an option on a skill she no longer holds taken back, then the free points on the skills and auras she holds, the
   * highest level first, each on its best option by the ladder (one it couldn't measure after, in the skill's order).
   * As a player sets them in the skill window: at once, in a run or the camp. What's on goes in `into`.
   */
  function spendMods(into?: any) {
    const mods = campPlan?.mods ?? opts.mods;
    const hand = w.__hand;
    if (!mods || !hand) return;
    hand.grantModPoints(mods.points);
    const read = hand.readCodex();
    const build = game.build;
    // A skill's best option by the ladder; none where the ladder rated none of them (judged by play): taken blind, the
    // first listed was a trade no player of the build makes (24 Oct: Life Tap's Blood Pact, its healing off the
    // Necromancer, killed him standing still in Terror in a fifth of the time; the Paladin's Last Stands and Ascension).
    const best = (id: string) => {
      const { name, options } = hand.modOptions(id);
      const x = (o: any) => mods.overall[`${name}|${o.name}`] ?? -Infinity;
      const top = [...options].sort((a: any, b: any) => x(b) - x(a) || 0)[0];
      return top && Number.isFinite(x(top)) ? top.id : null;
    };
    const held = [...build.skills.map((s: any) => [s.id, s.level]), ...Object.entries(build.passives ?? {})]
      .filter(([id]) => hand.modOptions(id).options.length)
      .sort((a: any, b: any) => b[1] - a[1])
      .map(([id]) => id as string);
    for (const skill of Object.keys(hand.mods().on)) if (!held.includes(skill)) hand.setMod(skill, null);
    for (const skill of held) {
      if (hand.mods().on[skill]) continue;
      if (hand.mods().free <= 0) break;
      const option = best(skill);
      if (option) hand.setMod(skill, option);
    }
    if (into) {
      into.mods = hand.mods().on;
      if (read) into.codex = read;
    }
  }

  /** What AUTO STATS feeds a build that deals no damage yet (cain.ts NO_DAMAGE_ATTRIBUTE, kept apart: this is page source). */
  const NO_DAMAGE_ATTRIBUTE: Record<string, string> = { amazon: 'dexterity', assassin: 'energy', barbarian: 'strength', druid: 'energy', necromancer: 'energy', paladin: 'strength', sorceress: 'energy' };

  /**
   * The Search for Cain as she plays it (HOR-2215), a count of each step seen: the Scroll on the floor, the Cairn Stones
   * up, all lit, Tristram entered, Cain freed; and the world time of her deaths in Tristram or by unlit stones.
   */
  const search = { scroll: 0, stones: 0, lit: 0, tristram: 0, freed: 0, deathsAtStones: 0, deathsInTristram: 0 };
  const searchSeen = { scroll: null as any, stones: null as any, lit: false, tristram: null as any, freed: false };
  function watchSearch() {
    const world = game.world;
    const s = game.search;
    const scroll = world.pickups.find((pk: any) => !pk.dead && pk.item?.type === 'quest');
    if (scroll && scroll !== searchSeen.scroll) search.scroll++;
    searchSeen.scroll = scroll ?? null;
    const stones = s?.stones?.logic ?? null;
    if (stones && stones !== searchSeen.stones) search.stones++;
    searchSeen.stones = stones;
    if (stones?.done && !searchSeen.lit) search.lit++;
    searchSeen.lit = !!stones?.done;
    if (world.tristram && world !== searchSeen.tristram) search.tristram++;
    if (world.tristram) searchSeen.tristram = world;
    const freed = !!s?.rescue;
    if (freed && !searchSeen.freed) search.freed++;
    searchSeen.freed = freed;
    if (world.player.life <= 0 && world.tristram) search.deathsInTristram++;
    else if (world.player.life <= 0 && stones && !stones.done) search.deathsAtStones++;
  }

  /** The career's run under way: its difficulty, its world, and where its clock and her level began. */
  let attempt: any = null;
  /** A career's world minutes so far, its runs before this one. */
  let careerSeconds = 0;
  /** Notes each new run of a career as it comes into play. */
  function watchAttempt() {
    const world = game.world;
    if (!career || attempt?.world === world) return;
    attempt = { world, difficulty: game.difficulty, start: world.time, levelIn: game.level, killsIn: world.kills };
  }
  /** The run under way ends: 'won' (Baal fell), 'died', or 'over' (the career's time). */
  function attemptEnded(outcome: string) {
    if (!attempt) return;
    const world = attempt.world;
    // A won run's clock stops as Baal falls (Game.won), as its best time does.
    const end = outcome === 'won' ? (game.won?.at ?? world.time) : world.time;
    careerSeconds += end - attempt.start;
    h.career.attempts.push({ difficulty: attempt.difficulty, outcome, act: world.act + 1, seconds: Math.round(end - attempt.start), levelIn: attempt.levelIn, levelOut: game.level, kills: world.kills - attempt.killsIn, ...(campPlan?.mods && w.__hand && { mods: w.__hand.mods().on }) });
    attempt = null;
  }
  /**
   * A career's run is over (state 'dead': his screen or hers): to the camp, then on as the waypoint starts her, or the
   * career's end. Resolves true while it goes on.
   */
  async function careerOn(): Promise<boolean> {
    const won = !!game.afterBaal;
    const difficulty = game.difficulty;
    attemptEnded(won ? 'won' : 'died');
    if (won) game.afterBaal.end();
    camp(career!.camp, h.career.camps);
    if (won && difficulty === 'hell') {
      h.career.saves.terror = w.__hand.saveJson();
      h.end = { reason: 'victory' };
      return false;
    }
    const deaths = h.career.attempts.filter((a: any) => a.difficulty === difficulty && a.outcome === 'died').length;
    if (!won && deaths >= career!.deaths) {
      h.end = { reason: 'career deaths' };
      return false;
    }
    if (careerSeconds >= career!.minutes * 60) {
      h.end = { reason: 'time limit' };
      return false;
    }
    const next = w.__hand.unlocked().at(-1);
    if (next === 'hell' && !h.career.saves.hell) h.career.saves.hell = w.__hand.saveJson();
    void game.startRun(game.kit, next);
    await sleep(50);
    return true;
  }
  // ---- end career ----

  // ---- Terror tiers (HOR-836) ----
  /** The world of the tier being tallied: a new one is the next tier. */
  let tierWorld: any = null;
  /** Each tier as it comes into play: its tier, act and affixes, and her level and kills as it began. */
  function watchTier() {
    const world = game.world;
    if (!world?.terror || world === tierWorld) return;
    tierWorld = world;
    // In Node, a line on the worker's stderr as each tier begins: what a climb reached, even if its process dies.
    const proc = (globalThis as any).process;
    if (proc?.stderr) proc.stderr.write(`[tier] ${world.player.cls} tier ${world.terror.tier} act ${world.act + 1}${world.terror.cow ? ' (cows)' : ''} level ${game.level} heap ${heapMB()} MB\n`);
    // A tier cleared opens a higher one (terror.ts tierCleared). A climb that starts one no higher is the harness's
    // fault, so the run errors rather than counting it (22 Oct: NEXT TIER started twice lost each new tier, and every
    // climb on HOR-2276's tier drop stayed on tier 1).
    const last = h.tiers[h.tiers.length - 1];
    if (last?.outcome === 'cleared' && world.terror.tier <= last.tier) throw new Error(`the climb cleared tier ${last.tier} and then started tier ${world.terror.tier}`);
    h.tiers.push({ tier: world.terror.tier, act: world.act + 1, ...(world.terror.cow && { cow: true }), affixes: [...world.terror.affixes], start: Math.round(world.time), end: Math.round(world.time), levelIn: game.level, levelOut: game.level, kills: 0, outcome: null, killsIn: world.kills, heapMB: heapMB(), ...(probe?.immunity && { immunityIn: JSON.parse(JSON.stringify(probe.immunity)) }) });
  }
  /** The probe's immunity tally since `was` (balanceProbe.ts Immunity): a tier's (HOR-2215's immunity row). */
  function immunitySince(was: any) {
    const now = probe.immunity;
    const less = (a: any, b: any) => ({ kills: a.kills - b.kills, alive: Math.round(a.alive - b.alive) });
    return { full: Math.round(now.full - was.full), immune: Math.round(now.immune - was.immune), resisted: Math.round(now.resisted - was.resisted), elites: { immune: less(now.elites.immune, was.elites.immune), other: less(now.elites.other, was.elites.other) } };
  }
  /** The page's JavaScript heap in MB (Node's process, Chrome's performance.memory), or null: a climb's growth by tier. */
  function heapMB() {
    const used = (globalThis as any).process?.memoryUsage?.().heapUsed ?? (performance as any).memory?.usedJSHeapSize;
    return typeof used === 'number' ? Math.round(used / 2 ** 20) : null;
  }
  /** The tier being tallied ends: 'cleared', 'died' or 'over'. */
  function tierEnded(outcome: string) {
    const t = h.tiers[h.tiers.length - 1];
    const world = game.world;
    if (!t || t.outcome || world !== tierWorld) return;
    // The tier's time stops as its boss falls (Game.won, HOR-965), not as she walks into his portal.
    Object.assign(t, { end: Math.round(game.won?.at ?? world.time), levelOut: game.level, kills: world.kills - t.killsIn, outcome, ...(t.immunityIn && { immunity: immunitySince(t.immunityIn) }) });
    delete t.killsIn;
    delete t.immunityIn;
  }
  /** How near a monster stands for her to be fighting rather than walking or waiting (paceTier): about half the screen's height. */
  const PACE_NEAR = 360;
  /**
   * Where a tier's time goes (HOR-3525), once a world second, in `pace`: the second each wave began (`waves`), the
   * ninth was done (`doneAt`) and the act boss came (`bossAt`), from the tier's start; and of the horde before him,
   * the seconds the field stood at its waveField (`full`: the waves held back, she kills slower than they come), the
   * seconds none stood within PACE_NEAR of her (`empty`: walking to the next or waiting on a wave), the ninth's mop-up
   * (`trash`) and its wait on elites once its trash had fallen (`elites`), and what stood on average (`standing`).
   * Her damage by phase (`dealt`, `raw`: before the monsters' life capped it) comes from the probe (onDealt). Each
   * wave's own seconds in `byWave` (HOR-8136): in all, `full`, `farFull` and `empty`. The act boss's life as he came
   * (`bossLife`). The deepest the waves' field stood open to (`fieldMost`, the Director's fieldCap: it grows with the hero's
   * kill pace, HOR-8337) and the most that stood at once (`standingMost`).
   */
  function paceTier() {
    const world = game.world;
    const t = h.tiers[h.tiers.length - 1];
    if (!t || t.outcome || world !== tierWorld) return null;
    const pace = (t.pace ??= { waves: [], doneAt: null, bossAt: null, hordeKills: null, seconds: 0, full: 0, empty: 0, trash: 0, elites: 0, standing: 0, dealt: [0, 0], raw: [0, 0] });
    const now = Math.round(world.time - t.start);
    const waves = WAVES && game.director?.waves;
    if (waves) {
      while (pace.waves.length <= Math.min(waves.wave, 8)) pace.waves.push(now);
      if (waves.done && pace.doneAt === null) pace.doneAt = now;
    }
    if (pace.bossAt === null && world.actBoss && !world.actBoss.dead) {
      pace.bossAt = now;
      pace.hordeKills = world.kills - t.killsIn;
      // HOR-8136: his life as he came, beside the horde's (its `dealt` over `hordeKills` is a monster's mean).
      pace.bossLife = Math.round(world.actBoss.maxLife);
    }
    if (pace.bossAt !== null) return pace;
    pace.seconds++;
    const p = world.player;
    let alive = 0;
    let near = false;
    for (const e of world.enemies) {
      if (e.dead || e.rank === 'breakable' || e.thief || e.retiring) continue;
      alive++;
      if (!near && M.hypot(e.x - p.x, e.y - p.y) <= PACE_NEAR) near = true;
    }
    pace.standing += alive;
    pace.standingMost = Math.max(pace.standingMost ?? 0, alive);
    if (!near) pace.empty++;
    if (waves && !waves.done) {
      const own = world.enemies.filter((e: any) => e.ofWave && !e.retiring);
      // The field's cap as the Director has it (HOR-8337: the hero's pace grows it); a build from before it, waveField's.
      const cap = game.director.fieldCap?.(world) ?? WAVES.waveField(waves.wave);
      pace.fieldMost = Math.max(pace.fieldMost ?? 0, cap);
      const full = alive >= cap;
      if (waves.wave < 8 || waves.sent < waves.size + waves.carry) {
        if (full) pace.full++;
      } else if (game.director.elites > 0 && WAVES.trashWeight(own) <= waves.size * WAVES.WAVE_LEFT) pace.elites++;
      else pace.trash++;
      // HOR-8136: each wave's seconds; of them, the field at its cap (`full`: its batches held till she kills), at its
      // cap with none near her (`farFull`), and with none near her (`empty`). A wave's seconds past WAVE_SECONDS are
      // her kills' (the cap holding its batches back), the rest its own pace's.
      const w = ((pace.byWave ??= [])[waves.wave] ??= { seconds: 0, full: 0, farFull: 0, empty: 0 });
      w.seconds++;
      if (full) w.full++;
      if (full && !near) w.farFull++;
      if (!near) w.empty++;
    }
    return pace;
  }
  // ---- end Terror tiers ----

  async function run() {
    SKILLS = await import(/* @vite-ignore */ '/src/game/skills.ts' as string)
      .then((m) => m.SKILLS)
      // A built site has no /src: the build's plan reads no evolutions then.
      .catch(() => ({}));
    if (equip) GEAR = await import(/* @vite-ignore */ '/tools/harness/gear.ts' as string);
    PORTAL = await import(/* @vite-ignore */ '/src/game/actPortal.ts' as string).catch(() => null);
    XP = await import(/* @vite-ignore */ '/src/game/experience.ts' as string).catch(() => null);
    WAVES = await import(/* @vite-ignore */ '/src/game/terrorWaves.ts' as string).catch(() => null);
    // Each chest she opens (Game.ts openChest, HOR-394): when, at what level, an act boss's or not, and its haul.
    const openChest = typeof game.openChest === 'function' ? game.openChest.bind(game) : null;
    if (openChest) {
      game.openChest = () => {
        const world = game.world;
        const actBoss = !!game.pendingChests?.[0];
        const toast = game.hud.chestToast;
        let lines: any[] = [];
        game.hud.chestToast = (l: any[], ...rest: any[]) => {
          lines = l ?? [];
          return toast.call(game.hud, l, ...rest);
        };
        try {
          openChest();
        } finally {
          game.hud.chestToast = toast;
        }
        h.chests.push({ t: Math.round(world.time), act: runAct(world) + 1, level: game.level, actBoss, lines: lines.map((l: any) => l.text) });
      };
    }
    // In play, or on the run's first card (HOR-420), which the loop below takes.
    while (game.state !== 'playing' && game.state !== 'levelUp') await sleep(100);
    // A career (HOR-2215): its runs count for Cain's quests (?counts, job.ts), from this first one; the hand plays the camp.
    if (career || campPlan?.mods || opts.mods) while (!w.__hand) await sleep(50);
    spendMods();
    if (!h.realTime) game.app.ticker.stop();
    lastLife = game.world.player.life;
    // A tier run's minutes count from its start: the hero comes in with Hell's world time on her clock.
    const timeFrom = terror || opts.fromStart ? game.world.time : 0;
    // The act last in play: what --to-act tests while travelling, as world.act turns to the next act mid-travel.
    let played: number = game.world.act;
    let sampleAt = 0;
    let levelUps = 0;
    // Real time: her steering for the frame, ahead of the game's own update on the ticker.
    const onFrame = () => {
      if (!h.realTime || game.state !== 'playing' || !game.world || loading()) return;
      const dt = Math.min(0.1, game.app.ticker.deltaMS / 1000);
      assignPoints();
      if (endPortal()) return;
      if (still(afkFrom, runAct(game.world))) stepUp();
      else {
        steer(dt);
        drink();
      }
      lifeTaken();
      watchLife();
      tallyMissiles();
      watchBoss();
      watchField();
      if (equip && game.state === 'playing') gearUp();
      if (game.world.time - sampleAt >= 1) {
        sampleAt = game.world.time;
        sample();
      }
      trace();
    };
    game.app.ticker.add(onFrame, null, 50);
    // Stepped, the world moves only by the driver's own steps (HOR-513): the ticker that runs between acts went on
    // updating it for the real-time frames after the act came in, until the loop below stopped it, unsteered and by
    // the frame's real length.
    const update = game.update;
    let stepping = false;
    game.update = function (this: unknown, dt: number) {
      if (h.realTime || stepping) return update.call(this, dt);
    };
    while (true) {
      const state = game.state;
      const world = game.world;
      if (state === 'playing') watchAttempt();
      // A career's run is over: the camp, and on (HOR-2215).
      if (state === 'dead' && career) {
        if (await careerOn()) continue;
        break;
      }
      // Past Baal, on into the next difficulty, as often as asked (HOR-375).
      if (state === 'dead' && continued < continueRun && game.afterBaal?.next) {
        continued++;
        game.afterBaal.continue();
        await sleep(50);
        continue;
      }
      // Past Baal as the saved hero (HOR-465): the run ended, and the menu's start of the next difficulty is hers.
      if (state === 'dead' && started < savedStarts && game.afterBaal?.next) {
        started++;
        const next = game.afterBaal.next;
        game.afterBaal.end();
        void game.startRun(game.kit, next);
        await sleep(50);
        continue;
      }
      // A Terror tier ended (HOR-836): its boss fell and she took its blue portal, the game's way held (endPortal;
      // Game.tierVictory left tierDone), or she died. The climb takes an offer of the tier it opened.
      if (state === 'dead' && terror) {
        const cleared = !!game.tierDone && world.player.life > 0;
        tierEnded(cleared ? 'cleared' : 'died');
        if (cleared && terror.climb) {
          const pick = h.tiers.filter((t: any) => t.outcome === 'cleared').length % 3;
          // The portal's own way is held (Game.holdExitWay): her offer below is the one start. Without D2's front end (a
          // ?terror= test tier) the game starts a tier itself (Game.backToTerror, nextTier), which the climb's start would lose as a
          // death (terror.ts beginTier: the tier open a step down, 22 Oct: she never got past tier 1). With it, the
          // campfire's TERROR panel loads as the start's loading screen does, and in Node it lands after it, over it:
          // the door never opened and every climb that cleared a tier stood in 'loading' until it was called stuck
          // (24 Oct, the push's tier-clearers in every gate since).
          game.tierDone = null;
          // The camp by the waypoint NEXT TIER leads back to (HOR-2215).
          if (campPlan) camp(campPlan, h.camps);
          void game.startTerror(game.kit, pick);
          await sleep(50);
          continue;
        }
      }
      if (state === 'dead') break;
      // Into the cow portal as soon as it's open.
      if (cow && state === 'playing' && game.cowPortal && world.time - game.cowPortal.at >= 1) {
        void game.travel('farm');
        await sleep(50);
        continue;
      }
      if (career ? attempt && careerSeconds + world.time - attempt.start > career.minutes * 60 : world.time - timeFrom > maxMinutes * 60) {
        if (career) attemptEnded('over');
        h.end = { reason: 'time limit' };
        break;
      }
      if (state === 'levelUp') {
        // In real time the screen draws as a player's would while the cards are taken.
        if (h.realTime && !game.app.ticker.started) game.app.ticker.start();
        // A screen that won't take the keys would hold the run for ever.
        if (++levelUps > 5000) throw new Error('stuck on the level-up screen');
        levelUp();
        spendMods();
        await sleep(5);
        continue;
      }
      if (state === 'select' || state === 'town') {
        h.end = { reason: 'run over' };
        break;
      }
      // Stopped from outside (the replay check's smith, tools/replay/onlinePlay.ts): she stands where she is.
      if (h.stop) {
        h.end = { reason: 'stopped' };
        break;
      }
      if (state === 'playing') played = world.act;
      if (terror && state === 'playing') {
        watchTier();
        const t = h.tiers[h.tiers.length - 1];
        if (terror.tierMinutes && t && !t.outcome && world.time - t.start > terror.tierMinutes * 60) {
          h.end = { reason: 'tier limit' };
          break;
        }
      }
      if (leaving(state, played, toAct, game.travelling)) {
        h.end = { reason: 'act limit' };
        break;
      }
      if (state !== 'playing') {
        // Travel between acts (or a loading screen): real time passes, with the ticker on.
        if (!game.app.ticker.started) game.app.ticker.start();
        await sleep(200);
        h.waits++;
        continue;
      }
      if (h.realTime) {
        if (!game.app.ticker.started) game.app.ticker.start();
        await sleep(20);
        continue;
      }
      if (game.app.ticker.started) game.app.ticker.stop();
      if (loading()) {
        await sleep(30);
        h.waits++;
        continue;
      }
      // Half a second of ticks at a time, at the game's own tick (src/game/config.ts TICK, HOR-1649: a page's driver
      // can't import it, so tests/headlessHarness.test.ts holds the two together).
      for (let i = 0; i < 15 && game.state === 'playing'; i++) {
        // Through a portal at a level's end, a press between ticks: the act travels or the run ends, no tick plays.
        if (endPortal()) break;
        if (still(afkFrom, runAct(game.world))) stepUp();
        else {
          steer(1 / 30);
          drink();
        }
        lifeTaken();
        const before = healBefore();
        stepping = true;
        try {
          game.update(1 / 30);
        } finally {
          stepping = false;
        }
        tallyHeals(before);
        watchLife();
        assignPoints();
        tallyMissiles();
        watchBoss();
        watchField();
        if (quests) watchSearch();
        h.steps++;
        if (equip && game.state === 'playing') gearUp();
        if (game.world.time - sampleAt >= 1) {
          sampleAt = game.world.time;
          sample();
        }
        trace();
      }
      await sleep(0);
    }
    game.app.ticker.remove(onFrame);
    game.update = update;
    if (career) h.career.search = search;
    const world = game.world;
    sample();
    if (terror) tierEnded(world.player.life <= 0 ? 'died' : 'over');
    // The Siege (HOR-8155): how its run ended. The bot takes the blue portal only past ?siegeacts, so a run that ended
    // alive before the time limit ended at the gate's fall.
    if (siegeSeen) {
      const run = siegeSeen.run;
      // Her life, not the game's state: the gate's fall and the blue portal leave it 'dead' too, for the end screen
      // (Game.ts siegeExit, the blue one's way held by endPortal), and counted every gate's fall as a death (HOR-8245's measure).
      const died = world.player.life <= 0;
      h.siege = {
        infernal: run.infernal,
        // Its clock stopped at an act boss's fall while his portals waited (HOR-8616, siege.ts `held`).
        played: +((run.held ?? siegeSeen.time) - run.began).toFixed(1),
        tier: siegeSeen.tier,
        deepest: run.deepest,
        acts: run.acts,
        jumps: run.jumps,
        fieldFull: Math.round(siegeSeen.fieldFull),
        ended: died ? 'died' : h.end?.reason === 'time limit' ? 'time limit' : run.acts >= SIEGE_ACTS ? 'blue portal' : 'gate fell',
        runLevel: run.boons?.level ?? 0,
        held: run.boons?.held ?? {},
        picks: run.boons?.picks ?? [],
        actsAt: siegeSeen.acts,
        doors: h.doors,
      };
    }
    h.end = {
      ...(h.end ?? {}),
      // Baal's portal ends the run as a death does (Game.ts victory), with her alive.
      reason:
        h.end?.reason ??
        (world.player.life <= 0 ? 'died' : (world.act === 4 || world.terror) && world.actBoss?.dead ? 'victory' : 'run over'),
      // Stopped at --to-act, the act it left, though world.act may have turned to the next one already.
      act: (h.end?.reason === 'act limit' ? played : runAct(world)) + 1,
      // A won run's time is as its last boss fell (Game.won, HOR-965), as its best time is, not as she took his portal.
      time: +(game.won?.at ?? world.time).toFixed(1),
      level: game.level,
      boss: world.actBoss && !world.actBoss.dead ? world.actBoss.name : world.cowKing && !world.cowKing.dead ? world.cowKing.name : null,
      kills: world.kills,
      // A Terror run's tier as it ended, and the tiers it cleared (HOR-836).
      ...(terror && { tier: world.terror?.tier ?? null, cleared: h.tiers.filter((t: any) => t.outcome === 'cleared').length }),
      // The run's gold, as the run's end banks it (Game.ts bank): what a run is worth at Charsi's, with what was banked
      // as the page was hidden (runSave.ts RunGold, HOR-322).
      gold: game.purse ? game.purse.found(world) : Math.floor(world.gold),
      build: buildLine(),
      // When every slot first held a skill or passive at its max (Game.ts notePacing, HOR-394), world time, or null.
      buildFullAt: game.buildFullAt ?? null,
    };
    if (!hold) game.app.ticker.start();
  }
  run()
    .catch((e) => (h.error = String(e?.stack ?? e)))
    .finally(() => (h.done = true));
}
