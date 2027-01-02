// HOR-1078: a touch screen held sideways keeps the desktop frame. Its character hint ran to five lines of font6 in D2's
// 108×44 hint box, the last on the panel's frame; and the touch buttons' column (Pause, Automap,
// Character) stood over the run's rows at the top right, the timed shrine's countdown among them.
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BitmapFont, type FontInfo } from '../src/game/ui.ts';
import { sidewaysScales } from '../src/game/d2hud.ts';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const UI_JSON = fileURLToPath(new URL('../public/d2/ui.json', import.meta.url));
const info: FontInfo | undefined = existsSync(UI_JSON) ? JSON.parse(read('../public/d2/ui.json')).fonts?.font6 : undefined;
const font = info && new BitmapFont(info, {} as ImageData);

// d2hud.ts HINT_BOX's width and height.
const BOX = { width: 108, height: 44 };
const hud = read('../src/game/hud.ts');
const hint = (name: string) => hud.match(new RegExp(`const ${name} = '([^']+)'`))?.[1] ?? '';

describe('a touch screen held sideways', () => {
  test.skipIf(!font)("the character screen's touch hint fits D2's hint box in font6", () => {
    const text = hint('CHARACTER_TOUCH_HINT');
    expect(text).toMatch(/^Tap/);
    const lines = font!.wrap(text, BOX.width).length;
    expect((lines - 1) * font!.lineHeight + info!.height).toBeLessThanOrEqual(BOX.height);
  });

  test("the run's rows end left of the touch buttons' column where the frame reaches it", () => {
    const css = read('../src/style.css');
    // The column: 128 px buttons 12 px from the edge, and 8 px between; in the frame's pixels, from its middle.
    expect(css).toMatch(/html:not\(\.portrait\) \.d2ui #run-info \{\s*right: max\(8px, calc\(400px - \(50vw - 148px - env\(safe-area-inset-right\)\) \/ var\(--ui-scale, 1\)\)\);/);
    expect(css).toMatch(/#touch \{[^}]*right: calc\(12px \+ env\(safe-area-inset-right\)\);/);
    expect(css).toMatch(/\.d2ui #touch button,[^{]*\{[^}]*min-width: 128px;/);
  });

  test('control panel stays at frame scale (never blown up to 1x) while side panels stay tall-fit', () => {
    // Modern widescreen phone in landscape (915x412 with side cutouts): frame scale is 412/600 ≈ 0.687.
    const wide = sidewaysScales(915, 412, { top: 0, right: 32, bottom: 0, left: 32 }, 412 / 600);
    expect(wide.ctrl).toBeCloseTo(412 / 600, 6);
    expect(wide.panel).toBeGreaterThan(wide.ctrl);
    expect(wide.stash).toBeGreaterThan(wide.ctrl);

    // Compact iPhone landscape (844x390 with notches and home bar): frame scale is 390/600 = 0.65.
    const compact = sidewaysScales(844, 390, { top: 0, right: 47, bottom: 21, left: 47 }, 390 / 600);
    expect(compact.ctrl).toBeCloseTo(0.65, 6);

    // Extreme horizontal safe-area insets bound ctrl so the panel still fits between cutouts.
    const pinched = sidewaysScales(800, 480, { top: 0, right: 200, bottom: 0, left: 200 }, 480 / 600);
    expect(pinched.ctrl).toBeCloseTo(400 / 800, 6);
  });

  test('bottom-left HUD passes touches through and buffs/debuffs centre over the middle bar', () => {
    const css = read('../src/style.css');
    expect(css).toMatch(/html\.sideways-phone #ctrlpnl #d2-life,\s*html\.sideways-phone #ctrlpnl #skill-left,\s*html\.sideways-phone #ctrlpnl \.bar \{\s*pointer-events: none;/);
    expect(css).toMatch(/html\.sideways-phone #skill-right::after \{[^}]*max\(-7px,[^}]*44px \/ var\(--sp-ctrl, 1\)/);
    expect(css).toMatch(/html\.sideways-phone #mini-panel \{\s*transform: scale\(calc\(1 \/ var\(--sp-ctrl, 1\)\)\);/);
    expect(css).toMatch(/html\.sideways-phone #buffs,\s*html\.sideways-phone #debuffs \{\s*left: 50%;\s*bottom: 84px;\s*transform: translateX\(-50%\);/);
    expect(css).toMatch(/html\.sideways-phone #buffs:not\(:empty\) ~ #debuffs \{\s*bottom: 128px;/);
  });
});
