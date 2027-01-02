import { installedClasses } from './classes/warlockInstalled.ts';
import { isUberLevel } from './acts/pandemonium.ts';
import type { ClassName } from './classes/kit.ts';
import { exposesGame, honoursKnobs } from './site.ts';
// D2 ran at 800×600; the camera always shows at least that much of the world (600×800 on a portrait screen).
export const VIEW_WIDTH = 800;
export const VIEW_HEIGHT = 600;

/** A phone or tablet: a finger is the main pointer, so touch gets its own controls and hints. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;

/** A button's label with the key that presses it, as D2's are ("Close (Esc)"), or the name alone on a touch screen (HOR-1082). */
export const keyLabel = (label: string, key: string, touch = TOUCH) => (touch ? label : `${label} (${key})`);

export const MAX_ENEMIES = 450;
export const MAX_GEMS = 250;
export const MAX_SKILLS = 6;
export const MAX_PASSIVES = 6;
/**
 * Skill and passive slots a difficulty adds: 6/6 on Normal, 8/8 on Nightmare, 10/10 on Hell, a fresh run's from its
 * start (HOR-467) and a run continued past Baal's at each step (HOR-375). MAX_RUN_SLOTS is the most a run holds.
 */
export const SLOTS_PER_DIFFICULTY = 2;
export const MAX_RUN_SLOTS = MAX_SKILLS + 2 * SLOTS_PER_DIFFICULTY;

/** D2's level cap. */
export const MAX_LEVEL = 99;
/**
 * Magic Find a Terror Cow tier adds to every drop in it (dropFind.ts, the owner, 8 Nov: "cow level +% MF", +100: added, 300 to 400): its
 * tiers have no Pandemonium key holder, as Acts III and IV, whose bosses drop one more essence instead (HOR-6864).
 */
export const COW_TIER_MAGIC_FIND = 100;
/**
 * The Secret Cow Level's extra chance at The Stone of Jordan (HOR-8322, the owner, 19 Nov: "cow level in beta has +100
 * MF, add also extra SOJ chance"): a unique that drops in a Cow tier (cowTier.ts, The Siege's cow portal's) is The Stone
 * of Jordan this many times as often as elsewhere (items.ts DropOptions.sojBoost), on top of COW_TIER_MAGIC_FIND's
 * uniques. No more uniques fall for it: it weighs the Stone among them, as uniqueitems.txt's rarity does.
 */
export const COW_TIER_SOJ = 4;

/** A level 99 hero's Experience Shrine gives this much Magic Find for its time, not experience (HOR-7050, shrines.ts). */
export const FORTUNE_MAGIC_FIND = 200;

/** The hero's walking pace before Faster Run/Walk, in world units a second (player.ts, enemies.ts BOSS_PACE). */
export const BASE_SPEED = 150;

// Largest body radius (a boss-sized Brute); pads spatial-grid queries so big bodies aren't missed.
export const MAX_RADIUS = 40;

// Longest frame we simulate in one step, so a hitch or a background tab doesn't teleport everything.
export const MAX_DT = 1 / 20;

/**
 * Longest frame the game keeps time through (HOR-286). A frame longer than MAX_DT is played as equal steps of at most
 * MAX_DT, up to this much game time, as D2 keeps its 25 game frames a second and drops drawn ones on a slow machine.
 * Simulating only MAX_DT of a longer frame played a slow screen in slow motion, and a fight's frames swinging either side
 * of 50 ms sped the hero and the horde up and slowed them down by turns ("rubber banding"). Past this (a stall, a load)
 * the game slows rather than leap; a hidden tab pauses the run.
 */
export const MAX_FRAME = 1 / 5;

/** The steps a frame of `seconds` is played in: one at any frame rate of 20 fps or more, as before. */
export function frameSteps(seconds: number): { steps: number; dt: number } {
  const total = Math.max(0, Math.min(seconds, MAX_FRAME));
  const steps = Math.max(1, Math.ceil(total / MAX_DT - 1e-9));
  return { steps, dt: total / steps };
}

