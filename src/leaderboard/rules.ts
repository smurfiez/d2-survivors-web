// The game's rules the leaderboard's integrity checks need (HOR-2716), on their own: the server imports them without the
// game (no D2 files, no Pixi). Each mirrors the game's own, and tests/leaderboardRules.test.ts holds them equal, so a
// change to the game's that isn't made here fails the tests.

/** The classes, as `classes/kit.ts` ClassName. */
// The Warlock (HOR-4429) plays where the player's D2R has him (the extraction's Warlock part): the server takes his runs
// whatever its own data, as it takes every class's, each replayed on its own extraction's sim pack.
export const CLASSES = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', 'warlock'] as const;
export type LbClass = (typeof CLASSES)[number];

/** The difficulties, as `difficulty.ts` Difficulty. */
export const DIFFICULTIES = ['normal', 'nightmare', 'hell'] as const;
export type LbDifficulty = (typeof DIFFICULTIES)[number];

/** The Charms window's grid (HOR-1367), as `itemGrid.ts` CHARMS. */
export const CHARM_CELLS = { columns: 8, rows: 4 } as const;
/** The charms' own cells (misc.txt's invheight; each one cell wide). */
export const CHARM_HEIGHTS: Record<string, number> = { 'Small Charm': 1, 'Large Charm': 2, 'Grand Charm': 3 };

/** The worn slots, as `items.ts` EquipSlot. */
export const SLOTS = ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] as const;
export type LbSlot = (typeof SLOTS)[number];

/** The four attributes, as `upgrades.ts` ATTRIBUTES. */
export const ATTRS = ['strength', 'dexterity', 'vitality', 'energy'] as const;
export type LbAttr = (typeof ATTRS)[number];

/** `config.ts` MAX_LEVEL: D2's 99. */
export const MAX_LEVEL = 99;
/** `terror.ts` MAX_TIER. */
export const MAX_TIER = 9999;
/** `upgrades.ts` ATTRIBUTE_POINTS: five a level, and five a card. */
export const ATTRIBUTE_POINTS = 5;
/** `upgrades.ts` TOME_POINTS: Lam Esen's Tome, once a difficulty. */
export const TOME_POINTS = 5;
/** The most skill and passive slots a build holds: Hell's 10 (`upgrades.ts` difficultySlots). */
export const MAX_SLOTS = 10;
/** `acts/index.ts` ACT_LENGTH: an act's boss comes at 6:00. */
export const ACT_LENGTH = 6 * 60;
/** A difficulty's five acts. */
export const ACTS = 5;

/** `experience.ts` xpForLevel: the experience level `level` takes to the next (HOR-117's 10% past 25, HOR-951's 10% from 90). */
export const xpForLevel = (level: number) =>
  Math.round((5 + 4 * Math.pow(level - 1, 1.35)) * Math.pow(1.1, Math.max(0, level - 25)) * Math.pow(1.1, Math.max(0, level - 90 + 1)));

/** `experience.ts` expRatio: experience.txt's ExpRatio, the share of a gain a hero of `level` keeps (1024ths from 70). */
const EXP_RATIO = [976, 928, 880, 832, 784, 736, 688, 640, 592, 544, 496, 448, 400, 352, 304, 256, 192, 144, 108, 81, 61, 46, 35, 26, 20, 15, 11, 8, 6, 5];
export const expRatio = (level: number) => (level < 70 ? 1 : EXP_RATIO[Math.min(level, 70 + EXP_RATIO.length - 1) - 70] / 1024);

/** `experience.ts` gainExperience: where `raw` experience takes a hero of `level` holding `xp`, cut level by level, to 99. */
export function gainLevels(level: number, xp: number, raw: number): { level: number; xp: number } {
  while (raw > 0 && level < MAX_LEVEL) {
    const ratio = expRatio(level);
    const need = Math.max(0, xpForLevel(level) - xp);
    if (raw * ratio < need) return { level, xp: xp + raw * ratio };
    raw -= need / ratio;
    xp = 0;
    level++;
  }
  return level >= MAX_LEVEL ? { level: MAX_LEVEL, xp: xpForLevel(MAX_LEVEL) } : { level, xp };
}

/**
 * `upgrades.ts` d2StatPoints (HOR-1487): D2's stat points at `level`, five a level past the first and Lam Esen's five
 * for each difficulty whose Act III she has reached: on every board all three, Hell's (HOR-2926). A hero kept past a
 * difficulty may replay an earlier one with the Tomes of those she reached, which the record doesn't tell: Normal's own
 * ceiling refused a Hell hero's Normal clear 10 points over it. The most a board's hero holds is 15 over Normal's.
 */
export function d2StatPointsAtClear(level: number) {
  return ATTRIBUTE_POINTS * Math.max(0, level - 1) + TOME_POINTS * DIFFICULTIES.length;
}

/**
 * The stat points past D2's a hero may hold at any level and still count: 20 (the owner, 28 Oct, HOR-4068: "allow up
 * to 525", at level 99, D2's 505). From 21 Oct to 20261024.2 level-up attribute cards weren't capped (HOR-2972), and a
 * chest opened before a level-up, a new difficulty's slot cards and a re-draft's owed picks each left five more,
 * stacking to 20. One pick's five before (HOR-3320, 26 Oct). The game's own caps stay at D2's (upgrades.ts
 * statPointsRoom); only the `points` rule, and the game's mirror of it (saveCheck.ts standing, meta.ts pointsOver),
 * allow it.
 */
export const POINTS_GRACE = 4 * ATTRIBUTE_POINTS;

/** The most stat points a counted hero holds at `level`: D2's at a clear (d2StatPointsAtClear) and POINTS_GRACE. */
export const legitStatPoints = (level: number) => d2StatPointsAtClear(level) + POINTS_GRACE;

