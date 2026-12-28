import type { MonsterMissileInfo } from './catalog.ts';
import { d2Direction, loadPackedAnim, releaseFrames, takeFrames, type Anim } from './sprites.ts';
import { d2Url } from './d2url.ts';
import { withWarlockRows } from './classes/warlockInstalled.ts';

/** A D2 missile or overlay animation (missiles.txt / overlay.txt), anchored at the missile's ground point. */
export interface MissileAnim extends Anim {
  fps: number;
  blend: 'add' | 'normal';
  /** The frames a lasting missile cycles through after its intro; null plays once. */
  loop: [number, number] | null;
  /** The missile it bursts into on impact. */
  explosion: string | null;
  /** The overlay it leaves on whatever it hits. */
  overlay: string | null;
  /** The light it casts around it (missiles.txt Light, overlay.txt Radius), or null for none. */
  light: MissileLight | null;
}

/** A D2 missile's light: radius in subtiles (the player's light radius is 13), 0xRRGGBB, and how much it wavers. */
export interface MissileLight {
  radius: number;
  color: number;
  flicker?: number;
}

export interface MissileInfo {
  file: string;
  directions: number;
  framesPerDirection: number;
  frameWidth: number;
  frameHeight: number;
  originX: number;
  originY: number;
  fps: number;
  blend: 'add' | 'normal';
  loopStart?: number;
  loopEnd?: number;
  explosion?: string;
  overlay?: string;
  /** The classes whose skills use it (skills.txt charclass); absent for missiles no class skill reaches. */
  classes?: string[];
  light?: MissileLight;
}

/**
 * The overlays D2 draws see-through (HOR-3606): it hands overlay.txt's Trans to its draw call as the draw mode, and 0, 1
 * and 2 are its very transparent, transparent and less transparent (a quarter, half and three quarters opaque). Of the
 * overlays the classes draw only Whirlwind's is one (Trans 0, 1.14d): its rings show a quarter over him. missiles.json
 * keeps Trans as additive or not (tools/extract-missiles.ts), so it's named here rather than every player extracting the
 * Missiles part (and the Sounds part that reads it) once more.
 */
const SEE_THROUGH: Record<string, number> = { whirlwind: 0.25 };

/** How much of overlay or missile `name` shows as D2 draws it (SEE_THROUGH): 1, or an overlay's see-through share. */
export const missileOpacity = (name: string) => SEE_THROUGH[name] ?? 1;

let manifest: Promise<Record<string, MissileInfo> | null> | null = null;
/** missiles.json as it came in, to read at once (classes/art.ts lockstepLook); null until then. */
let manifestIn: Record<string, MissileInfo> | null = null;
export const missileManifestIn = () => manifestIn;

/**
 * public/d2/missiles.json (tools/extract-missiles.ts): the class skills' missiles and overlays by name, sheet info only
 * (small); null if not extracted. Their art loads skill by skill (classes/art.ts).
 */
export function missileManifest() {
  manifest ??= fetch(d2Url('missiles.json'))
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, MissileInfo>>) : null))
    .then((read) => (manifestIn = withWarlockRows('missiles', read)))
    .catch(() => {
      // A request that failed is asked again by the next call, not kept as "not extracted" for the session (HOR-3890).
      manifest = null;
      return null;
    });
  return manifest;
}

/**
 * Takes one missiles.json missile's sheet (takeFrames: names sharing a file share it); let go of it with releaseSheets.
 * Rejects when the sheet doesn't load, which leaves the spell on its placeholder.
 */
export async function takeMissile(info: MissileInfo): Promise<MissileAnim> {
  const frames = await takeFrames(info).catch((error) => {
    releaseFrames(info.file);
    throw error;
  });
  return {
    frames,
    directions: info.directions,
    framesPerDirection: info.framesPerDirection,
    anchorX: info.originX / info.frameWidth,
    anchorY: info.originY / info.frameHeight,
    sheets: [info.file],
    fps: info.fps,
    blend: info.blend,
    loop: info.loopStart !== undefined && info.loopEnd !== undefined ? [info.loopStart, info.loopEnd] : null,
    explosion: info.explosion ?? null,
    overlay: info.overlay ?? null,
    light: info.light ?? null,
  };
}

