// LoD's "Select Hero Class" screen: the seven heroes idling around the Rogue Encampment's campfire. The one under
// the mouse lights up (its NU2 animation) with its name and D2's own description at the top; picking a playable one
// (a click, or Space on the one lit with the arrow keys) walks it into the firelight (FW) with its select sound, and
// it stands there (NU3) until START (or Enter, or a second click on it) starts the run. Esc or Exit while it's out walks
// it back (BW). Classes without a kit say "Coming soon" and stay put. A class that has killed Baal gets D2's Normal /
// Nightmare / Hell popup once START is pressed; Esc there walks it back.
//
// START (HOR-507) sits in the middle of the row on D2's medium stone (HOR-497), the size of EXIT and INVENTORY on
// either side of it, as D2's hero select has its OK, and stays greyed out
// until a hero is picked: the lit one only shows who's under the pointer, so it never counts, and Enter waits too.
//
// Portrait (HOR-92): the crop sits on the fire and pans along the circle to the lit hero. A swipe, the arrows at the
// sides (or the arrow keys) or a tap brings the next hero into the firelight, the last one walking back, and it stands
// there until START (or a second tap on it) starts the run. START sits under the crop, EXIT and INVENTORY under it.
//
// INVENTORY (HOR-129), at the row's right end, opens the lit hero's trade window: its paper doll, the shared bag,
// Charsi's gear for its class and her upgrades (the main menu's CHARSI'S WARES had those until HOR-497). Closing it lights the same hero again, still in the light if it stood there.
// A finger in landscape lights a hero with its first tap, since it can't hover, and picks it with the next.
//
// A hero with a saved run (HOR-314: Esc's Save and Exit Game, or a closed tab) says so under its description, as D2's
// character select shows a saved character's level and act. Once it stands in the light, a popup like the difficulty
// one offers CONTINUE, which starts that run over at the act it was in, or NEW RUN (then the difficulty, if it has
// more than Normal), which replaces it. Enter takes CONTINUE.
//
// A class that has slain Baal starts the difficulty he opened as the hero who beat him (HOR-465): the difficulty popup
// says so over its buttons in D2's terms ("Nightmare: your level-48 Sorceress"), and that button starts her. A harder
// difficulty open with no hero kept for it says it starts afresh ("Hell: a new hero at level 1", HOR-532).
//
// Hell's Baal opens the Terror tiers (HOR-558): the popup gains TERROR 7 under Hell (its caption gives way: D2's panel
// holds four rows), and the hero's line under the description gives the tier open and the best cleared. TERROR opens
// the tiers' own panel in the same stone: the tier and its monster level, the kept hero and the best tier, and three
// offers, an act each. Esc or Cancel there goes back to the difficulties. Coming back from a tier (NEXT TIER, or a death
// on one), the hero stands in the light with that panel up.
import { startOverLine } from '../akaraMenu.ts';
import { play } from '../audio.ts';
import { kitFor, ROSTER, type ClassEntry, type Kit } from '../classes/index.ts';
import type { ClassName } from '../classes/kit.ts';
import { rememberClass, rememberedClass } from '../classSelect.ts';
import { DIFFICULTIES, DIFFICULTY_NAMES, newRunLine, snapshotLines, type Difficulty } from '../difficulty.ts';
import { matchedOverlay, type FrontendAnim, type FrontendHero } from './manifest.ts';
import { dim, loopFrame, type Context } from './screens.ts';
import { Button, buttonKeys, HEIGHT, WIDTH, type Screen, type View } from './surface.ts';
import { inputMode } from '../padPrompts.ts';
import { missingClasses, missingClassesNote, warlockMissing } from './missingClasses.ts';
import { warlockReport } from '../classes/warlockInstalled.ts';
import { diagnostics } from '../diagnostics.ts';

type Mode = 'idle' | 'forward' | 'selected' | 'back';

interface Hero {
  entry: ClassEntry;
  art: FrontendHero;
  kit: Kit | null;
  mode: Mode;
  /** Screen time the current mode began. */
  since: number;
}

const FADE_IN = 0.5;
/**
 * Seconds a hero stays lit before its walk-out is fetched (about 0.6 MB a hero): a mouse sweeping across the circle
 * lights each hero it passes for a moment, which fetched all seven's (HOR-706). A click comes after the pointer has
 * rested on the hero, so the walk is normally in by then; if not, she walks out once it arrives (choose).
 */
const LIT_DWELL = 0.3;
// The difficulty popup: D2's 340×224 panel in the middle of the screen, its three wide buttons stacked above the
// Cancel slot painted into the panel's foot.
const POPUP = { width: 340, height: 224 };
const POPUP_X = (WIDTH - POPUP.width) / 2;
const POPUP_Y = (HEIGHT - POPUP.height) / 2;
const POPUP_BUTTON_TOP = 20;
const POPUP_BUTTON_GAP = 15;
/** The gap between rows when a caption and three buttons share the panel (HOR-465). */
const POPUP_TIGHT_GAP = 6;
const CANCEL = { x: POPUP_X + 111, y: POPUP_Y + 182, width: 122, height: 28 };
/**
 * The TERROR panel (HOR-548): its caption's top (one line in landscape), its first offer's, and from one offer to the
 * next, each with its affix line under it, above the Cancel slot; in portrait, the gap under each offer that holds it.
 */
const NOTES_CAPTION = 7;
const NOTES_TOP = 26;
const NOTES_STEP = 50;
/**
 * The TERROR panel's pay line (HOR-550), in font8 under the tier's line in landscape: the offers move down by its row
 * and closer together, the last offer's affixes still above the Cancel slot.
 */
