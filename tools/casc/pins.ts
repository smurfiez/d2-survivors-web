// 1.14's values where D2R's files differ from 1.14's in a way the extraction would carry into the game (HOR-493,
// docs/design/2026-10-18-d2r-tables.md). Hand-written, each naming its file and record: never 1.14's tables or a diff
// that rebuilds them. tools/casc/archives.ts and tables.ts apply them to what a D2R install serves.
import type { TablePins } from './tables.ts';

/** The sounds whose 1.14 WAV loops the whole file (a smpl loop from 0), by sounds.txt FileName without `.wav`. */
const WHOLE_LOOPS = [
  'quest\\anyaicevent', 'quest\\ball1', 'monster\\scimitar\\loop', 'ambient\\event\\frog5', 'monster\\andariel\\fireloop',
  'monster\\andariel\\quakeloop', 'monster\\bloodraven\\deatheffectloop', 'monster\\compellingorb\\loop',
  'monster\\countess\\mistloop', 'monster\\fingermage\\fingerbolt', 'monster\\hawknest\\loop1', 'monster\\mephisto\\loop',
  'monster\\mosquito\\loop', 'skill\\assassin\\staticfield', 'skill\\druid\\boulderloop2', 'skill\\druid\\hurricane',
  'skill\\druid\\tornado', 'object\\arcanerune', 'object\\teleportationpad', 'object\\fountainloop', 'object\\fire2',
  'object\\fire4', 'object\\fire5', 'object\\fire6', 'object\\hellbrazierloop', 'object\\gidbinndecoy',
  'object\\poisonloopmedium2', 'object\\snakewomanloop', 'object\\xhellgate', 'object\\xportal',
  ...['catacombs', 'cave', 'crypt', 'desertday', 'desertnight', 'harem', 'lava', 'creepywind', 'rain2', 'sewer', 'tomb', 'town3day'].map(
    (scene) => `ambient\\scene\\${scene}`,
  ),
];

/**
 * The sounds whose 1.14 WAV has a sustain loop (its smpl chunk), by sounds.txt FileName without `.wav`, and the
 * sample frame at 22,050 Hz the loop starts on. Each loops to its end. D2R's FLACs carry no loop, and sounds.txt's
 * Block 1 is not it for every one (Blessed Hammer's is a sample off; the Finger Mage's bolt and Whirlwind's differ).
 */
export const SOUND_LOOPS: Record<string, number> = {
  ...Object.fromEntries(WHOLE_LOOPS.map((file) => [file, 0])),
  'quest\\staffloop': 25280,
  'skill\\amazon\\coldarrow1': 26302,
  'skill\\amazon\\coldarrow2': 22230,
  'skill\\amazon\\coldarrow3': 25722,
  'skill\\amazon\\firearrow1': 22119,
  'skill\\amazon\\firearrow2': 19903,
  'skill\\amazon\\firearrow3': 20415,
  'skill\\amazon\\magicarrow1': 7214,
  'skill\\amazon\\magicarrow2': 8880,
  'skill\\amazon\\magicarrow3': 9084,
  'skill\\barbarian\\whirlwind1': 44009,
  'skill\\druid\\arcticblast': 23433,
  'skill\\druid\\volcano': 20327,
  'skill\\necromancer\\bonespirit1': 27045,
  'skill\\necromancer\\bonespirit2': 31828,
  'skill\\necromancer\\bonespirit3': 22898,
  'skill\\paladin\\hammerlaunch1': 20656,
  'skill\\paladin\\hammerlaunch2': 20656,
  'skill\\paladin\\hammerlaunch3': 20656,
  'skill\\paladin\\holybolt1': 26537,
  'skill\\paladin\\holybolt2': 27948,
  'skill\\paladin\\holybolt3': 25046,
  'skill\\sorceress\\chargedbolt1': 14427,
  'skill\\sorceress\\fireball1': 24309,
  'skill\\sorceress\\fireball2': 15168,
  'skill\\sorceress\\fireball3': 15650,
  'skill\\sorceress\\firebolt1': 29707,
  'skill\\sorceress\\firebolt2': 27256,
  'skill\\sorceress\\firebolt3': 33623,
  'skill\\sorceress\\icebolt1': 31512,
  'skill\\sorceress\\icebolt2': 28611,
  'skill\\sorceress\\icebolt3': 31347,
  'skill\\sorceress\\icespike1': 24220,
  'skill\\sorceress\\icespike2': 30578,
  'skill\\sorceress\\icespike3': 28407,
  'skill\\sorceress\\infernoloop': 22857,
  'skill\\sorceress\\lightning1': 19263,
  'skill\\sorceress\\lightning2': 19455,
  'skill\\sorceress\\lightning3': 17599,
  'monster\\bladecreeper\\throw1': 7071,
  'monster\\bladecreeper\\throw2': 8863,
  'monster\\bladecreeper\\throw3': 7135,
  'monster\\fallenshaman\\fireball': 43314,
  'monster\\imp\\impmissile': 18170,
  'monster\\lightningsentry\\emerge': 16895,
  'monster\\succubus\\missile1': 33623,
  'monster\\succubus\\missile2': 29707,
  'monster\\succubus\\missile3': 27256,
  'monster\\tentaclehead\\goomissile1': 17296,
  'monster\\tentaclehead\\goomissile2': 9746,
  'monster\\tentaclehead\\goomissile3': 14736,
  'monster\\tentaclehead\\goomissile4': 15422,
  'object\\baalportal': 61861,
};

