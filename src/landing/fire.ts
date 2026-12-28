// The landing hero's fire (HOR-730): no picture, only light. A fire below the bottom edge whose glow breathes and
// flickers, two lesser fires off the corners, smoke rising slow through it, and embers drifting up, as the setup page's
// do (desktop/setup/ember.ts). One canvas, screened over the hero's dark (landing.css .fire), drawn from a few sprites
// made once, so it costs no bytes and little time. It sleeps while the hero is off the screen or the tab hidden, and
// with reduced motion it draws one still frame.

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  hot: boolean;
  age: number;
  life: number;
  wobble: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  grow: number;
  age: number;
  life: number;
  spin: number;
}

/** A soft round sprite: `stops` from its middle out, drawn once at `size` px. */
function sprite(size: number, stops: [number, string][]) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return canvas;
}

/** A smoke puff: a few soft blobs lumped together, so it isn't a perfect disc. */
function smokeSprite(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const blob = sprite(size, [
    [0, 'rgb(120 82 56 / 0.5)'],
    [0.5, 'rgb(80 52 36 / 0.22)'],
    [1, 'rgb(40 26 18 / 0)'],
  ]);
  for (let i = 0; i < 6; i++) {
    const r = size * (0.45 + Math.random() * 0.35);
    const x = size / 2 + (Math.random() - 0.5) * size * 0.35 - r / 2;
    const y = size / 2 + (Math.random() - 0.5) * size * 0.3 - r / 2;
    g.drawImage(blob, x, y, r, r);
  }
  return canvas;
}

