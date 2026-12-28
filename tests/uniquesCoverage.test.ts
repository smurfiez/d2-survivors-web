// HOR-866: every unique of D2 and Lord of Destruction (1.14d's uniqueitems.txt) is in the game, on its own D2 base at
// its lvl, or in SKIPPED with the reason it isn't. Sets and runewords are another matter (HOR-174).
import { describe, expect, test } from 'vitest';
import { isOwnUnique } from '../src/game/ownUniques.ts';
import { D2R_SHARED_UNIQUES } from '../src/game/d2rItems.ts';
import ko from '../src/game/lang/ko.json';
import { artBase, baseList, describeItem, makeUnique, readItem, rollBase, rollItem, uniqueList } from '../src/game/items.ts';
import { CHARM_BASES, CHARM_UNIQUES, UBER_CHARMS } from '../tools/charm-codes.ts';
import { BASES as GEAR_CODES, UNIQUES as GEAR_UNIQUES } from '../tools/item-codes.ts';

/** What the extractor draws: the gear's bases and uniques and the charms' (HOR-1367). */
const EXTRACTED: Record<string, string> = { ...GEAR_CODES, ...CHARM_BASES };
const EXTRACTED_UNIQUES: Record<string, [index: string, base: string]> = { ...GEAR_UNIQUES, ...CHARM_UNIQUES, ...UBER_CHARMS };
import { useItemStats } from '../src/game/itemStats.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';

/**
 * uniqueitems.txt (1.14d, blizzhackers/d2data), every row with enabled 1 and a lvl, in its order: index, code, lvl. Left
 * out are its quest items, enabled but with no lvl, so never a drop (Amulet of the Viper vip, Staff of Kings msf,
 * Horadric Staff hst, Hell Forge Hammer hfh, KhalimFlail qf1, SuperKhalimFlail qf2), and its disabled rows (Azurewrath
 * on a Crystal Sword crs, beside the Phase Blade one listed; Constricting Ring; Darkfear). Rainbow Facet is eight rows,
 * so the 379 rows are 372 uniques.
 */