/**
 * The simulation's tick (HOR-1649, the co-op design's §2.1): a run steps 30 times a second whatever the screen's rate,
 * so a 60 Hz and a 144 Hz screen play the same run from the same numbers, as lockstep co-op needs. Within MAX_DT, so
 * every system copes with it; D2 keeps 25 game frames a second. The drawing places what moves between the last two
 * ticks (interpolate.ts).
 */
export const TICK = 1 / 30;

/**
 * The ticks a frame of `seconds` plays, from what the last frames left over (`carry`, under one tick): one for each
 * whole tick they hold together, the rest carried to the next frame. A frame counts up to MAX_FRAME, as frameSteps
 * does: past it (a stall, a load) the game slows rather than leap. `alpha` is how far the drawing stands between the
 * last two ticks, the carry over a tick.
 */
export function frameTicks(carry: number, seconds: number): { ticks: number; carry: number; alpha: number } {
  const total = carry + Math.max(0, Math.min(seconds, MAX_FRAME));
  // A hair under a whole tick counts as one: 1/30 added up in floats lands on 0.99999... of it.
  const ticks = Math.floor(total / TICK + 1e-9);
  const left = Math.max(0, total - ticks * TICK);
  return { ticks, carry: left, alpha: Math.min(1, left / TICK) };
}

// zIndex for things lying on the floor (pickups, burning ground): below every unit.
export const GROUND_Z = -100_000;

// Dev knobs: ?speed=8 runs the simulation 8× faster, ?t=600 starts at 10:00, ?god ignores monster hits,
// ?class=sorceress skips the character select, and with ?carry a Nightmare or Hell run starts as a class that finished the
// difficulty below (carryOver.ts, for the balance harness; ?carry=modest with a typical player's kit).
// ?noshadows and ?nolights turn off unit shadows and lighting, for comparison. ?res=1.5 holds the world's resolution
// at 1.5 device pixels per CSS pixel (no backbuffer cap, no stepping with the frame rate: renderScale.ts). ?perf shows
// the frame rate and the resolution in a corner (frameStats.ts).

/**
 * Whether this page reads the dev knobs from its address (HOR-8172, site.ts honoursKnobs): a dev build, or a page this
 * machine serves itself (localhost, 127.0.0.1, [::1]: the smoke gate's, the harness's, the replay service's). The
 * website, the beta at /next/, a candidate's page and the desktop app read none, so there every knob below (and ?phone,
 * ?nophone) is off whatever the address says. On an online page the knobs that change play are off on any build
 * (stopPlayKnobs).
 */
export let KNOBS_READ = honoursKnobs(location.href, import.meta.env.DEV);
let params = new URLSearchParams(KNOBS_READ ? location.search : '');

