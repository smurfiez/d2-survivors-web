// The Search for Cain in a run (HOR-1634, cainSearch.ts's rules): what stands on the field and what it does. The Tree
// of Inifuss where Treehead fell, the Cairn Stones where Rakanishu fell and the red portal they open, then in Tristram
// the gibbet, Cain stepping out of it and his walk into his own portal. Each in D2's art: scenery.json's `quest`
// objects (HOR-1632, Scenery.questArt) and npcs.json's cain2 (his idle and walk); a plain shape where the extraction
// hasn't them. Game.ts makes one an Act I (startSearch) and does what it asks (SearchHost).
import { SimMath } from './simMath.ts';
import { Container, Graphics, Sprite } from 'pixi.js';
import { PORTAL_OPENING } from './actPortal.ts';
import { addAudio, loadSounds, play } from './audio.ts';
import { CairnStones, Gibbet, GIBBET_AHEAD, SearchWatch, STONES, stonesAt, stonesClear, stoneSpots, type SearchFinds } from './cainSearch.ts';
import { d2Url } from './d2url.ts';
import { schedule } from './effects.ts';
import { Portal } from './portal.ts';
import { GROUND_Z } from './config.ts';
import type { PropArt, QuestArt, QuestRoom } from './scenery.ts';
import { animFrame, d2Direction, loadAnim, type Anim, type SheetInfo } from './sprites.ts';
import type { World } from './types.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/** The sounds it plays (audio.json, HOR-1632's; not among a run's own): loaded as an Act I that plays it begins. */
export const SEARCH_SOUNDS = ['cairn.stone1', 'cairn.stone2', 'cairn.stone3', 'cairn.stone4', 'cairn.stone5', 'cairn.success', 'gibbet.drop', 'gibbet.impact', 'quest.done'];
/** Cain's thanks in Tristram, A1Q4RescuedByHeroCain: one of the Town part's voices (town.json, cain.rescued). */
export const CAIN_RESCUED = 'cain.rescued';
/** What he says as he steps out, over his head: D2's line (A1Q4RescuedByHeroCain), its last words. */
export const CAIN_THANKS = 'I thank you, friend, for coming to my aid.';
/** Over the red portal the stones open, as D2 names it. */
export const TO_TRISTRAM = 'To Tristram';

/** Seconds after the gibbet's fall that Cain says his thanks, opens his portal and walks into it. */
const THANKS_AT = 0.4;
const CAIN_PORTAL_AT = 2.6;
/** Where he stands out of the gibbet, off its feet: where objects.txt Gibbet's ON frame draws him. */
const CAIN_OUT = { x: 16, y: 28 };
/** He walks this fast to his portal (world units a second), and it stands this far off his gibbet. */
const CAIN_SPEED = 60;
const CAIN_PORTAL_OFF = { x: 64, y: -36 };
/** Over the floor's item names, as a unit's name (smithView.ts NAME_Z). */
const NAME_Z = 100_001;
/** How long a line over Cain's head stays. */
const SAY_FOR = 4;
/** A lit stone's still shape, where the stones' art isn't in: the gold of their lit glow. */
const LIT_STONE = 0xffd070;

/** What the run does for the quest: Game's. */
export interface SearchHost extends SearchFinds {
  /** The Scroll of Inifuss laid at the Tree's foot, as an item on the floor (pickups.ts layItem). */
  layScroll(x: number, y: number): void;
  /** `spot` moved out of any blocking prop (Game.clearSpot): a portal in a statue can't be walked into. */
  clearSpot(spot: { x: number; y: number }): { x: number; y: number };
  /**
   * Whether she can walk up to a Cairn Stone standing at (x, y) and light it: not inside a bush, nor in a pocket of rocks
   * (HOR-8402, Scenery.reachableSpot). Absent where nothing blocks (tests, tools).
   */
  stoneReach?(x: number, y: number): boolean;
  /** How much standing scenery is round (x, y): the gibbet hangs where little hides it (Scenery.standingNear). */
  crowded(x: number, y: number): number;
  /** Where Tristram's map has the Gibbet (HOR-2032, its preset spot), or null on the grass of an older extraction. */
  gibbetAt(): { x: number; y: number } | null;
  /** A banner's line. */
  banner(text: string): void;
  /** The hero's own line for the quest's moments (audio.json voice.<class>.act1FindTree, ...). */
  speak(moment: 'act1FindTree' | 'act1FindCairn' | 'act1FindTristram' | 'act1RescueCain'): void;
  /** The gibbet has dropped open: the quest's credit at once, the Key used up (Game.cainFreed). */
  freed(): void;
  /** Cain is through his portal: Tristram's portal back opens (Game.cainGone). */
  gone(): void;
}

