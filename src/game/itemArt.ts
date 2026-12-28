import { Assets, ImageSource, Rectangle, Texture } from 'pixi.js';
import { artBase, isEthereal, isWirtsLeg, upgradedBase, type Item } from './items.ts';
import { questItemArt } from './questItems.ts';
import { loadAnim, type Anim, type AnimSet, type SheetInfo } from './sprites.ts';
import { d2Url } from './d2url.ts';
import { noteError } from './diagnostics.ts';
import { loadManifest } from './menuFiles.ts';
import { rebatch } from './rebatch.ts';
import { fitBitmap, textureLimit } from './textureLimit.ts';
import { keepOnGpu, rememberOrigin } from './textureOrigins.ts';
import { withWarlockRows } from './classes/warlockInstalled.ts';

/** An inventory icon for the DOM character screen, at D2's 28 px per inventory cell. */
export interface ItemIcon {
  url: string;
  width: number;
  height: number;
}

/** A floor drop animation ("flippy"): the item tumbles, then lies on its last frame. */
export interface Flippy {
  anim: Anim;
  /** Top of the landed item relative to where it lies, for its name label. */
  restTop: number;
}

/**
 * A gear drop animation not decoded yet (HOR-1303): its sheet, cut into frames the first time something of it drops
 * (dropLook) and let go once nothing on the floor shows it (pruneDropArt). Decoding them all at boot held 169 MB of
 * bitmaps all run on a phone, 335 sheets of which a run draws a handful; their files, loaded at boot as images the
 * browser decodes only when drawn, are about 2 MB.
 */
export interface FlippySheet {
  sheet: SheetInfo;
  restTop: number;
}

/**
 * `leg` and `tome` are Wirt's Leg and the Tome of Town Portal (HOR-215), and `mana` the Sorceress's Mana Potion
 * (HOR-5265), in an extraction that has them.
 */
export type FloorPickup = 'gold' | 'potion' | 'rejuvenation' | 'mana' | 'scroll' | 'leg' | 'tome';

/** D2 item art from public/d2/items.json (written by tools/extract-items.ts). */
export interface ItemArt {
  /** By base name; rings and amulets have several looks. */
  icons: Record<string, ItemIcon[]>;
  /** Uniques with their own art or colouring. */
  uniqueIcons: Record<string, ItemIcon>;
  /** Drop animations by base name: sheets, decoded when one drops (FlippySheet). */
  flippies: Record<string, Flippy | FlippySheet>;
  /** Uniques coloured apart from their base lie in that colour, as D2 draws them on the floor (by unique name). */
  uniqueFlippies: Record<string, Flippy | FlippySheet>;
  /** Set items' own art and floor colour (HOR-174), as the uniques'; missing from an extraction before it. */
  setIcons?: Record<string, ItemIcon>;
  setFlippies?: Record<string, Flippy | FlippySheet>;
  /** Drop animations for floor pickups, decoded up front; gold has a direction per pile size, smallest first. */
  pickups: Partial<Record<FloorPickup, Flippy>>;
  /** Floor pickups' inventory art (a healing potion, a Town Portal scroll), for Charsi's wares. */
  pickupIcons: Partial<Record<FloorPickup, ItemIcon>>;
  /** Cain's quest items' inventory art (HOR-1632's `quest`, questItems.ts QUEST_ITEMS art), in an extraction that has them. */
  questIcons?: Record<string, ItemIcon>;
  /** Their drop animations, by the same key: the Scroll of Inifuss lies at the Tree's foot (HOR-1634). */
  questFlippies?: Record<string, Flippy | FlippySheet>;
  /** The runes' pictures by name (HOR-180), for the Uniques tab's runeword stone; no rune is an item. */
  runeIcons?: Record<string, ItemIcon>;
  /** D2's empty socket (HOR-4663), drawn over an item with sockets under the mouse; missing from an extraction before it. */
  socketIcon?: ItemIcon;
  /** XP gem tiers, smallest first, as inventory art: D2's floor gems are only a few pixels across. */
  gems: Texture[];
  /** Barrels, urns and chests (the large chest, and the sparkly chest with its light) by D2 mode: NU standing, OP breaking or opening, ON opened. */
  objects: Record<string, AnimSet>;
  /**
   * Called when a piece that failed at load (a floor pickup, the gems, an object) comes in on a later try (HOR-5890),
   * after it's in `pickups`, `gems` or `objects`: art.ts takes it with takeLateItemArt.
   */
  onLate?: () => void;
  /**
   * items.json's numbers for what loads up front, whatever came of their pictures (HOR-8157): each floor pickup's fall
   * and each object's modes. What plays in a lockstep run reads them where a picture failed (playedPickup, playedObject).
   */
  sheets?: { pickups: Partial<Record<FloorPickup, SheetInfo & { restTop: number }>>; objects: Record<string, Record<string, SheetInfo>> };
}

