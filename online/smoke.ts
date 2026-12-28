// The online server's smoke (HOR-7087, HOR-7088, HOR-7089), against staging by default: health, Google's and Discord's
// starts (HOR-7092: each sends the browser on to its provider), then the website's way
// in (a code, the cookie, me, a place online: the cap's door, HOR-7092), the online save (Softcore's and Hardcore's made, gold for the smoke, Charsi's stock
// rolled, a ware bought, it moved to the stash, a Rogue's helm or armor put on him and taken off (HOR-7594), wings and
// glow claimed for a made-up save), online runs (a Softcore run
// to a boss's fall and its win, a sped-up one ended, a Hardcore one to a boss's fall left by a reload and its tail), the
// boards (HOR-7091: read by anyone; a Terror tier's win with its record, being checked, then its replay's verdict and
// shadow hiding; with the admin key, a run hidden and shown again and the account banned and given back, each in the
// log), sign-out, and the desktop app's way (a code, a bearer token, me, delete my account), each step checked.
// On staging the codes go to its smoke address, which the server answers rather than emails, with the smoke key
// (ONLINE_STAGING_SMOKE_KEY, from the environment or .env.deploy), as the server's /health names its environment.
//   node online/smoke.ts                                   staging, every step
//   node online/smoke.ts --base http://127.0.0.1:8787 --dev-log <file>
//                                                          wrangler dev, its codes read from the email it logs
//   node online/smoke.ts --send-to hello@d2survivors.example   one real email; with a terminal, asks for its code,
//                                                          signs in and deletes the account
//   node online/smoke.ts --silence                         also waits out a run's silence (about 80 s)
// With the admin key (staging's from .env.deploy, wrangler dev's ADMIN_KEY from online/.dev.vars), two drills too
// (HOR-7538): the shut switch thrown with a line in English and Korean, a run under way finishing and nothing new
// starting, then open again; and every alert forced by its dial at 0, seen to fire, and its dial put back. Online play
// shut already (an online update holding it, deploy/beta.sh, HOR-7716) leaves the shut drill out; the rest plays past
// the update's shut with the smoke key (X-D2S-Past-Shut).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { diffSave } from '../src/game/online/runPatch.ts';
import { saveHash } from './src/saveHash.ts';
import { testRecord } from './test/record.ts';

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const BASE = (option('--base') ?? 'https://api-staging.d2survivors.example').replace(/\/$/, '');
const SEND_TO = option('--send-to');
const BUILD = 'dev';

/** A line of .env.deploy, from this checkout or the main one (a worktree has none of its own). */
function deployValue(name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const here = join(import.meta.dirname, '..');
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim();
  for (const dir of [here, join(common, '..')]) {
    const file = join(dir, '.env.deploy');
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
    if (line) return line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  }
  return undefined;
}

