// The wiki's own words (HOR-3881): its headings and labels in both languages. The pages' rules are in pages/, the
// game's lines (a skill's, a passive's, a name) come from the game itself (data.ts). Korean in D2R's words, as the
// game's ko.json has them: 기술, 지속 효과, 진화, 공포 영역 단계, 웨이브, 우두머리.

export interface Line {
  en: string;
  ko: string;
}

const line = (en: string, ko: string): Line => ({ en, ko });

export const WIKI = {
  wiki: line('Wiki', '위키'),
  wikiTitle: line('D2 Survivors Wiki', 'D2 Survivors 위키'),
  wikiSub: line('How the game works, from its own code: every rule, number and exception.', '게임의 코드에서 가져온 게임의 모든 규칙, 수치, 예외.'),
  search: line('Search skills, passives and pages', '기술, 지속 효과, 문서 검색'),
  noResults: line('Nothing found.', '찾은 것이 없습니다.'),
  sections: line('Sections', '항목'),
  contents: line('Contents', '목차'),
  coming: line('Coming next', '다음에 추가될 항목'),
  build: line('From the game’s code as of build', '이 빌드의 게임 코드 기준:'),
  // Skills
  skills: line('Skills', '기술'),
  skillsSub: line('Every class’s skills, passives, evolutions and skill modifiers.', '모든 직업의 기술, 지속 효과, 진화, 기술 변형.'),
  howSkills: line('How skills work', '기술의 원리'),
  classes: line('Classes', '직업'),
  sharedPassives: line('Passives every class has', '모든 직업의 지속 효과'),
  passives: line('Passives', '지속 효과'),
  evolutions: line('Evolutions', '진화'),
  skill: line('Skill', '기술'),
  passive: line('Passive', '지속 효과'),
  evolution: line('Evolution', '진화'),
  tree: line('Tree', '트리'),
  element: line('Element', '원소'),
  required: line('Required level', '요구 레벨'),
  requiredD2: line('D2’s required level', '디아블로 II의 요구 레벨'),
  maxLevel: line('Max level', '최대 레벨'),
  level: line('Level', '레벨'),
  recharge: line('Recharge', '재사용 대기'),
  seconds: line('s', '초'),
  whatItDoes: line('What it does', '효과'),
  inThisGame: line('In this game', '이 게임에서는'),
  atLevel1: line('At level 1', '1레벨'),
  atMax: line('At max level', '최대 레벨'),
  everyLevel: line('Every level', '레벨별 효과'),
  rechargeNote: line('Recharge is before Faster Cast Rate.', '재사용 대기 시간은 시전 속도 증가 적용 전입니다.'),
  synergies: line('Synergies', '시너지'),
  synergiesNote: line('Each level of these raises this skill’s damage.', '아래 기술과 지속 효과의 레벨마다 이 기술의 피해가 증가합니다.'),
  mods: line('Skill modifiers', '기술 변형'),
  modsNote: line('One point from a Horadric Codex turns on one of these.', '호라드림의 고서에서 얻은 점수 1점으로 이 중 하나를 켭니다.'),
  evolvesInto: line('Evolves into', '진화 대상'),
  evolvesFrom: line('Evolved from', '진화 이전 기술'),
  catalyst: line('Catalyst', '촉매'),
  catalystOf: line('Catalyst of', '촉매 역할'),
  opensAt: line('From character level', '캐릭터 레벨'),
  keeps: line('The base never comes back after this evolution.', '이 진화 후에는 이전 기술이 다시 나오지 않습니다.'),
  returns: line('After it evolves, the base comes back to the level-up cards as a new skill at level 1.', '진화하면 이전 기술이 레벨 1의 새 기술로 레벨 업 카드에 다시 나옵니다.'),
  again: line('Once it evolves on, {base} can evolve into it again.', '이 기술이 다음 단계로 진화하면 {base}이(가) 다시 이 기술로 진화할 수 있습니다.'),
  onlyChest: line('An evolution: it comes from a chest, never from a level-up card.', '진화 기술입니다. 레벨 업 카드가 아닌 상자에서만 얻습니다.'),
  noEvolution: line('No evolution', '진화 없음'),
  sharedNote: line('Every class has this passive.', '모든 직업이 가진 지속 효과입니다.'),
  path: line('Path', '경로'),
  // Changed this build
  changes: line('Changed this build', '이번 빌드의 변경 사항'),
  changesSub: line('Every line of the wiki that differs from the last release.', '지난 릴리스와 달라진 위키의 모든 줄.'),
  changesSince: line('Compared with the wiki of build', '비교 대상 빌드:'),
  changesFirst: line('This is the wiki’s first release: nothing to compare yet.', '위키의 첫 릴리스입니다. 아직 비교할 것이 없습니다.'),
  changesNone: line('Nothing changed since then.', '그 뒤로 바뀐 것이 없습니다.'),
  was: line('Was', '이전'),
  now: line('Now', '현재'),
  // Terror
  terror: line('Terror tiers', '공포 영역 단계'),
  terrorSub: line('Hell’s endgame: tiers of waves, a boss on a clock, and a climb with no top.', '지옥 이후의 최종 콘텐츠: 웨이브로 이루어진 단계, 제한 시간 안의 우두머리, 끝없는 등반.'),
  anyTier: line('Any tier at a glance', '단계별 한눈에 보기'),
  anyTierNote: line('Life, damage and experience compare a monster with the same monster at tier 1, before affixes.', '생명력, 피해, 경험치는 속성 적용 전 같은 괴물의 1단계 값과 비교한 것입니다.'),
  tier: line('Tier', '단계'),
  monsters: line('Monsters', '괴물'),
  perWave: line('a wave', '웨이브당'),
  monsterLevel: line('Monster level', '괴물 레벨'),
  boss: line('boss', '우두머리'),
  players: line('/players', '/players'),
  life: line('Life', '생명력'),
  damage: line('Damage', '피해'),
  experience: line('Experience', '경험치'),
  affixes: line('Affixes', '속성'),
  magicFind: line('Magic Find', '마법 발견'),
  gold: line('gold', '골드'),
  items: line('items', '아이템'),
  itemLevel: line('Item level', '아이템 레벨'),
  eachMonster: line('each monster', '괴물 하나당'),
  eachHit: line('each hit', '공격 한 번당'),
  eachKill: line('each kill', '처치 한 번당'),
  wavesStrip: line('The most monsters standing at once, wave by wave', '웨이브별 동시에 서 있을 수 있는 최대 괴물 수'),
  wave: line('Wave', '웨이브'),
  milestones: line('Milestones', '주요 단계'),
  fromTier: line('From tier', '시작 단계'),
  affix: line('Affix', '속성'),
  yourClear: line('Your clear', '클리어 시간'),
} satisfies Record<string, Line>;

