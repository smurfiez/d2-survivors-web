// The beta server's own calls beside the one sign-in and COPY MY LIVE SAVE (HOR-8709), each on the beta alone (env.ts
// betaCopyEnv: staging or dev with BETA_COPY on; 404 anywhere else, before the body is read). Light security, by the
// owner's word ("i don't want crazy security"):
//
// - **A player's sim pack** (`POST /v1/beta/pack?data=<hash>`, signed in): the beta's testers extract with batch/next's
//   extractor, whose game data hash no pack on the server had, so every run start was refused `no_simulation`. Their game
//   sends its own extraction's pack (src/game/simPack.ts, as tools/replay/bundle.ts makePack builds it, gzipped), the
//   server works out its game data hash from its files as a page does, and stores it as `sim/<hash>.pack.gz` in TABLES
//   where none is: a pack never replaces another. The replay box gets it at the first job, as any (replayer.ts supply).
//   A few a day an account (`PACKS_A_DAY`).
// - **A save seeded by a moderator** (`POST /v1/admin/beta-seed`, the admin key, moderation.ts): an account's save in a
//   mode replaced by one the owner hands (tools/beta-seed.ts: an offline import file), through COPY MY LIVE SAVE's own
//   account op, an older save brought up to this server's rules as it is.
import { type AccountCall, askAccount } from './account.ts';
import type { Account } from './accounts.ts';
import { betaCopyEnv, type Env, type Mode } from './env.ts';
import { ApiError, BETA_PACK_BODY_MOST, json, readBytes } from './http.ts';
import { DAY, take } from './limits.ts';
import { d2rKey, packKey } from './replayer.ts';
import { rules } from './rules.ts';
import { packHash, packHasWarlock, packProblem } from '../../src/game/simPack.ts';

/** Packs an account may send in a day: one per extraction it plays, and a retry or two. */
export const PACKS_A_DAY = 3;
/** The most a pack may be unzipped (a real one: 27.7 MB of JSON, 27 Nov). */
export const PACK_TEXT_MOST = 64 * 1024 * 1024;
/** What the pack's body may be sent as. */
const GZIP = /^application\/(gzip|x-gzip|octet-stream)\b/i;

const notFound = () => new ApiError(404, 'not_found', 'No such call.');
const badPack = (why: string) => new ApiError(400, 'bad_pack', `That isn't a sim pack the beta can take: ${why}.`);

/** `bytes` gunzipped as text, refused past `most` bytes or where they aren't gzip. */
async function gunzipText(bytes: Uint8Array, most: number): Promise<string> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => {});
      throw badPack(`it unzips past ${most} bytes`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
}

/** Whether TABLES holds the pack of game data `data`. */
const held = async (env: Env, data: string) => (await env.TABLES!.head(packKey(data))) !== null;

/**
 * POST /v1/beta/pack?data=<hash> (the module's header), for `account`, signed in; index.ts has checked it's the beta.
 * `{ data, stored: true }` once kept; `{ data, stored: false, held: true }` where the server holds that data's pack already
 * (nothing read); 400 `bad_data`, `bad_pack` or `wrong_hash`; 413 past the body's most; 429 `rate_limited`.
 */
export async function takePack(request: Request, env: Env, account: Pick<Account, 'id'>, data: string | null, now: number): Promise<Response> {
  if (!data || !/^[0-9a-f]{16}$/.test(data)) throw new ApiError(400, 'bad_data', 'data is the game data hash the pack is of, 16 hex.');
  if (!env.TABLES) throw new ApiError(503, 'tables_missing', 'This server keeps no sim packs.');
  if (await held(env, data)) return json(200, { data, stored: false, held: true });
  await take(env.DB, [{ key: `pack:a:${account.id}`, most: PACKS_A_DAY, windowMs: DAY }], now);
  if (!GZIP.test(request.headers.get('content-type') ?? '')) throw new ApiError(415, 'unsupported_media_type', 'Send the pack gzipped, with content-type: application/gzip.');
  const bytes = await readBytes(request, BETA_PACK_BODY_MOST);
  let bundle: unknown;
  try {
    bundle = JSON.parse(await gunzipText(bytes, PACK_TEXT_MOST));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw badPack("it isn't gzipped JSON");
  }
  const problem = packProblem(bundle);
  if (problem) throw badPack(problem);
  const pack = bundle as { id: string; files: Record<string, string> };
  // Its own files' hash, worked out as a page works out the data it plays on: never the pack's word, nor the call's.
  const hash = packHash(pack.files);
  if (pack.id !== data || hash !== data) throw new ApiError(400, 'wrong_hash', `The pack's files are the game data ${hash}, not ${data}.`, { hash });
  // Another's of the same data may have come meanwhile: the first one stays.
  if (await held(env, data)) return json(200, { data, stored: false, held: true });
  await env.TABLES.put(packKey(data), bytes, { httpMetadata: { contentType: 'application/gzip' } });
  // A D2R extraction that has the Warlock (HOR-4429): its mark beside it, so a run on it plays on D2R's rules.
  if (packHasWarlock(pack.files)) await env.TABLES.put(d2rKey(data), '');
  console.log(`[beta-pack] ${account.id} put sim/${data}.pack.gz (${bytes.byteLength} bytes)`);
  return json(200, { data, stored: true });
}

/**
 * A beta save as COPY MY LIVE SAVE and the moderator's seed take it (index.ts `/beta-copy`, `seedSave`): a whole save,
 * with its version, of `mode` (Hardcore's marked `hc`, Softcore's not), no newer than this server's. 400 otherwise.
 */
export function betaSave(whole: unknown, mode: Mode): Record<string, unknown> {
  const save = whole && typeof whole === 'object' && !Array.isArray(whole) ? (whole as Record<string, unknown>) : null;
  if (!save || !Number.isInteger(save.version) || (save.version as number) < 1) throw new ApiError(400, 'bad_save', 'save is a whole save, with its version.');
  if ((save.mode === 'hc') !== (mode === 'hardcore')) throw new ApiError(400, 'bad_save', mode === 'hardcore' ? 'A Softcore save goes to Softcore.' : 'A Hardcore save goes to Hardcore.');
  if ((save.version as number) > rules().version) throw new ApiError(400, 'save_newer', 'This save is from a newer build than the beta.');
  return save;
}

/**
 * POST /v1/admin/beta-seed `{ account, mode, save, reason }` (moderation.ts has checked the admin key, and that it's the
 * beta): `account` (its id, or its name) has `save` as its save in `mode`, replacing whatever it held, through COPY MY
 * LIVE SAVE's own op (account.ts betaCopy: never while a run is open, 409 `run_open`; an older save brought up to this
 * server's rules, 400 `bad_save` where they can't read it). Answers the account, the mode and the op's answer.
 */
export async function seedSave(env: Env, found: Pick<Account, 'id' | 'created' | 'name'>, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  if (!betaCopyEnv(env)) throw notFound();
  const mode = body.mode;
  if (mode !== 'softcore' && mode !== 'hardcore') throw new ApiError(400, 'mode', 'mode is softcore or hardcore.');
  const save = betaSave(body.save, mode);
  const call: AccountCall = { op: 'betaCopy', save, replace: true, mode, account: { id: found.id, created: found.created }, now };
  const answer = await askAccount(env, call);
  const read = (await answer.json()) as Record<string, unknown>;
  if (!answer.ok) throw new ApiError(answer.status, String(read.error ?? 'seed'), String(read.message ?? 'The save could not be seeded.'), read);
  return { account: found.id, name: found.name, mode, ...read };
}