/** A line of online/.dev.vars, wrangler dev's secrets (git-ignored), for the drills' admin key there. */
function devVar(name: string): string | undefined {
  const file = join(import.meta.dirname, '.dev.vars');
  if (!existsSync(file)) return undefined;
  const line = readFileSync(file, 'utf8').split('\n').find((text) => text.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, '') : undefined;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

let failed = false;
function check(what: string, ok: boolean, detail: unknown = '') {
  console.log(`${ok ? '✓' : '✗'} ${what}${ok || detail === '' ? '' : `: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
  if (!ok) failed = true;
  return ok;
}

/**
 * Staging's smoke key on every call as X-D2S-Past-Shut (HOR-7716): while an online update holds online play shut
 * (deploy/beta.sh), the server lets the smoke past it, so the update is checked before players are let back in. It
 * passes nothing at any other time (the shut drill below, the owner's shut).
 */
let pastShut: Record<string, string> = {};

async function call(method: string, path: string, options: { body?: unknown; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = { 'x-d2s-build': BUILD, ...pastShut, ...options.headers };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  const text = await response.text();
  let body: Record<string, any> = {};
  try {
    body = JSON.parse(text);
  } catch {
    body = { text: text.slice(0, 200) };
  }
  return { status: response.status, body, cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] };
}

async function main() {
  const health = await call('GET', '/health');
  if (!check(`health at ${BASE}`, health.status === 200 && health.body.ok === true, health)) return;
  if (health.body.turnstileSiteKey) {
    const page = await fetch(`${BASE}/turnstile`);
    const html = await page.text();
    check("the desktop app's Turnstile page", page.status === 200 && html.includes(health.body.turnstileSiteKey) && html.includes('challenges.cloudflare.com'), page.status);
  }
  // Staging: the smoke key's environment.
  const staging = health.body.environment === 'staging';
  const keys = `ONLINE_${String(health.body.environment).toUpperCase()}_`;
  const smokeKey = staging ? deployValue(`${keys}SMOKE_KEY`) : '';
  if (staging && !smokeKey) return check(`the smoke key, ${keys}SMOKE_KEY`, false, 'not in the environment or .env.deploy');
  const smoke: Record<string, string> = smokeKey ? { 'x-d2s-smoke': smokeKey } : {};
  if (smokeKey) pastShut = { 'x-d2s-past-shut': smokeKey };
  await providerStarts(smoke);
  // The boards, as anyone reads them (HOR-7091): no session, no build.
  const tiers = await call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } });
  check('the boards: the tiers, read by anyone', tiers.status === 200 && Number.isInteger(tiers.body.highest) && Array.isArray(tiers.body.tiers), tiers);
  const first = await call('GET', `/v1/lb/boards/tier-${Math.max(1, tiers.body.highest ?? 1)}`, { headers: { 'x-d2s-build': '' } });
  check("the boards: a tier's board, its runs being checked apart", first.status === 200 && Array.isArray(first.body.rows) && Array.isArray(first.body.checking), first);
  const ladder = await call('GET', '/v1/lb/hc/ladder', { headers: { 'x-d2s-build': '' } });
  check("the boards: Hardcore's ladder", ladder.status === 200 && Array.isArray(ladder.body.rows), ladder);
  const nowhere = await call('GET', '/v1/lb/runs/rAAAAAAAAAAAAAAAA');
  check('the boards: a run that isn\'t there', nowhere.status === 404, nowhere);
  const adminKey = staging ? deployValue(`${keys}ADMIN_KEY`) : health.body.environment === 'dev' ? devVar('ADMIN_KEY') : '';
  const admin = adminKey ? { authorization: `Bearer ${adminKey}` } : null;
  if (admin) {
    const log = await call('GET', '/v1/admin/log?limit=5', { headers: admin });
    check('moderation: the log, with the admin key', log.status === 200 && Array.isArray(log.body.log), log.status);
    // The beta's invite codes (HOR-7814): listed, nothing made; on where INVITES is "on" (staging), said either way.
    const invites = await call('GET', '/v1/admin/invites', { headers: admin });
    check(`invites: the list (the gate ${invites.body.on ? 'on' : 'off'}; the smoke's accounts admitted by its key)`, invites.status === 200 && typeof invites.body.on === 'boolean' && Array.isArray(invites.body.invites), invites.status);
  }
  const shut = await call('GET', '/v1/admin/log', { headers: { authorization: 'Bearer not-the-key-not-the-key-not-the-key' } });
  check('moderation: no such call without the key', shut.status === 404, shut);
  // The website's origin, as the browser sends it: wrangler dev allows only the dev server's.
  const origin = { origin: health.body.environment === 'dev' ? 'http://localhost:5173' : 'https://d2survivors.example' };

  if (SEND_TO) {
    const asked = await call('POST', '/v1/auth/email/code', { body: { address: SEND_TO }, headers: smoke });
    if (!check(`a real code emailed to ${SEND_TO}`, asked.status === 202 && asked.body.sent === true, asked)) return;
    if (!process.stdin.isTTY) return console.log('  No terminal to type the code in: no account was made.');
    const reader = createInterface({ input: process.stdin, output: process.stdout });
    const code = (await reader.question('  The code from the email: ')).trim();
    reader.close();
    const signed = await call('POST', '/v1/auth/email/verify', { body: { address: SEND_TO, code, attempt: asked.body.attempt, session: 'bearer' } });
    if (!check('signed in with it', signed.status === 200, signed)) return;
    const gone = await call('DELETE', '/v1/me', { headers: { authorization: `Bearer ${signed.body.session.token}` } });
    check('its account deleted', gone.status === 200, gone);
    return;
  }

  const address = staging ? 'smoke@d2survivors.example' : `smoke-${Date.now()}@example.com`;
  /** The attempt the last code request was answered (HOR-7484): sent back with the code. */
  let attempt = '';
  /** A code for the smoke address: answered by staging, or read from wrangler dev's log of the email. */
  const askCode = async () => {
    const asked = await call('POST', '/v1/auth/email/code', { body: { address, turnstile: 'XXXX.DUMMY.TOKEN.XXXX' }, headers: smoke });
    if (!check('code asked for', asked.status === 202, asked)) return '';
    attempt = (asked.body.attempt as string | undefined) ?? '';
    if (asked.body.code) return asked.body.code as string;
    const log = option('--dev-log');
    await new Promise((resolve) => setTimeout(resolve, 500));
    const found = log && [...readFileSync(log, 'utf8').matchAll(/Your D2 Survivors code: (\d{6})/g)].at(-1)?.[1];
    check("its code, from wrangler dev's log (--dev-log)", !!found);
    return found || '';
  };

  // The website's way: the cookie.
  let code = await askCode();
  if (!code) return;
  let web = await call('POST', '/v1/auth/email/verify', { body: { address, code, attempt, name: 'Smoke' } });
  if (!check('signed in, with the cookie', web.status === 200 && web.cookie.startsWith('__Host-d2s-session=') && !web.body.session?.token, web)) return;
  let me = await call('GET', '/v1/me', { headers: { cookie: web.cookie } });
  // A leftover account of the smoke address, with saves (a smoke that stopped short, a soak's round on staging, which
  // signs in as it too): deleted, and signed in again to a fresh one, one code more, so nothing it held fails a step
  // below (HOR-7457: a soak's round left an Amazon and a locked Hardcore hero in it).
  const modes = me.body.modes as Record<string, { save?: { empty?: boolean } }> | undefined;
  if (me.status === 200 && Object.values(modes ?? {}).some((m) => m.save?.empty === false)) {
    console.log('  (the smoke address had an account with saves left in it: deleted, and signed in again to a fresh one)');
    const gone = await call('DELETE', '/v1/me', { headers: { cookie: web.cookie, ...origin } });
    if (!check('the leftover account deleted', gone.status === 200 && gone.body.deleted === true, gone)) return;
    code = await askCode();
    if (!code) return;
    web = await call('POST', '/v1/auth/email/verify', { body: { address, code, attempt, name: 'Smoke' } });
    if (!check('signed in again, with the cookie', web.status === 200 && web.cookie.startsWith('__Host-d2s-session='), web)) return;
    me = await call('GET', '/v1/me', { headers: { cookie: web.cookie } });
  }
  const id = web.body.account.id as string;
  check(
    'me, by the cookie: the account and its two modes, empty',
    me.status === 200 && me.body.account?.id === id && me.body.modes?.softcore?.save?.empty === true && me.body.modes?.hardcore?.save?.empty === true,
    me,
  );
  const door = await call('POST', '/v1/place', { headers: { cookie: web.cookie, ...origin } });
  check("the door lets the smoke in: a place online (the cap's, HOR-7092)", door.status === 200 && door.body.in === true, door);
  await onlineSave({ cookie: web.cookie, ...origin }, smoke);
  await onlineRuns({ cookie: web.cookie, ...origin }, smoke);
  await shutDrill({ cookie: web.cookie, ...origin }, smoke, admin);
  await onlineBoards({ cookie: web.cookie, ...origin }, smoke, admin, id);
  await alertsDrill(admin);
  const foreign = await call('POST', '/v1/auth/sign-out', { headers: { cookie: web.cookie, origin: 'https://evil.example' } });
  check("another site can't sign the cookie out", foreign.status === 403, foreign);
  const out = await call('POST', '/v1/auth/sign-out', { headers: { cookie: web.cookie, ...origin } });
  check('signed out', out.status === 200, out);
  const after = await call('GET', '/v1/me', { headers: { cookie: web.cookie } });
  check('me refused after signing out', after.status === 401, after);

  // The desktop app's way: a bearer token, then delete my account.
  code = await askCode();
  if (!code) return;
  const desk = await call('POST', '/v1/auth/email/verify', { body: { address, code, attempt, session: 'bearer' } });
  const token = desk.body.session?.token as string | undefined;
  if (!check('signed in again, with a bearer token, to the same account', desk.status === 200 && !!token && desk.body.account?.id === id, desk)) return;
  const bearer = { authorization: `Bearer ${token}` };
  const meToo = await call('GET', '/v1/me', { headers: bearer });
  check('me, by the bearer token', meToo.status === 200 && meToo.body.account?.id === id, meToo);
  const gone = await call('DELETE', '/v1/me', { headers: bearer });
  check('account deleted', gone.status === 200 && gone.body.deleted === true, gone);
  const none = await call('GET', '/v1/me', { headers: bearer });
  check('me refused once deleted', none.status === 401, none);
  const unbuilt = await call('GET', '/v1/me', { headers: { 'x-d2s-build': '' } });
  check("a call without the game's build refused", unbuilt.status === 400 && unbuilt.body.error === 'build_missing', unbuilt);
}

