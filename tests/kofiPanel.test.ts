// HOR-7852: the Ko-fi panel on the website's PLAY shows at most once every 7 days per browser, never within 7 days of
// a Ko-fi click, and never in the desktop app, in the game or on the game's own pages under play/.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { KOFI_GAP_MS, kofiDue, kofiPage, plainClick } from '../src/landing/kofiPanel.ts';
import { SITE_TEXT } from '../src/landing/siteText.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 10, 13, 12);

describe('the 7-day rule', () => {
  test('a browser that never saw the panel gets it', () => {
    expect(kofiDue(null, now)).toBe(true);
  });

  test('shown, or Ko-fi clicked, less than 7 days ago: no panel', () => {
    expect(kofiDue(String(now), now)).toBe(false);
    expect(kofiDue(String(now - HOUR), now)).toBe(false);
    expect(kofiDue(String(now - KOFI_GAP_MS + 1), now)).toBe(false);
  });

  test('7 days or more ago: the panel again', () => {
    expect(KOFI_GAP_MS).toBe(7 * 24 * HOUR);
    expect(kofiDue(String(now - KOFI_GAP_MS), now)).toBe(true);
    expect(kofiDue(String(now - 30 * 24 * HOUR), now)).toBe(true);
  });

  test('a stored moment that is no time shows the panel', () => {
    for (const odd of ['', 'x', 'NaN', '-5', '0', 'Infinity']) expect(kofiDue(odd, now), odd).toBe(true);
  });

  test('a moment in the future (the clock moved back) counts as now: hidden 7 days of the clock, not longer', () => {
    expect(kofiDue(String(now + 365 * 24 * HOUR), now)).toBe(false);
    expect(kofiDue(String(now + 365 * 24 * HOUR), now + KOFI_GAP_MS)).toBe(false);
  });
});

describe('where the panel may show', () => {
  test("the website's pages, the preview at /next/ too", () => {
    for (const path of ['/', '/index.html', '/faq/', '/leaderboards/', '/wiki/skills/', '/next/', '/next/wiki/']) expect(kofiPage(path, false), path).toBe(true);
  });

  test("never on the game's pages under play/, the setup included", () => {
    for (const path of ['/play/', '/play/index.html', '/play/setup.html', '/next/play/', '/next/play/setup.html']) expect(kofiPage(path, false), path).toBe(false);
  });

  test('never in the desktop app', () => {
    expect(kofiPage('/', true)).toBe(false);
    expect(kofiPage('/play/', true)).toBe(false);
  });

  test("the game's page has no site bar and never loads the site's script, so the panel can't reach a run", () => {
    expect(readFileSync(join(root, 'play/index.html'), 'utf8')).not.toContain('<!--site:bar-->');
    const importers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.ts$/.test(entry.name) && /from '[^']*(landing\/site|kofiPanel)\.ts'/.test(readFileSync(path, 'utf8'))) importers.push(path.slice(root.length));
      }
    };
    walk(join(root, 'src/game'));
    walk(join(root, 'desktop'));
    expect(importers).toEqual([]);
  });
});

describe('the click', () => {
  const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };

  test('a plain click on PLAY may be held for the panel', () => {
    expect(plainClick(click)).toBe(true);
  });

  test('a click that opens a tab or a window, or is already taken, goes on as the link', () => {
    expect(plainClick({ ...click, button: 1 })).toBe(false);
    expect(plainClick({ ...click, ctrlKey: true })).toBe(false);
    expect(plainClick({ ...click, metaKey: true })).toBe(false);
    expect(plainClick({ ...click, shiftKey: true })).toBe(false);
    expect(plainClick({ ...click, altKey: true })).toBe(false);
    expect(plainClick({ ...click, defaultPrevented: true })).toBe(false);
  });
});

test('the fork retired the Ko-fi panel lines', () => {
  for (const key of ['kofiFree', 'kofiCost', 'kofiAsk', 'kofiTip', 'kofiGo', 'kofiPlay']) {
    expect(SITE_TEXT.en[key], key).toBeUndefined();
    expect(SITE_TEXT.ko[key], key).toBeUndefined();
  }
});