interface IconInfo {
  file: string;
  width: number;
  height: number;
}

interface Entry {
  inv: IconInfo[];
  flippy?: SheetInfo & { restTop: number };
}

interface Manifest {
  bases: Record<string, Entry>;
  uniques: Record<string, Entry>;
  /** Missing from an extraction before HOR-174. */
  sets?: Record<string, Entry>;
  pickups: Partial<Record<FloorPickup, Entry>>;
  /** Missing from an extraction before HOR-1632. */
  quest?: Record<string, Entry>;
  /** The runes' pictures by rune name (HOR-180); missing from an extraction before it. */
  runes?: Record<string, Entry>;
  /** D2's empty socket (HOR-4663, Panel\\GemSocket); missing from an extraction before it. */
  gemSocket?: IconInfo;
  gems: Entry[];
  objects: Record<string, Record<string, SheetInfo & { light?: { radius: number; color: number } }>>;
}

/**
 * Loads the item manifest, tried twice (menuFiles.ts loadManifest), or null when neither try loads it (not extracted,
 * or the network failed twice), so placeholders stay in; why is noted.
 *
 * The art loaded up front with it (the floor pickups, the XP gems, the barrels and chests) fails piece by piece, each
 * noted and drawn by its placeholder (HOR-4670), and asked for again in the background until it loads (HOR-5890). One
 * of them failing once lost the whole manifest, with nothing in the log: every item in the inventory showed its name
 * for the rest of the page, an iPhone's REPORT on hosted files.
 */
export async function loadItemArt(url: string, wait?: number): Promise<ItemArt | null> {
  const manifest = withWarlockRows('items', await loadManifest<Manifest>(url, 'items.json', wait));
  if (!manifest) return null;
  try {
    return await load(manifest);
  } catch (error) {
    noteError('game files: items.json', error);
    return null;
  }
}

/**
 * How long after its first failure a piece of the art loaded up front is asked for again (HOR-5890), twice as long after
 * each one after, up to ITEM_RETRY_MAX apart, for the page's life: monster art's (monsterBank.ts RETRY_AFTER, RETRY_MAX).
 * Before, a failure stood for the page: an iPhone restarted after a crash with the network not back yet, and its XP gems
 * drew as discs and its floor pickups, urns, barrels and chests as placeholders until the page was closed.
 */
export const ITEM_RETRY_AFTER = 5_000;
export const ITEM_RETRY_MAX = 20_000;

/**
 * `attempt()`, or `fallback` when it fails, with why noted as item art's (`what`: the piece that failed). A failed piece
 * is asked for again in the background (ITEM_RETRY_AFTER) until it loads, and handed to `landed` then; its later
 * failures aren't noted again.
 */
async function orRetried<T>(what: string, attempt: () => Promise<T>, fallback: T, landed: (value: T) => void): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    noteError(`item art: ${what}`, error);
    retry(attempt, landed, 1);
    return fallback;
  }
}

function retry<T>(attempt: () => Promise<T>, landed: (value: T) => void, tries: number) {
  const timer = setTimeout(
    () => void attempt().then(landed, () => retry(attempt, landed, tries + 1)),
    Math.min(ITEM_RETRY_MAX, ITEM_RETRY_AFTER * 2 ** (tries - 1)),
  );
  // Never what keeps Node's harness running.
  (timer as { unref?: () => void }).unref?.();
}

/**
 * Takes item art that came in late (ItemArt.onLate) into the game's: the real gem tiers into `gems` in the placeholders'
 * place, once all four or more are in, and an object missing from `anims` (art.ts Art.anims) into it. `gems` is the
 * game's own list, changed in place, so the next gem to drop draws the real one.
 */
