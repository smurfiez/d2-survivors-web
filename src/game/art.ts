import { Graphics, Rectangle, type Renderer, type Texture } from 'pixi.js';
import { loadStandIn, type D2Assets } from './assets.ts';
import { PHONE } from './config.ts';
import { takeLateItemArt, type ItemArt } from './itemArt.ts';
import type { MissileAnim } from './missiles.ts';
import type { AnimSet } from './sprites.ts';
import type { FallbackKind } from './bestiary.ts';
import type { PickupKind } from './types.ts';

/** Every texture the game draws. Placeholder shapes for now; the D2 sprite loader will fill the same slots. */
export interface Art {
  player: Texture;
  /** Placeholder monster shapes, drawn white so each monster's tint colours it. */
  enemies: Record<FallbackKind, Texture>;
  /** Placeholder projectile shapes by projectile kind, with `default` for kinds that have none. */
  projectiles: Record<string, Texture>;
  pickups: Record<Exclude<PickupKind, 'xp'>, Texture>;
  /** XP gem tiers, smallest first (pickups.ts GEM_TIERS): four, or nine from an extraction since HOR-893. */
  gems: Texture[];
  /** Real D2 item art (inventory icons, drop animations), when extracted. */
  items: ItemArt | null;
  /** One 160×80 isometric floor tile, D2's tile size. */
  groundTile: Texture;
  /** Real D2 animations by unit (fallback monster kinds) and object ('barrel', 'urn', 'chest', 'sparklyChest'), when extracted. The hero's are in classes/art.ts. */
  anims: Record<string, AnimSet>;
  /**
   * Real D2 spell art by missiles.txt or overlay.txt name, when extracted; shapes stand in otherwise. The playing
   * class's come and go with its build (classes/art.ts); monsters' are added and dropped by the act's MonsterBank.
   */
  missiles: Record<string, MissileAnim>;
  /** The playing class's summons by classes.json unit (skeleton, clayGolem...), loaded with the skills that raise them (classes/art.ts). */
  summons: Record<string, AnimSet>;
  /**
   * Fetches hand-tuned stand-in `name`'s sheets into `anims`, the first time it's asked for: when a monster of its kind
   * spawns before its own D2 look is in (enemies.ts), which it draws for. Most sessions never need one, and all of them
   * are several MB to download (HOR-196), so each comes alone, as its kind first needs it (HOR-706). Never on a phone
   * (HOR-93): it draws the placeholder shape.
   */
  standIns(name: string): void;
}

const OUTLINE = { width: 2, color: 0x000000, alpha: 0.6 };

const body = (r: number) => new Graphics().circle(0, 0, r).fill(0xffffff).stroke(OUTLINE);

const flask = (color: number) =>
  new Graphics().rect(-2, -7, 4, 4).fill(0xcbbca0).circle(0, 1, 5).fill(color).stroke({ width: 1, color: 0x000000 });

const gem = (r: number, color: number) =>
  new Graphics()
    .poly([0, -r, r * 0.8, 0, 0, r, -r * 0.8, 0])
    .fill(color)
    .stroke({ width: 1, color: 0xffffff, alpha: 0.8 });