/**
 * `items.ts` priceLevel (HOR-3051): the most an item's level (Item.level, its price) can be where it dropped: Hell's at
 * D2's item level 99, or a Terror tier's, 105 and 8 more a tier. An item made before it kept the run's world minute
 * (the save's clock), which the climb's item check allows beside it (chains.ts). The game's stops rising past tier 100
 * (items.ts TERROR_PRICE_TOP, HOR-5676), but an item dropped deeper before then keeps its level, so this goes on rising.
 */
export const HELL_PRICE_MOST = 99 + 20;
export const TERROR_PRICE_FROM = 105;
export const TERROR_PRICE_PER_TIER = 8;
export const priceLevelMost = (tier: number) => Math.max(HELL_PRICE_MOST, tier > 0 ? TERROR_PRICE_FROM + TERROR_PRICE_PER_TIER * tier : 0);

/**
 * `terrorWaves.ts` FASTEST_WAVES (HOR-3067): each of a tier's nine waves is held 11 s at least, so its boss comes 99 s in
 * at the soonest; the floor keeps a few seconds under it. Before the waves a tier's boss came at 6:00, which no clear
 * from those builds beats either.
 */
export const TIER_TIME_FLOOR = 90;
/** `terrorWaves.ts` FASTEST_WAVES: a tier's nine waves held 11 s each at the least, the soonest its count is all sent. */
export const TIER_FASTEST_WAVES = 99;
/** `terrorWaves.ts` DEEP_FROM and DEEP_MONSTERS (HOR-8136): past tier 100 a tier holds 5,571 / 2 / 600 more monsters a tier. */
export const TIER_DEEP = { from: 100, each: 5571 / 2 / 600 } as const;
/**
 * `terrorWaves.ts` tierMonsters: a tier's monsters, 2,500 and 500 more each time tier + 10 doubles, and past tier 100
 * TIER_DEEP's more a tier (HOR-8136; `deep` false leaves those out), rounded to whole waves of nine: 4,230 at tier 100,
 * 5,904 at 300, 8,361 at 700.
 */
export const tierMonsterCount = (tier: number, deep = true) => {
  const t = Math.max(1, tier);
  return Math.round((2500 + (500 * Math.log(1 + t / 10)) / Math.LN2 + (deep ? TIER_DEEP.each * Math.max(0, t - TIER_DEEP.from) : 0)) / 9) * 9;
};

/**
 * A Terror tier's time limit (HOR-3409, the owner's of 26 Oct: "i want to avoid zero dps builds"): its boss must fall
 * within 10:00 of the tier's start, on the clock its clear's time is (Game.ts difficultyTime), or the tier is lost as a
 * death (tierClock.ts). Live Terror clears run 2 to 6 minutes, about 4 to 5 at the median: twice a normal clear lets a
 * slow real build through, and stops a tank that kills by its procs alone (Stormlash's Static Field and Spirit Ward's
 * Fade, HOR-3360) and pushes tiers slowly with the elites left standing. The service refuses a tier clear past it
 * (legit.ts `time`), from the build that brings it (TIME_LIMIT_RECORD).
 */
export const TIER_TIME_LIMIT = 600;

/** `terror.ts` TERROR_FROM: a tier's monsters stand at monster level 85 + the tier (tierLevel). */
export const TERROR_LEVEL_FROM = 85;
/**
 * monlvl.txt's Hell life (`monlvl.ts` MONLVL, L-HP(H)) at TERROR_LEVEL_FROM, and its step a level from there: every row
 * from 85 to 109 is 115 past the one before, and `monLvl` carries the column past 109 by the same mean step.
 */
export const TIER_HELL_HP = { from: 6182, step: 115 } as const;
/**
 * `difficulty.ts` tierPlayersTop and playersLife (HOR-547): a tier's monsters at /players 7 + the tier (8 at tier 1, 9
 * at 2), D2's ×(players + 1) / 2 life.
 */
export const tierPlayersLife = (tier: number) => (Math.max(8, 7 + tier) + 1) / 2;
/**
 * How much more life D2's tables give a tier's monsters than tier 1's (HOR-3906): the monster level's Hell life by the
 * /players life. Past tier 100 the game's tiers no longer follow it (tierLifeScale).
 */
export const tierLifeD2 = (tier: number) => {
  const hp = (t: number) => TIER_HELL_HP.from + TIER_HELL_HP.step * t;
  return (hp(tier) * tierPlayersLife(tier)) / (hp(1) * tierPlayersLife(1));
};
/**
 * How many times the tier before's life a tier's monsters have past TIER_LIFE_FROM (HOR-8337), held at every depth.
 * D2's tables (a level's Hell life by /players) climb a fixed amount a tier, so their step shrank as the tiers grew: 1.6%
 * at tier 100, 0.6% at 300, 0.2% at 1,000, 0.09% at 2,179, where the live online board's best stood six days after it
 * opened, its tops clearing tier 1,000 in about 3:00 and so climbing three tiers a clear. The owner, 27 Nov: "reaching
 * numbers as we have now in online live feels dumb as players are already way past tier 2000+ ... we need to make it
 * right with a curve that feels a real progression system", then on a steeper draft (×1.0158 from tier 100, walls at
 * 400-475): "maybe the new curve is too harsh? i'd like a virtual limit of T1000". At ×1.0068 the live boards' best
 * heroes of each class as worn wall about tier 1,000 (the Amazon's and the Sorceress's), 760 to 1,350 by class, and
 * doubled tempers 250-350 tiers past it; twice the damage climbs about 102 tiers
 * (docs/balance/2026-11-27-terror-tier-curve.md). Their damage stays the tables' (the owner, 27 Nov: "i dont want to
 * change the damage they do").
 */
export const TIER_LIFE_STEP = 1.0068;
/**
 * The tier from which a tier's monsters climb by TIER_LIFE_STEP a tier (HOR-8337): where the tables' own step falls to
 * it, so the curve follows the tables up to here, never climbs slower than them past it, and its step doesn't jump.
 */
