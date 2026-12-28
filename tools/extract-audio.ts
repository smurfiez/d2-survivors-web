// Sound effects, each area's ambience and music → public/d2/audio.json + sounds/**/*.m4a + music/**/*.m4a (AAC, or
// PCM .wav without an encoder: encode.ts)
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { audioWritten, writeAudio } from './encode.ts';
import { SUMMONS } from './extract-classes.ts';
import { LOOP_SOUNDS, SCENERY_SOUNDS } from './scenery-sounds.ts';
import { MONSTERS } from './extract-units.ts';
import { areaKey } from '../src/game/areas.ts';
import { BLOW_SOUNDS, impactKey, isHitClass, swingKey, type HitClass } from '../src/game/hitClass.ts';
import type { AudioManifest, Environ } from '../src/game/audio.ts';
import { monsterSkillKey, type MonsterCatalog, type MonsterMissileInfo } from '../src/game/catalog.ts';
import { VOICE_LINES, voiceKey, type VoiceMoment } from '../src/game/voice.ts';
import { CLASS_STEPS, STEP_GROUNDS, stepKey } from '../src/game/footsteps.ts';
import { CHAR_CLASSES, decodedOrSkip, skillId, type Context } from './lib.ts';
import { readStrings } from './tbl.ts';
import { decodeWav, durationOf } from './wav.ts';

type Variant = AudioManifest['sounds'][string]['variants'][number];

// D2 counts time in frames, 25 a second (soundenviron.txt's Event Delay).
const D2_FPS = 25;

// Every class skill's sounds are extracted, keyed by skillId(name): its stsound (or, for the Barbarian's skills, which
// name theirs only for their own class, stsoundclass) and dosound play on cast; its
// missile's TravelSound and HitSound (or ProgSound) follow.

// Pickup kind → misc.txt code; gold makes its drop sound, the rest their use sound.
const PICKUPS: Record<string, { code: string; column: string }> = {
  gold: { code: 'gld', column: 'dropsound' },
  potion: { code: 'hp1', column: 'usesound' },
  rejuvenation: { code: 'rvs', column: 'usesound' },
  scroll: { code: 'tsc', column: 'usesound' },
};

// Sounds no table points at: the UI's, and the ones D2 hardcodes into object and item code. (Each class's own hit and
// death, <class>_hit_1 and <class>_death_1, and its spoken lines (voice.ts) are added per class.)
const NAMED: Record<string, string> = {
  levelUp: 'cursor_level_up',
  click: 'cursor_button_click',
  'item.flippy': 'item_flippy',
  // D2 has no sound for uniques landing; this is the chime its quest items (the Horadric Cube) make.
  'item.unique': 'item_rare',
  'pickup.chest': 'object_chest_large',
  'barrel.death': 'object_wood_break_1',
  'urn.death': 'object_urn_break_1',
  // The hero's kick landing (KK, kick.ts), as it opens a barrel or urn.
  kick: 'weapon_kick_1',
  boss: 'cursor_hostile',
  'diablo.yell': 'diablo_yell',
  // Cursed monsters put Amplify Damage on you (states.txt onsound).
  'curse.amplify': 'necromancer_amplifydamage',
  // Oblivion Knights put Decrepify on you.
  'curse.decrepify': 'necromancer_decrepify',
  // Charsi as her trade window opens ("Greetings", "Good to see you") and closes: she has no farewell of her own in
  // sounds.txt, so it's her "Good day".
  'charsi.greeting': 'charsi_greeting_1',
  'charsi.farewell': 'charsi_greeting_time_2',
  // Charsi's Forge (HOR-6256): her own hammer on her anvil as she works in the camp, at every try; the Hellforge's flash
  // as a temper takes; the Hellforge Hammer's blow on the Hellforge's try.
  'forge.temper': 'charsi_work',
  'forge.took': 'quest_hellforge_flash_1',
  'forge.hellforge': 'quest_hellforge_smash',
  // The other acts' smiths by their act's portal (HOR-489, src/game/smith.ts), greeting and farewell as Charsi's: none
  // has a farewell of its own in sounds.txt, so it's each one's "Good day". Halbu has no "Good day": he greets with his
  // greeting's pair ("Hello", "Hail to you") and takes his leave with "Hail to you". Larzuk greets "At your service".
  'fara.greeting': 'fara_greeting_1',
  'fara.farewell': 'fara_greeting_time_2',
  'hratli.greeting': 'hratli_greeting_1',
  'hratli.farewell': 'hratli_greeting_time_2',
  'halbu.greeting': 'halbu_greeting_1',
  'halbu.farewell': 'halbu_greeting_2',
  'larzuk.greeting': 'larzuk_greeting_inactive_2',
  'larzuk.farewell': 'larzuk_greeting_1',
  // Nihlathak's Corpse Explosion (NihlathakCorpseExplosion's tgtsound), which no monster sound set has.
  'nihlathak.corpseExplosion': 'necromancer_corpseexp_1',
};

