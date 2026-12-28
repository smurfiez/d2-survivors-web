// HOR-8316 (a suggestion on Discord): every unique monster was the same gold skull on the automap, a pack's random leader and a
// named super unique alike. The named ones the game's quests and keys hang on now get a crowned skull of their own, in
// D2's yellow, apart from the pack leader's skull and the act boss's red horns. The list is the game's own (quests.ts
// QUEST_NAMED, pandemonium.ts KEY_HOLDERS, the Cow King), not a hand list.
import { describe, expect, test } from 'vitest';
import { ACTS, COW_LEVEL, type StageEvent } from '../src/game/acts/index.ts';
import { enemyMark, MARK_STYLE, marksIn, namedOne, type AutomapScene } from '../src/game/automap.ts';
import { glyphCells, GLYPHS } from '../src/game/mapGlyphs.ts';
import { KEY_HOLDERS, keyOf } from '../src/game/pandemonium.ts';
import { NAMED_QUESTS, QUEST_NAMED } from '../src/game/quests.ts';
import { randomUniqueName } from '../src/game/randomUniques.ts';
import type { Enemy, World } from '../src/game/types.ts';

type Named = Extract<StageEvent, { type: 'superUnique' | 'unique' }>;
/** Every named monster the acts bring (stage.ts boss): their super uniques, and Blood Raven and Izual. */
const ACT_NAMED: Named[] = ACTS.flatMap((act) => act.events.filter((e): e is Named => e.type === 'superUnique' || e.type === 'unique'));

/** A monster as stage.ts spawns a named event's: 'boss' rank, its name, and a key holder's key (keyOf). */
function spawned(event: Named): Enemy {
  const key = event.type === 'superUnique' ? keyOf(event.id) : null;
  return { rank: 'boss', name: event.name, x: 5, y: 5, dead: false, ...(key && { key }) } as unknown as Enemy;
}

describe("the named ones the quests and keys hang on get a mark of their own (HOR-8316)", () => {
  test('the players\' four are among them: Rakanishu, the Countess, the Summoner, Nihlathak', () => {
    for (const name of ['Rakanishu', 'The Countess', 'The Summoner', 'Nihlathak']) {
      const event = ACT_NAMED.find((e) => e.name === name)!;
      expect(event, name).toBeTruthy();
      expect(enemyMark(spawned(event)), name).toBe('named');
    }
  });

  test('every name a quest asks for, and every key holder, is a named monster an act really brings, and is marked', () => {
    // A quest's name the acts don't bring (a typo, a rename) would leave its monster a plain skull, and its quest open.
    for (const name of QUEST_NAMED) {
      const event = ACT_NAMED.find((e) => e.name === name);
      expect(event, name).toBeTruthy();
      expect(enemyMark(spawned(event!)), name).toBe('named');
    }
    for (const id of Object.keys(KEY_HOLDERS)) {
      const event = ACT_NAMED.find((e) => e.type === 'superUnique' && e.id === id);
      expect(event, id).toBeTruthy();
      expect(enemyMark(spawned(event!)), id).toBe('named');
    }
    // Act I's ten, the High Council's six, the three seal bosses, the three Ancients, Pindleskin: 23; the key holders
    // (the Countess among Act I's) add the Summoner and Nihlathak.
    expect(QUEST_NAMED.size).toBe(Object.values(NAMED_QUESTS).reduce((n, q) => n + q!.names.length, 0) + 1);
    expect(ACT_NAMED.filter((e) => enemyMark(spawned(e)) === 'named').map((e) => e.name)).toHaveLength(QUEST_NAMED.size + 2);
  });

  test("a pack's leader, a super unique no quest or key names, and a champion keep their own marks", () => {
    for (let i = 0; i < 200; i++) expect(enemyMark({ rank: 'boss', name: randomUniqueName(), dead: false } as Enemy)).toBe('unique');
    for (const name of ['Radament', 'Dac Farren', 'Bloodwitch the Wild', 'Lister the Tormentor']) {
      const event = ACT_NAMED.find((e) => e.name === name)!;
      expect(enemyMark(spawned(event)), name).toBe('unique');
    }
    // Only a 'boss' rank one: a champion or a minion that shares a name never is.
    expect(enemyMark({ rank: 'champion', name: 'Rakanishu', dead: false } as Enemy)).toBe('champion');
    expect(enemyMark({ rank: 'minion', name: 'Rakanishu', dead: false } as unknown as Enemy)).toBeNull();
    // Fallen, none.
    expect(enemyMark({ rank: 'boss', name: 'Rakanishu', dead: true } as Enemy)).toBeNull();
  });

  test("the Cow King, the Secret Cow Level's and the Cow tier's quarry, is marked as the world's King, not by a name", () => {
    const event = COW_LEVEL.events.find((e): e is Named => e.type === 'superUnique' && !!e.ends)!;
    const king = spawned(event);
    expect(enemyMark(king)).toBe('unique');
    expect(enemyMark(king, { cowKing: king })).toBe('named');
    expect(namedOne({ ...king }, { cowKing: king })).toBe(false);
  });

  test('marksIn reads the world: the King among the field, Rakanishu, a pack leader', () => {
    const rakanishu = spawned(ACT_NAMED.find((e) => e.name === 'Rakanishu')!);
    const leader = { rank: 'boss', name: 'Gloom Fang the Hungry', x: 9, y: 9, dead: false } as Enemy;
    const king = { ...spawned(COW_LEVEL.events.find((e): e is Named => e.type === 'superUnique')!), x: 20, y: 20 };
    const world = { pickups: [], enemies: [rakanishu, leader, king], cowKing: king } as unknown as World;
    const scene = { world, shrines: [], portals: [] } as unknown as AutomapScene;
    expect(marksIn(scene, -100, -100, 100, 100).map((m) => m.kind)).toEqual(['named', 'unique', 'named']);
  });

  test("its mark is a picture and colour of its own: neither the pack leader's skull nor the act boss's, the thief's or any other", () => {
    const style = MARK_STYLE.named;
    expect(style.glyph).toBe('crownSkull');
    for (const [kind, other] of Object.entries(MARK_STYLE)) {
      if (kind === 'named') continue;
      expect(other.glyph === style.glyph && other.color === style.color, kind).toBe(false);
    }
    expect(style.color).not.toBe(MARK_STYLE.unique.color);
    expect(style.color).not.toBe(MARK_STYLE.boss.color);
    // A crown over the skull's own picture: the skull's rows under it, whole.
    expect(GLYPHS.crownSkull.slice(-GLYPHS.skull.length)).toEqual(GLYPHS.skull);
    expect(glyphCells('crownSkull').length).toBeGreaterThan(glyphCells('skull').length);
    // It doesn't breathe: only the act boss and unique gear do, so it never vies with the boss's mark.
    expect(style.pulse).toBeFalsy();
  });
});
