// The wiki's Getting started page (HOR-3883): what the game is and its loop, what a player needs to play it (their own
// Diablo II or D2R, the website's hosted files, the desktop app), and the controls: keyboard and mouse, a gamepad,
// and the HUD. Every number comes from the game's code.
import { CLASSIC_MPQS } from '../../../tools/install-check.ts';
import { ACT_LENGTH } from '../../game/acts/index.ts';
import { CRAFT_UNLOCK } from '../../game/craft.ts';
import { BELT_COLUMNS } from '../../game/belt.ts';
import { ROSTER } from '../../game/classes/index.ts';
import { DPS_LINES } from '../../game/dpsPanel.ts';
import { fastClearRow } from '../../game/endLines.ts';
import { actJumpRow, siegeRows } from '../../game/siege/siege.ts';
import { METER_WINDOW } from '../../game/damageMeter.ts';
import { BUTTON, buttonName, DEAD_ZONE, DEFAULT_BINDINGS, PAD_ACTION_LABELS, PAD_ACTIONS, type PadAction, type PadFamily } from '../../game/gamepad.ts';
import { CARD_GRACE_MS, CARDS_BELT_REST_MS } from '../../game/keyRoute.ts';
import { both } from '../data.ts';
import { HERO_MARK, MARK_STYLE, type MarkKind } from '../../game/automap.ts';
import { glyphCells, glyphSize } from '../../game/mapGlyphs.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

/** A colour as CSS: #rrggbb. */
const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** A map mark's picture as the automap draws it (mapGlyphs.ts), each of its pixels PX across, on the map's dark ground. */
function markSvg(kind: MarkKind) {
  const PX = 3;
  const { glyph, color } = MARK_STYLE[kind];
  const { w, h } = glyphSize(glyph);
  const box = 11 * PX;
  const x0 = (box - w * PX) / 2;
  const y0 = (box - h * PX) / 2;
  const cells = glyphCells(glyph).map(([x, y]) => `<rect x="${x0 + x * PX}" y="${y0 + y * PX}" width="${PX}" height="${PX}"/>`).join('');
  const svg = `<svg class="wiki-mark" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}" role="img" aria-hidden="true"><rect width="${box}" height="${box}" rx="4" fill="#141210"/><g fill="${hex(color)}">${cells}</g></svg>`;
  return { en: svg, ko: svg };
}

/** The hero's own mark, a white cross (automap.ts HERO_MARK), drawn as the marks are. */
function heroSvg() {
  const PX = 3;
  const box = 11 * PX;
  const c = box / 2;
  const r = HERO_MARK.size * PX * 0.75;
  const svg = `<svg class="wiki-mark" width="${box}" height="${box}" viewBox="0 0 ${box} ${box}" role="img" aria-hidden="true"><rect width="${box}" height="${box}" rx="4" fill="#141210"/><path d="M${c - r} ${c}H${c + r}M${c} ${c - r}V${c + r}" stroke="${hex(HERO_MARK.color)}" stroke-width="${PX}"/></svg>`;
  return { en: svg, ko: svg };
}

/**
 * The automap's legend (HOR-7273): every mark it draws, from the map's own pictures and colours, so the two can't drift
 * apart. The shape says what a thing is, the colour which kind.
 */
const MAP_MARKS: [MarkKind, Line][] = [
  ['champion', { en: 'A champion', ko: '정예 괴물' }],
  ['unique', { en: 'A unique monster, a pack leader or a super unique', ko: '고유 괴물, 무리의 우두머리, 특급 고유 괴물' }],
  ['named', { en: 'A named monster a quest or a key asks for: Rakanishu, the Countess, the Summoner, Nihlathak and the like', ko: '퀘스트나 열쇠에 필요한 이름 있는 괴물: 라카니슈, 백작, 소환사, 니흘라탁 등' }],
  ['boss', { en: 'The act’s boss, Baal’s clone or Uber Tristram’s Prime Evils (it pulses)', ko: `막 우두머리, ${both('Baal').ko ?? '바알'}의 분신, ${both('Uber Tristram').ko ?? '우버 트리스트럼'}의 대악마들 (깜박임)` }],
  ['thief', { en: 'The treasure thief', ko: '보물 도둑' }],
  ['uniqueItem', { en: 'A unique item or runeword (it pulses)', ko: '고유 아이템이나 룬어 (깜박임)' }],
  ['newUniqueItem', { en: 'A unique, set item or runeword not yet in your collection (it pulses)', ko: '아직 수집품에 없는 고유·세트 아이템이나 룬어 (깜박임)' }],
  ['setItem', { en: 'A set item', ko: '세트 아이템' }],
  ['rareItem', { en: 'A rare item', ko: '희귀 아이템' }],
  ['keptItem', { en: 'Gear a loot filter line at KEEP names', ko: '아이템 필터에서 보관으로 둔 줄의 장비' }],
  ['charmItem', { en: 'A charm', ko: '부적' }],
  ['jewelItem', { en: 'A jewel', ko: '주얼' }],
  ['essenceItem', { en: 'An essence', ko: '정수' }],
  ['codexItem', { en: 'The Horadric Codex, an uber key or organ', ko: '호라드림의 고서, 우버 열쇠나 장기' }],
  ['chest', { en: 'A chest', ko: '상자' }],
  ['boonChest', { en: 'A golden chest in The Siege: one more boon', ko: '공성전의 황금 상자: 은총 하나 더' }],
  ['shrine', { en: 'A shrine', ko: '신단' }],
  ['portal', { en: 'A red portal', ko: '붉은 차원문' }],
  ['quest', { en: 'Where a quest sends you', ko: '퀘스트가 보내는 곳' }],
];