/**
 * The Search for Cain's and Cain's quests' sounds (HOR-1632), which D2 plays from its quest and object code: a quest
 * done (the Quest Log's chime), each Cairn Stone lighting and the five lit, the gibbet dropping open and hitting the
 * ground. Not in `run`: nothing plays them yet. The quest items' own sounds are the drops' and pickups' already:
 * item_book is drop.book, item_scroll drop.scroll and pickup.scroll, item_potion_drink pickup.potion.
 */
export const QUEST_NAMED: Record<string, string> = {
  'quest.done': 'cursor_questdone',
  'cairn.stone1': 'cairn_stone_1',
  'cairn.stone2': 'cairn_stone_2',
  'cairn.stone3': 'cairn_stone_3',
  'cairn.stone4': 'cairn_stone_4',
  'cairn.stone5': 'cairn_stone_5',
  'cairn.success': 'cairn_success',
  'gibbet.drop': 'object_gibbet_drop',
  'gibbet.impact': 'object_gibbet_impact',
};

/**
 * Each class's Search for Cain lines (HOR-1632), d2speech.mpq's, filed and owned as its VOICE_LINES are
 * (voice.<class>.<moment>, so loadVoice fetches them with the rest): finding the Tree of Inifuss, the Cairn Stones and
 * Tristram, and freeing Cain. Kept here, not in src/game/voice.ts, until the game speaks them.
 */
export const QUEST_VOICE_LINES: Record<string, (c: string) => string[]> = {
  act1FindTree: (c) => [`${c}_act1_find_tree`],
  act1FindCairn: (c) => [`${c}_act1_find_cairn`],
  act1FindTristram: (c) => [`${c}_act1_find_tristram`],
  act1RescueCain: (c) => [`${c}_act1_rescue_cain`],
};

// Class skill sounds D2 plays from code rather than naming them in skills.txt or missiles.txt; owned by their class.
const CLASS_NAMED: Record<string, Record<string, string>> = {
  necromancer: {
    'corpseExplosion.hit': 'necromancer_corpseexp_1',
    'poisonDagger.hit': 'impact_poison_1',
  },
  // Grim Ward names its sound only as its target's (tgtsound), played as the totem rises.
  barbarian: {
    'grimWard.cast': 'barbarian_grimward_1',
  },
  // Her claws' and kicks' impacts, her charge-ups (Phoenix Strike's are none.wav in D2, so it borrows Cobra Strike's),
  // Cloak of Shadows (no stsound), the Shadow Warrior's own voice set (skills.txt names only its summon), and what her
  // sentries fire through monster skills.
  assassin: {
    'assassin.claw': 'impact_claw_1',
    'assassin.kick': 'assassin_kick_1',
    'tigerStrike.charge': 'assassin_chargeup_tiger_1',
    'royalStrike.charge': 'assassin_chargeup_cobra_1',
    'cloakOfShadows.cast': 'assassin_cloakofdarkness',
    'psychicHammer.hit': 'paladin_holybolt_impact_1',
    'fireTrauma.hit': 'sorceress_firebolt_impact_1',
    'fistsOfFire.hit': 'sorceress_firebolt_impact_1',
    'bladesOfIce.hit': 'impact_cold_1',
    'shockField.travel': 'assassin_staticfield',
    'chargedBoltSentry.fire': 'sorceress_chargedbolt_1',
    'lightningSentry.fire': 'sorceress_lightning_1',
    'deathSentry.fire': 'sorceress_lightning_1',
    'deathSentry.hit': 'necromancer_corpseexp_1',
    'infernoSentry.fire': 'sorceress_inferno',
    'shadowWarrior.attack': 'assassin_shadow_kick_1',
    'shadowWarrior.hit': 'assassin_shadow_hit_1',
    'shadowWarrior.death': 'assassin_shadow_death_1',
    'shadowWarrior.spawn': 'assassin_summon',
  },
};