/**
 * The online save through the API (HOR-7088): both modes' saves made empty, as a new hero's; on staging, the smoke's
 * gold, then Charsi's window rolled for a Sorceress, her cheapest ware bought and moved to a shared stash tab, a Rogue
 * hired and a helm or body armor put on him and taken off (HOR-7594), each answered with the server's seeds; and
 * Tyrael's wings claimed for a made-up save.
 */
/**
 * Google's and Discord's starts (HOR-7092): each sends the browser on to its provider with PKCE, a state, the scopes
 * asked for and this host's callback, and marks the browser. No sign-in is finished: that needs a person at the provider.
 */
async function providerStarts(smoke: Record<string, string>) {
  const expected = {
    google: { at: 'https://accounts.google.com/o/oauth2/v2/auth', scope: 'openid email' },
    discord: { at: 'https://discord.com/oauth2/authorize', scope: 'identify email' },
  };
  for (const [provider, want] of Object.entries(expected)) {
    const query = new URLSearchParams({ to: 'http://localhost:5173/', app: 'A'.repeat(43) });
    const response = await fetch(`${BASE}/auth/${provider}/start?${query}`, { redirect: 'manual', headers: smoke });
    const location = response.headers.get('location') ?? '';
    if (response.status === 404) {
      check(`${provider}'s sign-in: its app's keys are on the server`, false, "the start answered 404: its keys go in the server's env file on the box (deploy/selfhost.md)");
      continue;
    }
    let url: URL | null = null;
    try {
      url = new URL(location);
    } catch {
      // Checked below.
    }
    const p = url?.searchParams;
    const ok =
      response.status === 302 &&
      !!url &&
      `${url.origin}${url.pathname}` === want.at &&
      p!.get('redirect_uri') === `${BASE}/auth/${provider}/callback` &&
      p!.get('scope') === want.scope &&
      p!.get('response_type') === 'code' &&
      p!.get('code_challenge_method') === 'S256' &&
      /^[\w-]{43}$/.test(p!.get('code_challenge') ?? '') &&
      /^[\w-]{43}$/.test(p!.get('state') ?? '') &&
      !!p!.get('client_id') &&
      (response.headers.get('set-cookie') ?? '').startsWith('__Host-d2s-signin=');
    check(`${provider}'s start: on to ${new URL(want.at).host} with PKCE, a state and this host's callback`, ok, { status: response.status, location: location.slice(0, 200) });
  }
}

async function onlineSave(auth: Record<string, string>, smoke: Record<string, string>) {
  const load = (mode: string) => call('GET', `/v1/save/${mode}`, { headers: auth });
  const named = await call('POST', '/v1/me/name', { headers: auth, body: { name: 'Smoke-Two' } });
  check('a name picked, by D2\'s rule', named.status === 200 && named.body.account?.name === 'Smoke-Two', named);
  const soft = await load('softcore');
  const hard = await load('hardcore');
  check('a hero made: the Softcore and Hardcore saves, empty', soft.status === 200 && soft.body.version === 0 && soft.body.save?.gold === 0 && hard.body.save?.mode === 'hc', [soft, hard]);
  let version = soft.body.version as number;
  const act = async (what: string, actions: unknown[]) => {
    const answer = await call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version, actions } });
    const ok = answer.status === 200 && !answer.body.refused && answer.body.applied?.length === actions.length && typeof answer.body.hash === 'string';
    check(what, ok, answer);
    version = answer.body.version ?? version;
    return ok;
  };
  if (!(await act("Charsi's window rolled for a Sorceress, by the server's seed", [{ kind: 'shopShown', cls: 'sorceress', stock: true, imbue: true, gamble: true, akara: false }]))) return;
  const stock = ((await load('softcore')).body.save?.stockByClass?.sorceress ?? []) as { id: string }[];
  if (!check('her stock', stock.length > 0, stock)) return;
  if (!smoke['x-d2s-smoke']) return console.log("  (no smoke key: wrangler dev has no smoke gold, so nothing's bought)");
  const gold = await call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...auth, ...smoke }, body: { gold: 100_000 } });
  check("the smoke's gold", gold.status === 200, gold);
  version = gold.body.version as number;
  const ware = stock[0].id;
  if (!(await act("a ware bought at Charsi's", [{ kind: 'buyStock', cls: 'sorceress', item: ware }]))) return;
  const bought = (await load('softcore')).body.save;
  check('it is in her inventory, the gold paid', bought?.inventoryByClass?.sorceress?.some((item: { id: string }) => item.id === ware) && bought.gold < 100_000, bought?.gold);
  if (!(await act('it moved to the stash', [{ kind: 'toStash', cls: 'sorceress', item: ware, page: 'shared1' }]))) return;
  const stashed = (await load('softcore')).body.save;
  check('it lies in the shared tab, nowhere else', stashed?.stashTabs?.shared1?.some((item: { id: string }) => item.id === ware) && !stashed.inventoryByClass?.sorceress?.length, stashed?.stashTabs);
  if (!(await mercGear(act, load, stock, ware))) return;
  const stale = await call('POST', '/v1/save/softcore/actions', { headers: auth, body: { base: version - 1, actions: [{ kind: 'sell', cls: 'sorceress', item: ware }] } });
  check('a copy that fell behind (another tab) is refused and handed the save', stale.status === 200 && stale.body.refused?.error === 'stale' && !!stale.body.save, stale);
  const claim = await call('POST', '/v1/claim', { headers: auth, body: { saves: [{ mode: 'softcore', born: 1, heroes: [`smoke${Date.now()}`], wings: true, glow: ['sorceress'], edited: false }] } });
  check("Tyrael's wings and the glow claimed for a clean save", claim.status === 200 && claim.body.granted?.length === 1, claim);
  const winged = (await load('softcore')).body.save;
  check('they are in the save', winged?.light?.wings === true && winged?.heroes?.sorceress?.glow === true, winged?.light);
}

