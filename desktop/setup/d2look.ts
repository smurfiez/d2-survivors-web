// The setup screen dressed as Diablo II, once its front end has been read from the player's own install (main.ts
// serves it under ./d2/, as the game's): LoD's title backdrop with the burning logo and our SURVIVORS, the page in
// D2's bitmap fonts, D2's stone buttons, the options slider's frame as the progress bar with the pentagrams spinning
// beside it, and the title music. It draws with the game's own front end (src/game/frontend): its 800×600 Surface,
// letterboxed at 4:3 and scaled with nearest-neighbour, its Buttons and its subtitle.
import { addAudio, playMusic } from '../../src/game/audio.ts';
import type { FrontendManifest } from '../../src/game/frontend/manifest.ts';
import { drawSubtitle } from '../../src/game/frontend/subtitle.ts';
import { Button, buttonKeys, HEIGHT, Surface, WIDTH, type Screen } from '../../src/game/frontend/surface.ts';
import { loadUi, type Rgb } from '../../src/game/ui.ts';
import type { Line, Look, Page } from './page.ts';

/** The title music, a little under the game's level: setup is a wait, not a show. */
const MUSIC_LEVEL = 0.6;
const FADE_IN = 1;

/** Each kind of line's colour, D2's where it has one. */
const TONES: Record<NonNullable<Line['tone']>, Rgb> = {
  plain: [216, 208, 192],
  dim: [150, 140, 120],
  path: [199, 179, 119],
  warning: [255, 168, 0],
  problem: [255, 77, 77],
};

const TEXT_WIDTH = 620;
const BUTTON_GAP = 7;
/** The options slider's bar: its frame is 290×33 with a 3 px border. */
const BAR = { width: 290, height: 33, inset: 3 };
/**
 * The game's FOOTER and, on a line of its own, its COPYRIGHT (src/game/frontend/screens.ts, HOR-496, HOR-1315), word
 * for word: each line translates as the game's does.
 */
export const NOTICE =
  'Unofficial fan project, not affiliated with Blizzard Entertainment. Diablo II® is a trademark of Blizzard Entertainment, Inc.\n©2000, 2001, 2021 Blizzard Entertainment, Inc. All rights reserved.';

/** Loads the front end's art and fonts; null when they aren't all there. */
export async function loadD2Look(): Promise<D2Look | null> {
  const ui = await loadUi();
  if (!ui || !ui.fonts.font16 || !ui.fonts.font30 || !ui.fonts.fontexocet10) return null;
  const manifest = (await fetch('./d2/frontend.json').then((r) => r.json())) as FrontendManifest;
  const surface = new Surface(ui);
  await surface.ready([manifest.title, ...manifest.logo.layers.map((l) => l.file), ...manifest.buttons.wide, manifest.options.bar, manifest.options.pentagram.file]);
  const music = manifest.audio.music.title;
  if (music) {
    addAudio({ sounds: {}, music: { title: { ...music, volume: music.volume * MUSIC_LEVEL } } });
    playMusic('title');
  }
  return new D2Look(surface, manifest);
}

class D2Look implements Look {
  private surface: Surface;
  private manifest: FrontendManifest;
  private page: Page | null = null;
  private buttons: Button[] = [];
  /** The buttons' labels, to tell a new set from the same one again (the clock re-renders every second). */
  private labels = '';
  /** Whose game it isn't, at the foot of the screen as on the title screen. */
  private notice: HTMLCanvasElement;

  constructor(surface: Surface, manifest: FrontendManifest) {
    this.surface = surface;
    this.manifest = manifest;
    this.notice = surface.text(NOTICE, { font: 'font8', color: [120, 110, 95], maxWidth: WIDTH - 16 });
  }

