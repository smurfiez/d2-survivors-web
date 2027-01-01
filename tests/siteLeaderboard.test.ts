// The Vite-built online leaderboard: pure helpers from the port (src/landing/leaderboard.ts), the page's DOM ids and
// the item-words asset name from src/landing/siteBuild.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { addressOf, boardsBase, boardsUrl, fromAddress, ladderRows, runTime } from '../src/landing/leaderboard.ts';
import { itemWordsFileName } from '../src/landing/siteBuild.ts';

const html = readFileSync('leaderboards/index.html', 'utf8');
const css = readFileSync('src/landing/leaderboard.css', 'utf8');

describe('the leaderboard helpers', () => {
  test('run time is m:ss.s', () => {
    expect(runTime(65.4)).toBe('1:05.4');
    expect(runTime(5)).toBe('0:05.0');
  });

  test('the API base is window.__d2ApiBase when set, else the page origin, then /v1/lb', () => {
    expect(boardsBase('https://d2s.smurfiez.com/', '')).toBe('https://d2s.smurfiez.com/v1/lb');
    expect(boardsBase('https://d2s.smurfiez.com', 'https://api.example.com/')).toBe('https://api.example.com/v1/lb');
    expect(boardsUrl('/tiers', 'https://d2s.smurfiez.com', '')).toBe('https://d2s.smurfiez.com/v1/lb/tiers');
    expect(boardsUrl('/tiers', 'https://d2s.smurfiez.com', 'https://api.example.com')).toBe('https://api.example.com/v1/lb/tiers');
  });

  test('address state round-trips', () => {
    const parsed = fromAddress('?mode=hc&view=tiers&class=barbarian&tier=1327');
    expect(parsed).toEqual({ hc: true, tab: 'terror', cls: 'barbarian', tier: 1327 });
    expect(addressOf(parsed)).toBe('?mode=hc&view=tiers&class=barbarian&tier=1327');
    const first = fromAddress('');
    expect(first).toEqual({ hc: false, tab: 'best', cls: null, tier: 0 });
    expect(addressOf(first)).toBe('');
  });

  test('ladder rows sort by deepest tier, then fastest time', () => {
    const top = {
      computed: null,
      most: 20,
      classes: {
        amazon: { runs: [{ id: 'a', tier: 10, time: 300, level: 90, name: 'A', endedAt: '', flags: [], continued: false, glow: false }] },
        barbarian: { runs: [{ id: 'b', tier: 12, time: 340, level: 90, name: 'B', endedAt: '', flags: [], continued: false, glow: false }] },
      },
    } as never;
    expect(ladderRows(top, null).map((r) => r.id)).toEqual(['b', 'a']);
    expect(ladderRows(top, 'amazon').map((r) => r.id)).toEqual(['a']);
  });

  test('the item-words asset name has an 8-hex content hash', () => {
    const file = itemWordsFileName('{"mods":{},"stats":{}}');
    expect(file).toMatch(/^assets\/item-words-[0-9a-f]{8}\.json$/);
    expect(itemWordsFileName('{"mods":{},"stats":{}}')).toBe(file);
  });
});

describe('the leaderboard page', () => {
  test('has the real page hooks and the chrome markers, with no dead hidden hooks', () => {
    for (const id of ['boards', 'hero']) {
      expect(html).toContain(`id="${id}"`);
    }
    for (const dead of ['lb-hooks', 'id="modes"', 'id="tabs"', 'id="tiers"', 'id="find"', 'id="found"']) {
      expect(html).not.toContain(dead);
    }
    expect(html).toContain('<!--site:bar-->');
    expect(html).toContain('<!--site:footer-->');
    expect(html).toContain('<!--site:head-->');
    expect(html).toContain('<!--site:seo-->');
  });

  test('loads the Vite port with the item-words hook', () => {
    expect(html).toContain('src="/src/landing/leaderboard.ts"');
    expect(html).toContain('id="hero"');
    expect(html).toContain('data-words=""');
  });

  test('styles every class the run sheet and top view emit', () => {
    for (const token of [
      '.item-detail',
      '.item-detail.q-unique',
      '.item-detail.q-set',
      '.item-detail.q-rare',
      '.item-detail.q-magic',
      '.item-detail.q-runeword',
      '.item-detail-n',
      '.item-detail-f',
      '.item-set-k',
      '.item-lines.set',
      '.socketed',
      '.socket-one',
      '.socket-n',
      '.temper-n',
      '.tempered',
      '.forge-chips',
      '.forge-chip',
      '.forge-chip.hf',
      '.slot-forge',
      '.slot-os',
      '.ware-n',
      '.charms',
      '.rv-merc',
      '.merc-res',
      '.top-group',
      '.top-who',
      '.top-who-sec',
      '.lb-tier',
    ]) {
      expect(css, token).toContain(token);
    }
  });
});
