// Each hero's climb record in the save (HOR-3060, docs/design/2026-10-25-verified-climbs.md): her permanent hero id and
// her Terror clears since the last run the leaderboard service confirmed (src/leaderboard/climb.ts has its format),
// sent with every run so the service can tell a tier her chain earned. Additive and optional: nothing in the game reads
// it but this and the record a run sends (leaderboard.ts), so a save without it, or with one damaged, plays as before
// and only her runs go unverified till the service has seen her chain again.
//
//  - Made for a class once it has reached the tiers (`syncClimb`, as the save loads and at each clear): a hero from
//    before the chain claims the tier her own climb has cleared, which the service holds to what it has seen of her.
//    A living Hardcore hero's is made from her first write (`heroIds`, HOR-3539): her grave goes by her id.
//  - A tier clear that counts adds a step (`climbCleared`, Game.ts bossFell): every one, sent or not (SEND MY RUNS off,
//    an edited save, offline), so a run lost or held leaves no hole. A run on a page with a play-changing parameter,
//    under automation or the harness adds none: its tier isn't hers to vouch for.
//  - Started again, as a claim on the tier her climb has cleared, when it's behind (an older build cleared tiers it
//    never saw: `seen`), or the hero isn't the one it was made for (her clock went back: an older build restarted or
//    swapped her). Akara's restart and swap start a new hero's (meta.ts).
//  - A death in a tier adds a step marked a death (`climbLost`, Game.ts die), sent at once (leaderboardSend.ts
//    sendDeath) or with her next run: a save restored from before it is told by the service (the owner's, 25 Oct).
//  - Trimmed as the service confirms a run or a death (`climbConfirmed`, from leaderboardSend.ts's answers).
import { addStep, claim, clearsOf, confirm, HERO_ID, newHeroId, printsHold, readClimbShape, stepReach, type Climb, type ClimbRecord } from '../leaderboard/climb.ts';
import type { ClassName } from './classes/kit.ts';
import { CLASS_TREES } from './classes/trees.ts';
import type { Save } from './meta.ts';
import { bestTier, terrorOf } from './terror.ts';

/** A hero's record as the save keeps it: the record, and the tier her climb had cleared when it last moved. */
export type SavedClimb = Climb & { seen: number };

const CLASSES = Object.keys(CLASS_TREES) as ClassName[];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const nowSeconds = (now: number) => Math.floor(now / 1000);

/** The highest clock a record holds. */
const lastClock = (climb: Climb) => Math.max(climb.base.c, climb.fold?.d ?? 0, ...climb.steps.map((s) => s.c));

/** Her clock as she stands in the camp: her saved run's (its act's start), else her bank's; null for a new hero. */
function heroClock(save: Save, cls: ClassName) {
  const hero = save.heroes?.[cls];
  const self = hero?.run ?? hero?.kept;
  return self && self.run.level > 1 ? self.time : null;
}

/**
 * The records from a save or a code, by class: each as this version writes it, its fingerprints holding. A damaged one
 * whose hero id still reads keeps her id, to start again as a claim (`seen` -1); anything else is dropped, never the
 * save.
 */
export function readClimbs(raw: unknown): Save['climbs'] {
  if (!isRecord(raw)) return undefined;
  const out: NonNullable<Save['climbs']> = {};
  for (const cls of CLASSES) {
    const entry = raw[cls];
    if (!isRecord(entry)) continue;
    const climb = readClimbShape(entry, ['seen']);
    const seen = entry.seen;
    if (climb && printsHold(climb) && typeof seen === 'number' && Number.isInteger(seen) && seen >= 0) out[cls] = { ...climb, seen };
    else if (typeof entry.hero === 'string' && HERO_ID.test(entry.hero)) out[cls] = { hero: entry.hero, base: claim(entry.hero, 0, 0), steps: [], seen: -1 };
  }
  return Object.keys(out).length ? out : undefined;
}

/** When a save was made (seconds since 1970), as a save or a code holds it: a whole number, or none. */
export const readBorn = (raw: unknown) => (typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw < 4_102_444_800 ? raw : undefined);

