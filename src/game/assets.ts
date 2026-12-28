import { addScenerySounds, type AudioManifest } from './audio.ts';
import { loadAutomapArt, type AutomapArt } from './automapD2.ts';
import { loadMonsterData, type D2MonsterData } from './catalog.ts';
import { DEBUG } from './config.ts';
import { loadFloors, type Floors } from './ground.ts';
import { loadItemArt, type ItemArt } from './itemArt.ts';
import { useItemStats, type ItemStatData } from './itemStats.ts';
import { missileManifest, type MissileAnim } from './missiles.ts';
import { classManifest } from './classes/art.ts';
import { loadScenery, loadSceneryMissiles, type SceneryAssets } from './scenery.ts';
import { opening } from './deferred.ts';
import { ACT_LENGTH, ACTS } from './stage.ts';
import { loadAnim, loadSheets, type AnimSet, type SheetInfo } from './sprites.ts';
import { stretchAt } from './terrain.ts';
import { loadUi, type UiArt } from './ui.ts';
import { d2Url } from './d2url.ts';
import { noteError } from './diagnostics.ts';
import { checkItemFiles } from './ownFiles/staleItems.ts';
import { useTimings } from './timings.ts';
import { withWarlockRows } from './classes/warlockInstalled.ts';

/**
 * Everything taken from the user's own Diablo II files by tools/extract.ts (public/d2/, git-ignored).
 * Each area is optional: anything not extracted falls back to placeholder art or silence.
 * Class sheets (classes.json, ~1.6 GB decoded) and monster sheets (~6.6 GB decoded) are deliberately not loaded here:
 * load one class on demand; the monster catalog and look index load here, and the MonsterBank streams each act's looks.
 */
export interface D2Assets {
  /** Monsters and the Sorceress, by unit name then D2 mode (WL, RN, NU, SC, DT): empty with `monsters` (see loadStandIns). */
  units: Record<string, AnimSet>;
  /** Each area's floor tiles (terrain.ts); an area's load as it comes up. Null without them: the placeholder floor. */
  floors: Floors | null;
  /** Inventory icons, floor drop animations, and the barrel, urn and chest objects. */
  items: ItemArt | null;
  /** Spell art by missiles.txt or overlay.txt name: the shrines' (scenery.json). The classes' load skill by skill (classes/art.ts). */
  missiles: Record<string, MissileAnim>;
  /** Sound effects, music and item drop sounds; the files themselves load once audio is unlocked. */
  audio: AudioManifest | null;
  /** D2's control panel, side panels, skill icons, bitmap fonts and cursor; null keeps the CSS interface. */
  ui: UiArt | null;
  /** Each area's scenery and each act's light sources and shrines; their art loads as they come up. */
  scenery: SceneryAssets | null;
  /** Every act's monsters (catalog, look index, monster missiles); null plays the hand-tuned fallbacks. */
  monsters: D2MonsterData | null;
  /** D2's own automap cels and symbols (HOR-357); without them the automap draws as HOR-336 did. */
  automap?: AutomapArt | null;
}

/** What the title needs, ahead of the rest: D2's fonts and interface art, and the sound manifest its music is in. */
export interface FrontAssets {
  ui: UiArt | null;
  audio: AudioManifest | null;
}

/** The title's assets (FrontAssets), a few hundred KB: the title goes up on them while loadD2Assets brings the rest. */
export async function loadFrontAssets(): Promise<FrontAssets> {
  const [ui, audio] = await Promise.all([loadUi(), loadJson<AudioManifest>(d2Url('audio.json'))]);
  return { ui, audio };
}