/** ?view=WxH as half-sizes, each 200-2000 world units; null when unset or out of that. */
export function viewParam(text: string | null): { halfW: number; halfH: number } | null {
  const m = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(text ?? '');
  if (!m) return null;
  const [halfW, halfH] = [Number(m[1]), Number(m[2])];
  return halfW >= 200 && halfW <= 2000 && halfH >= 200 && halfH <= 2000 ? { halfW, halfH } : null;
}
/** The knobs `params` sets; with none, every one off (OFF). */
function readKnobs(params: URLSearchParams) {
  return {
    speed: Math.min(Math.max(Math.floor(Number(params.get('speed'))) || 1, 1), 50),
    /**
     * ?view=533x300: the run's view (HOR-1650, Game.ts runView), half-sizes in world units, in place of the screen's as
     * each act begins: what a party agrees on, and what lets a harness play a phone's and a monitor's runs alike.
     */
    view: viewParam(params.get('view')),
    /** ?field=whole or ?field=light: the run's field policy (HOR-1650, monsterBank.ts FieldPolicy), in place of the device's. */
    field: (['whole', 'light'] as const).find((f) => f === params.get('field')) ?? null,
    /** ?lockstep: the run never waits on what this machine's art bank holds, as a party's (HOR-1650, monsterBank.ts lockstep). */
    lockstep: params.has('lockstep'),
    /** ?record: each act of a run records its input log (inputLog.ts, HOR-7086), kept on game.inputLogs. */
    record: params.has('record'),
    start: Math.max(0, Number(params.get('t')) || 0),
    god: params.has('god'),
    /**
     * ?cow: the cow portal opens where Griswold falls whatever the hero carries (HOR-375, cowLevel.ts); ?cow&t=280&god
     * reaches him soonest. In the dev console, `game.travel('farm')` goes straight into the farm.
     */
    cow: params.has('cow'),
    /** ?christmas: the Christmas event runs whatever the date (christmas.ts, HOR-9085), for testing it. */
    christmas: params.has('christmas'),
    /**
     * ?inifuss (HOR-1634, cainSearch.ts): the Search for Cain plays in a run that counts for no quest (this one: `inifuss` is
     * one of quests.ts PLAY_PARAMS), for testing it and for the smoke gate. Its credit is never given: the gibbet only
     * reports it. ?inifuss=scroll or ?inifuss=key gives the hero that item, as she comes into the camp or a run, if she carries
     * neither. ?inifuss=key&t=205&god reaches Rakanishu's stones soonest; in the dev console, `game.travel('tristram')`
     * goes straight to Tristram.
     */
    inifuss: params.has('inifuss') ? (params.get('inifuss') === 'scroll' ? ('scroll' as const) : params.get('inifuss') === 'key' ? ('key' as const) : ('armed' as const)) : null,
    /**
     * ?slots=10: the run has a continued run's slots (HOR-375: 8 on Nightmare, 10 on Hell), filled as it levels; with
     * ?difficulty=hell&t=1080, Hell's Act IV with a 10/10 build (perf).
     */
    slots: Math.min(MAX_SKILLS + 4, Math.max(0, Math.floor(Number(params.get('slots')) || 0))),
    cls: params.get('class'),
    /**
     * ?modpoints=10 (HOR-2581, skillModSave.ts): in a dev build, every class has that many skill modifier points to spend
     * in the skill window, till the book that gives them drops. Points it puts on a skill are written as used.
     */
    modPoints: Math.min(10, Math.max(0, Math.floor(Number(params.get('modpoints')) || 0))),
    /**
     * ?first=doubleSwing: a fresh run's first card (HOR-420) taken as that skill of the class's, any of them (an old
     * starting skill above the first tier too), so the run starts holding it without the card: for the video and terrain
     * tools (the beats' queries in tools/video, tools/terrain-shots.ts). Unset, or no skill of the class's: the card, as in
     * a player's run.
     */
    first: params.get('first'),
    /**
     * ?carry: the finished difficulty's kit; ?carry=modest a typical player's (carryOver.ts, HOR-271); ?carry=replay a
     * finished Normal's on Nightmare or Hell, the returning player's; ?carry=endgame a finished Hell's gear (HOR-483).
     */
    carry: params.has('carry') ? (params.get('carry') === 'modest' ? ('modest' as const) : params.get('carry') === 'replay' ? ('replay' as const) : params.get('carry') === 'endgame' ? ('endgame' as const) : ('finished' as const)) : null,
    /** ?replay: a Normal run with what a class that finished Normal carries (carryOver.ts replayNormal, HOR-416); ?replay=modest a typical player's. */
    replay: params.has('replay') ? (params.get('replay') === 'modest' ? ('modest' as const) : ('finished' as const)) : null,
    /**
     * ?terror=5 (HOR-558): with ?class=, a Terror tier 5 run at once, as the class's kept hero for the tiers (else the one
     * kept for Hell, else a level-1 hero), in Act `?act=` (1-5) or one at random. A test run: it changes nothing of the
     * save's ladder (tiers open, the best, the offers, the kept hero) and isn't saved to CONTINUE; its NEXT TIER goes on to
     * the next tier the same way. 0: off.
     */
    terror: Math.min(9999, Math.max(0, Math.floor(Number(params.get('terror')) || 0))),
    /**
     * ?siege (HOR-8155): with ?class=, a run of The Siege at once, as the class's kept hero (else a level-1 one);
     * ?siege=infernal The Infernal Siege's. A test run, as ?terror='s: nothing of it is saved, its best and The Infernal
     * Siege's opening neither. For the harness's measure of the pace (siege/pace.ts SIEGE_PACE). Null: off.
     */
    siege: params.has('siege') ? (params.get('siege') === 'infernal' ? ('infernal' as const) : ('siege' as const)) : null,
    /**
     * ?power=3 (HOR-993, the balance harness): monsters take this many times the damage, so the hero kills about that much
     * faster, for measuring what a faster player meets and finds. 1: off.
     */
    power: Math.max(0.1, Number(params.get('power')) || 1),
    /** ?mf=150 (HOR-993, the balance harness): Magic Find added to the hero's, for measuring the drops' quality. 0: off. */
    mf: Math.max(0, Number(params.get('mf')) || 0),
    /**
     * ?affixes=strong,fire (HOR-548): with ?terror=, the test run's affixes by their ids (terrorAffixes.ts AFFIXES), for a
     * typical or a worst-case roll; ?affixes= alone, none. Without it the tier's are rolled (by the harness's seed).
     */
    /** ?farm (HOR-551): with ?terror=, the Cow tier: the tier's run in the Moo Moo Farm, trippier with time. */
    farm: params.has('farm'),
    affixes: params.has('affixes') ? (params.get('affixes') ?? '').split(',').filter(Boolean) : null,
    terrorAct:Math.floor(Number(params.get('act'))) >= 1 && Math.floor(Number(params.get('act'))) <= 5 ? Math.floor(Number(params.get('act'))) - 1 : null,
    shadows: !params.has('noshadows'),
    lights: !params.has('nolights'),
    res: Number(params.get('res')) > 0 ? Math.min(Number(params.get('res')), 4) : null,
    /**
     * ?texturelimit=2048: plays as on a GPU whose largest texture is that many pixels a side (HOR-1001, textureLimit.ts):
     * the art is split and scaled to fit it, and a texture past it draws nothing, as such a GPU leaves it empty.
     */
    textureLimit: Number(params.get('texturelimit')) >= 64 ? Math.floor(Number(params.get('texturelimit'))) : null,
    /** ?webgl=1: a WebGL1 context, as a browser without WebGL2 (or Firefox resisting fingerprinting) gives (HOR-1001). */
    webgl1: params.get('webgl') === '1',
    /**
     * ?mana: mana as overdrive (HOR-570, overdrive.ts): Faster Cast Rate past base costs mana, and the blue globe drains
     * and refills. A prototype: off, nothing of it runs.
     */
    mana: params.has('mana'),
    /**
     * ?manakit=fcr or ?manakit=stacked: the balance harness's builds for tuning ?mana (HOR-570, matrix.ts --mana-kit),
     * with or without ?mana. Both add MANA_KIT_FCR Faster Cast Rate to her skills; fcr's pool has none of the gear's mana
     * behind it, stacked's has MANA_KIT_STACKED on top of the gear's. Unset, nothing changes.
     */
    /**
     * ?manacost=0.05&manaregen=2&manathrottle=0.1: overdrive.ts OVERDRIVE's scales for the run, for tuning ?mana with the
     * harness (matrix.ts --mana-cost, --mana-regen, --mana-throttle). Unset, OVERDRIVE's own.
     */
    manaScales: {
      costScale: Number(params.get('manacost')) || undefined,
      regenScale: Number(params.get('manaregen')) || undefined,
      throttle: Number(params.get('manathrottle')) || undefined,
    },
    manaKit: params.get('manakit') === 'fcr' ? ('fcr' as const) : params.get('manakit') === 'stacked' ? ('stacked' as const) : null,
    /**
     * ?merc=rogue (HOR-1680, the balance harness's matrix.ts --merc): the class has that hireling fighting for it as a run
     * starts, alive, hired free if it had none (hire.ts debugHire). Unset: the save's own, as Kashya hired them.
     */
    merc: (['rogue', 'desert', 'ironWolf', 'barbarian', 'frostGrump'] as const).find((type) => type === params.get('merc')) ?? null,
    /** ?mercpicks=jab,holyFreeze (HOR-1683, matrix.ts --merc desert:jab,holyFreeze): ?merc's picks; unset, his type's template. */
    mercPicks: params.get('mercpicks')?.split(',').filter(Boolean) ?? null,
    /**
     * ?mercranks=5 (HOR-2544, matrix.ts --merc-ranks 5): Charsi's three wares for the mercenary at that many ranks on the
     * save as the run's merc is brought in, those past the maximum as ranks past it (meta.ts debugMercRanks). Unset: the save's.
     */
    mercRanks: Math.max(0, Math.floor(Number(params.get('mercranks')) || 0)),
    /**
     * ?mercgear=endgame (HOR-2609, matrix.ts --merc-gear endgame): the run's merc dressed in the uniques players put on a
     * hireling for the Terror tiers (mercKit.ts debugMercGear). Unset: what the save has him wear.
     */
    mercGear: params.get('mercgear') === 'endgame' ? ('endgame' as const) : null,
    /** ?hireall (dev builds only, HOR-1686's review build): every type open at Kashya, with the gold to hire and resurrect. */
    hireAll: params.has('hireall'),
    /**
     * ?counts (dev builds only, HOR-2215: the balance gate's career, matrix.ts --career): the page's runs count for Cain's
     * quests as a player's do (Game.ts harnessCounts, harnessHand.ts), from its first. Anywhere else it's a play
     * parameter: the run counts for nothing.
     */
    counts: params.has('counts'),
    /**
     * ?thief (HOR-2552, thief.ts): the run has a treasure thief for sure, in the act it starts in, 5 s in (or ?thief=90,
     * that many seconds into it), whatever its roll would have been. The save's count of runs without one stays as it is.
     */
    thief: params.has('thief') ? Math.max(0, Number(params.get('thief')) || 5) : null,
    /**
     * ?shard (dev builds only, HOR-3194, shardView.ts): the next Worldstone Shard lies beside the hero from each act's
     * start, whatever its act or odds, and taking it counts. ?shards=N sets the save's shards found (0-10) as the game
     * opens, the wings with them taken away below ten: ?shards=10&t=1450&god meets Tyrael after Baal soonest.
     */
    shard: params.has('shard'),
    /**
     * ?chase (dev builds only, HOR-6135, Game.ts layChase): the ubers' rewards lie beside the hero as a run begins, a
     * Hellfire Torch of a class rolled over the seven, Annihilus and a Standard of Heroes, before anything in play drops them.
     */
    chase: params.has('chase'),
    /**
     * ?clone (dev builds only, HOR-406, clone.ts): a Terror tier's hero has the Diablo Clone waiting, as a Stone of Jordan
     * sold would have him, without one: he comes in the tier's first super unique's place. No Stone is spent on the chase
     * ledger. ?terror=10&clone&god&speed=4 meets him soonest.
     */
    clone: params.has('clone'),
    /**
     * ?keys (dev builds only, HOR-6157, pandemonium.ts): in a Terror tier the Countess, the Summoner and Nihlathak always
     * drop their keys, and one of each lies beside the hero as a run begins (Game.ts layChase). ?terror=10&keys&god&act=5
     * brings Nihlathak's soonest.
     */
    keys: params.has('keys'),
    /**
     * ?uber=matron, sands or furnace (HOR-6176, acts/pandemonium.ts): with ?terror=, that Pandemonium level's tier at once,
     * no key set spent: Matron's Den's Lilith, the Forgotten Sands' Duriel, the Furnace of Pain's Izual.
     * ?terror=10&uber=matron&god&speed=4 meets Lilith as the tenth wave.
     */
    uber: isUberLevel(params.get('uber')) ? (params.get('uber') as 'matron' | 'sands' | 'furnace') : null,
    /** ?uber=tristram (HOR-6185): with ?terror=, Uber Tristram's tier at once, no organ set spent. */
    finale: params.get('uber') === 'tristram',
    shards: params.has('shards') ? Math.min(10, Math.max(0, Math.floor(Number(params.get('shards'))) || 0)) : null,
    /**
     * ?autosell=magic, rare or both (dev builds only, HOR-1265: matrix.ts --autosell): AUTO SELL's setting as the page's
     * LOOT FILTER, its SELL lines (lootFilter.ts fromAutoSell), whatever the save's, so the balance harness measures its gold.
     */
    autoSell: (['magic', 'rare', 'both'] as const).find((setting) => setting === params.get('autosell')),
    /**
     * ?difficulty=nightmare (or hell, or 1 and 2): every new run on that difficulty, unlocked or not (difficulty.ts
     * debugDifficulty reads it, HOR-8172).
     */
    difficulty: params.get('difficulty'),
    /**
     * ?cain (dev builds only, HOR-1635): Deckard Cain freed in the save; ?cain=log fills his Quest Log with every state too
     * (Game.ts, questLog.ts devCainRecord, HOR-1637).
     */
    cain: params.has('cain') ? (params.get('cain') === 'log' ? ('log' as const) : ('free' as const)) : null,
  };
}

