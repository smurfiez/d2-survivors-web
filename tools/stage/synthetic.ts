/**
 * The stage's synthetic players (HOR-7871): accounts signed in with the smoke key, as the load test's (tools/online-load.ts),
 * playing runs as the game sends them (a ticket, batches of still turns with a little gold and experience, an end), but
 * WITHOUT the load test's X-D2S-Load: each end asks for its replay as a player's does, and a Hardcore end places her on
 * her class's ladder (a few accounts, every one in its top), so it's a placing run with its chain. Their replays play on
 * the stand-in simulation (run.ts standInBuild), on the real box. Each run's first batch names the build its page
 * played (its act header's build label), so a heavy player's history spans builds as a player's did.
 */
import { diffSave } from '../../src/game/online/runPatch.ts';
import { saveHash } from '../../online/src/saveHash.ts';
import { call } from './run.ts';

/** The made-up game data the smoke plays; the stage puts a stand-in pack for it. */
export const SYNTHETIC_DATA = '0123abcd';

type Save = Record<string, any>;

/** `ticks` still ticks as the input log writes them (inputLog.ts TurnWriter), base64. */
function stillTurns(ticks: number) {
  const bytes: number[] = [];
  for (let left = ticks; left > 0; left -= 128) bytes.push(0x80 | (Math.min(128, left) - 1));
  return Buffer.from(bytes).toString('base64');
}

/** The tags a stage's synthetic players carry, each a range of the load test's addresses. */
const TAGS = ['Gap', 'Heavy', 'Fresh', 'Load', 'Hist', 'Bot'];

/** A display name of letters alone (D2's rule). */
function nameOf(tag: string, n: number) {
  let s = '';
  for (let k = n + 26 * 26; k > 0; k = Math.floor(k / 26)) s = String.fromCharCode(97 + (k % 26)) + s;
  return `${tag}${s}`.slice(0, 15);
}

export interface Ended {
  run: string;
  mode: 'softcore' | 'hardcore';
  /** The stage's clock at its end. */
  at: number;
  status: number;
}

export class Synthetic {
  id = '';
  token = '';
  private save: Record<string, Save> = {};
  private version: Record<string, number> = {};
  private hash: Record<string, string> = {};
  readonly base: string;
  readonly smokeKey: string;
  readonly n: number;
  readonly tag: string;
  /** The stage's clock this player's calls carry (ms), moved on by each call. */
  now: number;
  constructor(base: string, smokeKey: string, n: number, tag: string, now: number) {
    this.base = base;
    this.smokeKey = smokeKey;
    this.n = n;
    this.tag = tag;
    this.now = now;
  }

  private call(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    return call(this.base, method, path, { headers: { 'x-d2s-now': String(this.now), ...(this.token && { authorization: `Bearer ${this.token}` }), ...extra }, ...(body !== undefined && { body }) });
  }

  /** Signed in through the smoke key as `smoke+<tag><n>@`, with a name. */
  async signIn() {
    // The load test's addresses (emailCode.ts smokeAddress: smoke+load<n>@), each tag a range of its own.
    const address = `smoke+load${870_000 + TAGS.indexOf(this.tag) * 1000 + this.n}@d2survivors.example`;
    const asked = await this.call('POST', '/v1/auth/email/code', { address, turnstile: 'smoke' }, { 'x-d2s-smoke': this.smokeKey });
    if (asked.status !== 202) throw new Error(`no code for ${address}: ${asked.status} ${JSON.stringify(asked.body).slice(0, 200)}`);
    const signed = await this.call('POST', '/v1/auth/email/verify', { address, code: asked.body.code, attempt: asked.body.attempt, session: 'bearer', name: nameOf(this.tag, this.n) }, { 'x-d2s-smoke': this.smokeKey });
    if (signed.status !== 200) throw new Error(`no session for ${address}: ${signed.status} ${JSON.stringify(signed.body).slice(0, 200)}`);
    this.id = signed.body.account.id;
    this.token = signed.body.session.token;
    return this;
  }

