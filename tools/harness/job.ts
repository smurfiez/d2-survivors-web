/**
 * One balance run of the matrix (matrix.ts), whichever engine plays it (HOR-515): headless Chrome (matrix.ts --browser)
 * or the game stepped in Node (headless/worker.ts, the default). Both open the game at the same URL, then hand it to
 * `playJob` here, which restores a checkpoint, starts the driver, waits for the run's end and reads its record off
 * `window` the same way, so the two engines write the same record.
 */
import { setTimeout as delay } from 'node:timers/promises';
import { BUILDS, isCaster, KEEP } from './builds.ts';
import { cainMarks, damageTreeOf, NO_DAMAGE_ATTRIBUTE, type CainSpec } from './cain.ts';
import { restoreInPage, takeFirstCard, writeCareerSave, writeCheckpoints, writeTerrorHero, type CheckpointFile, type SourceStamp, type TerrorHero } from './checkpoints.ts';
import type { CampPlan, DriverOptions, ModPlan } from './driver.ts';
import type { RunRecord } from './summary.ts';

export interface Job {
  id: string;
  cls: string;
  build: string;
  mode: 'kite' | 'god';
  difficulty: string;
  run: number;
  /** The build its checkpoints are kept under: an --equip run's are its own (worn gear and all). */
  saveAs: string;
  /** Its own hireling (matrix.ts --merc rotate, HOR-1686): the type this class's run plays with, over Settings.merc. */
  merc?: string;
  /** The checkpoint it starts from (--from-act), or none for a full run. */
  from?: { file: string; data: CheckpointFile; notes: string[] };
  /** A Terror tier run's (--terror, HOR-836): the act it plays (1-5), and the hero who killed Hell's Baal it starts as. */
  terrorAct?: number;
  hero?: { file: string; data: CheckpointFile; notes: string[] } | null;
  /** A start from a career's save (--from-save, HOR-2215): the save it starts as, or null when there's none. */
  saved?: { file: string; data: CheckpointFile; notes: string[] } | null;
  /** A career's camp (--career, HOR-2215, and a climb from its save): the mercenary this run hires. */
  camp?: CampPlan;
  /** Skill modifiers for a kept hero's run with no camp (HOR-2581, DriverOptions.mods). */
  mods?: ModPlan;
}