const PAY_LINE = 15;
const PAY_TOP = 35;
const PAY_STEP = 48;
/**
 * Landscape: the offers D2's panel holds above its Cancel slot. A key or organ set's row past them (HOR-8160) goes on a
 * dark strip under the panel, from EXTRA_TOP, a step each as in the panel.
 */
const PANEL_OFFERS = 3;
const EXTRA_TOP = POPUP.height + 8;
const PORTRAIT_NOTE_GAP = 22;
const PORTRAIT_CAPTION_ROW = 46;
// Portrait: how far a finger must travel sideways for a swipe, and how little for a tap, in D2's pixels.
const SWIPE = 28;
const TAP = 10;
// Portrait: the arrows at the crop's sides, level with the heroes' chests, and the strip each one answers to.
const ARROW_Y = 300;
const ARROW_HIT = { width: 46, height: 110 };
// Portrait: room kept around the lit hero when the crop pans to it.
const PAN_MARGIN = 16;

/** Every file the screen needs before it can show: the scene, the fire, and each hero's idle and lit loops. */
export function heroSelectFiles(c: Context) {
  const { heroSelect } = c.manifest;
  return [heroSelect.background, heroSelect.fire.file, ...Object.values(heroSelect.heroes).flatMap((h) => [h.idle.file, h.hover.file])];
}

/** The walks and picked poses, fetched for the lit hero only (most players only ever walk one out). */
function walkFiles(art: FrontendHero) {
  const overlays = [matchedOverlay(art.forward, art.forwardOverlay), matchedOverlay(art.selected, art.selectedOverlay), matchedOverlay(art.back, art.backOverlay)];
  return [art.forward, art.selected, art.back, ...overlays].filter((a) => !!a).map((a) => a.file);
}

/** A hero's saved run, as the campfire tells it (HOR-314): its act's numeral, difficulty's name and the hero's level. */
export interface SavedRunView {
  act: string;
  difficulty: string;
  level: number;
}

/** The room a hero's title (HOR-687) takes under the name: the description and what follows go this much lower. */
const TITLE_ROOM = 18;

/** "Saved at the start of Act II", with the difficulty past Normal. */
const savedWhere = (run: SavedRunView) => `Saved at the start of Act ${run.act}${run.difficulty === 'Normal' ? '' : ` on ${run.difficulty}`}`;

/** What the campfire shows of a class's Terror tiers (HOR-558, Game.ts terrorView). */
export interface TerrorView {
  /** The popup's button for the tier open: "TERROR 7". */
  button: string;
  /** The panel's lines: the tier and its monster level (gold), the kept hero and the best tier (white). */
  line: string;
  hero: string;
  /** Each offer's button: "ACT II". */
  offers: string[];
  /**
   * The row each button starts (cowLevel.ts offersShown): an offer's place, or a key or organ set's row past the three
   * (HOR-8160). Unset, its place.
   */
  rows?: number[];
  /** Each offer's affixes in one line (HOR-548), listed under its button: "Extra Strong · Fire Enchanted". */
  affixes: string[];
  /** What the offers pay (HOR-550), under the tier's line: "Each pays +75% MF · +30% XP · +75% gold". */
  pay: string;
  /** Under the hero's description: "Terror 7 · Best tier: 6". */
  score: string;
}

/** What the campfire starts: a new run, or a hero's saved one. */
export interface CampfireActions {
  start(kit: Kit, difficulty: Difficulty): void;
  difficulties(cls: ClassName): Difficulty[];
  /** The level of the hero who beat the difficulty below, which the class starts `difficulty` as (HOR-465), or null. */
  snapshotLevel(cls: ClassName, difficulty: Difficulty): number | null;
  /** The hero's saved run, or null. */
  saved(cls: ClassName): SavedRunView | null;
  /**
   * The class's D2 title (HOR-687), in the game's language, with its best Terror tier where the score doesn't say it:
   * "Matriarch", "Patriarch · Best tier: 6". Null while Baal hasn't fallen to it.
   */
  title(cls: ClassName): string | null;
  /** Whether Akara can start the class's hero over at level 1 (HOR-2601), said under her name. */
  startsOver(cls: ClassName): boolean;
  resume(kit: Kit): void;
  /** The class's Terror tiers (HOR-558), or null while they aren't open. */
  terror(cls: ClassName): TerrorView | null;
  /** TERROR's offer `offer` taken: its tier run starts. */
  startTerror(kit: Kit, offer: number): void;
}

/** Coming back from a hero's trade window: the hero to light again, and whether it was standing in the light. */
export interface CampfireReturn {
  lit: ClassName;
  standing: boolean;
  /** Back from a tier (HOR-558): its TERROR panel up at once. */
  terror?: boolean;
}

