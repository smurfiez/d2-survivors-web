// HOR-4429. Original additive pixel effects. The local preview bakes each
// strip once. No drawing, random sampling or texture generation during combat.
const tau = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const flare = (x: number, y: number) => Math.max(0, 1 - Math.abs(x * y) / 5 - Math.hypot(x, y) / 12);
const fract = (x: number) => x - Math.floor(x);

const violet = [0x000000, 0x100525, 0x321163, 0x5d1dae, 0x9637ea, 0xe152ef, 0xff9aff, 0xffdaff, 0xffffff];
const flame = [0x000000, 0x240511, 0x54071a, 0x97132c, 0xd52b1a, 0xff5618, 0xff9526, 0xffdc6b, 0xfffddd];

type Pixel = (x: number, y: number, t: number) => number;
function strip(width: number, height: number, frames: number, pixel: Pixel, ramp = violet, originX = width / 2) {
  const pixels = new Uint8Array(width * height * frames * 4);
  for (let frame = 0; frame < frames; frame++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const light = pixel(x - originX, y - height / 2, frame / (frames - 1));
        const color = ramp[Math.round(clamp(light) * (ramp.length - 1))];
        if (!color) continue;
        const i = ((y * frames + frame) * width + x) * 4;
        pixels[i] = color >> 16;
        pixels[i + 1] = color >> 8;
        pixels[i + 2] = color;
        pixels[i + 3] = 255;
      }
    }
  }
  return { frameWidth: width, frameHeight: height, originX, originY: height / 2, framesPerDirection: frames, pixels };
}

// The HD Eldritch gradient runs from plum through orchid to blue. Keep
// bright pixels sparse so additive trails don't wash out a pack of monsters.
const psychic = [0, 0x140722, 0x310e40, 0x582270, 0x823c9c, 0xb25bce, 0xc98aeb, 0x91baff, 0xe9ebff];

// The wake sits on a plane above the floor, separate from the floating blade.
// Eight intervals plus a final fade. Keep in step with the blade's pose.
function sweep(span: number, weight: number): Pixel {
  return (x, y, t) => {
    const progress = 1 - (1 - clamp(t / 0.81)) ** 1.65;
    const lag = (span * (progress - 0.5) - Math.atan2(y, x) + tau * 2) % tau;
    const tail = clamp(1 - lag / Math.min(2.35, span)) * clamp((span * progress - lag) * 5);
    if (!tail) return 0;
    const r = Math.hypot(x, y);
    const noise = Math.sin(lag * 19 + t * 9 + r * 0.4) + 0.5 * Math.cos(lag * 33 - r);
    const depth = (99 - r - 9 * lag + 3 * noise) / weight;
    const mist = clamp(1 - Math.abs(depth - 12) / (28 * tail));
    const streak = clamp(1 - Math.abs(depth - 4) / 5) + 0.43 * clamp(1 - Math.abs(depth - 18) / 4);
    const sparks = depth < -2 && r < 108 && noise > 1.25 ? 0.68 : 0;
    return tail * (0.32 * mist + 0.48 * streak + sparks) * clamp((1 - t) * 3);
  };
}

// A narrow asymmetric blade with a ridged edge, violet fuller and swept guard.
// The hilt is at the origin. Only the leading edge and the gem catch white.
const blade: Pixel = (x, y, t) => {
  const edge = y + 0.003 * (x - 30) ** 2 - 1;
  const width = Math.min(4.5 + 0.045 * x, (64 - x) * 0.36);
  const gleam = clamp(1 - Math.abs(x - t * 95) / 8);
  let light = 0;
  if (x > 0 && x < 64) {
    light = 0.4 * clamp(1 - (Math.abs(edge) - width) / 7);
    if (Math.abs(edge) <= width) {
      light = edge > width - 1.5 ? 1 : edge > 1 ? 0.69 : edge < -1 ? 0.49 : 0.25;
      light += 0.28 * gleam;
    }
  }
  if (x < 0 && x > -15 && Math.abs(y) < 1.8) light = x % 4 < -2 ? 0.42 : 0.69;
  if (Math.abs(y) < 12 && Math.abs(x - Math.abs(y) * 0.65) < 2) light = 0.75;
  light = Math.max(light, flare(x, y), 0.8 * flare(x + 14, y), flare(x - 62, y + 2));
  return light * clamp((1 - t) * 4);
};