export const TIER_LIFE_FROM = 266;
/**
 * How much more life a tier's monsters have than tier 1's: D2's tables up to TIER_LIFE_FROM, then TIER_LIFE_STEP a tier
 * (HOR-8337). Everything else a monster's life is made of (its own monstats life, its act's balance, its rank) is the
 * same at every tier, so the least and the mean life of a tier's monsters both climb by it.
 */
export const tierLifeScale = (tier: number) => (tier <= TIER_LIFE_FROM ? tierLifeD2(tier) : tierLifeD2(TIER_LIFE_FROM) * TIER_LIFE_STEP ** (tier - TIER_LIFE_FROM));
/** How many times D2's tables' life a tier's monsters have (HOR-8337, enemies.ts lifeScale): 1 up to TIER_LIFE_FROM. */
export const tierLifeCurve = (tier: number) => tierLifeScale(tier) / tierLifeD2(tier);

/**
 * HOR-2134: a Terror tier's clear opens the tier past it, or two or three past it when its waves fell fast (`terror.ts`
 * tierCleared): under 3:30 three, under 5:00 two (the user found 5:00 and 7:00 generous, 25 Oct). The tiers skipped count
 * as cleared. A boss his doom took is never this fast (his ebb ends 3:40 after he comes, the waves take 99 s at the
 * soonest), so the clear's time alone says it, and the service checks it from a climb step's own time (climb.ts walk).
 */
export const FAST_CLEARS: readonly { under: number; jump: number }[] = [
  { under: 210, jump: 3 },
  { under: 300, jump: 2 },
];
/** How many tiers on a clear of `seconds` (whole seconds, as a climb step keeps it) opens: 1, 2 or 3. */
export const tierJump = (seconds: number) => FAST_CLEARS.find((f) => seconds < f.under)?.jump ?? 1;
/** The highest tier a clear of `tier` in `seconds` counts as cleared: the tiers it skipped too. */
export const clearReach = (tier: number, seconds: number) => Math.min(MAX_TIER, tier + tierJump(seconds) - 1);

/**
 * The fastest a clear can be: Baal comes at 6:00 of Act V; a tier's boss once its waves are in (TIER_TIME_FLOOR); Uber
 * Tristram's three at once (`finale`, HOR-6643: no waves, so no floor; held to it, his 30 s clears were refused).
 */
export const timeFloor = (tier: boolean, finale = false) => (finale ? 0 : tier ? TIER_TIME_FLOOR : ACTS * ACT_LENGTH);

// ---- The mercenary (a run carries hers as he stood) ----------------------------------------------------------------

/** The types, as `hire.ts` MercType. */
export const MERC_TYPES = ['rogue', 'desert', 'ironWolf', 'barbarian', 'frostGrump'] as const;
export type LbMercType = (typeof MERC_TYPES)[number];

/**
 * His slots, as `mercGear.ts` MERC_SLOTS: the right hand, the helm, the body armor and the left hand, then the amulet and
 * two rings (HOR-8679).
 */
export const MERC_SLOTS = ['weapon', 'head', 'body', 'shield', 'amulet', 'ring1', 'ring2'] as const;
export type LbMercSlot = (typeof MERC_SLOTS)[number];

/**
 * The types with a left hand to fill (`mercGear.ts` hasLeftHand): the Rogue's quiver (HOR-9426), the Iron Wolf's shield,
 * the Barbarian's and the Frost Grump's second weapon (HOR-9179).
 */
export const MERC_LEFT_HAND: readonly LbMercType[] = ['rogue', 'ironWolf', 'barbarian', 'frostGrump'];

/** `mercView.ts` MAX_MERC_LEVEL: D2's 98, his level the hero's, never past it. */
export const MAX_MERC_LEVEL = 98;

/** `hire.ts` HIRE_LEVEL: the level each type joins a run at, D2's hire level. */
export const MERC_HIRE_LEVEL: Record<LbMercType, number> = { rogue: 3, desert: 9, ironWolf: 15, barbarian: 28, frostGrump: 15 };

/** `mercView.ts` MERC_POOL: each type's picks. */
export const MERC_POOL: Record<LbMercType, readonly string[]> = {
  rogue: ['innerSight', 'fireArrow', 'coldArrow', 'explodingArrow', 'freezingArrow'],
  desert: ['jab', 'prayer', 'defiance', 'blessedAim', 'thorns', 'holyFreeze', 'might'],
  ironWolf: ['fireBolt', 'fireBall', 'inferno', 'enchant', 'glacialSpike', 'iceBlast', 'frozenArmor', 'chillingArmor', 'chargedBolt', 'lightning', 'staticField'],
  barbarian: ['bash', 'stun', 'battleCry', 'frenzy', 'taunt', 'ironSkin'],
  frostGrump: ['arcticBlast', 'maul', 'shockWave', 'hurricane', 'cycloneArmor', 'heartOfWolverine'],
};

/** `mercView.ts` MERC_AURAS: the Desert Mercenary's six, one at most a merc. */
export const MERC_AURAS: readonly string[] = ['prayer', 'defiance', 'blessedAim', 'thorns', 'holyFreeze', 'might'];

/** His two picks (`hire.ts` MercRecord.picks). */
export const MERC_PICKS = 2;

/** The class whose skills each type casts (`mercs/*.ts`), for their icons: the Rogue's are the Amazon's. */
const MERC_CLASS: Record<LbMercType, LbClass> = { rogue: 'amazon', desert: 'paladin', ironWolf: 'sorceress', barbarian: 'barbarian', frostGrump: 'druid' };

/** Whose skill a pick of his is: his type's class's, but the Desert Mercenary's Jab, the Amazon's. */
export const mercPickClass = (type: LbMercType, id: string): LbClass => (id === 'jab' ? 'amazon' : MERC_CLASS[type]);