export function startFire(canvas: HTMLCanvasElement) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hot = sprite(64, [
    [0, 'rgb(255 244 200 / 1)'],
    [0.18, 'rgb(255 190 90 / 0.9)'],
    [0.45, 'rgb(255 100 20 / 0.28)'],
    [1, 'rgb(120 20 0 / 0)'],
  ]);
  const warm = sprite(64, [
    [0, 'rgb(255 210 130 / 0.95)'],
    [0.2, 'rgb(255 130 40 / 0.7)'],
    [0.5, 'rgb(200 60 10 / 0.2)'],
    [1, 'rgb(90 10 0 / 0)'],
  ]);
  const smokes = [smokeSprite(192), smokeSprite(192), smokeSprite(192)];
  let sparks: Spark[] = [];
  let puffs: Puff[] = [];
  let frame = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  let awake = true;

  const spark = (anywhere: boolean): Spark => {
    const life = 4 + Math.random() * 7;
    // Most from the middle, where the fire is; a few from anywhere along the floor.
    const x = Math.random() < 0.7 ? width * (0.5 + (Math.random() + Math.random() - 1) * 0.42) : width * Math.random();
    return {
      x,
      y: anywhere ? height * (0.25 + 0.75 * Math.random()) : height + 6,
      vx: (Math.random() - 0.5) * 18,
      vy: -(22 + Math.random() * 48) * Math.max(0.7, height / 800),
      size: 0.8 + Math.random() * 2,
      hot: Math.random() < 0.35,
      age: anywhere ? Math.random() * life * 0.6 : 0,
      life,
      wobble: Math.random() * 10,
    };
  };

  const puff = (anywhere: boolean): Puff => {
    const life = 14 + Math.random() * 12;
    return {
      x: width * (0.5 + (Math.random() - 0.5) * 0.9),
      y: anywhere ? height * (0.35 + 0.65 * Math.random()) : height + 80,
      vx: (Math.random() - 0.5) * 8,
      vy: -(10 + Math.random() * 14) * Math.max(0.7, height / 800),
      size: Math.max(width, height) * (0.22 + Math.random() * 0.16),
      grow: 1.4 + Math.random() * 0.8,
      age: anywhere ? Math.random() * life * 0.7 : 0,
      life,
      spin: Math.random() * Math.PI * 2,
    };
  };

  const resize = () => {
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  /** A fire's glow at (x, y), `reach` px across, breathing with `breath`. */
  const glow = (x: number, y: number, reach: number, strength: number) => {
    const gradient = g.createRadialGradient(x, y, 0, x, y, reach);
    gradient.addColorStop(0, `rgb(255 120 35 / ${0.62 * strength})`);
    gradient.addColorStop(0.3, `rgb(190 60 15 / ${0.32 * strength})`);
    gradient.addColorStop(0.65, `rgb(90 22 6 / ${0.1 * strength})`);
    gradient.addColorStop(1, 'rgb(0 0 0 / 0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, width, height);
  };

  const draw = (now: number) => {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    const t = now / 1000;
    if (canvas.width !== Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 1.5))) resize();
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, width, height);

    // The fires: the great one under the floor, its slow breath with a quicker flicker on it, and two off the corners.
    const breath = 0.78 + 0.12 * Math.sin(t * 0.8) + 0.07 * Math.sin(t * 4.7 + Math.sin(t * 1.9) * 2) + 0.03 * Math.sin(t * 11.3);
    const span = Math.max(width, height);
    glow(width / 2, height * 1.1, span * 0.78, breath);
    glow(-width * 0.04, height * 1.02, span * 0.42, 0.55 + 0.12 * Math.sin(t * 3.1 + 1));
    glow(width * 1.04, height * 1.02, span * 0.42, 0.55 + 0.12 * Math.sin(t * 2.6 + 4));

    // Smoke, rising slow and spreading, lit from below: a warm haze where the fire is, thinning as it climbs.
    const wantedPuffs = calm ? 6 : width < 720 ? 7 : 11;
    while (puffs.length < wantedPuffs) puffs.push(puff(true));
    puffs = puffs.filter((p, i) => {
      p.age += dt;
      p.x += (p.vx + Math.sin(t * 0.3 + p.spin) * 6) * dt;
      p.y += p.vy * dt;
      if (p.age > p.life) return false;
      const k = p.age / p.life;
      const alpha = Math.min(1, k * 4) * (1 - k) * (0.35 + 0.65 * Math.min(1, p.y / height));
      const size = p.size * (1 + (p.grow - 1) * k);
      g.globalAlpha = alpha * 0.55;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.spin + t * 0.02 * (i % 2 ? 1 : -1));
      g.drawImage(smokes[i % smokes.length], -size / 2, -size / 2, size, size);
      g.restore();
      return true;
    });
    while (puffs.length < wantedPuffs) puffs.push(puff(false));

    // Embers, about one per 7000 px², rising and swaying, brightest young, flickering as they cool.
    const wanted = calm ? Math.round((width * height) / 30000) : Math.round((width * height) / 7000);
    while (sparks.length < wanted) sparks.push(spark(true));
    g.globalCompositeOperation = 'lighter';
    sparks = sparks.filter((s) => {
      s.age += dt;
      s.x += (s.vx + Math.sin(t * 1.3 + s.wobble) * 16) * dt;
      s.y += s.vy * dt;
      if (s.age > s.life || s.y < -10) return false;
      const left = 1 - s.age / s.life;
      const flicker = 0.65 + 0.35 * Math.sin(t * 13 + s.wobble * 7);
      g.globalAlpha = Math.min(1, s.age * 3) * left * flicker;
      const r = s.size * (0.6 + 0.4 * left) * 4;
      g.drawImage(s.hot ? hot : warm, s.x - r, s.y - r, r * 2, r * 2);
      return true;
    });
    while (sparks.length < wanted) sparks.push(spark(false));
    g.globalAlpha = 1;

    if (!calm && awake) frame = requestAnimationFrame(draw);
  };

  const wake = () => {
    cancelAnimationFrame(frame);
    last = 0;
    frame = requestAnimationFrame(draw);
  };

  resize();
  addEventListener('resize', resize);
  if (calm) {
    // One still frame: the glow, the haze and a few embers where they are.
    requestAnimationFrame(draw);
    addEventListener('resize', () => requestAnimationFrame(draw));
    return;
  }
  const seen = { hero: true, page: !document.hidden };
  const update = () => {
    const next = seen.hero && seen.page;
    if (next === awake) return;
    awake = next;
    if (awake) wake();
    else cancelAnimationFrame(frame);
  };
  if (typeof IntersectionObserver !== 'undefined') {
    new IntersectionObserver((entries) => {
      seen.hero = entries.some((e) => e.isIntersecting);
      update();
    }).observe(canvas);
  }
  document.addEventListener('visibilitychange', () => {
    seen.page = !document.hidden;
    update();
  });
  wake();
}