export type Knobs = ReturnType<typeof readKnobs>;

/** Every knob off: what a page that reads none plays with. */
const OFF: Knobs = readKnobs(new URLSearchParams());

/**
 * The knobs an online page keeps (HOR-8172): those that only change drawing or logging, as quests.ts PLAY_PARAMS leaves
 * them out: ?noshadows, ?nolights, ?res, ?texturelimit, ?webgl=1 and ?record. ?phone and ?nophone (PHONE: read before
 * the page knows it plays online, and played as a phone plays) and ?smoke (its own rule, site.ts exposesGame) stay too.
 * Every other knob changes what plays.
 */
export const DRAWING_KNOBS: readonly (keyof Knobs)[] = ['shadows', 'lights', 'res', 'textureLimit', 'webgl1', 'record'];

export const DEBUG = {
  ...readKnobs(params),
  /**
   * ?smoke: the running game is `game` in the console, as in a dev build, so the deploy's smoke gate (tools/smoke.ts,
   * HOR-512) can drive and read the very build it ships. Only on a page this machine serves itself (localhost,
   * 127.0.0.1, [::1]: site.ts exposesGame, HOR-8105), never the website, /next/ or the desktop app. Nothing else
   * changes: the knobs it plays with (?god, ?t=, ?class=) are read on such a page in any build (KNOBS_READ).
   */
  smoke: exposesGame(location.href, false),
};

