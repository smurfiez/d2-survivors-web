// What the MonsterBank asks for a monster is what the game will draw (HOR-309): every look a monster or its minions
// wear, and no look nobody wears. Griswold, Coldworm, Wyand Voidbringer and Endugu's blowgun Flayers were fetched
// every run and never drawn. A Flayer Shaman's party brings both his kinds of Flayer, as D2 takes turns between them
// (HOR-321); a Flayer's party of more Flayers, only its own look (HOR-323). The whole-run check reads the extracted
// catalog under public/d2; without it (CI) it skips.
import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { monsterData, monsterType, partyKinds, partyMember, uniqueMinionKind, useDifficulty, useMonsterData } from '../src/game/bestiary.ts';
import type { CatalogMonster, D2MonsterData } from '../src/game/catalog.ts';
import { DIFFICULTIES, phaseMonsters } from '../src/game/difficulty.ts';
import { ACTS, COW_LEVEL, type StageDef } from '../src/game/acts/index.ts';
import { demandType, emptyDemand, type Coming } from '../src/game/monsterBank.ts';
import { bossDemand, eventDemand } from '../src/game/stage.ts';
import { fileURLToPath } from 'node:url';

afterEach(() => {
  useMonsterData(null);
  useDifficulty('normal');
});

const monster = (sprite: string, minions: string[] = [], party?: [number, number]): CatalogMonster => ({
  name: sprite,
  base: sprite,
  type: '',
  token: sprite,
  weaponClass: 'HTH',
  level: [1, 1, 1],
  ai: 'Zombie',
  flags: [],
  hp: [10, 10],
  damage: { A1: [1, 2] },
  exp: 10,
  speed: [5, 5],
  group: [1, 1],
  ...(party && { party }),
  size: 2,
  skills: [],
  missiles: {},
  minions,
  sprite,
});

const superUnique = (monster: string, minions: [number, number], sprite: string | null) => ({ name: monster, monster, act: 1, mods: [], minions, utrans: 0, sprite });

/** A catalog in the extraction's shape: a smith, a council member, a Flayer Shaman and his two kinds of Flayer. */
function fixture(): D2MonsterData {
  const modes = { WL: 1e6, DT: 1e6, A1: 1e6, GH: 1e6 };
  const looks = ['griswold', 'su-griswold', 'council', 'su-geleb', 'su-wyand', 'shaman', 'su-endugu', 'flayer', 'blowgun'];
  return {
    catalog: {
      acts: [],
      sounds: {},
      monsters: {
        griswold: monster('griswold'),
        council: monster('council'),
        shaman: monster('shaman', ['flayer', 'blowgun'], [2, 7]),
        flayer: monster('flayer', ['flayer'], [2, 3]),
        blowgun: monster('blowgun', ['blowgun'], [2, 3]),
        overseer: monster('council', ['flayer'], [0, 0]),
        // A shaman whose party is never more than one: only his first kind ever comes.
        lone: monster('shaman', ['flayer', 'blowgun'], [1, 1]),
      },
      superUniques: {
        griswold: superUnique('griswold', [0, 0], 'su-griswold'),
        geleb: superUnique('council', [2, 2], 'su-geleb'),
        wyand: superUnique('council', [0, 0], 'su-wyand'),
        endugu: superUnique('shaman', [6, 6], 'su-endugu'),
        unextracted: superUnique('griswold', [0, 0], 'su-unextracted'),
      },
    },
    index: Object.fromEntries(looks.map((look) => [look, modes])),
    missiles: {},
  } as unknown as D2MonsterData;
}

function looksOf(id: string, coming?: Coming) {
  const demand = emptyDemand();
  demandType(demand, id, coming);
  // A look that isn't in the index is never fetched (MonsterBank.request).
  return [...demand.looks.keys()].filter((look) => monsterData()!.index[look]).sort();
}

const su = (id: string) => monsterData()!.catalog.superUniques[id];
const asSuperUnique = (id: string) => looksOf(su(id).monster, { look: su(id).sprite, leads: su(id).minions[1] });