const D2_UNIQUES: [index: string, code: string, lvl: number][] = [
  ['The Gnasher', 'hax', 7], ['Deathspade', 'axe', 12], ['Bladebone', '2ax', 20], ['Mindrend', 'mpi', 28],
  ['Rakescar', 'wax', 36], ['Fechmars Axe', 'lax', 11], ['Goreshovel', 'bax', 19], ['The Chieftan', 'btx', 26],
  ['Brainhew', 'gax', 34], ['The Humongous', 'gix', 39], ['Iros Torch', 'wnd', 7], ['Maelstromwrath', 'ywn', 19],
  ['Gravenspine', 'bwn', 27], ['Umes Lament', 'gwn', 38], ['Felloak', 'clb', 4], ['Knell Striker', 'scp', 7],
  ['Rusthandle', 'gsc', 23], ['Stormeye', 'wsp', 31], ['Stoutnail', 'spc', 7], ['Crushflange', 'mac', 12],
  ['Bloodrise', 'mst', 20], ['The Generals Tan Do Li Ga', 'fla', 28], ['Ironstone', 'whm', 36], ['Bonesob', 'mau', 32],
  ['Steeldriver', 'gma', 39], ['Rixots Keen', 'ssd', 3], ['Blood Crescent', 'scm', 10], ['Krintizs Skewer', 'sbr', 14],
  ['Gleamscythe', 'flc', 18], ['Griswolds Edge', 'bsd', 23], ['Hellplague', 'lsd', 30], ['Culwens Point', 'wsd', 39],
  ['Shadowfang', '2hs', 16], ['Soulflay', 'clm', 26], ['Kinemils Awl', 'gis', 31], ['Blacktongue', 'bsw', 35],
  ['Ripsaw', 'flb', 35], ['The Patriarch', 'gsd', 39], ['Gull', 'dgr', 6], ['The Diggler', 'dir', 15],
  ['The Jade Tan Do', 'kri', 26], ['Irices Shard', 'bld', 34], ['The Dragon Chang', 'spr', 11],
  ['Razortine', 'tri', 16], ['Bloodthief', 'brn', 23], ['Lance of Yaggai', 'spt', 30],
  ['The Tannr Gorerod', 'pik', 36], ['Dimoaks Hew', 'bar', 11], ['Steelgoad', 'vou', 19], ['Soul Harvest', 'scy', 26],
  ['The Battlebranch', 'pax', 34], ['Woestave', 'hal', 38], ['The Grim Reaper', 'wsc', 39], ['Bane Ash', 'sst', 7],
  ['Serpent Lord', 'lst', 12], ['Lazarus Spire', 'cst', 24], ['The Salamander', 'bst', 28],
  ['The Iron Jang Bong', 'wst', 38], ['Pluckeye', 'sbw', 10], ['Witherstring', 'hbw', 18], ['Rimeraven', 'lbw', 20],
  ['Piercerib', 'cbw', 27], ['Pullspite', 'sbb', 34], ['Wizendraw', 'lbb', 35], ['Hellclap', 'swb', 36],
  ['Blastbark', 'lwb', 38], ['Leadcrow', 'lxb', 12], ['Ichorsting', 'mxb', 24], ['Hellcast', 'hxb', 36],
  ['Doomspittle', 'rxb', 38], ['War Bonnet', 'cap', 4], ['Tarnhelm', 'skp', 20], ['Coif of Glory', 'hlm', 19],
  ['Duskdeep', 'fhl', 23], ['Wormskull', 'bhm', 28], ['Howltusk', 'ghm', 34], ['Undead Crown', 'crn', 39],
  ['The Face of Horror', 'msk', 27], ['Greyform', 'qui', 10], ['Blinkbats Form', 'lea', 16],
  ['The Centurion', 'hla', 19], ['Twitchthroe', 'stu', 22], ['Darkglow', 'rng', 19], ['Hawkmail', 'scl', 20],
  ['Sparking Mail', 'chn', 23], ['Venomsward', 'brs', 27], ['Iceblink', 'spl', 30], ['Boneflesh', 'plt', 35],
  ['Rockfleece', 'fld', 38], ['Rattlecage', 'gth', 39], ['Goldskin', 'ful', 38], ['Victors Silk', 'aar', 38],
  ['Heavenly Garb', 'ltp', 39], ['Pelta Lunata', 'buc', 3], ['Umbral Disk', 'sml', 12], ['Stormguild', 'lrg', 18],
  ['Wall of the Eyeless', 'bsh', 27], ['Swordback Hold', 'spk', 20], ['Steelclash', 'kit', 23],
  ['Bverrit Keep', 'tow', 26], ['The Ward', 'gts', 35], ['The Hand of Broc', 'lgl', 7], ['Bloodfist', 'vgl', 12],
  ['Chance Guards', 'mgl', 20], ['Magefist', 'tgl', 31], ['Frostburn', 'hgl', 39], ['Hotspur', 'lbt', 7],
  ['Gorefoot', 'vbt', 12], ['Treads of Cthon', 'mbt', 20], ['Goblin Toe', 'tbt', 30], ['Tearhaunch', 'hbt', 39],
  ['Lenyms Cord', 'lbl', 10], ['Snakecord', 'vbl', 16], ['Nightsmoke', 'mbl', 27], ['Goldwrap', 'tbl', 36],
  ['Bladebuckle', 'hbl', 39], ['Nokozan Relic', 'amu', 14], ['The Eye of Etlich', 'amu', 20],
  ['The Mahim-Oak Curio', 'amu', 34], ['Nagelring', 'rin', 10], ['Manald Heal', 'rin', 20],
  ['The Stone of Jordan', 'rin', 39], ['Coldkill', '9ha', 44], ["Butcher's Pupil", '9ax', 47],
  ['Islestrike', '92a', 51], ["Pompe's Wrath", '9mp', 53], ['Guardian Naga', '9wa', 56],
  ["Warlord's Trust", '9la', 43], ['Spellsteel', '9ba', 47], ['Stormrider', '9bt', 49],
  ['Boneslayer Blade', '9ga', 50], ['The Minataur', '9gi', 53], ['Suicide Branch', '9wn', 41],
  ['Carin Shard', '9yw', 43], ['Arm of King Leoric', '9bw', 44], ['Blackhand Key', '9gw', 49],
  ['Dark Clan Crusher', '9cl', 42], ["Zakarum's Hand", '9sc', 45], ['The Fetid Sprinkler', '9qs', 46],
  ['Hand of Blessed Light', '9ws', 50], ['Fleshrender', '9sp', 46], ['Sureshrill Frost', '9ma', 47],
  ['Moonfall', '9mt', 50], ["Baezil's Vortex", '9fl', 53], ['Earthshaker', '9wh', 51], ['Bloodtree Stump', '9m9', 56],
  ['The Gavel of Pain', '9gm', 53], ['Bloodletter', '9ss', 38], ['Coldsteel Eye', '9sm', 39], ['Hexfire', '9sb', 41],
  ['Blade of Ali Baba', '9fc', 43], ["Ginther's Rift", '9cr', 45], ['Headstriker', '9bs', 47],
  ['Plague Bearer', '9ls', 49], ['The Atlantian', '9wd', 50], ['Crainte Vomir', '92h', 50],
  ['Bing Sz Wang', '9cm', 51], ['The Vile Husk', '9gs', 52], ['Cloudcrack', '9b9', 53],
  ['Todesfaelle Flamme', '9fb', 54], ['Swordguard', '9gd', 55], ['Spineripper', '9dg', 40],
  ['Heart Carver', '9di', 44], ["Blackbog's Sharp", '9kr', 46], ['Stormspike', '9bl', 49], ['The Impaler', '9sr', 39],
  ['Kelpie Snare', '9tr', 41], ['Soulfeast Tine', '9br', 43], ['Hone Sundan', '9st', 45],
  ['Spire of Honor', '9p9', 47], ['The Meat Scraper', '9b7', 49], ['Blackleach Blade', '9vo', 50],
  ["Athena's Wrath", '9s8', 50], ['Pierre Tombale Couant', '9pa', 51], ['Husoldal Evo', '9h9', 52],
  ["Grim's Burning Dead", '9wc', 52], ['Razorswitch', '8ss', 36], ['Ribcracker', '8ls', 39],
  ['Chromatic Ire', '8cs', 43], ['Warpspear', '8bs', 47], ['Skullcollector', '8ws', 49], ['Skystrike', '8sb', 36],
  ['Riphook', '8hb', 39], ['Kuko Shakaku', '8lb', 41], ['Endlesshail', '8cb', 44], ['Whichwild String', '8s8', 47],
  ['Cliffkiller', '8l8', 49], ['Magewrath', '8sw', 51], ['Godstrike Arch', '8lw', 54], ['Langer Briser', '8lx', 40],
  ['Pus Spiter', '8mx', 44], ['Buriza-Do Kyanon', '8hx', 59], ['Demon Machine', '8rx', 57],
  ['Peasent Crown', 'xap', 36], ['Rockstopper', 'xkp', 39], ['Stealskull', 'xlm', 43], ['Darksight Helm', 'xhl', 46],
  ['Valkiry Wing', 'xhm', 52], ['Crown of Thieves', 'xrn', 57], ["Blackhorn's Face", 'xsk', 49],
  ['Vampiregaze', 'xh9', 49], ['The Spirit Shroud', 'xui', 36], ['Skin of the Vipermagi', 'xea', 37],
  ['Skin of the Flayerd One', 'xla', 39], ['Ironpelt', 'xtu', 41], ['Spiritforge', 'xng', 43], ['Crow Caw', 'xcl', 45],
  ['Shaftstop', 'xhn', 46], ["Duriel's Shell", 'xrs', 49], ["Skullder's Ire", 'xpl', 50],
  ['Guardian Angel', 'xlt', 53], ['Toothrow', 'xld', 56], ["Atma's Wail", 'xth', 59], ['Black Hades', 'xul', 61],
  ['Corpsemourn', 'xar', 63], ["Que-Hegan's Wisdon", 'xtp', 59], ['Visceratuant', 'xuc', 36],
  ['Mosers Blessed Circle', 'xml', 39], ['Stormchaser', 'xrg', 43], ["Tiamat's Rebuke", 'xit', 46],
  ["Kerke's Sanctuary", 'xow', 52], ["Radimant's Sphere", 'xts', 58], ['Lidless Wall', 'xsh', 49],
  ['Lance Guard', 'xpk', 43], ['Venom Grip', 'xlg', 37], ['Gravepalm', 'xvg', 39], ['Ghoulhide', 'xmg', 44],
  ['Lavagout', 'xtg', 50], ['Hellmouth', 'xhg', 55], ['Infernostride', 'xlb', 37], ['Waterwalk', 'xvb', 40],
  ['Silkweave', 'xmb', 44], ['Wartraveler', 'xtb', 50], ['Gorerider', 'xhb', 55], ['String of Ears', 'zlb', 37],
  ['Razortail', 'zvb', 39], ['Gloomstrap', 'zmb', 45], ['Snowclash', 'ztb', 49], ["Thudergod's Vigor", 'zhb', 55],
  ['Harlequin Crest', 'uap', 69], ['Veil of Steel', 'uhm', 77], ["The Gladiator's Bane", 'utu', 85],
  ["Arkaine's Valor", 'upl', 85], ['Blackoak Shield', 'uml', 67], ['Stormshield', 'uit', 77],
  ['Hellslayer', '7bt', 71], ["Messerschmidt's Reaver", '7ga', 75], ["Baranar's Star", '7mt', 70],
  ["Schaefer's Hammer", '7wh', 83], ['The Cranium Basher', '7gm', 85], ['Lightsabre', '7cr', 66],
  ['Doombringer', '7b7', 75], ['The Grandfather', '7gd', 85], ['Wizardspike', '7dg', 69], ['Stormspire', '7wc', 78],
  ['Eaglehorn', '6l7', 77], ['Windforce', '6lw', 80], ["Bul Katho's Wedding Band", 'rin', 66],
  ["The Cat's Eye", 'amu', 58], ['The Rising Sun', 'amu', 73], ['Crescent Moon', 'amu', 58],
  ["Mara's Kaleidoscope", 'amu', 80], ["Atma's Scarab", 'amu', 60], ['Dwarf Star', 'rin', 53],
  ['Raven Frost', 'rin', 53], ["Highlord's Wrath", 'amu', 73], ["Saracen's Chance", 'amu', 55],
  ["Arreat's Face", 'baa', 50], ['Homunculus', 'nea', 50], ["Titan's Revenge", 'ama', 50],
  ["Lycander's Aim", 'am7', 50], ["Lycander's Flank", 'am9', 50], ['The Oculus', 'oba', 50],
  ['Herald of Zakarum', 'pa9', 50], ['Cutthroat1', '9tw', 50], ["Jalal's Mane", 'dra', 50], ['The Scalper', '9ta', 65],
  ['Bloodmoon', '7sb', 69], ['Djinnslayer', '7sm', 73], ['Deathbit', '9tk', 52], ['Warshrike', '7bk', 83],
  ['Gutsiphon', '6rx', 79], ['Razoredge', '7ha', 75], ['Demonlimb', '7sp', 71], ['Steelshade', 'ulm', 70],
  ['Tomb Reaver', '7pa', 86], ["Deaths's Web", '7gw', 74], ["Nature's Peace", 'rin', 77], ['Azurewrath', '7cr', 87],
  ["Seraph's Hymn", 'amu', 73], ['Fleshripper', '7kr', 76], ["Horizon's Tornado", '7fl', 72],
  ['Stone Crusher', '7wh', 76], ['Jadetalon', '7wb', 74], ['Shadowdancer', 'uhb', 79], ['Cerebus', 'drb', 71],
  ["Tyrael's Might", 'uar', 87], ['Souldrain', 'umg', 82], ['Runemaster', '72a', 80], ['Deathcleaver', '7wa', 78],
  ["Executioner's Justice", '7gi', 83], ['Stoneraven', 'amd', 72], ['Leviathan', 'uld', 73], ['Wisp', 'rin', 84],
  ["Gargoyle's Bite", '7ts', 78], ['Lacerator', '7b8', 76], ["Mang Song's Lesson", '6ws', 86],
  ['Viperfork', '7br', 79], ['Ethereal Edge', '7ba', 82], ["Demonhorn's Edge", 'bad', 69],
  ["The Reaper's Toll", '7s8', 83], ['Spiritkeeper', 'drd', 75], ['Hellrack', '6hx', 84], ['Alma Negra', 'pac', 85],
  ['Darkforge Spawn', 'nef', 72], ['Widowmaker', '6sw', 73], ["Bloodraven's Charge", 'amb', 79],
  ['Ghostflame', '7bl', 70], ['Shadowkiller', '7cs', 85], ['Gimmershred', '7ta', 78], ["Griffon's Eye", 'ci3', 84],
  ['Windhammer', '7m7', 76], ['Thunderstroke', 'amf', 77], ["Demon's Arch", '7s7', 76], ['Boneflame', 'nee', 80],
  ['Steelpillar', '7p7', 77], ["Nightwing's Veil", 'uhm', 75], ['Crown of Ages', 'urn', 86],
  ["Andariel's Visage", 'usk', 85], ['Dragonscale', 'pae', 84], ['Steel Carapice', 'uul', 74],
  ["Medusa's Gaze", 'uow', 84], ['Ravenlore', 'dre', 82], ['Boneshade', '7bw', 84], ['Flamebellow', '7gs', 79],
  ['Fathom', 'obf', 81], ['Wolfhowl', 'bac', 85], ['Spirit Ward', 'uts', 76], ["Kira's Guardian", 'ci2', 85],
  ["Ormus' Robes", 'uui', 83], ["Gheed's Fortune", 'cm3', 70], ['Stormlash', '7fl', 86],
  ["Halaberd's Reign", 'bae', 85], ['Spike Thorn', 'upk', 78], ["Dracul's Grasp", 'uvg', 84], ['Frostwind', '7ls', 78],
  ["Templar's Might", 'uar', 82], ["Eschuta's temper", 'obc', 80], ["Firelizard's Talons", '7lw', 75],
  ['Sandstorm Trek', 'uvb', 72], ['Marrowwalk', 'umb', 74], ["Heaven's Light", '7sc', 69],
  ['Arachnid Mesh', 'ulc', 87], ["Nosferatu's Coil", 'uvc', 68], ['Metalgrid', 'amu', 85],
  ["Verdugo's Hearty Cord", 'umc', 71], ['Carrion Wind', 'rin', 68], ['Giantskull', 'uh9', 73],
  ['Ironward', '7ws', 68], ['Annihilus', 'cm1', 110], ["Arioc's Needle", '7sr', 85], ['Cranebeak', '7mp', 71],
  ["Nord's Tenderizer", '7cl', 76], ['Earthshifter', '7gm', 77], ['Wraithflight', '7gl', 84], ['Bonehew', '7o7', 72],
  ["Ondal's Wisdom", '6cs', 74], ['The Reedeemer', '7sc', 80], ["Headhunter's Glory", 'ush', 83],
  ['Steelrend', 'uhg', 78], ['Rainbow Facet', 'jew', 85], ['Rainbow Facet', 'jew', 85], ['Rainbow Facet', 'jew', 85],
  ['Rainbow Facet', 'jew', 85], ['Rainbow Facet', 'jew', 85], ['Rainbow Facet', 'jew', 85],
  ['Rainbow Facet', 'jew', 85], ['Rainbow Facet', 'jew', 85], ['Hellfire Torch', 'cm2', 110],
];