/**
 * The helm or body armor of her stock the hireling's doll is tried with: never `bought`, the ware the smoke already
 * bought and stashed (HOR-7849: 13 Nov's run 6 picked stock[0], Ring Mail, bought already; its buy answered "gone" and
 * the smoke failed with players held).
 */
export function mercArmor<T extends { id: string; type?: string }>(stock: T[], bought: string): T | undefined {
  return stock.find((item) => (item.type === 'head' || item.type === 'body') && item.id !== bought);
}

/**
 * A hireling's gear (HOR-7594): a Rogue hired, a helm or body armor from her stock bought (every hireling wears those),
 * put on him and taken off again, each through his doll on the server (its hirelings' table, tables.ts). Whether it went.
 */
async function mercGear(act: (what: string, actions: unknown[]) => Promise<boolean>, load: (mode: string) => Promise<{ body: any }>, stock: { id: string; type?: string }[], bought: string): Promise<boolean> {
  const armor = mercArmor(stock, bought);
  if (!armor) {
    console.log("  (no helm or body armor in her stock this time: the hireling's doll isn't tried)");
    return true;
  }
  const slot = armor.type as 'head' | 'body';
  if (!(await act("a Rogue hired at Kashya's", [{ kind: 'hire', cls: 'sorceress', type: 'rogue', name: 0 }]))) return false;
  if (!(await act('a helm or body armor bought for him', [{ kind: 'buyStock', cls: 'sorceress', item: armor.id }]))) return false;
  if (!(await act('it put on him, through his doll on the server', [{ kind: 'equip', cls: 'sorceress', owner: 'rogue', item: armor.id, stash: false }]))) return false;
  const worn = (await load('softcore')).body.save;
  if (!check('he wears it, out of her bag', worn?.mercs?.sorceress?.hired?.rogue?.worn?.[slot]?.id === armor.id && !worn.inventoryByClass?.sorceress?.some((item: { id: string }) => item.id === armor.id), worn?.mercs)) return false;
  if (!(await act('it taken off him again', [{ kind: 'unequip', cls: 'sorceress', owner: 'rogue', slot }]))) return false;
  const off = (await load('softcore')).body.save;
  return check('it is back in her bag, nothing on him', !off?.mercs?.sorceress?.hired?.rogue?.worn?.[slot] && off?.inventoryByClass?.sorceress?.some((item: { id: string }) => item.id === armor.id), off?.mercs);
}

/** `ticks` still ticks as the input log writes them (inputLog.ts TurnWriter: a byte for up to 128 idle ticks), in base64. */
function stillTurns(ticks: number) {
  const bytes: number[] = [];
  for (let left = ticks; left > 0; left -= 128) bytes.push(0x80 | (Math.min(128, left) - 1));
  return Buffer.from(bytes).toString('base64');
}

/**
 * Online runs through the API (HOR-7089), as the game plays them: a Softcore run's ticket, two batches of turns and the
 * hero's gains, a boss's fall, the next act's seed and the win; a run sped up past real time, ended; a Hardcore run a
 * reload leaves past a boss's fall, ended by the next page, its tail sent and its hero locked. With --silence, a run left silent ends by
 * the server's alarm.
 */
