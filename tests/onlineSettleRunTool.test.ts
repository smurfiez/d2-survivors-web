// The moderators' settle-run (tools/online-mod.ts, HOR-8035): a run the server refuses to settle (refused, already proven,
// not checked yet, not found) is printed saying why and what to do, never as done, and the command exits 1. On 15 Nov
// settling a player's refused run answered 200 and changed nothing, and the beta update rolled back on the clear behind it.
import { describe, expect, it } from 'vitest';
import { answerShown, callFor, readArgs } from '../tools/online-mod.ts';

const refusedRun = 'rExampleRun000117';
const behind = 'rExampleRun000118';

describe('online-mod settle-run', () => {
  it('sends past the refused run only when told to', () => {
    const { command, target, options } = readArgs(['settle-run', behind, '--past-refused', '--reason', 'looked at']);
    expect(callFor(command, target, options, 'lead')).toEqual({ method: 'POST', path: '/run/settle', body: { actor: 'lead', reason: 'looked at', run: behind, pastChain: true } });
  });

  it('prints a refused run: why, the place behind it to settle, and exits 1', () => {
    const message = `refused: run ${refusedRun} was refused by its replay and stays refused; settling it changes nothing. Settle the place behind it with --past-refused: settle-run ${behind} --past-refused.`;
    const shown = answerShown('settle-run', refusedRun, 409, JSON.stringify({ error: 'not_checking', message, run: refusedRun, was: 'refused', behind: [behind] }));
    expect(shown).toEqual({ stream: 'err', exit: 1, text: `settle-run ${refusedRun} NOT settled (409 not_checking): ${message}\nNothing changed and nothing was logged.` });
  });

  it('prints already proven and not found the same way, and exits 1', () => {
    const proven = answerShown('settle-run', behind, 409, JSON.stringify({ error: 'not_checking', message: `already proven: run ${behind} ranks; nothing to settle.`, was: 'proven', behind: [] }));
    expect(proven.exit).toBe(1);
    expect(proven.text).toContain(`NOT settled (409 not_checking): already proven: run ${behind} ranks`);
    const missing = answerShown('settle-run', 'rnosuchrunaaaaaaa', 404, JSON.stringify({ error: 'no_run', message: "not found: no run rnosuchrunaaaaaaa in this account's softcore: check the id, or name its --account and --mode." }));
    expect(missing).toMatchObject({ stream: 'err', exit: 1 });
    expect(missing.text).toContain('NOT settled (404 no_run): not found: no run rnosuchrunaaaaaaa');
    // Not the server's JSON (a proxy's page): its status and words, still refused.
    expect(answerShown('settle-run', behind, 502, 'Bad gateway')).toMatchObject({ stream: 'err', exit: 1, text: expect.stringContaining('NOT settled (502): Bad gateway') });
  });

  it('prints a settle done as before, and exits 0', () => {
    expect(answerShown('settle-run', behind, 200, JSON.stringify({ run: behind, was: 'checking' }))).toEqual({ stream: 'out', exit: 0, text: JSON.stringify({ run: behind, was: 'checking' }, null, 2) });
    // Other commands' refusals as before: status and body, exit 1.
    expect(answerShown('ban', 'acc', 404, '{"error":"no_account"}')).toEqual({ stream: 'out', exit: 1, text: '404 {"error":"no_account"}' });
  });
});