/** The uniques the game leaves out, by index, and why. */
const SKIPPED: Record<string, string> = {
  'Rainbow Facet': 'a Jewel (jew), eight rows, one for each element on death and on level-up: the game has no sockets to put a jewel in',
};

const BASES = new Map(baseList().map((b) => [b.name, b]));
// D2's: ours (ownUniques.ts, HOR-9089) are no uniqueitems.txt row.
// D2 1.14d's: ours (ownUniques.ts) and D2R's (HOR-9458, d2rItems.ts) aside.
const UNIQUES = uniqueList().filter((u) => !isOwnUnique(u.name) && !D2R_SHARED_UNIQUES.some((d) => d.name === u.name));
/** The game's unique on `code` with uniqueitems.txt index `index`, by the extractor's map (tools/item-codes.ts). */
const gameUnique = (index: string, code: string) => {
  const name = Object.keys(EXTRACTED_UNIQUES).find((n) => EXTRACTED_UNIQUES[n][0] === index && EXTRACTED[EXTRACTED_UNIQUES[n][1]] === code);
  return name === undefined ? undefined : UNIQUES.find((u) => u.name === name);
};

describe("D2 1.14d's uniques", () => {
  test('every one is in the game, by its index on its base, at its lvl, or skipped with its reason', () => {
    const missing = D2_UNIQUES.filter(([index, code]) => !SKIPPED[index] && !gameUnique(index, code)).map(([index, code]) => `${index} (${code})`);
    expect(missing).toEqual([]);
    for (const [index, code, lvl] of D2_UNIQUES) {
      if (SKIPPED[index]) continue;
      const unique = gameUnique(index, code)!;
      expect(BASES.get(unique.base)!.code, index).toBe(code);
      expect(unique.lvl, index).toBe(lvl);
    }
  });

  test('the game has no other unique, and none it skips', () => {
    const rows = new Set(D2_UNIQUES.map(([index, code]) => `${index}|${code}`));
    for (const [name, [index, base]] of Object.entries(EXTRACTED_UNIQUES)) {
      expect(rows.has(`${index}|${EXTRACTED[base]}`), name).toBe(true);
      expect(SKIPPED[index], name).toBeUndefined();
    }
    expect(Object.keys(EXTRACTED_UNIQUES).sort()).toEqual(UNIQUES.map((u) => u.name).sort());
    for (const index of Object.keys(SKIPPED)) expect(D2_UNIQUES.some(([i]) => i === index), index).toBe(true);
  });

  test("379 rows, 372 uniques: 371 in the game (189 before HOR-866, Gheed's Fortune since HOR-1367, the ubers' Hellfire Torch and Annihilus since HOR-6135), Rainbow Facet out", () => {
    expect(D2_UNIQUES.length).toBe(379);
    expect(new Set(D2_UNIQUES.map(([index]) => index)).size).toBe(372);
    expect(UNIQUES.length).toBe(371);
    expect(D2_UNIQUES.filter(([index]) => SKIPPED[index]).length).toBe(8);
  });

  test("each new one's name in Korean is D2R's (item-names.json koKR)", () => {
    const korean = ko as Record<string, string>;
    expect(korean.Windforce).toBe('바람살');
    expect(korean['The Grandfather']).toBe('한아비');
    expect(korean["Tyrael's Might"]).toBe('티리엘의 권능');
    expect(korean['Sacred Armor']).toBe('세이크리드 아머');
    expect(korean['Thunder Maul']).toBe('썬더 마울');
    // HOR-866's, after the 189 from before; and each of their bases.
    for (const name of Object.keys(EXTRACTED_UNIQUES).slice(189)) {
      expect(korean[name], name).toBeDefined();
      expect(korean[EXTRACTED_UNIQUES[name][1]], EXTRACTED_UNIQUES[name][1]).toBeDefined();
    }
  });

  test('each makes, and a save code carries it back', () => {
    for (const u of UNIQUES) {
      const item = makeUnique(u, 20, u.lvl);
      expect(readItem(JSON.parse(JSON.stringify(item))), u.name).toEqual(item);
    }
  });

  test('the Elite ones drop at Hell item levels, never below their lvl', () => {
    const want = new Set(['Windforce', 'The Grandfather', "Tyrael's Might", 'Doombringer', "Andariel's Visage", 'Stormshield']);
    const seen = new Set<string>();
    seedRandom(866);
    // Hell's item levels and a Terror tier's, to 99. Since HOR-973 an elite unique is as scarce as its base: a Windforce,
    // The Grandfather or a Tyrael's Might is about 1 unique roll in 20,000 where its base is in reach (item level 85 on).
    for (let i = 0; i < 400_000 && seen.size < want.size; i++) {
      const itemLevel = 67 + (i % 33);
      const item = rollItem(20, 0, { minRarity: 'unique', itemLevel, difficulty: 'hell' });
      // A rare's name can be a unique's ("Spirit Ward"): a unique roll on a base with none in reach is one (HOR-973).
      const unique = item.rarity === 'unique' ? UNIQUES.find((u) => u.name === item.name) : undefined;
      if (unique) expect(unique.lvl, `${item.name} at item level ${itemLevel}`).toBeLessThanOrEqual(itemLevel);
      if (unique && want.has(item.name)) seen.add(item.name);
    }
    expect([...want].filter((name) => !seen.has(name))).toEqual([]);
  }, 60_000);
});