/** `upgrades.ts` MAX_TREE_PICKS: the +1 picks to each tree. */
export const MAX_TREE_PICKS = 3;
/** `combat.ts` HARD_MAX_RESIST: no resistance past it, whatever her +% to Maximum Resist. */
export const MAX_RESIST = 95;
/** `terrorCaps.ts` TERROR_CAPS.hardMaxResist: a Terror tier's hard cap (HOR-5902), which a tier run's screen shows. */
export const TERROR_MAX_RESIST = 97.5;

// ---- Her skills and passives (the legit rules, HOR-2866) ------------------------------------------------------------

/** `classes/*.ts` each kit's skills (evolutions too) and their `skills.ts` maxLevel: a skill not here isn't hers. */
export const CLASS_SKILLS: Record<LbClass, Record<string, number>> = {
  amazon: {
    chargedStrike: 1, coldArrow: 8, explodingArrow: 8, fend: 1, fireArrow: 8, freezingArrow: 1, guidedArrow: 8,
    iceArrow: 1, immolationArrow: 1, impale: 8, jab: 8, lightningBolt: 8, lightningFury: 1, lightningStrike: 1,
    magicArrow: 8, multipleShot: 8, plagueJavelin: 1, poisonJavelin: 8, powerStrike: 8, seekerArrow: 1, strafe: 1,
    valkyrie: 8,
  },
  assassin: {
    bladeFury: 1, bladeSentinel: 8, bladeShield: 1, bladesOfIce: 1, chargedBoltSentry: 8, clawsOfThunder: 1,
    cloakOfShadows: 8, cobraStrike: 8, deathSentry: 1, dragonClaw: 1, dragonFlight: 1, dragonTail: 1, dragonTalon: 8,
    fireTrauma: 8, fistsOfFire: 8, infernoSentry: 1, lightningSentry: 1, mindBlast: 1, psychicHammer: 8,
    royalStrike: 1, shadowMaster: 1, shadowWarrior: 8, shockField: 8, tigerStrike: 8, wakeOfFireSentry: 1,
  },
  barbarian: {
    bash: 8, battleCommand: 1, battleCry: 8, battleOrders: 1, berserk: 1, concentrate: 1, doubleSwing: 8,
    doubleThrow: 8, frenzy: 1, grimWard: 8, howl: 8, leap: 8, leapAttack: 1, shout: 8, stun: 8, taunt: 8, warCry: 8,
    whirlingAxes: 1, whirlwind: 8,
  },
  druid: {
    arcticBlast: 8, armageddon: 1, cycleOfLife: 1, eruption: 8, firestorm: 8, fury: 1, heartOfWolverine: 1,
    hurricane: 1, maul: 1, moltenBoulder: 1, oakSage: 8, plaguePoppy: 8, raven: 8, shockWave: 1, spiritOfBarbs: 1,
    summonFenris: 1, summonGrizzly: 1, summonSpiritWolf: 1, tornado: 1, twister: 8, vines: 1, volcano: 1, wearbear: 8,
    wearwolf: 8,
  },
  necromancer: {
    amplifyDamage: 8, attract: 1, bloodGolem: 1, bonePrison: 8, boneSpear: 1, boneSpirit: 1, clayGolem: 8, confuse: 1,
    corpseExplosion: 8, decrepify: 1, dimVision: 8, fireGolem: 1, ironGolem: 1, ironMaiden: 8, lifeTap: 8,
    poisonDagger: 8, poisonExplosion: 1, poisonNova: 1, raiseSkeletalMage: 8, raiseSkeleton: 8, revive: 1, teeth: 8,
    terror: 8, weaken: 8,
  },
  paladin: {
    almaNegra: 1, blessedHammer: 8, bloodrise: 1, charge: 8, conversion: 8, exile: 1, fanaticZeal: 1,
    fistOfTheHeavens: 1, hammerOfZakarum: 1, holyBolt: 8, holyCharge: 1, holyShield: 8, rusthandle: 1, sacrifice: 8,
    smite: 8, vengeance: 8, zeal: 8,
  },
  sorceress: {
    blaze: 8, blizzard: 1, chainLightning: 1, chargedBolt: 8, chillingArmor: 1, fireBall: 1, fireBolt: 8, fireWall: 1,
    frostNova: 8, frozenArmor: 8, frozenOrb: 1, glacialSpike: 1, hydra: 8, iceBlast: 8, iceBolt: 8, inferno: 8,
    lightning: 8, meteor: 1, nova: 8, shiverArmor: 1, staticField: 8, teleport: 8, thunderStorm: 1,
  },
  warlock: {
    abyss: 1, apocalypse: 1, bindDemon: 1, bladeWarp: 1, bloodBoil: 1, cleave: 8, consume: 8, deathMark: 8,
    echoingStrike: 8, eldritchBlast: 1, engorge: 1, flameWave: 1, miasmaBolt: 8, miasmaChains: 1, mirroredBlades: 1,
    ringOfFire: 8, sigilDeath: 1, sigilLethargy: 8, sigilRancor: 1, summonDefiler: 1, summonGoatman: 8,
    summonTainted: 1,
  },
};

