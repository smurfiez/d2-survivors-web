// What a batch says of its world beside its checksum (HOR-8070): each part's hash and a few plain numbers, so a replay
// that parts from it names what parted. A batch's `sum` alone said only "the world's checksum differs from batch 42's":
// the page's side was lost, and on 16 Nov each unexplained refusal took hours of replays to tell apart (HOR-8019,
// HOR-8036, HOR-8063).
//
// Never trusted on its own: the verdict goes by `sum` alone (replayJob.ts judge). The parts are kept only where they hash
// to the batch's `sum` (readCheck), so what a forged batch says of itself can't point a diagnosis anywhere the checksum
// doesn't. The numbers are said beside them, unchecked: what a report reads, never what judges.
//
// Its finer numbers (`fine`, HOR-8019: src/game/fineCheck.ts) go inside the parts that parted on the unexplained
// refusals: the monsters' life, place, modes and afflictions, the hero's mana and the rest of her, her mercenary and
// summons, each system's state. Moderation reads them; no player sees them, nor anything they say of the run.
//
// Its floor (`floor`, HOR-8849: fineCheck.ts floorCheck): the pickups by kind and the items by run id and name, at every
// checked batch, so a floor that parted names the item one side alone has ("floor items sent alone #412 The Cat's Eye").

/**
 * The checksum's parts in order (src/game/checksum.ts SECTIONS, which tests/batchCheck.test.ts holds the same): the
 * batch's `sum` is the FNV of their hashes (partsSum).
 */
export const CHECK_PARTS = ['clock', 'heroes', 'build', 'allies', 'systems', 'monsters', 'missiles', 'floor', 'field'] as const;

/** The plain numbers a batch says beside its parts (Game.ts checkSeen): what a refusal names where they differ. */
export const CHECK_SEEN = ['time', 'rng', 'kills', 'gold', 'xp', 'level', 'life', 'x', 'y', 'monsters', 'allies', 'pickups', 'missiles'] as const;
export type CheckSeen = Partial<Record<(typeof CHECK_SEEN)[number], number>>;

/** A batch's check: its parts' hashes in CHECK_PARTS order, its plain numbers, and its finer ones (HOR-8019). */
export interface BatchCheck {
  parts: number[];
  seen: CheckSeen;
  /** The finer numbers by key (fineCheck.ts fineNumbers): `m.life`, `h.mana`, `s.curses`... None from a build before. */
  fine?: Record<string, number>;
  /**
   * The sub-hashes by key (src/game/subCheck.ts, HOR-8019): each field of the hero (`h.`) and the build (`b.`), and on
   * a run's end batch each system (`sy.`), the floor by kind (`fl.`), the side (`al.`) and the act (`c.`). None from a
   * build before.
   */
  sub?: Record<string, number>;
  /**
   * The floor (HOR-8849, src/game/fineCheck.ts floorCheck): its pickups by kind, those taken but not yet swept, and the
   * items on it by run id and name, so a floor that parted names the item one side alone has. None from a build before.
   */
  floor?: BatchFloor;
}

/** A batch's floor (fineCheck.ts FloorCheck): pickups by kind, the dead ones, the items as [run id, name]. */
export interface BatchFloor {
  kinds: Record<string, number>;
  dead: number;
  items?: [number, string][];
}

/** A finer number's key as fineCheck.ts makes them: its group, a dot, a plain name. */
const FINE_KEY = /^(m|h|merc|a|s)\.[A-Za-z][A-Za-z0-9_]{0,31}$/;
/** The most finer numbers a check keeps (fineCheck.ts makes about 40): past them, the batch's are dropped. */
export const FINE_MOST = 96;
/** A sub-hash's key as subCheck.ts makes them: its group, a dot, a field's name (40 characters at most). */
const SUB_KEY = /^(h|b|sy|fl|al|c)\.[A-Za-z0-9_]{1,40}$/;
/** The most sub-hashes a check keeps (a hero's fields and the systems come to about 200): past them, none are kept. */
export const SUB_MOST = 400;

/** A floor's pickup kind as types.ts PickupKind names them; the most kinds a floor says. */
const FLOOR_KIND = /^[a-z]{1,16}$/;
const FLOOR_KINDS_MOST = 16;
/** The most items a floor names (fineCheck.ts FLOOR_ITEMS_MOST) and a name's most characters (FLOOR_NAME_MOST). */
export const FLOOR_ITEMS_MOST = 200;
const FLOOR_NAME_MOST = 40;

