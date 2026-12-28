// The title card as an act begins: its numeral, name and zone in D2's Exocet fonts, fading in over the game and
// out again while the act's music starts. Drawn in D2's 800×600 frame like the rest of the interface.
import type { UiArt } from '../ui.ts';
import './frontend.css';

export interface ActTitle {
  numeral: string;
  name: string;
  zone: string;
  /** A Terror tier's run (HOR-558): its tier over the act, "TERROR TIER 7", in gold. */
  tier?: string;
  /** Its affixes (HOR-548), one a line under the zone, in D2's blue for a magic mod. */
  affixes?: string[];
}

export class ActCard {
  private ui: UiArt;
  private root = document.createElement('div');
  /** The card is up, with the element it shows in, and has faded (HOR-156: the centre column stands under it). */
  onShown: ((card: HTMLElement) => void) | null = null;
  onHidden: (() => void) | null = null;

  constructor(ui: UiArt) {
    this.ui = ui;
    this.root.id = 'act-card';
    this.root.className = 'hidden';
    this.root.setAttribute('aria-live', 'polite');
    // Under the overlays (level-up, pause), over the HUD.
    const hud = document.getElementById('hud');
    if (hud) hud.after(this.root);
    else document.body.append(this.root);
    this.root.addEventListener('animationend', () => {
      this.root.classList.add('hidden');
      this.onHidden?.();
    });
  }

  show({ numeral, name, zone, tier, affixes = [] }: ActTitle) {
    const { fonts, colors } = this.ui;
    const lines: HTMLCanvasElement[] = [];
    const add = (canvas: HTMLCanvasElement | undefined, className: string) => {
      if (!canvas) return;
      canvas.classList.add(className);
      lines.push(canvas);
    };
    if (tier) add(fonts.font16?.canvas(tier, { color: colors.gold, shadow: true }), 'act-tier');
    // The Cow tier's (HOR-551) is no act: the farm's name alone.
    if (numeral) add(fonts.font42?.canvas(`ACT ${numeral}`, { shadow: true }), 'act-numeral');
    add(fonts.font30?.canvas(name, { shadow: true }), 'act-name');
    if (zone) add(fonts.font16?.canvas(zone, { color: colors.tan, shadow: true }), 'act-zone');
    affixes.forEach((affix) => add(fonts.font16?.canvas(affix, { color: colors.blue, shadow: true }), 'act-affix'));
    this.root.replaceChildren(...lines);
    const listed = affixes.length ? `. ${affixes.join(', ')}` : '';
    const where = numeral ? `Act ${numeral}: ${name}. ${zone}` : name;
    this.root.setAttribute('aria-label', tier ? `${tier} · ${where}${listed}` : where);
    // Portrait (HOR-92): D2's 800×600 frame would shrink the card to a strip at the foot of a phone, so it stands on
    // its own in the upper third, as large as the front end draws D2 there and never wider than the screen
    // (html.portrait in frontend.css). The scale takes in the padding (40 px a side), so the shading stays on screen.
    const widest = Math.max(1, ...lines.map((line) => line.width));
    const width = Math.min(innerWidth, innerHeight);
    this.root.style.setProperty('--act-scale', String(Math.min(1.3, (width - 16) / (widest + 80))));
    // Restart the fade even if the last card is still up.
    this.root.classList.add('hidden');
    void this.root.offsetWidth;
    this.root.classList.remove('hidden');
    this.onShown?.(this.root);
  }
}
