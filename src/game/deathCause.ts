// What killed the hero (HOR-963). Players were one-shot after the combat batch (20261019.1) and neither they nor we
// could tell by what. Each hit she takes is put down to what dealt it: the monster (its unique or champion name, its
// rank and mods), the skill or missile (a Bone Spirit, an Inferno, a Fire Enchanted burst, poison), its element and the
// life it took. The killing blow and the hits of her last WINDOW seconds go on the death screen (deathLines) and into
// the REPORT form's diagnostics (describeDeath). It runs in every build, unlike the balance probe's labels
// (balanceProbe.ts takenFrom), which only a ?probe page keeps.
import { wholeNumber } from './numberText.ts';
import { trMonster } from './randomUniques.ts';
import type { Element, Enemy, World } from './types.ts';

/** The hits kept: those of her last few seconds, the span a burst is told over. */
export const WINDOW = 3;
/** A blow that took more than this share of her life is a one-shot. */
export const ONE_SHOT = 0.5;
/** Poison's ticks this close together are one dose's damage, one entry. */
const TICK_GAP = 0.25;
/** At most this many hits kept, whatever the window (a swarm's every blow in a frame). */
const KEPT = 60;

export type BlowRank = 'normal' | 'minion' | 'champion' | 'unique' | 'actBoss';

/** What deals the next hit: set just before it lands (struckBy), as balanceProbe.ts takenFrom names it. */
interface Source {
  /** The monster's name as the player knows it: a unique's own, a champion's or a common one's its kind's. */
  who: string | null;
  rank: BlowRank | null;
  mods: string[];
  /** Its skill or missile in D2's words (Bone Spirit, Fire Enchanted), or null for a plain blow. */
  what: string | null;
  /**
   * Which monster it is (unitOf), or null for none named: two Damned's bolts in one frame are two blows, not one of
   * their sum (HOR-2823).
   */
  unit: number | null;
}

export interface Blow extends Source {
  /** The world's time of its last part. */
  t: number;
  /** The life it took, past her resistances, Damage Reduced and absorb. */
  amount: number;
  /** The element that took the most of it. */
  element: Element;
  /** The life each element took (a Fire Enchanted monster's blow is physical and fire). */
  parts: Partial<Record<Element, number>>;
  /** Her life as it landed (its first part), and her most. */
  life: number;
  maxLife: number;
  /** Her own doing: Sacrifice's price, which never kills (classes/paladin.ts). */
  self?: boolean;
  /** A dose of poison's ticks, together. */
  poison?: boolean;
}

export interface DeathCause {
  /** The killing blow. */
  blow: Blow;
  /** Every hit of her last WINDOW seconds, the killing blow last. */
  recent: Blow[];
  /** When she fell. */
  at: number;
}

/**
 * The D2 skill a monster's missile (missiles.txt) is cast by, where the skill is what a player would name: a Bone
 * Spirit, an Inferno. Its arrows, spits and bolts of no skill go unnamed, the monster and the element saying enough.
 */
const MISSILE_SKILLS: Record<string, string> = {
  monbonespirit: 'Bone Spirit',
  fetishinferno1: 'Inferno',
  megademoninferno: 'Inferno',
  impinfernoflame1: 'Inferno',
  infernoflame1: 'Inferno',
  monblizcenter: 'Blizzard',
  blizzardcenter: 'Blizzard',
  monbliz1: 'Blizzard',
  monbliz4: 'Blizzard',
  blizzard1: 'Blizzard',
  blizzard4: 'Blizzard',
  frostnova: 'Frost Nova',
  mephfrostnova: 'Frost Nova',
  chargedbolt: 'Charged Bolt',
  'imp charged bolt': 'Charged Bolt',
  chainlightning: 'Chain Lightning',
  monsterlight: 'Lightning',
  highpriestlightning: 'Lightning',
  diablight: 'Lightning',
  glacialspike: 'Glacial Spike',
  fireball: 'Fire Ball',
  vampirefireball: 'Fire Ball',
  impfireball: 'Fire Ball',
  vampiremeteor: 'Meteor',
  vampiremeteorcenter: 'Meteor',
  vampirefirewall: 'Fire Wall',
  primepoisoncloud: 'Poison Nova',
  corpseexplosion: 'Corpse Explosion',
  viper_bonespear: 'Bone Spear',
  firearrow: 'Fire Arrow',
  coldarrow: 'Cold Arrow',
  explodingarrow: 'Exploding Arrow',
  freezingarrow: 'Freezing Arrow',
  diabwall: 'Firestorm',
  // The Enchanteds' bursts (combat.ts): Lightning Enchanted's bolts as it's hit, Cold Enchanted's nova as it dies.
  lightunique: 'Lightning Enchanted',
  coldunique: 'Cold Enchanted',
};

/** A monster missile's skill in D2's words, or null for one of no skill a player would name. */
export const missileSkill = (missile: string) => (Object.hasOwn(MISSILE_SKILLS, missile) ? MISSILE_SKILLS[missile] : null);

