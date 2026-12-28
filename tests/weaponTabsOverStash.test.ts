import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1].split(',').map((s) => s.trim()), body: m[2] }));

// HOR-7991: the Charms window takes the paperdoll's place (style.css #character.charms), its gear hidden; the I / II tabs
// sit above it (z-index 2) and stood on its strip, still swapping weapons at a click. They go with the paperdoll.
describe('the Charms window', () => {
  const hidden = (selector: string) => rules.some((r) => r.selectors.includes(selector) && /visibility:\s*hidden/.test(r.body));
  test('hides the I / II tabs with the paperdoll while it is open', () => {
    expect(hidden('.d2ui #character.charms #paperdoll')).toBe(true);
    expect(hidden('.d2ui #character.charms .weapon-tab')).toBe(true);
  });
});
