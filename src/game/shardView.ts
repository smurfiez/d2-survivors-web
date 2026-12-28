// The Shattered Light on the field (HOR-3194, shards.ts's rules): the act's Worldstone Shard, if it has one, laid where
// and when the run's seed says, a sliver of pale light with a soft glow and a faint hum within a screen of it; no mark
// on the automap and no glint past the screen. Walking onto it takes it, like gold: its line over the hero's head, D2's
// quest chime, and the save's count goes up at once (quests.ts takeShard), so a death or a closed tab keeps it. It's
// quest progress, not an item: no cell, no floor label, nothing the floor's sweeps or a Telekinesis pull touch.
//
// Its look is D2's own: a Perfect Diamond's floor art (items.json's gems, art.ts Art.gems), tinted pale, with an
// additive glow of the same picture round it and a light on the floor (lighting.ts). What makes it read through a
// crowded fight (HOR-4928): a beam of silver light coming down onto it, D2's gleam (the star of light that catches on a
// Paladin's Holy Shield, missiles.txt sanctuarybolt, gleam.dc6) twinkling on it and up the beam, and a wider light, as a
// lit object's. The beam shows only while the shard is on the screen, so it never gives it away from past the edge.
// Shards 6-10 are guarded: a champion pack of the area's monsters comes up round one as the hero nears it (stage.ts
// Director.guardPack).
import { SimMath } from './simMath.ts';
import { Graphics, Sprite } from 'pixi.js';
import { floorDistance, type Spot } from './actPortal.ts';
import { loadSounds, play } from './audio.ts';
import { GROUND_Z } from './config.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { missileManifest, takeMissile, type MissileAnim, type MissileLight } from './missiles.ts';
import { along, lineSeconds, screensOff, SHARD_COUNT, shardBand, shardLine, shardPlan, type ShardPlace, type ShardPlan } from './shards.ts';
import type { World } from './types.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/** The sounds it plays (audio.json): the Cairn Stones' hum, D2's quest chime as it's taken. */
export const SHARD_SOUNDS = ['cairn.stone3', 'quest.done'];
/** The hum: a Cairn Stone's loop, again each time it ends, louder the nearer she is, heard within a screen. */
const HUM = 'cairn.stone3';
const HUM_EVERY = 2;
const HUM_VOLUME = 0.32;
const HUM_REACH = 1;
/** Within this many screens it's settled onto open ground she can reach (Host.clear): the scenery round it is laid by then. */
const SETTLE_REACH = 0.95;
/** Within this many screens of a guarded shard (6-10), its champion pack comes up round it. */
const GUARD_REACH = 1.2;
/** She takes it standing this near, in subtiles of the floor: walking onto it, as onto gold. */
const TAKE_REACH = 2.2;
/** The Perfect Diamond's floor art among the gems (art.ts Art.gems: chipped sapphire, flawed emerald, ruby, perfect diamond...). */
const DIAMOND = 3;
/** Pale, a little blue: light rather than a gem. */
const TINT = 0xe4ecff;
/** It stands up off the floor, narrower than a gem lies: a sliver, not a stone. */
const SLIVER = { x: 0.9, y: 1.45 };
/** Its shimmer: the same picture larger, added over it, breathing between these. */
const GLOW_SCALE = 1.5;
const GLOW_ALPHA: readonly [number, number] = [0.5, 1];
const GLOW_RATE = 1.6;
/** Its light on the floor, in subtiles and colour: a pale pool round it, as wide as a lit brazier's (lighting.ts). */
export const SHARD_LIGHT: MissileLight = { radius: 9, color: 0xd0dcff };
/** D2's gleam (missiles.json), the twinkle that catches on it. */
const GLEAM = 'sanctuarybolt';
/** A gleam every this many seconds or so, this much larger than D2 draws it on a shield. */
const GLEAM_EVERY: readonly [number, number] = [0.25, 0.5];
const GLEAM_SCALE: readonly [number, number] = [2.2, 3];
/** Where on it a gleam catches: on its edge, round an ellipse this wide and tall from its middle (world units), where it shows against the ground. */
const GLEAM_EDGE = { x: 9, y: 17 };
/** One gleam in this many catches up the beam instead, as high as this share of it. */
const BEAM_GLEAMS = 3;
const BEAM_GLEAM_REACH = 0.6;
/**
 * The beam coming down onto it, silver: this tall (world units) over its middle, fading out upward; bands of light this
 * wide, each this bright at its foot, the narrow core brightest, added over one another so its edges are soft.
 */