/** A claim's count: past every clear the record made, and past every count an older run could confirm. */
const claimCount = (climb: Climb | undefined, now: number) => Math.max(climb ? climb.base.n + clearsOf(climb) : 0, nowSeconds(now));

/**
 * `cls`'s record as it should stand now (made, or started again), or null for a class that hasn't reached the tiers and
 * has none; `clearing` is the tier whose clear is about to go on it, which the ladder has already taken. The caller
 * writes the save.
 */
export function syncClimb(save: Save, cls: ClassName, now = Date.now(), clearing = 0): SavedClimb | null {
  const ladder = terrorOf(save, cls);
  const held = save.climbs?.[cls];
  if (!ladder && !held && !livingHardcore(save, cls)) return null;
  const cleared = ladder?.cleared ?? 0;
  const clock = heroClock(save, cls);
  let climb = held;
  if (!climb || (clock !== null && clock + 1 < lastClock(climb))) {
    // None yet, or not her: a new id, claiming what her climb has cleared.
    const hero = newHeroId();
    climb = { hero, base: claim(hero, cleared, claimCount(undefined, now)), steps: [], seen: cleared };
  } else if (cleared > Math.max(climb.seen, clearing)) {
    // Behind what she has cleared (an older build's clears, or a record damaged): started again as a claim.
    climb = { hero: climb.hero, base: claim(climb.hero, cleared, claimCount(climb, now)), steps: [], seen: cleared };
  }
  if (climb !== held) save.climbs = { ...save.climbs, [cls]: climb };
  return climb;
}

/** Every class's record as it should stand, as the save loads. */
export function syncClimbs(save: Save, now = Date.now()) {
  for (const cls of CLASSES) syncClimb(save, cls, now);
}

/**
 * A living Hardcore hero of `cls` (HOR-3539): one with a bank or a run, whose record, with her permanent id, is made
 * from her first write rather than at the tiers, as her grave goes by it (graves.ts). meta.ts livingHeroes' rule.
 */
const livingHardcore = (save: Save, cls: ClassName) => save.mode === 'hc' && !!(save.heroes?.[cls]?.run || save.heroes?.[cls]?.kept);

/**
 * A Hardcore hero's permanent id from her first run (HOR-3540): her record, made now if she has none yet (a new hero
 * at level 1, before she has a bank or a run saved), so her life record (hcLife.ts) and her grave go by it from her
 * first check-in. The caller writes the save.
 */
export function heroIdFor(save: Save, cls: ClassName, now = Date.now()): string {
  const held = syncClimb(save, cls, now);
  if (held) return held.hero;
  const hero = newHeroId();
  save.climbs = { ...save.climbs, [cls]: { hero, base: claim(hero, 0, claimCount(undefined, now)), steps: [], seen: 0 } };
  return hero;
}

/** Hardcore's heroes (HOR-3539): each living one without a record gets hers, her id with it (meta.ts writeSave). */
export function heroIds(save: Save, now = Date.now()) {
  if (save.mode !== 'hc') return;
  for (const cls of CLASSES) if (!save.climbs?.[cls] && livingHardcore(save, cls)) syncClimb(save, cls, now);
}

/**
 * `cls`'s tier `tier` cleared as its boss fell (Game.ts bossFell, after the save's ladder took it): her clock and the
 * tier run's time, in seconds. The caller writes the save.
 */
export function climbCleared(save: Save, cls: ClassName, step: { tier: number; clock: number; time: number; replay?: boolean }, now = Date.now()) {
  // Whole seconds as the cleared screen shows them (hud.ts formatTime) and the ladder's jump reads them (terror.ts
  // tierCleared): a clear the screen shows as 3:29 opens three tiers everywhere (HOR-3067's review).
  const s = Math.max(0, Math.floor(step.time));
  const cleared = { t: step.tier, c: Math.max(0, Math.round(step.clock)), s, a: nowSeconds(now), ...(step.replay && { p: 1 as const }) };
  // The ladder has taken the clear, with the tiers a fast one skipped (HOR-2134): what it cleared isn't a gap.
  const climb = syncClimb(save, cls, now, stepReach(cleared));
  if (!climb) return;
  addStep(climb, cleared);
  climb.seen = Math.max(climb.seen, terrorOf(save, cls)?.cleared ?? 0);
}