// The lines HOR-866 added for them: weapons.txt / armor.txt NormCode → UberCode, UltraCode, by kind or slot.
const LINES: Record<string, Record<string, [exceptional: string, elite: string]>> = {
  axe: { bax: ['9ba', '7ba'], mpi: ['9mp', '7mp'] },
  mace: { spc: ['9sp', '7sp'], mau: ['9m9', '7m7'], gma: ['9gm', '7gm'] },
  sword: { sbr: ['9sb', '7sb'], flc: ['9fc', '7fc'], bsw: ['9b9', '7b7'], flb: ['9fb', '7fb'] },
  dagger: { dir: ['9di', '7di'], kri: ['9kr', '7kr'], bkf: ['9bk', '7bk'] },
  spear: { tri: ['9tr', '7tr'], brn: ['9br', '7br'], spt: ['9st', '7st'] },
  polearm: { vou: ['9vo', '7vo'], scy: ['9s8', '7s8'], pax: ['9pa', '7pa'], wsc: ['9wc', '7wc'] },
  bow: { lbb: ['8l8', '6l7'] },
  crossbow: { mxb: ['8mx', '6mx'], rxb: ['8rx', '6rx'] },
  head: { fhl: ['xhl', 'uhl'], bhm: ['xh9', 'uh9'] },
  body: {
    hla: ['xla', 'ula'],
    rng: ['xng', 'ung'],
    scl: ['xcl', 'ucl'],
    brs: ['xrs', 'urs'],
    plt: ['xlt', 'ult'],
    gth: ['xth', 'uth'],
    ful: ['xul', 'uul'],
    aar: ['xar', 'uar'],
  },
  shield: { spk: ['xpk', 'upk'] },
};

