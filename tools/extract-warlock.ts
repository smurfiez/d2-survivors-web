// The extraction's Warlock part (HOR-4429): D2R's Warlock from a D2R install that has him, as every other part comes
// from the player's own install. His body is drawn from the HD model (warlock/render/), the rest made as
// warlock/build.ts says; his files go under warlock/ and his rows for the classic manifests into warlock.json, which
// the game lays over them as they load (src/game/classes/warlockInstalled.ts). Never a classic part's file, so the
// seven classes' parts, their fingerprints and a classic install's extraction are as they were.
//
// A classic 1.14 install, or a D2R one without him, writes warlock.json as `{ "installed": false }`: the part is whole
// (its manifest is there) and the game is the seven classes'. Its `reason` says why, and the game's diagnostics say it
// (warlockInstalled.ts, HOR-9488): the app drops this part's console when the extraction succeeds, and every Steam
// player's said he wasn't there without anyone seeing it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { itemArt } from './extract-items.ts';
import type { Context } from './lib.ts';
import { buildWarlock, WARLOCK_SKELETON } from './warlock/build.ts';
import { renderWarlockBody } from './warlock/render/index.ts';
import { renderWarlockCampfire } from './warlock/render/campfire.ts';

/** The classic manifests his rows go over, all another part's (extract-all.ts STEPS `reads`). */
const BASES = ['classes', 'ui', 'missiles', 'items', 'itemstats', 'frontend'] as const;

export async function extractWarlock(ctx: Context) {
  const raw = ctx.archives.raw?.bind(ctx.archives);
  if (!raw || !raw(WARLOCK_SKELETON)) {
    console.log('Warlock: not in this install (a classic one, or D2R without him)');
    ctx.writeManifest('warlock', { installed: false, reason: raw ? `not in this install (no ${WARLOCK_SKELETON})` : 'not in this install (a classic one)' });
    return;
  }
  // He's in the install, but his part failed (an HD file it can't read, a render that fails): the seven classes' game
  // still plays, as a D2R install without him (its data hash is a classic one's, simPack.ts withoutWarlock), rather
  // than no game at all. Every player extracts again with this part's release, so a failure here mustn't stop the rest.
  try {
    await withHim(ctx, raw);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    console.warn(`Warlock: his part failed, the seven classes' game stands (${why})`);
    ctx.writeManifest('warlock', { installed: false, reason: `his part failed: ${why.slice(0, 300)}` });
  }
}

async function withHim(ctx: Context, raw: NonNullable<Context['archives']['raw']>) {
  const manifests = new Map<string, unknown>();
  for (const name of BASES) {
    const manifest = await ctx.input(name);
    if (!manifest) throw new Error(`Warlock: no ${name}.json to lay his rows over`);
    manifests.set(name, manifest);
  }
  const body = renderWarlockBody(raw, ctx.palette('ACT1'));
  const campfire = renderWarlockCampfire(raw, ctx.palette('ACT1'));
  const files = await buildWarlock({
    archives: ctx.archives,
    raw,
    base: (name) => structuredClone(manifests.get(name)),
    classicFile: (path) => readFileSync(join(ctx.out, path)),
    body,
    campfire,
    // D2R's other new items' art (HOR-9458), under warlock/ as every file of his part.
    itemArt: itemArt(ctx, 'warlock/items'),
  });
  let pictures = 0;
  for (const [path, bytes] of files) {
    if (path === 'warlock.json') continue;
    mkdirSync(dirname(join(ctx.out, path)), { recursive: true });
    writeFileSync(join(ctx.out, path), bytes);
    pictures++;
  }
  ctx.writeManifest('warlock', JSON.parse(new TextDecoder().decode(files.get('warlock.json'))));
  console.log(`Warlock: ${pictures} pictures and his rows of ${BASES.length} manifests`);
}