// Game track → soundenviron.txt area, whose Song is the sounds.txt entry for the music. One wilderness per act.
const MUSIC: Record<string, string> = {
  act1: 'ESOUNDENVIRON_WILDERNESS',
  act2: 'ESOUNDENVIRON_DESERT',
  act3: 'ESOUNDENVIRON_JUNGLE',
  act4: 'ESOUNDENVIRON_MESA',
  act5: 'ESOUNDENVIRON_BARRICADE',
  town: 'ESOUNDENVIRON_TOWN_1',
  tristram: 'ESOUNDENVIRON_TRISTRAM',
  diablo: 'ESOUNDENVIRON_DIABLO_LAIR',
  baal: 'ESOUNDENVIRON_BAALTHRONE',
};

// A monster sound set's events → monsounds.txt columns.
const MONSTER_SOUND_COLUMNS: Record<string, string> = {
  attack1: 'Attack1',
  weapon1: 'Weapon1',
  attack2: 'Attack2',
  weapon2: 'Weapon2',
  hit: 'HitSound',
  death: 'DeathSound',
  skill1: 'Skill1',
  skill2: 'Skill2',
  skill3: 'Skill3',
  skill4: 'Skill4',
  neutral: 'Neutral',
  // What a monster plays as it comes in (HOR-4948): a loop for as long as it's there (a swarm's hum, a will-o'-wisp's)
  // where sounds.txt loops it, else once; and the Fallen's scream as it flees.
  init: 'Init',
  flee: 'Flee',
};

/**
 * A sounds.txt row's Falloff (0–4: how far it's heard, soundSpace.ts FALLOFF) and Priority (0–255: which sounds keep
 * their voices when all are in use), as the game places a sound (HOR-4947).
 */
function placing(row: Record<string, string>) {
  return { falloff: Number(row.Falloff) || 0, priority: Number(row.Priority) || 0 };
}

/** sounds.txt FileName is relative to one of these, depending on whether it's an effect, speech or music. */
const SOUND_ROOTS = ['data\\global\\sfx\\', 'data\\local\\sfx\\', 'data\\global\\music\\'];

/** The files written so far, each once: by sounds.txt FileName its variant (null: missing or unreadable), and lengths. */
interface Written {
  variants: Map<string, Variant | null>;
  /** Each written file's length in seconds. */
  lengths: Map<string, number>;
}