async function onlineRuns(auth: Record<string, string>, smoke: Record<string, string>) {
  const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
  for (const mode of ['softcore', 'hardcore']) {
    const state = await call('GET', `/v1/run/${mode}`, { headers: auth });
    check(`${mode}: no run open, no hero locked`, state.status === 200 && state.body.open === null && state.body.locked?.length === 0, state);
  }
  /** A run's ticket, from the server's save as it stands. */
  const ticket = async (mode: string, what: string) => {
    const loaded = (await call('GET', `/v1/save/${mode}`, { headers: auth })).body;
    // The smoke key: its made-up game data has no sim pack, which refuses any other's ticket (HOR-7464).
    const answer = await call('POST', `/v1/run/${mode}/start`, { headers: { ...auth, ...smoke }, body: { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: '0123abcd', version: loaded.version, hash: loaded.hash } });
    const t = answer.body;
    const ok = answer.status === 200 && /^r[A-Za-z0-9]{16}$/.test(t.run) && t.mode === mode && Number.isInteger(t.seed) && Number.isInteger(t.act?.seed) && t.build === BUILD && t.data === '0123abcd';
    check(`${what}: its ticket (a run id, its seed and its first act's, the server's time, build, data hash, mode)`, ok, answer);
    return ok ? { t, save: loaded.save as Record<string, any>, n: 0, chain: t.chain as string, ticks: 0, act: 1 } : null;
  };
  type Run = NonNullable<Awaited<ReturnType<typeof ticket>>>;
  /** A batch of `ticks` still ticks and `change` to the save, as the game sends one. */
  const batch = async (mode: string, run: Run, ticks: number, change: (save: Record<string, any>) => void, extra: Record<string, unknown> = {}) => {
    const after = structuredClone(run.save);
    change(after);
    const body = {
      run: run.t.run,
      n: run.n + 1,
      prev: run.chain,
      ticks: run.ticks + ticks,
      count: ticks,
      act: run.act,
      turns: stillTurns(ticks),
      log: null,
      sum: 0x1234,
      paused: 0,
      loading: 0,
      events: [],
      patch: { base: await saveHash(run.save), ops: diffSave(run.save, after) },
      hash: await saveHash(after),
      ...extra,
    };
    const answer = await call('POST', `/v1/run/${mode}/batch`, { headers: auth, body });
    if (answer.status === 200) {
      Object.assign(run, { n: answer.body.n, chain: answer.body.chain, ticks: answer.body.ticks, save: answer.body.save ?? after });
      if (answer.body.next) run.act = answer.body.next.n;
    }
    return answer;
  };
  const gain = (xp: number, gold: number) => (save: Record<string, any>) => {
    save.heroes ??= {};
    save.heroes.sorceress ??= {};
    save.heroes.sorceress.run ??= { version: 1, cls: 'sorceress', difficulty: 'normal', act: 1, time: 0, run: { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null }, hero: { revives: 0 }, world: { kills: 0, belt: null } };
    save.heroes.sorceress.run.run.xp += xp;
    save.gold += gold;
  };

  // A Softcore run to a boss's fall: two batches, the boss at once, the next act's seed, the win.
  const soft = await ticket('softcore', 'Softcore');
  if (soft) {
    await sleep(2000);
    let answer = await batch('softcore', soft, 45, gain(120, 30));
    check('a batch: its turns and gains kept, the chain moved on', answer.status === 200 && answer.body.n === 1 && answer.body.ranked === true && answer.body.chain !== soft.t.chain, answer);
    await sleep(1500);
    answer = await batch('softcore', soft, 30, gain(200, 40), { events: [{ kind: 'boss', tick: soft.ticks + 30, data: { act: 1 } }], next: true });
    check("a boss's fall at once, and the next act's seed only then", answer.status === 200 && answer.body.next?.n === 2 && answer.body.next.seed !== soft.t.act.seed, answer);
    await sleep(1000);
    // A win is its act's last boss's (HOR-7484): his fall comes with it.
    answer = await batch('softcore', soft, 15, gain(50, 10), { events: [{ kind: 'boss', tick: soft.ticks + 15, data: { act: 2, last: true } }], end: 'won' });
    check('the win ends it, ranked, queued for its replay', answer.status === 200 && answer.body.ended?.reason === 'won' && answer.body.ended.ranked === true && answer.body.ended.replay === 'queued', answer);
    const saved = (await call('GET', '/v1/save/softcore', { headers: auth })).body.save;
    check("the hero keeps it all, and Charsi's wares are rolled anew", saved?.heroes?.sorceress?.run?.run?.xp === 370 && saved.stockByClass?.sorceress?.length > 0, saved?.heroes);
  }

  // A run sped up past real time: ended, unranked, the batch not kept.
  const fast = await ticket('softcore', 'A sped-up run');
  if (fast) {
    await sleep(1000);
    const answer = await batch('softcore', fast, 30 * 60, gain(10_000, 0));
    check('its game time ahead of real time ends it (speed), the batch not kept', answer.status === 409 && answer.body.error === 'run_over' && answer.body.ended?.reason === 'speed' && answer.body.ended.ranked === false && answer.body.save?.heroes?.sorceress?.run?.run?.xp === 370, answer);
  }

  // A Hardcore run a reload leaves: the next page ends it, sends its tail, and the hero waits locked for her replay.
  const hard = await ticket('hardcore', 'Hardcore');
  if (hard) {
    await sleep(1500);
    let answer = await batch('hardcore', hard, 30, gain(40, 5));
    check('a Hardcore batch', answer.status === 200, answer);
    await sleep(1000);
    answer = await batch('hardcore', hard, 30, gain(60, 5), { events: [{ kind: 'boss', tick: hard.ticks + 30, data: { act: 1 } }], next: true });
    check("a Hardcore boss's fall at once, and the next act's seed", answer.status === 200 && answer.body.next?.n === 2, answer);
    const tail = await call('POST', '/v1/run/hardcore/tail', { headers: auth, body: { run: hard.t.run, act: hard.act, from: hard.ticks, count: 20, turns: stillTurns(20), log: null } });
    check('the next page sends the tail the device kept: stored, the hero locked', tail.status === 200 && tail.body.stored === true && tail.body.locked === true && tail.body.replay === 'tail', tail);
    const state = await call('GET', '/v1/run/hardcore', { headers: auth });
    check('she is locked till the tail is replayed (phase 6)', state.body.open === null && state.body.locked?.[0]?.cls === 'sorceress', state);
    const loaded = (await call('GET', '/v1/save/hardcore', { headers: auth })).body;
    const locked = await call('POST', '/v1/run/hardcore/start', { headers: { ...auth, ...smoke }, body: { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: '0123abcd', version: loaded.version, hash: loaded.hash } });
    check('a locked hero starts no run', locked.status === 423 && locked.body.error === 'locked', locked);
    check('alive, with what the server confirmed', loaded.save?.heroes?.sorceress?.run?.run?.xp === 100, loaded.save?.heroes);
  }

  if (args.includes('--silence')) {
    const quiet = await ticket('softcore', 'A run left silent');
    if (quiet) {
      await batch('softcore', quiet, 15, gain(5, 1));
      console.log('  waiting 80 s for the silence…');
      await sleep(80_000);
      const answer = await batch('softcore', quiet, 15, gain(5, 1));
      check('silence past 60 s ended it, unranked', answer.status === 409 && answer.body.ended?.reason === 'silence' && answer.body.ended.ranked === false, answer);
    }
  }
}