/** One D2 object's mode on the field, played at its rate, or a still shape where its art isn't in. */
class Prop {
  readonly sprite = new Sprite();
  private glow: Sprite | null = null;
  private art: PropArt | null = null;
  private time = 0;
  private loop = true;
  private reverse = false;
  private placeholder: Graphics | null;
  private readonly layer: Container;
  readonly x: number;
  readonly y: number;

  constructor(layer: Container, x: number, y: number, shape: Graphics | null) {
    this.layer = layer;
    this.x = x;
    this.y = y;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    this.sprite.visible = false;
    layer.addChild(this.sprite);
    this.placeholder = shape;
    if (shape) {
      shape.position.set(x, y);
      shape.zIndex = y;
      layer.addChild(shape);
    }
  }

  /** Without its art (own files older than it, HOR-2292), the still shape lit up instead: a stone she has lit. */
  light() {
    if (this.placeholder && !this.placeholder.destroyed) this.placeholder.tint = LIT_STONE;
  }

  /** Plays `art` from its first frame (its last, `reverse`), looping or holding its end. */
  show(art: PropArt | null | undefined, loop = true, reverse = false) {
    if (!art || this.sprite.destroyed) return;
    this.art = art;
    this.loop = loop;
    this.reverse = reverse;
    this.time = 0;
    this.placeholder?.destroy();
    this.placeholder = null;
    this.sprite.anchor.set(art.anchorX, art.anchorY);
    this.sprite.visible = true;
    this.glow?.destroy();
    this.glow = null;
    if (art.glow) {
      const glow = new Sprite(art.glow.frames[0]);
      glow.anchor.set(art.glow.anchorX, art.glow.anchorY);
      glow.blendMode = 'add';
      glow.position.set(this.x, this.y);
      glow.zIndex = this.y + 1;
      this.layer.addChild(glow);
      this.glow = glow;
    }
    this.update(0);
  }

  /** Seconds the mode in play lasts: its frames at its rate. */
  get length() {
    const art = this.art;
    return art && art.fps > 0 ? art.frames.length / art.fps : 0;
  }

  update(dt: number) {
    const art = this.art;
    if (!art || this.sprite.destroyed) return;
    this.time += dt;
    const pick = (a: PropArt) => {
      const n = a.frames.length;
      let f = a.fps > 0 ? Math.floor(this.time * a.fps) : 0;
      f = this.loop ? f % n : Math.min(f, n - 1);
      return a.frames[this.reverse ? n - 1 - f : f];
    };
    this.sprite.texture = pick(art);
    if (this.glow && art.glow) this.glow.texture = pick(art.glow);
  }

  remove() {
    for (const piece of [this.sprite, this.glow, this.placeholder]) if (piece && !piece.destroyed) piece.destroy();
    this.glow = null;
    this.placeholder = null;
  }
}

let npcSheets: Promise<Record<string, Record<string, SheetInfo>> | null> | null = null;
const cainAnims = new Map<string, Promise<Anim | null>>();

/** Cain's idle or walk (npcs.json cain2, HOR-1632), fetched once and kept; null without the extraction. */
export function cainArt(mode: 'NU' | 'WL'): Promise<Anim | null> {
  npcSheets ??= fetch(d2Url('npcs.json'))
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  let anim = cainAnims.get(mode);
  if (!anim) {
    anim = npcSheets.then((sheets) => {
      const info = sheets?.cain2?.[mode];
      return info ? loadAnim(info).catch(() => null) : null;
    });
    cainAnims.set(mode, anim);
  }
  return anim;
}

let cainVoice: Promise<void> | null = null;

/** Cain's thanks joins the game's sounds from the Town part's voices (town.json), once, where a run began without the camp. */
function loadCainVoice() {
  cainVoice ??= fetch(d2Url('town.json'))
    .then((response) => (response.ok ? response.json() : null))
    .then((manifest: { voices?: Record<string, { volume: number; variants: { file: string }[] }> } | null) => {
      const voice = manifest?.voices?.[CAIN_RESCUED];
      if (!voice) return;
      addAudio({ sounds: { [CAIN_RESCUED]: voice }, music: {} });
      loadSounds((key) => key === CAIN_RESCUED);
    })
    .catch(() => undefined);
  return cainVoice;
}

