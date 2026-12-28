import { installedClasses } from './warlockInstalled.ts';
// Which art each skill draws, so a class's art loads skill by skill (classes/art.ts, HOR-128) rather than all of it as
// the run starts: the Necromancer's and the Druid's alone are 200-300 MB decoded, more than a phone can spare.
//
// A class always loads (as the run starts, and for as long as it's played):
//   - the missiles.json art tagged with it (tools/extract-missiles.ts: what its skills.txt rows reach) and its kit's
//     own `missiles`, less what a skill below claims and what it never draws (`unused`);
//   - `shared`: the untagged missiles.json art its code draws outside the skills below (untagged art no longer loads
//     for every class);
//   - its kit's `units` no skill below claims;
//   - GLOBAL_MISSILES, for everyone.
// A skill's own art (`skills`) loads when a level-up offers it, when its evolution is ready, or at the latest when the
// build takes it; until it's in, the skill waits to fire. It's let go a while after the build stops having the skill
// (an evolution replaces it), once nothing on screen shows it.
// Every missile brings what it bursts into and leaves on what it hits (missiles.json `explosion` and `overlay`).
// A missile or unit named by two skills loads with either. Check a name with `grep "'name'" src/game/classes/<class>.ts`
// before claiming it for a skill: anything else that draws it must claim it too, or leave it to the always set.
import type { ClassId, SkillId } from './index.ts';

/** A skill's art: missiles.json names (missiles and overlays) and classes.json units (its summons). */
export interface SkillArt {
  missiles?: string[];
  units?: string[];
  /**
   * What else it draws of its class's always set (unclaimed: the class itself still loads them up front), lent with it
   * to a hero of another class whose gear casts it (gearSkills.ts, classes/art.ts borrow), so a proc draws as the skill
   * does (HOR-832: Zakarum's Hand's Blizzard on an Amazon rained no shards, Blizzard's own art being only its cast).
   * tests/gearSkillArt.test.ts checks it for every skill a unique casts.
   */
  lent?: string[];
}

export interface ClassArtPlan {
  /** Art only these skills draw; the class's other art loads up front. */
  skills: Partial<Record<SkillId, SkillArt>>;
  /** Untagged missiles.json art the class draws outside `skills`. */
  shared?: string[];
  /** Art tagged with the class that nothing of the class draws (another class's skill, or one we play differently). */
  unused?: string[];
}

/** What the game draws whatever the class: the burst of a broken light source (scenery.ts). */
export const GLOBAL_MISSILES = ['fireexplode'];

/** Each of the Necromancer's curses' overlay over a cursed monster's head (necromancer.ts CURSES, overlay.txt). */
const CURSE_OVERLAYS = {
  amplifyDamage: 'curseamplifydamage',
  weaken: 'curseweaken',
  dimVision: 'cursedimvision',
  ironMaiden: 'curseironmaiden',
  terror: 'curseterror',
  lifeTap: 'cursereversevampire',
  decrepify: 'cursedecrepify',
  confuse: 'curseconfuse',
  attract: 'curseattract',
};

const NECRO_MAGE_BOLTS = ['firebolt', 'icebolt', 'chargedbolt', 'poisonnova'];
const NECRO_MAGE_LOOKS = ['skeletalMageFire', 'skeletalMageCold', 'skeletalMageLightning', 'skeletalMagePoison'];
const SENTRY = 'chargeBoltSentry';
const WAKE = 'wakeOfDestruction';
const WOLF = { units: ['werewolf'], missiles: ['wolf_into', 'wolf_undo'] };
const BEAR = { units: ['werebear'], missiles: ['bear_into', 'bear_undo'] };
/** D2's vine pods, which draw the Druid's vines (druid.ts VINE_PODS). */
const VINE_PODS = ['vine beast walk 1', 'vine beast neutral', 'vine beast attack', 'vine beast death'];