/**
 * Re-reads this page's knobs from its address; a warm replay loader keeps this module evaluated across jobs, so each new
 * page calls it after setting the address, keeping DEBUG's identity for every importer.
 */
export function refreshConfig() {
  KNOBS_READ = honoursKnobs(location.href, import.meta.env.DEV);
  params = new URLSearchParams(KNOBS_READ ? location.search : '');
  const knobs = DEBUG as unknown as Record<string, unknown>;
  for (const key of Object.keys(knobs)) delete knobs[key];
  Object.assign(knobs, { ...readKnobs(params), smoke: exposesGame(location.href, false) });
}

/**
 * This page plays online from now on (online/page.ts openOnlinePage, HOR-8172): every knob that changes what plays is
 * off for good, on any build, a dev build's too, so no online run is ever played sped up, in god mode, from a later
 * start, on a tier or a difficulty the ticket didn't ask for, or with anything laid or freed in its save. The knobs
 * that only draw or log stay (DRAWING_KNOBS). An online page goes back to offline play only by reloading.
 */
export function stopPlayKnobs() {
  const knobs = DEBUG as Record<keyof Knobs, unknown>;
  for (const key of Object.keys(OFF) as (keyof Knobs)[]) if (!DRAWING_KNOBS.includes(key)) knobs[key] = OFF[key];
}

