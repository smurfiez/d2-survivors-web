// The sign-in's limits (HOR-7087): codes per address and per network address, wrong tries per code, the address's
// lock, and the sweep. Run in Node on fakes.ts.
import { describe, expect, it, vi } from 'vitest';
import { hourly } from '../src/index.ts';
import { HOUR, LIMITS, sweep } from '../src/limits.ts';
import { fakeQueue, signIn, testServer } from './fakes.ts';

const json = async (response: Response) => (await response.json()) as Record<string, any>;
const ask = (server: ReturnType<typeof testServer>, address: string, ip?: string) =>
  server.call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'pass' }, ip });
const check = (server: ReturnType<typeof testServer>, address: string, code: string, ip?: string, attempt = server.lastAttempt()) =>
  server.call('POST', '/v1/auth/email/verify', { body: { address, code, attempt }, ip });
/** A six-digit code that isn't `code`. */
const wrong = (code: string) => String((Number(code) + 1) % 1e6).padStart(6, '0');

describe('codes per address', () => {
  it('sends 5 an hour and 10 a day, then asks to wait', async () => {
    const server = testServer();
    // Each from its own network address, so only the address's limit counts.
    for (let i = 0; i < LIMITS.codesPerAddressHour; i++) expect((await ask(server, 'many@example.com', `198.51.100.${i}`)).status).toBe(202);
    const refused = await ask(server, 'many@example.com', '198.51.100.99');
    expect(refused.status).toBe(429);
    const body = await json(refused);
    expect(body.error).toBe('rate_limited');
    expect(body.retryAfter).toBeGreaterThan(0);
    expect(body.retryAfter).toBeLessThanOrEqual(3600);
    expect(refused.headers.get('retry-after')).toBe(String(body.retryAfter));
    expect(server.sent).toHaveLength(LIMITS.codesPerAddressHour);
    expect((await ask(server, 'other@example.com', '198.51.100.98')).status).toBe(202);

    // The refused call counted against none (HOR-7484): the day holds 10 codes sent.
    server.advance(HOUR);
    for (let i = 0; i < LIMITS.codesPerAddressDay - LIMITS.codesPerAddressHour; i++) {
      expect((await ask(server, 'many@example.com', `198.51.101.${i}`)).status).toBe(202);
    }
    server.advance(HOUR);
    expect((await ask(server, 'many@example.com', '198.51.102.1')).status).toBe(429);
    expect(server.sent.filter((m) => m.to === 'many@example.com')).toHaveLength(LIMITS.codesPerAddressDay);
  });

  it("sends 5 in the day's first hour too, the hour's count apart from the day's (HOR-7484)", async () => {
    const server = testServer();
    // The test's clock starts at 12:00 UTC: to midnight, where the hour's window and the day's start together.
    server.advance(12 * HOUR);
    for (let i = 0; i < LIMITS.codesPerAddressHour; i++) expect((await ask(server, 'midnight@example.com', `198.51.103.${i}`)).status).toBe(202);
    expect((await ask(server, 'midnight@example.com', '198.51.103.99')).status).toBe(429);
    expect(server.sent).toHaveLength(LIMITS.codesPerAddressHour);
  });
});

describe('codes per network address', () => {
  it('sends 20 an hour from one network address, whatever the addresses', async () => {
    const server = testServer();
    for (let i = 0; i < LIMITS.codesPerNetworkHour; i++) expect((await ask(server, `p${i}@example.com`)).status).toBe(202);
    expect((await ask(server, 'one-more@example.com')).status).toBe(429);
    expect((await ask(server, 'one-more@example.com', '198.51.100.1')).status).toBe(202);
  });

  it('counts an IPv6 /64 as one network address', async () => {
    const server = testServer();
    for (let i = 0; i < LIMITS.codesPerNetworkHour; i++) expect((await ask(server, `v${i}@example.com`, `2001:db8:0:1::${i + 1}`)).status).toBe(202);
    expect((await ask(server, 'v-more@example.com', '2001:db8:0:1:ffff::9')).status).toBe(429);
    expect((await ask(server, 'v-more@example.com', '2001:db8:0:2::1')).status).toBe(202);
  });

  it('checks 60 codes an hour from one network address', async () => {
    const server = testServer();
    await ask(server, 'guess@example.com', '198.51.100.1');
    const code = server.lastCode();
    // Spread over many addresses, none of them locked: the network address's own limit stops it.
    for (let i = 0; i < LIMITS.checksPerNetworkHour; i++) expect((await check(server, `nobody${i}@example.com`, '123456')).status).toBe(401);
    expect((await json(await check(server, 'guess@example.com', code))).error).toBe('rate_limited');
    expect((await check(server, 'guess@example.com', code, '198.51.100.2')).status).toBe(200);
  });
});