/** FNV-1a of the parts' hashes as float64 bits: the world's checksum (checksum.ts `all`) from its parts. */
export function partsSum(parts: readonly number[]): number {
  const view = new DataView(new ArrayBuffer(8));
  let h = 0x811c9dc5;
  for (const part of parts) {
    view.setFloat64(0, part);
    for (let i = 0; i < 8; i++) h = Math.imul(h ^ view.getUint8(i), 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * A batch's `check` as the server keeps it: null where there's none, it isn't one, or its parts don't hash to `sum` (a
 * build before HOR-8070 sends none; one whose parts don't add up says nothing a diagnosis could trust).
 */
export function readCheck(raw: unknown, sum: number): BatchCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const { parts, seen } = raw as { parts?: unknown; seen?: unknown };
  if (!Array.isArray(parts) || parts.length !== CHECK_PARTS.length) return null;
  if (!parts.every((p) => Number.isInteger(p) && p >= 0 && p <= 0xffffffff)) return null;
  if (partsSum(parts) !== sum >>> 0) return null;
  const read: CheckSeen = {};
  if (seen && typeof seen === 'object') {
    for (const key of CHECK_SEEN) {
      const v = (seen as Record<string, unknown>)[key];
      if (typeof v === 'number' && Number.isFinite(v)) read[key] = v;
    }
  }
  const fine = readFine((raw as { fine?: unknown }).fine);
  const sub = readSub((raw as { sub?: unknown }).sub);
  const floor = readFloor((raw as { floor?: unknown }).floor);
  return { parts: [...parts], seen: read, ...(fine && { fine }), ...(sub && { sub }), ...(floor && { floor }) };
}

/** A check's finer numbers as the server keeps them: plain keys of fineCheck.ts's form and finite numbers, else none. */
function readFine(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > FINE_MOST) return null;
  const fine: Record<string, number> = {};
  for (const [key, v] of entries) if (FINE_KEY.test(key) && typeof v === 'number' && Number.isFinite(v)) fine[key] = v;
  return Object.keys(fine).length ? fine : null;
}

/** A check's sub-hashes as the server keeps them: keys of subCheck.ts's form and 32-bit hashes, else none (HOR-8019). */
function readSub(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > SUB_MOST) return null;
  const sub: Record<string, number> = {};
  for (const [key, v] of entries) if (SUB_KEY.test(key) && Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 0xffffffff) sub[key] = v as number;
  return Object.keys(sub).length ? sub : null;
}

/**
 * A check's floor as the server keeps it (HOR-8849): kinds of fineCheck.ts's form with whole counts, the dead count, and
 * the items as [run id, name] (a 32-bit id, a name of FLOOR_NAME_MOST characters at most), FLOOR_ITEMS_MOST at most;
 * anything else drops the floor whole, and items that don't read drop the items alone (the kinds still say the floor).
 */
function readFloor(raw: unknown): BatchFloor | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { kinds, dead, items } = raw as { kinds?: unknown; dead?: unknown; items?: unknown };
  if (!kinds || typeof kinds !== 'object' || Array.isArray(kinds)) return null;
  const entries = Object.entries(kinds as Record<string, unknown>);
  if (entries.length > FLOOR_KINDS_MOST) return null;
  if (!entries.every(([key, n]) => FLOOR_KIND.test(key) && Number.isInteger(n) && (n as number) >= 0)) return null;
  if (!Number.isInteger(dead) || (dead as number) < 0) return null;
  const named =
    Array.isArray(items) &&
    items.length <= FLOOR_ITEMS_MOST &&
    items.every((it) => Array.isArray(it) && it.length === 2 && Number.isInteger(it[0]) && it[0] >= 0 && it[0] <= 0xffffffff && typeof it[1] === 'string' && it[1].length <= FLOOR_NAME_MOST);
  return { kinds: Object.fromEntries(entries) as Record<string, number>, dead: dead as number, ...(named && { items: (items as [number, string][]).map(([id, name]) => [id, name] as [number, string]) }) };
}

/** A number that differs: the batch's and the replay's. */
export interface Differing {
  key: string;
  batch: number;
  replayed: number;
}

/**
 * What differs between a batch's check and a replay's at one moment: the parts (by name) and the numbers (each with
 * the batch's and the replay's), its plain ones and then its finer ones (HOR-8019) in the batch's order, those only the
 * replay has after; a finer number one side leaves out is 0 (fineCheck.ts leaves out its zeros). Empty where they match.
 * A batch without finer numbers (a build before them) is set against by its plain ones alone.
 */
/** The items one side's floor alone has (HOR-8849): the batch's (`sent`) and the replay's, each [run id, name]. */
export interface FloorApart {
  sent: [number, string][];
  replayed: [number, string][];
}

