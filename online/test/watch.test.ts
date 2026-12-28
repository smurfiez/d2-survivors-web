// The watch after an update opens (HOR-7873, online/maintenance.ts watchOnce, deploy/beta.sh gate 7): one look at what
// players meet, ok only where every part holds; any part wrong rolls the update back.
import { describe, expect, it } from 'vitest';
import { discordRollback, discordRolledBack, watchOnce } from '../maintenance.ts';
import { testServer } from './fakes.ts';

const ADMIN_KEY = 'admin-key-for-the-tests-0123456789abcdef';
const admin = { authorization: `Bearer ${ADMIN_KEY}` };

function server() {
  const s = testServer({ ADMIN_KEY });
  const get = (over: Record<string, { status: number; body: Record<string, any> }> = {}) => async (path: string, isAdmin: boolean) => {
    if (over[path]) return over[path];
    const answer = await s.call('GET', path, { headers: isAdmin ? admin : {} });
    return { status: answer.status, body: (await answer.json()) as Record<string, any> };
  };
  return { s, get };
}

describe("the watch's look (maintenance.ts watch)", () => {
  it('is right on a server as players should meet it: healthy as itself, open, nothing blocking, nothing parked', async () => {
    const { get } = server();
    const { ok, lines } = await watchOnce(get(), 'staging');
    expect(ok, lines.join('\n')).toBe(true);
    expect(lines).toHaveLength(4);
  });

  it('fails another environment, online shut, a players-blocked alert firing, the background parked, or the alerts unread', async () => {
    const { s, get } = server();
    expect((await watchOnce(get(), 'candidate')).ok).toBe(false);
    const firing = { status: 200, body: { blocking: ['starts-refused'], now: [{ name: 'starts-refused', firing: true, line: 'run starts refused: 3' }, { name: 'errors', firing: true }] } };
    const look = await watchOnce(get({ '/v1/admin/alerts': firing }), 'staging');
    expect(look.ok).toBe(false);
    expect(look.lines.join('\n')).toContain('players blocked: starts-refused (run starts refused: 3)');
    // An alert that blocks nobody (errors) firing alone doesn't roll an update back.
    const errors = { status: 200, body: { blocking: ['starts-refused'], now: [{ name: 'errors', firing: true }] } };
    expect((await watchOnce(get({ '/v1/admin/alerts': errors }), 'staging')).ok).toBe(true);
    const parked = { status: 200, body: { waiting: { background: 2, backgroundOldestMinutes: 40 } } };
    expect((await watchOnce(get({ '/v1/admin/replays': parked }), 'staging')).lines.join('\n')).toMatch(/FAIL no background replay parked \(2 waiting, the oldest 40 min\)/);
    expect((await watchOnce(get({ '/v1/admin/alerts': { status: 500, body: {} } }), 'staging')).ok).toBe(false);
    await s.call('POST', '/v1/admin/shut', { headers: admin, body: { actor: 'test', reason: 'the test', shut: true } });
    s.advance(60_000);
    expect((await watchOnce(get(), 'staging')).lines.join('\n')).toContain('FAIL online open with no notice (shut)');
  });
});

describe("the rollback's Discord messages", () => {
  it('say it in his words, the time back in UTC and Korea, "your hero", nothing of what failed', () => {
    const m = discordRollback({ back: Date.UTC(2026, 10, 14, 21, 30) });
    expect(m.en).toContain('21:30 UTC (06:30 KST)');
    expect(m.en).toMatch(/\bI'm\b/);
    expect(m.en).toContain('Your hero');
    expect(m.ko).toContain('영웅');
    for (const text of [m.en, discordRolledBack().en]) expect(text).not.toMatch(/\b(her|she|replay|cheat|check|proof|proven|anti|watch|alert)\b/i);
  });
});