describe('wrong codes', () => {
  it('kills a code after 5 wrong tries', async () => {
    const server = testServer();
    await ask(server, 'typo@example.com');
    const code = server.lastCode();
    for (let left = LIMITS.triesPerCode - 1; left >= 0; left--) {
      const answer = await json(await check(server, 'typo@example.com', wrong(code)));
      expect(answer).toMatchObject({ error: 'wrong_code', triesLeft: left });
    }
    expect((await json(await check(server, 'typo@example.com', code))).error).toBe('no_code');
  });

  it('locks the address for the hour after 10 wrong codes, even with the right one', async () => {
    const server = testServer();
    await ask(server, 'brute@example.com');
    for (let i = 0; i < LIMITS.triesPerCode; i++) await check(server, 'brute@example.com', wrong(server.lastCode()));
    await ask(server, 'brute@example.com');
    for (let i = 0; i < LIMITS.wrongPerAddressHour - LIMITS.triesPerCode - 1; i++) {
      expect((await json(await check(server, 'brute@example.com', wrong(server.lastCode())))).error).toBe('wrong_code');
    }
    const tenth = await check(server, 'brute@example.com', wrong(server.lastCode()));
    expect(tenth.status).toBe(429);
    expect((await json(tenth)).error).toBe('locked');
    const right = await check(server, 'brute@example.com', server.lastCode());
    expect(right.status).toBe(429);
    expect((await json(right)).error).toBe('locked');
    // Another address isn't locked.
    await ask(server, 'fine@example.com');
    expect((await check(server, 'fine@example.com', server.lastCode())).status).toBe(200);

    server.advance(HOUR);
    await ask(server, 'brute@example.com');
    expect((await check(server, 'brute@example.com', server.lastCode())).status).toBe(200);
  });

  it("locks out only the network the wrong codes came from: a stranger's never lock the player out (HOR-7469)", async () => {
    const server = testServer();
    const stranger = '198.51.100.66';
    const player = '192.0.2.50';
    // The stranger asks for codes for the player's address and guesses wrong ten times, each code to its last try.
    for (let round = 0; round < 2; round++) {
      await ask(server, 'victim@example.com', stranger);
      for (let i = 0; i < LIMITS.triesPerCode; i++) await check(server, 'victim@example.com', wrong(server.lastCode()), stranger);
    }
    await ask(server, 'victim@example.com', stranger);
    expect((await json(await check(server, 'victim@example.com', server.lastCode(), stranger))).error).toBe('locked');
    // The player, from home, asks for a code and signs in with it.
    await ask(server, 'victim@example.com', player);
    const right = await check(server, 'victim@example.com', server.lastCode(), player);
    expect(right.status).toBe(200);
    // A code still dies after its five wrong tries, whoever makes them.
    await ask(server, 'victim@example.com', player);
    const code = server.lastCode();
    for (let i = 0; i < LIMITS.triesPerCode; i++) await check(server, 'victim@example.com', wrong(code), `203.0.113.${100 + i}`);
    expect((await json(await check(server, 'victim@example.com', code, player))).error).toBe('no_code');
  });
});