describe("HOR-866's bases: the lines D2's uniques drop on", () => {
  const codes = new Map(baseList().map((b) => [b.code, b]));
  test("each line is in at its three tiers, anyone's, of its kind or slot, climbing in qlvl, with its own art", () => {
    let added = 0;
    for (const [kind, lines] of Object.entries(LINES)) {
      for (const [normal, [exceptional, elite]] of Object.entries(lines)) {
        const tiers = [normal, exceptional, elite].map((code) => codes.get(code)!);
        tiers.forEach((base, tier) => {
          expect(base, `${kind} ${normal}`).toBeDefined();
          expect(base.tier, base.name).toBe(tier);
          expect(base.cls, base.name).toBeUndefined();
          expect(base.kind ?? base.type, base.name).toBe(kind);
          expect(base.art, base.name).toBeUndefined();
          expect(artBase(base.name)).toBe(base.name);
          expect(EXTRACTED[base.name], base.name).toBe(base.code);
          added++;
        });
        expect(tiers[1].qlvl).toBeGreaterThan(tiers[0].qlvl);
        expect(tiers[2].qlvl).toBeGreaterThan(tiers[1].qlvl);
      }
    }
    expect(added).toBe(99);
  });

  test("a few against their rows: weapons.txt's damage, armor.txt's level and block", () => {
    const lines = (name: string) => describeItem(rollBase(name, 'normal', 20, 85), 'barbarian').lines.map((l) => l.text);
    // weapons.txt Thunder Maul (7gm): 2handmindam 33, 2handmaxdam 180, level 85.
    expect([codes.get('7gm')!.name, codes.get('7gm')!.qlvl]).toEqual(['Thunder Maul', 85]);
    expect(lines('Thunder Maul')).toContain('Two-Hand Damage: 33 to 180');
    // Bastard Sword (bsw): 1or2handed, mindam 7, maxdam 19, 2handmindam 20, 2handmaxdam 28.
    expect(lines('Bastard Sword')).toEqual(expect.arrayContaining(['One-Hand Damage: 7 to 19', 'Two-Hand Damage: 20 to 28']));
    // armor.txt Sacred Armor (uar): level 85. Blade Barrier (upk): block 20, and the Barbarian's BlockFactor 25.
    expect([codes.get('uar')!.name, codes.get('uar')!.qlvl]).toEqual(['Sacred Armor', 85]);
    // Its block shows with D2's tables in (the fixture's BlockFactor is charstats.txt's, the Barbarian's 25).
    useItemStats(ITEM_STATS);
    try {
      expect(lines('Blade Barrier')).toContain('Chance to Block: 45%');
    } finally {
      useItemStats(null);
    }
  });
});