/**
 * The shut switch's drill (HOR-7538; the owner's switch, deploy/online.md "Shutting online play"), with the admin key:
 * a Softcore run under way; online play shut with a line in English and Korean; a new run, the door and a name refused
 * 503 `closed` with that line (each isolate reads the switch within 30 s, so it asks until it's seen); the run under way
 * sends its batch and ends; the account and the boards answer; then open again, the line put back as it was, and the
 * door letting in. Online play shut already is the owner's: the drill leaves it shut, and says so.
 */
async function shutDrill(auth: Record<string, string>, smoke: Record<string, string>, admin: Record<string, string> | null) {
  if (!admin) return console.log('  (no admin key: the shut drill not tried)');
  const before = await call('GET', '/v1/admin/shut', { headers: admin });
  if (!check('the shut drill: the switch read', before.status === 200, before)) return;
  // Shut already (an online update holding it, HOR-7716, or the owner's): left as it is, and the drill not tried.
  if (before.body.shut !== false) return console.log(`  (online play shut already${before.body.update ? ' for an update' : " (the owner's)"}: the shut drill not tried, the switch left as it is)`);
  const mod = (path: string, body: Record<string, unknown>) => call('POST', `/v1/admin${path}`, { headers: admin, body: { actor: 'smoke', ...body } });
  // A run under way: its ticket and a batch.
  const loaded = (await call('GET', '/v1/save/softcore', { headers: auth })).body;
  const start = { cls: 'sorceress', kind: 'run', difficulty: 'normal', tier: null, data: '0123abcd' };
  const ticket = await call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...smoke }, body: { ...start, version: loaded.version, hash: loaded.hash } });
  if (!check('the shut drill: a run under way, its ticket', ticket.status === 200, ticket)) return;
  let { n, chain, ticks } = { n: 0, chain: ticket.body.chain as string, ticks: 0 };
  const save = loaded.save as Record<string, any>;
  const batch = async (count: number, extra: Record<string, unknown> = {}) => {
    const body = { run: ticket.body.run, n: n + 1, prev: chain, ticks: ticks + count, count, act: 1, turns: stillTurns(count), log: null, sum: 0x1234, paused: 0, loading: 0, events: [], patch: { base: await saveHash(save), ops: [] }, hash: await saveHash(save), ...extra };
    const answer = await call('POST', '/v1/run/softcore/batch', { headers: auth, body });
    if (answer.status === 200) [n, chain, ticks] = [answer.body.n, answer.body.chain, answer.body.ticks];
    return answer;
  };
  await sleep(1500);
  check('the shut drill: its first batch', (await batch(30)).status === 200);

  const line = { en: 'Smoke drill: online play is back in a minute.', ko: '스모크 점검: 온라인 플레이는 1분 뒤 돌아옵니다.' };
  const said = await mod('/shut-line', { line, reason: 'smoke: the shut drill' });
  const shut = await mod('/shut', { shut: true, reason: 'smoke: the shut drill' });
  check('shut, with a line in English and Korean', said.status === 200 && shut.status === 200 && shut.body.shut === true && shut.body.line?.ko === line.ko, [said, shut]);
  try {
    // Another isolate may read the switch up to 30 s late: asked until it says closed.
    let refused = await call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...smoke }, body: { ...start, version: loaded.version, hash: loaded.hash } });
    for (let i = 0; i < 14 && refused.status !== 503; i++) {
      await sleep(3000);
      refused = await call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...smoke }, body: { ...start, version: loaded.version, hash: loaded.hash } });
    }
    const said503 = (a: { status: number; body: Record<string, any> }) => a.status === 503 && a.body.error === 'closed' && a.body.line?.en === line.en && a.body.line?.ko === line.ko;
    check('shut: no new run starts (503 closed), with the line in both languages', said503(refused), refused);
    const door = await call('POST', '/v1/place', { headers: auth });
    check('shut: the door says so too, with the line', said503(door), door);
    const name = await call('POST', '/v1/me/name', { headers: auth, body: { name: 'Smoke-Three' } });
    check('shut: no name changes', said503(name), name);
    // The run under way plays on to its end: a batch, then the end.
    await sleep(1500);
    const going = await batch(30);
    check('shut: the run under way sends its batch', going.status === 200, going);
    await sleep(1000);
    const ended = await batch(15, { end: 'quit' });
    check('shut: and ends, nothing lost', ended.status === 200 && ended.body.ended?.reason === 'quit', ended);
    check('shut: the account and the boards still answer', (await call('GET', '/v1/me', { headers: auth })).status === 200 && (await call('GET', '/v1/lb/tiers', { headers: { 'x-d2s-build': '' } })).status === 200);
  } finally {
    // Open again whatever happened above, and the line as it was.
    const back = await mod('/shut-line', before.body.line ? { line: before.body.line, reason: 'smoke: the shut drill, put back' } : { line: null, reason: 'smoke: the shut drill, cleared' });
    const open = await mod('/shut', { shut: false, reason: 'smoke: the shut drill' });
    check('open again, the line as it was', back.status === 200 && open.status === 200 && open.body.shut === false && JSON.stringify(open.body.line) === JSON.stringify(before.body.line ?? null), [back, open]);
  }
  let door = await call('POST', '/v1/place', { headers: auth });
  for (let i = 0; i < 14 && door.status !== 200; i++) {
    await sleep(3000);
    door = await call('POST', '/v1/place', { headers: auth });
  }
  check('open: the door lets in again', door.status === 200 && door.body.in === true, door);
  const log = ((await call('GET', '/v1/admin/log?limit=10', { headers: admin })).body.log ?? []) as { action: string; actor: string }[];
  const drill = log.filter((l) => l.actor === 'smoke').map((l) => l.action);
  check('the drill in the moderation log', ['shut-line', 'shut', 'open'].every((a) => drill.includes(a)), drill);
}