/** Everything else a run starts with, MBs of it, on top of the title's (HOR-196: the title no longer waits for it). */
export async function loadD2Assets({ ui, audio }: FrontAssets): Promise<D2Assets> {
  const firstAct = Math.min(Math.floor(DEBUG.start / ACT_LENGTH), ACTS.length - 1) + 1;
  // The area the run starts in (?t= can start it further on), whose floor and scenery come in before the first run.
  const { area } = stretchAt(firstAct - 1, DEBUG.start - (firstAct - 1) * ACT_LENGTH);
  // The class skills' summons' and missiles' sheet info (small), in before a run starts as the timings are: what plays in a
  // lockstep run reads them at once (classes/art.ts lockstepLook, HOR-7090), a summon's rise and swing by their numbers,
  // never by whether its art has come.
  const sheets = Promise.all([classManifest(), missileManifest()]);
  const [floors, items, scenery, monsters, itemStats, automap, timings] = await Promise.all([
    loadFloors(d2Url('tiles.json'), area.floor),
    loadItemArt(d2Url('items.json')),
    loadScenery(d2Url('scenery.json'), firstAct, area.scenery),
    loadMonsterData(),
    loadJson<ItemStatData>(d2Url('itemstats.json')).then((read) => withWarlockRows('itemstats', read)),
    // A small JSON: the automap's cel pages load when it's first opened in an act.
    loadAutomapArt(d2Url('automap.json')),
    // Every monster look's timings (HOR-1650), whole before a run starts: its blows land by them, not by its art.
    loadJson<unknown>(d2Url('timings.json')),
  ]);
  useTimings(timings);
  await sheets;
  // The uniques' D2 properties, in before the save loads so its uniques can take theirs (items.ts upgradeItem).
  useItemStats(itemStats);
  // Item files older than the game, which show uniques by name with their base's stat (HOR-975): said, and the
  // player's own files extracted again.
  void checkItemFiles(items, itemStats).catch((error) => noteError('game files', error));
  // Without D2's monster catalog the stand-ins are every monster, so they load now; with it they wait till one is drawn.
  const units = monsters ? {} : await loadStandIns();
  // The shrines' sounds are audio.json's; an extraction before HOR-310 has them in scenery.json.
  if (audio && scenery) addScenerySounds(audio, scenery.sounds);
  // The shrines' effects and the act's red portal come once the run's opening is in (deferred.ts, HOR-201).
  const missiles: Record<string, MissileAnim> = {};
  if (scenery) opening.later(() => void loadSceneryMissiles(scenery, missiles));
  return { units, floors, items, missiles, audio, ui, scenery, monsters, automap };
}

let standIns: Promise<Record<string, AnimSet>> | null = null;

/** Every hand-tuned stand-in's sheets (units.json, several MB): the monsters' art when D2's monster catalog is missing. */
export function loadStandIns() {
  return (standIns ??= loadSheets(d2Url('units.json')).then((units) => units ?? {}));
}

let unitSheets: Promise<Record<string, Record<string, SheetInfo>> | null> | null = null;
const standInsByName = new Map<string, Promise<AnimSet | null>>();

/**
 * One stand-in's sheets (`name` as units.json keys them: fallen, zombie, andariel...). With D2's monster catalog a
 * stand-in only draws for a monster that spawns before its own look is in (art.ts standIns), so each is fetched the
 * first time one of its kind does: all of units.json came then, 5.8 MB, most of it bosses no late monster draws as
 * (HOR-706). Null when it isn't extracted.
 */
export function loadStandIn(name: string): Promise<AnimSet | null> {
  let set = standInsByName.get(name);
  if (!set) {
    unitSheets ??= loadJson<Record<string, Record<string, SheetInfo>>>(d2Url('units.json'));
    set = unitSheets.then(async (units) => {
      const modes = units?.[name];
      if (!modes) return null;
      const anims: AnimSet = {};
      try {
        await Promise.all(Object.entries(modes).map(async ([mode, info]) => (anims[mode] = await loadAnim(info))));
      } catch {
        // A sheet that didn't come: asked for again by the next late monster of its kind.
        standInsByName.delete(name);
        return null;
      }
      return anims;
    });
    standInsByName.set(name, set);
  }
  return set;
}

async function loadJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url);
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}