/** The auras that strike (monsterAuras.ts), by their names. */
const AURA_NAMES: Record<string, string> = { holyFire: 'Holy Fire', holyFreeze: 'Holy Freeze', holyShock: 'Holy Shock' };

/** An aura's name for the hit it strikes: D2's, or null. */
export const auraName = (id: string) => (Object.hasOwn(AURA_NAMES, id) ? AURA_NAMES[id] : null);

let source: Source = { who: null, rank: null, mods: [], what: null, unit: null };
const hits = new WeakMap<World, Blow[]>();
/** Each monster named a number of its own (Source.unit), so a blow knows its monster without holding on to it. */
const units = new WeakMap<object, number>();
let lastUnit = 0;
const unitOf = (e: object) => units.get(e) ?? (units.set(e, ++lastUnit), lastUnit);
/** What laid the poison she carries: D2's doesn't stack, a stronger dose replaces the one she has. */
const poisoners = new WeakMap<World, Source>();

/** A monster's name as the death screen says it: a unique's own (Bishibosh), a champion's or minion's its kind's. */
export function blowName(e: Pick<Enemy, 'rank' | 'name' | 'type'>) {
  return e.rank === 'boss' || e.rank === 'actBoss' ? (e.name ?? e.type.name) : e.type.name;
}

function rankOf(e: Pick<Enemy, 'rank' | 'leader'>): BlowRank {
  if (e.rank === 'actBoss') return 'actBoss';
  if (e.rank === 'boss') return 'unique';
  if (e.rank === 'champion') return 'champion';
  return e.leader ? 'minion' : 'normal';
}

/** Names what deals the next hit: monster `e` (null for none), with its skill or missile `what` (null for a blow). */
export function struckBy(e: Pick<Enemy, 'rank' | 'name' | 'type' | 'mods' | 'leader'> | null, what: string | null = null) {
  source = e ? { who: blowName(e), rank: rankOf(e), mods: [...e.mods], what, unit: unitOf(e) } : { who: null, rank: null, mods: [], what, unit: null };
  // The monster itself, when a whole one was named: a hit's struck hooks answer it (combat.ts takeHit, HOR-2581).
  struck = e && 'x' in e ? (e as Enemy) : null;
}

/** The monster whose blow or missile is landing on her now, if a whole one was named (struckBy). */
let struck: Enemy | null = null;
export const striker = () => struck;

/** The hero's recorded hits, oldest first. */
export function recentHits(world: World): readonly Blow[] {
  return hits.get(world) ?? [];
}

function keep(world: World, blow: Blow) {
  let list = hits.get(world);
  if (!list) hits.set(world, (list = []));
  list.push(blow);
  // The window's, and always the last: a death long after a lone hit still knows what dealt it.
  const from = world.time - WINDOW;
  while (list.length > 1 && (list[0].t < from || list.length > KEPT)) list.shift();
}

const same = (a: Source, b: Source) => a.unit === b.unit && a.who === b.who && a.what === b.what && a.rank === b.rank;