export function heroSelectScreen(c: Context, actions: CampfireActions, back?: CampfireReturn): Screen {
  const { surface, manifest, nav } = c;
  const { heroSelect } = manifest;
  const { start, difficulties } = actions;
  const heroes: Hero[] = ROSTER.filter((entry) => heroSelect.heroes[entry.id]).map((entry) => ({
    entry,
    art: heroSelect.heroes[entry.id],
    kit: kitFor(entry.id),
    mode: 'idle',
    since: 0,
  }));
  // A class whose art didn't extract isn't there to pick: the foot of the screen names it and why (HOR-3047).
  // Else, in the desktop app on a classic Diablo II's files, where D2R's Warlock is and how to switch (HOR-9513).
  const classicMissing = missingClasses(heroSelect.heroes);
  const desktop = !!(globalThis as { d2app?: unknown }).d2app;
  const missing = classicMissing.length ? classicMissing : warlockMissing(warlockReport(), desktop);
  // And the report's diagnostics name them, for a player who writes in (HOR-5682).
  const missingNote = missingClassesNote(heroSelect.heroes);
  if (missingNote) diagnostics.note('warn', missingNote);
  // Each playable hero's saved run, read once as the campfire opens (HOR-314).
  const runs = new Map(heroes.map((h) => [h, h.kit ? actions.saved(h.entry.id as ClassName) : null]));
  // And their Terror tiers (HOR-558).
  const tiers = new Map(heroes.map((h) => [h, h.kit ? actions.terror(h.entry.id as ClassName) : null]));
  // And the titles they've earned, D2's, under their names (HOR-687).
  const titles = new Map(heroes.map((h) => [h, h.kit ? actions.title(h.entry.id as ClassName) : null]));
  // And Akara's Start over, for those she'd start over at level 1 (HOR-2601): players never found it in her menu.
  const restarts = new Map(heroes.map((h) => [h, h.kit && actions.startsOver(h.entry.id as ClassName) ? startOverLine() : null]));
  // Each hero's walk-out loads once it's been lit LIT_DWELL (hovered, picked with the keys, or the last pick), ahead of
  // a click.
  const fetched = new Set<Hero>();
  /** The hero lit, and the screen time it was lit at (focus changes as the pointer moves). */
  let lit: { focus: number; at: number } = { focus: -1, at: 0 };
  const prefetch = (hero: Hero | undefined) => {
    if (!hero?.kit || fetched.has(hero)) return;
    fetched.add(hero);
    void surface.ready(walkFiles(hero.art));
  };

  // The lit hero: the one under the mouse, else the last one hovered or chosen with the keys, at first the last pick.
  // Back from a hero's trade window, that hero.
  const remembered = back?.lit ?? rememberedClass();
  let focus = heroes.findIndex((h) => h.entry.id === remembered);
  let picked: Hero | null = null;
  let leaving = false;
  let now = 0;
  const portrait = () => surface.view.portrait;
  // The hero that stood in the light before its trade window opened stands there again, waiting for START.
  if (back?.standing && heroes[focus]?.kit) {
    picked = heroes[focus];
    picked.mode = 'selected';
  }

  /** The hero the INVENTORY button opens: the one in the light, else the lit one; none that's still "Coming soon". */
  const gearHero = () => {
    const hero = picked ?? heroes[focus];
    return hero?.kit ? hero : null;
  };
  /** Opens the lit hero's trade window (HOR-129); the campfire comes back with it lit. */
  const openGear = () => {
    const hero = gearHero();
    if (!hero || leaving || popup) return;
    rememberClass(hero.entry.id);
    // A hero out in the light comes back standing there, still waiting for START.
    nav.gear(hero.entry.id as ClassName, picked === hero);
  };

  const exit = new Button('medium', manifest.buttons.medium, 33, 537, 'EXIT', () => (picked ? cancel() : nav.menu()));
  // The row's main action on its wide stone (HOR-507); only a picked hero starts, so it's greyed out until one is.
  const startButton = new Button('medium', manifest.buttons.medium, 0, 537, 'START', () => go());
  const inventory = new Button('medium', manifest.buttons.medium, 630, 537, 'INVENTORY', openGear);
  const buttons = [exit, startButton, inventory];
  /** Portrait: the popup's Cancel as a button of its own, the panel left out so its buttons keep their full size. */
  const cancelButton = new Button('medium', manifest.buttons.medium, 0, 0, 'CANCEL', () => popupBack());

  /** Portrait: where the crop is centred, easing toward the lit hero; null until the first frame. */
  let panX: number | null = null;
  let lastFrame = 0;
  /** Portrait: a finger down on the scene, a swipe or a tap once it lifts, relative to the crop. */
  let swipe: { x: number; y: number } | null = null;

  /**
   * The popup's buttons while it's up: Normal / Nightmare / Hell (the ones not yet opened greyed out), or CONTINUE and
   * NEW RUN for a hero with a saved run, under `caption` (where the run was saved) on the first button's row.
   */
  let popup: Button[] | null = null;
  /** Up to two lines, each in its colour: where the run was saved and its level, or the heroes a difficulty starts as. */
  let caption: { text: string; color: 'gold' | 'white' }[] | null = null;
  /**
   * A line under each button, or null: the TERROR panel's offers' affixes in D2's blue (HOR-548), or what NEW RUN starts
   * as on Nightmare and Hell in the kept hero's gold (HOR-750).
   */
  let notes: string[] | null = null;
  /** The TERROR panel's pay line (HOR-550); null elsewhere. In portrait it's the caption's third line. */
  let pay: string | null = null;
  let noteColor: 'blue' | 'gold' = 'blue';
  /** What Enter takes while no button is picked by the arrows: the hardest difficulty open, or CONTINUE. */
  let enter = () => {};
  /** The popup's button Enter presses, which the pad's focus starts on (HOR-511): a pad always has one focused. */
  let padDefault: Button | null = null;
  /** What Esc and Cancel do: walk the hero back, or from the TERROR panel go back to the difficulties (HOR-558). */
  let popupBack = () => closePopup();

  const begin = (difficulty: Difficulty) => {
    if (leaving || !picked?.kit) return;
    leaving = true;
    popup = null;
    start(picked.kit, difficulty);
  };

  /** TERROR's offer `offer` (HOR-558): its tier run starts. */
  const beginTier = (offer: number) => {
    if (leaving || !picked?.kit) return;
    leaving = true;
    popup = null;
    actions.startTerror(picked.kit, offer);
  };

  /** The TERROR panel (HOR-558): the tier and the kept hero over the three offers, Esc back to the difficulties. */
  const pickTier = () => {
    const terror = picked && tiers.get(picked);
    if (!terror) return;
    caption = [
      { text: terror.line, color: 'gold' },
      { text: terror.hero, color: 'white' },
      { text: terror.pay, color: 'white' },
    ];
    pay = terror.pay;
    popup = terror.offers.map((label, i) => new Button('wide', manifest.buttons.wide, (WIDTH - 272) / 2, 0, label, () => beginTier(terror.rows?.[i] ?? i)));
    notes = terror.affixes;
    noteColor = 'blue';
    enter = () => beginTier(terror.rows?.[0] ?? 0);
    padDefault = popup[0] ?? null;
    popupBack = () => pickDifficulty();
  };

  /** CONTINUE: the picked hero's saved run starts over at the act it was in. */
  const resume = () => {
    if (leaving || !picked?.kit) return;
    leaving = true;
    popup = null;
    actions.resume(picked.kit);
  };

  /** The run starts, on Normal, or the popup asks which difficulty. */
  const pickDifficulty = () => {
    if (!picked?.kit) return;
    const cls = picked.entry.id as ClassName;
    const open = difficulties(cls);
    // Who starts each harder difficulty open (HOR-465, HOR-532), said over the buttons: the hero who beat the one below
    // in gold, else a new one at level 1 in white.
    const starts = snapshotLines(picked.entry.name, open, (d) => actions.snapshotLevel(cls, d));
    // With the Terror tiers open (HOR-558) the panel's four rows are the buttons: TERROR under Hell, and no caption.
    const terror = tiers.get(picked) ?? null;
    caption = starts.length > 0 && !terror ? starts : null;
    notes = null;
    pay = null;
    popupBack = () => closePopup();
    if (open.length < 2) return begin('normal');
    popup = DIFFICULTIES.map((d) => {
      const button = new Button('wide', manifest.buttons.wide, (WIDTH - 272) / 2, 0, DIFFICULTY_NAMES[d].toUpperCase(), () => begin(d));
      button.disabled = !open.includes(d);
      return button;
    });
    if (terror) popup.push(new Button('wide', manifest.buttons.wide, (WIDTH - 272) / 2, 0, terror.button, () => pickTier()));
    // No button lights up on its own (D2's don't); Enter takes the hardest one open (TERROR's panel, once it's open), the
    // arrows pick another.
    const hardest = open[open.length - 1];
    enter = terror ? () => pickTier() : () => begin(hardest);
    padDefault = terror ? popup[popup.length - 1] : (popup[DIFFICULTIES.indexOf(hardest)] ?? null);
  };

  /**
   * The picked hero stands in the light: CONTINUE or NEW RUN for a saved run (HOR-314), else the difficulty. A saved run
   * on Nightmare or Hell says under NEW RUN that a new one there starts as the hero kept for it, from Act I (HOR-750),
   * its caption then one line, where CONTINUE resumes and her level, as the TERROR panel's.
   */
  const go = () => {
    if (leaving || popup || !picked?.kit) return;
    const run = runs.get(picked);
    if (!run) return pickDifficulty();
    popupBack = () => closePopup();
    const difficulty = DIFFICULTIES.find((d) => DIFFICULTY_NAMES[d] === run.difficulty);
    const kept = difficulty && difficulty !== 'normal' ? actions.snapshotLevel(picked.entry.id as ClassName, difficulty) : null;
    notes = kept === null ? null : ['', newRunLine(picked.entry.name, kept)];
    pay = null;
    noteColor = 'gold';
    caption = notes
      ? [{ text: `${savedWhere(run)}, level ${run.level}`, color: 'gold' }]
      : [
          { text: savedWhere(run), color: 'gold' },
          { text: `Level ${run.level}`, color: 'white' },
        ];
    popup = [
      new Button('wide', manifest.buttons.wide, (WIDTH - 272) / 2, 0, 'CONTINUE', resume),
      new Button('wide', manifest.buttons.wide, (WIDTH - 272) / 2, 0, 'NEW RUN', () => {
        popup = null;
        pickDifficulty();
      }),
    ];
    enter = resume;
    padDefault = popup[0];
  };

  /** START is live once a playable hero is picked, and nothing else is under way. */
  const canStart = () => !leaving && !popup && !!picked?.kit;

  /** The popup's rows, top to bottom: its caption's (if any), then its buttons'. */
  const popupRow = (i: number) => i + (caption ? 1 : 0);
  /** How many rows it has. */
  const popupRows = () => (popup?.length ?? 0) + (caption ? 1 : 0);
  /**
   * Landscape: the first row's top in D2's panel, and from one row to the next. Four rows (the difficulties under a
   * caption, HOR-465) sit closer, above the panel's Cancel slot.
   */
  const popupTop = () => (popupRows() > 3 ? 12 : POPUP_BUTTON_TOP);
  const popupStep = () => 35 + (popupRows() > 3 ? POPUP_TIGHT_GAP : POPUP_BUTTON_GAP);
  /**
   * Landscape: button `i`'s top in D2's panel. With the offers' affix lines (HOR-548) the caption's two lines take
   * the panel's top and each button has its line under it, all above the Cancel slot.
   */
  const popupButtonY = (i: number) =>
    notes ? (i >= PANEL_OFFERS ? EXTRA_TOP + (i - PANEL_OFFERS) * PAY_STEP : pay ? PAY_TOP + i * PAY_STEP : NOTES_TOP + i * NOTES_STEP) : popupTop() + popupRow(i) * popupStep();
  /**
   * An offer's affix line under its button: in D2's small font8 in the panel (`small`), else in font16 where it fits
   * (portrait's rows have the room).
   */
  const drawNote = (g: CanvasRenderingContext2D, text: string, x: number, y: number, fit: number, small = false) => {
    if (!text) return;
    const font = !small && surface.text(text, { font: 'font16', color: surface.color(noteColor) }).width <= fit ? 'font16' : 'font8';
    surface.printFit(g, text, x, y, { font, color: surface.color(noteColor) }, fit);
  };
  /** The caption's lines (two at most), centred on `x` in the first row from `y`. */
  const drawCaption = (g: CanvasRenderingContext2D, x: number, y: number, fit: number, lines = 2) => {
    caption?.slice(0, lines).forEach((line, i) => surface.printFit(g, line.text, x, y + 18 * i, { font: 'font16', color: surface.color(line.color) }, fit));
  };

  /** Cancel's slot, pressed while the mouse holds it there. */
  let cancelHeld = false;
  const onCancel = (x: number, y: number) => x >= CANCEL.x && x < CANCEL.x + CANCEL.width && y >= CANCEL.y && y < CANCEL.y + CANCEL.height;

  /** Cancel, Esc or a click outside closes the popup, and the hero walks back to the circle. */
  const closePopup = () => {
    popup = null;
    notes = null;
    pay = null;
    cancel();
  };

  // Back from a tier (HOR-558): the hero in the light, TERROR's panel up.
  if (back?.terror && picked) pickTier();

  /** Sends a hero out, to stand in the light until START. */
  function choose(index: number) {
    const hero = heroes[index];
    if (!hero || leaving) return;
    // Clicking the hero already out skips ahead to the run, as START does.
    if (picked === hero) return go();
    if (!hero.kit) return;
    // Another hero is out: it walks back as this one steps up, like D2.
    cancel();
    picked = hero;
    focus = index;
    rememberClass(hero.entry.id);
    play(`select.${hero.entry.id}`);
    const walk = () => {
      if (picked !== hero) return;
      hero.mode = 'forward';
      hero.since = now;
    };
    // Normally fetched long before the click; if not, walk out as soon as the frames arrive.
    void surface.ready(walkFiles(hero.art)).then(walk);
  }

  function cancel() {
    if (!picked || leaving) return;
    const hero = picked;
    picked = null;
    play(`deselect.${hero.entry.id}`);
    if (hero.mode === 'idle') return;
    hero.mode = 'back';
    hero.since = now;
  }

  /** Portrait: lights hero `index`, and brings it into the firelight when it's playable (the last one walks back). */
  function bring(index: number) {
    const hero = heroes[index];
    if (!hero || leaving) return;
    focus = index;
    if (hero.kit) choose(index);
    else cancel();
  }

  /** Portrait: the next hero round the circle, left (-1) or right (1), from the one in the light. */
  function stepHero(direction: number) {
    const from = picked ? heroes.indexOf(picked) : focus;
    const to = from + direction;
    if (to >= 0 && to < heroes.length) bring(to);
  }

  /** Portrait: the arrow strip under (x, y), -1 or 1, or 0 for neither; an arrow only shows with a hero beyond it. */
  const arrowAt = (x: number, y: number) => {
    const v = surface.view;
    if (y < ARROW_Y - ARROW_HIT.height / 2 || y >= ARROW_Y + ARROW_HIT.height / 2) return 0;
    const from = picked ? heroes.indexOf(picked) : focus;
    if (x < v.x + ARROW_HIT.width && from > 0) return -1;
    if (x >= v.x + v.width - ARROW_HIT.width && from < heroes.length - 1) return 1;
    return 0;
  };

  /** Portrait: the crop's centre that keeps the lit hero in view with as much of the fire as fits beside it. */
  const panTarget = () => {
    const v = surface.view;
    const { fire } = heroSelect;
    let left = fire.x - fire.originX + fire.width / 2 - v.width / 2;
    const shown = picked ?? heroes[focus];
    if (shown) {
      const [hx, , hw] = shown.art.hit;
      // Out in the light a hero spreads wider than where it idles (the Sorceress's lightning, the Amazon's spear).
      const margin = shown === picked ? PAN_MARGIN * 1.5 : PAN_MARGIN;
      left = Math.min(hx - margin, Math.max(hx + hw + margin - v.width, left));
    }
    return left + v.width / 2;
  };

  /** Portrait: D2's gold chevron pointing `direction`, pulsing gently. */
  const drawArrow = (g: CanvasRenderingContext2D, x: number, direction: number, t: number) => {
    const [r, gr, b] = surface.color('gold');
    g.save();
    g.globalAlpha = 0.65 + 0.25 * Math.sin(t * 3);
    g.beginPath();
    g.moveTo(x - direction * 7, ARROW_Y - 20);
    g.lineTo(x + direction * 9, ARROW_Y);
    g.lineTo(x - direction * 7, ARROW_Y + 20);
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.strokeStyle = 'rgb(0 0 0 / 0.85)';
    g.stroke();
    g.lineWidth = 2.5;
    g.strokeStyle = `rgb(${r} ${gr} ${b})`;
    g.stroke();
    g.restore();
  };

  /**
   * The hero under the pointer: the one standing in front where boxes overlap (D2R's Warlock before the ring, HOR-4429;
   * the seven's boxes never overlap), then the nearest by the box's middle.
   */
  const heroAt = (x: number, y: number) => {
    let best = -1;
    let front = -Infinity;
    let distance = Infinity;
    heroes.forEach((hero, i) => {
      const [hx, hy, w, h] = hero.art.hit;
      if (x < hx || x >= hx + w || y < hy || y >= hy + h) return;
      const d = Math.abs(x - (hx + w / 2));
      if (hero.art.y > front || (hero.art.y === front && d < distance)) {
        front = hero.art.y;
        distance = d;
        best = i;
      }
    });
    return best;
  };

  /** Advances walks into poses: out → standing, back → idling. */
  const step = (hero: Hero) => {
    const elapsed = now - hero.since;
    if (hero.mode === 'forward' && elapsed * hero.art.forward.fps >= hero.art.forward.frames) {
      hero.mode = 'selected';
      hero.since = now;
    } else if (hero.mode === 'back' && elapsed * hero.art.back.fps >= hero.art.back.frames) {
      hero.mode = 'idle';
    }
  };

  const drawHero = (g: CanvasRenderingContext2D, hero: Hero, lit: boolean) => {
    const { art } = hero;
    const elapsed = now - hero.since;
    let base: FrontendAnim;
    let overlay: FrontendAnim | undefined;
    let frame: number;
    if (hero.mode === 'forward' || hero.mode === 'back') {
      base = hero.mode === 'forward' ? art.forward : art.back;
      overlay = matchedOverlay(base, hero.mode === 'forward' ? art.forwardOverlay : art.backOverlay);
      frame = Math.min(base.frames - 1, Math.floor(elapsed * base.fps));
    } else if (hero.mode === 'selected') {
      base = art.selected;
      overlay = matchedOverlay(base, art.selectedOverlay);
      frame = loopFrame(base, elapsed);
    } else {
      // NU1 and NU2 are the same loop, dark and lit, so swapping between them keeps the frame.
      base = lit ? art.hover : art.idle;
      frame = loopFrame(base, now);
    }
    surface.anim(g, base, frame, art.x, art.y);
    if (overlay) surface.anim(g, overlay, frame, art.x, art.y);
  };

  /**
   * Portrait: the heading, name and description over the crop, the arrows at its sides, START under it with EXIT and
   * INVENTORY side by side below, and the difficulty popup as its three buttons and Cancel over the dimmed scene.
   */
  const drawPortrait = (g: CanvasRenderingContext2D, t: number, v: View) => {
    const cx = v.x + v.width / 2;
    const fit = v.width - 16;
    const headingY = Math.max(17, v.top + 6);
    surface.printFit(g, heroSelect.heading ?? 'Select Hero Class', cx, headingY, { font: 'font30' }, fit);
    const shown = picked ?? heroes[focus];
    if (shown) {
      surface.printFit(g, shown.entry.name, cx, headingY + 45, { font: 'font30' }, fit);
      // Its D2 title under the name (HOR-687), the rest a line lower for it.
      const title = titles.get(shown);
      if (title) surface.printFit(g, title, cx, headingY + 79, { font: 'font16', color: surface.color('gold') }, fit);
      const top = headingY + (title ? TITLE_ROOM : 0);
      const description = shown.art.description ?? shown.entry.blurb;
      const lines = surface.text(description, { font: 'font16', color: surface.color('white'), maxWidth: Math.floor(Math.min(400, fit)) });
      g.drawImage(lines, Math.round(cx - lines.width / 2), top + 81);
      if (!shown.kit) surface.print(g, 'Coming soon', cx, top + 85 + lines.height + 6, { font: 'font16', color: surface.color('red') });
      const run = runs.get(shown);
      if (run) surface.printFit(g, `${savedWhere(run)}, level ${run.level}`, cx, top + 85 + lines.height + 6, { font: 'font16', color: surface.color('gold') }, fit);
      // The Terror tiers' score (HOR-558), under it.
      const terror = tiers.get(shown);
      if (terror) surface.printFit(g, terror.score, cx, top + 85 + lines.height + 6 + (run ? 18 : 0), { font: 'font16', color: surface.color('gold') }, fit);
      // Akara's Start over (HOR-2601), under them.
      const restart = restarts.get(shown);
      if (restart) surface.printFit(g, restart, cx, top + 85 + lines.height + 6 + (run ? 18 : 0) + (terror ? 18 : 0), { font: 'font16', color: surface.color('white') }, fit);
    }

    if (!popup && !leaving) {
      const from = picked ? heroes.indexOf(picked) : focus;
      if (from > 0) {
        drawArrow(g, v.x + 16, -1, t);
        surface.target('PREVIOUS HERO', v.x, ARROW_Y - ARROW_HIT.height / 2, ARROW_HIT.width, ARROW_HIT.height);
      }
      if (from < heroes.length - 1) {
        drawArrow(g, v.x + v.width - 16, 1, t);
        surface.target('NEXT HERO', v.x + v.width - ARROW_HIT.width, ARROW_Y - ARROW_HIT.height / 2, ARROW_HIT.width, ARROW_HIT.height);
      }
    }

    startButton.disabled = !canStart();
    exit.disabled = leaving || !!popup;
    inventory.disabled = leaving || !!popup || !gearHero();
    // EXIT and INVENTORY side by side at the foot, START centred over them.
    exit.x = Math.round(cx - exit.width - 6);
    inventory.x = Math.round(cx + 6);
    exit.y = inventory.y = Math.round(Math.min(537, v.bottom - 35 - 10));
    startButton.x = Math.round(cx - startButton.width / 2);
    startButton.y = exit.y - 35 - 8;
    // The classes that didn't extract (HOR-3047), or the Warlock's way in (HOR-9513), over START.
    missing.forEach((line, i) => surface.printFit(g, line, cx, startButton.y - 44 + i * 18, { font: 'font16', color: surface.color(i ? 'white' : 'red') }, fit));
    for (const b of buttons) b.draw(g, surface);
    if (popup) {
      dim(v, g, 0.7);
      // The rows and Cancel under them, centred: three rows as ever, four with a caption over three buttons (HOR-465).
      // The TERROR panel's offers each have their affix line under them (HOR-548): a wider gap under each button, the
      // caption's row as ever.
      const rows = Math.max(3, popupRows());
      const row = 35 + POPUP_BUTTON_GAP;
      const step = notes ? 35 + PORTRAIT_NOTE_GAP : row;
      // The TERROR panel's caption holds its pay as a third line (HOR-550).
      const captionRow = caption ? PORTRAIT_CAPTION_ROW + 18 * Math.max(0, caption.length - 2) : 0;
      const height = notes ? captionRow + popup.length * step : rows * row;
      const top = Math.round((v.top + v.bottom) / 2 - (height + 40) / 2);
      drawCaption(g, cx, top + 1, fit, caption?.length ?? 2);
      popup.forEach((b, i) => {
        b.x = Math.round(cx - b.width / 2);
        b.y = notes ? top + captionRow + i * step : top + popupRow(i) * row;
        b.draw(g, surface);
        if (notes) drawNote(g, notes[i] ?? '', cx, b.y + 38, fit);
      });
      cancelButton.x = Math.round(cx - cancelButton.width / 2);
      cancelButton.y = top + height + 5;
      cancelButton.draw(g, surface);
    }
    if (t < FADE_IN) dim(v, g, 1 - t / FADE_IN);
  };

  return {
    draw(g, t) {
      now = t;
      const v = surface.view;
      if (v.portrait) {
        // A hero is always in the light: the last pick, else the one nearest the fire.
        if (focus < 0) {
          const { fire } = heroSelect;
          const fireX = fire.x - fire.originX + fire.width / 2;
          focus = heroes.reduce((best, h, i) => (Math.abs(h.art.x - fireX) < Math.abs(heroes[best].art.x - fireX) ? i : best), 0);
        }
        const target = panTarget();
        panX = panX === null ? target : panX + (target - panX) * Math.min(1, (t - lastFrame) * 6);
        surface.pan(panX);
      } else panX = null;
      lastFrame = t;
      if (focus !== lit.focus) lit = { focus, at: t };
      // Portrait brings a hero out as it's lit (bring), so hers can't wait.
      if (v.portrait || t - lit.at >= LIT_DWELL) prefetch(heroes[focus]);
      if (v.portrait) {
        // A swipe can go either way next.
        prefetch(heroes[focus - 1]);
        prefetch(heroes[focus + 1]);
      }
      for (const hero of heroes) step(hero);
      surface.picture(g, heroSelect.background);

      // Back to front by where they stand, a hero walking out ahead of the rest; the campfire burns in front of
      // everyone, since even a picked hero stops short of it.
      const resting = heroes.filter((h) => h.mode === 'idle').sort((a, b) => a.art.y - b.art.y);
      for (const hero of resting) drawHero(g, hero, heroes.indexOf(hero) === focus && !picked);
      for (const hero of heroes) if (hero.mode !== 'idle') drawHero(g, hero, false);
      const fire = heroSelect.fire;
      surface.anim(g, fire, loopFrame(fire, t), fire.x, fire.y);
      if (v.portrait) return drawPortrait(g, t, v);

      // The heading, then the lit hero's name and D2's description of it.
      surface.print(g, heroSelect.heading ?? 'Select Hero Class', WIDTH / 2, 17, { font: 'font30' });
      const shown = picked ?? heroes[focus];
      if (shown) {
        surface.print(g, shown.entry.name, WIDTH / 2, 62, { font: 'font30' });
        // Its D2 title under the name (HOR-687), the rest a line lower for it.
        const title = titles.get(shown);
        if (title) surface.print(g, title, WIDTH / 2, 96, { font: 'font16', color: surface.color('gold') });
        const top = title ? TITLE_ROOM : 0;
        const description = shown.art.description ?? shown.entry.blurb;
        const lines = surface.text(description, { font: 'font16', color: surface.color('white'), maxWidth: 400 });
        g.drawImage(lines, Math.round(WIDTH / 2 - lines.width / 2), top + 98);
        if (!shown.kit) surface.print(g, 'Coming soon', WIDTH / 2, top + 102 + lines.height + 6, { font: 'font16', color: surface.color('red') });
        const run = runs.get(shown);
        if (run) surface.print(g, `${savedWhere(run)}, level ${run.level}`, WIDTH / 2, top + 102 + lines.height + 6, { font: 'font16', color: surface.color('gold') });
        // The Terror tiers' score (HOR-558), under it.
        const terror = tiers.get(shown);
        if (terror) surface.print(g, terror.score, WIDTH / 2, top + 102 + lines.height + 6 + (run ? 18 : 0), { font: 'font16', color: surface.color('gold') });
        // Akara's Start over (HOR-2601), under them.
        const restart = restarts.get(shown);
        if (restart) surface.print(g, restart, WIDTH / 2, top + 102 + lines.height + 6 + (run ? 18 : 0) + (terror ? 18 : 0), { font: 'font16', color: surface.color('white') });
      }

      // The classes that didn't extract (HOR-3047), or the Warlock's way in (HOR-9513), over the buttons.
      missing.forEach((line, i) => surface.printFit(g, line, WIDTH / 2, 492 + i * 18, { font: 'font16', color: surface.color(i ? 'white' : 'red') }, WIDTH - 40));

      startButton.disabled = !canStart();
      exit.disabled = leaving || !!popup;
      // INVENTORY, for the lit hero, at the right end.
      inventory.disabled = leaving || !!popup || !gearHero();
      exit.x = 33;
      startButton.x = (WIDTH - startButton.width) / 2;
      inventory.x = 630;
      exit.y = startButton.y = inventory.y = 537;
      for (const b of buttons) b.draw(g, surface);
      if (popup) {
        popup.forEach((b, i) => {
          b.x = (WIDTH - 272) / 2;
          b.y = POPUP_Y + popupButtonY(i);
        });
        if (manifest.popup) surface.picture(g, manifest.popup, POPUP_X, POPUP_Y);
        else {
          g.fillStyle = 'rgb(0 0 0 / 0.85)';
          g.fillRect(POPUP_X, POPUP_Y, POPUP.width, POPUP.height);
        }
        // The rows past the panel's three (HOR-8160: a key or organ set's) on a dark strip under it.
        const extra = notes ? popup.length - PANEL_OFFERS : 0;
        if (extra > 0) {
          g.fillStyle = 'rgb(0 0 0 / 0.85)';
          g.fillRect(POPUP_X, POPUP_Y + EXTRA_TOP - 6, POPUP.width, 6 + extra * PAY_STEP);
        }
        // The TERROR panel's first line alone: its offers' affix lines take the room (the hero's line is under her name).
        drawCaption(g, WIDTH / 2, POPUP_Y + (notes ? NOTES_CAPTION : popupTop()) + 1, POPUP.width - 24, notes ? 1 : 2);
        // What the offers pay, in the small font under the tier's line (HOR-550).
        if (pay) surface.printFit(g, pay, WIDTH / 2, POPUP_Y + NOTES_CAPTION + PAY_LINE + 1, { font: 'font8', color: surface.color('white') }, POPUP.width - 24);
        if (inputMode() === 'pad' && padDefault && !popup.some((b) => b.focused)) padDefault.focused = true;
        for (const b of popup) b.draw(g, surface);
        // The offers' affix lines in font8, so each fits under its button; NEW RUN's line in font16 where it fits.
        popup.forEach((b, i) => notes && drawNote(g, notes[i] ?? '', WIDTH / 2, b.y + 37, POPUP.width - 24, noteColor === 'blue'));
        // Cancel's label on its slot, pressed down and left like the buttons'.
        const label = surface.text('CANCEL', { font: 'fontexocet10', color: [100, 100, 100] });
        const pressed = cancelHeld ? 2 : 0;
        g.drawImage(label, Math.round(CANCEL.x + (CANCEL.width - label.width) / 2) - pressed, Math.round(CANCEL.y + (CANCEL.height - label.height) / 2) + pressed);
      }
      if (t < FADE_IN) {
        g.fillStyle = `rgb(0 0 0 / ${1 - t / FADE_IN})`;
        g.fillRect(0, 0, WIDTH, HEIGHT);
      }
    },
    pointerMove(x, y) {
      if (popup) {
        for (const b of popup) b.move(x, y);
        cancelButton.move(x, y);
        return;
      }
      for (const b of buttons) b.move(x, y);
      // Portrait lights a hero by bringing it out, not by hovering (which would swing the crop about).
      if (portrait()) return;
      const i = heroAt(x, y);
      if (i >= 0 && !picked) focus = i;
    },
    pointerDown(x, y) {
      if (leaving) return;
      if (popup && portrait()) {
        for (const b of popup) b.focused = false;
        if (!popup.some((b) => b.down(x, y)) && !cancelButton.down(x, y)) popupBack();
        return;
      }
      if (popup) {
        for (const b of popup) b.focused = false;
        if (popup.some((b) => b.down(x, y))) return;
        if (onCancel(x, y)) {
          cancelHeld = true;
          play('click');
          return;
        }
        const inside = x >= POPUP_X && x < POPUP_X + POPUP.width && y >= POPUP_Y && y < POPUP_Y + POPUP.height;
        if (!inside) popupBack();
        return;
      }
      for (const b of buttons) {
        b.focused = false;
        if (b.down(x, y)) return;
      }
      if (portrait()) {
        const arrow = arrowAt(x, y);
        if (arrow) stepHero(arrow);
        else swipe = { x: x - surface.view.x, y };
        return;
      }
      const i = heroAt(x, y);
      // A finger can't hover (a phone held sideways): its first tap lights a hero, as the mouse over it does, so
      // INVENTORY can open it; a tap on the lit one picks it.
      if (i >= 0 && surface.finger && !picked && i !== focus) focus = i;
      else if (i >= 0) choose(i);
    },
    pointerUp(x, y) {
      if (popup && cancelHeld) {
        cancelHeld = false;
        if (onCancel(x, y)) popupBack();
        return;
      }
      if (popup && portrait()) cancelButton.up(x, y);
      for (const b of popup ?? buttons) b.up(x, y);
      if (!swipe) return;
      // Portrait: a sideways swipe brings out the next hero that way round (dragging the circle along), a tap the
      // one under it; a tap on the hero already out starts the run.
      const dx = x - surface.view.x - swipe.x;
      const dy = y - swipe.y;
      swipe = null;
      if (leaving || popup) return;
      if (Math.abs(dx) >= SWIPE && Math.abs(dx) > Math.abs(dy)) stepHero(dx < 0 ? 1 : -1);
      else if (Math.abs(dx) < TAP && Math.abs(dy) < TAP) {
        const i = heroAt(x, y);
        if (i >= 0 && heroes[i] === picked) choose(i);
        else if (i >= 0) bring(i);
      }
    },
    key(e) {
      if (leaving) return true;
      if (popup) {
        if (e.code === 'Escape') {
          play('click');
          popupBack();
          return true;
        }
        if (!buttonKeys(e, popup) && !popup.some((b) => b.focused) && (e.code === 'Enter' || e.code === 'NumpadEnter')) enter();
        return true;
      }
      const steps = e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 0;
      if (steps && portrait()) stepHero(steps);
      else if (steps && !picked) focus = (Math.max(focus, steps > 0 ? -1 : 0) + steps + heroes.length) % heroes.length;
      // Enter is START's key, and waits for a pick as it does; Space picks the lit hero, as a click on it would. A pad's
      // A presses Enter (padControl.ts) and has no Space, so with no hero picked yet it picks the lit one (the first if
      // none is lit), and the next A starts as Enter does (HOR-511 with HOR-507).
      else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !picked && inputMode() === 'pad') choose(focus >= 0 ? focus : 0);
      else if (e.code === 'Enter' || e.code === 'NumpadEnter') go();
      else if (e.code === 'Space') choose(picked ? heroes.indexOf(picked) : focus);
      // The in-run inventory's keys open the lit hero's.
      else if (e.code === 'KeyI' || e.code === 'KeyC') inventory.press();
      else if (e.code === 'Escape') {
        play('click');
        if (picked) cancel();
        else nav.menu();
      } else return steps !== 0;
      return true;
    },
  };
}