const BEAM_COLOR = 0xdce4f4;
const BEAM_HEIGHT = 260;
const BEAM_BANDS: readonly { width: number; alpha: number }[] = [
  { width: 44, alpha: 0.07 },
  { width: 28, alpha: 0.1 },
  { width: 16, alpha: 0.14 },
  { width: 7, alpha: 0.22 },
];
/** Its steps up: drawn in this many, each a little fainter. */
const BEAM_STEPS = 32;
/** How bright the beam is as the shard's glow breathes, low to high. */
const BEAM_ALPHA: readonly [number, number] = [0.75, 1];
/** It fades out over this much (world units) as the shard nears the screen's edge, gone once it's past it. */
const BEAM_EDGE = 40;
/** Its line over her head: this far over where she stands, wrapped this wide, as D2 wraps overhead text (campView.ts). */
const LINE_HEIGHT = 112;
const LINE_WIDTH = 300;
/** Over the floor's item names, as a unit's name (smithView.ts NAME_Z). */
const LINE_Z = 100_002;
/** ?shard's (dev builds): it lies this many screens off from the act's first second. */
const NEAR = 0.2;

/** What the run does for it: Game's. */
export interface ShardHost {
  /** Where the run is, or null where no shard lies (the Moo Moo Farm, Tristram). */
  place(): ShardPlace | null;
  /** The run's seed (RunCounters.light). */
  seed(): number;
  /** The shards the save has found (0-10). */
  found(): number;
  /** Takes the shard: the save's count after it, written at once; null in a run that counts for nothing (a dev build). */
  take(): number | null;
  /** (x, y), or the nearest open ground she can walk to (World.clearOfProps). */
  clear(at: Spot): Spot;
  /** A champion pack of the area's monsters round `at` (Director.guardPack). */
  guard(at: Spot): void;
  /** ?shard (dev builds): the next shard lies beside her from the act's start, whatever its act or odds. */
  near?: boolean;
}

/** The act's shard, from its plan to its taking. One a run, kept by Game; each act (or tier) plans its own. */
export class ShardScene {
  private readonly host: ShardHost;
  /** The act it was planned for: its act, difficulty and tier. */
  private key = '';
  private plan: ShardPlan | null = null;
  /** Where it lies once its moment has come; settled onto open ground as she nears it. */
  private spot: Spot | null = null;
  private settled = false;
  private guarded = false;
  private taken = false;
  private sprite: Sprite | null = null;
  private glow: Sprite | null = null;
  private beam: Graphics | null = null;
  /** Its gleams now twinkling, each with its age; the next one in this many seconds. */
  private gleams: { sprite: Sprite; age: number }[] = [];
  private gleamIn = 0;
  private time = 0;
  private humIn = 0;
  private line: { label: WorldLabel; left: number } | null = null;

  constructor(host: ShardHost) {
    this.host = host;
  }

  /** Where it lies, once laid and not taken (for the tests and the dev console). */
  get at(): Spot | null {
    return this.spot && !this.taken ? { ...this.spot } : null;
  }

  /** The act's plan, if it has a shard (for the tests and the dev console). */
  get planned(): ShardPlan | null {
    return this.plan;
  }

  /** Its light on the floor while it lies there in view (lighting.ts beacons). */
  light(): { x: number; y: number; light: MissileLight } | null {
    return this.sprite?.visible && this.spot ? { x: this.spot.x, y: this.spot.y, light: SHARD_LIGHT } : null;
  }

