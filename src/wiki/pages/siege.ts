// The wiki's Siege page (HOR-8155, docs/design/2026-11-17-pit-and-endless.md, its "Decided"): how The Siege opens, its
// run and its climbing tier, the four portals at each act boss's fall, The Infernal Siege, the run levels and their
// boons, how a run ends (a death, the blue portal, the gate falling) and a class's best; no board since HOR-8821. Every number
// is the game's own (siege/siege.ts, siege/pace.ts, siege/boons.ts, terrorAffixes.ts), never typed here by hand.
import { ROSTER, ALL_SKILLS, CLASS_PASSIVES } from '../../game/classes/index.ts';
import type { ClassName } from '../../game/classes/kit.ts';
import { TERROR_ELITE_SHARE } from '../../game/combat.ts';
import { TIER_DEATH_XP } from '../../game/terror.ts';
import { WAVES, waveField } from '../../game/terrorWaves.ts';
import { ESSENCE, ESSENCE_TIERS, TERROR_ESSENCE, thiefEssences } from '../../game/items.ts';
import { CRAFT_UNLOCK } from '../../game/craft.ts';
import { CRAFT_NAME } from '../../game/craftRun.ts';
import { INFERNAL_NAME, INFERNAL_UNLOCK, SIEGE_DOORS, SIEGE_GATE_FELL, SIEGE_NAME, SIEGE_RULES, doorLabel } from '../../game/siege/siege.ts';
import { TOWN_PORTAL_LABEL } from '../../game/actPortal.ts';
import { BOON_CHEST_CHANCE } from '../../game/pickups.ts';
import { SIEGE_PACE, startClock, tierAt } from '../../game/siege/pace.ts';
import {
  BOON_ALLOWANCE,
  BOON_ELEMENTS,
  DAMAGE_STEPS,
  FCR_BREAKPOINTS,
  FCR_STEPS,
  PASSIVE_STEPS,
  RUN_LEVEL_GROWTH,
  RUN_LEVEL_KILLS,
  SKILL_MOST,
  SKILL_STEPS,
  VETTED_PASSIVES,
  VETTED_SKILLS,
  ownerClass,
  rarityWeights,
  runLevelKills,
} from '../../game/siege/boons.ts';
import { BOON_LASTS } from '../../game/siege/boonsView.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });
const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** "a, b and c". */
const listed = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** The boon cards' tiers, as they say them (boonsView.ts): D2's item qualities, in white, blue, yellow and gold. */
const RARITY: Line[] = ['Normal', 'Magic', 'Rare', 'Unique'].map(name);
const ELEMENT: Record<string, Line> = {
  fire: line('Fire', '화염'),
  cold: line('Cold', '냉기'),
  lightning: line('Lightning', '번개'),
  poison: line('Poison', '독'),
  magic: line('Magic', '마법'),
  physical: line('Physical', '물리'),
};

/** The other classes' skills and passives the boons can give, by their class, in the roster's order. */
function byClass(): { cls: Line; skills: Line[]; passives: Line[] }[] {
  const rows = ROSTER.map((entry) => ({ id: entry.id as ClassName, cls: name(entry.name), skills: [] as Line[], passives: [] as Line[] }));
  for (const id of VETTED_SKILLS) rows.find((r) => r.id === ownerClass(id))?.skills.push(name(ALL_SKILLS[id].name));
  for (const id of VETTED_PASSIVES) rows.find((r) => r.id === ownerClass(id))?.passives.push(name((CLASS_PASSIVES as Record<string, { name: string }>)[id].name));
  return rows.filter((r) => r.skills.length || r.passives.length);
}

/** Kills from the run's start to run level `level`. */
const killsTo = (level: number) => Array.from({ length: level }, (_, i) => runLevelKills(i)).reduce((a, b) => a + b, 0);

