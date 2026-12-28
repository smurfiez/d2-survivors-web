// HOR-6490: players couldn't find the uber keys. Their only count was a small "Keys 1 · 1 · 0" stone on the stash's
// shared tabs, and nothing said who drops them or what a set does. Now the inventory panel shows D2's three keys with
// their counts in the stone right of the gold once the class's Terror tiers are open, its hover box who drops each where,
// that they drop in Terror tiers alone, what a set opens and the organs once held; the waypoint's Terror rows of Acts I,
// II and V name their act's key holder, and he comes in as such in a tier. Display only: the save keeps them as before.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { ACTS } from '../src/game/acts/index.ts';
import { loadSave } from '../src/game/meta.ts';
import { KEY_HOLDERS, KEYS_DROP, KEYS_SET, keyHolderHere, keyHolderLine, keyRow, ORGANS_SET, pandemoniumItem, takePandemonium } from '../src/game/pandemonium.ts';
import { PIT_RULES, waypointStarts } from '../src/game/waypointStarts.ts';
import { PIT } from '../src/game/pit.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const read = (path: string) => new TextDecoder().decode(readFileSync(path));
const korean = new Translator([ko as Record<string, string>]);

function holding(codes: Partial<Record<'pk1' | 'pk2' | 'pk3' | 'mbr' | 'dhn' | 'bey', number>>) {
  const save = loadSave('sorceress');
  let n = 0;
  for (const [code, count] of Object.entries(codes)) for (let i = 0; i < count!; i++) takePandemonium(save, pandemoniumItem(code as 'pk1', `id${String(++n).padStart(8, '0')}`));
  return save;
}