export function takeLateItemArt(items: Pick<ItemArt, 'gems' | 'objects'>, gems: Texture[], anims: Record<string, AnimSet>) {
  if (items.gems.length >= 4 && gems !== items.gems) gems.splice(0, gems.length, ...items.gems);
  for (const [name, set] of Object.entries(items.objects)) anims[name] ??= set;
}

async function load(manifest: Manifest): Promise<ItemArt> {
  // Pieces that come in on a later try (orRetried) land in these, then tell the art (ItemArt.onLate).
  const late: { art: ItemArt | null } = { art: null };
  const told = () => late.art?.onLate?.();
  const pickups: Partial<Record<FloorPickup, Flippy>> = {};
  const objects: Record<string, AnimSet> = {};
  const gems: Texture[] = [];
  const flippy = async (key: FloorPickup, entry: Entry | undefined): Promise<Flippy | null> => {
    if (!entry?.flippy) return null;
    const info = entry.flippy;
    return orRetried(`pickup ${info.file}`, () => loadAnim(info).then((anim) => ({ anim, restTop: info.restTop })), null, (loaded) => {
      if (!loaded) return;
      pickups[key] = loaded;
      told();
    });
  };
  // The gear's drop animations stay files until one drops (HOR-1303): fetched now, so a drop only decodes.
  const sheet = (entry: Entry): FlippySheet | null => {
    if (!entry.flippy) return null;
    const { restTop, ...info } = entry.flippy;
    fetchSheet(info.file);
    return { sheet: info, restTop };
  };
  const flippies = sheets(manifest.bases, sheet);
  const uniqueFlippies = sheets(manifest.uniques, sheet);
  const setFlippies = sheets(manifest.sets ?? {}, sheet);
  const questFlippies = sheets(manifest.quest ?? {}, sheet);

  const loadGems = () => Promise.all(manifest.gems.flatMap((g) => (g.inv[0] ? [Assets.load<Texture>(d2Url(g.inv[0].file))] : [])));
  const loadObject = (modes: Record<string, SheetInfo & { light?: { radius: number; color: number } }>) => async () => {
    const set: AnimSet = {};
    // The mode's light comes along (the sparkly chest's, HOR-388). An object missing a mode is left out whole.
    await Promise.all(Object.entries(modes).map(async ([mode, info]) => (set[mode] = { ...(await loadAnim(info)), ...(info.light && { light: info.light }) })));
    return set;
  };
  await Promise.all([
    Promise.all(
      Object.entries(manifest.pickups).map(async ([key, entry]) => {
        const loaded = await flippy(key as FloorPickup, entry);
        if (loaded) pickups[key as FloorPickup] = loaded;
      }),
    ),
    // The tiers in order or none: art.ts draws its own gems with fewer than four.
    orRetried('gems', loadGems, [], (loaded) => {
      gems.splice(0, gems.length, ...loaded);
      told();
    }).then((loaded) => void gems.push(...loaded)),
    Promise.all(
      Object.entries(manifest.objects).map(async ([key, modes]) => {
        const loaded = await orRetried(`object ${Object.values(modes)[0]?.file ?? ''}`, loadObject(modes), null, (set) => {
          if (!set) return;
          objects[key] = set;
          told();
        });
        if (loaded) objects[key] = loaded;
      }),
    ),
    // A file that didn't come is fetched again when something of it drops.
    Promise.all([...sheetFiles.values()].map((file) => file.loading)),
  ]);
  const icon = (info: IconInfo): ItemIcon => ({ url: d2Url(info.file), width: info.width, height: info.height });
  const uniqueIcons = Object.entries(manifest.uniques).flatMap(([name, entry]) => (entry.inv[0] ? [[name, icon(entry.inv[0])]] : []));
  late.art = {
    icons: Object.fromEntries(Object.entries(manifest.bases).map(([name, entry]) => [name, entry.inv.map(icon)])),
    uniqueIcons: Object.fromEntries(uniqueIcons),
    flippies,
    uniqueFlippies,
    setIcons: Object.fromEntries(Object.entries(manifest.sets ?? {}).flatMap(([name, entry]) => (entry.inv[0] ? [[name, icon(entry.inv[0])]] : []))),
    setFlippies,
    pickups,
    pickupIcons: Object.fromEntries(Object.entries(manifest.pickups).flatMap(([name, entry]) => (entry?.inv[0] ? [[name, icon(entry.inv[0])]] : []))),
    questIcons: Object.fromEntries(Object.entries(manifest.quest ?? {}).flatMap(([name, entry]) => (entry.inv[0] ? [[name, icon(entry.inv[0])]] : []))),
    questFlippies,
    runeIcons: Object.fromEntries(Object.entries(manifest.runes ?? {}).flatMap(([name, entry]) => (entry.inv[0] ? [[name, icon(entry.inv[0])]] : []))),
    ...(manifest.gemSocket && { socketIcon: icon(manifest.gemSocket) }),
    gems,
    objects,
    sheets: {
      pickups: Object.fromEntries(Object.entries(manifest.pickups).flatMap(([key, entry]) => (entry?.flippy ? [[key, entry.flippy]] : []))),
      objects: manifest.objects,
    },
  };
  return late.art;
}

