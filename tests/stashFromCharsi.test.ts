// HOR-1123: at Charsi the stash wouldn't open, the inventory alone. Charsi's window turns into the
// plain character screen two ways: I or C in her trade window, and the plain card's Inventory button where the files
// lack her store's art. That screen holds the stash between runs (Game's openCharacter('town')), but on D2's panels
// style.css shows the stash only on the trade window's Stash tab, and the plain screen had neither the tab nor the
// trade window's classes: the stash it held was hidden, the inventory alone on screen. It's now laid out as the camp's
// stash chest is: the stash beside the inventory.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = (path: string) => new TextDecoder().decode(readFileSync(path));
const hud = source('src/game/hud.ts');
const game = source('src/game/Game.ts');
const css = source('src/style.css');

/** The body of the method `name` in `text`. */
function method(text: string, name: string) {
  const start = text.indexOf(`\n  ${name}(`);
  expect(start).toBeGreaterThan(0);
  return text.slice(start, text.indexOf('\n  }\n', start));
}

describe("the inventory reached from Charsi's window shows the stash (HOR-1123)", () => {
  test("her window's I, C and Inventory open the character screen between runs, with the stash in its view", () => {
    expect(source('src/game/hud.ts')).toContain("else if ((isKey(e, 'inventory') || isKey(e, 'character')) && actions.inventory) done(actions.inventory)();");
    expect(game).toContain("this.openCharacter('town', cls);");
    expect(game).toContain("this.showCharacter(this.characterView(inRun, cls, returnTo === 'town'), {");
  });

  test("on D2's panels the stash shows only on its tab, and only the trade window's classes give it one", () => {
    expect(css).toContain("html:not(.portrait) .d2ui #character:not([data-tab='stash']) #stash-panel,");
    // The stash chest's layout: the store's and gamble's tabs gone, the stats with them.
    expect(css).toContain("html:not(.portrait) .d2ui #character.stash-only .pt-tabs,");
    expect(css).toContain('.d2ui #character.trading #char-stats {');
  });

  test("so the screen takes the stash chest's layout with a stash in view, and opens on it", () => {
    const show = method(hud, 'showCharacter');
    // Not with the mercenary's panel open (HOR-1682), which takes the stats' place instead.
    expect(show).toContain('const stashing = !!this.d2 && !!view.stash && !merc;');
    for (const name of ['trading', 'stashing', 'stash-only']) expect(show).toContain(`this.character.classList.toggle('${name}', stashing);`);
    expect(show).toContain("this.d2?.character(opening ? (merc ? 'merc' : stashing ? 'stash' : undefined) : lbMerc ? (merc ? 'merc' : 'stats') : undefined);");
    // And lets go of it as it closes, for the run's own screen (no stash) and Charsi's window, which sets its own; the
    // Charms window's (HOR-1367) too.
    expect(show).toContain("this.character.classList.remove('trading', 'stashing', 'stash-only', 'merc', 'charms', 'has-charms');");
  });
});
