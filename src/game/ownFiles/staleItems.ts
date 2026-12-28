// Game files older than the game (HOR-975): an items.json and itemstats.json without uniques the catalog has. Such a
// unique shows its name in the inventory where its art should be (itemArt.ts itemIcon) and only its base's stat
// (itemStats.ts). A player's own extraction got that way when a browser ran the last build's import worker or lanes
// (importer.ts importWorkerUrl) and stamped the old extraction as current. The stamp can't tell, so the files are
// checked themselves: the stored Items part is marked outdated, once a build, and the setup extracts it again. So are
// runewords that can't drop (HOR-4274): tables with runewords but no base that takes a socket, as D2R's gave before;
// runewords with no properties of their own (HOR-4922), which dropped with their runes' lines alone; and tables
// without the runewords the game has since (HOR-7670: D2R's sixteen), which never drop from them.
import { BUILD_ID } from '../build.ts';
import { diagnostics } from '../diagnostics.ts';
import type { ItemArt } from '../itemArt.ts';
import { uniqueList } from '../items.ts';
import { RUNEWORDS } from '../runewordList.ts';
import type { ItemStatData } from '../itemStats.ts';
import { isOwnUnique } from '../ownUniques.ts';
import { ownFilesInUse } from './choice.ts';
import { Importer } from './importer.ts';

/**
 * Checks the loaded item files against the catalog (HOR-975), and their runewords against their bases' sockets
 * (HOR-4274) and their own properties (HOR-4922). What's missing goes into the report's log; with the
 * player's own files, the stored Items part is marked outdated and the setup extracts it again, once a build.
 */
export async function checkItemFiles(art: ItemArt | null, stats: ItemStatData | null) {
  const missing = uniquesMissing(
    uniqueList().map((u) => u.name),
    art,
    stats,
  );
  const noSockets = runewordsWithoutSockets(stats);
  const propless = runewordsWithoutProps(stats);
  const runewords = runewordsMissing(
    RUNEWORDS.map((def) => def.name),
    stats,
  );
  // HOR-4432: an install whose tables read no runeword plays without them; the report says why, and what runes.txt held.
  if (stats?.runewordsOff) diagnostics.note('warn', `game files: no runewords, ${stats.runewordsOff}`);
  if (!missing.length && !noSockets && !propless && !runewords.length) return;
  const own = ownFilesInUse();
  if (missing.length) diagnostics.note('warn', `game files: ${missing.length} uniques with no art or stats (${missing.slice(0, 3).join(', ')}…), ${own ? 'own' : 'hosted'} files older than the game`);
  if (noSockets) diagnostics.note('warn', `game files: no base takes a socket, so no runeword drops (HOR-4274), ${own ? 'own' : 'hosted'} files older than the game`);
  if (propless) diagnostics.note('warn', `game files: ${propless} runewords without their own properties, so none of them drops (HOR-4922), ${own ? 'own' : 'hosted'} files older than the game`);
  if (runewords.length) diagnostics.note('warn', `game files: ${runewords.length} runewords not in the tables (${runewords.slice(0, 3).join(', ')}…), so they never drop, ${own ? 'own' : 'hosted'} files older than the game`);
  if (!own || !refreshDue(BUILD_ID, keptStorage())) return;
  const importer = new Importer();
  try {
    await importer.forget(['Items']);
  } finally {
    importer.close();
  }
  location.replace(new URL('setup.html?reason=outdated', document.baseURI));
}

function keptStorage() {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * The uniques of `names` (the catalog's, items.ts uniqueList) the loaded files have neither inventory art nor D2's
 * properties for: none in a whole extraction of this build's (tests/refinedBaseUniques.test.ts holds every unique to
 * its art). Ours (ownUniques.ts isOwnUnique) aren't D2's to miss. Missing from both, so an install that draws one
 * unique otherwise isn't taken for an old extraction. Nothing when the files hold no item art or tables at all: the placeholders' game, not an old one.
 */
export function uniquesMissing(names: readonly string[], art: ItemArt | null, stats: ItemStatData | null): string[] {
  if (!art || !stats) return [];
  return names.filter((name) => !art.uniqueIcons[name] && !stats.uniques[name] && !isOwnUnique(name));
}

/**
 * The runewords of `names` (runewordList.ts RUNEWORDS) the loaded tables hold no row of (HOR-7670): an extraction from
 * before D2R's sixteen came, none of which drops from it (itemStats.ts hasRunewordRow). None when the tables hold no
 * runewords at all: one older than HOR-180's, or an install whose runes.txt read none (runewordsOff, HOR-4432).
 */
export function runewordsMissing(names: readonly string[], stats: ItemStatData | null): string[] {
  const rows = stats?.runewords;
  if (!rows || !Object.keys(rows).length) return [];
  return names.filter((name) => !Object.hasOwn(rows, name));
}

/**
 * Whether the loaded tables hold runewords but no base that takes a socket (HOR-4274): none of them can drop then
 * (items.ts runewordPool). A D2R extraction before HOR-4274 read itemtypes.txt's sockets by 1.14's column names alone.
 */
export function runewordsWithoutSockets(stats: ItemStatData | null): boolean {
  if (!stats?.runewords || !stats.bases) return false;
  return !Object.values(stats.bases).some((base) => base.sockets?.some((n) => n > 0));
}

/**
 * How many of the loaded tables' runewords have no properties of their own (HOR-4922): an extraction read their
 * runes.txt rows but none of their T1Code1-7, and they dropped with their runes' lines alone. None drops now
 * (itemStats.ts hasRunewordRow); an extraction of this build leaves such rows out.
 */
export function runewordsWithoutProps(stats: ItemStatData | null): number {
  return Object.values(stats?.runewords ?? {}).filter((row) => !row.props?.length).length;
}

const KEY = 'd2s:stale-items';

/**
 * Whether to send the player to extract Items again for build `build`: once a build (kept in `storage`), so files
 * that still miss a unique after that (an install without it) are played as they are rather than sent round again.
 */
export function refreshDue(build: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
  try {
    if (!storage || storage.getItem(KEY) === build) return false;
    storage.setItem(KEY, build);
    return true;
  } catch {
    return false;
  }
}