// A twisting column rises from a foreshortened shock front. The departure
// wisp uses the same silhouette in reverse at a smaller scale.
const warp: Pixel = (x, y, t) => {
  const p = 1 - (1 - t) ** 3;
  const r = Math.hypot(x, 2 * y);
  const a = Math.atan2(2 * y, x);
  const noise = Math.sin(17 * a + r * 0.46) + Math.cos(7 * a + r * 0.23 + t * 7);
  const rim = r - 84 * p + 4 * noise;
  let light = (0.4 + 0.18 * noise) * clamp(1 - Math.abs(rim) / 8);
  const h = -y;
  if (h > -10 && h < 90) {
    const fade = clamp((h + 10) / 16) * clamp((90 - h) / 30);
    const drift = Math.sin(h * 0.12 + t * 6) * 5;
    const trail = Math.abs(x - drift);
    const twist = Math.abs(trail - (15 + 8 * Math.cos(h * 0.12 + t * 10)) * (1 - t));
    light += fade * (0.63 * clamp(1 - twist / 5) + 0.29 * clamp(1 - trail / 35));
    const curl = (x > 0 ? 1 : -1) * Math.sin(h * 0.1 - t * 7);
    const wisp = Math.abs(x) - (16 + 0.48 * h + 8 * curl) * p - 2 * noise;
    const taper = clamp(1 - h / 80);
    light += 0.73 * fade * clamp(1 - Math.abs(wisp) / (1 + 6 * taper)) * (0.76 + 0.24 * curl);
    if (trail < 52 && Math.cos(x * 1.8) * Math.sin(y * 0.47 + t * 9) > 0.92) light += 0.75 * fade;
  }
  return light * clamp((1 - t) * 2.4);
};

const passage: Pixel = (x, y, t) => {
  const u = x / 160;
  const pulse = clamp(1 - Math.abs(u - t * 2) * 1.9);
  const distance = Math.abs(y + Math.sin(u * 7 + t * 8) * 5 + Math.sin(x * 0.42) * 1.3);
  return (0.66 * clamp(1 - distance / 3) + 0.3 * clamp(1 - distance / 10)) * (0.4 + pulse) * (1 - t);
};


// Interlocking links, alternating edge-on, with a pulse travelling to the target.
const chain: Pixel = (x, y, t) => {
  const u = x / 160;
  const v = y - Math.sin(Math.PI * u) * (5 + 2 * Math.sin(9 * u - 7 * t));
  const link = Math.round(x / 10);
  const d = Math.hypot((x - link * 10) / 6.7, v / (link % 2 ? 2 : 4.5));
  const pulse = clamp(1 - Math.abs(u - t * 1.4) * 5);
  const metal = clamp(1 - Math.abs(d - 1) * 2.8);
  const glint = flare(x - t * 220, v);
  return (0.2 * clamp(1 - Math.abs(v) / 10) + metal * (0.66 - v * 0.04) + pulse * 0.42 * clamp(1 - Math.abs(v) / 10) + glint) * clamp((1 - t) * 3);
};

// Bake the 2:1 floor projection at pixel resolution. Combine adjacent rows
// before quantizing so that fine engraving survives the foreshortening.
function floorStrip(size: number, frames: number, pixel: Pixel, ramp: number[]) {
  return strip(size, size / 2, frames, (x, y, t) => {
    const a = pixel(x, y * 2, t);
    const b = pixel(x, y * 2 + 1, t);
    return 0.65 * Math.max(a, b) + 0.35 * Math.min(a, b);
  }, ramp);
}

// A pentagram scorched into the ground inside the expanding fire.
function brand(x: number, y: number, radius: number) {
  if (Math.hypot(x, y) > radius) return 0;
  let gap = Infinity;
  for (let i = 0; i < 5; i++) {
    const a = i * tau / 5 - Math.PI / 2;
    gap = Math.min(gap, Math.abs(x * Math.cos(a) + y * Math.sin(a) - radius * Math.cos(tau / 5)));
  }
  return 0.57 * clamp(1 - gap / 2.5) + 0.23 * clamp(1 - gap / 6);
}


