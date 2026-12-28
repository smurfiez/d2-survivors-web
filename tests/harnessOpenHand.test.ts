// The harness's bot taking over a run with a hand already on the screen (HOR-8303): CONTINUE of a saved Siege run
// opens its owed boon hand (Game.offerBoons) as the run comes back, before the driver wraps hud.showLevelUp, and a
// saved run's owed level-up opens its cards the same way. The bot reads the hand the screen holds, not only the hands
// its hook saw, and plays on.
import { afterEach, describe, expect, test } from 'vitest';
import { driver, leavingAct } from '../tools/harness/driver.ts';
import { decide } from '../tools/harness/picker.ts';

afterEach(() => {
  for (const key of ['window', 'document', 'game', '__harness']) delete (globalThis as Record<string, unknown>)[key];
});

const BOONS = [
  { key: 'boon:fcr', rarity: 'magic', title: '+10% Faster Cast Rate', text: '' },
  { key: 'boon:damage:fire', rarity: 'rare', title: '+12% Fire Damage', text: '' },
  { key: 'boon:life', rarity: 'normal', title: '+20 Life', text: '' },
];

const CARDS = [
  { key: 'passive:life', rarity: 'normal', title: 'Life', subtitle: '', text: '' },
  { key: 'skill:magicArrow', rarity: 'normal', title: 'Magic Arrow', subtitle: '', text: '' },
  { key: 'skill:jab', rarity: 'normal', title: 'Jab', subtitle: '', text: '' },
];

/**
 * A game standing on an open hand as the bot takes over: the HUD drew it (its D2 screen keeps the hand it drew,
 * d2hud.ts levelUp) before the driver's hook was there. A press of a card's key closes it, and the run ends there.
 */
function openHand(boons: boolean) {
  const presses: string[] = [];
  const game: any = {
    state: 'levelUp',
    boonsOpen: boons,
    level: 12,
    kit: {},
    build: { skills: [], passives: {}, slots: 6, rerolls: 0, skips: 0, banishes: 0, unspent: 0 },
    hud: { showLevelUp() {}, d2: { offer: { views: boons ? BOONS : CARDS, choose() {} } } },
    input: { release() {} },
    app: { ticker: { started: true, deltaMS: 16, add() {}, remove() {}, start() {}, stop() {} } },
    update() {},
    assignStatPoints: () => 0,
    world: { time: 600, act: 0, actStart: 0, kills: 0, gold: 0, random: { apart: () => () => 0.5 }, player: { cls: 'amazon', life: 0, maxLife: 100, regen: 0, x: 0, y: 0 }, enemies: [], hostiles: [], missiles: [], layer: { children: [] }, siege: boons ? { boons: { level: 3, rerolls: 0, owed: 0, held: {}, picks: [] } } : undefined },
  };
  const document = {
    dispatchEvent(e: { code: string; type: string }) {
      if (e.type !== 'keydown') return true;
      presses.push(e.code);
      // Her card taken: the screen shuts, and she is dead (the run's end, so the loop stops).
      game.state = 'dead';
      return true;
    },
  };
  Object.assign(globalThis, { window: globalThis, document, game, KeyboardEvent: class { type: string; constructor(type: string, init: object) { this.type = type; Object.assign(this, init); } } });
  return { game, presses };
}

async function done() {
  const h = (globalThis as any).__harness;
  for (let i = 0; i < 400 && !h.done; i++) await new Promise((r) => setTimeout(r, 10));
  return h;
}

describe('the bot on a hand already showing as it takes over (HOR-8303)', () => {
  test('a Siege boon hand: picked by the boon rule, not thrown on', async () => {
    const { presses } = openHand(true);
    driver({ maxMinutes: 1, keep: false, plan: null, fromStart: true } as any, decide, leavingAct);
    const h = await done();
    expect(h.error ?? null).toBeNull();
    expect(presses).toEqual(['Digit2']);
    expect(h.unhooked).toEqual([{ t: 600, kind: 'boons', cards: 3 }]);
    expect(h.boons[0]).toMatchObject({ action: 'pick', key: 'boon:damage:fire', offered: ['boon:fcr/magic', 'boon:damage:fire/rare', 'boon:life/normal'] });
  });

  test("a level-up's cards: taken by the build's plan, as a hand the hook saw is", async () => {
    const { presses } = openHand(false);
    // Jab most wanted: the plan's pick is the third card, where a blind press takes the first.
    driver({ maxMinutes: 1, keep: false, fromStart: true, plan: { prefer: ['skill:jab'], attributes: ['dexterity', 'vitality'] } } as any, decide, leavingAct);
    const h = await done();
    expect(h.error ?? null).toBeNull();
    expect(h.picks[0]).toMatchObject({ action: 'pick', key: 'skill:jab', offered: ['passive:life', 'skill:magicArrow', 'skill:jab'] });
    expect(presses).toEqual(['Digit3']);
  });

  test('a hand nothing can read (no D2 screen, the hook too late): its first card, never a throw', async () => {
    const { game, presses } = openHand(true);
    game.hud.d2 = null;
    driver({ maxMinutes: 1, keep: false, fromStart: true, plan: null } as any, decide, leavingAct);
    const h = await done();
    expect(h.error ?? null).toBeNull();
    expect(presses).toEqual(['Digit1']);
    expect(h.boons[0]).toMatchObject({ action: 'unread', offered: [] });
  });
});
