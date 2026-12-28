// The wall test's heroes off the public leaderboard (HOR-7534, tools/harness/liveApi.ts) and their gear kits
// (liveHeroes.ts kitHero): each class's deepest runs one a player, their pace as the runs table keeps it, and a hero
// without the Forge, without her worn gear, and bare.
import { describe, expect, it } from 'vitest';
import { deepRuns, LIVE_API, paceOf } from '../tools/harness/liveApi.ts';
import { kitHero, type LiveHero } from '../tools/harness/liveHeroes.ts';

describe('the public leaderboard read', () => {
  it("prices a run's pace as the runs table does: kills a minute, damage a second", () => {
    expect(paceOf({ pace: { kills: 600, seconds: 300, damage: 9e9, damageSeconds: 300 } })).toEqual({ kp: 120, dp: 3e7 });
    expect(paceOf({})).toEqual({ kp: 0, dp: 0 });
  });

  it("takes each class's deepest runs from its highest tier down, one a player", async () => {
    const boards: Record<string, { id: string; player: string }[]> = {
      'tier-9?class=sorceress': [{ id: 'a', player: 'p1' }, { id: 'b', player: 'p1' }],
      'tier-8?class=sorceress': [{ id: 'c', player: 'p2' }, { id: 'd', player: 'p3' }],
      'tier-3?class=assassin': [{ id: 'e', player: 'p4' }],
    };
    const asked: string[] = [];
    const get = async (url: string) => {
      const path = url.slice(LIVE_API.length);
      asked.push(path);
      if (path === '/stats') return { classes: [{ class: 'sorceress', highestTier: 9 }, { class: 'assassin', highestTier: 3 }] };
      if (path.startsWith('/boards/')) return { rows: boards[path.slice(8).replace('&limit=100', '')] ?? [] };
      return { id: path.slice(6), pace: { kills: 60, seconds: 60 } };
    };
    const runs = await deepRuns(2, get);
    expect(runs.map((r) => [r.class, r.board, (r.rec as { id: string }).id, r.kp])).toEqual([
      ['sorceress', 'tier-9', 'a', 60],
      ['sorceress', 'tier-8', 'c', 60],
      ['assassin', 'tier-3', 'e', 60],
    ]);
    // A player's second run is never read; the assassin's boards go down to tier 1 looking for a second player.
    expect(asked).not.toContain('/runs/b');
    expect(asked).toContain('/boards/tier-1?class=assassin&limit=100');
  });
});

describe('the gear kits', () => {
  const hero = {
    level: 99,
    skills: [],
    passives: [],
    trees: [0, 0, 0],
    attributes: {},
    points: { cards: {}, spent: {}, charsi: {} },
    gear: [
      { slot: 'weapon', item: { n: 'Azurewrath', s: [['item_crushingblow', 20]], f: { t: { s0: 10 }, hf: 1 }, j: [{ n: 'Jewel' }] } },
      { slot: 'ring1', item: { n: 'Ring' } },
    ],
    charms: [{ at: [0, 0], item: { n: 'Small Charm' } }],
    merc: { type: 'desert', picks: [], gear: [{ slot: 'weapon', item: { n: 'Spear', f: { t: { s0: 2 } } } }], ranks: { life: 0, resist: 0, defense: 0 } },
  } as unknown as LiveHero['hero'];

  it('takes the Forge off her items alone, their jewels and lines kept', () => {
    const k = kitHero(hero, 'noforge');
    expect(k.gear[0].item).toEqual({ n: 'Azurewrath', s: [['item_crushingblow', 20]], j: [{ n: 'Jewel' }] });
    expect(k.gear[1].item).toEqual({ n: 'Ring' });
    expect(k.charms).toEqual(hero.charms);
    // Her mercenary keeps his, and the hero she came from is untouched.
    expect(k.merc).toEqual(hero.merc);
    expect((hero.gear[0].item as { f?: object }).f).toBeDefined();
  });

  it('takes her worn gear off, her charms too when bare', () => {
    expect(kitHero(hero, 'nogear')).toMatchObject({ gear: [], charms: hero.charms, merc: hero.merc });
    expect(kitHero(hero, 'bare')).toMatchObject({ gear: [], charms: [], merc: hero.merc });
    expect(kitHero(hero, 'own')).toEqual(hero);
  });
});
