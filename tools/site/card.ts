// The website's share card (HOR-8691): one 1200×630 picture for link previews (Open Graph), drawn at build time from
// our own SVG (the front page's gate, its fire and embers) and our two OFL fonts (Metamorphous, EB Garamond, their
// woff2 decompressed to a scratch folder for Pango). No game art, icon or font of Blizzard's. Written by
// tools/site/build.ts as assets/og-card.png; the audit lets this one picture through by name. Runs in Node only.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error wawoff2 ships no types
import { decompress } from 'wawoff2';

const W = 1200;
const H = 630;

/** The gate and its fire, as the front page draws them (pages.ts GATE), with a scatter of embers. */
function backdrop(): string {
  const embers = Array.from({ length: 26 }, (_, i) => {
    const x = (i * 467) % W;
    const y = 120 + ((i * 263) % 480);
    return `<circle cx="${x}" cy="${y}" r="${1.5 + (i % 3)}" fill="#ffb35a" opacity="${0.35 + (i % 4) * 0.15}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <radialGradient id="fire" cx="50%" cy="100%" r="70%"><stop offset="0" stop-color="#ff6a22" stop-opacity=".7"/><stop offset=".45" stop-color="#8a2208" stop-opacity=".45"/><stop offset="1" stop-color="#08070b" stop-opacity="0"/></radialGradient>
      <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3d58c" stop-opacity=".2"/><stop offset=".7" stop-color="#e6a443" stop-opacity=".8"/><stop offset="1" stop-color="#ff7a2a"/></linearGradient>
      <linearGradient id="in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0b05" stop-opacity="0"/><stop offset="1" stop-color="#ff6a22" stop-opacity=".35"/></linearGradient>
      <radialGradient id="vig" cx="50%" cy="45%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="#08070b"/>
    <rect width="${W}" height="${H}" fill="url(#fire)"/>
    <path d="M370 700V330C370 190 480 80 600 40C720 80 830 190 830 330V700Z" fill="url(#in)"/>
    <path d="M370 700V330C370 190 480 80 600 40C720 80 830 190 830 330V700" fill="none" stroke="#ff6a22" stroke-opacity=".3" stroke-width="22"/>
    <path d="M370 700V330C370 190 480 80 600 40C720 80 830 190 830 330V700" fill="none" stroke="url(#rim)" stroke-width="3"/>
    ${embers}
    <rect width="${W}" height="${H}" fill="url(#vig)"/>
    <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="#a87a2c" stroke-opacity=".5" stroke-width="3"/>
  </svg>`;
}

type Sharp = typeof import('sharp');
let sharp: Sharp;

/** A line of text in one of our fonts as a transparent picture, Pango drawing it from the font file. */
async function text(markup: string, fontfile: string, font: string, width: number) {
  return sharp({ text: { text: markup, font, fontfile, width, align: 'centre', rgba: true, dpi: 72 } }).png().toBuffer();
}

export async function shareCard(root: string): Promise<Buffer> {
  const scratch = mkdtempSync(join(tmpdir(), 'd2s-card-'));
  try {
    const ttf = async (name: string) => {
      const out = join(scratch, `${name}.ttf`);
      writeFileSync(out, await decompress(readFileSync(`${root}src/game/ownFiles/fonts/${name}-latin-400-normal.woff2`)));
      return out;
    };
    const title = await ttf('metamorphous');
    const body = await ttf('eb-garamond');
    // Pango finds fonts through fontconfig: a config of our own, naming only the scratch folder, before sharp loads, so
    // nothing but our two fonts can be picked (no system font stands in).
    mkdirSync(join(scratch, 'cache'));
    writeFileSync(join(scratch, 'fonts.conf'), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${scratch}</dir><cachedir>${join(scratch, 'cache')}</cachedir></fontconfig>`);
    process.env.FONTCONFIG_FILE = join(scratch, 'fonts.conf');
    // On macOS Pango draws through CoreText unless told to use fontconfig, and would never see the files.
    process.env.PANGOCAIRO_BACKEND = 'fc';
    sharp ??= (await import('sharp')).default as unknown as Sharp;
    const small = await text('<span foreground="#f7d98a" letter_spacing="18000">D2</span>', title, 'Metamorphous 54', 600);
    const big = await text('<span foreground="#f2c46a">Survivors</span>', title, 'Metamorphous 132', 1100);
    const lead = await text('<span foreground="#ece2cc">A survivors-style action game for the desktop</span>', body, 'EB Garamond 34', 1000);
    const foot = await text('<span foreground="#a2937a">Free desktop app  ·  Wiki  ·  Online leaderboard</span>', body, 'EB Garamond 26', 1000);
    const at = async (img: Buffer, top: number) => ({ input: img, top, left: Math.round((W - (await sharp(img).metadata()).width!) / 2) });
    return await sharp(Buffer.from(backdrop()))
      .composite([await at(small, 150), await at(big, 210), await at(lead, 400), await at(foot, 520)])
      .png()
      .toBuffer();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