export const MAP_LEGEND: Table = {
  head: [
    { en: 'Mark', ko: '표시' },
    { en: 'What it is', ko: '뜻' },
  ],
  rows: [[heroSvg(), { en: 'You', ko: '영웅' }], ...MAP_MARKS.map(([kind, what]): Line[] => [markSvg(kind), what])],
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const seconds = (ms: number) => String(ms / 1000);
/** A game string's Korean as ko.json has it, else `fallback`. */
const ko = (en: string, fallback: string) => both(en).ko ?? fallback;

// literal: src/game/ownFiles/setup.ts:37 NEEDED_BYTES (1.1e9), not exported.
const OWN_FILES_GB = 1.1;
// literal: src/game/upgrades.ts:979 rollLevelUp's rollChoices(build, 3, …), the level-up's hand.
const LEVEL_UP_CARDS = 3;

const NEEDED_MPQS = [...CLASSIC_MPQS.base, ...CLASSIC_MPQS.expansion, ...CLASSIC_MPQS.patch].join(', ');
const OPTIONAL_MPQS = CLASSIC_MPQS.optional.join(', ');

/** The keyboard in a run, as Game.ts and hud.ts read it. */
const KEYS: [Line, Line][] = [
  [
    { en: '↑ ↓ ← →', ko: '↑ ↓ ← →' },
    { en: 'Walk, as a click or a held mouse button does.', ko: '클릭이나 마우스 버튼을 누른 채 걷는 것처럼 걷습니다.' },
  ],
  [
    { en: 'W', ko: 'W' },
    { en: 'Swap to your other weapon set, I or II (<a href="@wiki/items/#inventory">Items</a>).', ko: '다른 무기 세트(I 또는 II)로 바꿉니다(<a href="@wiki/items/#inventory">아이템</a>).' },
  ],
  [
    { en: 'Esc or P', ko: 'Esc 또는 P' },
    { en: 'The Esc menu, the run paused. Esc shuts the skill tree first.', ko: 'Esc 메뉴를 열고 판을 일시정지합니다. 기술 트리가 열려 있으면 Esc가 먼저 닫습니다.' },
  ],
  [
    { en: 'Space', ko: 'Space' },
    {
      en: 'Shuts every open panel at once, as Diablo II’s clear screen. On the death and victory screens it presses the first button, as Enter does: PLAY AGAIN after a Softcore death.',
      ko: '디아블로 II의 화면 정리처럼 열린 창을 한 번에 모두 닫습니다. 사망 및 승리 화면에서는 Enter처럼 첫 번째 버튼을 누릅니다. 소프트코어에서 죽은 뒤에는 다시 플레이입니다.',
    },
  ],
  [
    { en: 'C or I', ko: 'C 또는 I' },
    { en: 'The character screen and inventory, in a run and in the camp.', ko: '판과 야영지에서 캐릭터 화면과 인벤토리.' },
  ],
  [
    { en: 'H', ko: 'H' },
    { en: 'The character screen with the Charms window in the paper doll’s place.', ko: '장비 그림 대신 부적 창이 열린 캐릭터 화면.' },
  ],
  [
    { en: 'O', ko: 'O' },
    { en: 'The mercenary’s panel. Again to shut it.', ko: '용병 창. 다시 누르면 닫힙니다.' },
  ],
  [
    { en: 'T', ko: 'T' },
    { en: 'The skill tree.', ko: '기술 트리.' },
  ],
  [
    { en: 'Q', ko: 'Q' },
    { en: 'The Quest Log.', ko: '퀘스트 기록.' },
  ],
  [
    { en: 'Tab', ko: 'Tab' },
    { en: 'The automap, in a run and in the camp: the overlay, the corner map, then off.', ko: '판과 야영지에서 자동 지도: 화면 위 지도, 구석 지도, 끄기 순서로 바뀝니다.' },
  ],
  [
    { en: `1-${BELT_COLUMNS}`, ko: `1-${BELT_COLUMNS}` },
    { en: 'Drink from that column of the belt, in a run.', ko: '판에서 벨트의 해당 열에 있는 물약을 마십니다.' },
  ],
  [
    { en: 'Alt, held', ko: 'Alt (누르고 있기)' },
    { en: 'Every item’s name on the floor.', ko: '바닥에 있는 모든 아이템의 이름.' },
  ],
  [
    { en: 'M', ko: 'M' },
    { en: 'Sound and music off or on. The game keeps it, and a run that starts muted says so.', ko: '소리와 음악을 끄거나 켭니다. 이 설정은 유지되며, 소리가 꺼진 채 판을 시작하면 알려 줍니다.' },
  ],
  [
    { en: 'L', ko: 'L' },
    { en: 'The damage a second, in a run: OFF, SIMPLE, DETAILED.', ko: '판에서 초당 피해 표시: 꺼짐, 간단, 상세.' },
  ],
];

/** What each pad action does in a run, by gamepad.ts PadAction. */
const PAD_DOES: Record<PadAction, Line> = {
  potion1: { en: 'Drink from the belt’s column 1.', ko: '벨트 1열의 물약을 마십니다.' },
  potion2: { en: 'Drink from the belt’s column 2.', ko: '벨트 2열의 물약을 마십니다.' },
  potion3: { en: 'Drink from the belt’s column 3.', ko: '벨트 3열의 물약을 마십니다.' },
  potion4: { en: 'Drink from the belt’s column 4.', ko: '벨트 4열의 물약을 마십니다.' },
  interact: {
    en: 'Walks you into the act’s open portal, or to the act’s smith if he is nearer. At an endgame level’s end it takes the nearest of its portals at once, or goes to the smith or The Siege’s stash chest if nearer. In the camp, to the nearest person, the stash, a hero by the fire or the waypoint.',
    ko: '막의 열린 차원문으로 걸어 들어가거나, 막의 대장장이가 더 가까우면 그에게 갑니다. 엔드게임 레벨의 끝에서는 가장 가까운 차원문을 바로 타거나, 대장장이나 공성전의 보관함 상자가 더 가까우면 그쪽으로 갑니다. 야영지에서는 가장 가까운 사람, 보관함, 모닥불 곁의 영웅 또는 웨이포인트로 갑니다.',
  },
  character: { en: 'The character screen and inventory.', ko: '캐릭터 화면과 인벤토리.' },
  mercenary: { en: 'The mercenary’s panel.', ko: '용병 창.' },
  automap: { en: 'The automap.', ko: '자동 지도.' },
  skills: { en: 'The skill tree.', ko: '기술 트리.' },
  menu: { en: 'The game menu.', ko: '게임 메뉴.' },
  pickPrev: { en: 'Picks the held skill to the left, framed on the strip.', ko: '보유한 기술 중 왼쪽 기술을 고르며, 기술 줄에 테두리로 표시됩니다.' },
  pickNext: { en: 'Picks the held skill to the right.', ko: '보유한 기술 중 오른쪽 기술을 고릅니다.' },
  rest: { en: 'Rests the picked skill, or takes it up again.', ko: '고른 기술을 휴식시키거나 다시 사용합니다.' },
  items: { en: 'Held: every item’s name on the floor.', ko: '누르고 있으면 바닥에 있는 모든 아이템의 이름이 보입니다.' },
  dps: { en: 'Steps the damage a second.', ko: '초당 피해 표시를 바꿉니다.' },
  swap: { en: 'Swaps to your other weapon set, I or II.', ko: '다른 무기 세트(I 또는 II)로 바꿉니다.' },
};

/** The action labels ko.json has no line for. */
const PAD_LABEL_KO: Partial<Record<PadAction, string>> = {
  potion1: '벨트 1',
  potion2: '벨트 2',
  potion3: '벨트 3',
  potion4: '벨트 4',
  character: '캐릭터',
  automap: '자동 지도',
  menu: '게임 메뉴',
};

const D_PAD_KO: Record<number, string> = {
  [BUTTON.up]: '방향 패드 위',
  [BUTTON.down]: '방향 패드 아래',
  [BUTTON.left]: '방향 패드 왼쪽',
  [BUTTON.right]: '방향 패드 오른쪽',
};

/** A face or shoulder button by its three pads' names: "X (Square, Y)", Xbox's first, then PlayStation's and Switch Pro's. */
const pads = (button: number) => `${buttonName(button, 'xbox')} (${buttonName(button, 'playstation')}, ${buttonName(button, 'switch')})`;

/** A button's name on `family`'s pad, in both languages: the D-pad's words in Korean, the pad's own letters as printed. */
function padButton(button: number, family: PadFamily): Line {
  const en = buttonName(button, family);
  return { en, ko: D_PAD_KO[button] ?? en };
}

function padTable(): Section['tables'] {
  const families: PadFamily[] = ['xbox', 'playstation', 'switch'];
  return [
    {
      head: [
        { en: 'Action', ko: '동작' },
        { en: 'Xbox', ko: 'Xbox' },
        { en: 'PlayStation', ko: 'PlayStation' },
        { en: 'Switch Pro', ko: 'Switch Pro' },
        { en: 'What it does', ko: '효과' },
      ],
      rows: PAD_ACTIONS.map((action) => [
        { en: PAD_ACTION_LABELS[action], ko: ko(PAD_ACTION_LABELS[action], PAD_LABEL_KO[action] ?? PAD_ACTION_LABELS[action]) },
        ...families.map((family) => padButton(DEFAULT_BINDINGS[action], family)),
        PAD_DOES[action],
      ]),
    },
  ];
}

function sections(): Section[] {
  const actMinutes = ACT_LENGTH / 60;
  const bosses = ['Andariel', 'Duriel', 'Mephisto', 'Diablo', 'Baal'];
  const bossesEn = bosses.join(', ');
  const bossesKo = bosses.map((b) => ko(b, b)).join(', ');
  // The endgame's HUD rows, as the game words them (HOR-8735, HOR-8740): the Pit's fast clear, The Siege's tier and fast act.
  const game = (en: string, fallback: string): Line => ({ en, ko: ko(en, fallback) });
  const pitRow = game(fastClearRow(0) ?? '', '3:30까지 클리어: +3단계');
  const [top, next] = siegeRows(87, 42);
  const siegeTop = game(top, '공포 영역 87');
  const siegeNext = game(next, '공포 영역 88까지 0:42');
  const actRow = game(actJumpRow(0) ?? '', '1:55 안에 클리어: +2분');
  return [
    {
      id: 'the-game',
      title: { en: 'The game', ko: '게임 소개' },
      rules: [
        {
          en: `D2 Survivors is a survivors game on Diablo II’s art, sound and rules. Monsters come at you from every side, and you keep moving while your skills fight them.`,
          ko: `D2 Survivors는 디아블로 II의 그래픽, 사운드, 규칙으로 만든 서바이버 장르 게임입니다. 괴물이 사방에서 몰려오고, 당신은 계속 움직이며 기술이 괴물과 싸웁니다.`,
        },
        {
          en: `You play one of Diablo II’s <b>${ROSTER.length}</b> classes. Each class has its own skills, passives and gear, and one hero.`,
          ko: `디아블로 II의 <b>${ROSTER.length}</b>개 직업 중 하나로 플레이합니다. 직업마다 기술, 지속 효과, 장비가 따로 있으며 영웅은 하나입니다.`,
        },
        {
          en: `Your skills cast on their own, each on its own recharge. You never aim or press a skill: you only move.`,
          ko: `기술은 저절로 시전되며, 기술마다 재사용 대기 시간이 따로 있습니다. 조준하거나 기술 키를 누를 필요가 없습니다. 움직이기만 하면 됩니다.`,
        },
        {
          en: `A run is five acts of <b>${actMinutes}</b> minutes each, through Diablo II’s areas in order. Each act ends with its boss: ${bossesEn}.`,
          ko: `한 판은 각 <b>${actMinutes}</b>분짜리 막 다섯 개로 이루어지며, 디아블로 II의 지역을 순서대로 지나갑니다. 막마다 우두머리로 끝납니다: ${bossesKo}.`,
        },
        {
          en: `The stamina bar at the bottom runs down over the act. When it runs out, the act boss comes. Kill him and his red portal takes you to the next act.`,
          ko: `화면 아래의 지구력 막대가 막이 진행되는 동안 줄어듭니다. 막대가 다 줄면 막 우두머리가 나옵니다. 그를 처치하면 붉은 차원문이 다음 막으로 데려갑니다.`,
        },
        {
          en: `Each kill leaves an experience gem. Each level you gain pauses the run on <b>${LEVEL_UP_CARDS}</b> cards: a new skill or passive, or a level of one you hold. You pick one.`,
          ko: `괴물을 처치하면 경험치 보석이 떨어집니다. 레벨이 오를 때마다 판이 멈추고 카드 <b>${LEVEL_UP_CARDS}</b>장이 나옵니다. 새 기술이나 지속 효과, 또는 가진 것의 레벨 하나입니다. 그중 하나를 고릅니다.`,
        },
        {
          en: `Act bosses and some elites drop chests. A chest gives more level-ups, or evolves a skill that is ready, and gold.`,
          ko: `막 우두머리와 일부 정예가 상자를 떨어뜨립니다. 상자는 레벨 업을 더 주거나 준비된 기술을 진화시키며, 골드도 줍니다.`,
        },
        {
          en: `Monsters drop Diablo II’s gear and gold. Gear you pick up is yours at once. The gold goes into your bank as the run ends.`,
          ko: `괴물은 디아블로 II의 장비와 골드를 떨어뜨립니다. 주운 장비는 바로 내 것이 됩니다. 골드는 판이 끝날 때 보관됩니다.`,
        },
        {
          en: `A death ends the run. Killing Baal opens Nightmare for that class: you can go on into it in the same run, or end the run there. Nightmare’s Baal opens Hell, and Hell’s Baal opens the endgame: the <a href="@wiki/terror/">Terror tiers</a>, a climb for depth, and <a href="@wiki/the-siege/">The Siege</a>, one long run to farm, its tier climbing with the clock. Clearing Terror ${CRAFT_UNLOCK} opens Charsi’s <a href="@wiki/tools-of-the-trade/">Tools of the Trade</a>, a run to craft one item.`,
          ko: `죽으면 판이 끝납니다. 바알을 처치하면 그 직업의 악몽 난이도가 열리며, 같은 판에서 이어 가거나 판을 끝낼 수 있습니다. 악몽의 바알은 지옥을, 지옥의 바알은 엔드게임을 엽니다. 깊이를 겨루는 <a href="@wiki/terror/">공포 영역 단계</a>와, 시계에 따라 단계가 오르며 파밍하는 하나의 긴 판인 <a href="@wiki/the-siege/">공성전</a>입니다. 공포 영역 ${CRAFT_UNLOCK}단계를 클리어하면 아이템 하나를 제작하는 찰시의 판, <a href="@wiki/tools-of-the-trade/">장인의 도구</a>가 열립니다.`,
        },
        {
          en: `How a run plays, act by act: <a href="@wiki/a-run/">A run</a>. What lasts from one run to the next: <a href="@wiki/saves/">Saves</a>.`,
          ko: `한 판의 진행은 <a href="@wiki/a-run/">한 판</a>에, 판에서 판으로 남는 것은 <a href="@wiki/saves/">저장 데이터</a>에 있습니다.`,
        },
      ],
    },
    {
      id: 'the-camp',
      title: { en: 'The camp between runs', ko: '판 사이의 야영지' },
      rules: [
        {
          en: `The main menu has PLAY ONLINE, PLAY OFFLINE and OPTIONS, or PLAY and OPTIONS where online play isn’t open. PLAY OFFLINE (or PLAY) leads to START and SAVES. NEWS, in its top right corner, lists what changed in each build. Its gems glow gold while there is something new.`,
          ko: `메인 메뉴에는 온라인 플레이, 오프라인 플레이, 설정이 있으며, 온라인 플레이가 열리지 않은 곳에서는 플레이와 설정이 있습니다. 오프라인 플레이(또는 플레이)를 누르면 시작과 저장 데이터가 나옵니다. 오른쪽 위의 새 소식은 빌드마다 바뀐 점을 보여 주며, 새 내용이 있으면 보석이 금색으로 빛납니다.`,
        },
        {
          en: `START takes you into the Rogue Encampment as the hero you played last. Every run ends back there.`,
          ko: `시작을 누르면 마지막으로 플레이한 영웅으로 도적 야영지에 들어갑니다. 모든 판은 그곳으로 돌아와 끝납니다.`,
        },
        {
          en: `The waypoint is the way into a run. It lists each start under the act it starts in: Normal, Nightmare and Hell under Act I, your saved run as Continue, and the Terror tiers and The Siege (under Act V) once they are open. Only Tools of the Trade starts from Charsi instead.`,
          ko: `웨이포인트가 판에 들어가는 길입니다. 시작 지점이 시작하는 막 아래에 나열됩니다. 1막 아래에 보통, 악몽, 지옥이 있고, 저장된 진행은 계속으로, 공포 영역 단계와 공성전(5막 아래)은 열린 뒤에 나옵니다. 장인의 도구만은 대신 찰시에게서 시작합니다.`,
        },
        {
          en: `The other classes’ heroes stand round the bonfire. Click one to play as that hero.`,
          ko: `다른 직업의 영웅들이 모닥불 주위에 서 있습니다. 한 명을 클릭하면 그 영웅으로 플레이합니다.`,
        },
        {
          en: `Charsi sells gear and her upgrades for your banked gold, and buys what you sell. At her Forge she tempers, cleans and upgrades your items (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>), and once it is open she starts Tools of the Trade. Gheed gambles. Akara sells potions and caster weapons, and resets or restarts your hero. Kashya hires mercenaries. Deckard Cain hands out the quests’ rewards once you have freed him. The stash chest opens the stash.`,
          ko: `찰시는 보관한 골드로 장비와 업그레이드를 팔고, 파는 물건을 사 줍니다. 대장간에서는 아이템을 강화하고, 초기화하고, 업그레이드하며(<a href="@wiki/charsis-forge/">찰시의 대장간</a>), 열린 뒤에는 장인의 도구를 시작하게 해 줍니다. 기드는 도박을 합니다. 아카라는 물약과 시전 무기를 팔고 영웅을 다시 뽑거나 처음부터 다시 시작하게 해 줍니다. 카샤는 용병을 고용합니다. 데커드 케인은 구출한 뒤부터 퀘스트 보상을 줍니다. 보관함 상자를 열면 보관함이 열립니다.`,
        },
        {
          en: `The Dark Wanderer by the bonfire switches between your Softcore and Hardcore saves: see <a href="@wiki/saves/">Saves</a>.`,
          ko: `모닥불 곁의 어둠의 방랑자는 소프트코어와 하드코어 저장 데이터를 오갑니다. <a href="@wiki/saves/">저장 데이터</a>를 보세요.`,
        },
        {
          en: `To quit the desktop app, press EXIT under OPTIONS on the main menu, or close its window. On the website, close the browser tab. Your heroes, items and gold are saved.`,
          ko: `데스크톱 앱은 메인 메뉴의 설정 아래 나가기를 누르거나 창을 닫으면 끝납니다. 웹사이트에서는 브라우저 탭을 닫으세요. 영웅과 아이템, 골드는 저장되어 있습니다.`,
        },
        {
          en: `Without Diablo II’s menu art in your files, a plain class select stands in: Normal only, with no camp and no Options.`,
          ko: `파일에 디아블로 II의 메뉴 그래픽이 없으면 간단한 직업 선택 화면이 대신 나옵니다. 보통 난이도만 있고, 야영지와 설정은 없습니다.`,
        },
      ],
    },
    {
      id: 'what-you-need',
      title: { en: 'What you need', ko: '필요한 것' },
      rules: [
        {
          en: `The game ships none of Blizzard’s files. It plays from your own Diablo II and Lord of Destruction (1.14), or Diablo II: Resurrected, read once on your computer. Nothing is uploaded.`,
          ko: `게임에는 블리자드의 파일이 들어 있지 않습니다. 내 디아블로 II와 파괴의 군주(1.14), 또는 디아블로 II: 레저렉션을 컴퓨터에서 한 번 읽어 플레이합니다. 아무것도 업로드되지 않습니다.`,
        },
        {
          en: `A classic install needs ${NEEDED_MPQS}. Music and speech are optional: ${OPTIONAL_MPQS}.`,
          ko: `클래식 설치에는 ${NEEDED_MPQS}가 필요합니다. 음악과 음성은 선택입니다: ${OPTIONAL_MPQS}.`,
        },
        {
          en: `A Diablo II: Resurrected install works too, from Battle.net or Steam. Its sounds and music are D2R’s own.`,
          ko: `Battle.net이나 Steam의 디아블로 II: 레저렉션 설치도 됩니다. 소리와 음악은 레저렉션의 것입니다.`,
        },
        {
          en: `With both on your computer, the desktop app’s first setup takes Diablo II: Resurrected, where <a href="@wiki/skills/warlock/">the Warlock</a> comes from. CHANGE FOLDER there picks the other. To switch later, choose Re-extract game files… in the app’s menu, then CHANGE FOLDER.`,
          ko: `컴퓨터에 둘 다 있으면 데스크톱 앱의 첫 설정은 <a href="@wiki/skills/warlock/">악마술사</a>가 나오는 디아블로 II: 레저렉션을 사용합니다. 그 화면의 폴더 변경으로 다른 쪽을 고를 수 있습니다. 나중에 바꾸려면 앱 메뉴에서 게임 파일 다시 추출…을 고른 뒤 폴더 변경을 누르십시오.`,
        },
        {
          en: `On the website, the setup page reads your install in the browser: pick its folder, then EXTRACT. The install may be inside the folder you pick, such as a Steam library. The setup names what a wrong folder lacks.`,
          ko: `웹사이트에서는 설정 페이지가 브라우저 안에서 설치를 읽습니다. 폴더를 고른 뒤 추출을 누릅니다. 고른 폴더 안에 설치가 있어도 됩니다(예: Steam 라이브러리). 잘못된 폴더는 무엇이 빠졌는지 알려 줍니다.`,
        },
        {
          en: `It works in desktop Chrome, Edge, Firefox and Safari, and keeps about <b>${OWN_FILES_GB} GB</b> in the browser. It asks the browser to keep them for good.`,
          ko: `데스크톱 Chrome, Edge, Firefox, Safari에서 작동하며, 브라우저에 약 <b>${OWN_FILES_GB} GB</b>를 보관합니다. 브라우저에 계속 보관해 달라고 요청합니다.`,
        },
        {
          en: `When a new build reads some of the files differently, the game sends you to the setup to extract only those again. Chrome and Edge remember the folder. Firefox and Safari ask you to pick it again, and the page names it.`,
          ko: `새 빌드가 일부 파일을 다르게 읽으면 설정 페이지로 이동해 그 부분만 다시 추출합니다. Chrome과 Edge는 폴더를 기억합니다. Firefox와 Safari에서는 폴더를 다시 골라야 하며, 페이지가 그 폴더 이름을 알려 줍니다.`,
        },
        {
          en: `Options, GAME OPTIONS, GAME FILES opens the setup again, outside a run: to extract again, or to remove the files from the browser.`,
          ko: `판 밖에서 설정, 게임 설정, 게임 파일을 누르면 설정 페이지가 다시 열립니다. 다시 추출하거나 브라우저에서 파일을 지울 수 있습니다.`,
        },
        {
          en: `While the site still serves them, the setup also offers HOSTED FILES: the game downloads its art and sound from the site as you play. The setup warns they are going away very soon. Then the website plays only from your own files.`,
          ko: `사이트가 아직 제공하는 동안에는 설정 페이지에서 사이트의 파일도 고를 수 있습니다. 플레이하는 동안 사이트에서 그래픽과 사운드를 내려받습니다. 설정 페이지는 곧 없어진다고 경고합니다. 그 뒤 웹사이트는 내 파일로만 플레이합니다.`,
        },
        {
          en: `Once the hosted files end, a browser without your own files gets a page saying the hosted version has ended, with no game: the way to your own files or the desktop app, and your Softcore save to download.`,
          ko: `사이트의 파일이 끝나면 내 파일이 없는 브라우저에 사이트의 파일로 플레이하는 버전이 끝났다는 페이지가 게임 없이 나옵니다. 내 파일을 쓰는 길이나 데스크톱 앱, 그리고 소프트코어 저장 데이터 내려받기가 있습니다.`,
        },
        {
          en: `Your heroes stay in the browser with or without game files. Switching between your own files and the hosted files changes nothing in your save.`,
          ko: `영웅들은 게임 파일이 있든 없든 브라우저에 남습니다. 내 파일과 사이트의 파일을 바꿔도 저장 데이터는 바뀌지 않습니다.`,
        },
        {
          en: `On the website, once the site has a new build, the menus and the camp say “A new build is ready: click to reload”. It never shows during a run. The preview at /next/ reloads into the new build by itself there.`,
          ko: `웹사이트에서 새 빌드가 나오면 메뉴와 야영지에 “새 빌드 준비 완료: 클릭하여 새로 고침”이 나옵니다. 판 중에는 나오지 않습니다. /next/ 미리보기는 그곳에서 저절로 새 빌드로 다시 불러옵니다.`,
        },
      ],
    },
    {
      id: 'desktop-app',
      title: { en: 'The desktop app', ko: '데스크톱 앱' },
      rules: [
        {
          en: `The desktop app plays from your install with no browser. It is for a Mac on macOS 13 or later, Apple Silicon or Intel (each its own download), Windows and Linux, the Steam Deck included. The Linux app is a beta.`,
          ko: `데스크톱 앱은 브라우저 없이 내 설치에서 플레이합니다. macOS 13 이상의 Mac(Apple Silicon 또는 Intel, 각각 따로 받습니다), Windows, Linux(Steam Deck 포함)용이 있습니다. Linux 앱은 베타입니다.`,
        },
        {
          en: `On its first launch it looks for Diablo II or D2R in the usual places, or asks you to locate it, then extracts it once. It checks first that the disk has room, and says how much it needs. It names a Diablo III or IV folder, a D2R that Battle.net is still updating, a drive it can’t read, and a copy stopped as it starts, most often by an antivirus, each with what to do.`,
          ko: `처음 실행하면 흔히 설치되는 곳에서 디아블로 II나 레저렉션을 찾거나, 직접 위치를 고르게 한 뒤 한 번 추출합니다. 먼저 디스크에 공간이 있는지 확인하고, 얼마나 필요한지 알려 줍니다. 디아블로 III나 IV의 폴더, Battle.net이 아직 업데이트 중인 레저렉션, 읽을 수 없는 드라이브, 시작하자마자 멈춘 복사(대개 백신 프로그램 때문)는 각각 그렇다고 알려 주고 해야 할 일을 안내합니다.`,
        },
        {
          en: `An extraction that stops part way, as on a PC short of memory, starts again once on the steps it had left, one at a time.`,
          ko: `메모리가 부족한 PC처럼 추출이 도중에 멈추면, 남은 단계부터 한 번에 하나씩 한 번 더 시작합니다.`,
        },
        {
          en: `After an update that reads any of the files differently, it extracts them all again on its own. Its menu’s Re-extract game files… extracts everything again too, as does RE-EXTRACT when online play can’t use your files.`,
          ko: `파일을 다르게 읽는 업데이트 뒤에는 모든 파일을 저절로 다시 추출합니다. 앱 메뉴의 게임 파일 다시 추출…도 모두 다시 추출하며, 온라인 플레이에서 내 파일을 쓸 수 없을 때 나오는 다시 추출도 같습니다.`,
        },
        {
          en: `The app carries this wiki, written from its own build. WIKI in the main menu’s top right corner opens it in a window of its own, offline, which can stay open beside the game. On the website WIKI opens it in a new tab.`,
          ko: `앱에는 앱 자신의 빌드로 쓰인 이 위키가 들어 있습니다. 메인 메뉴 오른쪽 위의 ${ko('WIKI', '위키')}를 누르면 오프라인으로 따로 창이 열리고, 게임 옆에 띄워 둘 수 있습니다. 웹사이트에서는 ${ko('WIKI', '위키')}가 새 탭으로 엽니다.`,
        },
        {
          en: `It updates itself. A newer build downloads in the background, and the menu’s corner says “Update ready: click to restart”. Options, GAME OPTIONS, AUTO UPDATE turns the checks off.`,
          ko: `앱은 스스로 업데이트합니다. 새 빌드를 백그라운드에서 내려받고, 메뉴 구석에 “업데이트 준비 완료: 클릭하여 재시작”이 나옵니다. 설정, 게임 설정, 자동 업데이트로 확인을 끌 수 있습니다.`,
        },
        {
          en: `While it’s open, the app helps check other players’ online runs. Options, GAME OPTIONS, HELP CHECK RUNS turns it off. This ends when online play closes on December 31, 2026.`,
          ko: `앱이 열려 있는 동안 다른 플레이어의 온라인 기록 확인을 돕습니다. 설정, 게임 설정, ${ko('HELP CHECK RUNS', '기록 확인 돕기')}로 끌 수 있습니다. 2026년 12월 31일 온라인 플레이가 종료되면 이 기능도 끝납니다.`,
        },
        {
          en: `Windows warns about the installer the first time, as it isn’t signed: choose More info, then Run anyway.`,
          ko: `설치 프로그램이 서명되지 않아 Windows가 처음에 경고합니다. 추가 정보, 실행을 차례로 누르세요.`,
        },
        {
          en: `Full screen is Ctrl+Cmd+F on a Mac and F11 on Windows and Linux, or FULL SCREEN in Options, VIDEO OPTIONS. The app opens the next time as you left it.`,
          ko: `전체 화면은 Mac에서 Ctrl+Cmd+F, Windows와 Linux에서 F11, 또는 설정의 비디오 설정에 있는 전체 화면입니다. 다음 실행 때 마지막 상태로 열립니다.`,
        },
        {
          en: `Its save is on your disk, apart from every browser. SAVES carries it across: see <a href="@wiki/saves/">Saves</a>.`,
          ko: `앱의 저장 데이터는 어떤 브라우저와도 따로 디스크에 있습니다. 저장 데이터 메뉴로 옮길 수 있습니다. <a href="@wiki/saves/">저장 데이터</a>를 보세요.`,
        },
      ],
    },
    {
      id: 'keyboard-and-mouse',
      title: { en: 'Keyboard and mouse', ko: '키보드와 마우스' },
      rules: [
        {
          en: `Click a spot to walk there, or hold the left mouse button and steer with the pointer. The arrow keys walk too, and take over from the mouse.`,
          ko: `원하는 곳을 클릭하면 걸어가고, 왼쪽 마우스 버튼을 누른 채로 포인터로 방향을 잡을 수 있습니다. 방향키로도 걸으며, 마우스보다 우선합니다.`,
        },
        {
          en: `Options, KEYBOARD lists every key below and rebinds it: choose a key, press Enter, then press the new one. Each action takes a key and a second key, and Delete takes one off. A key another action had leaves it, and that action shows in red until it gets one. MOVE WITH WASD puts walking on W, A, S and D as well as the arrows, and weapon swap on E. RESET TO DEFAULTS puts every key back. Esc never changes. The keys stay in this browser, and every hint names the key you bound. The first time W, A, S or D moves nothing in a run, or W swaps your weapons, a line says where walking went, once in this browser.`,
          ko: `설정, 키보드에서 아래의 모든 키를 보고 바꿀 수 있습니다. 키를 고르고 Enter를 누른 뒤 새 키를 누르세요. 동작마다 키와 보조 키 두 개를 지정할 수 있으며, Delete로 하나를 지웁니다. 다른 동작이 쓰던 키를 지정하면 그 동작은 키를 잃고, 새 키를 받을 때까지 빨간색으로 표시됩니다. WASD로 이동을 고르면 방향키와 함께 W, A, S, D로도 걷고, 무기 교체는 E로 바뀝니다. 기본값으로 초기화는 모든 키를 처음대로 되돌립니다. Esc는 바뀌지 않습니다. 키 설정은 이 브라우저에 저장되며, 모든 안내는 지정한 키 이름으로 나옵니다. 판에서 W, A, S, D가 처음으로 아무것도 움직이지 않거나 W가 무기를 바꾸면, 걷기가 어디로 옮겨졌는지 알려 주는 줄이 이 브라우저에서 한 번 나옵니다.`,
        },
        {
          en: `A clicked spot your hero can’t reach, such as a tree, a boulder or past a wall, lets go once your hero gets no nearer.`,
          ko: `나무, 바위, 벽 너머처럼 닿을 수 없는 곳을 클릭하면, 더 가까이 가지 못하는 순간 멈춥니다.`,
        },
        {
          en: `Right-click a skill’s slot, in the build strip or beside the skill tree, to rest it. A rested skill stops casting until you right-click it again. A saved run keeps it rested. Passives can’t be rested. A skill your gear casts on its own rests the same way, and stays rested in every run until you take it up again.`,
          ko: `기술 줄이나 기술 트리 옆의 기술 칸을 마우스 오른쪽 버튼으로 클릭하면 휴식시킵니다. 휴식 중인 기술은 다시 오른쪽 클릭할 때까지 시전되지 않습니다. 저장된 진행에도 휴식 상태가 남습니다. 지속 효과는 휴식시킬 수 없습니다. 장비가 스스로 시전하는 기술도 같은 방법으로 휴식시키며, 다시 사용할 때까지 모든 판에서 휴식 상태로 남습니다.`,
        },
        {
          en: `At a level-up, 1-${LEVEL_UP_CARDS} pick a card, R rerolls, X skips and B banishes. For the first <b>${seconds(CARD_GRACE_MS)}</b> seconds the cards fade in and take nothing: a click, tap or pad press counts only if it starts after that, and a key only if pressed after it, since you click, tap and drink all the time in a run.`,
          ko: `레벨 업에서 1-${LEVEL_UP_CARDS}로 카드를 고르고, R은 리롤, X는 스킵, B는 제외입니다. 진행 중에는 계속 클릭하고 터치하고 물약을 마시기 때문에, 카드는 처음 <b>${seconds(CARD_GRACE_MS)}</b>초 동안 서서히 나타나며 아무것도 받지 않습니다. 그 뒤에 시작한 클릭, 터치, 패드 입력과 그 뒤에 누른 키만 카드 선택으로 칩니다.`,
        },
        {
          en: `For <b>${seconds(CARDS_BELT_REST_MS)}</b> seconds after the level-up’s cards close, the belt keys drink nothing, so a card’s key pressed twice doesn’t drink a potion.`,
          ko: `레벨 업 카드가 닫힌 뒤 <b>${seconds(CARDS_BELT_REST_MS)}</b>초 동안은 벨트 키로 물약을 마시지 않습니다. 카드 키를 두 번 눌러도 물약을 마시지 않게 하기 위해서입니다.`,
        },
        {
          en: `The mouse’s back and forward buttons do nothing in the game.`,
          ko: `마우스의 뒤로 및 앞으로 버튼은 게임에서 아무 일도 하지 않습니다.`,
        },
        {
          en: `On the website, Back, Ctrl+W or F5 during a run makes the browser ask first: the run is saved, but CONTINUE starts the act over.`,
          ko: `웹사이트에서 판 도중 뒤로, Ctrl+W, F5를 누르면 브라우저가 먼저 묻습니다. 진행은 저장되지만 계속을 누르면 그 막을 처음부터 다시 시작합니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Key', ko: '키' },
            { en: 'What it does', ko: '효과' },
          ],
          rows: KEYS,
        },
      ],
    },
    {
      id: 'gamepad',
      title: { en: 'A gamepad', ko: '게임패드' },
      rules: [
        {
          en: `A gamepad plays the whole game: Xbox, PlayStation and Switch Pro pads, in Chrome, Edge, Firefox, Safari and the desktop app. The pad or the keys, whichever you used last, has the screen. While another window has the focus the pad drives nothing, so you can use it in another game with the desktop app open.`,
          ko: `게임패드로 게임 전체를 플레이할 수 있습니다. Chrome, Edge, Firefox, Safari, 데스크톱 앱에서 Xbox, PlayStation, Switch Pro 패드가 작동합니다. 패드와 키보드 중 마지막으로 쓴 쪽이 화면을 다룹니다. 다른 창이 포커스를 가지고 있을 때는 패드가 아무것도 조작하지 않으므로, 데스크톱 앱을 켜 둔 채 다른 게임에서 패드를 쓸 수 있습니다.`,
        },
        {
          en: `A device the browser has no standard layout for (a pad in D-input mode, a flight rudder, a wheel’s pedals) is used only once it has pressed a button. Its stick then steers nothing until it moves from where it rested, so a throttle left at one end doesn’t walk you.`,
          ko: `브라우저에 표준 배치가 없는 장치(D-input 모드 패드, 비행 러더, 레이싱 휠 페달)는 버튼을 한 번 누른 뒤에야 쓰입니다. 그 뒤로도 스틱은 놓여 있던 자리에서 움직이기 전까지 아무것도 조종하지 않으므로, 한쪽 끝에 둔 스로틀 때문에 영웅이 걸어가지 않습니다.`,
        },
        {
          en: `The left stick walks you, slower when pushed part way. Your skills still cast on their own.`,
          ko: `왼쪽 스틱으로 걷고, 조금만 밀면 천천히 걷습니다. 기술은 여전히 저절로 시전됩니다.`,
        },
        {
          en: `In the menus, the D-pad or the stick moves, the bottom face button confirms, and the right one or Start goes back.`,
          ko: `메뉴에서는 방향 패드나 스틱으로 움직이고, 아래쪽 버튼으로 확인하며, 오른쪽 버튼이나 Start로 돌아갑니다.`,
        },
        {
          en: `On the other screens (the level-up’s cards, Charsi’s, the character screen, the waypoint, the Quest Log, SAVES) a gold frame moves between what a click would press, and the bottom face button presses it. At a level-up, ${pads(BUTTON.west)} rerolls, ${pads(BUTTON.north)} skips and ${pads(BUTTON.rb)} banishes.`,
          ko: `다른 화면(레벨 업 카드, 찰시의 창, 캐릭터 화면, 웨이포인트, 퀘스트 기록, 저장 데이터)에서는 금색 테두리가 클릭할 수 있는 곳 사이를 움직이고, 아래쪽 버튼으로 누릅니다. 레벨 업에서는 ${pads(BUTTON.west)}가 리롤, ${pads(BUTTON.north)}가 스킵, ${pads(BUTTON.rb)}가 제외입니다.`,
        },
        {
          en: `In the inventory and stash, ${pads(BUTTON.south)} picks up and puts down, ${pads(BUTTON.west)} equips, and ${pads(BUTTON.north)} sells or stashes. ${pads(BUTTON.north)} does nothing on worn gear or a charm, nor just as the screen opens. ${pads(BUTTON.lb)} held compares, as Shift does.`,
          ko: `인벤토리와 보관함에서 ${pads(BUTTON.south)}로 집고 내려놓으며, ${pads(BUTTON.west)}로 장착하고, ${pads(BUTTON.north)}로 팔거나 보관합니다. 착용한 장비나 부적 위에서, 그리고 화면이 막 열렸을 때는 ${pads(BUTTON.north)}가 아무것도 하지 않습니다. ${pads(BUTTON.lb)}를 누르고 있으면 Shift처럼 비교합니다.`,
        },
        {
          en: `While you use the pad, the screens’ hints name its buttons.`,
          ko: `패드를 쓰는 동안에는 화면의 안내가 패드 버튼 이름으로 나옵니다.`,
        },
        {
          en: `While you use the pad, the mouse pointer is hidden. It comes back as soon as you move the mouse.`,
          ko: `패드를 쓰는 동안에는 마우스 포인터가 숨겨집니다. 마우스를 움직이면 바로 다시 나타납니다.`,
        },
        {
          en: `A hit taken and an act boss’s death rumble the pad, where the browser can.`,
          ko: `피해를 받거나 막 우두머리가 죽으면, 브라우저가 지원하는 경우 패드가 진동합니다.`,
        },
        {
          en: `Options, CONTROLLER: CONTROLLER on or off, RUMBLE on or off, STICK DEAD ZONE from <b>${pct(DEAD_ZONE.min)}</b> to <b>${pct(DEAD_ZONE.max)}</b> (<b>${pct(DEAD_ZONE.default)}</b> at first), each action below rebound, and RESET TO DEFAULTS. A button you give to an action takes it from the action that had it, which gets the old button.`,
          ko: `설정, 컨트롤러: 컨트롤러 켜기/끄기, 진동 켜기/끄기, 스틱 데드존 <b>${pct(DEAD_ZONE.min)}</b>-<b>${pct(DEAD_ZONE.max)}</b>(처음에는 <b>${pct(DEAD_ZONE.default)}</b>), 아래 동작의 버튼 바꾸기, 기본값으로 초기화가 있습니다. 동작에 버튼을 지정하면 그 버튼을 쓰던 동작은 이전 버튼을 받습니다.`,
        },
        {
          en: `With CONTROLLER off the game reads no gamepad at all, so a pad you use in another program does nothing here. Turn it back on with the mouse, the keys or a tap.`,
          ko: `컨트롤러를 끄면 게임이 게임패드를 전혀 읽지 않으므로, 다른 프로그램에서 쓰는 패드가 여기서는 아무 동작도 하지 않습니다. 마우스, 키보드, 터치로 다시 켤 수 있습니다.`,
        },
        {
          en: `The controller’s settings stay in this browser.`,
          ko: `컨트롤러 설정은 이 브라우저에 저장됩니다.`,
        },
      ],
      tables: padTable(),
    },
    {
      id: 'hud',
      title: { en: 'The screen in a run', ko: '판 화면' },
      intro: {
        en: `Diablo II’s control panel runs along the bottom. The run’s rows stand at the top right.`,
        ko: `디아블로 II의 조작 패널이 화면 아래에 있고, 판의 정보 줄이 오른쪽 위에 있습니다.`,
      },
      rules: [
        {
          en: `The life globe, bottom left, shows your life. It turns green while a monster’s poison is on you.`,
          ko: `왼쪽 아래의 생명력 구체는 생명력을 보여 줍니다. 괴물의 독에 걸려 있는 동안 초록색으로 바뀝니다.`,
        },
        {
          en: `Over the life globe, a small icon stands for each debuff a monster has left on you, the longest first, with its seconds left. Hover or tap one for what it does.`,
          ko: `생명력 구체 위에 괴물이 건 약화 효과마다 작은 아이콘이 남은 시간(초)과 함께 나오며, 가장 오래 남은 것이 먼저입니다. 마우스를 올리거나 탭하면 효과가 나옵니다.`,
        },
        {
          en: `Above those, or in their place while there are none, a small icon stands for each good effect on you: a shrine, Akara’s Antidote and Thawing Potions, warcries, Holy Shield, the Sorceress’s armors, Blade Shield, the spells your gear and your mercenary cast on you, and your mercenary’s and your gear’s auras while they reach you. Your own learned auras stay on the skill strip.`,
          ko: `그 위에, 약화 효과가 없으면 그 자리에, 영웅에게 걸린 좋은 효과마다 작은 아이콘이 나옵니다. 신단, 아카라의 해독 물약과 해동 물약, 함성, 신성한 방패, 원소술사의 갑옷, 칼날 방패, 장비와 용병이 영웅에게 건 주문, 영웅에게 닿는 동안의 용병과 장비의 오라가 나옵니다. 영웅이 직접 배운 오라는 기술 줄에만 나옵니다.`,
        },
        {
          en: `A timed one has a thin gold bar under it that drains, and its seconds in its last 10. An aura has neither, as it holds while it reaches you. Past 8 icons, a “+N” lists the rest. Hover or tap one for its level and where it comes from.`,
          ko: `시간이 있는 효과는 아래의 가는 금색 막대가 줄어들고, 마지막 10초에는 남은 시간(초)이 나옵니다. 오라는 닿는 동안 계속되므로 둘 다 없습니다. 아이콘이 8개를 넘으면 “+N”에 나머지가 나옵니다. 마우스를 올리거나 탭하면 레벨과 출처가 나옵니다.`,
        },
        {
          en: `Unlike Diablo II, skills never cost mana: the mana globe, bottom right, stays full. Mana from items, leech and kills speeds up casting instead, and the globe’s box says by how much Faster Cast Rate.`,
          ko: `디아블로 II와 달리 기술은 마나를 쓰지 않습니다. 오른쪽 아래의 마나 구체는 항상 가득 찹니다. 대신 아이템, 흡수, 처치로 얻는 마나가 시전을 빠르게 하며, 구체의 설명 상자에 시전 속도가 얼마나 빨라지는지 나옵니다.`,
        },
        {
          en: `The skill buttons beside the globes show your first skill (left) and your newest (right), each shaded while it recharges. A click on either opens the skill tree.`,
          ko: `구체 옆의 기술 버튼은 첫 기술(왼쪽)과 가장 최근 기술(오른쪽)을 보여 주며, 재사용 대기 중에는 어둡게 가려집니다. 클릭하면 기술 트리가 열립니다.`,
        },
        {
          en: `The experience bar fills towards your next level. Its box gives the numbers.`,
          ko: `경험치 막대는 다음 레벨까지 차오릅니다. 설명 상자에 수치가 나옵니다.`,
        },
        {
          en: `The stamina bar runs down over the act, and turns red near its end. When it runs out the act boss comes. Once he is down, it counts down until his portal takes you on.`,
          ko: `지구력 막대는 막이 진행되는 동안 줄어들며, 끝이 가까우면 빨간색이 됩니다. 다 줄면 막 우두머리가 나옵니다. 그가 쓰러진 뒤에는 차원문이 데려갈 때까지 남은 시간을 보여 줍니다.`,
        },
        {
          en: `The belt between them holds your potions in <b>${BELT_COLUMNS}</b> columns.`,
          ko: `그 사이의 벨트에 물약이 <b>${BELT_COLUMNS}</b>열로 들어 있습니다.`,
        },
        {
          en: `New Stats shows in the control panel while you have stat points to spend, and opens the character screen.`,
          ko: `쓸 능력치 포인트가 있으면 조작 패널에 새로운 능력치 버튼이 나오며, 누르면 캐릭터 화면이 열립니다.`,
        },
        {
          en: `The arrow in the middle opens Diablo II’s mini panel: Character, Inventory, Skill Tree, Party (your mercenary), Automap, Quest Log and Game Menu.`,
          ko: `가운데 화살표는 디아블로 II의 미니 패널을 엽니다: 캐릭터, 인벤토리, 기술 트리, 파티(용병), 자동 지도, 퀘스트 기록, 게임 메뉴.`,
        },
        {
          en: `The build strip shows your skill slots and your passive slots in two rows, the empty ones too. Under them, a row in blue frames holds the skills your gear casts on its own, while it casts any (<a href="@wiki/items/">Items</a>).`,
          ko: `기술 줄은 기술 칸과 지속 효과 칸을 빈 칸까지 두 줄로 보여 줍니다. 장비가 스스로 시전하는 기술이 있으면 그 아래 파란 테두리의 줄에 나옵니다(<a href="@wiki/items/">아이템</a>).`,
        },
        {
          en: `The run’s rows: the area in gold, the act and the difficulty or Terror tier, the kills, a tier’s wave, Resurrects left (while Charsi sold you any), a tier’s affixes in blue, and the gold found.`,
          ko: `판의 정보 줄: 금색 지역 이름, 막과 난이도 또는 공포 영역 단계, 처치 수, 단계의 웨이브, 남은 부활(찰시에게 산 것이 있을 때), 파란색 단계 속성, 찾은 골드.`,
        },
        {
          en: `In a Terror tier’s climb, a row says the fast clear still in reach, “${pitRow.en}”, then the next, until both are past (<a href="@wiki/terror/#climb">Terror tiers</a>).`,
          ko: `공포 영역 단계를 오르는 동안에는 아직 가능한 빠른 클리어가 “${pitRow.ko}”처럼 한 줄로 나오고, 그다음 것이 이어지며, 둘 다 지나면 사라집니다(<a href="@wiki/terror/#climb">공포 영역 단계</a>).`,
        },
        {
          en: `In The Siege, the act row says “Act I · The Siege”, and the tier its clock has reached stands where a tier’s affixes would, with when the next comes: “${siegeTop.en}” over “${siegeNext.en}”. While an act runs, a row under them counts down the fast act still in reach: “${actRow.en}”. A thin blue bar under the experience bar fills with your kills toward the next run level (<a href="@wiki/the-siege/">The Siege</a>).`,
          ko: `공성전에서는 막 줄에 “1막 · 공성전”이 나오고, 단계의 속성 자리에 시계가 도달한 단계와 다음 단계까지의 시간이 “${siegeTop.ko}”, 그 아래 “${siegeNext.ko}”처럼 나옵니다. 막이 진행되는 동안에는 그 아래 줄에 아직 가능한 빠른 막 클리어까지 남은 시간이 “${actRow.ko}”처럼 나옵니다. 경험치 막대 아래의 가는 파란 막대는 처치할수록 다음 런 레벨을 향해 찹니다(<a href="@wiki/the-siege/">공성전</a>).`,
        },
        {
          en: `Under them, the damage a second if you turn it on. SIMPLE is the last <b>${METER_WINDOW}</b> seconds’ damage, with your peak this run under it, still there on the run’s end screen. DETAILED adds the <b>${DPS_LINES}</b> sources dealing the most, each with its share. L, VIDEO OPTIONS’ SHOW DAMAGE, the pad’s right stick click or a tap on the clock steps it. The Training Ground shows it in full whatever it is set to (<a href="@wiki/camp/#training">The camp</a>).`,
          ko: `그 아래에 켜 두면 초당 피해가 나옵니다. 간단은 최근 <b>${METER_WINDOW}</b>초 피해와 그 아래에 이번 판의 최고치를 보여 주며, 최고치는 판이 끝난 화면에도 남습니다. 상세는 피해를 가장 많이 준 <b>${DPS_LINES}</b>개 출처와 각각의 비율을 더합니다. L, 비디오 설정의 피해 표시, 패드의 오른쪽 스틱 누르기, 시계 탭으로 바꿉니다. 훈련장에서는 설정과 상관없이 모두 표시됩니다(<a href="@wiki/camp/#training">야영지</a>).`,
        },
        {
          en: `The clock at the top shows the run’s time.`,
          ko: `위쪽의 시계는 판의 시간을 보여 줍니다.`,
        },
        {
          en: `The bar at the top centre names the elite under your pointer, else the act boss, else the elite you are fighting, with its life, kind, enchantments and immunities. Common monsters get none.`,
          ko: `위쪽 가운데 막대는 포인터 아래의 정예, 없으면 막 우두머리, 없으면 싸우고 있는 정예의 이름과 생명력, 종류, 강화 속성, 면역을 보여 줍니다. 일반 괴물은 나오지 않습니다.`,
        },
        {
          en: `Messages (elites arriving, gear found, a chest’s haul) stack in a column over your hero’s head, the newest at the foot. What you sold and a full inventory show small, in the corner over the mana globe.`,
          ko: `알림(정예 등장, 찾은 장비, 상자 내용)은 영웅 머리 위에 한 줄로 쌓이며, 가장 새것이 맨 아래입니다. 판 물건과 가득 찬 인벤토리는 마나 구체 위 구석에 작게 나옵니다.`,
        },
        {
          en: `Tab cycles the automap: the overlay, the corner map, off. It draws only what you have seen. Its marks say what a thing is by their shape, which kind by their colour: skulls for monsters, crowned for the named ones quests and keys ask for, a glint for gear on the floor, and a picture of their own for charms, jewels, essences, keys, chests, shrines and portals. The table below shows each one. It keeps its mode for the next run.`,
          ko: `Tab으로 자동 지도를 바꿉니다: 화면 위 지도, 구석 지도, 끄기. 본 곳만 그립니다. 표시는 모양으로 무엇인지, 색으로 어떤 종류인지 알려 줍니다. 괴물은 해골, 퀘스트와 열쇠에 필요한 이름 있는 괴물은 왕관 쓴 해골, 바닥의 장비는 반짝임이며, 부적, 주얼, 정수, 열쇠, 상자, 신단, 차원문은 각자의 그림이 있습니다. 아래 표에 모두 나옵니다. 다음 판에도 같은 모드를 유지합니다.`,
        },
      ],
      tables: [MAP_LEGEND],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'getting-started/',
  group: 'start',
  title: { en: 'Getting started', ko: '시작하기' },
  sub: { en: 'The game and its loop, what you need to play, the controls and the screen.', ko: '게임과 진행 방식, 플레이에 필요한 것, 조작과 화면.' },
  description: 'How D2 Survivors plays, what you need to run it, and its keyboard, mouse and gamepad controls and HUD.',
  covers: [
    'src/game/acts/index.ts',
    'src/game/belt.ts',
    'src/game/classes/index.ts',
    'src/game/damageMeter.ts',
    'src/game/dpsPanel.ts',
    'src/game/gamepad.ts',
    'src/game/padControl.ts',
    'src/game/keyRoute.ts',
    'src/game/input.ts',
    'src/game/Game.ts',
    'src/game/hud.ts',
    'src/game/d2hud.ts',
    'src/game/gearRest.ts',
    'src/game/upgrades.ts',
    'src/game/site.ts',
    'src/game/ownFiles/setup.ts',
    'src/game/ownFiles/gate.ts',
    'src/game/ownFiles/plain.ts',
    'src/game/keys.ts',
    'src/game/frontend/keyboardScreen.ts',
    'src/game/weaponSwap.ts',
    'src/game/ownFiles/refresh.ts',
    'src/game/character.ts',
    'src/game/debuffs.ts',
    'src/game/heroBuffs.ts',
    'src/game/monsterBar.ts',
    'src/game/notices.ts',
    'src/game/portrait.ts',
    'src/game/frontend/controllerScreen.ts',
    'src/game/frontend/webBuild.ts',
    'src/game/frontend/optionRows.ts',
    'src/game/ownFiles/choice.ts',
    'src/game/leaveGuard.ts',
    'src/game/classSelect.ts',
    'src/game/automap.ts',
    'src/game/endLines.ts',
    'src/game/siege/siege.ts',
    'desktop/dist.ts',
    'tools/install-check.ts',
    'src/landing/downloads.ts',
    'desktop/main.ts',
    'desktop/space.ts',
    'desktop/updates.ts',
    'desktop/fullScreen.ts',
    'desktop/setup/failure.ts',
    'src/game/audio.ts',
    'src/game/portal.ts',
    'play/index.html',
  ],
  checked: '4c87bb0ad',
  sections,
};