export function checkDiffers(batch: BatchCheck, played: BatchCheck): { parts: string[]; seen: Differing[]; subs?: string[]; floor?: FloorApart } {
  const parts = CHECK_PARTS.filter((_, i) => batch.parts[i] >>> 0 !== played.parts[i] >>> 0);
  const seen: Differing[] = [];
  for (const key of CHECK_SEEN) {
    const a = batch.seen[key];
    const b = played.seen[key];
    if (a === undefined || b === undefined || Object.is(a, b)) continue;
    seen.push({ key, batch: a, replayed: b });
  }
  if (batch.fine && played.fine) {
    const sent = batch.fine;
    const replayed = played.fine;
    for (const key of [...Object.keys(sent), ...Object.keys(replayed).filter((k) => !(k in sent))]) {
      const a = sent[key] ?? 0;
      const b = replayed[key] ?? 0;
      if (!Object.is(a, b)) seen.push({ key, batch: a, replayed: b });
    }
  }
  // The floor (HOR-8849): its kinds' counts and the dead ones as numbers (`floor.gold`, `floor.dead`), and the items one
  // side alone has, matched by run id and name. Only where both carry it: a build before sends none.
  let floor: FloorApart | undefined;
  if (batch.floor && played.floor) {
    const a = batch.floor;
    const b = played.floor;
    for (const kind of [...Object.keys(a.kinds), ...Object.keys(b.kinds).filter((k) => !(k in a.kinds))]) {
      const x = a.kinds[kind] ?? 0;
      const y = b.kinds[kind] ?? 0;
      if (x !== y) seen.push({ key: `floor.${kind}`, batch: x, replayed: y });
    }
    if (a.dead !== b.dead) seen.push({ key: 'floor.dead', batch: a.dead, replayed: b.dead });
    if (a.items && b.items) {
      const key = ([id, name]: [number, string]) => `${id} ${name}`;
      const there = new Set(b.items.map(key));
      const here = new Set(a.items.map(key));
      const sent = a.items.filter((it) => !there.has(key(it)));
      const replayed = b.items.filter((it) => !here.has(key(it)));
      if (sent.length || replayed.length) floor = { sent, replayed };
    }
  }
  // The sub-hashes (HOR-8019): each key both sides carry whose hash differs, in the batch's order; a key one side alone
  // has (a field one machine holds and the other doesn't) too, named once, within the groups the batch carries (only a
  // run's end batch carries the systems, the floor, the side and the act). Only where both carry them: a build before
  // sends none, and its batch is set against as ever.
  if (batch.sub && played.sub) {
    const groups = new Set(Object.keys(batch.sub).map((k) => k.slice(0, k.indexOf('.'))));
    const subs: string[] = [];
    for (const key of [...Object.keys(batch.sub), ...Object.keys(played.sub).filter((k) => !(k in batch.sub!) && groups.has(k.slice(0, k.indexOf('.'))))]) {
      if (batch.sub[key] !== played.sub[key]) subs.push(key);
    }
    if (subs.length) return { parts, seen, subs, ...(floor && { floor }) };
  }
  return { parts, seen, ...(floor && { floor }) };
}

/** A number as a refusal says it: whole where it is, else to 6 significant digits. */
const said = (v: number) => (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6))));

/** A differing number as a refusal says it, with how far apart where its 6 digits read the same (a rounding's drift). */
function saidPair(s: Differing) {
  const line = `${s.key} ${said(s.batch)} sent, ${said(s.replayed)} replayed`;
  return said(s.batch) === said(s.replayed) ? `${line} (by ${Number((s.replayed - s.batch).toPrecision(3))})` : line;
}