describe("the inventory's keys", () => {
  test('the three keys in Terror, Hate and Destruction order, each with its count, none held as much as any', () => {
    expect(keyRow(holding({ pk1: 2, pk2: 1 })).keys).toEqual([
      { code: 'pk1', name: 'Key of Terror', count: 2 },
      { code: 'pk2', name: 'Key of Hate', count: 1 },
      { code: 'pk3', name: 'Key of Destruction', count: 0 },
    ]);
    expect(keyRow(loadSave('sorceress')).keys.map((k) => k.count)).toEqual([0, 0, 0]);
  });

  test('its box: each key and who drops it where, then where they drop and what a set opens', () => {
    expect(keyRow(holding({ pk1: 2, pk2: 1 })).lines).toEqual([
      { text: 'Key of Terror: 2', color: 'gold' },
      { text: 'Dropped by the Countess, Act I', color: 'white' },
      { text: 'Key of Hate: 1', color: 'gold' },
      { text: 'Dropped by the Summoner, Act II', color: 'white' },
      { text: 'Key of Destruction: 0', color: 'gold' },
      { text: 'Dropped by Nihlathak, Act V', color: 'white' },
      { text: '', color: 'white' },
      { text: KEYS_DROP, color: 'blue' },
      { text: KEYS_SET, color: 'blue' },
    ]);
  });

  test('the organs come into the box once one is held: their pictures with their counts, and what a set opens', () => {
    const lines = keyRow(holding({ pk1: 1, dhn: 1 })).lines;
    expect(lines.slice(-3)).toEqual([
      { text: '', color: 'white' },
      {
        text: "Mephisto's Brain: 0 · Diablo's Horn: 1 · Baal's Eye: 0",
        color: 'white',
        icons: [
          { code: 'mbr', count: 0 },
          { code: 'dhn', count: 1 },
          { code: 'bey', count: 0 },
        ],
      },
      { text: ORGANS_SET, color: 'blue' },
    ]);
  });

  test("each holder and act is his event's: the Countess in Act I, the Summoner in Act II, Nihlathak in Act V", () => {
    for (const [id, holder] of Object.entries(KEY_HOLDERS)) {
      const event = ACTS[holder.act].events.find((e) => 'id' in e && e.id === id);
      expect(event, id).toBeDefined();
      expect(holder.dropped).toContain(`Act ${['I', 'II', 'III', 'IV', 'V'][holder.act]}`);
    }
  });

  test("it shows once the class's Terror tiers are open, never on an inspected hero, and the corner yields to a hint", () => {
    // Since HOR-8315 the essences' counts share the corner, which shows too once the save holds an essence.
    expect(read('src/game/Game.ts')).toContain('...((terrorOf(this.save, p.cls) || essenceStacks(this.save).length > 0) && { keys: keyRow(this.save), essences: essenceRow(this.save) }),');
    expect(read('src/game/hud.ts')).toContain('const row = view.inspect ? null : (view.keys ?? null);');
    const css = read('src/style.css');
    expect(css).toContain('html:not(.portrait) .d2ui #character.hinted #inventory-panel .inv-keys,');
    expect(css).toContain(".d2ui #inventory-panel .inv-key.none img {\n  filter: brightness(0.35);");
  });

  test("the stash's stone is gone", () => {
    const hud = read('src/game/d2hud.ts');
    expect(hud).not.toContain('STASH_HELD');
    expect(hud).not.toContain('stash-held');
    expect(read('src/game/character.ts')).not.toMatch(/held\?: \{ short: string\[\]/);
  });
});

describe('the waypoint and the tier', () => {
  const view = (act: number, cow = false) =>
    waypointStarts({ name: 'Sorceress', saved: null, open: ['normal', 'nightmare', 'hell'], kept: () => 90, terror: { tier: 7, hover: ['Terror tier 7: monster level 92'], offers: [{ act, cow, affixes: '' }] } });
  const terrorRow = (act: number, cow = false) => view(act, cow).tabs.flatMap((t) => t.rows).find((r) => r.start.kind === 'terror')!;

  test("a tier's row on Acts I, II and V names its act's key holder in its hover box; Acts III and IV and the farm don't", () => {
    // No Pit's rules with its switch off (HOR-8852): a tier drops loot all run again.
    expect(terrorRow(0).hover).toEqual(['Terror tier 7: monster level 92', 'The Countess may drop a Key of Terror']);
    expect(terrorRow(1).hover.at(-1)).toBe('The Summoner may drop a Key of Hate');
    expect(terrorRow(4).hover.at(-1)).toBe('Nihlathak may drop a Key of Destruction');
    expect(terrorRow(2).hover).toEqual(['Terror tier 7: monster level 92']);
    expect(terrorRow(3).hover).toEqual(['Terror tier 7: monster level 92']);
    expect(terrorRow(0, true).hover).toEqual(['Terror tier 7: monster level 92']);
    expect(keyHolderLine(2)).toBeNull();
  });

  test("with the Pit's switch on, its rules under the tier's lines on a plain tier (HOR-8740), not on the farm", () => {
    PIT.on = true;
    try {
      expect(terrorRow(0).hover).toEqual(['Terror tier 7: monster level 92', PIT_RULES, 'The Countess may drop a Key of Terror']);
      expect(terrorRow(2).hover).toEqual(['Terror tier 7: monster level 92', PIT_RULES]);
      expect(terrorRow(0, true).hover).toEqual(['Terror tier 7: monster level 92']);
    } finally {
      PIT.on = false;
    }
  });

  test('in a tier a key holder comes in as such, in place of "approaches"', () => {
    expect(keyHolderHere('the-countess')).toBe('The Countess is here');
    expect(keyHolderHere('the-summoner')).toBe('The Summoner is here');
    expect(keyHolderHere('nihlathak-boss')).toBe('Nihlathak is here');
    expect(keyHolderHere('corpsefire')).toBeNull();
    expect(read('src/game/stage.ts')).toContain('const here = world.terror ? keyHolderHere(event.id) : null;');
  });
});

describe('in Korean', () => {
  test('every new line reads in D2R words', () => {
    const lines = [
      ...keyRow(holding({ pk1: 1, dhn: 1 })).lines.filter((l) => l.text && !l.icons).map((l) => l.text),
      ...Object.values(KEY_HOLDERS).flatMap((h) => [h.may, h.here]),
    ];
    for (const line of lines) expect(korean.translate(line), line).not.toBe(line);
    expect(korean.translate('Dropped by the Countess, Act I')).toBe('1막의 백작이 떨어뜨립니다');
  });
});