/** Deckard Cain out of his gibbet: his idle while he thanks her, then his walk into his portal, and gone. */
class CainView {
  readonly sprite = new Sprite();
  x: number;
  y: number;
  private idle: Anim | null = null;
  private walk: Anim | null = null;
  private time = 0;
  private to: { x: number; y: number } | null = null;
  private line: { label: WorldLabel; left: number } | null = null;
  private placeholder: Graphics | null = null;
  gone = false;
  private readonly layer: Container;

  constructor(layer: Container, x: number, y: number) {
    this.layer = layer;
    this.x = x;
    this.y = y;
    this.sprite.visible = false;
    layer.addChild(this.sprite);
    const shape = new Graphics().ellipse(0, -30, 10, 28).fill({ color: 0x6a5a48, alpha: 0.9 }).circle(0, -62, 8).fill({ color: 0xc8b090 });
    layer.addChild(shape);
    this.placeholder = shape;
    void Promise.all([cainArt('NU'), cainArt('WL')]).then(([idle, walk]) => {
      if (this.gone || !idle) return;
      this.idle = idle;
      this.walk = walk;
      this.placeholder?.destroy();
      this.placeholder = null;
      this.sprite.visible = true;
    });
    this.place();
  }

  private place() {
    for (const piece of [this.sprite, this.placeholder]) {
      if (!piece || piece.destroyed) continue;
      piece.position.set(this.x, this.y);
      piece.zIndex = this.y;
    }
    if (this.line && !this.line.label.destroyed) this.line.label.position.set(this.x, this.y - 92);
  }

  /** A line over his head for a few seconds, in D2's overhead white. */
  say(text: string) {
    this.line?.label.destroy();
    const label = worldLabel(text);
    label.zIndex = NAME_Z;
    this.layer.addChild(label);
    this.line = { label, left: SAY_FOR };
    this.place();
  }

  /** Off to `to`, his portal. */
  walkTo(to: { x: number; y: number }) {
    this.to = to;
  }

  /** True once he's reached where he was walking. */
  update(world: World, dt: number): boolean {
    if (this.gone) return false;
    this.time += dt;
    let arrived = false;
    let facing = { x: world.player.x - this.x, y: world.player.y - this.y };
    if (this.to) {
      const dx = this.to.x - this.x;
      const dy = this.to.y - this.y;
      const d = SimMath.hypot(dx, dy);
      const step = CAIN_SPEED * dt;
      facing = { x: dx, y: dy };
      if (d <= step) {
        this.x = this.to.x;
        this.y = this.to.y;
        this.to = null;
        arrived = true;
      } else {
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
      }
    }
    const anim = this.to && this.walk ? this.walk : this.idle;
    if (anim) {
      this.sprite.anchor.set(anim.anchorX, anim.anchorY);
      this.sprite.texture = animFrame(anim, d2Direction(facing.x, facing.y, anim.directions), this.time, anim === this.walk ? 12.5 : (anim.fps ?? 12.5));
    }
    if (this.line) {
      this.line.left -= dt;
      if (this.line.left <= 0) {
        this.line.label.destroy();
        this.line = null;
      }
    }
    this.place();
    return arrived;
  }

  remove() {
    this.gone = true;
    for (const piece of [this.sprite, this.placeholder, this.line?.label]) if (piece && !piece.destroyed) piece.destroy();
    this.line = null;
  }
}

/** Cain's rescue as it plays out from the gibbet's fall, in seconds. */
interface Rescue {
  time: number;
  gibbet: Prop;
  cain: CainView | null;
  portal: Prop | null;
  /** His portal closing behind him (its opening played backwards), and when it's gone. */
  closingAt: number | null;
  told: boolean;
}

/**
 * The quest's part of a run (HOR-1634): one an Act I, made as the run comes into it (Game.startSearch). In Act I, the
 * falls it watches (SearchWatch) and what they leave; in Tristram, the gibbet and Cain.
 */
