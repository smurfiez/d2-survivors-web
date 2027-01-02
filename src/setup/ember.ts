// The setup screen's own look, for before any of D2's art is on the machine: only our art and code. A dark 4:3
// stage over a slow fire glow with embers rising through it (a canvas behind the page), our icon and wordmark, and
// the page in HTML with stone buttons drawn in CSS (setup.css).
import { shouldAutoFocus, type Look, type Page } from './page.ts';

const $ = (id: string) => document.getElementById(id)!;

export class EmberLook implements Look {
  private fire = new Embers($('embers') as HTMLCanvasElement);
  /** The page's buttons by label, kept between renders so focus survives the clock ticking. */
  private shown = '';

  show(page: Page) {
    $('heading').textContent = page.heading;
    $('heading').hidden = !page.heading;
    document.querySelector('.page')?.classList.toggle('panel', !!page.panel);
    $('lines').replaceChildren(
      ...page.lines.map((line) => {
        const p = document.createElement('p');
        p.className = `line ${line.tone ?? 'plain'}`;
        p.textContent = line.text;
        return p;
      }),
    );
    const progress = $('progress');
    progress.hidden = !page.progress;
    if (page.progress) {
      const busy = page.progress.fraction === 'busy';
      progress.classList.toggle('busy', busy);
      $('fill').style.width = busy ? '' : `${100 * (page.progress.fraction as number)}%`;
      $('caption').textContent = page.progress.caption;
    }
    const actions = $('actions');
    const labels = page.actions.map((a) => `${a.label}|${a.disabled ?? false}`).join('/');
    if (labels !== this.shown) {
      this.shown = labels;
      actions.replaceChildren(
        ...page.actions.map((action, i) => {
          const button = document.createElement('button');
          button.className = i === 0 ? 'stone primary' : 'stone';
          button.textContent = action.label;
          button.disabled = action.disabled ?? false;
          return button;
        }),
      );
      if (shouldAutoFocus(page.actions)) {
        (actions.firstElementChild as HTMLButtonElement | null)?.focus({ preventScroll: true });
      }
    }
    // The handlers change with each page (they close over its state), the buttons only when their labels do.
    page.actions.forEach((action, i) => ((actions.children[i] as HTMLButtonElement).onclick = action.run));
    // The page's quiet link, under the buttons.
    let link = document.getElementById('link') as HTMLButtonElement | null;
    if (!link && page.link) {
      link = document.createElement('button');
      link.id = 'link';
      link.className = 'link';
      actions.after(link);
    }
    if (link) {
      link.hidden = !page.link;
      link.textContent = page.link?.label ?? '';
      link.onclick = page.link?.run ?? null;
    }
  }

  /** The D2 look has taken over: no more drawing behind it. */
  stop() {
    this.fire.stop();
  }
}

/** One ember: where it is, how it drifts, how hot and how long it lives. */
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  heat: number;
  age: number;
  life: number;
  wobble: number;
}

/**
 * A fire glowing below the bottom edge and embers drifting up from it, flickering as they cool. Drawn in CSS pixels
 * at the screen's resolution, so it stays sharp at any window size; fewer and slower with reduced motion.
 */
class Embers {
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private sparks: Spark[] = [];
  private frame = 0;
  private last = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d')!;
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.canvas.hidden = true;
  }

  private draw(now: number) {
    const dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
    this.last = now;
    const t = now / 1000;
    const { canvas, g } = this;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#050302';
    g.fillRect(0, 0, width, height);

    // The fire under the floor: a wide low glow that breathes, with a quicker flicker on top.
    const breath = 0.75 + 0.15 * Math.sin(t * 0.9) + 0.1 * Math.sin(t * 5.3 + Math.sin(t * 1.7) * 2);
    const glow = g.createRadialGradient(width / 2, height * 1.08, 0, width / 2, height * 1.08, Math.max(width, height) * 0.75);
    glow.addColorStop(0, `rgb(255 110 30 / ${0.42 * breath})`);
    glow.addColorStop(0.35, `rgb(150 40 10 / ${0.22 * breath})`);
    glow.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, width, height);

    // Embers, about one per 9000 px² of window, rising and swaying, brightest young.
    const wanted = this.calm ? 0 : Math.round((width * height) / 9000);
    while (this.sparks.length < wanted) this.sparks.push(this.spark(width, height, true));
    g.globalCompositeOperation = 'lighter';
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      s.x += (s.vx + Math.sin(t * 1.3 + s.wobble) * 14) * dt;
      s.y += s.vy * dt;
      if (s.age > s.life || s.y < -10) return false;
      const left = 1 - s.age / s.life;
      const flicker = 0.7 + 0.3 * Math.sin(t * 13 + s.wobble * 7);
      const alpha = Math.min(1, s.age * 3) * left * flicker;
      const r = s.size * (0.6 + 0.4 * left);
      const halo = g.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 4);
      halo.addColorStop(0, `rgb(255 ${Math.round(150 + 80 * s.heat)} ${Math.round(60 * s.heat)} / ${alpha})`);
      halo.addColorStop(0.25, `rgb(255 ${Math.round(90 + 60 * s.heat)} 20 / ${alpha * 0.5})`);
      halo.addColorStop(1, 'rgb(120 20 0 / 0)');
      g.fillStyle = halo;
      g.fillRect(s.x - r * 4, s.y - r * 4, r * 8, r * 8);
      return true;
    });
    while (this.sparks.length < wanted) this.sparks.push(this.spark(width, height, false));
    this.frame = requestAnimationFrame((next) => this.draw(next));
  }

  /** A new ember from the bottom edge, or anywhere on screen when filling it the first time. */
  private spark(width: number, height: number, anywhere: boolean): Spark {
    const life = 4 + Math.random() * 6;
    return {
      x: width * (0.1 + 0.8 * Math.random()),
      y: anywhere ? height * Math.random() : height + 8,
      vx: (Math.random() - 0.5) * 16,
      vy: -(18 + Math.random() * 42) * (height / 700),
      size: 0.8 + Math.random() * 1.8,
      heat: Math.random(),
      age: anywhere ? Math.random() * life * 0.6 : 0,
      life,
      wobble: Math.random() * 10,
    };
  }
}