/** The front page's groups, in order (pages/types.ts Group). */
export const GROUPS = {
  start: line('Getting started', '시작하기'),
  hero: line('Your hero', '영웅'),
  skills: line('Skills', '기술'),
  items: line('Items', '아이템'),
  world: line('The camp and the world', '야영지와 세계'),
  endgame: line('Difficulties and endgame', '난이도와 최종 콘텐츠'),
  reference: line('Reference', '참고'),
} satisfies Record<string, Line>;

/** The sections still to be written (HOR-3880's sub-tickets), shown on the wiki's front page. */
export const COMING: Line[] = [
];

/** A skill's element in both languages (kit.ts Element). */
export const ELEMENTS: Record<string, Line> = {
  physical: line('Physical', '물리'),
  fire: line('Fire', '화염'),
  cold: line('Cold', '냉기'),
  lightning: line('Lightning', '번개'),
  poison: line('Poison', '독'),
  magic: line('Magic', '마법'),
};

/**
 * The Runewords page's list (render.ts runewordsList, items.ts startRunewords): its own words, its groups by what a
 * runeword's runes add as (weapon, body armour, shield, helm), and runes.txt's item types by name.
 */
export const RUNEWORDS_TEXT = {
  title: line('Every runeword', '모든 룬어'),
  intro: line(
    'Each runeword under the kind of item it goes in, by the item level it drops from. A runeword that takes two kinds is under both, as its runes add different properties in each. Link one by its name.',
    '룬어마다 들어가는 아이템 종류 아래에, 떨어지기 시작하는 아이템 레벨 순서로 있습니다. 두 종류에 들어가는 룬어는 두 곳 모두에 있으며, 룬이 종류마다 다른 속성을 더하기 때문입니다. 이름을 누르면 그 룬어로 가는 링크가 됩니다.',
  ),
  boxNote: line(
    'Each box lists its properties at the top of their ranges; the grey brackets give what each can roll. Lines that grow with character level are at level {level}.',
    '각 상자는 속성을 범위의 최댓값으로 보여 줍니다. 회색 괄호는 그 줄이 가질 수 있는 범위입니다. 캐릭터 레벨에 따라 커지는 줄은 {level}레벨 기준입니다.',
  ),
  filter: line('Filter by name, rune or item type', '이름, 룬, 아이템 종류로 찾기'),
  group: line('Item type', '아이템 종류'),
  all: line('Every item type', '모든 아이템 종류'),
  count: line('{n} runewords', '룬어 {n}개'),
  sockets: line('{n} sockets', '홈 {n}개'),
  level: line('Level {n}', '레벨 {n}'),
  dropsFrom: line('drops from item level {n}', '아이템 레벨 {n}부터'),
} satisfies Record<string, Line>;