describe('the sweep', () => {
  it('drops old windows, codes past their time and sessions past theirs', async () => {
    const server = testServer();
    await ask(server, 'sweep@example.com');
    await ask(server, 'sweep2@example.com');
    await check(server, 'sweep2@example.com', server.lastCode());
    const rows = (table: string) => (server.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect([rows('codes'), rows('sessions'), rows('limits')]).toEqual([1, 1, 6]);
    await sweep(server.env.DB, server.now + 31 * 24 * HOUR);
    expect([rows('codes'), rows('sessions'), rows('limits'), rows('accounts')]).toEqual([0, 0, 0, 1]);
  });
});

describe("a code's attempt (HOR-7484)", () => {
  it("a stranger's guesses never reach the code its player was sent", async () => {
    const server = testServer();
    expect((await ask(server, 'target@example.com')).status).toBe(202);
    const [code, attempt] = [server.lastCode(), server.lastAttempt()];
    // From many networks, each code guessed wrong five times over: none names her attempt.
    for (let i = 0; i < 30; i++) {
      // No attempt (a game from before them), or one made up.
      const attempt = i % 2 ? { attempt: `made-up-attempt-${i}`.padEnd(22, 'z') } : {};
      const guessed = await json(await server.call('POST', '/v1/auth/email/verify', { body: { address: 'target@example.com', code: wrong(code), ...attempt }, ip: `198.51.110.${i}` }));
      expect(guessed.error).toBe('no_code');
    }
    expect((await check(server, 'target@example.com', code, '203.0.113.7', attempt)).status).toBe(200);
  });

  it("spends a try as the code is read: its fifth wrong try is its last, whatever comes after", async () => {
    const server = testServer();
    await ask(server, 'five@example.com');
    const code = server.lastCode();
    const answers = await Promise.all(Array.from({ length: 12 }, (_, i) => check(server, 'five@example.com', wrong(code), `198.51.111.${i}`)));
    const errors = await Promise.all(answers.map(async (a) => (await json(a)).error));
    expect(errors.filter((e) => e === 'wrong_code')).toHaveLength(LIMITS.triesPerCode);
    expect(errors.filter((e) => e === 'no_code')).toHaveLength(12 - LIMITS.triesPerCode);
    // The right code now finds none waiting: ask for a new one.
    expect((await json(await check(server, 'five@example.com', code))).error).toBe('no_code');
  });

  it("counts an IPv6 /48's checks together, with room for a carrier's many players", async () => {
    const server = testServer();
    await ask(server, 'wide@example.com');
    const code = server.lastCode();
    for (let i = 0; i < LIMITS.checksPerNetwork48Hour; i++) {
      // Each its own /64 in one /48, guessing an address with no code.
      const answer = await check(server, 'nobody@example.com', code, `2001:db8:7:${(i + 1).toString(16)}::1`);
      expect(answer.status, `check ${i}`).toBe(401);
    }
    expect((await check(server, 'wide@example.com', code, '2001:db8:7:ffff::1')).status).toBe(429);
    // Another /48 isn't held up.
    expect((await check(server, 'wide@example.com', code, '2001:db8:8:1::1')).status).toBe(200);
  });
});

describe('the hourly cron (HOR-7484)', () => {
  it('runs each step on its own: one that throws skips none after it', async () => {
    const server = testServer({ BAN_WAVES: 'auto' });
    const { body } = await signIn(server, 'wave@example.com');
    server.db.prepare("INSERT INTO ban_waves (account, mode, wave, why, marked, applied) VALUES (?, 'softcore', '2026-11-01', 'the test', 0, NULL)").run(body.account.id);
    // The sweep's batch fails this hour.
    const batch = server.env.DB.batch.bind(server.env.DB);
    server.env.DB.batch = (async () => {
      throw new Error('D1 is down');
    }) as typeof server.env.DB.batch;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    await hourly(server.env, server.now);
    server.env.DB.batch = batch;
    expect(errors.mock.calls.some(([line]) => String(line).includes('[hourly] sweep'))).toBe(true);
    errors.mockRestore();
    // The wave after it applied all the same.
    expect(server.db.prepare('SELECT state FROM accounts').get()).toEqual({ state: 'banned' });
  });

  // HOR-8468: at :18 every hour D1 refused the players' calls, and nothing in the logs said which step held it.
  it('logs each step with its time, a failed one marked, and the replays sweep each of its parts', async () => {
    const server = testServer({ REPLAYS: fakeQueue() as unknown as Queue<unknown> });
    const batch = server.env.DB.batch.bind(server.env.DB);
    // The sweep's batch fails, the hour's first; the players' step's later goes through.
    let down = true;
    server.env.DB.batch = (async (statements: D1PreparedStatement[]) => {
      if (!down) return batch(statements);
      down = false;
      throw new Error('D1 is down');
    }) as typeof server.env.DB.batch;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    await hourly(server.env, server.now);
    server.env.DB.batch = batch;
    const lines = logs.mock.calls.flatMap(([line]) => {
      try {
        return [JSON.parse(String(line)) as Record<string, unknown>];
      } catch {
        return [];
      }
    });
    logs.mockRestore();
    errors.mockRestore();
    const steps = lines.filter((line) => 'hourly' in line);
    expect(steps.map((line) => line.hourly)).toEqual(['sweep', 'replays', 'checking', 'refused', 'logs', 'moderation', 'players']);
    for (const line of steps) expect(line.ms).toEqual(expect.any(Number));
    expect(steps.filter((line) => line.failed).map((line) => line.hourly)).toEqual(['sweep']);
    const part = expect.any(Number);
    // Each look's longest statement and how many it sent (HOR-8778: on our own box each holds shard 0 till it's done).
    const replays = lines.find((line) => line.sweep === 'replays');
    expect(replays).toEqual({
      sweep: 'replays',
      resent: 0,
      placed: 0,
      ms: { shelve: part, headline: part, placing: part, asks: part, pull: part },
      slowest: { headline: part, placing: part },
      statements: { headline: part, placing: part },
    });
    expect((replays?.statements as { placing: number }).placing).toBeGreaterThan(0);
  });
});