export class SearchScene {
  private readonly watch: SearchWatch;
  private art: QuestArt | null = null;
  private tree: Prop | null = null;
  private stones: { logic: CairnStones; props: Prop[]; tiles: Sprite[] } | null = null;
  /** D2's Cairn Stones room (HOR-4956), laid under the stones as they rise; null till it's in, or without it. */
  private room: QuestRoom | null = null;
  /** The red portal to Tristram, its name over it, and when it opened (it takes no one for PORTAL_OPENING). */
  private portal: { portal: Portal; label: WorldLabel; at: number } | null = null;
  private gibbet: { logic: Gibbet; prop: Prop } | null = null;
  private rescue: Rescue | null = null;
  private gone = false;
  /** The act's boss has fallen (endAct): nothing of the Search rises in it again. */
  private actOver = false;
  private readonly world: World;
  private readonly host: SearchHost;

  constructor(world: World, art: Promise<QuestArt | null>, host: SearchHost, room: Promise<QuestRoom | null> = Promise.resolve(null)) {
    this.world = world;
    this.host = host;
    void room.then((loaded) => {
      if (!this.gone) this.room = loaded;
    });
    void art.then((loaded) => {
      if (this.gone) return;
      this.art = loaded;
      this.tree?.show(loaded?.inifuss?.NU);
      this.stones?.props.forEach((prop, i) => prop.show(this.stoneArt(i, this.stones!.logic.lit[i] ?? false)));
      this.gibbet?.prop.show(loaded?.gibbet?.NU);
    });
    this.watch = new SearchWatch(
      host,
      (x, y) => this.raiseTree(x, y),
      (x, y) => this.raiseStones(x, y),
    );
    loadSounds((key) => SEARCH_SOUNDS.includes(key));
  }

  private get layer() {
    return this.world.layer;
  }

  /** The art of stone `i` (cairnStone1-6), lit or not. */
  private stoneArt(i: number, lit: boolean) {
    const modes = this.art?.[`cairnStone${i + 1}`];
    return lit ? (modes?.ON ?? modes?.NU) : modes?.NU;
  }

  /** Where Treehead fell, the Tree of Inifuss, the Scroll of Inifuss at its foot. */
  private raiseTree(x: number, y: number) {
    const spot = this.host.clearSpot({ x, y });
    const shape = new Graphics().rect(-10, -110, 20, 110).fill({ color: 0x4a3a22 }).ellipse(0, -130, 46, 40).fill({ color: 0x2f4a22, alpha: 0.9 });
    this.tree = new Prop(this.layer, spot.x, spot.y, shape);
    this.tree.show(this.art?.inifuss?.NU);
    this.host.layScroll(spot.x + 30, spot.y + 14);
    this.host.speak('act1FindTree');
  }

  /**
   * Where Rakanishu fell, the five Cairn Stones round the sixth: in view of her (stonesAt), out of the props, each of
   * the five where she can walk up to it (stonesClear, HOR-8402).
   */
  private raiseStones(x: number, y: number) {
    const { player, view } = this.world;
    const room = this.room;
    const asked = this.host.clearSpot(stonesAt(x, y, player, view.halfW, view.halfH));
    const reach = this.host.stoneReach?.bind(this.host);
    const offsets = room?.stones && room.stones.length > STONES ? room.stones : stoneSpots(0, 0);
    const spot = reach ? stonesClear(asked, offsets, reach) : asked;
    const logic = new CairnStones(spot.x, spot.y, room?.stones);
    // The room's floor and walls under them (HOR-4956), as the field lays a preset room's.
    const tiles = (room?.pieces ?? []).map(({ layer, x: px, y: py, prop }) => {
      const sprite = new Sprite(prop.frames[0]);
      sprite.anchor.set(prop.anchorX, prop.anchorY);
      sprite.position.set(spot.x + px, spot.y + py);
      sprite.zIndex = layer === 'floor' ? GROUND_Z + 1 : layer === 'shadow' ? GROUND_Z + 1.5 : spot.y + py;
      if (layer === 'shadow') sprite.alpha = 0.5;
      this.layer.addChild(sprite);
      return sprite;
    });
    const props = logic.spots.map((s, i) => {
      // Drawn white and tinted grey, so a lit one can turn gold (Prop.light).
      const shape = new Graphics().rect(-9, -46, 18, 46).fill({ color: 0xffffff });
      shape.tint = i === 5 ? 0x5a5a5a : 0x7a7a70;
      const prop = new Prop(this.layer, s.x, s.y, shape);
      prop.show(this.stoneArt(i, false));
      return prop;
    });
    this.stones = { logic, props, tiles };
    this.host.speak('act1FindCairn');
  }