export async function extractAudio(ctx: Context) {
  rmSync(join(ctx.out, 'sounds'), { recursive: true, force: true });
  rmSync(join(ctx.out, 'music'), { recursive: true, force: true });

  // Every file but the monster catalog's goes to the encoder first: beside the other steps (lanes.ts), that's while
  // the monsters are still being read. Then, with the catalog and its missiles, the whole manifest in its order, with
  // only their files left to write.
  const files: Written = { variants: new Map(), lengths: new Map() };
  collect(ctx, files, null, null);
  const catalog = await ctx.input<MonsterCatalog>('monster-catalog');
  const monsterMissiles = await ctx.input<Record<string, MonsterMissileInfo>>('monster-missiles');
  const manifest = collect(ctx, files, catalog, monsterMissiles);

  ctx.writeManifest('audio', manifest);
  await audioWritten();
  const written = [...files.variants.values()].filter((entry) => entry !== null);
  const bytes = writtenBytes(ctx.out, written.map(({ file }) => file));
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
  console.log(
    `audio: ${Object.keys(manifest.sounds).length} sounds, ${Object.keys(manifest.ambience!.environs).length} ambiences, ${Object.keys(manifest.music).length} tracks, ${written.length} files; sounds ${mb(bytes.sounds)}, music ${mb(bytes.music)}`,
  );
}

/**
 * The bytes of the sounds and the music written under `out`, for the step's log line. A file gone by then (removed
 * after it was written, an antivirus perhaps, or an encode that failed: audioWritten) is left out by name (lib.ts
 * decodedOrSkip) and counts nothing, as the game plays a missing file as silence: a log line never stops the setup
 * (HOR-5711). The disk's other failures still do.
 */
export function writtenBytes(out: string, written: string[]) {
  const bytes = { sounds: 0, music: 0 };
  for (const file of written) {
    try {
      bytes[file.startsWith('music/') ? 'music' : 'sounds'] += statSync(join(out, file)).size;
    } catch (error) {
      if ((error as { code?: unknown }).code !== 'ENOENT') throw error;
      decodedOrSkip(file, () => {
        throw new Error('gone after it was written');
      });
    }
  }
  return bytes;
}

/**
 * The manifest, writing each file it names that isn't yet (`files`), with what the monster catalog and its missiles
 * add (extract-monsters.ts and extract-missiles.ts), or without, given none.
 */
