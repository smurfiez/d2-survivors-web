// The smoke's hireling gear (online/smoke.ts mercArmor, HOR-7849): 13 Nov's run 6 stopped at gate 3, players held, when
// her stock's first ware, Ring Mail, was both the ware the smoke bought and stashed and the armor it then tried to buy
// for the Rogue: "gone", SMOKE FAILED. The armor is never the ware already bought.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mercArmor } from '../smoke.ts';

describe("the smoke's hireling armor (online/smoke.ts)", () => {
  it('stock[0] body armor, bought already: the next helm or body armor is tried, never the bought one', () => {
    const stock = [
      { id: 'ring-mail', type: 'body' },
      { id: 'short-sword', type: 'weapon' },
      { id: 'cap', type: 'head' },
    ];
    expect(mercArmor(stock, 'ring-mail')?.id).toBe('cap');
    expect(mercArmor(stock, 'short-sword')?.id).toBe('ring-mail');
    // The bought ware the only armor: none, and the doll isn't tried (the smoke says so and goes on).
    expect(mercArmor([{ id: 'ring-mail', type: 'body' }], 'ring-mail')).toBeUndefined();
  });

  it('imported, it runs nothing; run as a script, the smoke runs', async () => {
    const out = await new Promise<string>((done) =>
      execFile(process.execPath, [fileURLToPath(new URL('../smoke.ts', import.meta.url).href), '--base', 'http://127.0.0.1:9'], { timeout: 30_000 }, (_e, stdout, stderr) => done(stdout + stderr)),
    );
    expect(out).toContain('SMOKE FAILED');
  });
});