/**
 * How an item tumbles and lies on the floor: its base's drop animation, in a unique's own colour when it has one. A
 * sheet still to decode (FlippySheet) is decoded by dropLook.
 */
export function itemFlippy(art: ItemArt | null, item: Item): Flippy | FlippySheet | null {
  if (!art) return null;
  // Wirt's Leg's is a floor pickup's (items.json pickups leg: flpleg), as no base has it.
  if (isWirtsLeg(item)) return art.pickups.leg ?? null;
  // A quest item's (HOR-1634: the Scroll of Inifuss, laid at the Tree's foot).
  const quest = questItemArt(item);
  if (quest) return art.questFlippies?.[quest] ?? null;
  return (
    (item.rarity === 'unique' && art.uniqueFlippies[item.name]) ||
    (item.rarity === 'set' && art.setFlippies?.[item.name]) ||
    art.flippies[item.base] ||
    art.flippies[artBase(item.base)] ||
    null
  );
}

/** D2's empty socket's picture (HOR-4663), or null without an extraction that has it. */
export function socketIcon(art: ItemArt | null): ItemIcon | null {
  return art?.socketIcon ?? null;
}

/** A rune's picture by its name (HOR-180), or null without an extraction that has it. */
export function runeIcon(art: ItemArt | null, rune: string): ItemIcon | null {
  return art?.runeIcons?.[rune] ?? null;
}

/**
 * How opaque an ethereal item's art is drawn (HOR-5972): D2 1.14 draws an ethereal item see-through wherever it lies (the
 * floor, the inventory, the stash, the paper doll, the cursor), its name in its rarity's colour with no tag.
 */
export const ETHEREAL_ALPHA = 0.5;

/** The alpha `item`'s art is drawn at, on the floor and in the grids: ETHEREAL_ALPHA for an ethereal one (isEthereal). */
export function itemAlpha(item: Item) {
  return isEthereal(item) ? ETHEREAL_ALPHA : 1;
}

/** The icon an item shows in the inventory, or null to fall back to its name. */
export function itemIcon(art: ItemArt | null, item: Item): ItemIcon | null {
  if (!art) return null;
  // Wirt's Leg's: invleg, with the floor pickups' (HOR-376).
  if (isWirtsLeg(item)) return art.pickupIcons.leg ?? null;
  // A quest item's (HOR-1636), or its name where the extraction hasn't it.
  const quest = questItemArt(item);
  if (quest) return art.questIcons?.[quest] ?? null;
  if (item.rarity === 'unique' && art.uniqueIcons[item.name]) return art.uniqueIcons[item.name];
  if (item.rarity === 'set' && art.setIcons?.[item.name]) return art.setIcons[item.name];
  // A base HOR-220 added, before an extraction lists it: the art of the base it shares D2's with.
  // An upgraded item (HOR-6256) wears its new base's.
  const base = upgradedBase(item);
  const looks = art.icons[base] ?? art.icons[artBase(base)];
  return looks?.length ? looks[look(item.id) % looks.length] : null;
}

