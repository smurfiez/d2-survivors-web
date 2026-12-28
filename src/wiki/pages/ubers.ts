// The wiki's ubers page (HOR-2136, the uber's tier capped by HOR-6485, the owner's of 4 Nov: "make sure the wiki explains all the mechanics detailed on
// what should players do, expect and even some flows"): the Diablo Clone and Annihilus (HOR-406), the keys (HOR-6157),
// the three Pandemonium levels and their organs (HOR-6176), Uber Tristram and the Hellfire Torch (HOR-6185), the charms
// they give (HOR-6135) and how the Ladder follows them. Every number comes from the game's code. No Diablo II item data
// is written here: the charms' stats are the Uniques page's, which the browser draws from the player's own files.
import { ACT_LENGTH, ACTS } from '../../game/acts/index.ts';
import { FINALE_ACT, FINALE_NAME, PRIMES, UBER_LEVEL, UBER_LEVELS, UBERS } from '../../game/acts/pandemonium.ts';
import { CLONE_LEVEL, CLONE_LIFE, soldLine, WALKS_LINE } from '../../game/clone.ts';
import { FINALE_COST, KEY_CODES, KEY_COUNT_ODDS, KEY_HOLDERS, keyChance, ORGAN_CODES, PANDEMONIUM, UBER_COST } from '../../game/pandemonium.ts';
import { INFERNAL_KEYS } from '../../game/terrorAffixes.ts';
import { SIEGE_NAME } from '../../game/siege/siege.ts';
import { CRAFT_NAME } from '../../game/craftRun.ts';
import { QUEST_ITEMS } from '../../game/questItems.ts';
import { UBER_TIER_CAP } from '../../game/terror.ts';
import { TIER_TIME_LIMIT } from '../../game/tierClock.ts';
import { WAVES } from '../../game/terrorWaves.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });

const pct = (x: number) => `${Math.round(x * 100)}%`;
const times = (x: number) => x.toFixed(1);
/** English names in a sentence: "the Countess, the Summoner and Nihlathak". */
const listed = (names: string[]) => {
  const lower = names.map((n) => n.replace(/^The /, 'the '));
  return lower.length > 1 ? `${lower.slice(0, -1).join(', ')} and ${lower.at(-1)}` : lower.join('');
};

/** A key's or an organ's name, as D2's string table has it. */
const itemName = (code: (typeof KEY_CODES)[number] | (typeof ORGAN_CODES)[number]) => name(QUEST_ITEMS[PANDEMONIUM[code]].name);

/** Each key's holder: his name, his act (0-4) and the wave of it he comes in, as the act's clock follows the waves. */
function holders() {
  return KEY_CODES.map((key) => {
    const id = Object.entries(KEY_HOLDERS).find(([, h]) => h.key === key)![0];
    const act = ACTS.findIndex((a) => a.events.some((e) => 'id' in e && e.id === id));
    const event = ACTS[act].events.find((e) => 'id' in e && e.id === id)!;
    const who = 'name' in event && typeof event.name === 'string' ? event.name : id;
    return { key, who: name(who), act, wave: Math.floor(event.at / (ACT_LENGTH / WAVES)) + 1 };
  });
}

/** The event id of `key`'s holder. */
const holderId = (key: (typeof KEY_CODES)[number]) => Object.entries(KEY_HOLDERS).find(([, h]) => h.key === key)![0];

/** Act `act`'s numeral, as the waypoint's tabs show it. */
const numeral = (act: number) => ACTS[act].numeral;