/**
 * Whether a device has a phone's memory to play in (HOR-93, HOR-2447): a finger for a pointer and either a small screen
 * (its short side at most 500 px) or a phone's or tablet's system, Android, iOS or iPadOS (whose Safari asks for a Mac's
 * page: a Mac with touch points). Tablets have the room on screen but a phone's memory, and kept the desktop's budgets:
 * an Android tablet lost its display four times in 12 minutes on them (HOR-2190).
 */
export function phoneMemory(device: { touch: boolean; shortSide: number; userAgent: string; platform: string; touchPoints: number }) {
  if (!device.touch) return false;
  if (device.shortSide <= 500) return true;
  return /Android|iPhone|iPad|iPod/.test(device.userAgent) || (device.platform === 'MacIntel' && device.touchPoints > 1);
}

/**
 * A phone, or a tablet (phoneMemory). iOS Safari reloads a tab that holds too much, GPU textures included, so a phone
 * keeps less monster art in memory (monsterBank.ts), goes without the stand-ins' art (Game.ts) and draws the world at a
 * lower RESOLUTION (HOR-93). Held sideways it's still a phone. ?phone and ?nophone force it either way, for testing, where
 * the page reads the dev knobs (KNOBS_READ).
 */
export const PHONE =
  params.has('phone') ||
  (!params.has('nophone') &&
    TOUCH &&
    phoneMemory({ touch: TOUCH, shortSide: Math.min(screen.width, screen.height), userAgent: navigator.userAgent, platform: navigator.platform, touchPoints: navigator.maxTouchPoints ?? 0 }));