export function createArt(renderer: Renderer, assets: D2Assets): Art {
  const bake = (g: Graphics, frame?: Rectangle) => renderer.generateTexture(frame ? { target: g, frame } : g);
  const anims: Record<string, AnimSet> = { ...assets.units, ...assets.items?.objects };
  const items = assets.items;
  const gems =
    (items?.gems.length ?? 0) >= 4 ? items!.gems : [bake(gem(4, 0x5a8cff)), bake(gem(5, 0x4fd05a)), bake(gem(6, 0xe0443a)), bake(gem(8, 0xf2f2ff))];
  // Item art that failed at load and came in on a later try (HOR-5890): the next gem, barrel or chest draws it.
  if (items) items.onLate = () => takeLateItemArt(items, gems, anims);

  return {
    player: bake(new Graphics().circle(0, 0, 12).fill(0xd8c8f0).stroke({ width: 2, color: 0x3b2f1e })),
    enemies: {
      fallen: bake(body(10)),
      quillRat: bake(new Graphics().ellipse(0, 0, 11, 8).fill(0xffffff).stroke(OUTLINE)),
      zombie: bake(body(14)),
      skeleton: bake(body(11)),
      bloodHawk: bake(new Graphics().poly([-10, -7, 10, 0, -10, 7, -5, 0]).fill(0xffffff).stroke(OUTLINE)),
      corruptRogue: bake(body(11)),
      goatman: bake(body(13)),
      brute: bake(body(20)),
      andariel: bake(body(20)),
      duriel: bake(body(26)),
      mephisto: bake(body(22)),
      baal: bake(body(26)),
      diablo: bake(
        new Graphics()
          .poly([0, -34, 9, -18, 26, -22, 18, -6, 30, 6, 14, 10, 12, 28, 0, 16, -12, 28, -14, 10, -30, 6, -18, -6, -26, -22, -9, -18])
          .fill(0xffffff)
          .stroke(OUTLINE),
      ),
      barrel: bake(new Graphics().roundRect(-9, -11, 18, 22, 4).fill(0xffffff).stroke(OUTLINE)),
      urn: bake(new Graphics().ellipse(0, 0, 8, 11).fill(0xffffff).stroke(OUTLINE)),
      container: bake(new Graphics().roundRect(-10, -7, 20, 14, 2).fill(0xffffff).stroke(OUTLINE)),
    },
    projectiles: {
      default: bake(new Graphics().circle(0, 0, 4).fill(0xe8e0c8).circle(0, 0, 2).fill(0xffffff)),
      fireBolt: bake(new Graphics().ellipse(0, 0, 9, 4).fill(0xff7a1a).ellipse(2, 0, 5, 2).fill(0xffe08a)),
      iceBolt: bake(new Graphics().ellipse(0, 0, 8, 3).fill(0x8fd0ff).ellipse(2, 0, 4, 1.5).fill(0xffffff)),
      chargedBolt: bake(new Graphics().circle(0, 0, 3.5).fill(0xbfe6ff).circle(0, 0, 1.5).fill(0xffffff)),
      frozenOrb: bake(new Graphics().circle(0, 0, 9).fill({ color: 0x7fc8ff, alpha: 0.9 }).circle(0, 0, 4).fill(0xffffff)),
      iceShard: bake(new Graphics().ellipse(0, 0, 5, 2).fill(0xcfeaff)),
    },
    pickups: {
      potion: bake(flask(0xd02020)),
      rejuvenation: bake(flask(0x9a3ad0)),
      mana: bake(flask(0x2040d0)),
      gold: bake(new Graphics().circle(0, 0, 4).fill(0xe8c547).stroke({ width: 1, color: 0x6a5410 })),
      scroll: bake(new Graphics().rect(-6, -3, 12, 6).fill(0xe8dcb0).stroke({ width: 1, color: 0x5a4a2a })),
      item: bake(new Graphics().roundRect(-5, -6, 10, 12, 2).fill(0xffffff).stroke({ width: 1, color: 0x000000 })),
      chest: bake(
        new Graphics()
          .rect(-11, -8, 22, 16)
          .fill(0x7a4a1e)
          .rect(-11, -2, 22, 3)
          .fill(0xe8c547)
          .stroke({ width: 2, color: 0x000000, alpha: 0.7 }),
      ),
    },
    gems,
    items,
    groundTile: bake(
      new Graphics()
        .rect(0, 0, 160, 80)
        .fill(0x231d14)
        .poly([80, 0, 160, 40, 80, 80, 0, 40])
        .fill(0x262016)
        .stroke({ width: 1, color: 0x30281b }),
      new Rectangle(0, 0, 160, 80),
    ),
    anims,
    missiles: assets.missiles,
    summons: {},
    standIns: (name) => {
      if (PHONE || anims[name]) return;
      void loadStandIn(name).then((set) => {
        if (set) anims[name] = set;
      });
    },
  };
}
