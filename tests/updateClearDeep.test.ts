// The beta update's deep tiers (HOR-8136 part 3, deploy/beta.sh gate 5c; the owner's 17 Nov): the harness's hero with
// her ladder cleared to a deep tier, so a replay of it may be played, her open tier and its offers as they were (terror.ts
// readTerrorRecord wants the offers at the open tier); and each deep run its own account, so two play at once: a smoke
// address the server answers to the smoke key (emailCode.ts LOAD_TAG), a name a player could take, none shared.
import { describe, expect, it } from 'vitest';
import { cleanName } from '../src/leaderboard/name.ts';
import { CLEAR_ADDRESS, CLEAR_NAME, deepAccount, deepSave, heroSave } from '../tools/replay/updateClear.ts';

const ROOT = new URL('..', import.meta.url).pathname;

describe("the beta update's deep tiers", () => {
  it("raise the hero's ladder to the tier, cleared and best, her open tier and offers as they were", () => {
    for (const cls of ['sorceress', 'barbarian']) {
      const save = heroSave(ROOT, cls);
      const before = structuredClone(save.terror[cls]);
      const deep = deepSave(save, cls, 400);
      expect(deep.terror[cls]).toEqual({ ...before, best: Math.max(before.best ?? 0, 400), cleared: 400 });
      expect(deep.terror[cls].open).toBe(before.open);
      expect(deep.terror[cls].offers).toEqual(before.offers);
      // The save given is left as it was.
      expect(save.terror[cls]).toEqual(before);
    }
    expect(() => deepSave({ terror: {} }, 'paladin', 150)).toThrow(/no ladder/);
  });

  it('give each of the four runs its own smoke account and name', () => {
    const accounts = [1, 2, 3, 4].map(deepAccount);
    for (const a of accounts) {
      expect(a.address).toMatch(/^smoke\+load\d{1,6}@d2survivors\.example$/);
      expect(cleanName(a.name)).toBe(a.name);
    }
    expect(new Set([...accounts.map((a) => a.address), CLEAR_ADDRESS]).size).toBe(5);
    expect(new Set([...accounts.map((a) => a.name.toLowerCase()), CLEAR_NAME.toLowerCase()]).size).toBe(5);
  });
});