/**
 * The alerts' drill (HOR-7538, deploy/online.md "Alerts"), with the admin key: each of the server's six alerts forced
 * by its dials at 0 and the check run at once, sent where ALERT_TO says (staging: the log alone), seen firing; then each
 * dial back as the drill found it (the owner's number, or the default), the check run again, and only what truly fires
 * left firing. The watcher's two (health, check-late) are forced in the online tests alone.
 */
async function alertsDrill(admin: Record<string, string> | null) {
  if (!admin) return console.log('  (no admin key: the alerts drill not tried)');
  const before = await call('GET', '/v1/admin/alerts', { headers: admin });
  if (!check('the alerts: what the check finds now, its dials', before.status === 200 && Array.isArray(before.body.now) && !!before.body.dials, before)) return;
  check('the alerts go to the log here', before.body.to === 'log', before.body.to);
  const dials = ['error-share', 'error-least', 'queue-jobs', 'queue-hours', 'checking-hours', 'checking-runs', 'containers-share', 'door-waiting'];
  const set = (dial: string, value: number | null, reason: string) => call('POST', '/v1/admin/alerts', { headers: admin, body: { actor: 'smoke', dial, value, reason } });
  const forced = ['checking', 'containers', 'door', 'errors', 'queue-jobs', 'queue-oldest'];
  try {
    for (const dial of dials) await set(dial, 0, 'smoke: the alerts drill');
    const run = await call('POST', '/v1/admin/alerts/check', { headers: admin, body: { actor: 'smoke', reason: 'smoke: the alerts drill' } });
    const firing = ((await call('GET', '/v1/admin/alerts', { headers: admin })).body.firing ?? []) as { name: string }[];
    const names = firing.map((f) => f.name);
    check('each alert forced fires: errors, the queue and its oldest, being checked, Containers, the door', run.status === 200 && forced.every((name) => names.includes(name)), { sent: run.body.sent, firing: names });
  } finally {
    for (const dial of dials) {
      const was = before.body.dials[dial] as { value: number; from: string };
      await set(dial, was.from === 'owner' ? was.value : null, 'smoke: the alerts drill, put back');
    }
  }
  const after = await call('POST', '/v1/admin/alerts/check', { headers: admin, body: { actor: 'smoke', reason: 'smoke: the alerts drill, put back' } });
  const firingNow = ((after.body.findings ?? []) as { name: string; firing: boolean }[]).filter((f) => f.firing).map((f) => f.name);
  // Only the forced six are compared: an alert the drill never forces (refusals, HOR-7718) may truly fire on staging's
  // own players (12 Nov: two beta testers' refusals failed the smoke here), and it's said below, never a failure.
  const truly = firingNow.filter((name) => forced.includes(name));
  const left = (((await call('GET', '/v1/admin/alerts', { headers: admin })).body.firing ?? []) as { name: string }[]).map((f) => f.name).filter((name) => forced.includes(name));
  check('the dials back as they were, only what truly fires left firing', after.status === 200 && left.sort().join() === truly.sort().join(), { truly, left });
  if (firingNow.length) console.log(`  (firing on their own: ${firingNow.join(', ')})`);
}

/**
 * The boards (HOR-7091): a Terror tier's win, opened by the smoke's own call, sent with its record; on its board for
 * its player at once and for anyone as being checked; then its replay's verdict (the smoke's turns stand still, so the
 * replay service is expected to part from them): refused, it's its player's alone, ranked as if nothing were wrong.
 * With the admin key, a run hidden and shown again, the account banned and given back, each in the log.
 */