// Each ring or amulet keeps one look for life, the way D2 stores a graphic number per item.
function look(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/**
 * What an item dropping now shows (HOR-1303): its drop animation, cut at once from its loaded image (whose pixels the
 * GPU decodes as it takes them, on the drop's first frame). Only a file that hasn't loaded (a slow boot, the Node
 * harness) comes with `coming`: a stand-in of the sheet's size and anchor drawing nothing until it's decoded, the tumble
 * playing on meanwhile, so the item lands when it always did and shows the frame it has reached. `file` is the sheet the
 * item holds while it lies on the floor (pruneDropArt); null for art decoded up front.
 */
export function dropLook(art: ItemArt | null, item: Item): { flippy: Flippy; file: string | null; coming: Promise<Anim | null> | null } | null {
  const found = itemFlippy(art, item);
  if (!found) return null;
  if ('anim' in found) return { flippy: found, file: null, coming: null };
  const { sheet, restTop } = found;
  const entry = takeSheet(sheet);
  if (entry.anim) return { flippy: { anim: entry.anim, restTop }, file: sheet.file, coming: null };
  return { flippy: { anim: standIn(sheet), restTop }, file: sheet.file, coming: entry.decoded };
}

/**
 * How many cut drop animations nothing on the floor shows are kept, the latest dropped: the next drop of one of those
 * bases finds its texture on the GPU still. A sheet is about 0.4 MB decoded, the largest 1.5.
 */
export const KEEP_SHEETS = 8;

interface DecodedSheet {
  anim: Anim | null;
  decoded: Promise<Anim | null>;
  /** When it was last dropped, to keep the latest KEEP_SHEETS. */
  used: number;
  free: () => void;
}

/** The decoded drop animations, by file. */
const decodedSheets = new Map<string, DecodedSheet>();

/**
 * A drop animation's file, loaded at boot (load): an image, whose pixels the browser decodes only as it's first drawn
 * (uploaded to the GPU) and may drop again after, so a drop has its frames at once; or, where no image loads (the Node
 * harness), its bytes, decoded at the drop.
 */
interface SheetFile {
  image: HTMLImageElement | null;
  bytes: Blob | null;
  loading: Promise<void>;
}

/** The drop animations' files, by file. */
const sheetFiles = new Map<string, SheetFile>();
let drops = 0;

/**
 * Drops whose sheet was cut at once (from its loaded image), and those that waited for a decode, how long, from the
 * drop to the frames (the harness reads it).
 */
export const dropWaits = { atOnce: 0, decodes: 0, totalMs: 0, maxMs: 0, failed: 0 };

function fetchSheet(file: string): SheetFile {
  const known = sheetFiles.get(file);
  if (known) return known;
  const url = d2Url(file);
  const entry: SheetFile = { image: null, bytes: null, loading: Promise.resolve() };
  entry.loading = sheetDecoder
    .load(url)
    .then(
      (image) => void (entry.image = image),
      async () => {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Couldn't load ${file}`);
        entry.bytes = await response.blob();
      },
    )
    // Fetched again at its next drop.
    .catch(() => void (sheetFiles.get(file) === entry && sheetFiles.delete(file)));
  sheetFiles.set(file, entry);
  return entry;
}

/** How a sheet's file is loaded and cut into its frames. Tests stand in for it: Node has no images or bitmaps. */
export const sheetDecoder = {
  /** The file as an image, loaded but not decoded. */
  load(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      if (typeof Image === 'undefined') return reject(new Error(`Couldn't load ${url}`));
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Couldn't load ${url}`));
      image.src = url;
    });
  },
  /** Its frames, at once: the image decodes as the GPU takes it. */
  cut(info: SheetInfo, image: HTMLImageElement): { anim: Anim; free: () => void } {
    return framesOf(info, keepOnGpu(new ImageSource({ resource: image, alphaMode: 'premultiply-alpha-on-upload' })));
  },
  /** Its frames from a decode first: from its bytes, or an image past the GPU's limit, scaled down to fit. */
  async decode(info: SheetInfo, file: Blob | HTMLImageElement): Promise<{ anim: Anim; free: () => void }> {
    const { bitmap, resolution } = await fitBitmap(await createImageBitmap(file));
    const cut = framesOf(info, keepOnGpu(new ImageSource({ resource: bitmap, alphaMode: 'premultiply-alpha-on-upload', resolution })));
    return {
      anim: cut.anim,
      free: () => {
        cut.free();
        bitmap.close();
      },
    };
  },
};

/**
 * A sheet's frames on `source`, and how to free them (its GPU texture; the image stays, for the next drop). pruneDropArt
 * frees it, so it's no business of Pixi's GC (HOR-8147, sprites.ts `pages`): a drop's sheet taken off the GPU after a
 * minute undrawn was uploaded again at its next drop, and on a phone fetched and decoded again first.
 */