  show(page: Page) {
    this.page = page;
    // A page's link is one more stone here: D2's front end has no small links.
    const actions = D2Look.actions(page);
    const labels = actions.map((a) => a.label).join('/');
    if (labels !== this.labels) {
      this.labels = labels;
      // D2's wide buttons ending just above the notice: one or two in a column, more two to a row (an odd last one
      // centred), so the page above keeps its room.
      const n = actions.length;
      const perRow = n > 2 ? 2 : 1;
      const rows = Math.ceil(n / perRow);
      const top = HEIGHT - this.notice.height - 18 - rows * 35 - (rows - 1) * BUTTON_GAP;
      const place = (i: number) => {
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, n - row * perRow);
        const left = (WIDTH - inRow * 272 - (inRow - 1) * 16) / 2;
        return { x: left + (i % perRow) * (272 + 16), y: top + row * (35 + BUTTON_GAP) };
      };
      // D2's labels are Exocet capitals; its font has no ellipsis. Each runs whatever its place on the page does now:
      // the actions close over the page's state, which changes with every render while the buttons stay (so a press
      // held across the clock's tick still clicks).
      this.buttons = actions.map((action, i) => {
        const { x, y } = place(i);
        return new Button('wide', this.manifest.buttons.wide, x, y, action.label.replace('…', '').toUpperCase(), () => (this.page ? D2Look.actions(this.page)[i]?.run() : undefined));
      });
    }
    actions.forEach((action, i) => (this.buttons[i].disabled = action.disabled ?? false));
    if (!this.surface.open) this.surface.show(this.screen());
  }

  private static actions(page: Page) {
    return page.link ? [...page.actions, page.link] : page.actions;
  }

  private screen(): Screen {
    const buttons = () => this.buttons;
    return {
      draw: (g, t) => this.draw(g, t),
      pointerMove: (x, y) => buttons().forEach((b) => b.move(x, y)),
      pointerDown: (x, y) =>
        buttons().forEach((b) => {
          b.focused = false;
          b.down(x, y);
        }),
      pointerUp: (x, y) => buttons().forEach((b) => b.up(x, y)),
      // D2's buttons never light up on their own; with none picked by the arrows, Enter runs the first (the main action).
      key: (e) => {
        if (buttonKeys(e, buttons())) return true;
        const first = buttons().find((b) => !b.disabled);
        if (!first || (e.code !== 'Enter' && e.code !== 'NumpadEnter')) return false;
        first.press();
        return true;
      },
    };
  }

  private draw(g: CanvasRenderingContext2D, t: number) {
    const { surface, manifest } = this;
    const page = this.page!;
    surface.picture(g, manifest.title);
    const { logo } = manifest;
    const frame = (layer: (typeof logo.layers)[number], at: number) => Math.floor(at * layer.fps) % layer.frames;
    for (const layer of logo.layers) surface.anim(g, layer, frame(layer, t), logo.x, logo.y);
    drawSubtitle(g, t, (fire, at) => {
      for (const layer of logo.layers) if (layer.blend === 'add') surface.anim(fire, layer, frame(layer, at), logo.x, logo.y);
    }, surface.ui.fonts.font42);

    // The gate darkens under the logo, so the page reads over it as D2's menus read over theirs.
    const shade = g.createLinearGradient(0, 228, 0, 300);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)');
    shade.addColorStop(1, 'rgb(0 0 0 / 0.72)');
    g.fillStyle = shade;
    g.fillRect(0, 228, WIDTH, HEIGHT - 228);

    let y = 246;
    if (page.heading) {
      surface.print(g, page.heading, WIDTH / 2, y, { font: 'font30' });
      y += 30 + 14;
    }
    const texts = page.lines
      .filter((line) => line.text)
      .map((line) => surface.text(line.tone === 'path' ? this.fitPath(line.text) : line.text, { font: 'font16', color: TONES[line.tone ?? 'plain'], maxWidth: TEXT_WIDTH }));
    if (page.panel && texts.length) {
      // A panel of D2's dark glass with a thin gold rim, as its menus' boxes are, behind the details.
      const height = texts.reduce((sum, text) => sum + text.height + 8, 0) + 16;
      const left = Math.round(WIDTH / 2 - TEXT_WIDTH / 2) - 16;
      g.fillStyle = 'rgb(0 0 0 / 0.75)';
      g.fillRect(left, y - 12, TEXT_WIDTH + 32, height);
      g.strokeStyle = 'rgb(160 132 72 / 0.8)';
      g.lineWidth = 1;
      g.strokeRect(left + 0.5, y - 11.5, TEXT_WIDTH + 31, height - 1);
    }
    for (const text of texts) {
      g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), y);
      y += text.height + 8;
    }
    if (page.progress) this.bar(g, t, y + 6, page.progress);

    for (const b of this.buttons) b.draw(g, surface);
    g.drawImage(this.notice, Math.round(WIDTH / 2 - this.notice.width / 2), HEIGHT - this.notice.height - 6);

    if (t < FADE_IN) {
      g.fillStyle = `rgb(0 0 0 / ${1 - t / FADE_IN})`;
      g.fillRect(0, 0, WIDTH, HEIGHT);
    }
  }

  /** A folder too wide for a line (D2's fonts wrap only at spaces), with its leading folders cut to an ellipsis. */
  private fitPath(path: string) {
    const font = this.surface.ui.fonts.font16!;
    const sep = path.includes('\\') ? '\\' : '/';
    const parts = path.split(sep);
    let fitted = path;
    for (let cut = 1; font.width(fitted) > TEXT_WIDTH && cut < parts.length - 1; cut++) fitted = `...${sep}${parts.slice(cut + 1).join(sep)}`;
    return fitted;
  }

  /** The options slider's frame, filled with fire as far as the extraction has gone, a pentagram spinning each side. */
  private bar(g: CanvasRenderingContext2D, t: number, y: number, progress: NonNullable<Page['progress']>) {
    const { surface, manifest } = this;
    const x = Math.round((WIDTH - BAR.width) / 2);
    const inner = { x: x + BAR.inset, y: y + BAR.inset, width: BAR.width - 2 * BAR.inset, height: BAR.height - 2 * BAR.inset };
    g.fillStyle = 'rgb(0 0 0 / 0.8)';
    g.fillRect(inner.x, inner.y, inner.width, inner.height);
    // Busy: a glow running back and forth. Otherwise filled up to the fraction.
    const busy = progress.fraction === 'busy';
    const from = busy ? inner.x + (inner.width * 0.75 * (1 + Math.sin(t * 2))) / 2 : inner.x;
    const width = busy ? inner.width * 0.25 : Math.round(inner.width * (progress.fraction as number));
    if (width > 0) {
      const fire = g.createLinearGradient(0, inner.y, 0, inner.y + inner.height);
      fire.addColorStop(0, '#f6b04a');
      fire.addColorStop(0.35, '#c8461a');
      fire.addColorStop(1, '#4a0804');
      g.fillStyle = fire;
      g.fillRect(from, inner.y, width, inner.height);
      // The fire's edge flickers.
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.25 + 0.15 * Math.sin(t * 9) * Math.sin(t * 3.7);
      g.fillStyle = '#ff7a20';
      g.fillRect(from + width - 4, inner.y, 4, inner.height);
      g.restore();
    }
    surface.picture(g, manifest.options.bar, x, y);
    // The pentagrams D2 spins beside the chosen line of its options, here either side of the bar.
    const pent = manifest.options.pentagram;
    const frame = Math.floor(t * pent.fps) % pent.frames;
    const cy = y + BAR.height / 2 - pent.height / 2 + pent.originY;
    surface.anim(g, pent, frame, x - pent.width - 6 + pent.originX, cy);
    surface.anim(g, pent, frame, x + BAR.width + 6 + pent.originX, cy);
    surface.print(g, progress.caption, WIDTH / 2, y + BAR.height + 8, { font: 'font16', color: TONES.dim });
  }
}