  update(world: World, dt: number) {
    this.time += dt;
    this.tickLine(dt);
    const place = world.farm || world.tristram ? null : this.host.place();
    // Away in the Moo Moo Farm or Tristram, the act's shard waits where it lay, unseen.
    if (!place) {
      if (this.sprite) this.sprite.visible = this.glow!.visible = this.beam!.visible = false;
      return;
    }
    // Within a run each act comes once on each difficulty (past Baal, the next difficulty's), its clock going on from
    // where it was after the farm or Tristram: a new run begins with remove().
    const key = `${place.act}:${place.difficulty}:${place.tier}`;
    if (key !== this.key) this.begin(key, place);
    const plan = this.plan;
    if (!plan || this.taken) return;
    const { player } = world;
    if (!this.spot) {
      if (world.time - world.actStart < (this.host.near ? 0 : plan.at)) return;
      this.spot = along(player, this.host.near ? { angle: plan.angle, screens: NEAR } : plan);
    }
    const off = screensOff(player, this.spot);
    if (!this.settled && off < SETTLE_REACH) {
      this.spot = this.host.clear(this.spot);
      this.settled = true;
      this.draw(world);
    }
    if (this.sprite) this.sprite.visible = this.glow!.visible = this.beam!.visible = this.settled;
    this.breathe(world);
    if (this.settled) this.twinkle(world, dt);
    if (plan.guarded && !this.guarded && off < GUARD_REACH) {
      this.guarded = true;
      this.host.guard(this.spot);
    }
    this.hum(off, dt);
    if (this.settled && player.life > 0 && floorDistance(player.x - this.spot.x, player.y - this.spot.y) <= TAKE_REACH) this.take(world);
  }

  /** A new act or tier: the last one's shard goes, and this one's is planned. */
  private begin(key: string, place: ShardPlace) {
    this.removeShard();
    this.key = key;
    this.spot = null;
    this.settled = this.guarded = this.taken = false;
    this.humIn = 0;
    const found = this.host.found();
    this.plan = shardPlan(this.host.seed(), place, found);
    // ?shard: the next one beside her, whatever its act or odds.
    if (!this.plan && this.host.near && found < SHARD_COUNT) this.plan = { shard: found + 1, at: 0, angle: -Math.PI / 4, screens: NEAR, guarded: shardBand(found + 1).guarded };
    if (this.plan) {
      loadSounds((sound) => SHARD_SOUNDS.includes(sound));
      loadGleam();
    }
  }

  private draw(world: World) {
    const texture = world.art.gems[Math.min(DIAMOND, world.art.gems.length - 1)];
    const at = this.spot!;
    const glow = new Sprite(texture);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = TINT;
    glow.scale.set(GLOW_SCALE * SLIVER.x, GLOW_SCALE * SLIVER.y);
    glow.position.set(at.x, at.y);
    glow.zIndex = GROUND_Z + 11;
    const sprite = new Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.tint = TINT;
    sprite.scale.set(SLIVER.x, SLIVER.y);
    sprite.position.set(at.x, at.y);
    sprite.zIndex = GROUND_Z + 12;
    // The beam: bands of silver over one another, each fading out upward step by step, lit through the units by it.
    const beam = new Graphics();
    for (const band of BEAM_BANDS) {
      for (let i = 0; i < BEAM_STEPS; i++) {
        const fade = SimMath.pow(1 - i / BEAM_STEPS, 1.6);
        beam.rect(-band.width / 2, -((i + 1) * BEAM_HEIGHT) / BEAM_STEPS, band.width, BEAM_HEIGHT / BEAM_STEPS).fill({ color: BEAM_COLOR, alpha: band.alpha * fade });
      }
    }
    beam.blendMode = 'add';
    beam.position.set(at.x, at.y);
    beam.zIndex = at.y;
    world.layer.addChild(glow, sprite, beam);
    this.glow = glow;
    this.sprite = sprite;
    this.beam = beam;
  }

  /** The glow breathes, the shard shimmers and the beam brightens with it; the beam fades out at the screen's edge. */
  private breathe(world: World) {
    if (!this.glow || this.glow.destroyed) return;
    const t = (SimMath.sin(this.time * GLOW_RATE * Math.PI) + 1) / 2;
    this.glow.alpha = GLOW_ALPHA[0] + (GLOW_ALPHA[1] - GLOW_ALPHA[0]) * t;
    const grow = GLOW_SCALE * (0.94 + 0.12 * t);
    this.glow.scale.set(grow * SLIVER.x, grow * SLIVER.y);
    // Seen only while the shard is: it rises from it, so past the bottom or a side of the view it would point to it.
    // The screen's own view (HOR-1650): the beam is only seen.
    const view = world.screen ?? world.view;
    const eye = view.eye ?? world.player;
    const at = this.spot!;
    const inside = Math.min(eye.y + view.halfH - at.y, view.halfW - Math.abs(at.x - eye.x));
    const edge = Math.max(0, Math.min(1, inside / BEAM_EDGE));
    this.beam!.alpha = (BEAM_ALPHA[0] + (BEAM_ALPHA[1] - BEAM_ALPHA[0]) * t) * edge;
  }