describe('what demandType asks for', () => {
  test('a super unique without minions, only its own colours (Griswold, Wyand Voidbringer)', () => {
    useMonsterData(fixture());
    expect(asSuperUnique('griswold')).toEqual(['su-griswold']);
    expect(asSuperUnique('wyand')).toEqual(['su-wyand']);
  });

  test('a super unique whose minions are more of its kind, its kind look too (Geleb Flamefinger)', () => {
    useMonsterData(fixture());
    expect(asSuperUnique('geleb')).toEqual(['council', 'su-geleb']);
  });

  test("a super unique whose own colours weren't extracted, its kind's look, which it wears instead", () => {
    useMonsterData(fixture());
    expect(asSuperUnique('unextracted')).toEqual(['griswold']);
  });

  test('a unique leader, its first minion type: the one it brings (Endugu brings Flayers, not blowgun Flayers)', () => {
    useMonsterData(fixture());
    expect(uniqueMinionKind(monsterType('shaman'))).toBe('flayer');
    expect(asSuperUnique('endugu')).toEqual(['flayer', 'su-endugu']);
  });

  test("a field pack's leader, the party it brings; none when its party is empty", () => {
    useMonsterData(fixture());
    expect(partyKinds(monsterType('shaman'))).toEqual(['flayer', 'blowgun']);
    expect(looksOf('shaman')).toEqual(['blowgun', 'flayer', 'shaman']);
    // A party of its own kind is more of the pack (HOR-323), and asks for nothing more.
    expect(partyKinds(monsterType('flayer'))).toEqual(['flayer']);
    expect(looksOf('flayer')).toEqual(['flayer']);
    expect(partyKinds(monsterType('overseer'))).toEqual([]);
    expect(looksOf('overseer')).toEqual(['council']);
  });

  test("a leader with two minion types, D2's turns between them: minion1, minion2, minion1 (HOR-321)", () => {
    useMonsterData(fixture());
    const kinds = partyKinds(monsterType('shaman'));
    // D2Game sub_6FC69C00: wMinion[0], wMinion[1], wMinion[0]... for each of PartyMin-PartyMax.
    expect(Array.from({ length: 7 }, (_, i) => partyMember(kinds, i))).toEqual(['flayer', 'blowgun', 'flayer', 'blowgun', 'flayer', 'blowgun', 'flayer']);
    // His smallest party (two) already has both.
    expect(Array.from({ length: 2 }, (_, i) => partyMember(kinds, i))).toEqual(['flayer', 'blowgun']);
    // A party of one is only the first kind, and only its look is asked for.
    expect(partyKinds(monsterType('lone'))).toEqual(['flayer']);
    expect(looksOf('lone')).toEqual(['flayer', 'shaman']);
    // Uniques and super uniques bring minion1 alone (D2GAME_SpawnMinions_6FC6F440).
    expect(looksOf('shaman', { leads: 6 })).toEqual(['flayer', 'shaman']);
  });

  test('one that comes alone, or an elite already standing, only its own look', () => {
    useMonsterData(fixture());
    expect(looksOf('shaman', { leads: 'alone' })).toEqual(['shaman']);
    expect(looksOf('council', { look: 'su-geleb', self: true })).toEqual(['su-geleb']);
  });
});

const D2 = fileURLToPath(new URL('../public/d2/', import.meta.url));
const extracted = existsSync(`${D2}monster-catalog.json`) && existsSync(`${D2}monsters.json`);
const read = (file: string) => JSON.parse(new TextDecoder().decode(readFileSync(`${D2}${file}`)));

describe.skipIf(!extracted)('every stage on every difficulty, from the extracted catalog', () => {
  /**
   * The looks drawn when `id` comes, as stage.ts and enemies.ts spawn: its own (a super unique's colours, else its kind's),
   * what it spawns or its skills raise (each alone), and the minions it comes with (each alone).
   */
  function worn(out: Set<string>, id: string, leads: 'pack' | 'alone' | number, look?: string | null) {
    const index = monsterData()!.index;
    const type = monsterType(id);
    const own = look && index[look] ? look : type.look;
    if (!own || out.has(`${id}:${own}:${leads}`)) return;
    out.add(`${id}:${own}:${leads}`);
    if (type.spawns) worn(out, type.spawns, 'alone');
    for (const summon of type.summons) worn(out, summon, 'alone');
    if (leads === 'pack') {
      // stage.ts spawnPack: the pack, each with its party, taking turns between its minion types.
      const kinds = partyKinds(type);
      for (let i = 0; kinds.length && i < type.party[1]; i++) worn(out, partyMember(kinds, i), 'alone');
    } else if (typeof leads === 'number' && leads > 0) worn(out, uniqueMinionKind(type), 'alone');
  }
  const wornLooks = (id: string, leads: 'pack' | 'alone' | number, look?: string | null) => {
    const out = new Set<string>();
    worn(out, id, leads, look);
    return [...new Set([...out].map((key) => key.split(':')[1]))].sort();
  };
  const asked = (demand: ReturnType<typeof emptyDemand>) => [...demand.looks.keys()].filter((look) => monsterData()!.index[look]).sort();

  const stages: [string, StageDef, number][] = [...ACTS.map((act, i): [string, StageDef, number] => [`Act ${i + 1}`, act, i]), ['the Cow Level', COW_LEVEL, 0]];

  test.each(DIFFICULTIES)('%s: each event, phase monster and act boss asks for exactly the looks it brings', (difficulty) => {
    useMonsterData({ catalog: read('monster-catalog.json'), index: read('monsters.json'), missiles: read('monster-missiles.json') });
    useDifficulty(difficulty);
    const catalog = monsterData()!.catalog;
    let superUniques = 0;
    for (const [name, stage, act] of stages) {
      for (const event of stage.events) {
        if (event.type === 'champion') continue;
        let expected: string[];
        if (event.type === 'superUnique') {
          const s = catalog.superUniques[event.id];
          expected = wornLooks(event.monster, s ? s.minions[1] : 3, s?.sprite);
          superUniques++;
        } else if (event.type === 'unique') expected = wornLooks(event.monster, event.minions ?? monsterType(event.monster).party[1]);
        else expected = wornLooks(event.monster, 'alone');
        expect(asked(eventDemand(event)!), `${name}: ${event.type} ${'id' in event ? event.id : event.monster}`).toEqual(expected);
      }
      for (const phase of stage.phases) {
        for (const entry of phaseMonsters(phase, catalog.acts[act], difficulty)) {
          const id = typeof entry === 'string' ? entry : entry.id;
          const demand = emptyDemand();
          demandType(demand, id);
          expect(asked(demand), `${name}: ${id}`).toEqual(wornLooks(id, 'pack'));
        }
      }
      if (stage.boss) expect(asked(bossDemand(stage.boss)), `${name}: ${stage.boss.name}`).toEqual(wornLooks(stage.boss.monster, 'alone'));
    }
    expect(superUniques).toBeGreaterThan(20);
  });
});
