// The mercenary's portrait in D2's top-left corner (HOR-1681, docs/design/2026-10-21-mercenaries.md §7.1): his type's
// 46×41 portrait from ui\HIREABLES, D2's life bar under it (ui\MENU\partybar.dc6's 46×4 frame, filled by his life), and
// his name, level and life in its hover box. Dimmed before he joins, dark with an empty bar while he's dead, and fallen
// in a run lighting up again from the bottom as his seconds pass till he gets up (HOR-8762, the skill buttons' recharge
// shutter), gone with none hired. The build strip slides right by its width (style.css, body.has-merc); on a phone held upright it sits at
// the left edge under the gold. The art is the Hirelings part's (hirelingArt.ts); without it the portrait is a plain
// framed square in his place, so his life still reads.
import type { HoverLine } from './cardLayout.ts';
import type { D2Hud } from './d2hud.ts';
import { d2Url } from './d2url.ts';
import { MERC_TYPE_NAMES } from './hire.ts';
import { loadHirelings, type HirelingsManifest } from './hirelingArt.ts';
import { lifeText } from './life.ts';
import type { MercStatus } from './merc.ts';

/** The widest the waiting line runs: the portrait's, and the gap the build strip leaves beside it (style.css). */
const JOINS_WIDTH = 56;
/** D2's party life bar's colours: green while he's well, yellow from half his life, red under a quarter. */
const BAR_COLOURS = { well: '#18a818', hurt: '#d8c418', low: '#c81818' } as const;

/**
 * What the portrait shows of `view`: its state, his life bar in whole pixels of its 44 and their colour, and while he
 * waits for his hire level the line under it (HOR-2406): its hover box said so, and a phone has no hover.
 */
export function portraitState(view: MercStatus | null) {
  if (!view) return null;
  const life = !view.dead && view.maxLife > 0 ? Math.max(0, Math.min(1, view.life / view.maxLife)) : 0;
  const colour = life >= 0.5 ? BAR_COLOURS.well : life >= 0.25 ? BAR_COLOURS.hurt : BAR_COLOURS.low;
  const joins = view.joinsAt !== null && !view.dead ? `Joins at level ${view.joinsAt}` : null;
  // Fallen in a run (HOR-8762): the dark share still over his face, in whole pixels of its 41, as he comes back.
  const veil = view.dead && view.back != null ? Math.round((1 - Math.max(0, Math.min(1, view.back))) * 41) : null;
  // HUD revive countdown (QoL suite): whole seconds left while he lies fallen and is on his way back.
  const countdown = view.dead && view.back != null && view.reviveLeft != null ? view.reviveLeft : null;
  return { waiting: view.joinsAt !== null, dead: view.dead, pixels: Math.round(life * 44), colour, joins, veil, countdown };
}

/** His hover box: his name, his type, then his level and life, or when he joins, or that he's fallen; his auras last. */
export function portraitLines(view: MercStatus | null): HoverLine[] {
  if (!view) return [];
  // Without D2's names (no Hirelings part) his name is his type's, said once.
  const lines: HoverLine[] = [{ text: view.name, color: 'white' }];
  if (view.name !== MERC_TYPE_NAMES[view.type]) lines.push({ text: MERC_TYPE_NAMES[view.type], color: 'grey' });
  // Fallen in a run he gets up on his own (HOR-8762); one a run ended before that is up at the next run's start.
  if (view.dead) {
    lines.push({ text: view.back != null ? 'Fallen: back on his feet soon' : 'Fallen: back in your next run', color: 'red' });
    if (view.reviveLeft != null) lines.push({ text: `Revives in ${view.reviveLeft}s`, color: 'white' });
  } else if (view.joinsAt !== null) lines.push({ text: `Joins at level ${view.joinsAt}`, color: 'grey' });
  else {
    lines.push({ text: `Level ${view.level}`, color: 'white' });
    lines.push({ text: `Life: ${view.hpText ?? lifeText(view.life, view.maxLife)}`, color: 'white' });
  }
  for (const aura of view.auraLines ?? []) lines.push({ text: aura, color: 'blue' });
  return lines;
}