  /** D2's gleam catches on it now and then, at a point of it, and plays out once. */
  private twinkle(world: World, dt: number) {
    for (const g of this.gleams) {
      g.age += dt;
      const anim = gleam!;
      const frame = Math.floor(g.age * anim.fps);
      if (frame < anim.framesPerDirection) g.sprite.texture = anim.frames[0][frame];
      else g.sprite.destroy();
    }
    this.gleams = this.gleams.filter((g) => !g.sprite.destroyed);
    this.gleamIn -= dt;
    if (!gleam || this.gleamIn > 0) return;
    this.gleamIn = between(GLEAM_EVERY);
    const at = this.spot!;
    const sprite = new Sprite(gleam.frames[0][0]);
    sprite.anchor.set(gleam.anchorX, gleam.anchorY);
    sprite.blendMode = gleam.blend;
    sprite.scale.set(between(GLEAM_SCALE));
    if (cosmeticRandom() * BEAM_GLEAMS < 1) {
      // Up the beam, where it's seen only as the beam is.
      sprite.position.set(at.x + (cosmeticRandom() - 0.5) * BEAM_BANDS[1].width, at.y - cosmeticRandom() * BEAM_GLEAM_REACH * BEAM_HEIGHT);
      sprite.zIndex = at.y;
      sprite.alpha = this.beam!.alpha;
    } else {
      const round = cosmeticRandom() * 2 * Math.PI;
      sprite.position.set(at.x + SimMath.cos(round) * GLEAM_EDGE.x, at.y + SimMath.sin(round) * GLEAM_EDGE.y);
      sprite.zIndex = GROUND_Z + 13;
    }
    world.layer.addChild(sprite);
    this.gleams.push({ sprite, age: 0 });
  }

  /** Its hum within a screen, louder the nearer she is: the cue to go and look. */
  private hum(off: number, dt: number) {
    this.humIn -= dt;
    if (off >= HUM_REACH || this.humIn > 0) return;
    this.humIn = HUM_EVERY;
    const near = 1 - off / HUM_REACH;
    play(HUM, { volume: HUM_VOLUME * near * near });
  }

  /** She walks onto it: the count goes up in the save, its line goes up over her, and it's gone from the field. */
  private take(world: World) {
    this.taken = true;
    const count = this.host.take();
    const shown = count ?? this.host.found() + 1;
    play('quest.done');
    this.say(world, shardLine(shown), this.spot!);
    this.removeShard();
  }

  /** `text` over her head where she stands, for long enough to read it. */
  private say(world: World, text: string, at: Spot) {
    this.line?.label.destroy();
    const label = worldLabel(text, 'white', LINE_WIDTH);
    label.position.set(at.x, at.y - LINE_HEIGHT);
    label.zIndex = LINE_Z;
    world.layer.addChild(label);
    this.line = { label, left: lineSeconds(text) };
  }

  /** The line over her head, for the tests and the tools. */
  get saying(): string | null {
    return this.line && !this.line.label.destroyed ? 'up' : null;
  }

  private tickLine(dt: number) {
    const line = this.line;
    if (!line) return;
    line.left -= dt;
    if (line.left > 0 && !line.label.destroyed) return;
    if (!line.label.destroyed) line.label.destroy();
    this.line = null;
  }

  private removeShard() {
    for (const piece of [this.sprite, this.glow, this.beam, ...this.gleams.map((g) => g.sprite)]) if (piece && !piece.destroyed) piece.destroy();
    this.sprite = this.glow = this.beam = null;
    this.gleams = [];
  }

  /** The run is over (a new one, or the menu): everything of it goes. */
  remove() {
    this.removeShard();
    if (this.line && !this.line.label.destroyed) this.line.label.destroy();
    this.line = null;
    this.key = '';
    this.plan = null;
  }
}

/** D2's gleam, loaded once a page as a shard is first planned (no skill's art bank holds it for every class); null till then. */
let gleam: MissileAnim | null = null;
let gleamLoading = false;
function loadGleam() {
  if (gleamLoading) return;
  gleamLoading = true;
  void missileManifest()
    .then((manifest) => manifest?.[GLEAM])
    .then((info) => (info ? takeMissile(info) : null))
    .then((anim) => void (gleam = anim))
    .catch(() => {});
}

/** A random number between the two, cosmetic. */
const between = ([from, to]: readonly [number, number]) => from + (to - from) * cosmeticRandom();