  /** The stones go with the act: its boss fallen, or the run has moved on. */
  private dropStones() {
    for (const prop of this.stones?.props ?? []) prop.remove();
    for (const tile of this.stones?.tiles ?? []) if (!tile.destroyed) tile.destroy();
    this.stones = null;
  }

  private closePortal() {
    if (!this.portal) return;
    this.portal.portal.remove();
    if (!this.portal.label.destroyed) this.portal.label.destroy();
    this.portal = null;
  }

  /**
   * Whether she goes through the red portal to Tristram this frame, open past its opening, called or stood in as every
   * red portal (HOR-3782, Portal.through): Game goes there (travel), as it goes into the cow portal, last in the frame,
   * so nothing else comes up on the way.
   */
  portalReached(dt: number): boolean {
    const portal = this.portal;
    return !!portal && portal.portal.through(this.world, dt, this.world.time - portal.at >= PORTAL_OPENING);
  }

  /** The red portal to Tristram while it's open: the pad's interact, a click or a tap on it walks into it. */
  get portalSpot(): Portal | null {
    return this.portal?.portal ?? null;
  }

  /** Where a click on the gibbet sends her: its feet. Null off it, or once it's open. */
  goalAt(x: number, y: number): { x: number; y: number } | null {
    const g = this.gibbet?.logic;
    return g && !g.opened && g.under(x, y) ? { x: g.x, y: g.y } : null;
  }

  /** The gibbet, while it hangs shut: the pad's interact goes to it. */
  get gibbetSpot(): { x: number; y: number } | null {
    const g = this.gibbet?.logic;
    return g && !g.opened ? { x: g.x, y: g.y } : null;
  }