function sections(): Section[] {
  const keys = holders();
  const levels = UBER_LEVELS.map((level) => ({ level, ...UBERS[level], place: name(UBERS[level].name), uber: name(UBERS[level].boss.name), organ: itemName(UBERS[level].organ) }));
  const [brain, horn, eye] = ORGAN_CODES.map(itemName);
  const torch = name('Hellfire Torch');
  const anni = name('Annihilus');
  const standard = name('Standard of Heroes');
  const soj = name('The Stone of Jordan');
  const tristram = name(FINALE_NAME);
  const charsi = name('Charsi');
  const gheed = name("Gheed's Fortune");
  const gheedName = name('Gheed');
  const walks = game(WALKS_LINE, '디아블로가 이 땅을 배회합니다');
  const sold = game(soldLine(1), '요르단의 반지 1개를 상인에게 판매했습니다.');
  const uberCost = game(UBER_COST, '공포의 열쇠, 증오의 열쇠, 파괴의 열쇠를 하나씩 사용합니다');
  const finaleCost = game(FINALE_COST, '메피스토의 뇌, 디아블로의 뿔, 바알의 눈을 하나씩 사용합니다');
  const minutes = TIER_TIME_LIMIT / 60;
  const [mephisto, diablo, baal] = PRIMES.map((p) => ({ ...p, who: name(p.name) }));
  const tierKeys = [1, 10, 30, 60, 100];
  const siege = name(SIEGE_NAME);
  const craft = name(CRAFT_NAME);

  const path: Table = {
    head: [line('Step', '단계'), line('Where', '장소'), line('What you do', '할 일'), line('What it gives', '얻는 것')],
    rows: [
      [
        '1',
        line(`Any Terror tier, or ${siege.en}`, `모든 공포 영역 단계, 또는 ${siege.ko}`),
        line(
          `Slay ${listed(keys.map((k) => k.who.en))} when they come`,
          `${keys.map((k) => k.who.ko).join(', ')}이(가) 나오면 처치합니다`,
        ),
        line(`The three keys: ${KEY_CODES.map((k) => itemName(k).en).join(', ')}`, `열쇠 세 가지: ${KEY_CODES.map((k) => itemName(k).ko).join(', ')}`),
      ],
      [
        '2',
        line('The camp’s waypoint', '야영지 웨이포인트'),
        line('Holding one of each key, take the Terror offer that became a Pandemonium level', '열쇠를 하나씩 가지고, 판데모니움 지역으로 바뀐 공포 영역 제안을 선택합니다'),
        line(`A run in ${levels[0].place.en}, the ${levels[1].place.en} or the ${levels[2].place.en}`, `${levels.map((l) => l.place.ko).join(', ')} 중 한 곳의 판`),
      ],
      [
        '3',
        line('The level', '그 지역'),
        line(`Clear its ${WAVES} waves, then slay its uber`, `${WAVES}개 웨이브를 정리한 뒤 우버 보스를 처치합니다`),
        line(`His organ: ${levels.map((l) => `${l.organ.en} from ${l.uber.en}`).join(', ')}`, `장기: ${levels.map((l) => `${l.uber.ko}의 ${l.organ.ko}`).join(', ')}`),
      ],
      [
        '4',
        line('The camp’s waypoint', '야영지 웨이포인트'),
        line(`Holding ${brain.en}, ${horn.en} and ${eye.en}, take the ${tristram.en} offer`, `${brain.ko}, ${horn.ko}, ${eye.ko}를 가지고 ${tristram.ko} 제안을 선택합니다`),
        line(`${mephisto.who.en}, ${diablo.who.en} and ${baal.who.en}`, `${mephisto.who.ko}, ${diablo.who.ko}, ${baal.who.ko}`),
      ],
      [
        '5',
        line(tristram.en, tristram.ko),
        line('Slay all three', '셋을 모두 처치합니다'),
        line(`The ${torch.en} and a ${standard.en}`, `${torch.ko}과 ${standard.ko}`),
      ],
      [
        line('Any time', '언제든'),
        line('A merchant, with your Terror tiers open', '공포 영역 단계가 열린 상태의 상인'),
        line(`Sell a Stone of Jordan`, `${soj.ko}를 판매합니다`),
        line(`The Diablo Clone in your next tier, who drops ${anni.en}`, `다음 단계에 나오는 디아블로 클론, 그가 ${anni.ko}를 떨어뜨립니다`),
      ],
    ],
  };

  const keyTable: Table = {
    head: [
      line('Tier', '단계'),
      ...keys.map((k) => k.who),
    ],
    // A Terror tier's and The Siege's: the tier's whole chance (the Pit's half is behind its switch, off, HOR-8852).
    rows: tierKeys.map((tier) => [tier, ...keys.map((k) => pct(keyChance(k.key, tier)))]),
    numeric: true,
  };

  const levelTable: Table = {
    head: [line('Level', '지역'), line('Its tab on the waypoint', '웨이포인트 탭'), line('Its uber', '우버 보스'), line('His life', '생명력'), line('He drops', '떨어뜨리는 것')],
    rows: levels.map((l) => [
      l.place,
      line(`Act ${numeral(l.act)}`, `${numeral(l.act)}막`),
      l.uber,
      line(
        `${times(l.life)} times ${name(ACTS[l.act].boss?.name ?? '').en}’s in the same tier`,
        `같은 단계 ${name(ACTS[l.act].boss?.name ?? '').ko}의 ${times(l.life)}배`,
      ),
      l.organ,
    ]),
  };

  const primeTable: Table = {
    head: [line('Prime Evil', '대악마'), line('His life', '생명력'), line('What he raises', '불러내는 것')],
    rows: [
      [
        mephisto.who,
        line(`${times(mephisto.life)} times ${name(ACTS[mephisto.act].boss?.name ?? '').en}’s`, `${name(ACTS[mephisto.act].boss?.name ?? '').ko}의 ${times(mephisto.life)}배`),
        line(
          'Skeletons, skeleton archers and skeleton mages of every element, right by you, while few monsters stand near you: far more of them when the other two aren’t near him',
          '해골, 해골 궁수, 모든 원소의 해골 마법사를 당신 바로 옆에 불러냅니다. 주변에 괴물이 적을 때 불러내며, 다른 둘이 근처에 없으면 훨씬 많이 불러냅니다',
        ),
      ],
      [
        diablo.who,
        line(`${times(diablo.life)} times ${name(ACTS[diablo.act].boss?.name ?? '').en}’s`, `${name(ACTS[diablo.act].boss?.name ?? '').ko}의 ${times(diablo.life)}배`),
        line('Demon holes by you, which bring Pit Lords out; they drop nothing', '당신 옆에 악마의 구멍을 열어 핏 로드를 내보냅니다. 핏 로드는 아무것도 떨어뜨리지 않습니다'),
      ],
      [
        baal.who,
        line(`${times(baal.life)} times ${name(ACTS[baal.act].boss?.name ?? '').en}’s`, `${name(ACTS[baal.act].boss?.name ?? '').ko}의 ${times(baal.life)}배`),
        line('Wraiths and vampires at his feet', '자기 발치에 망령과 흡혈귀를 불러냅니다'),
      ],
    ],
  };

  return [
    {
      id: 'path',
      title: line('The chase at a glance', '한눈에 보는 우버 사냥'),
      intro: line(
        `Diablo II’s ubers are the Terror tiers’ endgame chase. Everything happens in Terror tiers (the keys drop in ${siege.en} too), at your open tier (an uber at Terror ${UBER_TIER_CAP} at the most), and nothing needs setting up: what you hold changes the waypoint’s offers by itself. The keys lead to the ${torch.en}; the Diablo Clone, who drops ${anni.en}, is a road of its own.`,
        `디아블로 II의 우버 보스는 공포 영역 단계의 최종 목표입니다. 모든 것은 공포 영역 단계에서(열쇠는 ${siege.ko}에서도 떨어집니다), 지금 열린 단계(우버 보스는 최대 공포 영역 ${UBER_TIER_CAP})로 일어나며 따로 준비할 것은 없습니다. 가진 것이 웨이포인트의 제안을 알아서 바꿉니다. 열쇠는 ${torch.ko}으로 이어지고, ${anni.ko}를 떨어뜨리는 디아블로 클론은 따로 가는 길입니다.`,
      ),
      tables: [path],
      rules: [
        line(
          'Keys and organs are kept by the save, not by a hero: every hero of the save shares them, as the stash’s shared tabs do. Softcore and Hardcore keep their own.',
          '열쇠와 장기는 영웅이 아니라 저장 데이터에 보관됩니다. 보관함의 공유 탭처럼 그 저장 데이터의 모든 영웅이 함께 씁니다. 소프트코어와 하드코어는 따로 보관합니다.',
        ),
        line(
          'On the floor their names are red, as the Horadric Codex’s, not a unique’s gold. They take no cell: walk onto one to take it, as you take gold, and a line says how many you now hold and that it is in your inventory. Once your hero’s Terror tiers are open, the inventory shows the three keys beside the gold, each with how many you hold; the waypoint’s Terror rows show the counts too. On the automap they wear the Horadric Codex’s red key, and as an act’s portal opens, any left on the floor fly to your hero with the gold.',
          '바닥에서는 이름이 고유 아이템의 금색이 아니라 호라드림 코덱스처럼 빨간색입니다. 칸을 차지하지 않습니다. 골드처럼 밟으면 주워지고, 이제 몇 개를 가졌는지와 인벤토리에 있다는 것을 한 줄로 알려 줍니다. 영웅의 공포 영역 단계가 열리면 인벤토리의 골드 옆에 열쇠 세 개가 가진 수와 함께 나오며, 웨이포인트의 공포 영역 줄에도 가진 수가 나옵니다. 자동 지도에는 호라드림 코덱스처럼 빨간 열쇠로 표시되며, 막의 포털이 열리면 바닥에 남은 것이 골드와 함께 영웅에게 날아옵니다.',
        ),
      ],
    },
    {
      id: 'diablo-clone',
      title: line(`The Diablo Clone and ${anni.en}`, `디아블로 클론과 ${anni.ko}`),
      rules: [
        line(
          `Sell a Stone of Jordan to a merchant while your hero has the Terror tiers open: ${charsi.en} or ${gheedName.en} in the camp, an act’s smith by the portal, or AUTO SELL’s sale in a run. Diablo II’s two lines say so, “${sold.en}” and “${walks.en}”, with Diablo’s roar. Sold in a merchant’s window, they show as you close it.`,
          `영웅의 공포 영역 단계가 열린 상태에서 ${soj.ko}를 상인에게 팔면 됩니다. 야영지의 ${charsi.ko}나 ${gheedName.ko}, 막의 포털 옆 대장장이, 또는 판 도중 자동 판매도 됩니다. 디아블로 II의 두 문장 “${sold.ko}”와 “${walks.ko}”가 디아블로의 포효와 함께 나옵니다. 상인 창에서 팔았다면 창을 닫을 때 나옵니다.`,
        ),
        line(
          `In that hero’s next Terror tier, the first super unique to come is the Diablo Clone instead: Diablo’s look, skills and Armageddon. He never takes the Cow King’s place, and the Pandemonium levels and Uber Tristram have no super uniques: from those he waits for your next ordinary tier. ${siege.en} and ${craft.en} never hold him either: he waits for a Terror tier.`,
          `그 영웅의 다음 공포 영역 단계에서 처음 나오는 고유 괴물 대신 디아블로 클론이 나옵니다. 디아블로의 모습과 기술에 아마겟돈까지 씁니다. 젖소 왕 자리에는 나오지 않으며, 판데모니움 지역과 우버 트리스트럼에는 고유 괴물이 없으므로 그곳에서는 다음 일반 단계를 기다립니다. ${siege.ko}과 ${craft.ko}에도 나오지 않으며, 공포 영역 단계를 기다립니다.`,
        ),
        line(
          `He has a tier act boss’s strength with <b>${times(CLONE_LIFE)}</b> times Diablo’s life, at monster level <b>${CLONE_LEVEL}</b> at the least, and he never weakens with time as an act boss does. He drops ${anni.en} every time.`,
          `그는 공포 영역 막 우두머리의 힘에 디아블로의 <b>${times(CLONE_LIFE)}</b>배 생명력을 가지며, 괴물 레벨은 최소 <b>${CLONE_LEVEL}</b>입니다. 막 우두머리처럼 시간이 지나도 약해지지 않습니다. 그는 매번 ${anni.ko}를 떨어뜨립니다.`,
        ),
        line(
          'He holds back neither the waves nor the tier’s boss: you can clear the tier with him still standing. Until you slay him he comes again in your next tier, after a death, SAVE AND EXIT or a clear, for no new Stone.',
          '그는 웨이브도 단계의 우두머리도 막지 않으므로, 그가 살아 있는 채로 단계를 완료할 수 있습니다. 그를 쓰러뜨릴 때까지 죽음, 저장 후 나가기, 완료 뒤에도 다음 단계에 다시 나오며, 반지를 또 팔 필요는 없습니다.',
        ),
        line(
          `One Clone waits for a hero at a time: a Stone sold while he waits only counts. A Stone that counted is spent: it never shows on ${charsi.en}’s Buy Back page, so you can’t buy it back. A Stone sold with no Terror tiers open counts nothing, as a line says when you sell it, and can be bought back. Each class’s hero has its own Clone.`,
          `한 영웅에게는 한 번에 클론 하나만 기다립니다. 그가 기다리는 동안 판 반지는 수만 셉니다. 세어진 반지는 소모되어 ${charsi.ko}의 되사기에 나오지 않으므로 다시 살 수 없습니다. 공포 영역 단계가 열리지 않은 상태에서 판 반지는 세지 않으며(팔 때 그렇다고 알려 줍니다) 되살 수 있습니다. 클론은 직업의 영웅마다 따로 있습니다.`,
        ),
      ],
    },
    {
      id: 'keys',
      title: line('The keys', '열쇠'),
      intro: line(
        `In Terror tiers and The Siege alone, each of three super uniques can drop his key, likelier the deeper the tier: the tier’s item pay raises his chance (the table below). The Infernal Siege drops them <b>${INFERNAL_KEYS}</b> times as often, at every depth: once his drop is sure, the rest is a second drop. A kill that drops his key drops one, sometimes two (${pct(KEY_COUNT_ODDS.two)}) and rarely three (${pct(KEY_COUNT_ODDS.three)}). Each comes at his own point of his act, which a tier reaches wave by wave:`,
        `공포 영역 단계와 공성전에서만, 세 고유 괴물이 각자의 열쇠를 떨어뜨릴 수 있으며 단계가 깊을수록 확률이 오릅니다. 단계의 아이템 보상이 확률을 올립니다(아래 표). 지옥의 공성전은 깊이와 상관없이 <b>${INFERNAL_KEYS}</b>배로 떨어뜨리며, 드롭이 확실해지면 나머지는 두 번째 드롭이 됩니다. 열쇠가 떨어지면 보통 하나, 가끔 둘(${pct(KEY_COUNT_ODDS.two)}), 드물게 셋(${pct(KEY_COUNT_ODDS.three)})이 떨어집니다. 각자 자기 막의 웨이브에 맞춰 나옵니다.`,
      ),
      rules: [
        ...keys.map((k) =>
          line(
            `${k.who.en} comes in Act ${numeral(k.act)}’s <b>${k.wave}</b>th wave of ${WAVES} and drops the ${itemName(k.key).en}.`,
            `${k.who.ko}은(는) ${numeral(k.act)}막의 ${WAVES}개 웨이브 중 <b>${k.wave}</b>번째 웨이브에 나오며 ${itemName(k.key).ko}를 떨어뜨립니다.`,
          ),
        ),
        line(
          'In a tier each of them holds his ground till he falls, as in Diablo II: he never wanders off with his key.',
          '단계 안에서 이들은 쓰러질 때까지 자리를 지킵니다. 디아블로 II처럼 열쇠를 가진 채 떠나지 않습니다.',
        ),
        line(
          `So keys come from offers in Acts ${listed(keys.map((k) => numeral(k.act)))}. A tier you leave before its holder comes gives no chance at his key.`,
          `그러므로 열쇠는 ${keys.map((k) => numeral(k.act)).join(', ')}막 제안에서 나옵니다. 열쇠를 가진 괴물이 나오기 전에 떠난 단계에서는 그 열쇠를 얻을 수 없습니다.`,
        ),
        line(
          `A Terror row on the waypoint’s Act ${listed(keys.map((k) => numeral(k.act))).replace(' and ', ' or ')} tab names that act’s holder in its hover box, “${game(KEY_HOLDERS[holderId(keys[0].key)].may, '').en}”, and in the tier a line says when he comes, “${game(KEY_HOLDERS[holderId(keys[0].key)].here, '').en}”.`,
          `웨이포인트의 ${keys.map((k) => numeral(k.act)).join(', ')}막 탭의 공포 영역 줄에 마우스를 올리면 그 막의 열쇠를 가진 괴물이 나오며(“${game(KEY_HOLDERS[holderId(keys[0].key)].may, '').ko}”), 단계 안에서는 그가 나올 때 “${game(KEY_HOLDERS[holderId(keys[0].key)].here, '').ko}”라고 알려 줍니다.`,
        ),
        line(
          'Your inventory shows the three keys right of the gold, Terror, Hate and Destruction, each with how many you hold, dark while you hold none. Hover over them, or tap or focus them with a pad, for who drops each and where, and for your organs once you hold one.',
          '인벤토리의 골드 오른쪽에 공포, 증오, 파괴의 열쇠 세 개가 가진 수와 함께 나오며, 하나도 없는 열쇠는 어둡게 보입니다. 마우스를 올리거나, 누르거나, 패드로 고르면 누가 어디서 떨어뜨리는지와, 장기를 하나라도 가졌다면 장기도 보여 줍니다.',
        ),
        line(
          `One of each key adds a Pandemonium level (below) beside your three Terror offers, and one of each organ, ${brain.en}, ${horn.en} and ${eye.en}, adds ${tristram.en}. Your three offers stay acts.`,
          `열쇠를 하나씩 모두 모으면 공포 영역 제안 세 개 옆에 판데모니움 지역(아래)이 추가되고, 장기 ${brain.ko}, ${horn.ko}, ${eye.ko}를 하나씩 모으면 ${tristram.ko}이 추가됩니다. 제안 세 개는 그대로 막으로 남습니다.`,
        ),
      ],
      tables: [keyTable],
    },
    {
      id: 'pandemonium',
      title: line('The Pandemonium levels', '판데모니움 지역'),
      rules: [
        line(
          `Hold one of each key and one of Diablo II’s three Pandemonium levels is offered beside your hero’s three Terror offers, under its uber’s act on the waypoint, with the affixes of your first offer. The three offers stay as they are, so every act stays open to climb and to farm its key. Its hover box says “${uberCost.en}”.`,
          `열쇠를 하나씩 모두 가지고 있으면 영웅의 공포 영역 제안 세 개 옆에 디아블로 II의 판데모니움 지역 세 곳 중 하나가 추가로 나오며, 웨이포인트에서 그 우버 보스의 막 탭에 첫 제안의 접사를 가지고 나옵니다. 제안 세 개는 그대로이므로 모든 막을 계속 오르고 그 막의 열쇠를 모을 수 있습니다. 설명 상자에 “${uberCost.ko}”라고 나옵니다.`,
        ),
        line(
          'Which level it is stays the same while you hold the same keys. A level counts as done only once its uber falls, as D2’s portal stays open till he does: a death or the time running out leaves it among those the next set may open. Each level is done once before the three come round again: after you slay Matron’s Den’s uber, the next set opens one of the other two.',
          '같은 열쇠를 가지고 있는 동안 어느 지역인지는 바뀌지 않습니다. 디아블로 II의 포털이 우버 보스가 쓰러질 때까지 열려 있듯, 지역은 그 우버 보스를 쓰러뜨려야 끝난 것으로 칩니다. 죽거나 시간이 다 되면 그 지역은 다음 열쇠 세트가 열 수 있는 곳으로 남습니다. 세 곳을 한 번씩 끝낸 뒤에야 다시 돌아옵니다. 여제의 소굴의 우버 보스를 쓰러뜨리면 다음 세트는 나머지 두 곳 중 하나를 엽니다.',
        ),
        line(
          'Taking the level spends the keys, then and there: a death or the time running out loses them as it loses the tier, but not the level. A level left with SAVE AND EXIT waits for CONTINUE; starting anything else over it loses its keys, and the waypoint says so before. Until you take it, the keys are yours to keep, whichever offer you play.',
          '그 지역을 선택하는 순간 열쇠가 사용됩니다. 죽거나 시간이 다 되면 단계와 함께 열쇠도 잃지만, 지역은 잃지 않습니다. 저장 후 나가기로 나온 지역은 계속으로 이어 할 수 있으며, 그 위에 다른 것을 시작하면 열쇠를 잃는데 웨이포인트가 먼저 알려 줍니다. 선택하기 전까지는 어떤 제안을 플레이하든 열쇠를 계속 가지고 있을 수 있습니다.',
        ),
        line(
          `The run is a Terror tier at your open tier, Terror ${UBER_TIER_CAP} at the most, with the offer’s affixes, on the level’s own ground and monsters, Diablo II’s own: ${WAVES} waves, then its uber as the tier’s boss. He comes at monster level <b>${UBER_LEVEL}</b> at the least, never weakens with time, and drops his organ every time. Slaying him clears the tier, as an act boss’s fall does, with the same ${minutes}-minute limit and the same tiers opened by a fast clear (<a href="@wiki/terror/#clock">Terror tiers</a>). Played at Terror ${UBER_TIER_CAP} from a deeper open tier, its clear opens none: your open tier stays where it is, and a death costs it a tier as any offer’s does.`,
          `판은 지금 열린 단계(최대 공포 영역 ${UBER_TIER_CAP})의 공포 영역 단계로, 제안의 접사를 가지고 그 지역의 땅과 괴물(디아블로 II의 것)로 진행됩니다. ${WAVES}개 웨이브 뒤에 우버 보스가 단계의 우두머리로 나옵니다. 그는 최소 괴물 레벨 <b>${UBER_LEVEL}</b>로 나오며, 시간이 지나도 약해지지 않고, 매번 자신의 장기를 떨어뜨립니다. 그를 쓰러뜨리면 막 우두머리처럼 단계가 완료되며, 같은 ${minutes}분 제한 시간과 빠른 완료로 열리는 단계도 같습니다(<a href="@wiki/terror/#clock">공포 영역 단계</a>). 더 높은 열린 단계에서 공포 영역 ${UBER_TIER_CAP}으로 플레이하면 완료해도 단계가 열리지 않습니다. 열린 단계는 그대로 남으며, 죽으면 다른 제안처럼 한 단계를 잃습니다.`,
        ),
        line(
          'A kind of monster you can’t hurt at all, you, your mercenary and your summons together, stops coming once you have struck anything: its share of each wave is counted as sent and never comes, and none that stands holds the uber back. A hero of one element is never shut out of a level by what is immune to it.',
          '당신, 용병, 소환수 모두 전혀 피해를 줄 수 없는 종류의 괴물은 당신이 무엇이든 공격한 뒤로는 더 나오지 않습니다. 각 웨이브에서 그 몫은 보낸 것으로 셈하고 실제로는 나오지 않으며, 남아 있는 그 괴물이 우버 보스를 막지도 않습니다. 원소 하나만 쓰는 영웅도 면역인 괴물 때문에 지역에서 막히지 않습니다.',
        ),
      ],
      tables: [levelTable],
    },
    {
      id: 'uber-tristram',
      title: line(tristram.en, tristram.ko),
      rules: [
        line(
          `Hold ${brain.en}, ${horn.en} and ${eye.en} and ${tristram.en} is offered beside your three Terror offers, under Act ${numeral(FINALE_ACT)} on the waypoint, with a key set’s level beside it if you hold one too. Its hover box says “${finaleCost.en}”. Taking it spends them, as taking a level spends the keys, and a saved fight ended by starting something else loses them too.`,
          `${brain.ko}, ${horn.ko}, ${eye.ko}를 가지고 있으면 공포 영역 제안 세 개 옆에 ${tristram.ko}이 추가로 나오며, 웨이포인트의 ${numeral(FINALE_ACT)}막 탭에 나옵니다. 열쇠도 모두 가지고 있다면 판데모니움 지역도 함께 나옵니다. 설명 상자에 “${finaleCost.ko}”라고 나옵니다. 선택하면 열쇠처럼 장기가 사용되며, 저장한 싸움 위에 다른 것을 시작해 끝내도 장기를 잃습니다.`,
        ),
        line(
          `It is a Terror tier at your open tier, Terror ${UBER_TIER_CAP} at the most, on Diablo II’s map of Tristram, with no waves. ${mephisto.who.en}, ${diablo.who.en} and ${baal.who.en} stand where Cain’s gibbet stood, each with his act boss’s strength at monster level <b>${UBER_LEVEL}</b> at the least, more life, and no weakening with time. They hold their ground, and they keep raising minions round you. Minions give no experience.`,
          `디아블로 II의 트리스트럼 지도에서 웨이브 없이 진행되는, 지금 열린 단계(최대 공포 영역 ${UBER_TIER_CAP})의 공포 영역 단계입니다. ${mephisto.who.ko}, ${diablo.who.ko}, ${baal.who.ko}가 케인의 교수대 자리에 서 있으며, 각자 막 우두머리의 힘에 최소 괴물 레벨 <b>${UBER_LEVEL}</b>, 더 많은 생명력을 가지고 시간이 지나도 약해지지 않습니다. 그들은 자리를 지키며 계속 당신 주위에 하수인을 불러냅니다. 하수인은 경험치를 주지 않습니다.`,
        ),
        line(
          `Each is immune to an element, as in Diablo II: ${mephisto.who.en} to lightning and poison, ${diablo.who.en} to fire, ${baal.who.en} to cold. Bring a second element, or physical damage.`,
          `디아블로 II처럼 각자 원소 하나에 면역입니다. ${mephisto.who.ko}는 번개와 독, ${diablo.who.ko}는 화염, ${baal.who.ko}은 냉기에 면역입니다. 두 번째 원소나 물리 피해를 준비하세요.`,
        ),
        line(
          `When the last of the three falls, the tier is cleared where he fell and the ${torch.en} and a ${standard.en} drop there. One falling alone clears nothing. The ${minutes}-minute limit holds: the three must fall within it.`,
          `셋 중 마지막이 쓰러지면 그 자리에서 단계가 완료되고 ${torch.ko}과 ${standard.ko}이 그곳에 떨어집니다. 하나만 쓰러져서는 아무것도 완료되지 않습니다. ${minutes}분 제한 시간이 그대로 적용되므로 그 안에 셋을 모두 쓰러뜨려야 합니다.`,
        ),
      ],
      tables: [primeTable],
    },
    {
      id: 'rewards',
      title: line('The rewards', '보상'),
      rules: [
        line(
          `${anni.en} is a small charm and the ${torch.en} a large one. Each gives its bonus only from the Charms window, as every charm does, and its box says so in red elsewhere. Their stats, Diablo II’s own, are on the <a href="@wiki/items/uniques/">Uniques</a> page.`,
          `${anni.ko}는 작은 부적, ${torch.ko}은 큰 부적입니다. 다른 부적처럼 부적 창에 있을 때만 효과를 주며, 다른 곳에서는 설명 상자에 빨간 글씨로 알려 줍니다. 능력치(디아블로 II의 것)는 <a href="@wiki/items/uniques/">고유 아이템</a> 페이지에 있습니다.`,
        ),
        line(
          `One of each goes in, as ${gheed.en}: the Charms window refuses a second ${anni.en} or ${torch.en}, and its cells light red under one you hold over them. Find a better roll and drop it on the one you wear to swap them.`,
          `${gheed.ko}처럼 하나씩만 넣을 수 있습니다. 부적 창은 두 번째 ${anni.ko}나 ${torch.ko}을 받지 않으며, 들고 올리면 그 아래 칸이 빨갛게 빛납니다. 더 좋은 것을 찾으면 착용한 것 위에 놓아 바꾸세요.`,
        ),
        line(
          `The ${torch.en}’s +3 skills are for one class, rolled as it drops. One of another class shows its +3 in red; put it in the shared tabs for that class’s hero.`,
          `${torch.ko}의 +3 기술은 떨어질 때 정해지는 한 직업의 것입니다. 다른 직업의 횃불은 +3이 빨간 글씨로 나오니, 공유 탭에 넣어 그 직업의 영웅에게 주세요.`,
        ),
        line(
          `The ${torch.en}’s 5% to cast level 10 Firestorm is Diablo’s own Firestorm: on a blow that lands, a trail of his flames runs out from you to the monster struck, each burning what stands in it, by your fire power.`,
          `${torch.ko}의 레벨 10 화염 폭풍 시전 확률 5%는 디아블로 자신의 화염 폭풍입니다. 공격이 적중하면 그의 불꽃이 당신에게서 맞은 괴물까지 길게 이어지며, 각 불꽃이 그 위에 선 것을 당신의 화염 위력으로 태웁니다.`,
        ),
        line(
          `The ${standard.en} is Diablo II’s trophy of the fight: it does nothing, and ${charsi.en} buys it.`,
          `${standard.ko}은 디아블로 II의 전투 기념품입니다. 아무 효과도 없으며 ${charsi.ko}가 사 갑니다.`,
        ),
      ],
    },
    {
      id: 'boards',
      title: line('On the boards', '순위표에서'),
      rules: [
        line(
          `A Pandemonium level’s or ${tristram.en}’s clear goes on no board: the run keeps everything it gave, but never ranks (<a href="@wiki/leaderboard-rules/#ranks">The boards</a>).`,
          `판데모니움 지역이나 ${tristram.ko}의 완료 기록은 어느 순위표에도 오르지 않습니다. 그 판에서 얻은 것은 모두 남지만 순위에는 오르지 않습니다(<a href="@wiki/leaderboard-rules/#ranks">순위표</a>).`,
        ),
        line(
          `Only online runs go on the boards, and the server replays the runs a ranked hero’s gear came from, an ${anni.en} or a ${torch.en} too (<a href="@wiki/leaderboard-rules/#being-checked">The boards</a>).`,
          `순위표에는 온라인 판만 오르며, 서버는 순위에 오른 영웅의 장비가 나온 판을 다시 재생합니다. ${anni.ko}와 ${torch.ko}도 마찬가지입니다(<a href="@wiki/leaderboard-rules/#being-checked">순위표</a>).`,
        ),
      ],
    },
    {
      id: 'tips',
      title: line('What to do', '이렇게 하세요'),
      rules: [
        line(
          `Climb as usual, and in an Act ${listed(keys.map((k) => numeral(k.act))).replace(' and ', ' or ')} tier stay until its key holder comes: ${listed(keys.map((k) => `${k.who.en} in the ${k.wave}th wave`))}. Deeper tiers drop keys more often, so a set comes faster the higher you climb.`,
          `평소처럼 올라가되, ${keys.map((k) => numeral(k.act)).join(', ')}막 단계에서는 열쇠를 가진 괴물이 나올 때까지 머무르세요: ${keys.map((k) => `${k.who.ko}은(는) ${k.wave}번째 웨이브`).join(', ')}. 깊은 단계일수록 열쇠가 자주 떨어지므로 높이 올라갈수록 빨리 모입니다.`,
        ),
        line(
          `A level’s offer is at your open tier, Terror ${UBER_TIER_CAP} at the most, and its keys are gone the moment you take it. Take it when your hero clears that tier with time to spare; until then the other offers stay yours to play.`,
          `지역 제안은 지금 열린 단계(최대 공포 영역 ${UBER_TIER_CAP})이며, 선택하는 순간 열쇠가 사라집니다. 영웅이 그 단계를 여유 있게 완료할 수 있을 때 선택하세요. 그때까지는 다른 제안을 플레이하면 됩니다.`,
        ),
        line(
          'Each level’s monsters are its own: Matron’s Den’s succubi, witches and corrupt rogues; the Forgotten Sands’ swarms, sand maggots, spiders and beetles; the Furnace of Pain’s Pit Lords, whose fiery Inferno is the deadliest breath there, with knights, imps and overseers. Fire resistance matters most in the Furnace.',
          '지역마다 괴물이 다릅니다. 여제의 소굴은 서큐버스, 마녀, 타락한 로그, 잊힌 사막은 벌레 떼, 모래 구더기, 거미, 딱정벌레, 고통의 용광로는 핏 로드(그곳에서 가장 치명적인 화염 숨결 인페르노를 뿜습니다)와 기사, 임프, 감독관입니다. 고통의 용광로에서는 화염 저항이 가장 중요합니다.',
        ),
        line(
          'Diablo II’s Furnace Pit Lords resist every element past any breaking; here they resist as Act IV’s Pit Lord does, immune to fire alone, with their own double life and their Inferno. For a hero of fire alone they and the Demon Tricksters are monsters the hero can’t hurt, which don’t come: that hero’s Furnace is its Hell Whips and Oblivion Knights.',
          '디아블로 II의 고통의 용광로 핏 로드는 어떤 방법으로도 깨지지 않을 만큼 모든 원소에 저항합니다. 여기서는 4막의 핏 로드처럼 화염에만 면역이며, 두 배의 생명력과 인페르노는 그대로입니다. 화염만 쓰는 영웅에게 핏 로드와 데몬 트릭스터는 피해를 줄 수 없는 괴물이므로 나오지 않고, 그 영웅의 고통의 용광로에는 헬 윕과 망각의 기사만 나옵니다.',
        ),
        line(
          `In ${tristram.en}, ${mephisto.who.en} raises the most minions when the other two aren’t near him, and they come right by you: kill fast and keep moving, and slay him before he is left alone.`,
          `${tristram.ko}에서 ${mephisto.who.ko}는 다른 둘이 근처에 없을 때 하수인을 가장 많이 불러내며, 하수인은 당신 바로 옆에 나옵니다. 빠르게 처치하며 계속 움직이고, 그가 혼자 남기 전에 쓰러뜨리세요.`,
        ),
        line(
          `The Diablo Clone never blocks your climb: if he is too strong, clear the tier past him and come back stronger. He waits.`,
          `디아블로 클론은 등반을 막지 않습니다. 너무 강하면 그를 두고 단계를 완료한 뒤 더 강해져서 돌아오세요. 그는 기다립니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'ubers/',
  group: 'endgame',
  title: line('The ubers', '우버 보스'),
  sub: line(
    'The Diablo Clone and Annihilus, the keys, the three Pandemonium levels, Uber Tristram and the Hellfire Torch: what to do and what to expect.',
    '디아블로 클론과 어나이얼러스, 열쇠, 판데모니움 지역 세 곳, 우버 트리스트럼과 지옥불 횃불: 할 일과 알아 둘 것.',
  ),
  description: 'D2 Survivors’ ubers: the Diablo Clone a Stone of Jordan calls, the keys, Matron’s Den, the Forgotten Sands and the Furnace of Pain, Uber Tristram, Annihilus and the Hellfire Torch.',
  covers: [
    'src/game/clone.ts',
    'src/game/pandemonium.ts',
    'src/game/acts/pandemonium.ts',
    'src/game/uberTristram.ts',
    'src/game/cowLevel.ts',
    'src/game/terrorWaves.ts',
    'src/game/stage.ts',
    'src/game/combat.ts',
    'src/game/items.ts',
    'src/game/questItems.ts',
    'src/game/Game.ts',
    'src/leaderboard/chase.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
