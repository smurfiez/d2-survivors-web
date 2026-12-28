// The wiki's Quests page (HOR-3886): Deckard Cain's quests in a table, what counts and when, the Quest Log, the rewards
// and their gifts, the Search for Cain, the Shattered Light, and what a restart, a re-draft, a replay or a Hardcore
// death does to them. Every number comes from the game's code: its constants, or its own lines (questLog.ts) read
// through ko.json for their Korean.
import { TRISTRAM_LENGTH } from '../../game/acts/tristram.ts';
import { REFUSALS } from '../../game/cainRewards.ts';
import { STONES } from '../../game/cainSearch.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import { QUEST_ITEMS } from '../../game/questItems.ts';
import { CRAFT_NAME } from '../../game/craftRun.ts';
import { CAIN_RESCUED, completedLine, QUEST_COMPLETED, questCondition, RETURN_TO_CAIN, SEARCH_LINES, TALK_TO_AKARA } from '../../game/questLog.ts';
import { NAMED_QUESTS, PRESENTS_WANTED, QUEST_GIFTS, QUEST_NUMBERS, QUESTS, SHATTERED_LIGHT, STOLEN_PRESENTS, type QuestDef, type QuestReward, type QuestTier } from '../../game/quests.ts';
import { SCREEN, SHARD_COUNT, SHARD_WINDOW, shardBand } from '../../game/shards.ts';
import { affixOf } from '../../game/terrorAffixes.ts';
import { TYRAEL_NAME } from '../../game/tyrael.ts';
import { CHRISTMAS, HORNS_DROP_FROM } from '../../game/christmas.ts';
import { GIFT_ESSENCES, GIFT_GIVEN, GIFT_KINDS, GIFT_LEVEL } from '../../game/christmasGift.ts';
import { DIABLO_ANSWERS, LETTER_CRAFT, LETTER_ESSENCES, WRITE_TO_DIABLO } from '../../game/christmasLetter.ts';
import { KRAMPUS_ARRIVES, KRAMPUS_NAME } from '../../game/krampus.ts';
import { OWN_UNIQUES } from '../../game/ownUniques.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
const ko = (en: string) => both(en).ko ?? en;
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** `word` with the Korean particle that follows it: `batchim` after a final consonant, `none` after a vowel. */
const josa = (word: string, batchim: string, none: string) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? batchim : none);
};
/** An act boss's banner as he weakens (stage.ts doomBoss), in both languages. */
const weakens = (boss: string) => game(`${boss} weakens`, `${ko(boss)} 약화`);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

const TIER_NAME: Record<QuestTier, Line> = {
  normal: line('Normal', '보통'),
  nightmare: line('Nightmare', '악몽'),
  hell: line('Hell', '지옥'),
  terror: line('Terror tiers', '공포 영역 단계'),
};

/** A quest's name, as the Quest Log shows it. */
const questName = (q: QuestDef): Line => game(q.name, q.name.replace('Terror', '공포 영역'));
const questsOf = (reward: QuestReward) => QUESTS.filter((q) => q.reward === reward);
/** "Act I by Name, Pindleskin and The Cow Tier" in both languages. */
function names(list: readonly QuestDef[]): Line {
  const each = list.map(questName);
  const en =
    each.length < 2
      ? each.map((l) => l.en).join('')
      : `${each
          .slice(0, -1)
          .map((l) => l.en)
          .join(', ')} and ${each.at(-1)!.en}`;
  return { en, ko: each.map((l) => l.ko).join(', ') };
}

// The rewards by kind, in both languages: Akara's ring is no quest item, so it has no name of its own in the game.
const ITEM_NAME: Record<Exclude<QuestReward, 'ring'>, Line> = {
  malus: game(QUEST_ITEMS.malus.name, '호라드림 망치'),
  token: game(QUEST_ITEMS.token.name, '면죄의 징표'),
  tome: game(QUEST_ITEMS.tome.name, '람 에센의 고서'),
  potion: game(QUEST_ITEMS.potion.name, '생명력 물약'),
  scroll: game(QUEST_ITEMS.scroll.name, '저항의 두루마리'),
  book: game(QUEST_ITEMS.book.name, '기술 책'),
  horadric: game(QUEST_ITEMS.horadric.name, '호라드림의 두루마리'),
};
const RING = line('Akara’s ring', '아카라의 반지');

function rewardCell(q: QuestDef): Line {
  if (q.reward !== 'ring') return ITEM_NAME[q.reward];
  const rare = q.tier !== 'normal';
  return {
    en: `${RING.en} (${rare ? 'rare' : 'magic'}, item level <b>${q.ringLevel}</b>)`,
    ko: `${RING.ko}(${rare ? '희귀' : '마법'}, 아이템 레벨 <b>${q.ringLevel}</b>)`,
  };
}

/** A tier's six quests: name, what completes it, its reward. */
function tierTable(tier: QuestTier): Table {
  return {
    head: [TIER_NAME[tier], line('What completes it, in one run', '한 판에서 완료하는 조건'), line('Reward', '보상')],
    rows: QUESTS.filter((q) => q.tier === tier).map((q) => {
      // The Quest Log's own line for each, the Search for Cain's too (questLog.ts questCondition).
      return [questName(q), game(questCondition(q.id), questCondition(q.id)), rewardCell(q)];
    }),
  };
}