function sections(): Section[] {
  const siege = name(SIEGE_NAME);
  const infernal = name(INFERNAL_NAME);
  const baal = name('Baal');
  const keep = name('Worldstone Keep');
  const charsi = name('Charsi');
  const leg = name("Wirt's Leg");
  const farm = name('The Secret Cow Level');
  const thief = game('The treasure thief', '보물 도둑');
  const town = game(TOWN_PORTAL_LABEL, '마을 차원문 · 모든 것을 가지고 떠나기');
  const stash = name('Stash');
  const gateFell = game(SIEGE_GATE_FELL, '성문이 무너졌습니다');
  const lasts = game(BOON_LASTS, '이번 게임 동안 유지');
  const [reroll, skip, banish] = ['Reroll', 'Skip', 'Banish'].map(name);
  const resurrect = name('Resurrect');
  const burning = name(TERROR_ESSENCE);
  const larzuk = name(ESSENCE);
  const craft = name(CRAFT_NAME);
  const infernalAt = startClock(true);
  const [fastest, fast] = [...SIEGE_PACE.jumps].sort((a, b) => a.under - b.under);
  const cowOneIn = Math.round(1 / SIEGE_RULES.cowChance);
  const thiefOneIn = Math.round(1 / SIEGE_RULES.thiefChance);
  const [thiefFrom, thiefTo] = SIEGE_RULES.thiefWindow;
  const eliteShare = SIEGE_RULES.eliteShare;
  const infernalShare = SIEGE_RULES.infernal.share;
  const infernalKeys = SIEGE_RULES.infernal.keys;
  const growth = Math.round((RUN_LEVEL_GROWTH - 1) * 100);
  const allowanceMost = BOON_ALLOWANCE + 3;
  const sorcFcr = FCR_BREAKPOINTS.sorceress;
  const classes = byClass();
  // A red portal's label, as the game writes it, for an act with a key holder and the farm's.
  const keyDoor = doorLabel({ act: 4 });
  const farmDoor = doorLabel({ act: 0, cow: true });

  const curve: Table = {
    head: [line('Minutes played', '플레이 시간(분)'), line(`${SIEGE_NAME}’s tier`, `${siege.ko} 단계`), line(`${INFERNAL_NAME}’s tier`, `${infernal.ko} 단계`)],
    rows: [0, 4, 8, 12, 16, 20, 25, 30].map((m) => [String(m), n(tierAt(m * 60)), n(tierAt(infernalAt + m * 60))]),
    numeric: true,
  };

  const levels: Table = {
    head: [line('Run level', '런 레벨'), line('Its kills', '필요 처치'), line('Kills from the start', '시작부터 처치'), ...RARITY],
    rows: [1, 2, 5, 10, 15, 20, 25].map((l) => {
      const weights = rarityWeights(l);
      const total = weights.reduce((a, b) => a + b, 0);
      return [String(l), n(runLevelKills(l - 1)), n(killsTo(l)), ...weights.map((w) => pct(w / total))];
    }),
    numeric: true,
  };

  const steps: Table = {
    head: [line('Boon', '은총'), ...RARITY],
    rows: [
      [line('+% damage of a type', '+% 속성 피해'), ...DAMAGE_STEPS.map((v) => `+${v}%`)],
      [line('Faster Cast Rate: the next breakpoints', '시전 속도: 다음 구간'), ...FCR_STEPS.map(String)],
      [line('Another class’s skill: levels', '다른 직업의 기술: 레벨'), ...SKILL_STEPS.map((v) => `+${v}`)],
      [line('Another class’s passive: levels', '다른 직업의 패시브: 레벨'), ...PASSIVE_STEPS.map((v) => `+${v}`)],
    ],
  };

  const pool: Table = {
    head: [line('Class', '직업'), line('Skills', '기술'), line('Passives', '패시브')],
    rows: classes.map((c) => [
      c.cls,
      line(c.skills.map((s) => s.en).join(', ') || '–', c.skills.map((s) => s.ko).join(', ') || '–'),
      line(c.passives.map((s) => s.en).join(', ') || '–', c.passives.map((s) => s.ko).join(', ') || '–'),
    ]),
  };

  return [
    {
      id: 'open',
      title: line('How it opens', '여는 방법'),
      rules: [
        line(
          `A class’s hero who slays ${baal.en} on Hell opens ${siege.en}: its row is on the waypoint’s Act V tab, under the ${keep.en}, with ${infernal.en}’s under it.`,
          `지옥 난이도에서 ${baal.ko}을 처치한 직업의 영웅에게 ${siege.ko}이 열립니다. 웨이포인트의 5막 탭, ${keep.ko} 아래에 줄이 있으며, 그 아래에 ${infernal.ko} 줄이 있습니다.`,
        ),
        line(
          `It is played with the class’s banked hero, as the last run left the hero, and the hero’s mercenary. Starting it ends a saved run, as any waypoint row does. Once the class has a best run, the row says it: “Best: Terror 87 · 52:10”.`,
          `직업의 보관된 영웅을 마지막 판이 끝난 모습 그대로, 용병과 함께 플레이합니다. 다른 웨이포인트 줄처럼 시작하면 저장된 진행이 끝납니다. 직업에 최고 기록이 생기면 줄에 나옵니다. “최고: 공포 영역 87 · 52:10”.`,
        ),
      ],
    },
    {
      id: 'run',
      title: line('The run', '런'),
      rules: [
        line(
          `${siege.en} is one long run. It starts in Act I of Hell at Terror <b>1</b>, and its tier climbs with the run’s clock: Terror <b>${n(tierAt(8 * 60))}</b> at 8 minutes, <b>${n(tierAt(16 * 60))}</b> at 16 and <b>${n(tierAt(24 * 60))}</b> at 24 (the table below). What comes in, monsters and drops, comes at the tier the clock stands at.`,
          `${siege.ko}은 하나의 긴 판입니다. 지옥 난이도 1막의 공포 영역 <b>1</b>단계에서 시작하며, 판의 시계에 따라 단계가 오릅니다. 8분에 공포 영역 <b>${n(tierAt(8 * 60))}</b>, 16분에 <b>${n(tierAt(16 * 60))}</b>, 24분에 <b>${n(tierAt(24 * 60))}</b>입니다(아래 표). 괴물과 드롭은 시계가 가리키는 단계로 나옵니다.`,
        ),
        line(
          `The clock is the run’s played time: it stands still under the menus, the cards and the loading screens. The top right shows the tier and when the next comes, “Terror 87” over “Terror 88 in 0:42”, the tier in gold as it rises.`,
          `시계는 판의 플레이 시간이며, 메뉴, 카드, 불러오기 화면에서는 멈춥니다. 오른쪽 위에 단계와 다음 단계까지의 시간이 “공포 영역 87”, 그 아래 “공포 영역 88까지 0:42”처럼 나오며, 단계가 오를 때 금색으로 바뀝니다.`,
        ),
        line(
          `A fast act brings the siege on: an act whose boss falls within <b>${clock(fastest.under)}</b> moves the clock on <b>${fastest.minutes}</b> minutes, within <b>${clock(fast.under)}</b> <b>${fast.minutes}</b> minute${fast.minutes === 1 ? '' : 's'}. A row under the tier counts down to it, “Clear in 0:41: +2 min”, and the top right flashes how many tiers it moved, “+6 tiers”.`,
          `빠른 막은 공성을 앞당깁니다. 막 우두머리를 그 막의 <b>${clock(fastest.under)}</b> 안에 쓰러뜨리면 시계가 <b>${fastest.minutes}</b>분, <b>${clock(fast.under)}</b> 안이면 <b>${fast.minutes}</b>분 앞으로 갑니다. 단계 아래 줄에 “0:41 안에 클리어: +2분”처럼 남은 시간이 나오고, 오른쪽 위에 오른 단계 수가 “+6 단계”처럼 잠깐 나옵니다.`,
        ),
        line(
          `Each act plays a Terror tier’s <b>${WAVES}</b> waves and its boss, but a wave never waits for the field to thin: the next follows as soon as it has all come in, so a fast killer meets more monsters and a slow one a full field. The last wave still waits, as a tier’s, before the boss (<a href="@wiki/terror/#waves">Terror tiers</a>). In every wave, not the last alone as in a tier, a monster that stays out of sight for a while is brought into view, so monsters scattered or stuck off screen don’t hold back the next wave or fill the field for the gate. Unlike a tier’s, its field never grows with the tier or your kills: <b>${waveField(0)}</b> standing in the first wave to <b>${waveField(WAVES - 1)}</b> in the last, at every depth.`,
          `막마다 공포 영역 단계의 웨이브 <b>${WAVES}</b>개와 우두머리가 나오지만, 웨이브는 전장이 비기를 기다리지 않습니다. 한 웨이브가 모두 들어오면 바로 다음 웨이브가 이어지므로, 빨리 처치하면 더 많은 괴물을, 느리면 가득 찬 전장을 만납니다. 마지막 웨이브는 단계처럼 우두머리 전에 기다립니다(<a href="@wiki/terror/#waves">공포 영역 단계</a>). 단계와 달리 마지막 웨이브뿐 아니라 모든 웨이브에서, 한동안 시야 밖에 머무는 괴물은 시야 안으로 데려오므로, 화면 밖에 흩어지거나 갇힌 괴물이 다음 웨이브를 막거나 성문이 무너지도록 전장을 채우지 않습니다. 단계와 달리 전장은 단계나 처치 속도에 따라 커지지 않습니다. 깊이와 상관없이 첫 웨이브 <b>${waveField(0)}</b>마리부터 마지막 웨이브 <b>${waveField(WAVES - 1)}</b>마리까지입니다.`,
        ),
        line(
          `It has no affixes and no time limit. Loot, gold and experience drop all run, at the tier’s pay. Its champions’ and uniques’ items come at <b>${pct(eliteShare)}</b> of Hell’s chances (a Terror tier’s <b>${pct(TERROR_ELITE_SHARE)}</b>), rising with the tier as a tier’s do. Its act bosses drop ${burning.en} and ${larzuk.en} as a Terror tier’s boss does, at the tier the clock has reached, and now and then one ${burning.en} lies beside an item that drops (<a href="@wiki/charsis-forge/#essence">Charsi’s Forge</a>). ${thief.en}, caught, drops ${burning.en} too, below.`,
          `속성도 제한 시간도 없습니다. 전리품, 골드, 경험치는 판 내내 단계의 보상으로 떨어집니다. 챔피언과 고유 괴물의 아이템은 지옥 확률의 <b>${pct(eliteShare)}</b>로 나오며(공포 영역 단계는 <b>${pct(TERROR_ELITE_SHARE)}</b>), 단계처럼 단계가 오를수록 늘어납니다. 막 우두머리는 공포 영역 단계의 우두머리처럼, 시계가 다다른 단계로 ${burning.ko}와 ${larzuk.ko}를 떨어뜨리며, 떨어지는 아이템 옆에도 가끔 ${burning.ko} 하나가 놓입니다(<a href="@wiki/charsis-forge/#essence">찰시의 대장간</a>). 아래의 ${thief.ko}을 잡아도 ${burning.ko}를 떨어뜨립니다.`,
        ),
        line(
          `The Countess, the Summoner and Nihlathak drop their keys at the tier’s chance, as in a Terror tier (<a href="@wiki/ubers/#keys">The ubers</a>).`,
          `백작, 소환사, 니흘라탁은 공포 영역 단계처럼 그 단계의 확률로 열쇠를 떨어뜨립니다(<a href="@wiki/ubers/#keys">우버 보스</a>).`,
        ),
        line(
          `${charsi.en}’s ${resurrect.en} ranks bring the hero back in a Softcore run of ${siege.en} as in any run.`,
          `소프트코어의 ${siege.ko}에서도 다른 판처럼 ${charsi.ko}의 ${resurrect.ko} 랭크로 영웅이 되살아납니다.`,
        ),
      ],
      tables: [curve],
    },
    {
      id: 'doors',
      title: line('The doors', '차원문'),
      rules: [
        line(
          `Each act boss’s fall is a checkpoint. Once his death has played out, <b>${SIEGE_DOORS + 1}</b> portals open by him, each with its label over it: Diablo II’s blue Town Portal, nearest the hero, “${town.en}”, and <b>${SIEGE_DOORS}</b> red portals on.`,
          `막 우두머리가 쓰러질 때마다 체크포인트입니다. 그의 죽음이 끝나면 곁에 차원문 <b>${SIEGE_DOORS + 1}</b>개가 열리며 각각 위에 이름표가 붙습니다. 영웅에게 가장 가까운 디아블로 II의 파란 마을 차원문 “${town.ko}”, 그리고 앞으로 가는 붉은 차원문 <b>${SIEGE_DOORS}</b>개입니다.`,
        ),
        line(
          `Each red portal goes into an act, three different acts rolled as Terror’s offers are, its label naming the act and what it holds: “${keyDoor}”. One in <b>${cowOneIn}</b> times one of them is ${farm.en}, “${farmDoor}”. Carrying ${leg.en}, one of the three, at random, is ${farm.en} where none was rolled, and the leg is used up as you go in.`,
          `붉은 차원문은 각각 하나의 막으로 이어지며, 공포 영역 제안처럼 서로 다른 세 막이 정해집니다. 이름표에는 막과 그 안에 있는 것이 나옵니다. “${keyDoor}”. <b>${cowOneIn}</b>번에 한 번은 그중 하나가 ${farm.ko}입니다. ${leg.ko}을 지니고 있으면 나오지 않았을 때 셋 중 무작위로 하나가 ${farm.ko}이 되며, 들어갈 때 의족이 소모됩니다.`,
        ),
        line(
          `One in <b>${thiefOneIn}</b> times one act’s portal holds ${thief.en.toLowerCase()}, its label saying so: he runs across the act between <b>${thiefFrom}</b> and <b>${thiefTo}</b> seconds in. Caught, he drops what a tier’s boss always drops of the ${burning.en} at the tier he’s caught in: <b>${thiefEssences(1)}</b> below tier ${ESSENCE_TIERS}, <b>${thiefEssences(300)}</b> at tier 300, <b>${thiefEssences(1000)}</b> at tier 1,000 (<a href="@wiki/charsis-forge/#essence">Charsi’s Forge</a>).`,
          `<b>${thiefOneIn}</b>번에 한 번은 한 막의 차원문에 ${thief.ko}이 있으며 이름표에 나옵니다. 그는 막이 시작되고 <b>${thiefFrom}</b>초에서 <b>${thiefTo}</b>초 사이에 막을 가로질러 달아납니다. 잡으면 잡은 단계에서 단계의 우두머리가 항상 떨어뜨리는 만큼 ${burning.ko}를 떨어뜨립니다. ${ESSENCE_TIERS}단계 미만에서 <b>${thiefEssences(1)}</b>개, 300단계에서 <b>${thiefEssences(300)}</b>개, 1,000단계에서 <b>${thiefEssences(1000)}</b>개입니다(<a href="@wiki/charsis-forge/#essence">찰시의 대장간</a>).`,
        ),
        line(
          `A click or a tap on a portal asks “Click again to enter”, and a second takes it; the pad’s interact takes the nearest at once, and walking into one never does. A click on loot by a portal picks the loot up. The clock stands while you choose.`,
          `차원문을 클릭하거나 탭하면 “다시 클릭하면 들어갑니다”가 나오고, 한 번 더 누르면 들어갑니다. 패드의 상호작용은 가장 가까운 차원문으로 바로 들어가며, 걸어 들어가서는 타지 않습니다. 차원문 옆의 전리품을 클릭하면 전리품을 줍습니다. 고르는 동안 시계는 멈춥니다.`,
        ),
        line(
          `In Softcore the camp’s stash chest stands beside the blue portal, “${stash.en}” over it. Click or tap it, or go to it with the pad’s interact, and it opens your stash beside your inventory, as the camp’s chest does: what you put in stays in your stash for good, however the run ends. Hardcore has none: a Hardcore run moves nothing into the stash.`,
          `소프트코어에서는 파란 차원문 옆에 야영지의 보관함 상자가 놓이며 위에 “${stash.ko}”이라고 적혀 있습니다. 클릭이나 탭으로, 또는 패드의 상호작용으로 다가가면 야영지의 상자처럼 소지품 옆에 보관함이 열립니다. 넣은 것은 게임이 어떻게 끝나든 보관함에 영원히 남습니다. 하드코어에는 없습니다. 하드코어 게임에서는 보관함으로 아무것도 옮길 수 없습니다.`,
        ),
        line(
          `The blue portal takes you straight to the camp with everything: the floor’s gold and chests come with you, its gear stays, as through any act’s portal. Every endgame mode leaves a level the same way.`,
          `파란 차원문은 모든 것을 가지고 곧장 야영지로 데려갑니다. 바닥의 골드와 상자는 따라오고, 장비는 어느 막의 차원문처럼 남습니다. 모든 엔드게임 모드는 같은 방식으로 레벨을 떠납니다.`,
        ),
      ],
    },
    {
      id: 'infernal',
      title: infernal,
      rules: [
        line(
          `${infernal.en} opens for the class once its hero has cleared Terror <b>${INFERNAL_UNLOCK}</b>, the tier it starts at, as ${craft.en} opens at Terror <b>${CRAFT_UNLOCK}</b>. In Hardcore it closes with the class’s hero (<a href="@wiki/hardcore/#a-death">Hardcore</a>).`,
          `그 직업의 영웅이 공포 영역 <b>${INFERNAL_UNLOCK}</b>단계를 완료하면 ${infernal.ko}이 열립니다. 시작하는 단계와 같은 단계이며, ${craft.ko}가 공포 영역 <b>${CRAFT_UNLOCK}</b>단계에서 열리는 것과 같습니다. 하드코어에서는 그 직업의 영웅이 죽으면 다시 닫힙니다(<a href="@wiki/hardcore/#a-death">하드코어</a>).`,
        ),
        line(
          `It is ${siege.en} from Terror <b>${SIEGE_PACE.infernalTier}</b>, on the same clock from where it stands at that tier, so at every minute it is deeper: the table above. Its champions’ and uniques’ items come <b>${infernalShare}</b> times as often as ${siege.en}’s, and the key holders drop their keys <b>${infernalKeys}</b> times as often, at every depth: once a drop is sure, the rest is a second drop.`,
          `공포 영역 <b>${SIEGE_PACE.infernalTier}</b>단계부터 시작하는 ${siege.ko}이며, 같은 시계를 그 단계가 있는 지점부터 따르므로 매 순간 더 깊습니다(위 표). 챔피언과 고유 괴물의 아이템은 ${siege.ko}의 <b>${infernalShare}</b>배 자주 나오고, 열쇠를 가진 괴물은 깊이와 상관없이 열쇠를 <b>${infernalKeys}</b>배 자주 떨어뜨립니다. 드롭이 확실해지면 나머지는 두 번째 드롭이 됩니다.`,
        ),
      ],
    },
    {
      id: 'boons',
      title: line('Run levels and boons', '런 레벨과 은총'),
      rules: [
        line(
          `Kills fill a bar of the run’s own, under the experience bar. Each time it fills, the run reaches a run level and pauses on three boon cards, as a level-up does: pick one. The first takes <b>${n(RUN_LEVEL_KILLS)}</b> kills, each after <b>${growth}%</b> more.`,
          `처치하면 경험치 막대 아래에 있는 이번 판만의 막대가 찹니다. 막대가 찰 때마다 런 레벨이 오르고, 레벨 업처럼 은총 카드 세 장에서 멈춥니다. 하나를 고르세요. 첫 레벨은 <b>${n(RUN_LEVEL_KILLS)}</b>번 처치가 필요하고, 그다음은 매번 <b>${growth}%</b>씩 더 필요합니다.`,
        ),
        line(
          `A boon is one line of a Diablo II item: “+25% to Fire Skill Damage” or “+25% Enhanced Damage” for physical, Faster Cast Rate to the hero’s class’s next breakpoints (a Sorceress’s are <b>${sorcFcr.join(', ')}</b>), or another class’s skill or passive, “+3 to Teleport”, as an item’s other-class skill line. The skill casts from the boon at those levels, up to <b>${SKILL_MOST}</b>.`,
          `은총은 디아블로 II 아이템의 한 줄입니다. “화염 기술 피해 +25%”, 물리는 “피해 증가 +25%”, 직업의 다음 구간까지의 시전 속도(소서리스는 <b>${sorcFcr.join(', ')}</b>), 또는 아이템의 다른 직업 기술 줄처럼 다른 직업의 기술이나 패시브 “순간이동 +3”입니다. 그 기술은 은총에서 그 레벨로, 최대 <b>${SKILL_MOST}</b>까지 시전됩니다.`,
        ),
        line(
          `The damage types are ${listed(BOON_ELEMENTS.map((e) => ELEMENT[e].en.toLowerCase()))}. The other classes’ skills and passives are the ones Diablo II’s own items give (the table below); a hero is never offered the hero’s own class’s. Feral Rage and Lycanthropy come only once the run holds a wereform. A caster, whose main damage skill (the one with the most points) is a spell, is never offered the skills that strike with a weapon or turn the hero into a beast: Berserk, Whirlwind, Vengeance, Zeal, Guided Arrow, Werewolf and Werebear.`,
          `속성 피해는 ${BOON_ELEMENTS.map((e) => ELEMENT[e].ko).join(', ')}입니다. 다른 직업의 기술과 패시브는 디아블로 II 아이템이 주는 것들이며(아래 표), 자기 직업의 것은 나오지 않습니다. ${name('Feral Rage').ko}와 ${name('Lycanthropy').ko}는 판에서 변신 기술을 얻은 뒤에만 나옵니다. 주력 피해 기술(포인트가 가장 많은 기술)이 주문인 시전자에게는 무기로 치거나 짐승으로 변신하는 기술(${['Berserk', 'Whirlwind', 'Vengeance', 'Zeal', 'Guided Arrow', 'Werewolf', 'Werebear'].map((n) => name(n).ko).join(', ')})이 나오지 않습니다.`,
        ),
        line(
          `A card’s tier is Normal, Magic, Rare or Unique, in Diablo II’s item colours (white, blue, yellow and gold), each a bigger number for the same boon (the table below). The deeper the run’s level, the likelier the better colours; Magic Find has no say.`,
          `카드의 등급은 보통, 마법, 희귀, 고유이며 디아블로 II 아이템 색(흰색, 파란색, 노란색, 금색)으로 나오고, 같은 은총이라도 등급마다 수치가 큽니다(아래 표). 런 레벨이 높을수록 좋은 색이 잘 나오며, 마법 발견은 영향이 없습니다.`,
        ),
        line(
          `The cards have their own ${reroll.en}, ${skip.en} and ${banish.en}, <b>${BOON_ALLOWANCE}</b> of each a run, one more for each rank of ${charsi.en}’s (up to <b>${allowanceMost}</b>). A banished boon is gone for the rest of the run.`,
          `카드에는 따로 ${reroll.ko}, ${skip.ko}, ${banish.ko}가 판마다 <b>${BOON_ALLOWANCE}</b>번씩 있고, ${charsi.ko}의 랭크마다 하나씩 더 있습니다(최대 <b>${allowanceMost}</b>). 제외한 은총은 판이 끝날 때까지 나오지 않습니다.`,
        ),
        line(
          `On the run’s first hand of cards, Auto-pick takes every card for you from then on, a moment after each hand shows, golden chests’ too: a damage boon of your main skill’s type first, then Faster Cast Rate for a caster, then the rarest card, and Teleport only when the hand holds nothing else. It never rerolls, skips or banishes, and every hand shows the button while it’s on, so you can turn it off.`,
          `런의 첫 카드 패에서 자동 선택을 켜면, 그 뒤로는 패가 나올 때마다 잠시 후 카드를 대신 골라 줍니다. 황금 상자의 카드도 마찬가지입니다. 주력 기술 유형의 피해 은총을 먼저, 그다음 시전자에게는 시전 속도를, 그다음 가장 드문 카드를 고르며, 순간이동은 패에 다른 카드가 없을 때만 고릅니다. 다시 뽑기, 건너뛰기, 제외는 하지 않으며, 켜져 있는 동안에는 모든 패에 버튼이 나와 끌 수 있습니다.`,
        ),
        line(
          `Now and then an elite’s chest is a golden one instead, with gold sparks over it: about <b>${pct(BOON_CHEST_CHANCE)}</b> of the chests champion packs and super uniques leave, about one a run. Walked onto, it gives no level-ups, gold or item, but one boon card: take it, or leave it with Done, which costs no ${skip.en}.`,
          `가끔 정예 괴물의 상자가 황금빛 불꽃이 튀는 황금 상자로 나옵니다. 우두머리 무리와 특수 우두머리가 남기는 상자의 약 <b>${pct(BOON_CHEST_CHANCE)}</b>, 한 판에 하나 정도입니다. 밟으면 레벨 업이나 골드, 아이템 대신 은총 카드 한 장이 나옵니다. 고르거나, ${skip.ko}를 쓰지 않고 완료로 그냥 둘 수 있습니다.`,
        ),
        line(
          `Every card says “${lasts.en}”: a boon lasts the run and nothing of it banks. The boon screen lists the boons the run holds where the skill tree stands. A run saved and continued keeps its run level and boons.`,
          `모든 카드에 “${lasts.ko}”라고 나옵니다. 은총은 판 동안만 유지되며 아무것도 남지 않습니다. 은총 화면에는 기술 트리 자리에 이번 판에서 가진 은총이 나옵니다. 저장했다가 계속하는 판은 런 레벨과 은총을 유지합니다.`,
        ),
      ],
      tables: [levels, steps, pool],
    },
    {
      id: 'end',
      title: line('How a run ends', '판이 끝나는 방법'),
      rules: [
        line(
          `A death ends the run. In Softcore the hero keeps everything carried and loses <b>${pct(TIER_DEATH_XP)}</b> of a level’s experience. In Hardcore it is a death for good, and the class’s ${siege.en} record goes with the hero: ${infernal.en} shut again and the best run gone (<a href="@wiki/hardcore/#a-death">Hardcore</a>).`,
          `죽으면 판이 끝납니다. 소프트코어에서는 지닌 것을 모두 지키고 레벨 경험치의 <b>${pct(TIER_DEATH_XP)}</b>를 잃습니다. 하드코어에서는 영원한 죽음이며, 직업의 ${siege.ko} 기록도 영웅과 함께 사라집니다. ${infernal.ko}은 다시 닫히고 최고 기록도 없어집니다(<a href="@wiki/hardcore/#a-death">하드코어</a>).`,
        ),
        line(
          `The blue portal ends it alive, with everything: Hardcore’s way out. It opens nearest the hero.`,
          `파란 차원문은 모든 것을 가진 채 살아서 판을 끝냅니다. 하드코어의 출구이며, 영웅에게 가장 가까이 열립니다.`,
        ),
        line(
          `The gate falls: when the horde fills the field for <b>${SIEGE_RULES.gateFalls}</b> seconds in a row, the run ends alive, everything carried kept, as through the blue portal. Kills don’t stop the count while new monsters refill the field; only killing faster than they come does. Its screen says “${gateFell.en}”.`,
          `성문이 무너집니다. 무리가 <b>${SIEGE_RULES.gateFalls}</b>초 동안 이어서 전장을 가득 채우면 파란 차원문처럼 지닌 것을 모두 가진 채 살아서 판이 끝납니다. 새 괴물이 전장을 다시 채우는 동안에는 처치해도 셈이 멈추지 않으며, 몰려오는 속도보다 빨리 처치해야만 멈춥니다. 화면에 “${gateFell.ko}”라고 나옵니다.`,
        ),
        line(
          `A death’s screen and the gate’s say the deepest tier reached and the time survived; through the blue portal the camp says it as you arrive. A class keeps its best run: the deeper tier first, then the more kills, then the shorter time.`,
          `죽었을 때와 성문이 무너졌을 때의 화면에는 도달한 가장 깊은 단계와 버틴 시간이 나옵니다. 파란 차원문으로 나가면 야영지에 도착할 때 나옵니다. 직업은 최고 기록을 남깁니다. 더 깊은 단계, 그다음 더 많은 처치, 그다음 더 짧은 시간 순입니다.`,
        ),
        line(
          `${siege.en} and ${infernal.en} have no board: the boards are the Terror tiers’, and Hardcore’s heroes by level (<a href="@wiki/leaderboard-rules/">The boards</a>).`,
          `${siege.ko}과 ${infernal.ko}에는 순위표가 없습니다. 순위표는 공포 영역 단계의 것과 하드코어의 레벨순 영웅입니다(<a href="@wiki/leaderboard-rules/">순위표</a>).`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'the-siege/',
  group: 'endgame',
  title: line(SIEGE_NAME, '공성전'),
  sub: line(
    'One long run whose tier climbs with the clock: its doors at each act boss, The Infernal Siege, the run levels and boons, and how it ends.',
    '시계에 따라 단계가 오르는 하나의 긴 판. 막 우두머리마다 열리는 차원문, 지옥의 공성전, 런 레벨과 은총, 끝나는 방법.',
  ),
  description:
    'The Siege in D2 Survivors: one long run from Terror 1 whose tier climbs with the clock, three red portals or the blue one home at each act boss, The Infernal Siege from Terror 300, run levels with boons from other classes, and the gate falling.',
  covers: [
    'src/game/siege/siege.ts',
    'src/game/siege/pace.ts',
    'src/game/exitPortals.ts',
    'src/game/siege/boons.ts',
    'src/game/siege/boonsRun.ts',
    'src/game/siege/boonsView.ts',
    'src/game/siege/screens.ts',
    'src/game/waypointStarts.ts',
    'src/game/terrorAffixes.ts',
    'src/game/pit.ts',
    'src/game/terrorWaves.ts',
    'src/game/online/siegeCheck.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