function collect(
  ctx: Context,
  files: Written,
  catalog: MonsterCatalog | null,
  monsterMissiles: Record<string, MonsterMissileInfo> | null,
): AudioManifest {
  const sounds = ctx.readTable('data\\global\\excel\\sounds.txt');
  const byName = new Map(sounds.map((row, i) => [row.Sound, i]));
  const table = (name: string) => ctx.readTable(`data\\global\\excel\\${name}.txt`);
  const manifest: AudioManifest = { sounds: {}, music: {}, drops: {} };
  const { variants: written, lengths } = files;

  /** Writes one sounds.txt file under `folder` as AAC (encode.ts), once. */
  const writeFile = (folder: 'sounds' | 'music', fileName: string) => {
    if (written.has(fileName)) return written.get(fileName)!;
    let entry: Variant | null = null;
    // D2R's are FLAC, decoded as they're read (casc/archives.ts soundWav): one that doesn't decode is left out, as one
    // the install lacks (HOR-3089).
    const data = decodedOrSkip(fileName, () => SOUND_ROOTS.map((root) => ctx.archives.read(root + fileName)).find(Boolean));
    if (data) {
      try {
        const pcm = decodeWav(data);
        const base = `${folder}/${fileName.toLowerCase().replace(/\\/g, '/').replace(/\.wav$/, '')}`;
        mkdirSync(dirname(join(ctx.out, base)), { recursive: true });
        const file = `${base}.${writeAudio(pcm, join(ctx.out, base), folder === 'music' ? 'music' : 'sound')}`;
        entry = { file };
        lengths.set(file, durationOf(pcm));
        if (pcm.loop && pcm.loop[1] > pcm.loop[0]) {
          // To the microsecond, well under a sample, so a loop's seam lands where D2 put it.
          const at = (frame: number) => Math.round((frame / pcm.sampleRate) * 1e6) / 1e6;
          entry.loop = [at(pcm.loop[0]), Math.min(at(pcm.loop[1]), durationOf(pcm))];
        }
      } catch (e) {
        console.warn(`skip ${fileName}: ${(e as Error).message}`);
      }
    } else {
      console.warn(`missing sound ${fileName}`);
    }
    written.set(fileName, entry);
    return entry;
  };

  /** A sounds.txt entry plus the rest of its group (Group Size), minus the none.wav placeholders. */
  const group = (name: string) => {
    const at = byName.get(name);
    if (at === undefined) return [];
    const size = Math.max(1, Number(sounds[at]['Group Size']) || 1);
    return sounds.slice(at, at + size).filter((row) => row.FileName && row.FileName !== 'none.wav');
  };

  /** These sounds.txt entries' rows with the rest of their groups. */
  const rowsOf = (...names: (string | undefined)[]) =>
    // Groups can overlap (taunt_1's group already holds taunt_2), so keep each file once.
    [...new Map(names.filter((n): n is string => !!n && n !== 'none').flatMap(group).map((r) => [r.FileName, r])).values()];

  const add = (key: string, ...names: (string | undefined)[]) => addRows(key, rowsOf(...names));
  /**
   * Marks `key` as one that loops for as long as its source is there (sounds.txt Loop, HOR-4948): an object's fire, a
   * monster's Init. Its whole file loops where D2 gives no sustain loop.
   */
  const looping = (key: string) => {
    const def = manifest.sounds[key];
    if (!def) return;
    def.loops = true;
    def.variants = def.variants.map((v) => ({ ...v, loop: v.loop ?? [0, lengths.get(v.file)!] }));
  };
  const loops = (name: string | undefined) => !!name && sounds[byName.get(name) ?? -1]?.Loop === '1';
  const addRows = (key: string, rows: Record<string, string>[]) => {
    const variants = rows.map((row) => writeFile('sounds', row.FileName)).filter((v) => v !== null);
    if (variants.length === 0) return;
    // sounds.txt volume is 0–255; a group shares its first entry's, and its Falloff and Priority (HOR-4947).
    manifest.sounds[key] = { volume: Number(rows[0].Volume) / 255, variants, ...placing(rows[0]) };
  };

  // Each class's sounds load only with that class, so the manifest lists which keys are whose.
  const owned: Record<string, string[]> = {};
  const own = (cls: string, ...keys: string[]) => (owned[cls] ??= []).push(...keys.filter((k) => manifest.sounds[k]));
  const skills = table('skills');
  const missiles = table('missiles');
  const missile = (name: string | undefined) => (name ? missiles.find((m) => m.Missile === name) : undefined);
  for (const skill of skills) {
    const cls = CHAR_CLASSES[skill.charclass];
    if (!cls) continue;
    const id = skillId(skill.skill);
    add(`${id}.cast`, skill.stsound || skill.stsoundclass);
    add(`${id}.do`, skill.dosound);
    // A missile that only spawns others (Fire Wall's maker, Frozen Orb's orb) sounds like its first child.
    const m = missile(skill.srvmissile || skill.srvmissilea);
    const child = missile(m?.SubMissile1);
    add(`${id}.travel`, m?.TravelSound || child?.TravelSound);
    add(`${id}.hit`, m?.HitSound || m?.ProgSound);
    own(cls, `${id}.cast`, `${id}.do`, `${id}.travel`, `${id}.hit`);
  }
  // Each class's lines (voice.ts) come from d2speech.mpq and d2xtalk.mpq, which the player may not have: an install
  // without them, or a line it lacks, just has none, without a word.
  const spoken = (row: Record<string, string>) => SOUND_ROOTS.some((root) => ctx.archives.has(root + row.FileName));
  for (const cls of Object.values(CHAR_CLASSES)) {
    add(`${cls}.hit`, `${cls}_hit_1`);
    add(`${cls}.death`, `${cls}_death_1`);
    own(cls, `${cls}.hit`, `${cls}.death`);
    for (const [moment, lines] of Object.entries(VOICE_LINES)) {
      const key = voiceKey(cls, moment as VoiceMoment);
      addRows(key, rowsOf(...lines(cls)).filter(spoken));
      own(cls, key);
    }
    for (const [moment, lines] of Object.entries(QUEST_VOICE_LINES)) {
      const key = `voice.${cls}.${moment}`;
      addRows(key, rowsOf(...lines(cls)).filter(spoken));
      own(cls, key);
    }
    // Her footsteps on each ground (HOR-4950), running: her class's set, light, medium or heavy, as Game.exe gives it
    // (sounds.txt light_run_dirt_1 and its group of four...).
    const weight = CLASS_STEPS[cls as keyof typeof CLASS_STEPS];
    for (const ground of weight ? STEP_GROUNDS : []) {
      add(stepKey(weight, ground), `${weight}_run_${ground}_1`);
      own(cls, stepKey(weight, ground));
    }
  }
  for (const [cls, named] of Object.entries(CLASS_NAMED)) {
    for (const [key, name] of Object.entries(named)) {
      add(key, name);
      own(cls, key);
    }
  }
  manifest.classes = owned;

  const monstats = table('monstats');
  const monsounds = table('monsounds');
  for (const [kind, id] of Object.entries(MONSTERS)) {
    const sound = monsounds.find((s) => s.Id === monstats.find((m) => m.Id === id)?.MonSound);
    if (!sound) continue;
    add(`${kind}.hit`, sound.HitSound);
    add(`${kind}.death`, sound.DeathSound);
  }

  // Every catalog monster's sound set as mon.<monsounds Id>.<event>, and its missiles' as missile.<name>.travel/.hit.
  // The game fetches these with the act that needs them.
  for (const id of Object.keys(catalog?.sounds ?? {})) {
    const row = monsounds.find((s) => s.Id === id);
    if (!row) continue;
    for (const [event, column] of Object.entries(MONSTER_SOUND_COLUMNS)) add(`mon.${id}.${event}`, row[column]);
    if (loops(row.Init)) looping(`mon.${id}.init`);
  }
  // Monster skills' cast sounds (skills.txt stsound) as mon.<monsounds Id>.cast.<skill> (Diablo's diablo_laser_cast is
  // mon.diablo.cast.diablight), so they come and go with the monster's own sound set.
  for (const monster of Object.values(catalog?.monsters ?? {})) {
    if (!monster.sound) continue;
    for (const { skill } of monster.skills) {
      const sound = skills.find((s) => s.skill === skill)?.stsound;
      if (sound) add(`mon.${monster.sound}.cast.${monsterSkillKey(skill)}`, sound);
    }
  }
  for (const [name, info] of Object.entries(monsterMissiles ?? {})) {
    const row = missiles.find((m) => m.Missile === name);
    if (info.travelSound) add(info.travelSound, row?.TravelSound);
    if (info.hitSound) add(info.hitSound, row?.HitSound);
  }

  // Summons speak with their monsounds.txt sounds, keyed by classes.json unit (skeleton.attack, clayGolem.death) and
  // owned by the class whose skill summons them. Keys a monster already has (the Skeleton's hit and death) stay shared.
  const summoner = new Map(skills.filter((s) => s.summon).map((s) => [s.summon.toLowerCase(), CHAR_CLASSES[s.charclass]]));
  for (const [unit, id] of Object.entries(SUMMONS)) {
    const cls = summoner.get(id);
    const sound = monsounds.find((s) => s.Id === monstats.find((m) => m.Id.toLowerCase() === id)?.MonSound);
    if (!cls || !sound) continue;
    const named: [string, string][] = [
      ['attack', sound.Attack1 || sound.Weapon1],
      ['hit', sound.HitSound],
      ['death', sound.DeathSound],
      ['spawn', sound.Skill1],
      // A fire golem's fire, as long as it stands (HOR-4948).
      ['init', sound.Init],
    ];
    for (const [suffix, name] of named) {
      const key = `${unit}.${suffix}`;
      if (manifest.sounds[key]) continue;
      add(key, name);
      if (suffix === 'init' && loops(name)) looping(key);
      own(cls, key);
    }
  }

  // Bosses' taunts (monster_bloodraven_taunt_1, …) by name: taunt.bloodraven, taunt.smith, taunt.diablo.
  const taunts = new Map<string, string[]>();
  for (const { Sound } of sounds) {
    const match = /^monster_(\w+?)_taunt_\d+$/.exec(Sound);
    if (match) taunts.set(match[1], [...(taunts.get(match[1]) ?? []), Sound]);
  }
  for (const [who, names] of taunts) add(`taunt.${who}`, ...names);

  const misc = table('misc');
  for (const [kind, { code, column }] of Object.entries(PICKUPS)) add(`pickup.${kind}`, misc.find((r) => r.code === code)?.[column]);
  for (const [key, name] of Object.entries(NAMED)) add(key, name);
  for (const [key, name] of Object.entries(QUEST_NAMED)) add(key, name);
  // The shrines', lights' and red portal's (scenery-sounds.ts), which share files with the classes' skills: the
  // exploding shrine's Fire Ball is the Sorceress's. Before HOR-310 the scenery wrote copies of its own.
  for (const [key, name] of Object.entries(SCENERY_SOUNDS)) add(key, name);
  for (const key of Object.keys(LOOP_SOUNDS)) looping(key);

  // A weapon blow's swing and impact by its hit class (hitClass.ts, HOR-768), and every weapon's hit class (weapons.txt
  // "hit class") by its English name, as the drops are. The game fetches a hit class's two with the weapon in hand.
  for (const [hitClass, { swing, impact }] of Object.entries(BLOW_SOUNDS)) {
    add(swingKey(hitClass as HitClass), swing);
    add(impactKey(hitClass as HitClass), impact);
  }
  const strings = readStrings(ctx.archives);
  manifest.weapons = {};
  for (const row of table('weapons')) {
    const name = strings.get(row.namestr)?.toLowerCase();
    const hitClass = row['hit class'];
    if (name && isHitClass(hitClass)) manifest.weapons[name] ??= hitClass;
  }

  // Every base item's landing sound, by its English name (excel names are internal: "Cap/hat"), so any base the game adds is covered.
  for (const row of [...table('armor'), ...table('weapons'), ...misc]) {
    const name = strings.get(row.namestr)?.toLowerCase();
    if (!name || !row.dropsound || manifest.drops[name]) continue;
    const key = `drop.${row.dropsound.replace(/^item_/, '')}`;
    if (!manifest.sounds[key]) add(key, row.dropsound);
    if (manifest.sounds[key]) manifest.drops[name] = { sound: key, frame: Number(row.dropsfxframe) || 0 };
  }
  // What every run plays whatever its class and act, loaded as it starts. The rest waits for whoever needs it: the
  // menus' click, the class's sounds, the act's monsters and bosses (taunts, Diablo's yell), each area's ambience.
  const run = [
    ...Object.keys(PICKUPS).map((kind) => `pickup.${kind}`),
    ...Object.keys(NAMED).filter((key) => key !== 'click' && key !== 'diablo.yell'),
    ...Object.keys(SCENERY_SOUNDS),
    ...new Set(Object.values(manifest.drops).map((drop) => drop.sound)),
  ];
  manifest.run = run.filter((key) => manifest.sounds[key]);

  // Each area's ambience, as D2 plays it under the music: levels.txt SoundEnv → its soundenviron.txt row's Day
  // Ambience loop and Day Event one-shots (a sounds.txt group, each with its own volume), one every Event Delay frames
  // at most. Areas are filed per act by their English name and their internal one (levels.txt LevelName), and a
  // multi-level area also under its name without " Level 1".
  const environs = table('soundenviron');
  const soundByIndex = new Map(sounds.map((row) => [row.Index, row]));
  const ambience: NonNullable<AudioManifest['ambience']> = { environs: {}, areas: [], acts: [] };
  const environ = (handle: string) => {
    const id = handle.replace(/^ESOUNDENVIRON_/, '').toLowerCase();
    if (ambience.environs[id]) return id;
    const row = environs.find((e) => e.Handle === handle);
    if (!row) return undefined;
    const env: Environ = { delay: Number(row['Event Delay']) / D2_FPS };
    // The ground its floor sounds of where a tile says nothing (HOR-4950): Material 1, 1-6 (footsteps.ts STEP_GROUNDS).
    const material = Number(row['Material 1']);
    if (material >= 1 && material <= STEP_GROUNDS.length) env.material = material;
    // Its ambience loop under the given column, filed under `key`: the whole file loops where D2 gives no sustain loop;
    // saying so exactly lets the game skip any padding a browser leaves after a decoded M4A's last sample.
    const loopOf = (column: string, key: string) => {
      const loop = soundByIndex.get(row[column]);
      if (loop) add(key, loop.Sound);
      const sound = manifest.sounds[key];
      if (!sound) return undefined;
      sound.variants = sound.variants.map((v) => ({ ...v, loop: v.loop ?? [0, lengths.get(v.file)!] }));
      return key;
    };
    // Its one-shot events under the given column (a sounds.txt group, each with its own volume), filed under `key`.
    const eventsOf = (column: string, key: string) => {
      const event = soundByIndex.get(row[column]);
      const variants = (event ? group(event.Sound) : []).flatMap((r) => {
        const variant = writeFile('sounds', r.FileName);
        return variant ? [{ ...variant, volume: Number(r.Volume) / 255 }] : [];
      });
      if (variants.length === 0) return undefined;
      manifest.sounds[key] = { volume: 1, variants };
      return key;
    };
    env.loop = loopOf('Day Ambience', `ambience.${id}`);
    env.events = eventsOf('Day Event', `ambience.${id}.event`);
    // Its night (HOR-4949), where it differs from its day: the wilderness's crickets, the desert's and jungle's nights.
    if (row['Night Ambience'] !== row['Day Ambience']) env.night = loopOf('Night Ambience', `ambience.${id}.night`);
    if (row['Night Event'] !== row['Day Event']) env.nightEvents = eventsOf('Night Event', `ambience.${id}.night.event`);
    // Its song (HOR-4949), by its sounds.txt name less "music_" (monastery, kurast_sewer, xicecaves): the act's own
    // track gives way to it there.
    const song = soundByIndex.get(row.Song);
    const songFile = song && writeFile('music', song.FileName);
    if (song && songFile) {
      const name = song.Sound.replace(/^music_/, '');
      manifest.music[name] ??= { file: songFile.file, volume: Number(song.Volume) / 255 };
      env.song = name;
    }
    ambience.environs[id] = env;
    return id;
  };
  for (const level of table('levels')) {
    const act = Number(level.Act);
    const env = level.SoundEnv && level.SoundEnv !== '0' && environs.find((e) => e.Index === level.SoundEnv);
    if (!level.Id || !env || !(act >= 0)) continue;
    const id = environ(env.Handle);
    if (!id) continue;
    const areas = (ambience.areas[act] ??= {});
    const names = [strings.get(level.LevelName), level.LevelName].filter((n): n is string => !!n).map(areaKey);
    for (const name of names) areas[name] ??= id;
    for (const name of names) areas[name.replace(/ level 1$/, '')] ??= id;
  }

  // Music stays 22 kHz stereo (the tracks have real stereo width, so mono or a lower rate would lose too much), as AAC.
  for (const [track, handle] of Object.entries(MUSIC)) {
    const env = environs.find((e) => e.Handle === handle);
    const song = soundByIndex.get(env?.Song ?? '');
    const entry = song && writeFile('music', song.FileName);
    if (entry) manifest.music[track] = { file: entry.file, volume: Number(song.Volume) / 255 };
    // A zone none of an act's areas match gets the act's wilderness.
    const act = /^act(\d)$/.exec(track);
    const id = act && environ(handle);
    if (act && id) ambience.acts[Number(act[1]) - 1] = id;
  }
  manifest.ambience = ambience;
  return manifest;
}