function sections(): Section[] {
  const n = QUEST_NUMBERS;
  const actI = NAMED_QUESTS.N2!.names.length;
  const perTier = QUESTS.filter((q) => q.tier === 'normal').length;
  const byId = (id: QuestDef['id']) => questName(QUESTS.find((q) => q.id === id)!);
  const noPotions = byId('T5');
  // The climb's quests: a replay counts for none of them (quests.ts tierCleared).
  const climb = names(QUESTS.filter((q) => q.id === 'T3' || q.id === 'T4' || q.id === 'T6'));
  // The Quest Log's own lines, as examples (questLog.ts progressOf, giftLine, lightEntry).
  const left = game('Named monsters left: 3', '남은 이름 있는 괴물: 3');
  const share = game('Cold Skills: 82% of the damage', '냉기 기술: 피해의 82%');
  const acts = game('Acts: I, III', '막: I, III');
  const row = game('Tiers in a row: 2', '연속 단계: 2');
  const evolutions = game(`Evolutions held: 4 of ${n.evolutions}`, `보유한 진화: 4/${n.evolutions}`);
  const craft = game(CRAFT_NAME, '장인의 도구');
  const strength = game(`+${QUEST_GIFTS.tome} to Strength`, `힘 +${QUEST_GIFTS.tome}`);
  const found = game(`Shards found: 3 of ${SHARD_COUNT}`, `찾은 파편: 3/${SHARD_COUNT}`);
  const actINamed = NAMED_QUESTS.N2!.names.map((name) => game(name, name));
  const actINames = {
    en: `${actINamed
      .slice(0, -1)
      .map((l) => l.en)
      .join(', ')} and ${actINamed.at(-1)!.en}`,
    ko: actINamed.map((l) => l.ko).join(', '),
  };
  const noBelt = affixOf('nobelt')!;
  const noBeltName = game(noBelt.name, '벨트 물약 사용 불가');
  const potionLife = QUEST_GIFTS.potion * LIFE_SCALE;
  const most = (reward: QuestReward) => questsOf(reward).length;
  const search = QUESTS.filter((q) => q.reward === 'ring');
  const [ring7, ring28, ring49] = search.map((q) => q.ringLevel);
  const shard1 = shardBand(1);
  const shard2 = shardBand(2);
  const shard6 = shardBand(6);
  const tyrael = game(TYRAEL_NAME, '티리엘');
  const wings = game(SHATTERED_LIGHT.reward, '티리엘의 날개');
  const light = game(SHATTERED_LIGHT.name, '부서진 빛');
  const cain = ko('Deckard Cain');
  const akara = ko('Akara');
  const charsi = ko('Charsi');
  // The Christmas event (HOR-9085): its days, Krampus, the Stolen Presents, the Horns, the Mask (HOR-9177), the Lash
  // (HOR-9184), the Hide (HOR-9188) and the present a day.
  const presents = game(STOLEN_PRESENTS.name, '도둑맞은 선물');
  const krampus = game(KRAMPUS_NAME, '크람푸스');
  const horns = game("Krampus's Horns", '크람푸스의 뿔');
  const mask = game("Krampus's Mask", '크람푸스의 가면');
  const lash = game("Krampus's Lash", '크람푸스의 채찍');
  const hide = game("Krampus's Hide", '크람푸스의 가죽');
  const tree = game('Christmas Tree', '크리스마스 트리');
  const kashya = game('Kashya', '카샤');
  const grump = game('Frost Grump', '서리 투덜이');
  const hornsSkills = OWN_UNIQUES["Krampus's Horns"].props.find((prop) => prop.stats[0].stat === 'item_allskills')!.min;
  const hornsFrom = new Date(HORNS_DROP_FROM);
  const weight = (kind: (typeof GIFT_KINDS)[number]['kind']) => `<b>${GIFT_KINDS.find((g) => g.kind === kind)!.weight}%</b>`;
  const [fewestEssences, mostEssences] = GIFT_ESSENCES;
  return [
    {
      id: 'quests',
      title: line('The quests', '퀘스트'),
      intro: line(
        `Deckard Cain has ${QUESTS.length} quests, ${perTier} for each difficulty and ${perTier} for the Terror tiers. The Search for Cain is Diablo II’s Act I quest. Unlike Diablo II’s, every other one is no act’s story but a feat you do in a run. Akara asks for the Search for Cain and pays its ring. Cain pays every other quest’s reward.`,
        `${josa(cain, '은', '는')} 퀘스트 ${QUESTS.length}개를 줍니다. 난이도마다 ${perTier}개, 공포 영역 단계에 ${perTier}개입니다. 케인을 찾아서는 디아블로 II의 1막 퀘스트입니다. 디아블로 II와 달리 나머지 퀘스트는 막의 이야기가 아니라 한 판에서 해내는 업적입니다. 케인을 찾아서는 ${josa(akara, '이', '가')} 부탁하고 반지를 줍니다. 나머지 퀘스트의 보상은 케인이 줍니다.`,
      ),
      tables: (['normal', 'nightmare', 'hell', 'terror'] as const).map((tier) => tierTable(tier)),
    },
    {
      id: 'conditions',
      title: line('Reading the conditions', '조건 읽기'),
      rules: [
        line(`No one asks for Cain’s quests: once he is free, every one of them is open.`, `케인의 퀘스트는 누가 부탁하지 않습니다. 케인이 풀려나면 모두 열립니다.`),
        line(
          `“Before he weakens” means before his banner “${weakens('Andariel').en}” or “${weakens('Diablo').en}”: the act boss weakens a while after he comes (<a href="@wiki/a-run/#boss">A run</a>).`,
          `“약해지기 전에”는 “${weakens('Andariel').ko}”나 “${weakens('Diablo').ko}” 알림 전을 뜻합니다. 막 우두머리는 나타나고 얼마 뒤 약해집니다(<a href="@wiki/a-run/#boss">한 판</a>).`,
        ),
        line(
          `“None of his blows landing” counts every blow, missile, nova and poison of his that reaches you. Duriel’s Holy Freeze only slows you, and doesn’t count. A blow that misses you against your Defense, or that you block, doesn’t count. Only blows on you count: one on your mercenary doesn’t.`,
          `“공격을 한 번도 맞지 않기”는 그의 근접 공격, 투사체, 파장, 독이 닿는 것을 모두 셉니다. 두리엘의 신성한 빙결은 느리게 할 뿐이라 세지 않습니다. 방어력 때문에 빗나간 공격과 막기로 막은 공격은 세지 않습니다. 영웅이 맞은 공격만 셉니다. 용병이 맞은 공격은 세지 않습니다.`,
        ),
        line(
          `${questName(QUESTS.find((q) => q.id === 'N2')!).en} needs all <b>${actI}</b> named monsters of Act I in the same Act I: ${actINames.en}. The High Council, the three seal bosses and the Ancients each count within one act the same way.`,
          `${josa(questName(QUESTS.find((q) => q.id === 'N2')!).ko, '은', '는')} 같은 1막에서 1막의 이름 있는 괴물 <b>${actI}</b>마리를 모두 처치해야 합니다. ${actINames.ko}입니다. 대의회, 세 봉인 우두머리, 고대인들도 각각 한 막 안에서 같은 방식으로 셉니다.`,
        ),
        line(
          `A named monster that backs off before you slay it (<a href="@wiki/a-run/#elites">A run</a>) is lost to that act’s count: the quest waits for another run of the act.`,
          `처치하기 전에 물러난 이름 있는 괴물(<a href="@wiki/a-run/#elites">한 판</a>)은 그 막의 기록에서 빠집니다. 그 퀘스트는 그 막을 다시 플레이할 때까지 기다립니다.`,
        ),
        line(
          `While The High Council waits on them, each of its members holds his ground until slain, as in Diablo II.`,
          `대의회 퀘스트가 그들을 기다리는 동안 대의회의 각 일원은 처치될 때까지 자리를 지킵니다. 디아블로 II와 같습니다.`,
        ),
        line(
          `A timed quest runs from the boss’s coming to his fall. Rite of Passage runs from the first of the three Ancients awakening, and each must fall within <b>${n.ancients}</b> seconds of it. The Ancients hold the Arreat Summit while you’re on it, as in Diablo II.`,
          `시간 제한 퀘스트는 우두머리가 나타난 때부터 쓰러질 때까지 잽니다. 통과의례는 세 고대인 중 첫째가 깨어난 때부터 재며, 셋 모두 그 뒤 <b>${n.ancients}</b>초 안에 쓰러져야 합니다. 고대인들은 디아블로 II처럼 당신이 아리앗 정상에 있는 동안 그곳을 지킵니다.`,
        ),
        line(
          `One Tree and One Tree in Hell weigh the damage the boss takes from his coming to his fall, past his resistances. One tree’s skills must deal at least <b>${pct(n.oneTree)}</b> of all he took from your side. A summon, a trap, a wereform or an aura counts for the tree of the skill that made it, and poison and burning for the skill that left it.`,
          `하나의 트리와 지옥에서 하나의 트리는 우두머리가 나타난 때부터 쓰러질 때까지 저항을 거쳐 받은 피해를 봅니다. 내 쪽에서 준 피해 전체의 <b>${pct(n.oneTree)}</b> 이상을 한 트리의 기술이 입혀야 합니다. 소환수, 덫, 변신, 오라는 그것을 만든 기술의 트리로, 독과 불은 그것을 남긴 기술로 셉니다.`,
        ),
        line(
          `What belongs to no tree counts against the share: your mercenary, gear’s skills (even your own class’s), your plain attack, Open Wounds, gear’s thorns and shrines. One Tree is the build’s own skills doing the killing.`,
          `어느 트리에도 속하지 않는 것은 비율을 낮춥니다. 용병, 장비의 기술(내 직업 기술이라도), 기본 공격, 상처 악화, 장비의 가시, 신단이 그렇습니다. 하나의 트리는 빌드의 기술로 처치하는 퀘스트입니다.`,
        ),
        line(
          `Six Evolutions counts the evolved skills you hold as any act boss falls, from any of your trees. An evolved skill that has evolved again counts the one it was too: a Barbarian’s Berserk counts its Concentrate.`,
          `여섯 번의 진화는 아무 막 우두머리가 쓰러질 때 지닌 진화 기술 수를 셉니다. 어느 트리의 기술이든 됩니다. 한 번 더 진화한 기술은 그 전의 기술도 함께 셉니다. 야만용사의 광폭화는 집중 공격도 셉니다.`,
        ),
        line(
          `${noPotions.en} needs the tier’s own ${noBeltName.en} affix, which rolls from tier <b>${noBelt.from}</b>. Taking your belt off doesn’t make a tier one.`,
          `${josa(noPotions.ko, '은', '는')} 그 단계에 ${noBeltName.ko} 속성이 붙어 있어야 하며, 이 속성은 <b>${noBelt.from}</b>단계부터 나옵니다. 벨트를 벗는다고 그런 단계가 되지는 않습니다.`,
        ),
        line(
          `Every Act and Three in a Row add up across runs. Every Act needs a tier cleared in each of the five acts. The Cow tier, the Pandemonium levels and Uber Tristram are no act, and their ubers complete none of an act boss's quests. Three in a Row needs <b>${n.row}</b> tiers cleared with none lost between: a death, the clock running out, or a new start that ends your saved tier run starts the row over.`,
          `모든 막과 세 번 연속은 여러 판에 걸쳐 쌓입니다. 모든 막은 다섯 막 각각에서 단계를 하나씩 클리어해야 합니다. 젖소 단계, 판데모니움 지역, 우버 트리스트럼은 막이 아니며, 그곳의 우버는 막 보스의 퀘스트를 완료하지 않습니다. 세 번 연속은 사이에 잃은 단계 없이 <b>${n.row}</b>단계를 클리어해야 합니다. 죽거나 제한 시간이 끝나거나, 새로 시작해 저장된 단계 진행을 끝내면 처음부터 다시 셉니다.`,
        ),
      ],
    },
    {
      id: 'credit',
      title: line('When a quest counts', '퀘스트가 인정될 때'),
      rules: [
        line(
          `A quest is done the moment its condition holds, and the game saves at once. Dying, closing the tab or SAVE AND EXIT after that loses nothing.`,
          `조건을 채우는 순간 퀘스트가 완료되며, 게임이 바로 저장합니다. 그 뒤 죽거나 탭을 닫거나 저장 후 나가기를 해도 잃는 것은 없습니다.`,
        ),
        line(
          `As it completes, Diablo II’s quest sound plays, a gold line says “${completedLine('N3')}” and the Quest Log button flashes until you open the log. A quest still under way shows nothing, and a miss says nothing.`,
          `완료되면 디아블로 II의 퀘스트 소리가 나고, “${game(completedLine('N3'), `퀘스트 완료: ${questName(QUESTS.find((q) => q.id === 'N3')!).ko}`).ko}” 같은 금색 줄이 나오며, 퀘스트 기록 버튼이 기록을 열 때까지 깜박입니다. 진행 중인 퀘스트는 아무것도 표시하지 않고, 실패해도 아무 말이 없습니다.`,
        ),
        line(
          `Quests are each class’s own. A quest done stays done, and doing it again pays nothing more.`,
          `퀘스트는 직업마다 따로입니다. 완료한 퀘스트는 계속 완료 상태이며, 다시 해도 보상은 더 없습니다.`,
        ),
        line(
          `A quest counts on its own difficulty or any harder one: Normal’s quests can be done on Nightmare, on Hell or in a Terror tier. A Terror tier is harder than Hell, and a higher tier harder than a lower one.`,
          `퀘스트는 자기 난이도나 더 어려운 난이도에서 인정됩니다. 보통의 퀘스트는 악몽, 지옥, 공포 영역 단계에서도 할 수 있습니다. 공포 영역 단계는 지옥보다 어렵고, 높은 단계가 낮은 단계보다 어렵습니다.`,
        ),
        line(
          `Until Cain is free, only the Search for Cain can be done. A feat done before then counts for nothing, and freeing him later doesn’t pay for it.`,
          `케인이 풀려나기 전에는 케인을 찾아서만 완료할 수 있습니다. 그 전에 해낸 업적은 인정되지 않으며, 나중에 케인을 풀어 줘도 보상받지 못합니다.`,
        ),
        line(
          `Your summons’ and your mercenary’s kills count as yours, as in Diablo II. A boss his doom takes counts for no quest, and neither do the monsters left standing as an act ends.`,
          `소환수와 용병의 처치도 디아블로 II처럼 내 처치로 인정됩니다. 파멸로 사라진 우두머리와 막이 끝날 때 남아 있던 괴물은 어떤 퀘스트에도 인정되지 않습니다.`,
        ),
        line(
          `What a quest counts inside an act (the named slain, the boss’s blows and damage) starts over as each act begins, CONTINUE’s too. A trip to the Secret Cow Level and back keeps the act’s count.`,
          `한 막 안에서 세는 것(처치한 이름 있는 괴물, 우두머리의 공격과 피해)은 막이 시작될 때마다, 계속으로 시작할 때도 처음부터 다시 셉니다. 비밀의 젖소방에 다녀와도 막의 기록은 남습니다.`,
        ),
        line(
          `In the Secret Cow Level, the Cow tier’s included, only the Cow King’s fall counts: for the quest The Secret Cow Level, and in the Cow tier, behind one of The Siege’s red portals, for The Cow Tier too. No named monster or act boss quest is done there.`,
          `비밀의 젖소방(젖소 단계 포함)에서는 카우킹을 쓰러뜨리는 것만 인정됩니다. 비밀의 젖소방 퀘스트로, 그리고 공성전의 붉은 차원문 너머의 젖소 단계에서는 젖소 단계 퀘스트로도 인정됩니다. 이름 있는 괴물이나 막 우두머리 퀘스트는 그곳에서 완료되지 않습니다.`,
        ),
        line(
          `A run counts only when it is played on the game’s own page, with no test setting in its address (such as ?god or ?t), and not in a browser driven by a program. A run started otherwise counts for no quest, and neither does CONTINUE of it, nor any run of a hero banked from it.`,
          `판은 게임의 페이지에서 주소에 시험용 설정(?god, ?t 등)이 없고, 프로그램이 조종하는 브라우저가 아닐 때만 인정됩니다. 그렇지 않게 시작한 판은 어떤 퀘스트에도 인정되지 않으며, 그 판의 계속도, 그 판에서 보관된 영웅의 판도 마찬가지입니다.`,
        ),
        line(
          `The game never looks back at your records (Baal kills, Terror tiers, best times) to award a quest: only what happens in a run that counts does.`,
          `게임은 기록(바알 처치, 공포 영역 단계, 최고 기록)을 보고 퀘스트를 주지 않습니다. 인정되는 판에서 일어난 일만 셉니다.`,
        ),
      ],
    },
    {
      id: 'log',
      title: line('The Quest Log', '퀘스트 기록'),
      rules: [
        line(
          `Q, the mini panel’s Quests button or talking to Cain opens Diablo II’s Quest Log. Esc, Q or its close button shuts it. It opens on the tab of the run you’re in, else the first with a reward waiting.`,
          `Q, 미니 패널의 퀘스트 버튼, 케인과의 대화로 디아블로 II의 퀘스트 기록을 엽니다. Esc, Q, 닫기 버튼으로 닫습니다. 지금 판의 탭이, 판 밖에서는 보상이 기다리는 첫 탭이 열립니다.`,
        ),
        line(
          `Tabs I to IV are Normal, Nightmare, Hell and the Terror tiers, each with its ${perTier} quests. Tab V holds ${light.en}, dark until your first Worldstone Shard.`,
          `I~IV 탭은 보통, 악몽, 지옥, 공포 영역 단계이며, 탭마다 퀘스트 ${perTier}개가 있습니다. V 탭에는 ${josa(light.ko, '이', '가')} 있으며, 첫 세계석 파편을 찾기 전에는 어둡습니다.`,
        ),
        line(
          `Until Cain is free the log holds only the Search for Cain, on tabs I to III, and the Terror tab is dark.`,
          `케인이 풀려나기 전에는 기록에 I~III 탭의 케인을 찾아서만 있고, 공포 영역 탭은 어둡습니다.`,
        ),
        line(
          `Each quest wears the icon of the Diablo II quest nearest it: dim before it begins, under way, lit while its reward waits, and done. One whose reward was just handed over plays Diablo II’s completing once.`,
          `퀘스트마다 가장 가까운 디아블로 II 퀘스트의 아이콘이 붙습니다. 시작 전에는 흐리고, 진행 중, 보상을 기다리는 동안 빛나며, 완료됩니다. 방금 보상을 받은 퀘스트는 디아블로 II의 완료 애니메이션을 한 번 재생합니다.`,
        ),
        line(
          `Under the grid, the quest picked shows its condition, its state and its reward. Its state is “${QUEST_COMPLETED}”, “${RETURN_TO_CAIN}”, “${TALK_TO_AKARA}” or its progress.`,
          `격자 아래에 고른 퀘스트의 조건, 상태, 보상이 나옵니다. 상태는 “${ko(QUEST_COMPLETED)}”, “${ko(RETURN_TO_CAIN)}”, “${ko(TALK_TO_AKARA)}” 또는 진행 상황입니다.`,
        ),
        line(
          `Progress shows for the named-monster quests while you play their act (“${left.en}”), for One Tree in its boss fight (“${share.en}”), for Six Evolutions in a run (“${evolutions.en}”, the evolutions your build holds now), and for Every Act and Three in a Row (“${acts.en}”, “${row.en}”).`,
          `이름 있는 괴물 퀘스트는 그 막을 플레이하는 동안(“${left.ko}”), 하나의 트리는 우두머리 전투 중에(“${share.ko}”), 여섯 번의 진화는 판 도중에(“${evolutions.ko}”, 지금 빌드가 보유한 진화 수), 모든 막과 세 번 연속은 언제나(“${acts.ko}”, “${row.ko}”) 진행 상황이 나옵니다.`,
        ),
        line(
          `Every named monster a quest asks for, and every key’s holder, has a yellow crowned skull on the automap, apart from the gold skulls of the packs’ leaders (<a href="@wiki/getting-started/#hud">Getting started</a>).`,
          `퀘스트에 필요한 이름 있는 괴물과 열쇠를 가진 괴물은 모두 자동 지도에 노란 왕관 해골로 표시되어, 무리 우두머리의 금색 해골과 구별됩니다(<a href="@wiki/getting-started/#hud">시작하기</a>).`,
        ),
        line(
          `A reward’s line is gold, and its item’s box shows on hover. Once used, the line turns blue and says what it gave you, such as “${strength.en}”.`,
          `보상 줄은 금색이며, 마우스를 올리면 아이템 정보 창이 나옵니다. 사용하고 나면 줄이 파란색으로 바뀌어 “${strength.ko}”처럼 받은 것을 알려 줍니다.`,
        ),
      ],
    },
    {
      id: 'rewards',
      title: line('The rewards', '보상'),
      intro: line(
        `Every reward but Akara’s ring is one of Diablo II’s quest items (<a href="@wiki/items/#quest-items">Items</a>). Its gift is the class’s for good: it works in every run of that class, outside the build.`,
        `아카라의 반지를 뺀 모든 보상은 디아블로 II의 퀘스트 아이템입니다(<a href="@wiki/items/#quest-items">아이템</a>). 그 효과는 그 직업에 영구히 남으며, 빌드와 별개로 그 직업의 모든 판에 적용됩니다.`,
      ),
      tables: [
        {
          head: [line('Reward', '보상'), line('What it gives', '효과'), line('Quests that pay it', '주는 퀘스트')],
          rows: [
            [
              RING,
              line(
                `A magic ring at item level <b>${ring7}</b> on Normal, a rare at <b>${ring28}</b> on Nightmare and <b>${ring49}</b> on Hell, with your class’s affixes. It is ordinary gear.`,
                `보통에서 아이템 레벨 <b>${ring7}</b> 마법 반지, 악몽에서 <b>${ring28}</b>, 지옥에서 <b>${ring49}</b> 희귀 반지이며, 내 직업의 속성이 붙습니다. 일반 장비입니다.`,
              ),
              line(`${questName(search[0]).en}, on each difficulty`, `난이도마다 ${questName(search[0]).ko}`),
            ],
            [
              ITEM_NAME.malus,
              line(
                `Charsi takes it in place of an Imbue’s gold, and her price doesn’t rise for it. It must be in your inventory, and while it is, her next Imbue takes it rather than your gold.`,
                `${josa(charsi, '이', '가')} 마법 부여의 골드 대신 받으며, 가격도 오르지 않습니다. 인벤토리에 있어야 하며, 인벤토리에 있는 동안 다음 마법 부여는 골드 대신 이것을 가져갑니다.`,
              ),
              names(questsOf('malus')),
            ],
            [
              ITEM_NAME.token,
              line(
                `A free full re-draft of your hero, as Akara’s, in a run or the camp. Your Books and Tomes come back to be read again.`,
                `아카라의 다시 뽑기처럼 영웅을 무료로 완전히 다시 뽑으며, 판 도중이나 야영지에서 쓸 수 있습니다. 기술 책과 고서가 돌아와 다시 읽을 수 있습니다.`,
              ),
              names(questsOf('token')),
            ],
            [
              ITEM_NAME.tome,
              line(
                `<b>+${QUEST_GIFTS.tome}</b> to the attribute you choose. Read for Vitality, each point gives the life a Vitality point gives your class. Read for Dexterity, it raises your shield’s chance to block, as gear’s Dexterity does.`,
                `고른 능력치 <b>+${QUEST_GIFTS.tome}</b>. 활력을 고르면 점수마다 그 직업의 활력 1점만큼 생명력을 줍니다. 민첩을 고르면 장비의 민첩처럼 방패의 막기 확률도 오릅니다.`,
              ),
              names(questsOf('tome')),
            ],
            [
              ITEM_NAME.potion,
              line(`<b>+${potionLife}</b> to Life (Diablo II’s +${QUEST_GIFTS.potion}).`, `생명력 <b>+${potionLife}</b>(디아블로 II의 +${QUEST_GIFTS.potion}).`),
              names(questsOf('potion')),
            ],
            [
              ITEM_NAME.scroll,
              line(
                `<b>+${QUEST_GIFTS.scroll}</b> to fire, cold, lightning and poison resistance, under the same cap as gear’s.`,
                `화염, 냉기, 번개, 독 저항 <b>+${QUEST_GIFTS.scroll}</b>. 장비와 같은 상한이 적용됩니다.`,
              ),
              names(questsOf('scroll')),
            ],
            [
              ITEM_NAME.book,
              line(
                `<b>+${QUEST_GIFTS.book}</b> to every skill of the tree you choose. Each tree takes one Book.`,
                `고른 트리의 모든 기술 <b>+${QUEST_GIFTS.book}</b>. 트리마다 책 하나만 읽을 수 있습니다.`,
              ),
              names(questsOf('book')),
            ],
            [ITEM_NAME.horadric, line(`<b>+${QUEST_GIFTS.horadric}</b> to All Skills.`, `모든 기술 <b>+${QUEST_GIFTS.horadric}</b>.`), names(questsOf('horadric'))],
          ],
        },
      ],
      rules: [
        line(
          `Talk to Cain in the camp and he hands you every reward he holds that fits your inventory. One that doesn’t fit waits with him, the log says “${RETURN_TO_CAIN}”, and your hero says “I can’t carry anymore.”`,
          `야영지에서 케인과 대화하면 그가 맡아 둔 보상 중 인벤토리에 들어가는 것을 모두 줍니다. 들어가지 않는 것은 케인에게 남고, 기록에 “${ko(RETURN_TO_CAIN)}”라고 나오며, 영웅이 “${ko("I can't carry anymore.")}”라고 말합니다.`,
        ),
        line(
          `Cain wears Diablo II’s “!” over his head while he holds a reward for you, Akara while she has a word or a ring for you, and Charsi while you carry a Horadric Malus she would take. Charsi wears it too while ${craft.en} is open to your class and never played, and while a crafted item waits for you to collect it (<a href="@wiki/tools-of-the-trade/#open">${craft.en}</a>).`,
          `케인은 내 보상을 맡아 두는 동안, ${josa(akara, '은', '는')} 할 말이나 반지가 있는 동안, ${josa(charsi, '는', '는')} 받을 호라드림 망치를 내가 가지고 있는 동안 머리 위에 디아블로 II의 “!”를 띄웁니다. ${josa(charsi, '는', '는')} ${craft.ko}가 내 직업에 열렸지만 아직 한 번도 하지 않았을 때와, 만든 아이템이 받아 가기를 기다릴 때도 “!”를 띄웁니다(<a href="@wiki/tools-of-the-trade/#open">${craft.ko}</a>).`,
        ),
        line(
          `Right-click a reward in your inventory or your personal stash tab to use it (hold it on a touch screen). A Book, a Tome and a Token are used on your own character screen, in a run or the camp: a Book then opens the skill tree for you to pick its tree, and a Tome lights the attributes’ “+”.`,
          `인벤토리나 개인 보관함 탭의 보상을 오른쪽 클릭하면(터치 화면에서는 길게 누르면) 사용합니다. 기술 책, 고서, 징표는 판 도중이나 야영지에서 내 캐릭터 화면에서 사용합니다. 기술 책은 기술 트리를 열어 트리를 고르게 하고, 고서는 능력치의 “+”를 밝힙니다.`,
        ),
        line(
          `Only the reward Cain gave your class works. A copy of one whose gift you already have does nothing, and says “${REFUSALS.had}”; one he never gave you says “${REFUSALS.none}”.`,
          `케인이 내 직업에 준 보상만 효과가 있습니다. 이미 받은 효과의 사본은 아무 효과가 없으며 “${ko(REFUSALS.had)}”라고 나오고, 케인에게 받지 않은 것은 “${ko(REFUSALS.none)}”라고 나옵니다.`,
        ),
        line(
          `A Token of Absolution needs a hero who has killed Baal, as Akara’s re-draft does (“${REFUSALS.tokenBank}”), and works only in your hero’s own run or the camp.`,
          `면죄의 징표는 아카라의 다시 뽑기처럼 바알을 처치한 영웅에게만 쓸 수 있으며(“${ko(REFUSALS.tokenBank)}”), 영웅 자신의 판이나 야영지에서만 됩니다.`,
        ),
        line(
          `A class can hold at most every reward of the table: <b>${most('potion')}</b> Potions of Life (<b>+${most('potion') * potionLife}</b> Life), <b>${most('scroll')}</b> Scrolls of Resistance (<b>+${most('scroll') * QUEST_GIFTS.scroll}</b>), <b>${most('book')}</b> Books of Skill, <b>${most('tome')}</b> Tomes (<b>+${most('tome') * QUEST_GIFTS.tome}</b> attribute points) and <b>${most('horadric')}</b> Horadric Scroll.`,
          `한 직업이 받을 수 있는 최대는 표의 보상 전부입니다. 생명력 물약 <b>${most('potion')}</b>개(생명력 <b>+${most('potion') * potionLife}</b>), 저항의 두루마리 <b>${most('scroll')}</b>개(<b>+${most('scroll') * QUEST_GIFTS.scroll}</b>), 기술 책 <b>${most('book')}</b>권, 고서 <b>${most('tome')}</b>권(능력치 <b>+${most('tome') * QUEST_GIFTS.tome}</b>), 호라드림의 두루마리 <b>${most('horadric')}</b>개입니다.`,
        ),
        line(
          `The gifts are never part of the build’s points, and another class never has them. The character screen counts the Tomes’ points in its attributes.`,
          `효과는 빌드의 점수에 들어가지 않으며, 다른 직업에는 적용되지 않습니다. 캐릭터 화면의 능력치에는 고서의 점수가 포함됩니다.`,
        ),
        line(`A gift used mid-run or in the camp takes hold on your hero at once.`, `판 도중이나 야영지에서 사용한 효과는 영웅에게 바로 적용됩니다.`),
      ],
    },
    {
      id: 'search-for-cain',
      title: line('The Search for Cain', '케인을 찾아서'),
      intro: line(
        `Diablo II’s Act I quest, played across two runs with the camp between them. It frees Deckard Cain, who then stands in the camp for every hero. Each step is the Quest Log’s line for it.`,
        `디아블로 II의 1막 퀘스트이며, 야영지를 사이에 두고 두 판에 걸쳐 진행합니다. 데커드 케인을 풀어 주며, 그 뒤 케인은 모든 영웅의 야영지에 서 있습니다. 각 단계는 퀘스트 기록에 나오는 문장입니다.`,
      ),
      tables: [
        {
          head: [line('Where', '장소'), line('The Quest Log says', '퀘스트 기록'), line('What happens', '내용')],
          rows: [
            [
              line('Act I, where Treehead WoodFist falls', '1막, 트리헤드 우드피스트가 쓰러진 곳'),
              game(SEARCH_LINES.tree, SEARCH_LINES.tree),
              line(
                `Slain, he leaves the Tree of Inifuss with the Scroll of Inifuss at its foot. Pick the Scroll up.`,
                `처치하면 이니푸스의 나무가 남고, 그 아래에 이니푸스의 두루마리가 놓입니다. 두루마리를 줍습니다.`,
              ),
            ],
            [
              line('The camp', '야영지'),
              game(SEARCH_LINES.akara, SEARCH_LINES.akara),
              line(
                `Talk to Akara with the Scroll: she takes it and gives you the Key to the Cairn Stones in its place.`,
                `두루마리를 가지고 ${akara}에게 말을 걸면 두루마리를 받고 그 자리에 돌무덤 열쇠를 줍니다.`,
              ),
            ],
            [
              line('A later Act I, where Rakanishu falls', '다음 1막, 라카니슈가 쓰러진 곳'),
              game(SEARCH_LINES.stones, SEARCH_LINES.stones),
              line(
                `<b>${STONES}</b> stones rise in a ring round one more, in view, on Diablo II’s own stone circle. Walk into each, in any order: the last opens a red portal to Tristram.`,
                `디아블로 II의 돌무덤 터 위에, 돌 <b>${STONES}</b>개가 가운데 돌 하나를 둘러싸고 보이는 곳에 솟습니다. 순서와 상관없이 하나씩 밟으면 마지막 돌이 트리스트럼으로 가는 붉은 차원문을 엽니다.`,
              ),
            ],
            [
              line('Tristram, his gibbet marked on the automap', '트리스트럼, 자동 지도에 표시된 교수대'),
              game(SEARCH_LINES.cain, SEARCH_LINES.cain),
              line(
                `Walk into the gibbet or click it. Cain steps out and walks into his own portal: the quest is done, the Key is used up, and the portal back opens.`,
                `교수대로 걸어 들어가거나 클릭합니다. 케인이 나와 자기 차원문으로 걸어 들어가면 퀘스트가 완료되고, 열쇠가 사라지며, 돌아가는 차원문이 열립니다.`,
              ),
            ],
            [line('The camp', '야영지'), game(TALK_TO_AKARA, TALK_TO_AKARA), line(`Akara gives you the ring.`, `${josa(akara, '이', '가')} 반지를 줍니다.`)],
          ],
        },
      ],
      rules: [
        line(
          `Akara asks for it the first time you click her on the hardest difficulty you have open, while its Search is still to do. Her asking is no step: Treehead leaves the Tree whether she has asked or not.`,
          `${josa(akara, '은', '는')} 열려 있는 가장 어려운 난이도의 케인을 찾아서가 남아 있으면, 그 난이도에서 처음 클릭할 때 부탁합니다. 부탁은 단계가 아닙니다. 부탁을 들었든 아니든 트리헤드는 나무를 남깁니다.`,
        ),
        line(
          `It is each class’s, on each difficulty, as in Diablo II. A rescue on a harder difficulty does the easier ones too: freed on Hell, every one not yet done is done, and Akara pays a ring for each.`,
          `디아블로 II처럼 직업마다, 난이도마다 따로입니다. 더 어려운 난이도에서 구하면 쉬운 난이도도 완료됩니다. 지옥에서 구하면 아직 하지 않은 난이도가 모두 완료되며, ${josa(akara, '이', '가')} 각각 반지를 줍니다.`,
        ),
        line(
          `Once a difficulty’s Search is done, the Tree and the stones come only on a harder one.`,
          `한 난이도의 케인을 찾아서를 마치면, 나무와 돌무덤은 그보다 어려운 난이도에서만 나옵니다.`,
        ),
        line(
          `The first rescue by any class frees Cain for every hero, and opens his other quests. A Search done then reads “${CAIN_RESCUED}” in the log.`,
          `어느 직업이든 처음 구하면 모든 영웅에게 케인이 풀려나고, 그의 다른 퀘스트가 열립니다. 완료한 케인을 찾아서는 기록에 “${ko(CAIN_RESCUED)}”라고 나옵니다.`,
        ),
        line(
          `A Terror tier of Act I plays it as Hell, so a rescue there is every difficulty’s at once, and a hero in the Terror tiers needs no Hell run for it. The Cow tier never plays it.`,
          `1막의 공포 영역 단계는 지옥으로 진행하므로, 그곳에서 구하면 모든 난이도가 한 번에 완료되고, 공포 영역 단계의 영웅은 지옥을 다시 할 필요가 없습니다. 젖소 단계에서는 진행되지 않습니다.`,
        ),
        line(
          `Treehead WoodFist and Rakanishu hold their ground until slain while the Search waits on them.`,
          `케인을 찾아서가 그들을 기다리는 동안 트리헤드 우드피스트와 라카니슈는 처치될 때까지 물러나지 않습니다.`,
        ),
        line(
          `The Tree stands only while you have neither the Scroll nor the Key. The Scroll and the Key work from your inventory or your personal stash tab.`,
          `나무는 두루마리도 열쇠도 없을 때만 나타납니다. 두루마리와 열쇠는 인벤토리나 개인 보관함 탭에 있으면 됩니다.`,
        ),
        line(
          `The Tree, the stones and their portal go as the act’s boss falls, or as you take any portal out of the act (the Secret Cow Level’s too), and none rise after: take the Scroll and the portal before.`,
          `나무, 돌무덤, 그 차원문은 막 우두머리가 쓰러지거나 어떤 차원문으로든(비밀의 젖소방 차원문 포함) 막을 떠나면 사라지고, 그 뒤에는 다시 나오지 않습니다. 그 전에 두루마리를 줍고 차원문을 타야 합니다.`,
        ),
        line(
          `The Key waits through every fail for the next Act I: the act ending with the stones unlit, leaving Tristram with Cain still in his gibbet, or a death.`,
          `열쇠는 어떤 실패에도 다음 1막까지 남습니다. 돌을 밝히지 못하고 막이 끝나거나, 케인을 교수대에 둔 채 트리스트럼을 떠나거나, 죽어도 마찬가지입니다.`,
        ),
        line(
          `Tristram is Diablo II’s own map of it, for <b>${clock(TRISTRAM_LENGTH)}</b> at most: then its portal back opens, Cain freed or not. Act I’s clock stands still there, and its monsters come at the level of the area you left (in a Terror tier, the tier’s).`,
          `트리스트럼은 디아블로 II의 트리스트럼 지도이며, 최대 <b>${clock(TRISTRAM_LENGTH)}</b>입니다. 그 뒤에는 케인을 구했든 아니든 돌아가는 차원문이 열립니다. 그동안 1막의 시계는 멈추고, 괴물은 떠나온 지역의 레벨(공포 영역 단계에서는 그 단계의 레벨)로 나옵니다.`,
        ),
        line(
          `Once Tristram’s time has run out, its gibbet still opens while the portal back waits.`,
          `트리스트럼의 시간이 끝난 뒤에도 돌아가는 차원문이 기다리는 동안에는 교수대가 열립니다.`,
        ),
        line(
          `Taking the portal to Tristram saves the run as Act I began, so CONTINUE starts Act I over. Cain’s rescue is saved the moment it happens.`,
          `트리스트럼으로 가는 차원문을 타면 1막이 시작될 때로 저장되므로, 계속은 1막을 처음부터 시작합니다. 케인을 구한 것은 그 순간 저장됩니다.`,
        ),
        line(
          `Akara gives each ring she owes that fits your inventory. One that doesn’t waits with her, and her “!” stays on.`,
          `${josa(akara, '은', '는')} 줄 반지 중 인벤토리에 들어가는 것을 줍니다. 들어가지 않는 반지는 그녀에게 남고, “!”도 계속 떠 있습니다.`,
        ),
      ],
    },
    {
      id: 'shattered-light',
      title: light,
      intro: line(
        `Unlike Diablo II, a hidden quest rewards exploring: ${SHARD_COUNT} Worldstone Shards, found one at a time, then Baal in the Worldstone Chamber, then ${tyrael.en}’s wings. Nothing in it is a stat, an item or anything the leaderboards see.`,
        `디아블로 II와 달리 탐험에 보상을 주는 숨은 퀘스트가 있습니다. 세계석 파편 ${SHARD_COUNT}개를 하나씩 찾고, 세계석 보관실에서 바알을 쓰러뜨리면 ${josa(tyrael.ko, '이', '가')} 날개를 줍니다. 능력치도 아이템도 아니며, 순위표에 보이는 것도 없습니다.`,
      ),
      tables: [
        {
          head: [line('Shard', '파편'), line('Where it can lie', '놓일 수 있는 곳'), line('How far off', '거리')],
          rows: [
            [
              '1',
              line('Act I on any difficulty, or any Terror tier', '모든 난이도의 1막, 또는 아무 공포 영역 단계'),
              line(`<b>${shard1.min}</b>-<b>${shard1.max}</b> screens`, `<b>${shard1.min}</b>~<b>${shard1.max}</b>화면`),
            ],
            [
              '2-5',
              line('Acts II, III, IV and V in turn, any difficulty, or any Terror tier', '2, 3, 4, 5막 차례로, 모든 난이도, 또는 아무 공포 영역 단계'),
              line(`<b>${shard2.min}</b>-<b>${shard2.max}</b> screens`, `<b>${shard2.min}</b>~<b>${shard2.max}</b>화면`),
            ],
            [
              `6-${SHARD_COUNT}`,
              line('Any act on Nightmare or Hell, or any Terror tier', '악몽이나 지옥의 아무 막, 또는 아무 공포 영역 단계'),
              line(`<b>${shard6.min}</b>-<b>${shard6.max}</b> screens, guarded`, `<b>${shard6.min}</b>~<b>${shard6.max}</b>화면, 수호자 있음`),
            ],
          ],
        },
      ],
      rules: [
        line(
          `The shards are the whole save’s: every hero adds to the same count. Only the next one lies on any map, at most one an act or tier, and it lies there in every run until it’s found.`,
          `파편은 저장 데이터 전체의 것입니다. 모든 영웅이 같은 개수에 더합니다. 어느 지도에든 다음 파편 하나만, 막이나 단계마다 최대 하나 놓이며, 찾을 때까지 매 판 그곳에 놓입니다.`,
        ),
        line(
          `A screen is Diablo II’s ${SCREEN.width} × ${SCREEN.height} view, the same on every device. A shard lies from a moment between <b>${clock(SHARD_WINDOW[0])}</b> and <b>${clock(SHARD_WINDOW[1])}</b> of its act, that far off from where you stand then. The moment and the place come from the run’s seed, so SAVE AND EXIT and CONTINUE lay the same shard the same way.`,
          `한 화면은 디아블로 II의 ${SCREEN.width} × ${SCREEN.height} 시야이며, 어느 기기에서나 같습니다. 파편은 막의 <b>${clock(SHARD_WINDOW[0])}</b>~<b>${clock(SHARD_WINDOW[1])}</b> 사이 한 시점에, 그때 서 있는 곳에서 그만큼 떨어진 곳에 놓입니다. 시점과 장소는 판의 시드로 정해지므로, 저장 후 나가기와 계속을 해도 같은 파편이 같은 방식으로 놓입니다.`,
        ),
        line(`None lies in the Secret Cow Level, the Cow tier’s included, or in Tristram.`, `비밀의 젖소방(젖소 단계 포함)과 트리스트럼에는 놓이지 않습니다.`),
        // literal: src/game/shardView.ts HUM_REACH (1 screen), the hum's reach.
        line(
          `A shard is a sliver of pale light under a beam of silver light, with a star of light twinkling on it and a pale glow on the floor, so it stands out in a crowded fight. The beam shows only while the shard is on your screen. Within a screen of it you hear a faint hum, louder as you near it. It has no mark on the automap and no glint past the screen.`,
          `파편은 은빛 광선 아래 놓인 희미한 빛 조각으로, 별빛이 반짝이고 바닥에 옅은 빛을 드리워 붐비는 전투 속에서도 눈에 띕니다. 광선은 파편이 화면 안에 있을 때만 보입니다. 한 화면 안에 들어가면 가까워질수록 커지는 희미한 울림이 들립니다. 자동 지도에 표시되지 않고, 화면 밖에서는 반짝이지 않습니다.`,
        ),
        line(
          `Shards 6 to ${SHARD_COUNT} are guarded: a champion pack of the area’s monsters comes up round one as you near it. It drops no chest, and no pack comes once the act’s boss has fallen.`,
          `파편 6~${SHARD_COUNT}에는 수호자가 있습니다. 가까이 가면 그 지역 괴물의 정예 괴물 무리가 파편 주위에 나타납니다. 이 무리는 상자를 떨어뜨리지 않으며, 막 우두머리가 쓰러진 뒤에는 나오지 않습니다.`,
        ),
        line(
          `Walk onto a shard to take it, as onto gold. Diablo II’s quest chime plays, its own line shows over your head, and the save’s count goes up at once: a death, a closed tab or SAVE AND EXIT keeps it.`,
          `골드처럼 파편을 밟으면 얻습니다. 디아블로 II의 퀘스트 소리가 나고, 그 파편의 문장이 머리 위에 나오며, 저장 데이터의 개수가 바로 올라갑니다. 죽거나 탭을 닫거나 저장 후 나가기를 해도 남습니다.`,
        ),
        line(
          `A shard is quest progress, not an item: it takes no cell. A run that counts for no quest (above) takes no shard.`,
          `파편은 아이템이 아니라 퀘스트 진행입니다. 칸을 차지하지 않습니다. 퀘스트가 인정되지 않는 판(위)에서는 파편을 얻지 못합니다.`,
        ),
        line(
          `The Quest Log’s tab V lights with your first shard: “${SHATTERED_LIGHT.seeking}” and “${found.en}”. With all ${SHARD_COUNT}: “${SHATTERED_LIGHT.gathered}” The first shard and the last flash the Quest Log button.`,
          `첫 파편을 찾으면 퀘스트 기록의 V 탭이 밝아집니다. “${ko(SHATTERED_LIGHT.seeking)}”와 “${found.ko}”가 나옵니다. ${SHARD_COUNT}개를 모두 찾으면 “${ko(SHATTERED_LIGHT.gathered)}”가 나옵니다. 첫 파편과 마지막 파편은 퀘스트 기록 버튼을 깜박이게 합니다.`,
        ),
        line(
          `With all ${SHARD_COUNT}, ${tyrael.en} stands by Baal’s portal as Baal falls: Act V on any difficulty, or a Terror tier of Act V. Not the Cow tier’s King. He wears Diablo II’s yellow “!” over his head.`,
          `${SHARD_COUNT}개를 모두 모으면 바알이 쓰러질 때 ${josa(tyrael.ko, '이', '가')} 바알의 차원문 옆에 섭니다. 모든 난이도의 5막, 또는 5막의 공포 영역 단계입니다. 젖소 단계의 카우킹은 해당하지 않습니다. 머리 위에 디아블로 II의 노란 “!”가 떠 있습니다.`,
        ),
        line(
          `Walk up to him or click him and he speaks. The shards rise off you and fade, and the wings are the save’s, worn at once by the hero who brought them. He comes once: if you leave by the portal without speaking to him, he waits by the next Baal.`,
          `그에게 걸어가거나 클릭하면 말을 합니다. 파편들이 몸에서 떠올라 사라지고, 날개가 저장 데이터의 것이 되어 가져온 영웅이 바로 착용합니다. 그는 한 번만 옵니다. 말을 걸지 않고 차원문으로 떠나면 다음 바알 옆에서 기다립니다.`,
        ),
        line(
          `${wings.en} are a look and give no stat. Every hero of the save can wear them, with a toggle each: a button by the body armour on the character screen puts them on or takes them off.`,
          `${josa(wings.ko, '은', '는')} 외형일 뿐 능력치가 없습니다. 저장 데이터의 모든 영웅이 착용할 수 있으며, 영웅마다 따로 켭니다. 캐릭터 화면의 갑옷 옆 버튼으로 착용하거나 벗습니다.`,
        ),
        line(
          `They show in a run and in the camp, turning with you, but never in a Druid’s wereform nor as you fall.`,
          `판과 야영지에서 보이며 몸을 따라 돌아가지만, 드루이드의 변신 형태와 쓰러질 때는 보이지 않습니다.`,
        ),
      ],
    },
    {
      id: 'christmas',
      title: line('Christmas: the Stolen Presents', '크리스마스: 도둑맞은 선물'),
      intro: line(
        `From ${CHRISTMAS.from.day} December to ${CHRISTMAS.to.day} January, snow falls on the Rogue Encampment and a lit ${tree.en} stands by the waypoint. ${krampus.en} has stolen the Rogues’ presents. The snow and the tree come by your device’s day. The tree’s present and Kashya’s new hireling go by the UTC day, as the server keeps them, and whether a run meets Krampus by its start: online the server’s UTC day, offline your device’s.`,
        `12월 ${CHRISTMAS.from.day}일부터 1월 ${CHRISTMAS.to.day}일까지 도적 야영지에 눈이 내리고 웨이포인트 옆에 불 밝힌 ${tree.ko}가 섭니다. ${josa(krampus.ko, '이', '가')} 로그들의 선물을 훔쳐 갔습니다. 눈과 트리는 기기의 날짜를 따릅니다. 트리의 선물과 카샤의 새 용병은 서버처럼 UTC 날짜를 따르고, 크람푸스를 만나는 판인지는 판을 시작한 날로 정해집니다. 온라인은 서버의 UTC 날짜, 오프라인은 기기의 날짜입니다.`,
      ),
      rules: [
        line(
          `${krampus.en} comes at most once a run during the event, at a moment rolled in one of the acts the run plays, so a run that ends first never meets him. “${KRAMPUS_ARRIVES}”: a big red Goatman who walks in from the screen’s edge to fight, with about four champions’ life. Not in the Secret Cow Level or Tristram, in The Siege or in ${craft.en}’s run.`,
          `이벤트 기간에는 판마다 ${josa(krampus.ko, '이', '가')} 최대 한 번, 그 판이 지나는 막 중 하나의 정해진 순간에 옵니다. 그 전에 끝난 판에서는 만나지 못합니다(“${ko(KRAMPUS_ARRIVES)}”). 화면 가장자리에서 걸어 들어와 싸우는 커다란 붉은 염소인간으로, 정예 괴물 넷 정도의 생명력을 가졌습니다. 비밀의 젖소방, 트리스트럼, ${ko('The Siege')}, ${craft.ko} 판에는 오지 않습니다.`,
        ),
        line(
          `Felled, he drops what a unique monster drops, and a stolen present: the save’s count goes up at once, as a shard’s does. A run that counts for no quest (above) takes none.`,
          `쓰러뜨리면 고유 괴물의 전리품과 함께 도둑맞은 선물 하나를 떨어뜨립니다. 파편처럼 저장 데이터의 개수가 바로 올라갑니다. 퀘스트가 인정되지 않는 판(위)에서는 얻지 못합니다.`,
        ),
        line(
          `The presents are the whole save’s: every hero adds to the same count, ${PRESENTS_WANTED} in all, one a run. The Quest Log’s tab V shows ${presents.en} from the first.`,
          `선물은 저장 데이터 전체의 것입니다. 모든 영웅이 같은 개수에 더하며, 모두 ${PRESENTS_WANTED}개, 한 판에 하나입니다. 첫 선물부터 퀘스트 기록의 V 탭에 ${josa(presents.ko, '이', '가')} 나옵니다.`,
        ),
        line(
          `Click the ${tree.en} with all ${PRESENTS_WANTED} for ${horns.en}, once a save: a unique Grim Helm with +${hornsSkills} to All Skills, +20% to Maximum Life, 50% Better Chance of Getting Magic Items, 100% Extra Gold, Cold Resist +30%, Cannot Be Frozen, +3 to Blizzard and a level 12 Holy Freeze aura when equipped (<a href="@wiki/items/">Items</a>). Until 20261205.3 it had a 10% chance to cast a level 20 Blizzard on kill in place of the +3 to Blizzard and no aura. A copy found then changes as its save loads, its tempers kept on the same lines.`,
          `선물 ${PRESENTS_WANTED}개를 모두 모아 ${josa(tree.ko, '을', '를')} 클릭하면 저장 데이터마다 한 번 ${josa(horns.ko, '을', '를')} 받습니다. 모든 기술 +${hornsSkills}, 최대 생명력 +20%, 마법 아이템 발견 확률 50%, 추가 골드 100%, 냉기 저항 +30%, 빙결되지 않음, 눈보라 +3, 착용 시 12레벨 신성한 빙결 오라가 붙은 고유 그림 투구입니다(<a href="@wiki/items/">아이템</a>). 20261205.3까지는 눈보라 +3 대신 처치 시 10% 확률로 20레벨 눈보라 시전이 붙어 있었고 오라가 없었습니다. 그때 얻은 것은 저장 데이터를 불러올 때 바뀌며, 담금질은 같은 줄에 그대로 남습니다.`,
        ),
        line(
          `Past the first ${PRESENTS_WANTED}, ${krampus.en} still drops a present a run, towards ${PRESENTS_WANTED} more. Click the ${tree.en} with those for ${mask.en}, once a save: a unique Death Mask for your mercenary with +4 to All Skills, 8% Life stolen per hit, Damage Reduced by 15%, two sockets, +20% Increased Attack Speed, a 10% chance to cast a level 20 Blizzard on kill and Cannot Be Frozen. A hireling's blows set off the Blizzard as a hero's do.`,
          `처음 ${PRESENTS_WANTED}개 이후에도 ${josa(krampus.ko, '은', '는')} 판마다 선물을 하나씩 떨어뜨리며, ${PRESENTS_WANTED}개를 더 모을 수 있습니다. 그 선물을 모아 ${josa(tree.ko, '을', '를')} 클릭하면 저장 데이터마다 한 번 ${josa(mask.ko, '을', '를')} 받습니다. 모든 기술 +4, 적중당 생명력 8% 훔침, 피해 15% 감소, 홈 2개, 공격 속도 +20%, 처치 시 10% 확률로 20레벨 눈보라 시전, 빙결되지 않음이 붙은 용병용 고유 데스 마스크입니다. 용병의 공격도 영웅처럼 눈보라를 발동합니다.`,
        ),
        line(
          `Then ${PRESENTS_WANTED} more again: click the ${tree.en} with those for ${lash.en}, once a save: a unique Knout, a flail, which the ${grump.en} is the one hireling to wield, with a level 12 Conviction aura when equipped, +250% Enhanced Damage, 40% Crushing Blow, Prevent Monster Heal, a 50% chance to cast a level 20 Frost Nova when it kills, -20% to Enemy Cold Resistance and Freezes Target. Its Conviction is Infinity's, at the same level. A hero who wields maces can wield it too.`,
          `그다음 ${PRESENTS_WANTED}개를 더 모아 ${josa(tree.ko, '을', '를')} 클릭하면 저장 데이터마다 한 번 ${josa(lash.ko, '을', '를')} 받습니다. 용병 중에서는 ${grump.ko}만 들 수 있는 고유 나우트(프레일)로, 착용 시 12레벨 선고 오라, 피해 +250%, 강타 확률 40%, 괴물 회복 저지, 처치 시 50% 확률로 20레벨 서릿발 시전, 적 냉기 저항 -20%, 대상 빙결이 붙어 있습니다. 선고 오라는 무한과 같은 레벨입니다. 둔기를 쓰는 영웅도 들 수 있습니다.`,
        ),
        line(
          `Then ${PRESENTS_WANTED} more, the last: click the ${tree.en} with those for ${hide.en}, once a save: a unique Demonhide Armor with +2 to All Skills, Damage Reduced by 15%, +40 to All Resistances and a 15% chance to cast a level 15 Lower Resist on striking. On a hireling it curses every monster near the one he strikes, lowering their fire, cold, lightning and poison resistances, which Might and Heart of Wolverine don't do for a caster. Any hireling or hero can wear it.`,
          `그다음 마지막으로 ${PRESENTS_WANTED}개를 더 모아 ${josa(tree.ko, '을', '를')} 클릭하면 저장 데이터마다 한 번 ${josa(hide.ko, '을', '를')} 받습니다. 모든 기술 +2, 피해 15% 감소, 모든 저항 +40, 타격 시 15% 확률로 15레벨 저항 감소 시전이 붙은 고유 데몬하이드 아머입니다. 용병이 입으면 그가 때린 괴물 주위의 모든 괴물에게 저주를 걸어 화염, 냉기, 번개, 독 저항을 낮춥니다. 힘과 울버린의 심장은 시전자에게 이런 도움을 주지 않습니다. 어떤 용병이나 영웅도 입을 수 있습니다.`,
        ),
        line(
          `After the event the tree stays while presents wait for it, so none is lost. From ${hornsFrom.getUTCDate()} January ${hornsFrom.getUTCFullYear()}, ${horns.en}, ${mask.en}, ${lash.en} and ${hide.en} can drop anywhere, each as rarely as The Stone of Jordan. Once the tree has given you all four, they can drop for you already, in the event’s runs too.`,
          `이벤트가 끝나도 가져올 선물이 남아 있으면 트리가 그대로 있어 잃는 선물은 없습니다. ${hornsFrom.getUTCFullYear()}년 1월 ${hornsFrom.getUTCDate()}일부터는 ${horns.ko}, ${mask.ko}, ${lash.ko}, ${josa(hide.ko, '이', '가')} 각각 요르단의 반지만큼 드물게 어디서나 떨어집니다. 트리에서 네 가지를 모두 받았다면 이벤트 중의 게임에서도 이미 떨어집니다.`,
        ),
        line(
          `While the event runs the tree also gives a present a day, one a day for the whole save, the day turning at midnight UTC: “${GIFT_GIVEN}” Every present is an item level ${GIFT_LEVEL} roll.`,
          `이벤트 기간에는 트리가 매일 선물도 하나 줍니다. 저장 데이터 전체에 하루 하나이며, 날짜는 UTC 자정에 바뀝니다(“${ko(GIFT_GIVEN)}”). 모든 선물은 아이템 레벨 ${GIFT_LEVEL}로 생성됩니다.`,
        ),
        line(
          `A present a day is ${fewestEssences}-${mostEssences} Burning Essences of Terror ${weight('essences')}, a rare jewel ${weight('jewel')}, a Grand Charm with +1 to one of your class’s skill trees ${weight('skiller')}, a unique ring or amulet ${weight('jewellery')} or The Stone of Jordan ${weight('soj')}.`,
          `매일의 선물은 불타는 공포의 정수 ${fewestEssences}~${mostEssences}개 ${weight('essences')}, 희귀 주얼 ${weight('jewel')}, 직업 기술 계열 +1 거대 부적 ${weight('skiller')}, 고유 반지나 목걸이 ${weight('jewellery')}, 요르단의 반지 ${weight('soj')} 중 하나입니다.`,
        ),
        line(
          `Without room for the largest present, a Grand Charm (three cells tall), the hero says “I can’t carry anymore.” and the present waits. Essences take no cell, but the room is asked for before the present is opened.`,
          `가장 큰 선물인 거대 부적(세로 3칸)을 넣을 자리가 없으면 영웅이 “${ko("I can't carry anymore.")}”라고 말하고 선물은 기다립니다. 정수는 칸을 차지하지 않지만, 자리는 선물을 열기 전에 확인합니다.`,
        ),
        line(
          `Once all ${4 * PRESENTS_WANTED} presents are back, during the event, the ${tree.en} also offers “${WRITE_TO_DIABLO}”: one letter a save, one wish, chosen. ${LETTER_ESSENCES} Burning Essences of Terror; The Stone of Jordan; a Grand Charm with +1 to a skill tree you pick; the three Pandemonium keys; ${LETTER_CRAFT} Festering and ${LETTER_CRAFT} Charged Essences for Tools of the Trade; or one temper that always takes, on an item you wear and a line of it you pick, as long as the Forge could temper it. Diablo answers: “${DIABLO_ANSWERS}” The letter can’t be written again.`,
          `선물 ${4 * PRESENTS_WANTED}개를 모두 되찾으면 이벤트 기간에 ${tree.ko}에서 “${ko(WRITE_TO_DIABLO)}”도 고를 수 있습니다. 저장 데이터마다 편지 한 장, 소원 하나를 직접 고릅니다. 불타는 공포의 정수 ${LETTER_ESSENCES}개, 요르단의 반지, 고른 기술 계열 +1 거대 부적, 판데모니움 열쇠 세 개, 장인의 도구에 쓰는 곪아가는 정수 ${LETTER_CRAFT}개와 충전된 정수 ${LETTER_CRAFT}개, 또는 착용한 아이템의 고른 옵션에 반드시 성공하는 강화 한 번(대장간이 강화할 수 있는 아이템일 때) 중 하나입니다. 디아블로가 답합니다(“${ko(DIABLO_ANSWERS)}”). 편지는 다시 쓸 수 없습니다.`,
        ),
        line(
          `During the event ${kashya.en} offers a fifth hireling, the ${grump.en}, who stays with the class for good once hired (<a href="@wiki/mercenaries/">Mercenaries</a>).`,
          `이벤트 기간에는 ${josa(kashya.ko, '이', '가')} 다섯 번째 용병 ${josa(grump.ko, '을', '를')} 고용할 수 있게 해 주며, 한 번 고용하면 그 직업 곁에 영원히 남습니다(<a href="@wiki/mercenaries/">용병</a>).`,
        ),
      ],
    },
    {
      id: 'exceptions',
      title: line('Restarts, re-drafts, replays and Hardcore', '다시 시작, 다시 뽑기, 다시 플레이, 하드코어'),
      rules: [
        line(
          `Quests are the class’s, not the hero’s. A hero Akara starts over at level 1 keeps the class’s quests, the gifts it has used and its Terror quests’ counts. No gift is paid twice. A retired hero swapped back in has the same.`,
          `퀘스트는 영웅이 아니라 직업의 것입니다. ${josa(akara, '이', '가')} 레벨 1부터 다시 시작시킨 영웅도 직업의 퀘스트, 사용한 효과, 공포 영역 퀘스트의 기록을 그대로 가집니다. 효과는 두 번 주어지지 않습니다. 은퇴했다가 다시 바꿔 넣은 영웅도 마찬가지입니다.`,
        ),
        line(
          `A re-draft (Akara’s or a Token of Absolution’s) sends every Book and Tome you read back to Cain, to hand over and read again. The fixed gifts (the Potion’s life, the Scroll’s resistances, the Horadric Scroll) stay.`,
          `다시 뽑기(아카라 또는 면죄의 징표)를 하면 읽은 기술 책과 고서가 모두 케인에게 돌아가며, 다시 받아 읽을 수 있습니다. 고정된 효과(물약의 생명력, 두루마리의 저항, 호라드림의 두루마리)는 남습니다.`,
        ),
        line(
          `A replay of a cleared Terror tier is no part of the climb: it counts for none of ${climb.en}, and losing it doesn’t start ${byId('T4').en} over. ${byId('T2').en}, ${byId('T5').en} and every quest of an act count there as in any tier.`,
          `클리어한 공포 영역 단계를 다시 플레이하는 것은 등반이 아닙니다. ${climb.ko}에는 인정되지 않으며, 잃어도 ${byId('T4').ko} 기록이 끊기지 않습니다. ${byId('T2').ko}, ${byId('T5').ko}, 막의 퀘스트는 다른 단계처럼 인정됩니다.`,
        ),
        line(
          `In Hardcore, a hero’s death keeps the class’s quests and the gifts it has used, and Cain stays free. Every Act’s and Three in a Row’s counts die with the hero.`,
          `하드코어에서 영웅이 죽어도 직업의 퀘스트와 사용한 효과는 남고, 케인도 풀려난 채로 있습니다. 모든 막과 세 번 연속의 기록은 영웅과 함께 사라집니다.`,
        ),
        line(
          `A reward from Cain that a hero dies carrying unread goes back to him, for the class’s next hero: no gift is ever lost. One lying in the stash stays there, to be used from it. Akara’s ring is gear, and dies as gear does.`,
          `케인에게 받고 읽지 않은 채 지니고 죽은 보상은 그 직업의 다음 영웅을 위해 케인에게 돌아갑니다. 효과는 사라지지 않습니다. 보관함에 있던 것은 그대로 남아 거기서 쓸 수 있습니다. 아카라의 반지는 장비이므로 장비처럼 사라집니다.`,
        ),
        line(`A Hardcore death keeps ${light.en}: the shards found and the wings.`, `하드코어에서 죽어도 ${josa(light.ko, '은', '는')} 남습니다. 찾은 파편과 날개 모두입니다.`),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'quests/',
  group: 'world',
  title: { en: 'Quests', ko: '퀘스트' },
  sub: {
    en: 'Deckard Cain’s quests and rewards, the Search for Cain, the Shattered Light and Christmas’s Stolen Presents.',
    ko: '데커드 케인의 퀘스트와 보상, 케인을 찾아서, 부서진 빛, 크리스마스의 도둑맞은 선물.',
  },
  description:
    'D2 Survivors quests: every Deckard Cain quest with its condition and reward, when a quest counts, the Quest Log, the rewards and their gifts, the Search for Cain, the Worldstone Shards and Tyrael’s wings, and the Christmas event’s Stolen Presents, Krampus’s Horns, present a day and letter to Diablo.',
  covers: [
    'src/game/quests.ts',
    'src/game/questLog.ts',
    'src/game/questLogPanel.ts',
    'src/game/questItems.ts',
    'src/game/cainRewards.ts',
    'src/game/cainSearch.ts',
    'src/game/cainSearchView.ts',
    'src/game/acts/tristram.ts',
    'src/game/shards.ts',
    'src/game/shardView.ts',
    'src/game/tyrael.ts',
    'src/game/wings.ts',
    'src/game/terror.ts',
    'src/game/terrorAffixes.ts',
    'src/game/meta.ts',
    'src/game/Game.ts',
    'src/game/stage.ts',
    'src/game/combat.ts',
    'src/game/deathCause.ts',
    'src/game/damageLines.ts',
    'src/game/heroStats.ts',
    'src/game/character.ts',
    'src/game/automap.ts',
    'src/game/resume.ts',
    'src/game/life.ts',
    'src/game/craftSave.ts',
    'src/game/christmas.ts',
    'src/game/christmasGift.ts',
    'src/game/christmasLetter.ts',
    'src/game/krampus.ts',
    'src/game/ownUniques.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