/** Each kit's own passives and their `upgrades.ts` maxLevel. */
export const CLASS_PASSIVES: Record<LbClass, Record<string, number>> = {
  amazon: {
    avoid: 5, criticalStrike: 5, dodge: 5, dopplezon: 5, evade: 5, innerSight: 5, penetrate: 5, pierce: 5,
    slowMissiles: 5,
  },
  assassin: {
    clawMastery: 5, fade: 5, quickness: 5, venom: 5, weaponBlock: 5,
  },
  barbarian: {
    axeMastery: 5, findItem: 5, findPotion: 5, increasedSpeed: 5, increasedStamina: 5, ironSkin: 5, maceMastery: 5,
    naturalResistance: 5, poleArmMastery: 5, spearMastery: 5, swordMastery: 5, throwingMastery: 5,
  },
  druid: {
    cycloneArmor: 5, feralRage: 5, fireClaws: 5, hunger: 5, rabies: 5, ravenlore: 5, shapeShifting: 5,
    spiritKeeper: 5,
  },
  necromancer: {
    boneArmor: 5, boneWall: 5, golemMastery: 5, lowerResist: 5, skeletonMastery: 5, summonResist: 5,
  },
  paladin: {
    blessedAim: 5, cleansing: 5, concentration: 5, conviction: 5, defiance: 5, fanaticism: 5, holyFire: 5,
    holyFreeze: 5, holyShock: 5, meditation: 5, might: 5, prayer: 5, redemption: 5, resistCold: 5, resistFire: 5,
    resistLightning: 5, salvation: 5, sanctuary: 5, thorns: 5, vigor: 5,
  },
  sorceress: {
    coldMastery: 5, enchant: 5, energyShield: 5, fireMastery: 5, lightningMastery: 5, warmth: 5,
  },
  warlock: {
    bloodOath: 5, demonicMastery: 10, enhancedEntropy: 5, hexBane: 5, hexPurge: 5, hexSiphon: 5, levitate: 5,
    psychicWard: 5,
  },
};

/** `upgrades.ts` SHARED_PASSIVES, every class's, and their maxLevel. */
export const SHARED_PASSIVES: Record<string, number> = { vitality: 5, fcr: 5, frw: 5, replenish: 5, telekinesis: 5 };

// ---- Skill modifiers (HOR-2581, HOR-3048) --------------------------------------------------------------------------

/** `skillModSave.ts` MAX_MOD_POINTS: the most modifier points a class holds, one an option turned on. */
export const MAX_MOD_POINTS = 10;

/**
 * `skillMods.ts` SKILL_MODS: each skill's options (the Paladin's auras' too, his passives), by skill id, each option's
 * id and its English name, in the game's order. A run's record carries the option on for each skill it holds (`mod`).
 */
