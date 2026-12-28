import { AlphaFilter, Container, Sprite, Texture } from 'pixi.js';
import type { Art } from './art.ts';
import { DEBUG } from './config.ts';
import { screenCentre } from './cull.ts';
import type { HeroView } from './heroView.ts';
import { shadowFrame } from './sprites.ts';
import type { World } from './types.ts';

// D2 casts every unit's shadow from one fixed light: it draws the unit's current frame again, flattened
// to half height and leaned up and to the left, darkened, before any unit. Measured off 1.14 screenshots,
// the shadow of a point h pixels above the feet lands h/2 higher and about 0.55h further left.
const SQUASH = 0.5;
const LEAN = 0.55;
// As a Pixi transform about the feet (the sprites' anchor): x' = x + LEAN·y, y' = SQUASH·y.
const SKEW_X = Math.atan2(LEAN, SQUASH);
const SCALE_Y = Math.hypot(LEAN, SQUASH);
const SHADOW_ALPHA = 0.5;
// Casters this far past the edge of the view still throw shadows into it (tall bosses lean a long way).
const CULL_MARGIN = 320;

/**
 * D2-style unit shadows: one black, half-transparent copy of each unit's current frame, skewed along the
 * floor. They live in their own container between the floor and the world layer, so they all draw under
 * every unit in a batch or two. Rebuilt from the world each frame out of a pool of sprites, so nothing else
 * has to create or destroy them. D2 doesn't shadow floor items (gems, gold, potions, gear) or missiles, so
 * neither does this.
 */
export class Shadows {
  /** Goes between the floor and the world layer; follows the camera like the world layer. */
  readonly view = new Container();
  /** Toggle with ?noshadows, or `game.shadows.enabled` in the dev console. */
  enabled = DEBUG.shadows;
  /** Units the world's lists don't hold that cast one too: the act's smith by its portal (HOR-489, smithView.ts). */
  casters: Sprite[] = [];
  /** Layered heroes besides the played one that cast theirs as she does: the camp's, round its bonfire (HOR-1132). */
  heroes: HeroView[] = [];
  private pool: Sprite[] = [];
  private used = 0;
  /** Stand-in shapes (no D2 art extracted) are centred rather than standing on their feet. */
  private placeholders: Set<Texture>;
  /**
   * Drawn by Pixi's Canvas2D renderer (no WebGL), which skips filters (HOR-3607): the hero's shadow fades by its own
   * alpha there, each layer by it, rather than drawing solid black.
   */
  private noFilters: boolean;
  private left = 0;
  private right = 0;
  private top = 0;
  private bottom = 0;

  constructor(art: Art, noFilters = false) {
    this.placeholders = new Set([art.player, ...Object.values(art.enemies), art.pickups.chest]);
    this.noFilters = noFilters;
  }

  render(world: World, camera: Container) {
    this.view.position.copyFrom(camera.position);
    this.view.scale.copyFrom(camera.scale);
    const previous = this.used;
    this.used = 0;
    if (this.enabled) {
      const view = world.screen ?? world.view;
      const { x, y } = screenCentre(world);
      this.left = x - view.halfW - CULL_MARGIN;
      this.right = x + view.halfW + CULL_MARGIN;
      this.top = y - view.halfH - CULL_MARGIN;
      this.bottom = y + view.halfH + CULL_MARGIN;
      for (const c of world.corpses) if (!c.dead) this.cast(c.sprite);
      for (const p of world.pickups) if (!p.dead && p.kind === 'chest') this.cast(p.sprite);
      for (const e of world.enemies) if (!e.dead) this.cast(e.sprite);
      for (const s of this.casters) if (!s.destroyed) this.cast(s);
    }
    this.castHero(world.player.sprite);
    for (const hero of this.heroes) if (!hero.destroyed) this.castHero(hero);
    // Hidden, a spare holds no frame: the art banks let a unit's sheets go once nothing on the stage holds them (HOR-994).
    for (let i = this.used; i < previous; i++) {
      this.pool[i].visible = false;
      this.pool[i].texture = Texture.EMPTY;
    }
  }

  /**
   * The layered hero casts from its shadow-flagged layers (HeroView.shadow), stacked like the hero each frame. Drawn as
   * one flattened picture so overlapping layers don't darken twice.
   */
  private castHero(hero: HeroView) {
    const shadow = hero.shadow;
    if (shadow.parent !== this.view) {
      this.view.addChild(shadow);
      shadow.tint = 0x000000;
      shadow.skew.set(SKEW_X, 0);
      if (this.noFilters) shadow.alpha = SHADOW_ALPHA;
      else shadow.filters = [new AlphaFilter({ alpha: SHADOW_ALPHA })];
    }
    shadow.visible = this.enabled && hero.visible;
    shadow.position.set(hero.x, hero.y);
    shadow.scale.set(hero.scale.x, hero.scale.y * SCALE_Y);
  }

  private cast(unit: Sprite) {
    const { x, y } = unit;
    if (!unit.visible || unit.alpha <= 0 || x < this.left || x > this.right || y < this.top || y > this.bottom) return;
    const frame = unit.texture;
    const texture = shadowFrame(frame);
    if (!texture) return;
    const shadow = this.pool[this.used] ?? this.addSprite();
    this.used++;
    shadow.texture = texture;
    if (this.placeholders.has(frame)) {
      // Cast from the bottom of the shape, where it meets the floor.
      shadow.anchor.set(unit.anchor.x, 1);
      shadow.position.set(x, y + (1 - unit.anchor.y) * frame.height * unit.scale.y);
    } else {
      shadow.anchor.copyFrom(unit.anchor);
      shadow.position.set(x, y);
    }
    shadow.scale.set(unit.scale.x, unit.scale.y * SCALE_Y);
    shadow.alpha = SHADOW_ALPHA * unit.alpha;
    shadow.visible = true;
  }

  private addSprite() {
    const sprite = new Sprite();
    sprite.tint = 0x000000;
    sprite.skew.set(SKEW_X, 0);
    this.pool.push(sprite);
    this.view.addChild(sprite);
    return sprite;
  }
}