function framesOf(info: SheetInfo, source: ImageSource) {
  // A display given back makes it again from its file (HOR-694).
  rememberOrigin(source, { url: d2Url(info.file) });
  const { frameWidth: w, frameHeight: h } = info;
  const frames = Array.from({ length: info.directions }, (_, d) =>
    Array.from({ length: info.framesPerDirection }, (_, f) => new Texture({ source, frame: new Rectangle(f * w, d * h, w, h) })),
  );
  const free = () => {
    rebatch();
    for (const row of frames) for (const texture of row) texture.destroy(false);
    source.destroy();
  };
  return { anim: { ...shape(info), frames }, free };
}

/** Whether a sheet goes on the GPU as it is (textureLimit.ts). */
const fits = (info: SheetInfo) => Math.max(info.frameWidth * info.framesPerDirection, info.frameHeight * info.directions) <= textureLimit();

function takeSheet(info: SheetInfo): DecodedSheet {
  let entry = decodedSheets.get(info.file);
  const file = fetchSheet(info.file);
  if (entry) {
    // Decoded, or decoding, already.
  } else if (file.image && fits(info)) {
    const { anim, free } = sheetDecoder.cut(info, file.image);
    dropWaits.atOnce++;
    entry = { anim, decoded: Promise.resolve(anim), used: 0, free };
    decodedSheets.set(info.file, entry);
  } else {
    const asked = performance.now();
    const made: DecodedSheet = { anim: null, decoded: Promise.resolve(null), used: 0, free: () => {} };
    made.decoded = (async () => {
      try {
        await file.loading;
        const source = file.image ?? file.bytes;
        if (!source) throw new Error(`Couldn't load ${info.file}`);
        const { anim, free } = file.image && fits(info) ? sheetDecoder.cut(info, file.image) : await sheetDecoder.decode(info, source);
        const waited = performance.now() - asked;
        dropWaits.decodes++;
        dropWaits.totalMs += waited;
        dropWaits.maxMs = Math.max(dropWaits.maxMs, waited);
        // Let go of while it decoded: freed at once.
        if (decodedSheets.get(info.file) !== made) {
          free();
          return null;
        }
        made.anim = anim;
        made.free = free;
        return anim;
      } catch {
        dropWaits.failed++;
        // Tried again at its next drop.
        if (decodedSheets.get(info.file) === made) decodedSheets.delete(info.file);
        return null;
      }
    })();
    entry = made;
    decodedSheets.set(info.file, entry);
  }
  entry.used = ++drops;
  return entry;
}

/**
 * Lets go of the decoded drop animations no item on the floor shows (`inUse`, by file), all but the latest KEEP_SHEETS.
 * Nothing may still draw one let go: an item's sprite is destroyed as it leaves the floor.
 */
export function pruneDropArt(inUse: ReadonlySet<string>) {
  const idle = [...decodedSheets].filter(([file]) => !inUse.has(file)).sort((a, b) => b[1].used - a[1].used);
  for (const [file, entry] of idle.slice(KEEP_SHEETS)) {
    decodedSheets.delete(file);
    // One still decoding frees itself once it's done.
    entry.free();
  }
}

/** The drop animations decoded now (the harness counts them). */
export function heldItemAnims(): Anim[] {
  return [...decodedSheets.values()].flatMap((entry) => (entry.anim ? [entry.anim] : []));
}

function shape(info: SheetInfo): Omit<Anim, 'frames'> {
  return { directions: info.directions, framesPerDirection: info.framesPerDirection, anchorX: info.originX / info.frameWidth, anchorY: info.originY / info.frameHeight };
}

/** A sheet's frames drawing nothing, for its drop to tumble on until it's decoded. */
function standIn(info: SheetInfo): Anim {
  return { ...shape(info), frames: Array.from({ length: info.directions }, () => Array.from({ length: info.framesPerDirection }, () => Texture.EMPTY)) };
}

function sheets(record: Record<string, Entry>, sheet: (entry: Entry) => FlippySheet | null) {
  const out: Record<string, FlippySheet> = {};
  for (const [key, entry] of Object.entries(record)) {
    const made = sheet(entry);
    if (made) out[key] = made;
  }
  return out;
}