/**
 * animdata.d2 records D2R changed, with 1.14's frames per direction and speed (256ths of a frame per tick): the
 * Assassin's claw attacks (A2 and S4, HT1 and HT2) are 208 in 1.14 and 227 in D2R; WKNUHTH is a one-frame record in
 * 1.14, which D2R gave its Warlock (WK) eight frames.
 */
export const ANIMDATA: Record<string, { frames: number; speed: number }> = {
  aia2ht1: { frames: 12, speed: 208 },
  aia2ht2: { frames: 12, speed: 208 },
  ais4ht1: { frames: 12, speed: 208 },
  ais4ht2: { frames: 12, speed: 208 },
  wknuhth: { frames: 1, speed: 256 },
};

/** `prefix` and each number from `from` to `to`, zero-padded to `pad`, then `suffix`. */
export const numbered = (prefix: string, from: number, to: number, pad = 1, suffix = '') =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(pad, '0')}${suffix}`);

/**
 * The sounds.txt FileNames, without `.wav`, that have spaces in 1.14 and underscores in D2R. The files are read either
 * way (archives.ts cascNames); sounds.txt gets 1.14's names back, so the extraction writes the files 1.14's does.
 */
export const SPACED_SOUNDS: string[] = [
  'ambient\\scene\\wilderness day 2',
  'ambient\\scene\\wilderness night',
  ...numbered('combat\\impact\\block arrow', 1, 3),
  ...['1', '4', '5'].map((n) => `combat\\impact\\block blade${n}`),
  ...['01', '02', '04', '05'].map((n) => `combat\\weapon\\kick small${n}`),
  ...numbered('combat\\weapon\\one hand swing large', 13, 18),
  ...numbered('combat\\weapon\\one hand swing small', 1, 6, 2),
  ...numbered('combat\\weapon\\one hand thrust', 1, 6, 2),
  ...numbered('combat\\weapon\\staff blunt', 1, 6, 2),
  ...numbered('combat\\weapon\\two hand swing large', 1, 6, 2),
  ...numbered('combat\\weapon\\two hand swing small', 1, 8, 2),
  ...numbered('combat\\weapon\\two hand thrust', 1, 6, 2),
  'common\\necromancer\\nec_this is yours',
  ...['amazon', 'barbarian', 'necromancer', 'paladin', 'sorceress'].flatMap((hero) => [`cursor\\intro\\${hero} select`, `cursor\\intro\\${hero} deselect`]),
  ...numbered('monster\\mosquito\\attack long', 1, 5),
  'skill\\barbarian\\circle warcry',
  ...numbered('skill\\necromancer\\corpse explode ', 1, 6),
];

/**
 * Magic affixes' tints (MagicPrefix/MagicSuffix.txt transformcolor) where D2R took them off, by table, colour and row
 * (0 the first after the header): 1.14 tints gear with these. `none` lists the rows whose colour 1.14 has but doesn't
 * use (its `transform` is off): Pure, Sacred, Hallowed and Divine.
 */
export const AFFIX_TINTS: Record<string, { tints: Record<string, number[]>; none?: number[] }> = {
  magicprefix: {
    tints: {
      dred: [155, 156, 157, 158, 159, 602, 603, 604],
      blac: [168, 169, 170, 171, 172, 173, 174, 608, 609, 610],
      lpur: [317, 318, 319],
      lblu: [340, 341, 616, 617],
      lred: [360, 361, 628, 629],
      lyel: [379, 380],
      cgrn: [399, 400],
      whit: [640, 641],
      dgrn: [652, 653],
    },
    none: [596, 597, 598, 599],
  },
  magicsuffix: { tints: { dgrn: [684, 685], dblu: [696, 697], dred: [708, 709], dyel: [720, 721] } },
};

/**
 * itemstatcost.txt: how 1.14 words each stat our uniques show (descfunc, descval, …), which D2R rewrote. The sixteen
 * HOR-866's uniques brought after this list, the per-level ones and Maximum Cold Resist among them, the game puts back
 * itself (src/game/itemStats.ts D2R_REWORDED, HOR-2104), as a pin here would move every part's fingerprint.
 */
const STAT_WORDING: [Record<string, string>, string[]][] = [
  [{ descfunc: '1', descval: '1', dgrpfunc: '1', dgrpval: '1' }, ['strength', 'energy', 'dexterity', 'vitality']],
  [
    { descfunc: '1', descval: '1' },
    [
      'maxhp', 'maxmana', 'maxstamina', 'tohit', 'mindamage', 'maxdamage', 'armorclass', 'armorclass_vs_missile', 'firemindam',
      'firemaxdam', 'lightmindam', 'lightmaxdam', 'magicmindam', 'magicmaxdam', 'coldmindam', 'coldmaxdam', 'poisonmindam',
      'poisonmaxdam', 'item_healafterkill', 'item_lightradius', 'item_damagetargetac', 'item_demon_tohit', 'item_undead_tohit',
      'item_elemskill', 'item_allskills', 'item_manaafterkill', 'item_healafterdemonkill', 'item_absorbfire', 'item_absorblight',
      'item_absorbcold',
    ],
  ],
  [
    { descfunc: '4', descval: '1' },
    [
      'item_armor_percent', 'maxfireresist', 'maxlightresist', 'maxpoisonresist', 'item_fasterattackrate', 'item_fastermovevelocity',
      'item_fastergethitrate', 'item_fasterblockrate', 'item_fastercastrate', 'item_demondamage_percent', 'item_undeaddamage_percent',
      'passive_fire_mastery', 'passive_ltng_mastery', 'passive_cold_mastery',
    ],
  ],
  [
    { descfunc: '3', descval: '0' },
    [
      'item_maxdamage_percent', 'item_mindamage_percent', 'item_knockback', 'item_restinpeace', 'item_ignoretargetac', 'item_preventheal',
      'item_halffreezeduration', 'item_cannotbefrozen', 'item_pierce', 'item_magicarrow', 'item_explosivearrow', 'item_replenish_quantity',
      'item_extra_stack',
    ],
  ],
  [
    { descfunc: '2', descval: '1' },
    [
      'toblock', 'lifedrainmindam', 'manadrainmindam', 'item_goldbonus', 'item_magicbonus', 'item_damagetomana', 'item_tohit_percent',
      'item_openwounds', 'item_crushingblow', 'item_deadlystrike', 'item_staminadrainpct',
    ],
  ],
  [
    { descfunc: '2', descval: '2' },
    [
      'manarecoverybonus', 'staminarecoverybonus', 'item_maxmana_percent', 'item_poisonlengthresist', 'item_absorbfire_percent',
      'item_absorblight_percent', 'item_absorbcold_percent', 'item_slow',
    ],
  ],
  [{ descfunc: '3', descval: '2' }, ['normal_damage_reduction', 'magic_damage_reduction', 'item_attackertakesdamage', 'item_attackertakeslightdamage']],
  [{ descfunc: '2', descval: '2', descstrpos: 'ModStr2u', descstrneg: 'ModStr2u' }, ['damageresist']],
  [{ descfunc: '4', descval: '2' }, ['fireresist', 'lightresist', 'coldresist', 'poisonresist', 'item_req_percent']],
  [{ descfunc: '1', descval: '2' }, ['hpregen', 'item_normaldamage']],
  [{ descval: '1' }, ['item_addclassskills']],
  [{ descstrpos: '', descstrneg: '' }, ['item_nonclassskill', 'item_singleskill']],
  [{ descval: '2' }, ['item_howl']],
  [{ descfunc: '20', descval: '1' }, ['item_fractionaltargetac', 'passive_fire_pierce', 'passive_ltng_pierce', 'passive_pois_pierce']],
  [
    { descfunc: '6', descval: '1' },
    ['item_armor_perlevel', 'item_hp_perlevel', 'item_mana_perlevel', 'item_maxdamage_perlevel', 'item_vitality_perlevel', 'item_absorb_fire_perlevel'],
  ],
  [{ descfunc: '7', descval: '2' }, ['item_resist_ltng_perlevel']],
  [{ descfunc: '9', descval: '2' }, ['item_thorns_perlevel']],
  [{ descfunc: '7', descval: '1' }, ['item_find_magic_perlevel', 'item_deadlystrike_perlevel']],
  [{ descfunc: '8', descval: '1' }, ['item_damage_demon_perlevel']],
  [{ descval: '0' }, ['item_replenish_durability']],
];

/**
 * 1.14's table values where D2R's differ and the extraction carries them into the game (tables.ts applies them last).
 * By table, the column naming the row, then the row and each column's 1.14 value. Every one is in
 * docs/design/2026-10-18-d2r-tables.md with why it is kept.
 */
export const TABLE_PINS: Record<string, TablePins> = {
  itemstatcost: { key: 'Stat', rows: Object.fromEntries(STAT_WORDING.flatMap(([cells, stats]) => stats.map((stat) => [stat, cells]))) },
  levels: {
    key: 'Name',
    // Hell's monster levels, which D2R 2.4 raised to 85 in these areas (MonLvl3Ex).
    rows: Object.fromEntries(
      (
        [
          ['Act 1 - Cave 3 Treasure', 83], ['Act 2 - Tomb 1 A', 78], ['Act 2 - Tomb 1 Treasure', 79], ['Act 3 - Spider 1', 79],
          ['Act 3 - Dungeon 1 A', 80], ['Act 3 - Dungeon 1 B', 81], ['Act 3 - Dungeon 1 Treasure', 82], ['Act 3 - Sewer 1', 84],
          ['Act 3 - Temple 1', 84], ['Act 3 - Temple 2', 84], ['Act 3 - Temple 3', 84], ['Act 5 - Ice Cave 2A', 84],
          ['Act 5 - Ice Cave 3A', 83], ['Act 5 - Hell 1', 81], ['Act 5 - Hell 2', 82], ['Act 5 - Hell 3', 83],
        ] as const
      ).map(([area, level]) => [area, { MonLvl3Ex: String(level) }]),
    ),
  },
  skills: {
    key: 'skill',
    // Sounds, missiles and overlays D2R added or moved.
    rows: {
      Unsummon: { stsound: '' },
      Impale: { auratargetstate: '' },
      Evade: { stsound: 'amazon_dodge_1', stsoundclass: '' },
      FireGolem: { srvmissilea: '' },
      'Leap Attack': { cltmissilea: '', srvmissilea: '' },
      Whirlwind: { stsound: '', stsoundclass: 'barbarian_whirlwind' },
      ShamanFire: { cltmissile: 'shafire1' },
      SpiderLay: { cltmissilea: '', srvmissilea: '' },
      Bestow: { castoverlay: '', tgtoverlay: '' },
      Volcano: { cltmissilea: 'volcano overlay fire', cltmissileb: 'volcano' },
    },
  },
  missiles: {
    key: 'Missile',
    rows: {
      // Elemental damage D2R raised (the Necromancer's mage, Immolation's fire, the Viper's poison cloud).
      necromage1: { ELen: '500', EMin: '6', Emax: '6', MaxELev1: '1', MinELev1: '1' },
      necromage2: { EMin: '1' },
      immolationfire: { EMin: '7', Emax: '9', MaxELev1: '5', MinELev1: '5' },
      viper_poisjavcloud: { ELen: '', EMin: '', Emax: '', EType: '', MaxELev1: '', MinELev1: '' },
      holybolt: { EType: '' },
      strafearrow: { SrcDamage: '96' },
      strafebolt: { SrcDamage: '96' },
      moltenboulder: { Range: '100', Vel: '4' },
      fistoftheheavensbolt: { ExplosionMissile: 'teethexplode' },
      'wake of destruction maker': { TravelSound: '' },
      'inferno sentry 1': { HitSound: 'sorceress_inferno', TravelSound: '' },
      'inferno sentry 2': { HitSound: 'sorceress_inferno', TravelSound: '' },
    },
  },
  monstats: {
    key: 'Id',
    rows: {
      // Names D2R gave monsters 1.14 leaves unnamed, and Baal's minions' Hell experience and flags.
      boneprison1: { NameStr: '' },
      boneprison2: { NameStr: '' },
      boneprison3: { NameStr: '' },
      boneprison4: { NameStr: '' },
      minion9: { 'Exp(H)': '75' },
      minion10: { 'Exp(H)': '75', demon: '' },
      minion11: { 'Exp(H)': '75', demon: '' },
      // The Blade Creeper (the Assassin's Blade Sentinel), which D2R made faster.
      bladecreeper: { Velocity: '10', Run: '10' },
    },
  },
  monsounds: {
    key: 'Id',
    // Sound timings (in frames) and sounds D2R changed.
    rows: {
      baalminion: { NeuTime: '', Neutral: '' },
      baboon: { DeaDelay: '1', HitDelay: '2' },
      druidspirit: { HitSound: '' },
      fetish: { DeaDelay: '1', HitDelay: '2' },
      fetishblow: { DeaDelay: '1', HitDelay: '2', Neutral: '' },
      fetishshaman: { DeaDelay: '1', HitDelay: '2' },
      foulcrow: { DeaDelay: '1', HitDelay: '2' },
      goatman: { NeuTime: '', Neutral: '' },
      izual: { Weapon1: '', Weapon2: '' },
      mosquito: { Attack2: 'mosquito_attack_1', HitDelay: '2' },
      necroskeleton: { NeuTime: '', Neutral: '' },
      quillrat: { DeaDelay: '4', HitDelay: '5' },
      sk_archer: { NeuTime: '', Neutral: '' },
      sk_mage: { NeuTime: '', Neutral: '' },
      skeleton: { NeuTime: '', Neutral: '' },
      suicideminion: { NeuTime: '', Neutral: '' },
      tentacle: { Skill1: '' },
      tentaclehead: { Skill1: '' },
      thornhulk: { DeaDelay: '1', HitDelay: '2' },
      zombie: { DeaDelay: '1', HitDelay: '2' },
    },
  },
  sounds: {
    key: 'Sound',
    rows: {
      // How many variants each group has (Group Size), which D2R changed for these.
      ...Object.fromEntries(
        (
          [
            ['event_kurast_night_2', 5], ['monster_bonespirit', 1], ['monster_chargedbolt_1', 1], ['batdemon_shock_1', 1], ['frogdemon_hit_1', 6],
            ['guard_death_1', 4], ['ironwolf_death_1', 4], ['mephisto_attack_1', 5], ['vilemother_death_1', 5], ['sorceress_chargedbolt_1', 1],
            ['necromancer_corpse_cast', 1], ['monster_duriel_taunt_1', 1],
          ] as const
        ).map(([sound, size]) => [sound, { 'Group Size': String(size) }]),
      ),
      // The files D2R points these at instead (its own fixes). Alkor's tenth gossip, which D2R has no file for, stays
      // none.wav.
      skeleton_cast_cold: { FileName: 'monster\\skeleton\\firemage.wav' },
      skeleton_cast_lightning: { FileName: 'monster\\skeleton\\firemage.wav' },
      skeleton_cast_poison: { FileName: 'monster\\skeleton\\firemage.wav' },
      succubus_cast: { FileName: 'none.wav' },
      druid_death_2: { FileName: 'combat\\player\\druid\\death1.wav' },
      amazon_act4_free_izual: { FileName: 'act4\\amazon\\ama_act4_free_izual.wav' },
      necromancer_chat_c_2: { FileName: 'common\\necromancer\\nec_this is yours.wav' },
      warriv_act2_gossip_5: { FileName: 'act2\\warriv\\war_act2_gossip_06.wav' },
    },
  },
  soundenviron: {
    key: 'Handle',
    // The gaps between ambient events (Event Delay, in frames), and the events and ambience D2R gave areas 1.14 keeps quiet.
    rows: {
      ESOUNDENVIRON_TOWN_1: { 'Night Event': '0', 'Event Delay': '250' },
      ESOUNDENVIRON_TRISTRAM: { 'Event Delay': '250' },
      ESOUNDENVIRON_CAVE: { 'Event Delay': '200' },
      ESOUNDENVIRON_CRYPT: { 'Event Delay': '500' },
      ESOUNDENVIRON_TOWN_2: { 'Event Delay': '250' },
      ESOUNDENVIRON_VALLEY_OF_KINGS: { 'Event Delay': '250' },
      ESOUNDENVIRON_ARCANE: { 'Day Ambience': '62', 'Night Ambience': '62', 'Event Delay': '250' },
      ESOUNDENVIRON_TOWN_3: { 'Event Delay': '500' },
      ESOUNDENVIRON_TOWN_4: { 'Day Event': '0', 'Night Event': '0', 'Event Delay': '500' },
      ESOUNDENVIRON_GUILD: { 'Day Event': '0', 'Night Event': '0' },
      ESOUNDENVIRON_XTOWN: { 'Day Event': '0', 'Night Event': '0' },
    },
  },
  // The shrines' strengths (Arg0), which D2R moved out of the table: the refill, health and mana shrines'.
  shrines: { key: 'Code', rows: { 1: { Arg0: '100' }, 2: { Arg0: '200' }, 3: { Arg0: '200' } } },
  // The stash: 1.14's 6×8 grid, which D2R made 10×10.
  inventory: { key: 'class', rows: { 'Big Bank Page 1': { gridX: '6', gridY: '8' } } },
  uniqueitems: {
    key: 'index',
    // 1.14 leaves these three out (D2R's base table has every unique enabled).
    rows: { Azurewrath: { enabled: '0' }, 'Constricting Ring': { enabled: '0' }, Darkfear: { enabled: '' } },
  },
  superuniques: {
    // D2R gave both a monster row of their own; 1.14 draws them as a Ghoul (zombie5) and a Hell Bovine.
    key: 'Superunique',
    rows: { 'Dark Elder': { Class: 'zombie5' }, 'The Cow King': { Class: 'hellbovine' } },
  },
  objects: {
    key: 'Id',
    rows: {
      // The barrel, urn and chests the items step draws (extract-items.ts OBJECTS): the acts they're in, a bitmask
      // D2R dropped, which picks their palette.
      5: { Act: '7' },
      7: { Act: '1' },
      9: { Act: '2' },
      397: { Act: '15' },
      // The tokens (art folders) D2R renamed or recased.
      45: { Token: 'S1' },
      78: { Token: 'TA' },
      133: { Token: 'xx' },
      189: { Token: 'tP' },
      194: { Token: 'sl' },
      277: { Token: 'cg' },
      284: { Token: 'qc' },
      357: { Token: 'TT' },
      358: { Token: 'E1' },
      359: { Token: 'E2' },
      361: { Token: 'qo' },
      363: { Token: 'jw' },
      370: { Token: 'VG' },
      377: { Token: 'PP' },
      419: { Token: '6t' },
      425: { Token: 'ys' },
      473: { Token: '60' },
      504: { Token: '5f' },
      505: { Token: '5f' },
      507: { Token: '5l' },
      509: { Token: '5h' },
      510: { Token: '5k' },
      511: { Token: '5a' },
      523: { Token: 'ss' },
      542: { Token: 'ss' },
      543: { Token: 'ss' },
      557: { Token: 'ss' },
      561: { Token: 'ss' },
      562: { Token: 'ss' },
      567: { Token: 'ss' },
    },
  },
};

/** animdata.d2 records D2R added, which are left out: the Warlock's (WK…, but for 1.14's WKNUHTH) and six monster modes. */
export const animdataAdded = (name: string) =>
  (name.startsWith('wk') && name !== 'wknuhth') || ['0fa2hth', '45s3hth', 'gms12hs', '0dschth', '0eschth', 'bhs1hth'].includes(name);
