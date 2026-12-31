// A save action the server applies during a run (a smith's window) keeps the run's confirmed save in step with
// the server's. When the action targets a hireling (`wear` owner 'rogue'), the copy is applied with the game's own
// ActionEnv (Game.actionEnv): heroGear alone has no hireling doll, so `wear` refused 'gone' locally and every later
// batch's patch base lacked the item the server held (verdict fail, patch_base_mismatch).
import { describe, expect, test } from 'vitest';
import type { HirelingRow, HirelingTypeInfo, HirelingsManifest } from '../src/game/hirelingArt.ts';
import type { Item } from '../src/game/items.ts';
import { heroGear, freshSave, type Save } from '../src/game/meta.ts';
import { hirelingDoll } from '../src/game/mercDollOn.ts';
import { HERO } from '../src/game/paperDoll.ts';
import { apply, type ActionEnv } from '../src/game/saveActions.ts';
import type { OnlineClient } from '../src/game/online/api.ts';
import { OnlineRun } from '../src/game/online/run.ts';
import { OnlineSync } from '../src/game/online/sync.ts';
import { stableJson, textHash } from '../online/src/saveHash.ts';

function rogueInfo(): HirelingTypeInfo {
  const row: HirelingRow = {
    hireling: 'Rogue Scout', subType: 'Normal', id: 0, look: 'roguehire', act: 1, difficulty: 1, level: 3, gold: 100, expPerLevel: 100,
    hp: 45, hpPerLevel: 9, defense: 15, defensePerLevel: 8, str: 35, strEighthsPerLevel: 10, dex: 45, dexEighthsPerLevel: 16, ar: 10, arPerLevel: 12,
    dmgMin: 1, dmgMax: 3, dmgEighthsPerLevel: 2, resist: 0, resistQuartersPerLevel: 8, weaponTypes: ['bow'], defaultChance: 75, skills: [],
    head: 2, torso: 1, weapon: 2, shield: 0, nameFirst: 'merc01', nameLast: 'merc41',
  };
  return { name: 'Rogue Scout', hireling: 'Rogue Scout', act: 1, looks: ['roguehire'], portrait: '', sounds: {}, hitDelay: 0, deathDelay: 0, names: ['Paige'], rows: [row] };
}

const HIRELINGS = { types: { rogue: rogueInfo() } } as unknown as Pick<HirelingsManifest, 'types'>;
const ENV: ActionEnv = {
  gear: (save) => (cls, owner) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, HIRELINGS)),
};

describe("a run's confirmed save keeps a hireling's server-applied wear", () => {
  test('a helmet worn on the rogue mid-run stays in the next batch patch base', async () => {
    const head: Item = { id: 'roguehead0000001', base: 'Cap', type: 'head', rarity: 'normal', name: 'Cap', level: 1, mods: [], at: { x: 0, y: 0 } };
    const save: Save = freshSave(false, 0);
    save.inventoryByClass.barbarian = [head];
    save.mercs = { barbarian: { active: 'rogue', hired: { rogue: { name: 0, picks: [], worn: {} } } } } as unknown as Save['mercs'];

    let serverSave: Save = structuredClone(save);
    const batches: any[] = [];
    const client = {
      async act(_mode: string, _base: number, actions: any[], _keepalive?: boolean, _run?: string) {
        const applied: { seed: number; stamp: number }[] = [];
        let seed = 200;
        let stamp = 3000;
        for (const action of actions) {
          const res = apply(serverSave, { ...action, seed, stamp }, ENV);
          if (!res.ok) throw new Error(`server refused ${action.kind}: ${res.error}`);
          serverSave = res.save;
          applied.push({ seed, stamp });
          seed += 1;
          stamp += 1;
        }
        return { status: 200, body: { version: 11, applied, hash: await textHash(stableJson(serverSave)) } };
      },
      async runBatch(_mode: string, body: any) {
        batches.push(body);
        return { status: 200, body: { n: body.n, chain: 'c1', ticks: body.ticks, version: 12, hash: 'h12', ranked: true } };
      },
    } as unknown as OnlineClient;

    const sync = new OnlineSync(client, 'softcore', save, 10, { reset: () => {}, changed: () => {}, trouble: () => {} });
    const ticket = {
      run: 'r-merc-wear', cls: 'barbarian', kind: 'run', mode: 'softcore', difficulty: 'normal', tier: 0,
      seed: 7, act: { n: 1, seed: 7 }, now: 1000, build: 'test', data: 'd', every: 10_000, silence: 60_000,
      pause: 600_000, chain: '',
    } as const;
    const run = new OnlineRun(ticket as never, client, sync, {
      ended: () => {}, trouble: () => {}, actionEnv: () => ENV,
    });

    const picked = sync.act({ kind: 'pickUp', cls: 'barbarian', item: head.id, from: { grid: 'inventory', x: 0, y: 0 } }, ENV);
    expect(picked.ok).toBe(true);
    const worn = sync.act({ kind: 'wear', cls: 'barbarian', owner: 'rogue', slot: 'head' }, ENV);
    expect(worn.ok).toBe(true);
    await sync.flush();
    expect(serverSave.mercs?.barbarian?.hired.rogue?.worn?.head?.id).toBe(head.id);

    await run.send();
    expect(batches).toHaveLength(1);
    expect(batches[0].patch.base).toBe(await textHash(stableJson(serverSave)));
  });
});
