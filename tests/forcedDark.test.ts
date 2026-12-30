// HOR-3404: on Samsung Internet with its dark mode on (Chromium's Auto Dark Theme), item art and the HUD's globes were
// drawn white: the forced dark mode inverts the images it takes for icons, and the game's HUD and inventory are the
// page's own images. Chrome 156 under --enable-features=WebContentsForceDark draws the boots' and ring's icons white on
// a page without the tag and as they are with it. The game page opts out with "only light", which changes nothing
// where no dark mode is forced ("dark" would restyle the browser's own controls).
//
// HOR-5825: that same meta let Dark Reader in. Its "detect dark theme" check (on by default, src/inject/detector.ts)
// reads meta[name="color-scheme"] first and takes "only light" for a page without a dark theme of its own; with no meta
// it sampled the black page and left it alone. Its dynamic theme then rewrites the HUD's CSS backgrounds, which come
// from the --d2-* variables, and each computes to none: from 20261102.1 about fifteen players saw no control panel,
// globes or panel art, only the text and item icons over the world. Its own lock tag keeps it off, and takes off a
// theme already applied.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

describe("the game page's colour scheme (HOR-3404)", () => {
  const page = readFileSync('play/index.html', 'utf8');
  const head = page.slice(0, page.indexOf('</head>'));
  const schemes = [...head.matchAll(/<meta\s+name="color-scheme"\s+content="([^"]*)"/g)].map((m) => m[1]);

  test('declares one colour scheme, in the head, before any stylesheet or script draws', () => {
    expect(schemes).toHaveLength(1);
    const meta = head.indexOf('name="color-scheme"');
    const draw = head.search(/<(?:script|style)\b|<link\b[^>]*rel="stylesheet"/i);
    expect(draw).toBeGreaterThan(-1);
    expect(meta).toBeLessThan(draw);
  });

  test("is 'only light', which turns a forced dark mode off without restyling anything", () => {
    expect(schemes[0].trim().split(/\s+/)).toEqual(['only', 'light']);
  });
});

describe('Dark Reader leaves the game page alone (HOR-5825)', () => {
  const page = readFileSync('play/index.html', 'utf8');
  const head = page.slice(0, page.indexOf('</head>'));

  test('the head carries darkreader-lock, beside the colour scheme that would let it in', () => {
    expect(head).toMatch(/<meta\s+name="darkreader-lock"\s*\/?>/);
    const meta = head.indexOf('name="darkreader-lock"');
    const draw = head.search(/<(?:script|style)\b|<link\b[^>]*rel="stylesheet"/i);
    expect(draw).toBeGreaterThan(-1);
    expect(meta).toBeLessThan(draw);
  });
});