  /**
   * Into Tristram (Game.travel): Act I's things go, and the gibbet hangs where D2's map puts it (HOR-2032), or on the
   * grass of an extraction without the map, ahead of her.
   */
  enterTristram() {
    this.leaveAct();
    void loadCainVoice();
    const { player } = this.world;
    // Ahead of her, the way with the least scenery in front of it: north first, then round either side.
    const ways = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => {
      const a = -Math.PI / 2 + (k * Math.PI) / 4;
      return { x: player.x + SimMath.cos(a) * GIBBET_AHEAD * 1.6, y: player.y + SimMath.sin(a) * GIBBET_AHEAD };
    });
    const spot = this.host.gibbetAt() ?? this.host.clearSpot(ways.reduce((a, b) => (this.host.crowded(b.x, b.y) < this.host.crowded(a.x, a.y) ? b : a)));
    const shape = new Graphics().rect(-4, -150, 8, 150).fill({ color: 0x3a2a1a }).rect(-18, -110, 36, 60).stroke({ color: 0x6a5a40, width: 3 });
    const prop = new Prop(this.layer, spot.x, spot.y, shape);
    prop.show(this.art?.gibbet?.NU);
    this.gibbet = { logic: new Gibbet(spot.x, spot.y), prop };
    this.host.speak('act1FindTristram');
  }

  /** Off the act it was in (any portal, its boss fallen): the Tree, the stones and their portal are left behind. */
  leaveAct() {
    this.tree?.remove();
    this.tree = null;
    this.dropStones();
    this.closePortal();
  }

  /**
   * The act's boss has fallen (Game.actCleared): the Tree, the stones and their portal go, and none rise again while the
   * act's own portal waits. Rakanishu felled then raised stones whose portal no one could take, the act's portal
   * waiting first (HOR-2515).
   */
  endAct() {
    this.actOver = true;
    this.leaveAct();
  }

  /** Out of Tristram, back to Act I: its gibbet stays there, and Cain is on his way. The act goes on. */
  leaveTristram() {
    this.actOver = false;
    this.gibbet?.prop.remove();
    this.gibbet = null;
    this.endRescue();
  }

  /** The run moves on for good: everything goes, Tristram's too. */
  remove() {
    this.gone = true;
    this.leaveAct();
    this.leaveTristram();
  }

  private endRescue() {
    const rescue = this.rescue;
    if (!rescue) return;
    rescue.cain?.remove();
    rescue.portal?.remove();
    this.rescue = null;
  }

  update(dt: number) {
    const world = this.world;
    const { player } = world;
    if (!this.actOver) this.watch.update(world);
    this.tree?.update(dt);
    const stones = this.stones;
    if (stones) {
      for (const prop of stones.props) prop.update(dt);
      const lit = stones.logic.touch(player.x, player.y, player.radius);
      if (lit !== null) {
        const prop = stones.props[lit];
        const opening = this.stoneArt(lit, false) && this.art?.[`cairnStone${lit + 1}`]?.OP;
        prop.show(opening ?? this.stoneArt(lit, true), false);
        if (opening) schedule(world, prop.length, () => prop.show(this.stoneArt(lit, true)));
        prop.light();
        play(`cairn.stone${lit + 1}`);
        if (stones.logic.done) this.openPortal(stones.logic);
      }
    }
    const gibbet = this.gibbet;
    if (gibbet) {
      gibbet.prop.update(dt);
      // While she's in Tristram, its time run out or not: the portal back waits for her (HOR-2329).
      if (gibbet.logic.touch(player.x, player.y, player.radius)) this.drop(gibbet.prop);
    }
    this.playRescue(dt);
  }

  /** The fifth stone lit: the red portal to Tristram, by the stones, with D2's chime. */
  private openPortal(stones: CairnStones) {
    play('cairn.success');
    const spot = this.host.clearSpot({ x: stones.x, y: stones.y + 70 });
    const portal = new Portal(this.world, spot.x, spot.y);
    const label = worldLabel(TO_TRISTRAM);
    label.position.set(portal.x, portal.y - 96);
    label.zIndex = NAME_Z;
    this.layer.addChild(label);
    this.portal = { portal, label, at: this.world.time };
    play('portal.open');
    this.host.banner('A portal to Tristram has opened');
  }

  /** The gibbet drops open: the credit at once (the moment, quests.ts), then Cain's way out plays. */
  private drop(prop: Prop) {
    prop.show(this.art?.gibbet?.OP, false);
    play('gibbet.drop');
    this.host.freed();
    this.rescue = { time: 0, gibbet: prop, cain: null, portal: null, closingAt: null, told: false };
  }

  private playRescue(dt: number) {
    const rescue = this.rescue;
    if (!rescue) return;
    const world = this.world;
    rescue.time += dt;
    const opened = rescue.gibbet.length || 2;
    const g = this.gibbet!.logic;
    // The cage hits the ground, open, and he steps out of it: the gibbet's empty S1 from then on, and Cain himself where
    // its ON frame draws him.
    if (!rescue.cain && rescue.time >= opened) {
      play('gibbet.impact');
      rescue.gibbet.show(this.art?.gibbet?.S1 ?? this.art?.gibbet?.ON, false);
      rescue.cain = new CainView(this.layer, g.x + CAIN_OUT.x, g.y + CAIN_OUT.y);
    }
    const cain = rescue.cain;
    if (!cain) return;
    if (!rescue.told && rescue.time >= opened + THANKS_AT) {
      rescue.told = true;
      play(CAIN_RESCUED);
      cain.say(CAIN_THANKS);
      schedule(world, 4.5, () => this.host.speak('act1RescueCain'));
    }
    if (!rescue.portal && rescue.time >= opened + CAIN_PORTAL_AT) {
      // On the street by the gibbet, in Tristram's map (HOR-2032): never in a wall.
      const at = this.host.clearSpot({ x: g.x + CAIN_PORTAL_OFF.x, y: g.y + CAIN_PORTAL_OFF.y });
      rescue.portal = new Prop(this.layer, at.x, at.y, new Graphics().ellipse(0, -40, 16, 36).fill({ color: 0x6070ff, alpha: 0.6 }));
      const modes = this.art?.cainPortal;
      rescue.portal.show(modes?.OP, false);
      play('portal.open');
      schedule(world, rescue.portal.length || 0.8, () => {
        if (this.rescue !== rescue || rescue.closingAt !== null) return;
        rescue.portal?.show(modes?.ON);
        cain.walkTo(at);
      });
    }
    rescue.portal?.update(dt);
    if (cain.update(world, dt) && rescue.closingAt === null) {
      // In: he's gone, and his portal closes behind him, its opening backwards.
      cain.remove();
      rescue.portal?.show(this.art?.cainPortal?.OP, false, true);
      rescue.closingAt = rescue.time + (rescue.portal?.length || 0.8);
    }
    if (rescue.closingAt !== null && rescue.time >= rescue.closingAt) {
      rescue.portal?.remove();
      rescue.portal = null;
      this.rescue = null;
      this.host.gone();
    }
  }
}