/** What the portrait needs of the HUD: D2's hover box over a node, and D2's text. */
type Hover = Pick<D2Hud, 'hover' | 'canvas'>;

export class MercPortrait {
  readonly node = document.createElement('div');
  private face = document.createElement('div');
  private bar = document.createElement('div');
  private fill = document.createElement('div');
  /** The dark share over his face while he comes back (HOR-8762). */
  private veil = document.createElement('div');
  /** "Joins at level 15" under the bar while he waits (HOR-2406). */
  private joins = document.createElement('div');
  /** "12s" over his face while he lies fallen and comes back (HUD revive countdown). */
  private countdown = document.createElement('div');
  private readonly hud: Hover;
  private view: MercStatus | null = null;
  private art: HirelingsManifest | null = null;
  /** What it shows now, so a frame that changes nothing touches no style. */
  private shown = '';

  constructor(hud: Hover, parent: HTMLElement) {
    this.node.id = 'merc';
    this.node.className = 'hidden';
    this.face.className = 'merc-face';
    this.bar.className = 'merc-bar';
    this.fill.className = 'merc-fill';
    this.joins.className = 'merc-joins';
    this.veil.className = 'merc-veil';
    this.countdown.className = 'merc-countdown';
    this.countdown.classList.add('hidden');
    this.face.append(this.veil);
    this.bar.append(this.fill);
    this.node.append(this.face, this.bar, this.joins, this.countdown);
    parent.append(this.node);
    this.hud = hud;
    hud.hover(this.node, () => portraitLines(this.view));
    void loadHirelings().then((art) => {
      this.art = art;
      this.shown = '';
      this.update(this.view);
    });
  }

  /** The run's mercenary (merc.ts mercStatus), or the camp's from the save; null with none hired. */
  update(view: MercStatus | null) {
    this.view = view;
    const state = portraitState(view);
    const key = view && state ? `${view.type}|${state.dead}|${state.waiting}|${state.pixels}|${state.joins}|${state.veil}|${state.countdown ?? ''}|${!!this.art}` : '';
    if (key === this.shown) return;
    this.shown = key;
    document.body.classList.toggle('has-merc', !!view);
    this.node.classList.toggle('hidden', !view);
    if (!view || !state) return;
    this.node.classList.toggle('waiting', state.waiting);
    this.node.classList.toggle('dead', state.dead);
    this.node.classList.toggle('coming', state.veil !== null);
    this.veil.style.height = `${state.veil ?? 0}px`;
    this.countdown.classList.toggle('hidden', state.countdown == null);
    this.countdown.style.display = state.countdown == null ? 'none' : '';
    const countdownText = state.countdown == null ? '' : `${state.countdown}s`;
    this.countdown.dataset.countdownText = countdownText;
    // The HUD draws the countdown as a D2 bitmap canvas; only write plain-text fallback when no canvas stands.
    if (!this.countdown.querySelector('canvas')) {
      this.countdown.textContent = countdownText;
      // Invalidate the HUD's draw cache so it redraws the canvas for the text just written.
      this.countdown.dataset.countdown = '';
    }
    this.joins.replaceChildren(...(state.joins ? [this.hud.canvas(state.joins, 'font6', 'white', { maxWidth: JOINS_WIDTH, balance: true })] : []));
    const art = this.art;
    const portrait = art?.types[view.type]?.portrait;
    this.face.style.backgroundImage = portrait ? `url("${d2Url(portrait)}")` : '';
    // D2's portrait has its own frame; the plain square, a thin one of D2's colour.
    this.face.classList.toggle('plain', !portrait);
    this.bar.style.backgroundImage = art ? `url("${d2Url(art.lifeBar)}")` : '';
    // The bar in whole pixels of its 44, as D2 fills it inside its frame.
    this.fill.style.width = `${state.pixels}px`;
    this.fill.style.background = state.colour;
  }
}