/** A monster missile's (or mod overlay's) art from monster-missiles.json; null for invisible ones. */
export async function loadMonsterMissile(info: MonsterMissileInfo, scale = 1): Promise<MissileAnim | null> {
  if (!info.pages.length) return null;
  return packedMissile(await loadPackedAnim(info, scale), info);
}

/** A packed animation with a missile's playback: its own (monster-missiles.json) or a class missile's (missiles.json). */
function packedMissile(anim: Anim, info: Pick<MissileInfo, 'fps' | 'blend' | 'loopStart' | 'loopEnd' | 'explosion' | 'overlay' | 'light'>): MissileAnim {
  return {
    ...anim,
    fps: info.fps,
    blend: info.blend,
    loop: info.loopStart !== undefined && info.loopEnd !== undefined ? [info.loopStart, info.loopEnd] : null,
    explosion: info.explosion ?? null,
    overlay: info.overlay ?? null,
    light: info.light ?? null,
  };
}

const copies = new WeakMap<Record<string, MonsterMissileInfo>, Map<string, MonsterMissileInfo>>();

/**
 * The packed copy monster-missiles.json has of a missiles.json sheet, when monsters fire the same DCC: the same pixels,
 * packed tight (tools/extract-missiles.ts), its first page `sprites/monster-missiles/missiles-<cel>.png` for the class's
 * `sprites/missiles/<cel>.png`. Null when there's none, or it's cut to another length or cell.
 * Poison Nova's uniform cells (32 directions of 30 frames) are 107 MB decoded, held twice as they're cut; packed they're
 * 10 MB. An iPhone's tab was killed every time a level-up offered it (HOR-2773).
 */
export function packedCopy(info: MissileInfo, monsters: Record<string, MonsterMissileInfo> | null | undefined): MonsterMissileInfo | null {
  if (!monsters) return null;
  let byPage = copies.get(monsters);
  if (!byPage) {
    byPage = new Map();
    for (const missile of Object.values(monsters)) if (missile.pages[0]) byPage.set(missile.pages[0], missile);
    copies.set(monsters, byPage);
  }
  const copy = byPage.get(info.file.replace(/^sprites\/(missiles|overlays)\//, 'sprites/monster-missiles/$1-'));
  const same = (['directions', 'framesPerDirection', 'frameWidth', 'frameHeight', 'originX', 'originY'] as const).every((k) => copy?.[k] === info[k]);
  return copy && same ? copy : null;
}

/**
 * A missiles.json missile drawn from its packed copy (packedCopy) with its own playback; let go of it with unloadAnim.
 * Its pages are shared with the monsters that fire it, as theirs are with each other.
 */
export async function takePackedMissile(info: MissileInfo, copy: MonsterMissileInfo): Promise<MissileAnim> {
  return packedMissile(await loadPackedAnim(copy), info);
}

/** The missile direction facing along a screen-space heading: spaced on the floor, as a unit's (sprites.ts d2Direction). */
export const missileDirection = d2Direction;

/** The frame `time` seconds in: intro frames once, then the loop (shifted by `phase` frames), or held on the last frame. */
export function missileFrame(anim: MissileAnim, direction: number, time: number, phase = 0) {
  let frame = Math.max(0, Math.floor(time * anim.fps));
  if (anim.loop && frame >= anim.loop[0]) {
    const [start, end] = anim.loop;
    frame = start + ((frame - start + phase) % (end - start + 1));
  } else {
    frame = Math.min(frame, anim.framesPerDirection - 1);
  }
  return anim.frames[direction][frame];
}

/** Seconds a one-shot animation takes to play through. */
export function missileDuration(anim: MissileAnim) {
  return anim.framesPerDirection / anim.fps;
}
