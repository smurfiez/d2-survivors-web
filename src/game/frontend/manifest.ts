// public/d2/frontend.json, written by tools/extract-frontend.ts: D2's front-end art (data\global\ui\FrontEnd and
// friends) as 800×600 backgrounds and animation sheets, plus the menu sounds and the title music. Files are
// relative to public/d2/.
import type { AudioManifest } from '../audio.ts';

/** One DC6 animation as a grid sheet: every frame in a cell of the same size, left to right, top to bottom. */
export interface FrontendAnim {
  file: string;
  frames: number;
  columns: number;
  /** Cell size. */
  width: number;
  height: number;
  /** D2's draw point inside each cell; frames hang off it by their DC6 offsets. */
  originX: number;
  originY: number;
  fps: number;
  /** Drawn additively, like D2's fire, lightning and glow layers. */
  blend?: 'add';
}

/**
 * The *s.dc6 layer drawn over a walk or pose, frame for frame, when it has the walk's frames (HOR-908). Every class's
 * do but the Amazon's walk out: its spear layer (AMFWs) has 44 frames to the walk's 54, and played frame for frame it
 * twirled a second spear out of step with the one in her hand. The walk's own frames carry the whole spear, so a layer
 * that can't line up is left out.
 */
export function matchedOverlay(base: FrontendAnim, overlay: FrontendAnim | undefined) {
  return overlay && overlay.frames === base.frames ? overlay : undefined;
}

/** A hero around the campfire: where D2 draws it and its D2Launch animations. */
export interface FrontendHero {
  /** D2's draw point on the 800×600 screen. */
  x: number;
  y: number;
  /** NU1: idling in the dark. */
  idle: FrontendAnim;
  /** NU2: the same, lit up, while the mouse is over it. */
  hover: FrontendAnim;
  /** FW (+ its overlay): walking into the firelight once picked. */
  forward: FrontendAnim;
  forwardOverlay?: FrontendAnim;
  /** NU3 (+ overlay): standing picked in the firelight. */
  selected: FrontendAnim;
  selectedOverlay?: FrontendAnim;
  /** BW (+ overlay): walking back to the circle. */
  back: FrontendAnim;
  backOverlay?: FrontendAnim;
  /** Screen rectangle that picks this hero: x, y, width, height. */
  hit: [number, number, number, number];
  /** D2's own one-line description (string.tbl / expansionstring.tbl). */
  description?: string;
}

export interface FrontendManifest {
  /** LoD's trademark screen (the title) and game-select screen (the main menu), sky palette. */
  title: string;
  menu: string;
  /** The LoD credits screen. */
  credits: string;
  /** The burning Diablo II logo: dark letters, then the fire halves drawn additively, all at (x, y). */
  logo: { x: number; y: number; layers: FrontendAnim[] };
  heroSelect: {
    background: string;
    fire: FrontendAnim & { x: number; y: number };
    heroes: Record<string, FrontendHero>;
    /** D2's screen title, "Select Hero Class". */
    heading?: string;
  };
  /** The loading screen's opening door, frame by frame as loading progresses (256×256, centred). */
  loading: FrontendAnim;
  /** Normal and pressed: 272×35 and 128×35. */
  buttons: { wide: [string, string]; medium: [string, string] };
  /** D2's options widgets: the slider bar, its skull, and the pentagrams spinning beside the chosen line. */
  options: { bar: string; skull: string; pentagram: FrontendAnim };
  /** The 340×224 popup panel D2 picks the difficulty on; an older extract has none (a dark panel stands in). */
  popup?: string;
  /** The front end's own sounds (select.<class>, deselect.<class>) and the title music. */
  audio: Pick<AudioManifest, 'sounds' | 'music'>;
}