// Expanding tongues of flame with a broken inner rim and trailing embers.
const inferno: Pixel = (x, y, t) => {
  const a = Math.atan2(y, x);
  const r = Math.hypot(x, y);
  const front = 91 * (1 - 0.8 * (1 - t) ** 4);
  const noise = Math.sin(a * 19 + t * 4) + 0.6 * Math.sin(43 * a - t * 8) + 0.45 * Math.sin(87 * a + t * 8);
  const curl = Math.sin(32 * a - r * 0.43 + t * 6) + Math.cos(a * 98 + 0.19 * r);
  const depth = front - r + 3.2 * noise + 1.7 * curl;
  const hot = clamp(1 - Math.abs(depth) / 6);
  const fire = clamp(1 - Math.abs(depth - 7) / (13 + 6 * noise));
  const sparks = depth > 12 && depth < 40 && Math.sin(a * 71 + depth * 0.17 + curl) > 0.94 && Math.cos(depth * 0.9 + a * 8) > 0.6;
  return (brand(x, y, front * 0.9) + 0.5 * hot + fire * (0.49 + 0.13 * noise + 0.14 * curl) + (sparks ? 0.76 : 0)) * clamp((1 - t) * 2);
};

export function warlockEffects() {
  return {
    cleave: strip(224, 224, 9, sweep(Math.PI, 1), psychic),
    heavy: strip(224, 224, 9, sweep(1.37, 1.6), psychic),
    mirror: strip(224, 224, 9, sweep(tau / 3, 0.85), psychic),
    blade: strip(96, 36, 9, blade, psychic, 22),
    warp: { ...strip(200, 154, 10, (x, y, t) => warp(x, y - 20, t), psychic), originY: 97 },
    vanish: { ...strip(200, 154, 8, (x, y, t) => warp(x, y - 20, 0.5 - t * 0.46) * (1 - t), psychic), originY: 97 },
    passage: strip(160, 40, 8, passage, psychic, 0),
    tether: strip(160, 40, 9, chain, violet, 0),
    inferno: floorStrip(208, 14, inferno, flame),
  };
}

// A fixed rim keeps the projected circumference stable even as the script travels round the seal.
// Twelve frames at eight fps loop without repeating the end pose.
type Seal = 'lethargy' | 'rancor' | 'death';
// D2R's HD seal effects use Lethargy, Chaos Fire and Chaos Missile
// gradients respectively. These original eight-step ramps keep the crests
// legible over dark tiles at D2S's ground-effect opacity.
const indigo = [0, 0x150d2a, 0x361961, 0x622676, 0x982487, 0x8054bb, 0x606fed, 0x529fff, 0xb5deff];
const amber = [0, 0x210819, 0x500d1d, 0x822411, 0xbd4109, 0xe76a0c, 0xff9013, 0xffc42c, 0xffed94];
const blood = [0, 0x1e0e33, 0x381453, 0x622769, 0x942455, 0xd31538, 0xff2727, 0xff6353, 0xffae93];

// Hand-drawn runic motifs. Keep the centre still while the outer wards move.
function emblem(kind: Seal, x: number, y: number, phase: number) {
  const pulse = 0.5 + 0.5 * Math.cos(phase + y * 0.13);
  let edge: number;
  if (kind === 'lethargy') {
    // A tilted loop with a descending stroke.
    const u = x + y * 0.39;
    edge = Math.abs(Math.hypot(u - 1, (y + 8) * 0.86) - 11);
    if (y > -7 && y < 25) edge = Math.min(edge, Math.abs(u + 6 + y * 0.1));
    if (Math.abs(u + 2) < 11) edge = Math.min(edge, Math.abs(y - 11 + u * 0.37));
  } else if (kind === 'rancor') {
    // A hooked crescent capped by a diamond.
    edge = Math.abs(Math.hypot(x + 4, (y - 5) * 0.94) - 15);
    if (x < -6 - 0.23 * y) edge = 30;
    edge = Math.min(edge, Math.abs(Math.abs(x) + Math.abs(y + 17) - 6));
    if (Math.abs(y + 10) < 5) edge = Math.min(edge, Math.abs(x));
  } else {
    // A forked staff, with an off-centre crossbar.
    edge = Math.abs(y) < 25 ? Math.abs(x - 3 + y * 0.08) : 30;
    if (x >= -20 && x < 18) edge = Math.min(edge, Math.abs(y + x * 0.13));
    if (x >= -20 && x < 4) edge = Math.min(edge, Math.abs(y + 0.92 * (x + 20)));
    edge = Math.min(edge, Math.abs(Math.abs(x - 2) + Math.abs(y - 15) - 5));
  }
  return (0.72 + 0.28 * pulse) * (0.72 * clamp(1 - edge / 4) + 0.4 * clamp(1 - edge / 9));
}