function add(blow: Blow, amount: number, element: Element) {
  blow.amount += amount;
  blow.parts[element] = (blow.parts[element] ?? 0) + amount;
  blow.element = (Object.entries(blow.parts) as [Element, number][]).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/**
 * A hit landed (combat.ts takeHit): `amount` of her life went, as `element`, to what struckBy named last. A blow's parts
 * in one frame (a swing, its element, its Enchanted share, its aura's) are one blow; another monster's hit in the same
 * frame, of its kind or not, is a blow of its own (HOR-2823: a volley of Damned bolts was one "blow" of 2,285).
 */
export function noteHit(world: World, amount: number, element: Element, self = false) {
  if (!(amount > 0)) return;
  // The act boss's blows and missiles landed, for Cain's untouched quests (HOR-1633); Duriel's Holy Freeze only slows.
  if (!self && source.rank === 'actBoss' && source.what !== 'Holy Freeze') world.quests?.bossHit();
  const { player } = world;
  const last = recentHits(world).at(-1);
  if (!self && last && !last.self && !last.poison && last.t === world.time && same(last, source)) return add(last, amount, element);
  const from = self ? { who: null, rank: null, mods: [], what: 'Sacrifice', unit: null } : source;
  keep(world, { ...from, mods: [...from.mods], t: world.time, amount, element, parts: { [element]: amount }, life: player.life, maxLife: player.maxLife, ...(self && { self }) });
}

/** A dose of poison took (playerAfflictions.ts afflict): from what struckBy named last. */
export function notePoisoned(world: World) {
  poisoners.set(world, { ...source, what: source.what ?? 'poison' });
  if (source.rank === 'actBoss') world.quests?.bossHit();
}

/** Poison's tick took `amount` of her life (Game.ts): one entry for the dose's ticks while they run on. */
export function notePoison(world: World, amount: number) {
  if (!(amount > 0)) return;
  const by = poisoners.get(world) ?? { who: null, rank: null, mods: [], what: 'poison', unit: null };
  const list = recentHits(world);
  for (let i = list.length - 1; i >= 0; i--) {
    const b = list[i];
    if (world.time - b.t > TICK_GAP) break;
    if (b.poison && same(b, by)) {
      add(b, amount, 'poison');
      b.t = world.time;
      return;
    }
  }
  const { player } = world;
  keep(world, { ...by, mods: [...by.mods], t: world.time, amount, element: 'poison', parts: { poison: amount }, life: player.life, maxLife: player.maxLife, poison: true });
}

/** What killed her, as her life ran out: the last hit that wasn't her own, and her last WINDOW seconds'. */
export function deathCause(world: World): DeathCause | null {
  const list = recentHits(world);
  const blow = list.findLast((b) => !b.self);
  if (!blow) return null;
  const recent = list.filter((b) => b.t >= world.time - WINDOW);
  return { blow, recent: recent.length ? recent : [blow], at: world.time };
}

/** Whether `blow` took more than ONE_SHOT of her most life on its own (poison's ticks never count). */
export const oneShot = (blow: Blow) => !blow.poison && blow.amount > blow.maxLife * ONE_SHOT;

/** With D2's thousands commas: 1,280 (numberText.ts). */
const whole = wholeNumber;

/** The damage of her last seconds that hit her (not her own Sacrifice's), and how long it took. */
function burst(cause: DeathCause) {
  const hit = cause.recent.filter((b) => !b.self);
  const total = hit.reduce((sum, b) => sum + b.amount, 0);
  const span = cause.at - Math.min(...hit.map((b) => b.t));
  return { total, hits: hit.length, seconds: Math.max(1, Math.ceil(span - 1e-6)) };
}

/**
 * The death screen's lines, in D2's words (English: the screens translate them as they draw). The killing blow, as
 * "Slain by Lord De Seis's Bone Spirit: 412 magic damage", or "Slain by Bishibosh: 140 physical damage" for a plain
 * blow; then one more only when it adds something: a burst ("You took 1,280 damage in the last 2 seconds") when her last
 * seconds took half her life and well over the blow alone, else a one-shot's.
 */
export function deathLines(cause: DeathCause): string[] {
  const { blow } = cause;
  // The monster's name in the game's language, built here as a random unique's is (HOR-1076).
  const who = blow.who !== null ? trMonster(blow.who) : null;
  const n = whole(blow.amount);
  const lines = [blow.what && who ? `Slain by ${who}'s ${blow.what}: ${n} ${blow.element} damage` : `Slain by ${who ?? blow.what ?? 'a monster'}: ${n} ${blow.element} damage`];
  const b = burst(cause);
  if (b.hits >= 2 && b.total >= blow.maxLife * ONE_SHOT && b.total >= blow.amount * 1.5) {
    lines.push(b.seconds === 1 ? `You took ${whole(b.total)} damage in the last second` : `You took ${whole(b.total)} damage in the last ${b.seconds} seconds`);
  } else if (oneShot(blow)) lines.push('One blow took more than half your life');
  return lines;
}

/** The death screen's cause line for a resurrect, in D2's words: "Took 412 magic damage from Lord De Seis's Bone Spirit". */
export function resurrectCauseLine(cause: DeathCause): string {
  const { blow } = cause;
  const who = blow.who !== null ? trMonster(blow.who) : null;
  const n = whole(blow.amount);
  return blow.what && who ? `Took ${n} ${blow.element} damage from ${who}'s ${blow.what}` : `Took ${n} ${blow.element} damage from ${who ?? blow.what ?? 'a monster'}`;
}

/** One hit for a report: "Bishibosh (unique; fire, fast) Fire Ball 412 fire (of 600 life)". */
function hitText(b: Blow, at: number) {
  const mods = b.mods.length ? `; ${b.mods.join(', ')}` : '';
  const who = b.self ? 'herself' : `${b.who ?? 'unknown'}${b.rank && b.rank !== 'normal' ? ` (${b.rank}${mods})` : mods ? ` (${mods.slice(2)})` : ''}`;
  const parts = Object.entries(b.parts)
    .map(([element, n]) => `${Math.round(n)} ${element}`)
    .join(' + ');
  return `-${(at - b.t).toFixed(1)}s ${who}${b.what ? ` ${b.what}` : ''}: ${parts} (life ${Math.round(b.life)}/${Math.round(b.maxLife)})`;
}

/** The REPORT form's diagnostics line: the killing blow, a one-shot said, then her last seconds' hits, newest first. */
export function describeDeath(cause: DeathCause): string {
  const { blow } = cause;
  const b = burst(cause);
  const head = `${hitText(blow, cause.at)}${oneShot(blow) ? ', ONE-SHOT' : ''}; last ${WINDOW} s: ${Math.round(b.total)} in ${b.hits} hits`;
  const rest = cause.recent
    .filter((h) => h !== blow)
    .reverse()
    .map((h) => hitText(h, cause.at));
  return [head, ...rest].join(' | ');
}
