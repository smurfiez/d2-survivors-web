// Krampus (HOR-9088), the Christmas event's monster (christmas.ts, HOR-9085): Christmas the Diablo way. D2 has none; the
// owner chose to add him (4 Dec). He's D2's Blood Clan Goatman (monstats.txt goatman3, red in D2's own colours), larger,
// named as a unique monster is, who comes once in every run of the event: at a random second of one of the acts it
// plays, from the screen's edge, to fight. He holds his ground as the treasure thief does, and felled he drops what a
// unique monster drops, and a present: one of the Rogues' presents he stole, counted towards the Stolen Presents
// (quests.ts ChristmasRecord, HOR-9089). Left standing at the act's end he falls in its last wave, with no present.
//
// The run is a Christmas run or not as it first plays (christmas.ts christmasRun: online by the server's start stamp,
// which a replay has as the run did). His roll is from a stream of its own (SimRandom.apart, KRAMPUS_SALT), drawn only in
// a Christmas run, so every other run's numbers are the ones they were. The saved run keeps it (RunCounters.krampus), so
// CONTINUE brings him as rolled, or not again once he has come.
import { SimMath } from './simMath.ts';
import { spawnEnemy } from './enemies.ts';
import type { ThiefRoll } from './thief.ts';
import { THIEF_LIFE, thiefLife } from './thief.ts';
import type { Enemy, World } from './types.ts';

/** His roll: the act (0-4) and the act's second he comes at, and once he has come, `met`. The thief's shape. */
export type KrampusRoll = ThiefRoll;

/** His own stream's salt (SimRandom.apart): his roll never moves the run's numbers. */
export const KRAMPUS_SALT = 0x6b7a4d;

/** The act's seconds he comes between: past the first minute, with time to fell him before the act boss at 6:00. */
export const KRAMPUS_WINDOW: readonly [number, number] = [60, 270];
/**
 * Act I's: the Blood Clan's own band there (acts/act1.ts, 4:00-5:00), where the field's monsters stand at his level. At
 * 0:09 a level 1 Sorceress fell to him in six seconds, his blows 23 of her 80 life.
 */
export const KRAMPUS_ACT_ONE: readonly [number, number] = [240, 300];
/** A Terror tier's: before its quickest clears (2:14 at the waves' floor, online/src/runLimits.ts HONEST_ACT_MINUTES). */
export const KRAMPUS_TERROR: readonly [number, number] = [30, 100];

/** The window he comes in, in `act` (0-4), in a Terror tier or not. */
export const krampusWindow = (act: number, terror: boolean) => (terror ? KRAMPUS_TERROR : act === 0 ? KRAMPUS_ACT_ONE : KRAMPUS_WINDOW);

/**
 * The run's roll, as it first plays a Christmas run: one of `acts` (the acts it plays from here: a fresh run's five, a
 * Terror tier's one, none on the Moo Moo Farm) at a second of its window (krampusWindow); null with no act to play.
 */
export function rollKrampus(acts: readonly number[], random: () => number, terror = false): KrampusRoll | null {
  if (!acts.length) return null;
  const act = acts[Math.min(acts.length - 1, Math.floor(random() * acts.length))];
  const [from, to] = krampusWindow(act, terror);
  const at = Math.round(from + random() * (to - from));
  return { act, at };
}

/** Whether he's due: his act, past his second, not come yet, on the act's own field. */
export function krampusDue(roll: KrampusRoll | undefined, world: Pick<World, 'act' | 'time' | 'actStart' | 'farm'>) {
  return !!roll && !roll.met && !world.farm && world.act === roll.act && world.time - world.actStart >= roll.at;
}

/** D2's Blood Clan Goatman. */
export const KRAMPUS_KIND = 'goatman3';
/** Seconds past his second he waits for his look at most, then comes as its stand-in (as the thief's). */
export const KRAMPUS_ART_WAIT = 5;
/** Larger than the horde: half again a Goatman's size. */
export const KRAMPUS_SIZE = 1.5;
/** In the Blood Clan's own red: none of the gold a unique monster's drawn in (enemies.ts SPRITE_TINT), which washed it tan. */
export const KRAMPUS_TINT = 0xffffff;
/** His name on the monster bar, a unique monster's. */
export const KRAMPUS_NAME = 'Krampus';
export const KRAMPUS_ARRIVES = 'Krampus has come for you!';
/** The line over the hero as he falls: the presents found, of PRESENTS_WANTED. */
export const presentLine = (found: number, wanted: number) => (found >= wanted ? `A stolen present! (${wanted}/${wanted}) Bring them to the tree.` : `A stolen present! (${found}/${wanted})`);

/**
 * His life, in the ordinary monsters' lives on the field round him, as the thief's (thief.ts thiefLife): as much of a
 * fight in Act I on Normal as in a Terror tier. About four champions'.
 */
export const KRAMPUS_LIFE = 32;

/** How far past the screen's edge he steps in from, in world units. */
const EDGE_OUT = 40;

/**
 * Krampus comes (Game.ts, from his second): just past the screen's edge at `angle` round `eye` (where the camera looks),
 * a unique Blood Clan Goatman named Krampus, half again as large, with KRAMPUS_LIFE.
 */
export function spawnKrampusInto(world: World, eye: { x: number; y: number }, angle: number): Enemy {
  const cos = SimMath.cos(angle);
  const sin = SimMath.sin(angle);
  const { halfW, halfH } = world.view;
  const reach = Math.min(Math.abs(cos) > 1e-6 ? halfW / Math.abs(cos) : Infinity, Math.abs(sin) > 1e-6 ? halfH / Math.abs(sin) : Infinity) + EDGE_OUT;
  const lives = world.enemies.filter((o) => !o.dead && o.rank === 'normal' && !o.summoned).map((o) => o.maxLife);
  const e = spawnEnemy(world, KRAMPUS_KIND, eye.x + cos * reach, eye.y + sin * reach, { rank: 'boss', name: KRAMPUS_NAME });
  e.krampus = true;
  e.tint = KRAMPUS_TINT;
  e.life = e.maxLife = thiefLife(lives, e.maxLife) * (KRAMPUS_LIFE / THIEF_LIFE);
  e.sprite.scale.set(e.sprite.scale.x * KRAMPUS_SIZE);
  e.radius *= KRAMPUS_SIZE;
  return e;
}