/**
 * The Items page's jewel affix list (HOR-6125, render.ts jewelsList, items.ts startJewels): its own words, the tables'
 * heads, and which rarities an affix rolls on.
 */
export const JEWELS_TEXT = {
  intro: line(
    'Every affix a jewel can roll, prefixes then suffixes, each at the top of its range; the grey brackets give what it can roll. A jewel rolls an affix from its item level on, and a rare jewel never rolls one that is magic only.',
    '주얼에 붙을 수 있는 모든 접사를 접두사, 접미사 순서로 범위의 최댓값으로 보여 줍니다. 회색 괄호는 그 줄이 가질 수 있는 범위입니다. 주얼은 표의 아이템 레벨부터 그 접사가 붙으며, 마법 전용 접사는 희귀 주얼에 붙지 않습니다.',
  ),
  prefix: line('Prefix', '접두사'),
  suffix: line('Suffix', '접미사'),
  property: line('Property', '속성'),
  level: line('From item level', '최소 아이템 레벨'),
  rolls: line('Rolls on', '붙는 등급'),
  both: line('Magic and rare', '마법, 희귀'),
  magic: line('Magic only', '마법 전용'),
} satisfies Record<string, Line>;

/**
 * The Tools of the Trade page's list of lines (HOR-8848, render.ts craftLinesList, craftLines.ts startCraftLines): its
 * pickers, its table's heads, where a line is from and the base picker's groups.
 */
export const CRAFT_LINES_TEXT = {
  intro: line(
    'Pick a class and a base to see every line the craft can deal on it. Normal, Magic, Rare and Unique are the card’s colour, and each column says what the line gives on a card of that colour; a dash means it never comes on that card. Lines that depend on your level are read at level 99. A unique line goes up to the best unique of that kind of item, named under it, so it can pass the magic affix of the same stat: a Ring’s Mana stolen is 6% as an affix and Manald Heal’s 7% as a unique line. An item never gets the same line twice, nor one stat both as an affix and as a unique line. Different lines can all come together, even two of one kind such as +2 Blizzard and +3 Glacial Spike or two skill trees, except the rows marked *, which block each other: All Resistances and a single resistance, and Enhanced Damage or Attack Rating and the affix giving both.',
    '직업과 베이스를 고르면 제작에서 그 베이스에 나올 수 있는 모든 줄을 보여 줍니다. 보통, 마법, 희귀, 고유는 카드의 색이며, 각 열은 그 색 카드에서 그 줄이 주는 값입니다. 대시는 그 색 카드로는 나오지 않는다는 뜻입니다. 레벨에 따라 달라지는 줄은 레벨 99 기준입니다. 고유 아이템 줄은 같은 종류 아이템 중 가장 좋은 고유 아이템의 수치까지 올라가며, 그 아이템 이름이 아래에 표시됩니다. 그래서 같은 능력치의 마법 접사보다 높을 수 있습니다. 반지의 마나 훔침은 접사로 6%, 고유 아이템 줄로는 마날드 치유 반지의 7%입니다. 한 아이템에 같은 줄은 두 번 붙지 않으며, 같은 능력치가 접사와 고유 아이템 줄로 함께 붙지도 않습니다. 서로 다른 줄은 같은 종류라도 모두 함께 붙을 수 있습니다. +2 눈보라와 +3 빙하 가시, 두 가지 기술 계열도 함께 붙습니다. 다만 *로 표시된 줄은 서로 막습니다: 모든 저항과 단일 저항, 그리고 피해 증가나 공격 등급과 그 둘을 함께 주는 접사입니다.',
  ),
  cls: line('Class', '직업'),
  base: line('Base', '베이스'),
  count: line('{n} lines', '{n}줄'),
  line: line('Line', '줄'),
  normal: line('Normal', '보통'),
  magic: line('Magic', '마법'),
  rare: line('Rare', '희귀'),
  unique: line('Unique', '고유'),
  affix: line('Magic affix', '마법 접사'),
  uniqueLine: line('From a unique item', '고유 아이템에서'),
  recipeLine: line('From a Diablo II crafting recipe', '디아블로 II 제작 공식에서'),
  sockets: line('Sockets', '홈'),
  weapons: line('Weapons', '무기'),
  armour: line('Armor', '방어구'),
  jewellery: line('Rings and amulets', '반지와 목걸이'),
  quivers: line('Quivers', '화살통'),
} satisfies Record<string, Line>;

/** The list's groups, in order: the kind of item a runeword goes in, by what its runes add as (gems.txt). */
export const RUNEWORD_GROUPS = {
  weapons: line('Weapons', '무기'),
  armor: line('Body armor', '갑옷'),
  shields: line('Shields', '방패'),
  helms: line('Helms', '투구'),
} satisfies Record<string, Line>;