/** What every run of a matrix shares: its options, as matrix.ts reads them. */
export interface Settings {
  minutes: number;
  toAct?: number;
  /** Real minutes a run may take before it's given up as stuck. */
  timeout: number;
  cow: boolean;
  continueRun: number;
  /** --saved N (HOR-530): past Baal N times as HOR-465's saved hero. */
  savedStarts: number;
  /**
   * `minutes` from the run's start, not world time 0 (the driver's `fromStart`), where the page starts the run itself: an
   * online run's Terror tier, Hell or CONTINUE comes in with her clock run on (tools/replay/onlinePlay.ts, HOR-7457).
   */
  fromStart?: boolean;
  equip: boolean;
  /** --gear-resists (HOR-2215): with equip, resistances weighed by the life they're worth on the difficulty (gear.ts ResistContext). */
  gearResists?: boolean;
  afkFrom: number;
  /**
   * Plays on the game's own ticker, a tick of world time for every tick of the page's clock (DriverOptions.realTime):
   * an online run (tools/replay/onlinePlay.ts, HOR-7090), whose server holds its game time to its own clock.
   */
  realTime?: boolean;
  bare: boolean;
  carryKit: string;
  replay: string;
  seed: number | null;
  trace: number;
  traceDetail: [number, number] | null;
  pinMath: boolean;
  /** ?mana (HOR-570): overdrive mana on; and ?manakit, the harness's build for tuning it ('' none, fcr or stacked). */
  mana?: boolean;
  manaKit?: string;
  /** Overdrive's scales for tuning (?manacost, ?manaregen, ?manathrottle); unset, the game's own. */
  manaScales?: { cost?: number; regen?: number; throttle?: number };
  /** ?power (HOR-993): monsters take this many times the damage, a faster-killing player; unset, 1. */
  power?: number;
  /** ?autosell (HOR-1265): Options' AUTO SELL on, 'magic', 'rare' or 'both'; unset, off as a player's is at first. */
  autoSell?: string;
  /** ?mf (HOR-993): Magic Find added to the hero's for the drops; unset, none. */
  mf?: number;
  /**
   * --thief chase (HOR-2552): each run has a treasure thief for sure, a minute into the act it starts in (?thief=60),
   * and the bot chases him (driver.ts chaseThief), so its deaths beside the same heroes' without one measure the risk.
   */
  thief?: 'chase';
  /**
   * --pick farm|cow (siege-pay.ts, HOR-8155, HOR-8322): The Siege's red portals as a farming player takes them, or the
   * Moo Moo Farm's whenever one is offered (driver.ts siegePick).
   */
  siegePick?: 'farm' | 'cow';
  /** --viewport WxH (HOR-3421): the page's size in CSS pixels, a small laptop's or an ultrawide's; unset, 1280×720. Node only. */
  viewport?: [number, number];
  /**
   * --ranks (HOR-980): Charsi's ranks on the save before a checkpoint is restored, whole (Save.ranks) and past the
   * maximum (Save.extraRanks), so a run from an act start plays as a hero who bought them; unset, the save's own. Its
   * Resurrect, Reroll, Skip and Banish ranks (HOR-1318) are a run's that began with them: the restored hero's revives,
   * and the level-up allowance on top of what the checkpoint left.
   */
  ranks?: { whole: Record<string, number>; extra: Record<string, number> };
  /**
   * --cain full|normal|nightmare|hell (HOR-1638): the class's Cain record, every gift of that set's quests used
   * (cain.ts cainMarks), written into the save once the run's hero stands (a fresh run's, a restored one's, a tier's) and
   * given to her as a gift used then is (Game.regift); every hero made after takes it from the save (Game.makePlayer).
   * Such a run saves no checkpoints and no Hell's Baal hero: the arms that start from them start as a hero with none.
   */
  cain?: CainSpec;
  /**
   * --terror N (HOR-836): each run a Terror tier N run as the hero who killed Hell's Baal (the continued arm's,
   * checkpoints.ts TerrorHero), with these affixes; `climb` goes on from tier to tier until she dies.
   */
  terror?: { tier: number; affixes: string[]; climb: boolean; cow?: boolean };
  /**
   * --merc rogue (HOR-1680): each run with that hireling fighting for the class (?merc=rogue; desert:jab,holyFreeze with
   * his picks, HOR-1683). Such a run keeps no checkpoints and no Terror hero, so the arms that start from them always
   * start from a run without one.
   */
  merc?: string;
  /** --merc-ranks N (HOR-2544): Charsi's three wares for the hireling at N ranks (?mercranks=N), past 5 as ranks past it. */
  mercRanks?: number;
  /** --merc-gear endgame (HOR-2609): the hireling dressed in mercKit.ts's uniques (?mercgear=endgame). */
  mercGear?: 'endgame';
  /**
   * --career (HOR-2215, career.ts): each run a career, one kept hero from Normal's Act I to Hell's Baal through the
   * camp (driver.ts DriverOptions.career): at most `minutes` world minutes in all and `deaths` deaths on one difficulty.
   * Its saves as Hell first starts and as Hell's Baal fell go beside the checkpoints (checkpoints.ts writeCareerSave).
   */
  career?: { minutes: number; deaths: number };
  /**
   * --from-save hell|terror (HOR-2215): each run starts as a career's hero, its whole save (the job's `saved`), by the
   * waypoint's own start: Hell's Act I as Nightmare's Baal kept her, or the Terror tiers' first offer as Hell's Baal did.
   * With `climb`, NEXT TIER after each clear, the camp between, until she dies.
   */
  fromSave?: { point: 'hell' | 'terror' | 'craft' | 'siege'; infernal?: boolean; climb: boolean; craftLeave?: number; craftStep?: number };
  /**
   * --gear-kit own|poor|typical|best (HOR-2215, the gear axis): with --from-save, what she wears is that kit
   * (harnessHand.ts wearKit; own keeps hers), and the run never swaps it for what she finds.
   */
  gearKit?: 'own' | 'poor' | 'typical' | 'best';
  /**
   * The Resurrects she starts with (HOR-4942, the depth test: depth.ts), over the save's: each death a revive takes over
   * is counted (the probe's deaths) and the run goes on, so a run reads how often she'd die, not only whether. Unset,
   * Charsi's.
   */
  revives?: number;
  /**
   * The depth test's melee play (HOR-5084): a build that fights inside the pack (builds.ts BuildDef.wade) wades in while
   * its life holds (driver.ts DriverOptions.wade). Unset, every melee build keeps to the tip of its weapon.
   */
  wade?: boolean;
  /**
   * The DPS test's standing melee (HOR-4942, live-heroes.ts --god --step): a melee build standing still (afkFrom) steps
   * to the nearest monster while none is within its weapon's reach (driver.ts DriverOptions.stepIn). Casters and bows
   * stand.
   */
  stepIn?: boolean;
  /** Where a full run's act-start checkpoints go (none when empty), and the source they're stamped with. */
  saveTo: string;
  stamp: SourceStamp;
}

/** What playJob needs of the engine: the page's script, and the driver started in it. */
export interface Page {
  evaluate(expression: string): Promise<any>;
  driver(options: DriverOptions): Promise<void>;
  /** Waits `ms` of the page's time (the real clock in Chrome, the virtual one in Node). */
  sleep(ms: number): Promise<void>;
}