/**
 * Device pixels per CSS pixel the world is drawn at, at most (the screen's own density caps it, and so does the
 * backbuffer's pixel budget, renderScale.ts, which also steps it down while frames don't keep up). A phone draws at 1.5,
 * or more where that would make a D2 pixel smaller than a device pixel: its view's short side is D2's 600 units across
 * a 375-430 px screen. About half the pixels of 2× to fill and hold, and the low-res art loses nothing.
 */
export const RESOLUTION = PHONE ? Math.min(2, Math.max(1.5, VIEW_HEIGHT / Math.min(screen.width, screen.height))) : 2;

/**
 * What a point of Energy adds to every spell element and to a physical spell (Player.energyDamage), by class, as D2's
 * charstats.txt gives each class its own yields a point (LifePerVitality, ManaPerMagic) (HOR-5407, the owner's "1% for
 * some, 2% for others"). The Necromancer's 1.5%: with D2's Corpse Explosion (HOR-5259) his deepest heroes clear in the
 * band at it on the wall (872 kills a minute predicted, 740 at 1%) and the DPS test (0.75 of the classes' middle at
 * Terror 100, 0.63 at 1%), and his spells, summons and Corpse Explosion all take it. Every other class's 1%: at 2%
 * (HOR-5342) the Sorceress cleared at 1,032, over the band's top, and the ladder's caster kits at 2.4-2.8 times the
 * median; at 1% she's at 916, inside it.
 */
export const ENERGY_DAMAGE = installedClasses<Record<ClassName, number>>({
  warlock: 0.015,
  amazon: 0.01,
  assassin: 0.01,
  barbarian: 0.01,
  druid: 0.01,
  necromancer: 0.015,
  paladin: 0.01,
  sorceress: 0.01,
});
/** A point of Energy's spell damage for a hero of `cls`: a hireling's by the class its kind is drawn from. */
export const energyDamageOf = (cls: string) => ENERGY_DAMAGE[cls as ClassName] ?? 0.01;

/** Telekinesis's levels, 5 as every passive (HOR-6654: its 3 kept it out of a maxed hero's re-draft, HOR-6645). */
export const TELEKINESIS_MAX = 5;