/** runes.txt's item types (itype1-6) a runeword takes, by name: D2's itemtypes.txt codes. */
export const RUNEWORD_TYPES: Record<string, Line> = {
  weap: line('Weapons', '무기'),
  mele: line('Melee weapons', '근접 무기'),
  miss: line('Bows and crossbows', '활과 석궁'),
  swor: line('Swords', '검'),
  axe: line('Axes', '도끼'),
  mace: line('Maces', '둔기'),
  hamm: line('Hammers', '망치'),
  club: line('Clubs', '곤봉'),
  scep: line('Scepters', '홀'),
  staf: line('Staves', '지팡이'),
  wand: line('Wands', '마법봉'),
  knif: line('Daggers', '단검'),
  pole: line('Polearms', '미늘창'),
  h2h: line('Claws', '클러'),
  tors: line('Body armor', '갑옷'),
  helm: line('Helms', '투구'),
  shld: line('Shields', '방패'),
  pala: line('Paladin shields', '성기사 방패'),
};

/** The Uniques and Sets pages' own words (render.ts itemsPage, items.ts): the items themselves are the game's, drawn in the browser. */
export const ITEMS_TEXT = {
  uniques: line('Uniques', '고유 아이템'),
  uniquesSub: line('Every unique in the game, with its picture and its item box.', '게임의 모든 고유 아이템과 그 그림, 아이템 설명.'),
  uniquesIntro: line(
    'A unique is one of Diablo II’s named gold items: its own base and its own properties, each rolled within its range when it drops. The stash’s Uniques tab keeps one of each, for every hero.',
    '고유 아이템은 디아블로 II의 이름 있는 금색 아이템입니다. 기본 아이템과 속성이 정해져 있고, 각 속성은 떨어질 때 범위 안에서 정해집니다. 보관함의 고유 탭은 모든 영웅이 함께 쓰며, 아이템마다 하나씩 보관합니다.',
  ),
  sets: line('Sets', '세트 아이템'),
  setsSub: line('Every set, its pieces and its bonuses.', '모든 세트와 그 아이템, 세트 보너스.'),
  setsIntro: line(
    'A set item is one of a set’s named green pieces, with its own properties. Wearing more pieces of its set turns on its green lines and the set’s own bonuses; the whole set turns on all of them. The stash’s Uniques tab keeps one of each set item too.',
    '세트 아이템은 세트를 이루는 이름 있는 녹색 아이템이며, 자체 속성이 있습니다. 같은 세트를 더 많이 착용할수록 녹색 속성과 세트 보너스가 켜지고, 세트를 모두 착용하면 전부 켜집니다. 보관함의 고유 탭은 세트 아이템도 하나씩 보관합니다.',
  ),
  boxNote: line(
    'Each box is the game’s item box, every line at the top of its range; the grey brackets give what it can roll. Lines that grow with character level are at level {level}.',
    '각 상자는 게임의 아이템 설명이며, 모든 줄을 범위의 최댓값으로 보여 줍니다. 회색 괄호는 그 줄이 가질 수 있는 범위입니다. 캐릭터 레벨에 따라 커지는 줄은 {level}레벨 기준입니다.',
  ),
  setNote: line('Here the whole set is worn, so every green line is on.', '여기서는 세트 전체를 착용한 상태라 녹색 줄이 모두 켜져 있습니다.'),
  loading: line('Loading the game’s files…', '게임 파일을 불러오는 중…'),
  needFiles: line(
    'This list is drawn from Diablo II’s own files: every item’s picture and properties come from them, never from this page. It needs the site’s hosted files, or this browser playing with your own.',
    '이 목록은 디아블로 II의 파일로 그립니다. 모든 아이템의 그림과 속성은 이 페이지가 아니라 그 파일에서 나옵니다. 사이트의 호스팅 파일이나, 이 브라우저에서 쓰는 내 파일이 필요합니다.',
  ),
  setUp: line('Set up your files', '내 파일 설정하기'),
  filterUniques: line('Filter by name or base', '이름이나 기본 아이템으로 찾기'),
  filterSets: line('Filter by name or set', '이름이나 세트로 검색'),
  category: line('Category', '종류'),
  all: line('Every category', '모든 종류'),
  countUniques: line('{n} uniques', '고유 아이템 {n}개'),
  countSets: line('{n} sets', '세트 {n}개'),
  none: line('Nothing matches.', '일치하는 것이 없습니다.'),
  setBonuses: line('Set bonuses', '세트 보너스'),
  pieces: line('{n} pieces worn', '{n}개 착용'),
  fullSet: line('Full set', '세트 전체'),
} satisfies Record<string, Line>;