const MELEE = new Set(['barbarian', 'paladin']);

/** A Terror tier she neither clears nor dies in within this many world minutes ends the run (driver.ts: 'tier limit'). */
const TIER_MINUTES = 15;

/** The run's seed: run i of `--seed N` plays from N + i - 1. */
export const seedOf = (job: Job, s: Settings) => (s.seed === null ? null : s.seed + job.run - 1);

/** A Nightmare or Hell run starts as a class that finished the difficulty below (carryOver.ts), unless --bare. */
const carries = (job: Job, s: Settings) => job.difficulty !== 'normal' && !s.bare && !s.terror;

/** The page's URL past its origin: the class, difficulty and the ?flags the run plays with. */
export function pageQuery(job: Job, s: Settings) {
  // A tier run starts once the game is up (startTier): it opens on a plain Normal run of the class.
  if (s.terror) return `?${new URLSearchParams({ class: job.cls })}&probe&checkpoints${job.mode === 'god' ? '&god' : ''}${lootQuery(s)}${mercQuery(job, s)}`;
  const query = new URLSearchParams({ class: job.cls });
  if (job.difficulty !== 'normal') query.set('difficulty', job.difficulty);
  const carry = carries(job, s);
  return `?${query}&probe&checkpoints${s.career || s.fromSave ? '&counts' : ''}${s.cow ? '&cow' : ''}${job.mode === 'god' ? '&god' : ''}${carry ? `&carry${s.carryKit ? `=${s.carryKit}` : ''}` : ''}${s.replay && job.difficulty === 'normal' ? `&replay${s.replay === 'modest' ? '=modest' : ''}` : ''}${s.mana ? '&mana' : ''}${s.manaKit ? `&manakit=${s.manaKit}` : ''}${s.mana && s.manaScales ? manaScaleQuery(s.manaScales) : ''}${lootQuery(s)}${mercQuery(job, s)}`;
}

/**
 * ?merc=rogue (HOR-1680), when the runs play with a hireling, and ?mercpicks=jab,holyFreeze with his picks (HOR-1683):
 * the job's own where the types rotate over the classes (HOR-1686). ?mercranks=N with Charsi's wares for him (HOR-2544).
 */
function mercQuery(job: Job, s: Settings) {
  const merc = job.merc ?? s.merc;
  if (!merc) return '';
  const [type, picks] = merc.split(':');
  return `&merc=${type}${picks ? `&mercpicks=${picks}` : ''}${s.mercRanks ? `&mercranks=${s.mercRanks}` : ''}${s.mercGear ? `&mercgear=${s.mercGear}` : ''}`;
}

/** The loot measure's ?power and ?mf (HOR-993), when set. */
const lootQuery = (s: Settings) => (s.power && s.power !== 1 ? `&power=${s.power}` : '') + (s.mf ? `&mf=${s.mf}` : '') + (s.autoSell ? `&autosell=${s.autoSell}` : '') + (s.thief ? `&thief=${THIEF_AT}` : '');

/** --thief chase's thief comes this many seconds into the act each run starts in (HOR-2552). */
const THIEF_AT = 60;

const manaScaleQuery = (m: NonNullable<Settings['manaScales']>) => (m.cost ? `&manacost=${m.cost}` : '') + (m.regen ? `&manaregen=${m.regen}` : '') + (m.throttle ? `&manathrottle=${m.throttle}` : '');

/** The record a run starts as, before it's played. */
export function startRecord(job: Job, s: Settings): RunRecord {
  return { id: job.id, cls: job.cls, build: job.build, mode: job.mode, difficulty: job.difficulty, run: job.run, minutes: s.minutes, realSeconds: 0, error: null, end: null, probe: null, fromAct: 1, toAct: s.toAct, ...(s.equip && { equip: s.equip }), ...(s.afkFrom && { afk: s.afkFrom }), ...(s.mana && { mana: true }), ...(s.manaKit && { manaKit: s.manaKit }), ...(s.mana && s.manaScales && { manaScales: s.manaScales }), ...(s.power && s.power !== 1 && { power: s.power }), ...(s.mf && { mf: s.mf }), ...(s.autoSell && { autoSell: s.autoSell }), ...(s.thief && { thief: s.thief }), ...(s.ranks && { ranks: s.ranks }), ...(s.cain && { cain: s.cain }), ...((job.merc ?? s.merc) && { merc: job.merc ?? s.merc }), ...(s.mercRanks && { mercRanks: s.mercRanks }), ...(s.mercGear && { mercGear: s.mercGear }) };
}

/** A run's real-time cap, as times its --timeout: past it a run that still moves is given up (playJob, matrix.ts). */
export const STUCK_CAP = 4;