export const SKILL_MOD_NAMES: Record<string, Record<string, string>> = {
  fireBolt: { split: 'Split', frostfire: 'Frostfire', heavy: 'Heavy' },
  iceBolt: { return: 'Return', frostLance: 'Frost Lance', shatter: 'Shatter' },
  chargedBolt: { lance: 'Lance', split: 'Split', orbit: 'Orbit' },
  nova: { echo: 'Echo', coldSnap: 'Cold Snap', pulse: 'Pulse' },
  blaze: { wider: 'Wider', frostTrail: 'Frost Trail', mantle: 'Mantle' },
  staticField: { wider: 'Wider', bane: 'Bane', staticGround: 'Static Ground' },
  inferno: { fan: 'Fan', napalm: 'Napalm', frostBreath: 'Frost Breath' },
  hydra: { legion: 'Legion', champion: 'Champion', triHydra: 'Tri Hydra' },
  lightning: { fork: 'Fork', thunderbolt: 'Thunderbolt', firebrand: 'Firebrand' },
  teleport: { arrivalNova: 'Arrival Nova', frostStep: 'Frost Step', rideTheBolt: 'Ride the Bolt' },
  frozenArmor: { reactive: 'Reactive', lastStand: 'Last Stand', brittle: 'Brittle' },
  shiverArmor: { reactive: 'Reactive', duel: 'Duel', lastStand: 'Last Stand' },
  chillingArmor: { frostBarrage: 'Frost Barrage', duel: 'Duel', lastStand: 'Last Stand' },
  frostNova: { echo: 'Echo', deepFreeze: 'Deep Freeze', pulse: 'Pulse' },
  iceBlast: { ricochet: 'Ricochet', glacier: 'Glacier', hellfrost: 'Hellfrost' },
  fireBall: { cluster: 'Cluster', greatBall: 'Great Ball', frostfire: 'Frostfire' },
  meteor: { shower: 'Shower', comet: 'Comet', coldMeteor: 'Cold Meteor' },
  frozenOrb: { shatter: 'Shatter', return: 'Return', hellfrost: 'Hellfrost' },
  chainLightning: { stormChain: 'Storm Chain', tether: 'Tether', fireArc: 'Fire Arc' },
  thunderStorm: { wider: 'Wider', wrath: 'Wrath', frostStorm: 'Frost Storm' },
  fireWall: { frostfire: 'Frostfire', crossfire: 'Crossfire', pyre: 'Pyre' },
  glacialSpike: { avalanche: 'Avalanche', icicle: 'Icicle', hellfrost: 'Hellfrost' },
  blizzard: { hailstorm: 'Hailstorm', mantle: 'Mantle', vortex: 'Vortex' },
  magicArrow: { ricochet: 'Ricochet', volley: 'Volley', lance: 'Lance' },
  fireArrow: { trail: 'Trail', frostfire: 'Frostfire', kindle: 'Kindle' },
  coldArrow: { split: 'Split', frostbite: 'Frostbite', rimeTrail: 'Rime Trail' },
  explodingArrow: { cluster: 'Cluster', focused: 'Focused', frostfire: 'Frostfire' },
  multipleShot: { ring: 'Full Circle', narrow: 'Narrow', return: 'Return' },
  guidedArrow: { flock: 'Flock', bounty: 'Bounty', venom: 'Venom' },
  jab: { cleave: 'Cleave', stormEdge: 'Storm Edge', heavy: 'Heavy' },
  powerStrike: { arc: 'Arc', frostEdge: 'Frost Edge', overcharge: 'Overcharge' },
  poisonJavelin: { lob: 'Lob', venomTip: 'Venom Tip', blight: 'Blight' },
  impale: { skewer: 'Skewer', venomTip: 'Venom Tip', slayer: 'Slayer' },
  lightningBolt: { fork: 'Fork', frostJavelin: 'Frost Javelin', thunderbolt: 'Thunderbolt' },
  valkyrie: { shieldmaidens: 'Shieldmaidens', lure: 'Lure', frostMaiden: 'Frost Maiden' },
  iceArrow: { shatter: 'Shatter', deepFreeze: 'Deep Freeze', frostburn: 'Frostburn' },
  strafe: { hail: 'Hail', bullseye: 'Bullseye', frostVolley: 'Frost Volley' },
  fend: { spearwind: 'Spearwind', onslaught: 'Onslaught', stormEdge: 'Storm Edge' },
  chargedStrike: { arc: 'Arc', grounded: 'Grounded', frostCharge: 'Frost Charge' },
  lightningStrike: { branching: 'Branching', grounding: 'Grounding', frostEdge: 'Frost Edge' },
  plagueJavelin: { lingering: 'Lingering', concentrated: 'Concentrated', pyre: 'Pyre' },
  lightningFury: { chain: 'Chain', thunderstrike: 'Thunderstrike', frostFury: 'Frost Fury' },
  freezingArrow: { frostField: 'Frost Field', focused: 'Focused', frostfire: 'Frostfire' },
  immolationArrow: { firestorm: 'Firestorm', pyre: 'Pyre', frostfire: 'Frostfire' },
  seekerArrow: { swarm: 'Swarm', fixation: 'Fixation', blackArrow: 'Black Arrow' },
  fireTrauma: { cluster: 'Cluster', napalm: 'Napalm', sticky: 'Sticky' },
  shockField: { wideNet: 'Wide Net', creeping: 'Creeping', snare: 'Snare' },
  chargedBoltSentry: { legion: 'Legion', overload: 'Overload', lance: 'Lance' },
  bladeSentinel: { twin: 'Twin', orbit: 'Orbit', keenEdge: 'Keen Edge' },
  tigerStrike: { shockwave: 'Shockwave', pounce: 'Pounce', patience: 'Patience' },
  cobraStrike: { spit: 'Spit', quickDrain: 'Quick Drain', fang: 'Fang' },
  fistsOfFire: { flare: 'Flare', embers: 'Embers', sear: 'Sear' },
  dragonTalon: { sweep: 'Sweep', emberHeel: 'Ember Heel', crack: 'Crack' },
  psychicHammer: { quake: 'Quake', echo: 'Echo', maul: 'Maul' },
  cloakOfShadows: { night: 'Night', shroud: 'Shroud', mark: 'Mark' },
  shadowWarrior: { legion: 'Legion', martyr: 'Martyr', stalker: 'Stalker' },
  wakeOfFireSentry: { ring: 'Full Circle', overload: 'Overload', tightWave: 'Tight Wave' },
  infernoSentry: { fan: 'Fan', brazier: 'Brazier', blowtorch: 'Blowtorch' },
  lightningSentry: { fork: 'Fork', overload: 'Overload', hunter: 'Hunter' },
  deathSentry: { chainBlast: 'Chain Blast', pyre: 'Pyre', overcharge: 'Overcharge' },
  bladeFury: { hail: 'Hail', return: 'Return', bullseye: 'Bullseye' },
  bladeShield: { storm: 'Storm', burst: 'Burst', hunt: 'Hunt' },
  royalStrike: { tempest: 'Tempest', rebirth: 'Rebirth', ember: 'Ember' },
  clawsOfThunder: { chain: 'Chain', static: 'Static', thunderclap: 'Thunderclap' },
  bladesOfIce: { shards: 'Shards', frostfire: 'Frostfire', deepCold: 'Deep Cold' },
  dragonClaw: { cleave: 'Cleave', stormClaw: 'Storm Claw', slayer: 'Slayer' },
  dragonTail: { wideTail: 'Wide Tail', searing: 'Searing', focusedTail: 'Focused Tail' },
  dragonFlight: { arrival: 'Arrival', twinKick: 'Twin Kick', hunter: 'Hunter' },
  mindBlast: { compel: 'Compel', echo: 'Echo', focus: 'Focus' },
  shadowMaster: { legion: 'Legion', martyr: 'Martyr', stalker: 'Stalker' },
  firestorm: { wildfire: 'Wildfire', firewall: 'Firewall', frostfire: 'Frostfire' },
  arcticBlast: { wideBlast: 'Wide Blast', iceLance: 'Ice Lance', dragonBreath: 'Dragon Breath' },
  eruption: { wideFissure: 'Wide Fissure', rift: 'Rift', quake: 'Quake' },
  twister: { gale: 'Gale', dustDevil: 'Dust Devil', vortex: 'Vortex' },
  raven: { murder: 'Murder', nightwing: 'Nightwing', blinding: 'Blinding' },
  plaguePoppy: { thicket: 'Thicket', strangler: 'Strangler', spores: 'Spores' },
  oakSage: { deepRoots: 'Deep Roots', sap: 'Sap', heartwood: 'Heartwood' },
  wearwolf: { rend: 'Rend', jugular: 'Jugular', stormClaws: 'Storm Claws' },
  wearbear: { wideSwipe: 'Wide Swipe', crushing: 'Crushing', thickHide: 'Thick Hide' },
  moltenBoulder: { avalanche: 'Avalanche', magmaCore: 'Magma Core', rebound: 'Rebound' },
  volcano: { lavaBombs: 'Lava Bombs', caldera: 'Caldera', lavaFlow: 'Lava Flow' },
  armageddon: { scorchedEarth: 'Scorched Earth', wrath: 'Wrath', hailstorm: 'Hailstorm' },
  tornado: { maelstrom: 'Maelstrom', eyeOfTheStorm: 'Eye of the Storm', firenado: 'Firenado' },
  hurricane: { galeForce: 'Gale Force', eyeWall: 'Eye Wall', squall: 'Squall' },
  summonSpiritWolf: { legion: 'Legion', champion: 'Champion', frostWolves: 'Frost Wolves' },
  summonFenris: { legion: 'Legion', fenris: 'Fenris', frenzied: 'Frenzied' },
  summonGrizzly: { wildPack: 'Wild Pack', alpha: 'Alpha', rabidPack: 'Rabid Pack' },
  cycleOfLife: { corpseBloom: 'Corpse Bloom', nourish: 'Nourish', hoard: 'Hoard' },
  vines: { sunburst: 'Sunburst', longDay: 'Long Day', stillness: 'Stillness' },
  heartOfWolverine: { packHeart: 'Pack Heart', huntersHeart: "Hunter's Heart", loneWolf: 'Lone Wolf' },
  spiritOfBarbs: { thornNova: 'Thorn Nova', vengeance: 'Vengeance', bramble: 'Bramble' },
  fury: { rampage: 'Rampage', lacerate: 'Lacerate', stormFangs: 'Storm Fangs' },
  maul: { quakePaw: 'Quake Paw', grudge: 'Grudge', retaliate: 'Retaliate' },
  shockWave: { earthquake: 'Earthquake', tremor: 'Tremor', moltenStomp: 'Molten Stomp' },
  doubleSwing: { earthsplit: 'Earthsplit', headsman: 'Headsman', stormEdge: 'Storm Edge' },
  bash: { hurl: 'Hurl', pin: 'Pin', chargedBlow: 'Charged Blow' },
  stun: { concussion: 'Concussion', crack: 'Crack', aftershock: 'Aftershock' },
  leap: { gather: 'Gather', rumble: 'Rumble', hammerfall: 'Hammerfall' },
  doubleThrow: { return: 'Return', greatAxe: 'Great Axe', venom: 'Venom' },
  whirlwind: { cyclone: 'Cyclone', dervish: 'Dervish', blazingPath: 'Blazing Path' },
  howl: { cower: 'Cower', echo: 'Echo', warHowl: 'War Howl' },
  taunt: { rabble: 'Rabble', challenge: 'Challenge' },
  shout: { lastStand: 'Last Stand', rally: 'Rally', spikes: 'Spikes' },
  battleCry: { mark: 'Mark', rollingCry: 'Rolling Cry', contagion: 'Contagion' },
  warCry: { roar: 'Roar', bellow: 'Bellow', thunderCry: 'Thunder Cry' },
  grimWard: { lure: 'Lure', dreadWard: 'Dread Ward', martyrTotem: 'Martyr Totem' },
  frenzy: { roundSwing: 'Round Swing', fixation: 'Fixation', flameEdge: 'Flame Edge' },
  concentrate: { shatter: 'Shatter', crush: 'Crush', stormBlow: 'Storm Blow' },
  berserk: { gore: 'Gore', overhead: 'Overhead', bloodRage: 'Blood Rage' },
  leapAttack: { quake: 'Quake', hammerfall: 'Hammerfall', stormLanding: 'Storm Landing' },
  whirlingAxes: { return: 'Return', bullseye: 'Bullseye', stormAxes: 'Storm Axes' },
  battleOrders: { warBanner: 'War Banner', bloodlust: 'Bloodlust', secondWind: 'Second Wind' },
  battleCommand: { warBanner: 'War Banner', bloodlust: 'Bloodlust', secondWind: 'Second Wind' },
  teeth: { barbed: 'Barbed', clench: 'Clench', splinter: 'Splinter' },
  corpseExplosion: { chain: 'Chain', focused: 'Focused', graveChill: 'Grave Chill' },
  poisonDagger: { venomPuff: 'Venom Puff', gut: 'Gut', thrown: 'Thrown' },
  bonePrison: { pen: 'Pen', crushing: 'Crushing', bulwark: 'Bulwark' },
  amplifyDamage: { contagion: 'Contagion', huntersMark: "Hunter's Mark", cursedGround: 'Cursed Ground' },
  weaken: { contagion: 'Contagion', siphon: 'Siphon', cursedGround: 'Cursed Ground' },
  dimVision: { contagion: 'Contagion', shroud: 'Shroud', fog: 'Fog' },
  ironMaiden: { spite: 'Spite', contagion: 'Contagion', judas: 'Judas' },
  terror: { cower: 'Cower', contagion: 'Contagion', horror: 'Horror' },
  lifeTap: { bloodPact: 'Blood Pact', feast: 'Feast', leech: 'Leech' },
  raiseSkeleton: { legion: 'Legion', champion: 'Champion', burningDead: 'Burning Dead' },
  raiseSkeletalMage: { legion: 'Legion', champion: 'Champion', attuned: 'Attuned' },
  clayGolem: { twins: 'Twins', mire: 'Mire', hulk: 'Hulk' },
  boneSpear: { boomerang: 'Boomerang', impaler: 'Impaler', ossuary: 'Ossuary' },
  boneSpirit: { restless: 'Restless', reaper: 'Reaper', spectralFire: 'Spectral Fire' },
  poisonExplosion: { miasma: 'Miasma', vileBurst: 'Vile Burst', fester: 'Fester' },
  poisonNova: { plagueWave: 'Plague Wave', venomRing: 'Venom Ring', boneNova: 'Bone Nova' },
  decrepify: { contagion: 'Contagion', witheringGround: 'Withering Ground', doom: 'Doom' },
  confuse: { contagion: 'Contagion', maddingGround: 'Madding Ground', bedlam: 'Bedlam' },
  attract: { lure: 'Lure', sacrifice: 'Sacrifice', regicide: 'Regicide' },
  revive: { legion: 'Legion', champion: 'Champion', martyr: 'Martyr' },
  bloodGolem: { twins: 'Twins', bloodbond: 'Bloodbond', grapple: 'Grapple' },
  ironGolem: { taunt: 'Taunt', chargedIron: 'Charged Iron', anvil: 'Anvil' },
  fireGolem: { inferno: 'Inferno', forge: 'Forge', stormGolem: 'Storm Golem' },
  blessedHammer: { swarm: 'Swarm', tightOrbit: 'Tight Orbit', return: 'Return' },
  holyBolt: { fan: 'Fan', lance: 'Lance', ricochet: 'Ricochet' },
  zeal: { cleave: 'Cleave', focus: 'Focus', holyEdge: 'Holy Edge' },
  charge: { arrival: 'Arrival', lance: 'Lance', trail: 'Trail' },
  holyShield: { retribution: 'Retribution', ward: 'Ward' },
  smite: { rebound: 'Rebound', pin: 'Pin', holyEdge: 'Holy Edge' },
  sacrifice: { bloodletting: 'Bloodletting', martyr: 'Martyr', atonement: 'Atonement' },
  vengeance: { burst: 'Burst', focused: 'Focused', attuned: 'Attuned' },
  conversion: { legion: 'Legion', fealty: 'Fealty', beacon: 'Beacon' },
  hammerOfZakarum: { swarm: 'Swarm', tightOrbit: 'Tight Orbit', hammerfall: 'Hammerfall' },
  fistOfTheHeavens: { storm: 'Storm', judgement: 'Judgement', twinStrike: 'Twin Strike' },
  fanaticZeal: { sweep: 'Sweep', fervor: 'Fervor', holyEdge: 'Holy Edge' },
  holyCharge: { crusade: 'Crusade', lance: 'Lance', trail: 'Trail' },
  exile: { echo: 'Echo', focused: 'Focused', retribution: 'Retribution' },
  rusthandle: { cascade: 'Cascade', duel: 'Duel', attuned: 'Attuned' },
  almaNegra: { wideWave: 'Wide Wave', faultLine: 'Fault Line', holyEdge: 'Holy Edge' },
  bloodrise: { whirl: 'Whirl', martyr: 'Martyr', hemorrhage: 'Hemorrhage' },
  might: { crowd: 'Crowd', duel: 'Duel', rally: 'Rally' },
  holyFire: { pyre: 'Pyre', focused: 'Focused', trail: 'Trail' },
  holyFreeze: { wider: 'Wider', glacier: 'Glacier', deepFreeze: 'Deep Freeze' },
  holyShock: { arc: 'Arc', wider: 'Wider', thunderhead: 'Thunderhead' },
  concentration: { bloodrush: 'Bloodrush', momentum: 'Momentum', steadfast: 'Steadfast' },
  fanaticism: { crowd: 'Crowd', bloodlust: 'Bloodlust', duel: 'Duel' },
  conviction: { wider: 'Wider', brand: 'Brand', lingering: 'Lingering' },
  thorns: { bramble: 'Bramble', spite: 'Spite', duel: 'Duel' },
  blessedAim: { sundering: 'Sundering', executioner: 'Executioner', stunning: 'Stunning' },
  vigor: { stride: 'Stride', flight: 'Flight', rally: 'Rally' },
  defiance: { lastStand: 'Last Stand', bulwark: 'Bulwark', rebuke: 'Rebuke' },
  prayer: { vigil: 'Vigil', reserve: 'Reserve', benediction: 'Benediction' },
  resistFire: { absorb: 'Absorb', retort: 'Retort' },
  resistCold: { absorb: 'Absorb', retort: 'Retort' },
  resistLightning: { absorb: 'Absorb', retort: 'Retort' },
  salvation: { lastStand: 'Last Stand', absorb: 'Absorb' },
  cleansing: { purge: 'Purge', shared: 'Shared' },
  meditation: { rapture: 'Rapture', contemplation: 'Contemplation' },
  redemption: { ascension: 'Ascension', sacrament: 'Sacrament' },
  sanctuary: { hallowed: 'Hallowed', wider: 'Wider', consecrate: 'Consecrate' },
  // The Warlock's (HOR-4429, classes/warlockMods.ts), which the game registers only where he's installed.
  echoingStrike: { fan: 'Fan', heavy: 'Heavy', frostEcho: 'Frost Echo' },
  mirroredBlades: { legion: 'Legion', twin: 'Twin', hellforged: 'Hellforged' },
  bladeWarp: { wider: 'Wider', ambush: 'Ambush', storm: 'Storm' },
  eldritchBlast: { chain: 'Chain', focused: 'Focused', hellfire: 'Hellfire' },
  summonTainted: { legion: 'Legion', champion: 'Champion', frostbound: 'Frostbound' },
  summonDefiler: { wideLink: 'Wide Link', bond: 'Bond', plague: 'Plague' },
  deathMark: { wideMark: 'Wide Mark', doom: 'Doom', contagion: 'Contagion' },
  bindDemon: { dominate: 'Dominate', thrall: 'Thrall', hellbound: 'Hellbound' },
  bloodBoil: { wider: 'Wider', focused: 'Focused', frostblood: 'Frostblood' },
  engorge: { wider: 'Wider', feast: 'Feast', frostblood: 'Frostblood' },
  consume: { wider: 'Wider', martyr: 'Martyr', frostblood: 'Frostblood' },
  summonGoatman: { lure: 'Lure', champion: 'Champion', hellfire: 'Hellfire' },
  cleave: { whirl: 'Whirl', heavy: 'Heavy', spectral: 'Spectral' },
  miasmaBolt: { split: 'Split', lingering: 'Lingering', venom: 'Venom' },
  miasmaChains: { wideNet: 'Wide Net', tether: 'Tether', venom: 'Venom' },
  abyss: { wider: 'Wider', singularity: 'Singularity', hellmouth: 'Hellmouth' },
  ringOfFire: { wider: 'Wider', pulse: 'Pulse', frostRing: 'Frost Ring' },
  flameWave: { wider: 'Wider', lingering: 'Lingering', frostWave: 'Frost Wave' },
  apocalypse: { wider: 'Wider', comet: 'Comet', hellfrost: 'Hellfrost' },
  sigilLethargy: { wider: 'Wider', brand: 'Brand', lingering: 'Lingering' },
  sigilRancor: { wider: 'Wider', brand: 'Brand', lingering: 'Lingering' },
  sigilDeath: { wider: 'Wider', reaper: 'Reaper', lingering: 'Lingering' },
};