// An inward flowing lip around a dark centre with jagged radial fissures.
export function abyssFloor() {
  const sheet = floorStrip(160, 12, (x, y, t) => {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x);
    const phase = tau * t * 11 / 12;
    const jag = Math.sin(17 * a + r * 0.41) + Math.cos(41 * a - r * 0.7);
    const depth = r - 43 - 3 * jag - 4 * Math.sin(5 * a + phase);
    const flow = 0.55 + 0.45 * Math.sin(3 * a + r * 0.23 + phase * 2);
    const crack = Math.abs(Math.sin(a * 6 + 0.3 * jag + 0.36 * Math.sin(3 * a)));
    const veins = clamp(1 - crack * 5) * clamp((79 - r) / 22) * clamp((r - 38) / 8);
    const lip = clamp(1 - Math.abs(depth) / 6) + 0.4 * clamp(1 - Math.abs(depth + 7) / 16);
    return veins * 0.79 + lip * (0.34 + 0.55 * flow);
  }, blood);
  return { ...sheet, directions: 1, fps: 12, blend: 'add', loopStart: 0, loopEnd: sheet.framesPerDirection - 1 };
}


export function sigil(kind: Seal) {
  const slowSeal = kind === 'lethargy', fatal = kind === 'death';
  const sheet = floorStrip(160, 12, (x, y, t) => {
    const r = Math.hypot(x, y);
    const phase = tau * t * 11 / 12;
    if (r < 30) return emblem(kind, x, y, phase);
    if (r > 79.8) return 0;
    const a = Math.atan2(y, x);
    const wave = Math.sin((fatal ? 5 : slowSeal ? 4 : 3) * a + phase);
    const light = 0.7 + 0.21 * wave;
    const ray = Math.abs(Math.sin((fatal ? 6 : slowSeal ? 4 : 3) * a));
    const rim = r > 78 ? 0.73 : Math.abs(r - 73) < 1 ? light : 0;
    // Small runes between the rails. Two sectors of drift keep the alternating pattern seamless.
    const sector = a * 24 / tau + (fatal ? 0 : slowSeal ? -2 : 2) * phase / tau;
    const u = (fract(sector + 0.5) - 0.5) * 16;
    const v = r - 62;
    const mark = Math.round(sector) % 2 === 0 ? Math.abs(v) + Math.abs(u) - 5 : v - Math.abs(u) + 2;
    const rune = Math.abs(v) < 6 && (Math.abs(u) < 1.1 || (Math.abs(u) < 5 && Math.abs(mark) < 1.1));
    const tip = 48 + (fatal ? 6 * Math.sin(17 * a + phase) : slowSeal ? 3 * Math.cos(8 * a) : 6 * Math.sin(6 * a));
    const spine = Math.abs(r - tip);
    const haze = 0.27 * clamp(1 - spine / 10) + 0.14 * clamp(1 - Math.abs(r - 63) / 17);
    const crown = Math.abs(r - 35 - ray * 7) < 1.2 ? light : 0;
    const thorn = ray < 0.47 * clamp(1 - Math.abs(r - 47) / 15) ? (ray < 0.14 ? 1 : 0.6) : 0;
    const spark = flare(ray * 16, r - 72) * (0.72 + wave * 0.33);
    return Math.max(rim, crown, thorn, spark, rune ? light : 0, haze + 0.65 * clamp(1 - spine / 2));
  }, slowSeal ? indigo : fatal ? blood : amber);
  return { ...sheet, directions: 1, fps: 8, blend: 'add', loopStart: 0, loopEnd: sheet.framesPerDirection - 1 };
}