/** What a run that moves changes: the world's clock, the game's state, and the tiers, camps, career runs and picks. */
const PROGRESS = `(() => { const g = window.game, h = window.__harness; return [Math.floor(g?.world?.time ?? -1), g?.state, h.tiers?.length ?? 0, h.camps?.length ?? 0, h.career?.attempts?.length ?? 0, h.picks?.length ?? 0].join(' '); })()`;

/** Plays `job` on a page that has the game loading, filling `record` in. Throws on a run that never starts or sticks. */
export async function playJob(page: Page, job: Job, s: Settings, record: RunRecord, started: number) {
  const seed = seedOf(job, s);
  if (seed !== null) record.seed = seed;
  // On a Node worker the page's sleeps run on its virtual clock, while its boot can wait on a module Vite transforms in
  // real time: 600 sleeps once raced past before the game stood, and the run errored at 0 real seconds (HOR-2673). So
  // each sleep has a real pause beside it, and a run is called stuck only after a real minute too, as startSaved's is.
  for (let i = 0, since = Date.now(); ; i++) {
    // In play, or on its first card, which a run opens with (HOR-420): the driver takes it.
    if (await page.evaluate(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`).catch(() => false)) break;
    if (i > 600 && Date.now() - since > 60_000) throw new Error('the run never started');
    await page.sleep(250);
    await delay(5);
  }
  if (job.from) {
    // --ranks (HOR-980): Charsi's ranks on the save, which the restore's new hero takes as a run's does (Game.ts reset,
    // meta.ts applyPowerUps), as CONTINUE gives a player the ranks bought since.
    if (s.ranks) {
      const { whole, extra } = s.ranks;
      await page.evaluate(`(() => { const s = window.game.save; s.ranks = { ...s.ranks, ...${JSON.stringify(whole)} }; s.extraRanks = { ...s.extraRanks, ...${JSON.stringify(extra)} }; })()`);
    }
    // The run starts over at the checkpoint's act, held there for the driver.
    const restored = await restoreInPage((e) => page.evaluate(e), job.from.data.checkpoint);
    // HOR-1318: a returning player's run began with her Resurrects and allowance, where a restore keeps the
    // checkpoint's: a hero who reached its act alive has every Resurrect (a death without one ends the run), and Charsi's
    // rerolls, skips and banishes on top of what she'd left (meta.ts applyRunPowerUps gives them as a run starts).
    if (s.ranks) {
      const n = (id: string) => Math.max(0, Math.floor(s.ranks!.whole[id] ?? 0));
      await page.evaluate(
        `(() => { const g = window.game; const p = g.world.player; p.revives = Math.max(p.revives, ${n('resurrect')}); g.build.rerolls += ${n('rerolls')}; g.build.skips += ${n('skips')}; g.build.banishes += ${n('banishes')}; })()`,
      );
    }
    record.fromAct = restored.act;
    record.restore = { file: job.from.file, commit: job.from.data.meta.commit, notes: job.from.notes, diff: restored.diff, left: restored.left };
  }
  if (s.terror) record.terror = await startTier(page, job, s.terror);
  // From a career's save (HOR-2215): her save whole, then the waypoint's own start; she stands still from its first act.
  let afkFrom = s.afkFrom;
  if (s.fromSave) {
    const { worn, ...from } = await startSaved(page, job, s.fromSave.point, s.gearKit, s.fromSave.craftLeave, s.fromSave.craftStep, s.fromSave.infernal);
    record.fromSave = from;
    if (s.gearKit) record.gearKit = { kit: s.gearKit, worn };
    if (s.afkFrom) afkFrom = record.afk = record.fromSave.act;
  }
  // The depth test's Resurrects (HOR-4942): the run's hero has them from her start, over Charsi's.
  if (s.revives !== undefined) record.revives = await page.evaluate(`(() => { const p = window.game.world.player; p.revives = Math.max(p.revives, ${Math.max(0, Math.floor(s.revives))}); return p.revives; })()`);
  // Cain's quests' clocks (HOR-1638): each act boss's fight and the Ancients', for the windows the rates set.
  await page.evaluate(`(${watchQuestTimes.toString()})()`);
  if (s.cain) record.cainMarks = await giveCain(page, job, s.cain);
  const build = BUILDS[job.cls].find((b) => b.id === job.build)!;
  // A melee class, or a melee build of another (the Martial Arts Assassin), fights at the horde's edge, at the tip of
  // its weapon (builds.ts KEEP).
  const melee = MELEE.has(job.cls) || !!build.melee;
  const keep = melee ? KEEP.melee : KEEP.ranged;
  // A spell build of a melee class (the Hammerdin) fights at its edge but passes its in-reach skills by.
  const plan = { ...build, ranged: !melee || !!build.caster };
  const { minutes, toAct, equip, cow, continueRun, savedStarts } = s;
  const climb = s.terror?.climb || s.fromSave?.climb;
  const options: DriverOptions = {
    maxMinutes: minutes,
    keep,
    plan,
    toAct,
    hold: true,
    // A fixed kit (--gear-kit) is what's measured: she never swaps it.
    ...(equip && !s.gearKit && { equip, caster: isCaster(job.cls, build), ...(s.gearResists && { resists: true }), ...(build.weapon && { weapon: build.weapon }) }),
    ...(cow && { cow }),
    ...(continueRun && { continueRun }),
    ...(savedStarts && { savedStarts }),
    ...(afkFrom && { afkFrom }),
    ...(s.realTime && { realTime: true }),
    ...((s.terror || s.fromSave?.point === 'terror') && { terror: { climb: !!climb, tierMinutes: TIER_MINUTES } }),
    ...(s.career && job.camp && { career: { ...s.career, camp: job.camp } }),
    ...(s.fromSave && { quests: true, fromStart: true, ...(climb && job.camp && { camp: job.camp }), ...(job.mods && { mods: job.mods }) }),
    ...(s.fromStart && { fromStart: true }),
    ...(s.thief && { chaseThief: true }),
    ...(s.siegePick && { siegePick: s.siegePick }),
    ...(s.wade && build.wade && { wade: true }),
    ...(s.stepIn && melee && !build.caster && { stepIn: KEEP.melee }),
  };
  await page.driver(options);
  // Stuck is a run that stops moving, not a slow machine (22 Oct: long Terror climbs on a busy PC passed the push's 60
  // real minutes while still climbing): its world clock, state, tiers, camps, career runs and picks standing still for
  // `timeout` real minutes. Past STUCK_CAP times that it's given up all the same.
  let mark = '';
  let moved = Date.now();
  while (true) {
    await page.sleep(2000);
    if (await page.evaluate('window.__harness.done')) break;
    const now: string = await page.evaluate(PROGRESS);
    if (now !== mark) [mark, moved] = [now, Date.now()];
    if (Date.now() - moved > s.timeout * 60_000) throw new Error(`stuck: nothing moved for ${s.timeout} real minutes (${now})`);
    if (Date.now() - started > STUCK_CAP * s.timeout * 60_000) throw new Error(`stuck: no end after ${STUCK_CAP * s.timeout} real minutes`);
  }
  const h = await page.evaluate(`(() => { const h = window.__harness; return { error: h.error, end: h.end, tiers: h.tiers, career: h.career, camps: h.camps, picks: h.picks, minutes: h.minutes, xpActs: h.xpActs, drinks: h.drinks, missiles: h.missiles, recent: h.recent, gear: h.gear, equips: h.equips, dropped: h.dropped, fetched: h.fetched, waited: h.waited, farms: h.farms, thieves: h.thieves, chests: h.chests, slots: h.slots, hits: h.hits, drops: h.drops, uniques: h.uniques, sales: h.sales, loot: h.loot, essences: h.essences, boons: h.boons, siege: h.siege }; })()`);
  // What the run started with past a fresh profile: the carried gear (by name and rarity) and Charsi's ranks.
  if (carries(job, s)) {
    record.carried = await page.evaluate(
      `(() => { const s = window.game.save; const worn = s.equippedByClass[${JSON.stringify(job.cls)}] ?? {}; return { ranks: s.ranks, gear: Object.fromEntries(Object.entries(worn).map(([slot, i]) => [slot, i.rarity + ' ' + i.name])) }; })()`,
    );
  }
  const probe = await page.evaluate(`(() => { const p = window.__probe; return p && { acts: p.acts, deaths: p.deaths, levels: p.levels, life: p.life, census: p.census, immunity: p.immunity }; })()`);
  // A craft run's log (HOR-8111, Game.ts craftNote): its waves, the smiths' coming and the end.
  if (s.fromSave?.point === 'craft') record.craft = await page.evaluate('window.__craftLog ?? null');
  Object.assign(record, { error: h.error, end: h.end, probe, picks: h.picks, perMinute: h.minutes, xpActs: h.xpActs, drops: h.drops, uniques: h.uniques, sales: h.sales, ...(h.loot?.length && { loot: h.loot }), essences: h.essences, drinks: h.drinks, missiles: h.missiles, recent: h.recent, ...(h.farms?.length && { farms: h.farms }), ...(h.thieves?.length && { thieves: h.thieves }), ...((s.terror || s.fromSave?.point === 'terror') && { tiers: h.tiers }), ...(h.camps && { camps: h.camps }), chests: h.chests, slots: h.slots, hits: (h.hits ?? []).filter(Boolean), ...(h.siege && { siege: h.siege, boons: h.boons }) });
  // Cain's quests the run would have completed (HOR-1633): the engine runs report-only here, as no harness run counts.
  record.quests = await page.evaluate('window.game.questsReported ?? []');
  record.questTimes = await page.evaluate('window.__questTimes ?? []');
  if (equip) Object.assign(record, { gear: h.gear, equips: h.equips, dropped: h.dropped, fetched: h.fetched, waited: h.waited });
  if (seed !== null) Object.assign(record, await page.evaluate(`({ steps: window.__harness.steps, screen: { width: window.game.app.screen.width, height: window.game.app.screen.height }${s.trace ? ', trace: window.__seedTrace' : ''} })`));
  if (continueRun || savedStarts) record.continued = await page.evaluate('window.game.world.pastBaal ?? 0');
  // Hell's Baal fell (HOR-836): the hero he kept for the Terror tiers, for the tier arms to start as.
  // How her mercenary fared (HOR-1680): the world time he fell, if he did.
  if (s.merc) record.mercFell = await page.evaluate('window.game.world.merc?.fellAt ?? null');
  if (s.saveTo && !s.cain && !s.merc && continueRun >= 2 && h.end?.reason === 'victory') {
    const hero: TerrorHero | null = await page.evaluate(
      `(() => { const g = window.game, s = g.save, c = g.kit.id; const hero = s.heroes?.[c]?.kept; return hero ? { hero, equipped: s.equippedByClass[c] ?? {}, inventory: s.inventoryByClass[c] ?? [], ranks: s.ranks } : null; })()`,
    );
    if (hero) record.terrorHero = { level: hero.hero.run.level, file: writeTerrorHero(s.saveTo, s.stamp, { cls: job.cls, build: job.saveAs, mode: job.mode, run: job.run }, hero, job.id) };
  }
  // A career's (HOR-2215): its runs and camps, and its saves for the arms that start from them.
  if (h.career) {
    const { saves, ...rest } = h.career;
    const files: Record<string, string> = {};
    record.career = { ...rest, reached: Object.keys(saves) as ('hell' | 'terror')[], saves: files };
    for (const [point, json] of Object.entries(saves as Record<string, string>)) {
      if (s.saveTo) files[point] = writeCareerSave(s.saveTo, s.stamp, { cls: job.cls, build: job.saveAs, mode: job.mode, run: job.run }, point as 'hell' | 'terror', JSON.parse(json), job.id);
    }
  }
  // A full run's act starts, for later runs to start from (a restored run's would be second-hand, a cow visit's or a
  // continued run's aren't a natural run's).
  if (s.saveTo && !s.cain && !s.merc && !s.career && !s.fromSave && !job.from && !cow && !continueRun && !savedStarts && !afkFrom) {
    const saved = await page.evaluate('window.__checkpoints ? window.__checkpoints.saved : []');
    writeCheckpoints(s.saveTo, s.stamp, { cls: job.cls, build: job.saveAs, mode: job.mode, difficulty: job.difficulty, run: job.run }, saved, job.id);
  }
}

/**
 * --cain (HOR-1638): the class's record of `spec`'s quests, every gift used, written into the save, and the gifts given
 * to the hero standing now as a gift used in a run is (Game.regift: off the gifts she had, on the new ones). The Books
 * go to the build's damage tree first (the tree most of her skills are in), the Tomes to AUTO STATS's damage attribute
 * (Game.damageAttribute; the class's own while she deals none). Resolves with the marks written.
 */
async function giveCain(page: Page, job: Job, spec: CainSpec) {
  const now: { trees: number[]; attribute: string | null } = await page.evaluate(
    `(() => { const g = window.game; return { trees: g.build.skills.map((s) => g.kit.skills[s.id].tree), attribute: g.damageAttribute() }; })()`,
  );
  const attribute = (now.attribute ?? NO_DAMAGE_ATTRIBUTE[job.cls]) as Parameters<typeof cainMarks>[2];
  const marks = cainMarks(spec, damageTreeOf(now.trees), attribute);
  await page.evaluate(
    `(() => { const g = window.game, s = g.save, c = g.kit.id;
      g.regift(c, () => { s.cain = { ...s.cain, freed: s.cain?.freed ?? c, quests: { ...s.cain?.quests, [c]: ${JSON.stringify(marks)} } }; }); })()`,
  );
  return marks;
}

/**
 * In the page (HOR-1638): wraps the quest engine's act boss and named monster falls (quests.ts QuestRun's prototype,
 * once a page) to keep the clocks its windowed quests turn on in `window.__questTimes`: each act boss's fight from his
 * coming to his fall, with the hits he landed, whether he weakened and One Tree's damage by source, and the Ancients'
 * from the first awakening to the last falling. Only falls the engine itself would weigh: not by his doom, not on the farm.
 */
function watchQuestTimes() {
  const w = window as any;
  const proto = w.game?.world?.quests && Object.getPrototypeOf(w.game.world.quests);
  if (!proto || proto.__timed) return;
  proto.__timed = true;
  const times: any[] = (w.__questTimes = []);
  const where = (world: any) => ({ act: world.act, difficulty: world.difficulty, tier: world.terror?.tier ?? 0 });
  // One Tree's fight (HOR-2543): the damage he took by the meter's source, each with its tree, and whether the rule
  // before it (every skill held of one tree, at least 4; the Paladin's auras of one tree too) would have held.
  const oneTree = (run: any) => {
    const game = w.game;
    const damage = Object.fromEntries([...(run.bossDamage ?? new Map())].map(([source, amount]: [string, number]) => [source, [run.host.treeOf?.(source) ?? null, Math.round(amount)]]));
    // The skills' trees from the build itself: the quest host's build() counts evolutions alone since HOR-5910, and
    // reading its old skills list threw as each act boss fell, so no tier cleared in the harness.
    const kit = game?.kit;
    const skills: number[] = game.build.skills.map((s: any) => kit.skills[s.id].tree);
    const oneSkillTree = kit && new Set(Object.values(kit.skills).map((s: any) => s.tree)).size === 1;
    const auras: number[] = oneSkillTree ? Object.keys(game.build.passives).filter((id) => game.build.passives[id] > 0 && kit.passives[id]?.tree).map((id) => kit.passives[id].tree) : [];
    const held = skills.length >= 4 && skills.every((t) => t === skills[0]) && auras.every((t) => t === auras[0]);
    return { damage, held };
  };
  const bossSlain = proto.bossSlain;
  proto.bossSlain = function (this: any, world: any) {
    const boss = this.boss;
    if (boss && !boss.ebbing && !world.farm) times.push({ kind: 'boss', ...where(world), seconds: world.time - boss.at, hits: boss.hits, weakened: boss.weakened, oneTree: oneTree(this) });
    return bossSlain.call(this, world);
  };
  const ancients = ['Talic the Defender', 'Madawc the Guardian', 'Korlic the Protector'];
  const slainMonster = proto.slainMonster;
  proto.slainMonster = function (this: any, world: any, e: any, loot: boolean) {
    const result = slainMonster.call(this, world, e, loot);
    if (loot && !world.farm && world.act === 4 && ancients.includes(e.name) && ancients.every((n) => this.slain.has(n))) {
      const awoke = Math.min(...ancients.map((n) => this.arrived.get(n) ?? Infinity));
      const last = Math.max(...ancients.map((n) => this.slain.get(n)));
      if (Number.isFinite(awoke) && !times.some((t) => t.kind === 'ancients' && t.at === awoke)) times.push({ kind: 'ancients', ...where(world), seconds: last - awoke, at: awoke });
    }
    return result;
  };
}

/**
 * A run from a career's save begins (HOR-2215): the page's save becomes hers whole (window.__hand.loadSave, its runs
 * counting for Cain's quests as hers did), then the waypoint's own start: Hell as the hero Nightmare's Baal kept
 * (Game.startRun), or the Terror tiers' first offer as Hell's Baal kept her (Game.startTerror). Resolves once it's in
 * play, with the run act it began in (balanceProbe.ts's numbering) and where the save came from.
 */
async function startSaved(page: Page, job: Job, point: 'hell' | 'terror' | 'craft' | 'siege', kit?: Settings['gearKit'], craftLeave?: number, craftStep?: number, infernal?: boolean) {
  const saved = job.saved;
  if (!saved) throw new Error(`no career save for ${job.cls} ${job.saveAs} ${job.mode} at ${point}: play the career arm first (pacing-check.ts --arms career)`);
  await takeFirstCard((e) => page.evaluate(e));
  // The hand is a dynamic import (Game.ts). On a Node worker's first run its module is transformed then, in real time,
  // while 200 of the page's sleeps raced through on the virtual clock (22 Oct: 4 of the batch's 56 standing runs had
  // no hand). So each sleep has a real pause beside it, and the wait gives up after a real minute. The sleeps stay: the
  // page's boot goes on on its clock meanwhile (its keys: with the clock standing, C opened no character screen).
  for (const since = Date.now(); !(await page.evaluate('!!window.__hand')); await delay(5)) {
    if (Date.now() - since > 60_000) throw new Error('the page has no window.__hand (not a dev build?)');
    await page.sleep(100);
  }
  // Tools of the Trade (HOR-8111) from Charsi's menu as the waypoint's start takes it, the dev build taking its picks
  // itself (Game.ts openCraftPick, `__craftAuto`): the best tier's card, and the leave after `craftLeave` picks.
  const start =
    point === 'hell'
      ? `void g.startRun(g.kit, 'hell')`
      : point === 'craft'
        ? `window.__craftLog = []; window.__craftAuto = ${JSON.stringify(craftLeave !== undefined ? { leave: craftLeave } : {})}; ${craftStep !== undefined ? `window.__craftStep = ${craftStep};` : ''} g.startAt(g.kit, { kind: 'craft' })`
        : point === 'siege'
          ? // The Siege (HOR-8155) from the waypoint's row, as the class's kept hero (Game.startSiege).
            `void g.startSiege(g.kit, ${!!infernal})`
          : 'void g.startTerror(g.kit, 0)';
  // The gear axis's kit (harnessHand.ts wearKit) goes on the save before she starts; own is what she wears.
  const wear = kit && kit !== 'own' ? `window.__hand.wearKit(${JSON.stringify(kit)})` : `Object.fromEntries(Object.entries(g.save.equippedByClass[g.kit.id] ?? {}).map(([slot, i]) => [slot, i.rarity + ' ' + i.name]))`;
  const worn: Record<string, string> = await page.evaluate(`(() => { const g = window.game; window.__hand.counts(true); window.__hand.loadSave(${JSON.stringify(JSON.stringify(saved.data.checkpoint))}); const worn = ${wear}; ${start}; return worn; })()`);
  const ready = point === 'hell' ? `window.game.difficulty === 'hell' && !window.game.world.terror` : point === 'craft' ? '!!window.game.world?.craft' : point === 'siege' ? '!!window.game.world?.siege' : '!!window.game.world?.terror';
  for (let i = 0; !(await page.evaluate(`!!(window.game.world && ${ready} && ['playing', 'levelUp'].includes(window.game.state))`).catch(() => false)); i++) {
    if (i > 600) throw new Error(`the run from the career's ${point} save never started`);
    await page.sleep(250);
  }
  // `time`: the world clock as she starts, which a saved hero's carries on from her career (check.ts's seconds alive).
  const at: { act: number; level: number; tier: number | null; time: number } = await page.evaluate(`(() => { const w = window.game.world; return { act: w.act + 5 * (w.pastBaal ?? 0) + 1, level: window.game.level, tier: w.terror?.tier ?? null, time: +w.time.toFixed(1) }; })()`);
  return { point, file: saved.file, commit: saved.data.meta.commit, notes: saved.notes, ...at, worn };
}

/** Ids of the acts but `act` (0-4), for the two offers beside a tier run's. */
const OTHER_ACTS = (act: number) => [0, 1, 2, 3, 4].filter((a) => a !== act);

/**
 * A Terror tier run begins (HOR-836), as the campfire's TERROR starts one (Game.startTerror): the class's save is given
 * the hero who killed Hell's Baal (her `terror` snapshot, the gear she wore and carried, Charsi's ranks) and tier N
 * open, with three offers, the run's act first, each with the arm's affixes; offer 0 is taken. The ladder is the
 * game's own from there: a cleared tier keeps her as she stands and opens the next with new offers (the climb's).
 * Resolves once the tier's act is in play, with what the record keeps of it.
 */
async function startTier(page: Page, job: Job, terror: NonNullable<Settings['terror']>) {
  const hero = job.hero;
  if (!hero) throw new Error(`no Hell's Baal hero for ${job.cls} ${job.saveAs} ${job.mode}: play the continued arm first (pacing-check.ts --arms continued)`);
  const data = hero.data.checkpoint as TerrorHero;
  // --terror-cow: the Cow tier (cowTier.ts), its offer the first, played as Act I's.
  const act = terror.cow ? 0 : (job.terrorAct ?? 1) - 1;
  const offers = [act, ...OTHER_ACTS(act).slice(0, 2)].map((a, i) => ({ tier: terror.tier, act: a, affixes: terror.affixes, ...(terror.cow && !i && { cow: true }) }));
  const record = { open: terror.tier, best: terror.tier - 1, offers };
  await takeFirstCard((e) => page.evaluate(e));
  await page.evaluate(
    `(() => { const g = window.game, s = g.save, c = g.kit.id, d = ${JSON.stringify(data)};
      s.heroes = { ...s.heroes, [c]: { ...s.heroes?.[c], kept: d.hero } };
      s.equippedByClass[c] = d.equipped;
      s.inventoryByClass[c] = d.inventory;
      s.ranks = { ...s.ranks, ...d.ranks };
      s.terror = { ...s.terror, [c]: ${JSON.stringify(record)} };
      void g.startTerror(g.kit, 0); })()`,
  );
  for (let i = 0; !(await page.evaluate(`!!(window.game.world?.terror && ['playing', 'levelUp'].includes(window.game.state))`).catch(() => false)); i++) {
    if (i > 600) throw new Error('the tier run never started');
    await page.sleep(250);
  }
  return { tier: terror.tier, act: act + 1, ...(terror.cow && { cow: true }), affixes: terror.affixes, climb: terror.climb, heroLevel: data.hero.run.level as number, hero: hero.file, notes: hero.notes };
}
