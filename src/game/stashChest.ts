// The stash chest at a Siege act boss's fall (HOR-8700, the owner's 27 Nov: "siege being so long and so much loot, we
// need a system to stash items somehow"): the camp's own chest (town.json's stash object, campView.ts) beside the blue
// portal where the Pit's smith stands (exitPortals.ts ExitLayout.smith), its name over it in D2's font. A click, a tap
// or the pad's interact walks the hero up to it, and it opens the class's real stash beside her inventory, the camp's
// chest's window (Game.ts openSiegeStash), the run held meanwhile. Softcore alone: a Hardcore run moves nothing off
// her body into the stash (runPatch.ts bodyFault, HOR-7598), so no chest stands there.
//
// Where it stands and what a click on it hits are the world's (the exits' layout, a fixed box round its feet), never
// this page's art, so a replay finds the same; its picture only draws.
import { Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { d2Url } from './d2url.ts';
import { loadPage } from './ground.ts';
import { litFilter } from './monsterBar.ts';
import type { SheetInfo } from './sprites.ts';
import type { World } from './types.ts';
import { worldLabel, type WorldLabel } from './worldText.ts';

/** Its name over it, as the camp's chest says it (campView.ts). */
export const CHEST_NAME = 'Stash';
/** Above the floor's item names, as a unit's name stands (smithView.ts NAME_Z). */
const NAME_Z = 100_001;
/** Its name this far over its feet: the camp's chest's picture is 43 high, its feet 30 down it. */
const NAME_HEIGHT = 34;

/**
 * Whether a level's end lays the chest (pure): The Siege's and The Infernal Siege's act bosses (`siege`), in Softcore
 * alone. Never the Pit's ends, Tools of the Trade's or a campaign act's.
 */
export function chestAtExits(siege: boolean, hardcore: boolean): boolean {
  return siege && !hardcore;
}

/**
 * Whether a world point `dx`, `dy` from the chest's feet is on it (pure): the camp's chest's picture (42 by 43, its feet
 * at 25, 30 in it) and a few units' slack round it, so a finger finds it too. Fixed, not the picture's, so a replay
 * without D2's art hits the same.
 */
export const onChest = (dx: number, dy: number) => dx >= -29 && dx <= 21 && dy >= -34 && dy <= 17;

/**
 * The window it opens (pure): the stash alone beside the hero's inventory, as the camp's chest opens it (Game.ts
 * openCampTrade's `only: 'stash'`, its keeper "Stash", no greeting), over the run (`midRun`: the run's hero as she
 * stands, the run's HUD and music under it, as a smith's window mid-run has), with none of Charsi's ranks and no
 * Resurrect line.
 */
export function chestWindow() {
  return {
    upgrades: false,
    only: 'stash' as const,
    keeper: { name: CHEST_NAME, greeting: null, farewell: null },
    midRun: true as const,
    leaveLabel: 'Back (Esc)',
    startOn: 'store' as const,
  };
}

/** The camp's chest's picture, fetched once and kept (town.json's stash object and its page); null without the Town part. */
let look: Promise<{ texture: Texture; anchorX: number; anchorY: number } | null> | null = null;

function chestLook() {
  look ??= fetch(d2Url('town.json'))
    .then((response) => (response.ok ? response.json() : null))
    .then(async (manifest: { gap: number; pages: string[]; sheets: (SheetInfo & { page: number; x: number; y: number; frameWidth: number; frameHeight: number; originX: number; originY: number })[]; objects: { kind: string; sheet: number }[] } | null) => {
      const chest = manifest?.objects.find((o) => o.kind === 'stash');
      const sheet = chest ? manifest!.sheets[chest.sheet] : undefined;
      if (!sheet) return null;
      // The camp's own page (its chest's look among its sheets): the camp loaded it already where she came from it.
      const page = await loadPage(d2Url(manifest!.pages[sheet.page]));
      const texture = new Texture({ source: page.source, frame: new Rectangle(sheet.x, sheet.y, sheet.frameWidth, sheet.frameHeight) });
      return { texture, anchorX: sheet.originX / sheet.frameWidth, anchorY: sheet.originY / sheet.frameHeight };
    })
    .catch(() => {
      look = null;
      return null;
    });
  return look;
}

/** The chest as the field shows it, by the exits, till they go. */
export class StashChestView {
  readonly x: number;
  readonly y: number;
  readonly sprite = new Sprite();
  private placeholder: Graphics | null;
  /** Its name over it, which the end's pile's names keep clear of (ExitPortalsView.keepClear). */
  readonly label: WorldLabel;
  private gone = false;
  private lit = false;

  constructor(world: World, x: number, y: number) {
    this.x = x;
    this.y = y;
    this.sprite.position.set(x, y);
    this.sprite.zIndex = y;
    this.sprite.visible = false;
    world.layer.addChild(this.sprite);
    // Its name over it always, as the smith's (HOR-489): a finger or a pad has no hover.
    this.label = worldLabel(CHEST_NAME);
    this.label.position.set(x, y - NAME_HEIGHT);
    this.label.zIndex = NAME_Z;
    world.layer.addChild(this.label);
    // A plain box in its place till its picture comes (or without the Town part).
    const shape = new Graphics().rect(-20, -24, 40, 30).fill({ color: 0x5a4028, alpha: 0.9 });
    shape.position.set(x, y);
    shape.zIndex = y;
    world.layer.addChild(shape);
    this.placeholder = shape;
    void chestLook().then((art) => {
      if (!art || this.gone) return;
      this.placeholder?.destroy();
      this.placeholder = null;
      this.sprite.texture = art.texture;
      this.sprite.anchor.set(art.anchorX, art.anchorY);
      this.sprite.visible = true;
      if (this.lit) this.sprite.filters = [litFilter()];
    });
  }

  /** Lit under the pointer, as D2 lights what a click would open (the camp's chest's, campView.ts). */
  light(on: boolean) {
    if (on === this.lit || this.gone) return;
    this.lit = on;
    for (const piece of [this.sprite, this.placeholder]) if (piece && !piece.destroyed) piece.filters = on ? [litFilter()] : null;
  }

  /** Gone with the exits: through a portal, the run's end, a new run. */
  remove() {
    this.gone = true;
    for (const piece of [this.sprite, this.label, this.placeholder]) if (piece && !piece.destroyed) piece.destroy();
    this.placeholder = null;
  }
}