/**
 * `cls`'s hero fell in tier `tier` (Game.ts die, after the save's ladder took the loss): her clock and the tier run's
 * time, in seconds. The caller writes the save.
 */
export function climbLost(save: Save, cls: ClassName, step: { tier: number; clock: number; time: number }, now = Date.now()) {
  const climb = syncClimb(save, cls, now);
  if (!climb) return;
  addStep(climb, { t: step.tier, c: Math.max(0, Math.round(step.clock)), s: Math.max(0, Math.floor(step.time)), a: nowSeconds(now), x: 1 });
}

/** A record's longest world clock of every hero's, retired ones too: the item checks' top (seconds). */
function topClock(save: Save, clock: number) {
  let top = clock;
  const heroes = [...Object.values(save.heroes ?? {}), ...Object.values(save.retired ?? {}).flat()];
  for (const hero of heroes) top = Math.max(top, hero?.kept?.time ?? 0, hero?.run?.time ?? 0);
  return Math.round(top);
}

/**
 * The save's furthest Terror tier, every hero's, retired ones' too: what its items' levels can reach (HOR-3051). The
 * waves' restart kept the furthest from before it (meta.ts restartTiers, Save.wavesRestart): the gear its heroes found
 * there is still theirs (HOR-3067's review: a tier 89 Necromancer's restarted climb read as `items`). So do Hardcore's
 * fallen, the best tier she'd cleared and the one she fell in (HOR-4730: the stash keeps what a dead hero found), but
 * not a START OVER's, who died before this save was born and left it no stash. The tier boxes kept theirs too (HOR-8337,
 * meta.ts boxTiers, Save.tierBoxes): a T2,000 hero boxed at T800 still wears what T2,000 gave her. The online server
 * holds a run's gold by it too (serverRules.ts deepTier, HOR-9725), on saves the game's reader hasn't read: a tier or a
 * record that doesn't read counts as none, never thrown on.
 */
export function deepTier(save: Save): number {
  let deep = 0;
  const reach = (tier: unknown) => {
    if (typeof tier === 'number' && Number.isFinite(tier)) deep = Math.max(deep, tier);
  };
  reach(save.wavesRestart?.deep);
  reach(save.tierBoxes?.deep);
  for (const cls of CLASSES) reach(bestTier(save, cls));
  for (const hero of Object.values(save.retired ?? {}).flat()) {
    reach(hero?.reached?.terror?.best);
    reach(hero?.best);
  }
  for (const fell of Array.isArray(save.fallen) ? save.fallen : []) {
    if (save.born !== undefined && !(fell?.at > save.born)) continue;
    reach(fell?.best);
    reach(fell?.tier);
  }
  return deep;
}

/** `cls`'s record as a run carries it (leaderboard.ts makeRecord), with her clock now; none before the tiers. */
export function climbRecord(save: Save, cls: ClassName, clock: number, now = Date.now()): ClimbRecord | undefined {
  const climb = syncClimb(save, cls, now);
  if (!climb) return undefined;
  const { seen: _, ...record } = structuredClone(climb);
  return { ...record, ...(save.born !== undefined && { since: save.born }), top: topClock(save, clock), deep: deepTier(save) };
}

/** What a run's answer confirmed (leaderboardSend.ts): the hero, how many clears her record covered, and the head it made. */
export interface ClimbConfirmed {
  hero: string;
  through: number;
  h: string;
  t: number;
}

/** A confirmation from the service onto the record of the hero it names; whether it trimmed (the caller writes). */
export function climbConfirmed(save: Save, confirmed: ClimbConfirmed): boolean {
  for (const cls of CLASSES) {
    const climb = save.climbs?.[cls];
    if (climb?.hero === confirmed.hero) return confirm(climb, confirmed.through, confirmed.h, confirmed.t);
  }
  return false;
}

/** `cls`'s record goes: Akara's restart or swap brings another hero, whose own is made at her first clear. */
export function dropClimb(save: Save, cls: ClassName) {
  if (!save.climbs?.[cls]) return;
  const { [cls]: _, ...rest } = save.climbs;
  if (Object.keys(rest).length) save.climbs = rest;
  else delete save.climbs;
}