export const CLASS_ART = installedClasses<Record<ClassId, ClassArtPlan>>({
  warlock: { skills: {
    summonGoatman: { units: ['warGoatman'], missiles: ['warlockdemonground'] },
    summonTainted: { units: ['warTainted'], missiles: ['warlockdemonground', 'fireexplode'] },
    summonDefiler: { units: ['warDefiler'], missiles: ['warlockdemonground'] },
    deathMark: { missiles: ['warlockeye', 'warlock_shadow_cast_1', 'warlockdemonground'] },
    bindDemon: { missiles: ['warlockeye', 'warlockchain', 'warlock_shadow_cast_1', 'warlockdemonground'] },
    bloodBoil: { missiles: ['warlock_fire_cast_1', 'fireexplode'] },
    engorge: { missiles: ['warlock_fire_cast_1', 'fireexplode'] },
    consume: { missiles: ['warlock_fire_cast_1', 'fireexplode', 'meteorexplode'] },
    miasmaBolt: { missiles: ['miasmabolt', 'miasmapuff', 'warlock_shadow_cast_1'] },
    ringOfFire: { missiles: ['ringoffire', 'warlock_fire_cast_1'] },
    miasmaChains: { missiles: ['miasmapuff', 'warlock_shadow_cast_1'] },
    abyss: { missiles: ['warlock_shadow_cast_1'] },
    flameWave: { missiles: ['warlock_fire_cast_1'] },
    apocalypse: { missiles: ['warlock_fire_cast_1'] },
  } },
  necromancer: {
    skills: {
      teeth: { missiles: ['teeth'] },
      boneSpear: { missiles: ['bonespear', 'bonespeartrail'] },
      boneSpirit: { missiles: ['bonespirit', 'bonespiritexplode'] },
      corpseExplosion: { missiles: ['corpseexplosion'] },
      poisonDagger: { missiles: ['poisonpuff'] },
      // Miasma (HOR-2581) hangs as Poison Explosion's own cloud.
      poisonExplosion: { missiles: ['poisoncorpseexplosion', 'poisonexplosioncloud'] },
      poisonNova: { missiles: ['poisonnova'] },
      bonePrison: { units: ['bonePrison1', 'bonePrison2', 'bonePrison3', 'bonePrison4'] },
      raiseSkeleton: { units: ['skeleton'] },
      // Its mages' four bolts (MAGE_BOLTS): the Sorceress's three and Poison Nova's gas; and their four looks, one an
      // element (necromancer.ts MAGE_LOOKS, HOR-879), with the plain one an extraction from before them has instead.
      raiseSkeletalMage: { units: ['skeletalMage', ...NECRO_MAGE_LOOKS], missiles: NECRO_MAGE_BOLTS },
      revive: { units: ['skeleton'], missiles: ['revivesmall', 'revivemedium', 'revivelarge'] },
      clayGolem: { units: ['clayGolem'] },
      bloodGolem: { units: ['bloodGolem'] },
      ironGolem: { units: ['ironGolem'] },
      fireGolem: { units: ['fireGolem'], missiles: ['aura_holyfire_front', 'aura_holyfire_back'] },
      // The curses' cast, the flash on each monster cursed and the curse's overlay over its head (necromancer.ts CURSES),
      // lent to gear's (Death's Web's Amplify Damage charges, Lawbringer's and Reaper's Toll's Decrepify...): they're
      // in his always set, so another class's hero, or his mercenary, cursed with none showing (HOR-6488).
      ...Object.fromEntries(Object.entries(CURSE_OVERLAYS).map(([id, overlay]) => [id, { lent: ['cursecast', 'curse_hit', overlay] }])),
      // Lure (HOR-6231) stands a piece of Bone Prison's bone wall as its totem, Bone Prison held or not.
      attract: { units: ['bonePrison1'], lent: ['cursecast', 'curse_hit', CURSE_OVERLAYS.attract] },
    },
    // Bone Spear's and Teeth's cast (35 MB), the Amazon's Poison Javelin cloud, the Assassin's blood, his Bone Armor's
    // shield (a passive here) and his Lower Resist (a passive, no curse).
    unused: [
      'bonecast',
      'bigblood1',
      'bigblood2',
      'curselowerresist',
      'bonearmor_front',
      'bonearmor_back',
      'bonearmor_cast',
      'aura_thorns_front',
      'aura_thorns_back',
    ],
  },
  druid: {
    skills: {
      arcticBlast: { missiles: ['arcticblast1', 'arcticblast2'] },
      eruption: { missiles: ['erruption crack 1', 'erruption smoke 1'], lent: ['druid_fire_cast_2'] },
      volcano: { missiles: ['volcano', 'volcano overlay fire', 'volcano debris 2', 'volcano explosion', 'volcano small fire'], lent: ['druid_fire_cast_2'] },
      armageddon: { missiles: ['armageddontail', 'armageddonrock', 'armageddonexplosion', 'armageddonfire'] },
      twister: { missiles: ['twister'], lent: ['stun'] },
      tornado: { missiles: ['tornado'], lent: ['stun'] },
      firestorm: { lent: ['druid_fire_cast_1', 'firestormmaker', 'firestorm'] },
      hurricane: { missiles: ['hurricaneswoosh', 'hurricanerock', 'hurricanetree'] },
      moltenBoulder: { missiles: ['moltenboulderemerge', 'moltenboulder', 'moltenboulderfirepath', 'moltenboulder-flyingrocks'] },
      // The pack: each step keeps some of the beasts before it (raisePack).
      raven: { units: ['raven'] },
      summonSpiritWolf: { units: ['spiritWolf', 'raven'] },
      summonFenris: { units: ['direWolf', 'spiritWolf', 'raven'] },
      // Its whole pack: the grizzly, the dire wolves, the spirit wolves and the ravens (HOR-830).
      summonGrizzly: { units: ['grizzly', 'direWolf', 'spiritWolf', 'raven'] },
      // The vines wear D2's pods (druid.ts vineLook, HOR-2645), their own sheets empty.
      plaguePoppy: { units: ['poisonCreeper'], missiles: VINE_PODS },
      cycleOfLife: { units: ['carrionVine', 'poisonCreeper'], missiles: VINE_PODS },
      vines: { units: ['solarCreeper', 'carrionVine', 'poisonCreeper'], missiles: VINE_PODS },
      // The spirit before stays (spiritOn draws it every frame) until the evolved one's first cast takes over, which
      // waits while he's shifted.
      oakSage: { units: ['oakSage'] },
      heartOfWolverine: { units: ['heartOfWolverine', 'oakSage'] },
      spiritOfBarbs: { units: ['spiritOfBarbs', 'heartOfWolverine', 'oakSage'] },
      // The wereforms (FORMS): the form's sheets and D2's druidmorph as he turns and turns back.
      wearwolf: WOLF,
      fury: WOLF,
      wearbear: BEAR,
      maul: BEAR,
      shockWave: { units: BEAR.units, missiles: [...BEAR.missiles, 'shockwave'] },
    },
  },
  assassin: {
    skills: {
      // The sentries wear Charged Bolt Sentry's look (TRAP_UNIT), the Wakes theirs.
      chargedBoltSentry: { units: [SENTRY], missiles: ['sentrychargedbolt'] },
      lightningSentry: { units: [SENTRY], missiles: ['sentrylightninghit'] },
      deathSentry: { units: [SENTRY], missiles: ['sentrylightninghit', 'corpseexplosion', 'death_sentry'] },
      wakeOfFireSentry: { units: [WAKE], missiles: ['wake of destruction'] },
      infernoSentry: { units: [WAKE], missiles: ['inferno sentry 1', 'inferno sentry 2'] },
      bladeSentinel: { units: ['bladeCreeper'] },
      // Its phoenix release (phoenixMeteor, phoenixLightning, phoenixIce).
      royalStrike: { missiles: ['royalstrikechainlightning', 'royalstrikemeteorexplode', 'royalstrikemeteorfire', 'royalstrikechaosice'] },
      shadowWarrior: { missiles: ['shadowwarriorappear'] },
      shadowMaster: { missiles: ['shadowwarriorappear'] },
    },
    shared: ['lightning'],
    unused: ['bigblood1', 'bigblood2'],
  },
  amazon: {
    skills: {
      // Fire Arrow's Trail (HOR-2581) burns in D2's small fires.
      fireArrow: { missiles: ['firesmall'] },
      // Cold Arrow's Rime Trail and Freezing Arrow's Frost Field (HOR-2581): Blades of Ice's cubes, Holy Freeze's frost.
      coldArrow: { missiles: ['bladesoficecubes'] },
      lightningBolt: { missiles: ['lightningjavelin'] },
      // Lightning Fury's javelin forks into Chain Lightning's bolts (fork).
      lightningFury: { missiles: ['lightningfury', 'chainlightning'] },
      lightningStrike: { missiles: ['lightningstrike'] },
      chargedStrike: { missiles: ['chargedstrikebolt'] },
      freezingArrow: { missiles: ['freezingarrowexp1', 'freezingarrowexp2', 'holyfreeze'] },
      plagueJavelin: { lent: ['plaguejavelin', 'poisonjavcloud'] },
      immolationArrow: { lent: ['immolationarrow', 'explodingarrowexp', 'immolationfire'] },
      // Guided Arrow's arrow, lent: on The Siege's boons a Druid's flew as the placeholder orb (HOR-8756).
      guidedArrow: { lent: ['guidedarrow'] },
    },
    shared: ['lightning'],
    // The Necromancer's Poison Dagger, and her Slow Missiles' and Inner Sight's casts (passives here).
    unused: ['poisonpuff', 'cast_slowmissiles', 'cast_innersight'],
  },
  sorceress: {
    // Each skill brings its cast overlay (skills.txt castoverlay, SkillDef.castOverlay) but light_cast_1, which is shared.
    // An Iron Wolf's picks (HOR-1684, mercIronWolf.ts) are lent too, so the always-set art they draw is named for them.
    skills: {
      fireBolt: { missiles: ['fire_cast_1'], lent: ['firebolt'] },
      iceBolt: { missiles: ['ice_cast_1'] },
      blaze: { missiles: ['fire_cast_2'], lent: ['blaze', 'firemedium', 'firesmall'] },
      frozenArmor: { missiles: ['ice_cast_1'], lent: ['frozenarmor'] },
      shiverArmor: { missiles: ['ice_cast_2'] },
      chillingArmor: { missiles: ['ice_cast_3'], lent: ['chillarmor', 'chillingarmorbolt'] },
      inferno: { lent: ['infernoflame1', 'infernoflame2'] },
      // Static Ground (HOR-2581): Shock Web's field on the ground.
      staticField: { missiles: ['shock field on ground'], lent: ['lightning', 'light_cast_1'] },
      fireWall: { missiles: ['fire_cast_2'], lent: ['firewall', 'firemedium', 'firesmall'] },
      // Lightning's bolt (lightningBolt) is drawn in Chain Lightning's pieces.
      lightning: { missiles: ['chainlightning'], lent: ['lightning'] },
      chainLightning: { missiles: ['chainlightning'] },
      frozenOrb: { missiles: ['frozenorb', 'frozenorbexplode', 'frozenorbbolt', 'ice_cast_3'] },
      // Its burst where it hits, D2's CltHitSubMissile1 (sorceress.ts BURST_HITS, HOR-7351).
      glacialSpike: { missiles: ['glacialspike', 'freezingarrowexp1', 'ice_cast_2'] },
      // Its shards (sorceress.ts BLIZZARD_SHARDS) stay in her always set.
      blizzard: { missiles: ['ice_cast_3'], lent: ['blizzard1', 'blizzard4'] },
      chargedBolt: { lent: ['chargedbolt', 'light_cast_1'] },
      nova: { lent: ['nova', 'light_cast_1'] },
      frostNova: { missiles: ['frostnova', 'ice_cast_2'] },
      iceBlast: { missiles: ['iceblast', 'ice_cast_1'] },
      fireBall: { missiles: ['fireball', 'fire_cast_2'] },
      meteor: { missiles: ['meteorcenter', 'meteortail', 'meteor', 'meteorfire', 'meteorexplode', 'fire_cast_2'] },
      thunderStorm: { missiles: ['thunderstorm1', 'light_cast_2'] },
      // Its three heads (sorceress.ts HYDRA_HEADS, HOR-1284).
      hydra: { units: ['hydra', 'hydra2', 'hydra3'], missiles: ['hydra', 'fire_cast_2'] },
    },
    shared: ['firebolt', 'icebolt', 'chargedbolt', 'nova', 'blaze', 'firemedium', 'firesmall', 'firewall', 'light_cast_1', 'lightning'],
    // The Amazon's Freezing Arrow ejecta (its burst's centre is Glacial Spike's hit).
    unused: ['freezingarrowexp2'],
  },
  barbarian: {
    skills: {
      howl: { missiles: ['howl'] },
      // Whirlwind's Blazing Path (HOR-2581) burns in D2's small fires.
      // And its spin's whirl, lent: The Siege's boons give Whirlwind to other classes (HOR-8756).
      whirlwind: { missiles: ['firesmall'], lent: ['whirlwind'] },
      // Leap Attack's Quake (HOR-2581): Fissure's cracks.
      leapAttack: { missiles: ['erruption crack 1'] },
      // Its shockwave and its cast overlay (WarcryHit).
      warCry: { missiles: ['warcryshockwave', 'warcry'] },
      grimWard: { missiles: ['howl'], lent: ['grimwardmediumstart', 'grimwardmedium', 'grimwardmediumstop', 'curseterror'] },
      // The Act V mercenary's warcries (HOR-3658): Battle Cry's ring and its mark over the monsters, Taunt's over the one
      // it calls out, lent with his picks to a hero of another class. A Barbarian loads them up front as ever.
      battleCry: { lent: ['battlecry'] },
      taunt: { lent: ['taunt'] },
      // Battle Orders' and Battle Command's casts, lent to the other classes The Siege's boons give them to (HOR-8756).
      battleOrders: { lent: ['battleorders', 'battleorderscast'] },
      battleCommand: { lent: ['battlecommand'] },
    },
    // Grim Ward's large and small totems: ours is the medium one.
    unused: ['grimwardlarge', 'grimwardlargestart', 'grimwardlargestop', 'grimwardsmall', 'grimwardsmallstart', 'grimwardsmallstop'],
  },
  paladin: {
    skills: {
      holyBolt: { lent: ['holybolt', 'cast_undead', 'teethexplode'] },
      fistOfTheHeavens: { lent: ['handofgod', 'fistoftheheavensbolt', 'lightning'] },
    },
    // firesmall: Charge's and Holy Fire's Trails (HOR-2581) burn in D2's small fires (Holy Fire is an aura: no skill art).
    shared: ['lightning', 'hit_holyfire', 'charge', 'firesmall'],
  },
});