  private async load(mode: string) {
    const loaded = await this.call('GET', `/v1/save/${mode}`);
    if (loaded.status !== 200) throw new Error(`load ${mode}: ${loaded.status} ${JSON.stringify(loaded.body).slice(0, 200)}`);
    this.take(mode, loaded.body);
  }

  private take(mode: string, body: { version?: number; save?: Save; hash?: string }) {
    if (body.save) this.save[mode] = body.save;
    if (typeof body.version === 'number') this.version[mode] = body.version;
    if (typeof body.hash === 'string') this.hash[mode] = body.hash;
  }

  /**
   * One run of `seconds` (two batches, the last ending it with Save and Exit), its page's build label naming `commit`:
   * its end, at the stage's clock. The clock moves on with it.
   */
  async run(mode: 'softcore' | 'hardcore', { cls = 'barbarian', seconds = 60, commit = 'feedfacecafe' }: { cls?: string; seconds?: number; commit?: string } = {}): Promise<Ended> {
    if (!this.save[mode]) await this.load(mode);
    const ask = { cls, kind: 'run', difficulty: 'normal', tier: null, data: SYNTHETIC_DATA, key: Math.random().toString(36).slice(2, 14).padEnd(8, '0') };
    const smoke = { 'x-d2s-smoke': this.smokeKey };
    let started = await this.call('POST', `/v1/run/${mode}/start`, { ...ask, version: this.version[mode], hash: this.hash[mode] }, smoke);
    if (started.status === 409 && started.body.error === 'differs') {
      this.take(mode, started.body);
      started = await this.call('POST', `/v1/run/${mode}/start`, { ...ask, version: this.version[mode], hash: this.hash[mode] }, smoke);
    }
    if (started.status !== 200) throw new Error(`run start (${mode}): ${started.status} ${JSON.stringify(started.body).slice(0, 300)}`);
    const t = started.body;
    let chain = t.chain as string;
    let ticks = 0;
    const batches = 2;
    let last: { status: number; body: Record<string, any> } = { status: 0, body: {} };
    for (let n = 1; n <= batches; n++) {
      this.now += (seconds * 1000) / batches;
      const to = Math.floor((seconds * 30 * n) / batches) - 15;
      const count = to - ticks;
      const after = structuredClone(this.save[mode]);
      after.heroes ??= {};
      after.heroes[cls] ??= {};
      after.heroes[cls].run ??= { version: 1, cls, difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
      after.heroes[cls].run.run.xp += Math.round(seconds);
      after.gold = (after.gold ?? 0) + 5;
      const ending = n === batches;
      const body = {
        run: t.run,
        n,
        prev: chain,
        ticks: to,
        count,
        act: 1,
        turns: stillTurns(count),
        log: n === 1 ? JSON.stringify({ header: { build: `dev ·${commit.slice(0, 9)}`, act: 1 } }) : null,
        sum: 0x1234,
        paused: 0,
        loading: 0,
        events: [],
        patch: { base: this.hash[mode], ops: diffSave(this.save[mode], after) },
        hash: await saveHash(after),
        ...(ending && { end: 'quit' }),
      };
      last = await this.call('POST', `/v1/run/${mode}/batch`, body, smoke);
      if (last.status !== 200) throw new Error(`batch ${n} (${mode}): ${last.status} ${JSON.stringify(last.body).slice(0, 300)}`);
      ticks = to;
      chain = last.body.chain ?? chain;
      this.save[mode] = last.body.save ?? after;
      this.hash[mode] = last.body.hash ?? body.hash;
      if (typeof last.body.version === 'number') this.version[mode] = last.body.version;
      if (last.body.ended) break;
    }
    // The run's end adopts the server's save as the game's copy (run.ts finished), as a page does.
    await this.load(mode);
    return { run: t.run, mode, at: this.now, status: last.status };
  }

  /** A run's proof, whole (the smoke key). */
  async proof(mode: string, run: string) {
    return (await this.call('GET', `/v1/run/${mode}/${run}`, undefined, { 'x-d2s-smoke': this.smokeKey })).body;
  }
}