async function onlineBoards(auth: Record<string, string>, smoke: Record<string, string>, admin: Record<string, string> | null, account: string) {
  const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
  if (!smoke['x-d2s-smoke']) return console.log('  (no smoke key: no Terror tier opened, so no run goes to the boards)');
  const opened = await call('POST', '/v1/save/softcore/smoke-terror', { headers: { ...auth, ...smoke }, body: { cls: 'sorceress', open: 2 } });
  if (!check("Terror's tiers opened for the smoke's Sorceress", opened.status === 200, opened)) return;
  const loaded = (await call('GET', '/v1/save/softcore', { headers: auth })).body;
  const start = await call('POST', '/v1/run/softcore/start', { headers: { ...auth, ...smoke }, body: { cls: 'sorceress', kind: 'terror', difficulty: 'hell', tier: 2, data: '0123abcd', version: loaded.version, hash: loaded.hash } });
  if (!check('a Terror tier 2 run: its ticket', start.status === 200 && start.body.tier === 2, start)) return;
  const run = start.body.run as string;
  let save = loaded.save as Record<string, any>;
  let chain = start.body.chain as string;
  let n = 0;
  let ticks = 0;
  const batch = async (count: number, extra: Record<string, unknown> = {}) => {
    const body = { run, n: n + 1, prev: chain, ticks: ticks + count, count, act: 1, turns: stillTurns(count), log: null, sum: 0x1234, paused: 0, loading: 0, events: [], patch: { base: await saveHash(save), ops: [] }, hash: await saveHash(save), ...extra };
    const answer = await call('POST', '/v1/run/softcore/batch', { headers: auth, body });
    if (answer.status === 200) [n, chain, ticks, save] = [answer.body.n, answer.body.chain, answer.body.ticks, answer.body.save ?? save];
    return answer;
  };
  await sleep(2500);
  await batch(60);
  await sleep(2500);
  const won = await batch(60, { events: [{ kind: 'boss', tick: ticks + 60, data: { act: 5, last: true, tier: 2 } }], end: 'won', record: testRecord('sorceress', 2, run) });
  if (!check('the win, with its record: ranked, queued for its replay', won.status === 200 && won.body.ended?.reason === 'won' && won.body.ended.ranked === true, won)) return;
  const anyone = { 'x-d2s-build': '' };
  const board = async (headers: Record<string, string>) => (await call('GET', '/v1/lb/boards/tier-2', { headers })).body as { rows?: { id: string }[]; checking?: { id: string }[] };
  const where = (b: { rows?: { id: string }[]; checking?: { id: string }[] }) => (b.rows?.some((r) => r.id === run) ? 'ranked' : b.checking?.some((r) => r.id === run) ? 'checking' : 'absent');
  const page = await call('GET', `/v1/lb/runs/${run}`, { headers: auth });
  check('its page: the record kept, the time the server\'s', page.status === 200 && page.body.hero?.class === 'sorceress' && page.body.time === 4 && page.body.name === 'Smoke-Two', page);
  // The smoke's earlier runs are fakes their replays refuse, which hides the account (shadow hiding) while this one
  // waits: shown again first, so anyone may see this one being checked.
  if (admin) {
    const state = (await call('GET', `/v1/admin/account?id=${account}`, { headers: admin })).body.accounts?.[0]?.account?.state;
    if (state === 'hidden') {
      console.log("  (the account hidden by the earlier fake runs' refusals: shown again)");
      await call('POST', '/v1/admin/account/unhide', { headers: admin, body: { actor: 'smoke', account, reason: "smoke: the earlier fake runs' refusals" } });
    }
  }
  const before = where(await board(anyone));
  check('anyone sees it being checked, before its replay', before === 'checking' || (!admin && before === 'absent'), before);
  // Its replay's verdict: the replay service on staging, a few minutes at most.
  let proof: Record<string, any> = {};
  for (let i = 0; i < 36; i++) {
    proof = (await call('GET', `/v1/run/softcore/${run}`, { headers: { ...auth, ...smoke } })).body;
    if (proof.truth === 'proven' || proof.truth === 'refused') break;
    await sleep(5000);
  }
  const mine = where(await board(auth));
  const theirs = where(await board(anyone));
  if (proof.truth === 'refused') {
    check("refused by its replay: shown to its player alone, ranked as if nothing were wrong", mine === 'ranked' && theirs === 'absent', { mine, theirs, why: proof.jobs?.at(-1)?.verdict?.judged });
  } else if (proof.truth === 'proven') {
    check('proven by its replay: ranked for everyone', mine === 'ranked' && theirs === 'ranked', { mine, theirs });
  } else {
    console.log(`  (no verdict in 3 minutes: ${proof.truth}; ${JSON.stringify(proof.jobs?.at(-1) ?? null).slice(0, 300)})`);
  }
  if (!admin) return console.log('  (no admin key in .env.deploy: moderation not tried)');
  const mod = (path: string, body: Record<string, unknown>) => call('POST', `/v1/admin${path}`, { headers: admin, body: { actor: 'smoke', ...body } });
  // The replays this one set going settle first: a placing win queues a sample of her other runs, and each refusal
  // queues the rest, all of them the smoke's fakes, each refusal hiding the account again. Landing after the moderator's
  // unhide, one re-hid it, and the unban gave back the hidden state it had before the ban (HOR-7457).
  for (let i = 0, last = -1; i < 30; i++) {
    const jobs = Number((await call('GET', '/v1/admin/replays', { headers: admin })).body.waiting?.jobs ?? 0);
    if (jobs === 0) break;
    if (jobs !== last) console.log(`  (${jobs} replay${jobs === 1 ? '' : 's'} still waiting: the moderation waits for them)`);
    last = jobs;
    await sleep(10_000);
  }
  /** The account shown again where a late refusal of the earlier fake runs hid it (said, and logged with its reason). */
  const shownAgain = async () => {
    const state = (await call('GET', `/v1/admin/account?id=${account}`, { headers: admin })).body.accounts?.[0]?.account?.state;
    if (state !== 'hidden') return;
    console.log("  (a late refusal of the earlier fake runs hid the account again: shown again)");
    await mod('/account/unhide', { account, reason: "smoke: a late refusal of the earlier fake runs" });
  };
  // Shown to everyone first (a refused run is hidden, its account too): the moderator's unhide, logged.
  await mod('/account/unhide', { account, reason: 'smoke: start from shown' });
  await mod('/run/unhide', { run, reason: 'smoke: start from shown' });
  const shown = where(await board(anyone));
  // A run its replay refused ranks for its own player alone, a moderator's unhide or not (HOR-7484): only a proven one
  // is anyone's.
  if (proof.truth === 'refused') check("unhidden by a moderator: a refused run still its player's alone", shown === 'absent' && where(await board(auth)) !== 'absent', shown);
  else check('unhidden by a moderator: anyone sees it', shown !== 'absent', shown);
  await mod('/run/hide', { run, reason: 'smoke: hide' });
  check('a run hidden: gone for anyone, still its player\'s', where(await board(anyone)) === 'absent' && where(await board(auth)) !== 'absent');
  await mod('/run/unhide', { run, reason: 'smoke: unhide' });
  await shownAgain();
  check('shown again', where(await board(anyone)) === shown);
  // The ban keeps the state it found, which the unban gives back: shown, unless a late refusal hid it meanwhile.
  await shownAgain();
  const banned = await mod('/account/ban', { account, reason: 'smoke: ban' });
  check('the account banned: its runs off every board for anyone', banned.body.state === 'banned' && where(await board(anyone)) === 'absent' && (await call('GET', `/v1/lb/runs/${run}`, { headers: anyone })).status === 404, banned);
  check('banned: it plays no more', (await call('GET', '/v1/me', { headers: auth })).status === 403);
  const unbanned = await mod('/account/unban', { account, reason: 'smoke: unban' });
  check('unbanned: back as it was', unbanned.body.state === 'active' && where(await board(anyone)) === shown, unbanned);
  const log = await call('GET', `/v1/admin/account?id=${account}`, { headers: admin });
  const actions = ((log.body.accounts?.[0]?.log ?? []) as { action: string; reason: string }[]).map((l) => l.action).reverse();
  check('each in the log with its reason', ['hide-run', 'unhide-run', 'ban', 'unban'].every((a) => actions.includes(a)), actions);
}

// Run as a script (box-beta.sh start, by hand after an update); imported, only its helpers (its test).
if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main()
    .catch((error) => check('the smoke ran', false, String(error)))
    .finally(() => {
      console.log(failed ? 'SMOKE FAILED' : 'SMOKE PASSED');
      process.exitCode = failed ? 1 : 0;
    });
}