/** What differs, as a refusal's `why` says it after the batch: "(monsters, floor; gold 1203 sent, 1180 replayed)". */
export function differsLine(d: ReturnType<typeof checkDiffers>): string {
  // The sub-hashes that differ (HOR-8019), before the numbers, whose list can run long and the moderation log keeps 500
  // characters: "fields h.lastSkill, b.history" (20 at most named).
  const subs = d.subs?.length ? [`fields ${d.subs.slice(0, 20).join(', ')}${d.subs.length > 20 ? ` and ${d.subs.length - 20} more` : ''}`] : [];
  // The floor's items one side alone has (HOR-8849), first: what a floor that parted is about. Five a side at most.
  const items = (label: string, list: [number, string][]) => (list.length ? [`${label} ${list.slice(0, 5).map(([id, name]) => `#${id} ${name}`).join(', ')}${list.length > 5 ? ` and ${list.length - 5} more` : ''}`] : []);
  const floor = d.floor ? [...items('floor items sent alone', d.floor.sent), ...items('floor items replayed alone', d.floor.replayed)] : [];
  const seen = [...floor, ...subs, ...d.seen.map(saidPair)];
  const parts = d.parts.join(', ');
  return parts && seen.length ? `(${parts}; ${seen.join(', ')})` : parts ? `(${parts})` : seen.length ? `(${seen.join(', ')})` : '';
}

/** The world's checksum is taken every TRAIL_EVERY ticks of an act for a batch's trail (HOR-8849): every 5 seconds. */
export const TRAIL_EVERY = 150;
/** The most checksums a batch's trail carries: a batch of 5 minutes' ticks (a page's usual 30 s carries 6). */
export const TRAIL_MOST = 60;

/** A batch's trail: the run's tick of its first checksum, and each TRAIL_EVERY ticks from there (checksum.ts `all`). */
export interface Trail {
  from: number;
  sums: number[];
}

/**
 * Where the page's world and the replay's first parted (HOR-8849), from the act's batches' trails (the page's checksums
 * every TRAIL_EVERY ticks, replayJob.ts JobBatch `trail`) and the replay's own at the same ticks (`replayed`, the run's tick of each):
 * the last tick both agreed at (the act's first, `from`, where none did) and the first they differed at, up to the
 * checkpoint that parted (`upTo`); where all agreed, the last of them and that checkpoint. Null where none is to compare.
 */
export function trailWindow(batches: readonly { trail?: Trail | null }[], replayed: ReadonlyMap<number, number>, from: number, upTo: number): [number, number] | null {
  const { agreed, differs, compared } = trailScan(batches, replayed, from, upTo);
  return differs !== null ? [agreed, differs] : compared ? [agreed, upTo] : null;
}

/**
 * Where the worlds had already parted by a refusal that isn't a checksum's (HOR-9300, HOR-9034): a press on a screen
 * the replay never had, a tick stepped where it stands in a screen. The last tick of the trail both agreed at and the
 * first up to `upTo` (the refusal's tick, the world it came in) where they differed; null where every one up to it
 * agreed or none is to compare, and the refusal is its own.
 */
export function trailApart(batches: readonly { trail?: Trail | null }[], replayed: ReadonlyMap<number, number>, from: number, upTo: number): [number, number] | null {
  const { agreed, differs } = trailScan(batches, replayed, from, upTo);
  return differs !== null ? [agreed, differs] : null;
}

/** The trail read up to `upTo`: the last tick both agreed at (`from` where none), the first they differed at, if any. */
function trailScan(batches: readonly { trail?: Trail | null }[], replayed: ReadonlyMap<number, number>, from: number, upTo: number): { agreed: number; differs: number | null; compared: boolean } {
  const page = new Map<number, number>();
  for (const b of batches) b.trail?.sums.forEach((sum, i) => page.set(b.trail!.from + i * TRAIL_EVERY, sum >>> 0));
  let agreed = from;
  let compared = false;
  for (const tick of [...page.keys()].sort((a, b) => a - b)) {
    if (tick > upTo || !replayed.has(tick)) continue;
    if (replayed.get(tick)! >>> 0 !== page.get(tick)) return { agreed, differs: tick, compared: true };
    agreed = tick;
    compared = true;
  }
  return { agreed, differs: null, compared };
}

/** The trail a batch's log carries (`diag.trail`), or none: what isn't one as the game writes it is no trail. */
export function trailIn(log: string | null): Trail | null {
  if (!log) return null;
  let trail: unknown;
  try {
    trail = (JSON.parse(log) as { diag?: { trail?: unknown } } | null)?.diag?.trail;
  } catch {
    return null;
  }
  const t = trail as Partial<Trail> | undefined;
  const whole = (n: unknown, most: number) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= most;
  if (!t || !whole(t.from, Number.MAX_SAFE_INTEGER) || !Array.isArray(t.sums) || !t.sums.length || t.sums.length > TRAIL_MOST) return null;
  if (!t.sums.every((s) => whole(s, 0xffffffff))) return null;
  return { from: t.from as number, sums: [...t.sums] };
}

/**
 * The act's opening steps (HOR-9268): the world's checksum by part (CHECK_PARTS) at the act's start and after every
 * STEP_EVERY-th tick of it up to STEP_UPTO, so a refusal whose trail names only "apart between ticks 0 and 150" names
 * the first part and the first 10-tick step that differ. Taken by the page (run.ts stepSums, Game.ts update) and the
 * replay (play.ts) at the same ticks of the same world; read alone, as the checksum is. Proves nothing and refuses
 * nothing: the box compares them only once a checkpoint has parted (play.ts partsAt).
 */
export const STEP_EVERY = 10;
/** The act's last tick the steps reach: the trail's first (TRAIL_EVERY), whose stretch they split. */
export const STEP_UPTO = TRAIL_EVERY;
/** The most steps a batch carries: the act's start and each STEP_EVERY ticks to STEP_UPTO. */
export const STEPS_MOST = STEP_UPTO / STEP_EVERY + 1;

/**
 * A batch's opening steps (its log's `diag.steps`): the run's tick of the first, and each STEP_EVERY ticks from there,
 * the world's nine parts' hashes as one hex string of 8 digits a part (about 1.2 KB an act, on its first batch).
 */
export interface StepTrail {
  from: number;
  sums: string[];
}

/** The parts' hashes as a step's hex: 8 digits each, CHECK_PARTS order. */
export const stepHex = (parts: readonly number[]) => parts.map((p) => (p >>> 0).toString(16).padStart(8, '0')).join('');

/** A step's hex as the parts' hashes, or null where it isn't one. */
export function stepParts(hex: string): number[] | null {
  if (typeof hex !== 'string' || !/^[0-9a-f]+$/.test(hex) || hex.length !== CHECK_PARTS.length * 8) return null;
  return CHECK_PARTS.map((_, i) => parseInt(hex.slice(i * 8, i * 8 + 8), 16));
}

/** The opening steps a batch's log carries (`diag.steps`), or none: what isn't them as the game writes them is none. */
export function stepsIn(log: string | null): StepTrail | null {
  if (!log) return null;
  let steps: unknown;
  try {
    steps = (JSON.parse(log) as { diag?: { steps?: unknown } } | null)?.diag?.steps;
  } catch {
    return null;
  }
  const s = steps as Partial<StepTrail> | undefined;
  if (!s || typeof s.from !== 'number' || !Number.isInteger(s.from) || s.from < 0 || !Array.isArray(s.sums) || !s.sums.length || s.sums.length > STEPS_MOST) return null;
  if (!s.sums.every((h) => stepParts(h) !== null)) return null;
  return { from: s.from, sums: [...s.sums] };
}

/**
 * Where the act's opening steps first parted (HOR-9268): the page's (its batches' `steps`) against the replay's own at
 * the same run ticks (`replayed`), up to `upTo` (the checkpoint that parted). `tick`: the first step whose parts differ,
 * and `parts`, which; `steps`: each step compared, with the parts apart there (none: it agreed), so what moved first
 * and what followed reads in order. Null where none is to compare or every one agreed.
 */
export function stepsApart(
  batches: readonly { steps?: StepTrail | null }[],
  replayed: ReadonlyMap<number, readonly number[]>,
  upTo: number,
): { tick: number; parts: string[]; steps: [tick: number, parts: string[]][] } | null {
  const page = new Map<number, number[]>();
  for (const b of batches) b.steps?.sums.forEach((hex, i) => {
    const parts = stepParts(hex);
    if (parts) page.set(b.steps!.from + i * STEP_EVERY, parts);
  });
  const steps: [number, string[]][] = [];
  let first: { tick: number; parts: string[] } | null = null;
  for (const tick of [...page.keys()].sort((a, b) => a - b)) {
    const mine = replayed.get(tick);
    if (tick > upTo || !mine) continue;
    const sent = page.get(tick)!;
    const parts = CHECK_PARTS.filter((_, i) => sent[i] >>> 0 !== mine[i] >>> 0);
    steps.push([tick, parts]);
    if (parts.length && !first) first = { tick, parts };
  }
  return first ? { ...first, steps } : null;
}

/**
 * The first step apart as a refusal says it, after the trail's stretch and before the bracket (no brackets of its own:
 * why.ts reads the outermost): ", first apart 30 ticks into the act at tick 3330, in monsters and missiles".
 */
export function stepsLine(apart: { tick: number; parts: string[] }, actFrom: number): string {
  const into = apart.tick - actFrom;
  const where = into === 0 ? `at the act's start, tick ${apart.tick}` : `${into} ticks into the act at tick ${apart.tick}`;
  const parts = apart.parts.length === CHECK_PARTS.length ? 'every part' : apart.parts.length === 1 ? apart.parts[0] : `${apart.parts.slice(0, -1).join(', ')} and ${apart.parts.at(-1)}`;
  return `, first apart ${where}, in ${parts}`;
}
