// The wiki's Saves page (HOR-3883): what the save keeps and where, Softcore and Hardcore, one hero a class, a run saved
// and CONTINUE, one tab at a time, SAVES' codes and files, the desktop app's save, and what happens when a save can't be
// written or read. Every number comes from the game's code.
import { GAP_MS } from '../../../desktop/persist.ts';
import { EXPORT_EVERY, EXPORT_EVERY_ELSEWHERE, STEP_AFTER } from '../../game/keepSave.ts';
import { MAX_CODE_LENGTH, MAX_RETIRED } from '../../game/meta.ts';
import { HARDCORE_CLOSED_LINE, NO_CODES_LINE } from '../../game/modeSwitch.ts';
import { CHECKPOINT_EVERY, exitNote } from '../../game/runSave.ts';
import { TIER_BOXES, TIER_DEATH_XP } from '../../game/terror.ts';
import { tierBoxNote } from '../../game/saveTrouble.ts';
import { COPY_EVERY_MS, DAYS, RECENT } from '../../game/webCopy.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });

function sections(): Section[] {
  const example = game(exitNote({ act: 'II', level: 23 }), '계속을 누르면 2막을 처음부터 레벨 23(으)로 다시 시작합니다. 아이템과 골드는 그대로 남습니다.');
  const noCodes = game(NO_CODES_LINE, '하드코어 저장 데이터는 플레이한 곳에만 남습니다: 내보내거나 가져올 수 없습니다.');
  const hcClosed = game(HARDCORE_CLOSED_LINE, '하드코어를 하려면 이 브라우저가 저장 데이터를 보존할 수 있어야 합니다.');
  const copyMinutes = COPY_EVERY_MS / 60_000;
  const boxes = game(tierBoxNote('Sorceress', 1).title, '공포 영역 단계 재조정');
  return [
    {
      id: 'the-save',
      title: { en: 'What your save keeps', ko: '저장 데이터에 남는 것' },
      rules: [
        {
          en: `Your progress is one save, kept in the browser you play in, or on disk in the desktop app. Every hero of every class is in it.`,
          ko: `진행 상황은 하나의 저장 데이터이며, 플레이하는 브라우저 안에, 데스크톱 앱에서는 디스크에 보관됩니다. 모든 직업의 모든 영웅이 그 안에 있습니다.`,
        },
        {
          en: `It holds what lasts between runs: your banked gold, Charsi’s upgrades and Imbues, the stash and its Uniques tab, each hero’s gear sets, each class’s hero, best times, the Terror tiers, each class’s best run in The Siege, its craft in Tools of the Trade, the mercenaries, Deckard Cain’s quests, the skill modifiers, the skills of your gear you rested, the ubers’ keys and organs (<a href="@wiki/ubers/">The ubers</a>), and the LOOT FILTER.`,
          ko: `판과 판 사이에 남는 것을 담습니다: 보관한 골드, 찰시의 업그레이드와 마법 부여, 보관함과 고유 아이템 탭, 영웅마다의 장비 구성, 직업마다의 영웅, 최고 기록, 공포 영역 단계, 직업마다 공성전의 최고 기록, 장인의 도구의 제작, 용병, 데커드 케인의 퀘스트, 기술 변형, 휴식시킨 장비의 기술, 우버 보스의 열쇠와 장기(<a href="@wiki/ubers/">우버 보스</a>), 아이템 필터.`,
        },
        {
          en: `The banked gold, Charsi’s upgrades and the stash’s shared tabs serve every hero. Each class has its own worn gear, inventory, Charms window and personal stash tab.`,
          ko: `보관한 골드, 찰시의 업그레이드, 보관함의 공유 탭은 모든 영웅이 함께 씁니다. 착용 장비, 인벤토리, 부적 창, 개인 보관함 탭은 직업마다 따로 있습니다.`,
        },
        {
          en: `An item’s tempers and upgraded base from Charsi’s Forge are kept on the item (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>).`,
          ko: `찰시의 대장간에서 받은 강화와 업그레이드한 베이스는 아이템에 남습니다(<a href="@wiki/charsis-forge/">찰시의 대장간</a>).`,
        },
        {
          en: `Gear is the save’s, not the run’s: an item you pick up is yours at once, whatever the run does next.`,
          ko: `장비는 판이 아니라 저장 데이터에 속합니다. 주운 아이템은 그 뒤 판이 어떻게 되든 바로 내 것입니다.`,
        },
        {
          en: `A run’s gold goes into the bank as the run ends or you leave it, and also whenever the page is hidden or closed mid-run, so a closed tab keeps it.`,
          ko: `판의 골드는 판이 끝나거나 판을 떠날 때 보관되며, 판 도중 페이지가 가려지거나 닫힐 때도 보관됩니다. 그래서 탭을 닫아도 골드는 남습니다.`,
        },
        {
          en: `The sound, video, keyboard and controller options, AUTO STATS, PULL LOOT and the language belong to the browser (or the desktop app), not to the save. The LOOT FILTER is the save’s.`,
          ko: `사운드, 비디오, 키보드, 컨트롤러 설정, 능력치 자동 배분, ${game('PULL LOOT', '아이템 끌어오기').ko}, 언어는 저장 데이터가 아니라 브라우저(또는 데스크톱 앱)에 속합니다. 아이템 필터는 저장 데이터에 속합니다.`,
        },
        {
          en: `On the website the game asks the browser to keep its storage for good as it opens. Firefox is left out, as it would ask you.`,
          ko: `웹사이트에서는 게임이 열릴 때 브라우저에 저장 공간을 계속 보존해 달라고 요청합니다. Firefox는 사용자에게 묻기 때문에 요청하지 않습니다.`,
        },
        {
          en: `The website also keeps backup copies of the save in the browser’s database: the newest <b>${RECENT}</b>, and the last of each of the newest <b>${DAYS}</b> days. It copies at most once a ${copyMinutes === 1 ? 'minute' : `${copyMinutes} minutes`}, and at once at an act’s start, SAVE AND EXIT and a run’s end. Only a save with progress is copied.`,
          ko: `웹사이트는 저장 데이터의 백업 사본도 브라우저 데이터베이스에 보관합니다. 가장 최근 <b>${RECENT}</b>개와 최근 <b>${DAYS}</b>일 동안 날마다 마지막 사본 하나입니다. 최대 ${copyMinutes === 1 ? '1분' : `${copyMinutes}분`}에 한 번 복사하며, 막 시작, 저장 후 나가기, 판 종료 때는 바로 복사합니다. 진행 상황이 있는 저장 데이터만 복사합니다.`,
        },
        {
          en: `If the browser’s storage comes up with no save at all, or with an empty Softcore save you didn’t START OVER into, the newest copy is written back and the main menu says “Your save is back”. A save with any progress is never replaced by a copy.`,
          ko: `브라우저 저장 공간에 저장 데이터가 전혀 없거나, 다시 시작하지 않았는데 빈 소프트코어 저장 데이터만 있으면 가장 최근 사본을 되돌려 놓고, 메인 메뉴에 “저장 데이터가 돌아왔습니다”라고 나옵니다. 진행 상황이 조금이라도 있는 저장 데이터는 사본으로 바꾸지 않습니다.`,
        },
        {
          en: `Clearing the site’s data deletes the save and its copies. Only a file you export is yours to keep.`,
          ko: `사이트 데이터를 지우면 저장 데이터와 사본이 모두 지워집니다. 내보낸 파일만 확실히 내 것으로 남습니다.`,
        },
        {
          en: `The preview of the next build, at /next/, keeps a save of its own.`,
          ko: `다음 빌드 미리보기(/next/)는 자기 저장 데이터를 따로 씁니다.`,
        },
      ],
    },
    {
      id: 'keep-a-copy',
      title: { en: 'The reminder to keep a copy', ko: '사본 보관 알림' },
      rules: [
        {
          en: `On the website, while your save holds progress and you haven’t exported it for a while, the screen after PLAY OFFLINE says why, over START and SAVES. SAVES says it again inside.`,
          ko: `웹사이트에서 저장 데이터에 진행 상황이 있고 한동안 내보내지 않았으면, 오프라인 플레이 다음 화면에서 시작과 저장 데이터 위에 이유를 알려 줍니다. 저장 데이터 안에서도 다시 알려 줍니다.`,
        },
        {
          en: `A while is <b>${EXPORT_EVERY}</b> days on Safari and <b>${EXPORT_EVERY_ELSEWHERE}</b> on any other browser. Once you have killed a class’s Hell Baal or reached a new best Terror tier since the last export, it is <b>${STEP_AFTER}</b> day.`,
          ko: `한동안은 Safari에서 <b>${EXPORT_EVERY}</b>일, 다른 브라우저에서 <b>${EXPORT_EVERY_ELSEWHERE}</b>일입니다. 마지막으로 내보낸 뒤 어떤 직업이 지옥의 바알을 처치했거나 공포 영역 최고 단계를 새로 세웠다면 <b>${STEP_AFTER}</b>일입니다.`,
        },
        {
          en: `Before your first export, it lights as soon as the save holds progress.`,
          ko: `한 번도 내보내지 않았다면, 저장 데이터에 진행 상황이 생기자마자 빛납니다.`,
        },
        {
          en: `Safari deletes a website’s data after <b>${EXPORT_EVERY}</b> days without a visit, and a private tab’s when it closes. Added to the Home Screen, the game keeps its save, and the reminder never shows there.`,
          ko: `Safari는 <b>${EXPORT_EVERY}</b>일 동안 방문하지 않은 웹사이트의 데이터를, 비공개 탭의 데이터는 탭을 닫을 때 지웁니다. 홈 화면에 추가한 게임은 저장 데이터가 유지되며, 그곳에서는 알림이 나오지 않습니다.`,
        },
        {
          en: `Copying the code or saving the file quiets it.`,
          ko: `코드를 복사하거나 파일로 저장하면 알림이 꺼집니다.`,
        },
        {
          en: `It never shows in the desktop app, nor for a Hardcore save.`,
          ko: `데스크톱 앱과 하드코어 저장 데이터에서는 나오지 않습니다.`,
        },
      ],
    },
    {
      id: 'one-hero',
      title: { en: 'One hero a class', ko: '직업마다 영웅 하나' },
      rules: [
        {
          en: `Each class has one hero. Every waypoint row takes that hero, on every difficulty, Terror tier and The Siege, and so does Charsi’s Tools of the Trade.`,
          ko: `직업마다 영웅은 하나입니다. 웨이포인트의 모든 줄이 모든 난이도, 공포 영역 단계, 공성전에서 그 영웅을 데려가며, 찰시의 장인의 도구도 마찬가지입니다.`,
        },
        {
          en: `Your hero’s level and build carry from run to run through the bank. Your hero is banked as you stand each time you kill Baal, on any difficulty, each time you clear a Terror tier, and as a run of The Siege ends (in Softcore by a death too, less <b>${pct(TIER_DEATH_XP)}</b> of a level’s experience). A new start that ends a saved Terror tier run or run of The Siege banks your hero as that run stood, if you stood further along there; one that ends a Normal, Nightmare or Hell run doesn’t, so its levels go, as a death’s do. A new run starts your hero from the bank.`,
          ko: `레벨과 빌드는 보관된 영웅을 통해 판에서 판으로 이어집니다. 어느 난이도든 바알을 처치할 때마다, 공포 영역 단계를 클리어할 때마다, 공성전 판이 끝날 때(소프트코어에서는 죽어도, 레벨 경험치의 <b>${pct(TIER_DEATH_XP)}</b>를 잃고) 그 순간의 영웅이 보관됩니다. 새로 시작해 저장된 공포 영역 단계나 공성전 진행을 끝내면, 그 진행에서 더 앞서 있었을 경우 그 진행의 영웅이 보관됩니다. 보통·악몽·지옥 진행을 끝내면 보관되지 않으므로, 죽었을 때처럼 그 진행에서 얻은 레벨은 사라집니다. 새 판은 보관된 영웅에서 시작합니다.`,
        },
        {
          en: `Before your first Baal, a new run starts your hero at level 1.`,
          ko: `처음 바알을 처치하기 전에는 새 판이 레벨 1에서 시작합니다.`,
        },
        {
          en: `The hero’s gear is the class’s own and is never part of the bank: you wear in every run what you wear now.`,
          ko: `장비는 직업의 것이며 보관된 상태에 들어가지 않습니다. 어느 판에서든 지금 착용한 장비를 입습니다.`,
        },
        {
          en: `Akara can start your hero over at level 1. A hero she starts over is retired, never deleted: Akara keeps a class’s retired heroes and can swap one back in. A hero with nothing to keep, no Baal killed and no saved run, isn’t kept.`,
          ko: `아카라는 영웅을 레벨 1부터 다시 시작하게 할 수 있습니다. 다시 시작한 영웅은 은퇴할 뿐 지워지지 않습니다. 아카라가 직업의 은퇴한 영웅들을 보관하며, 다시 바꿔 넣을 수 있습니다. 바알을 처치한 적도 저장된 진행도 없어 남길 것이 없는 영웅은 보관되지 않습니다.`,
        },
        {
          en: `Past <b>${MAX_RETIRED}</b> retired heroes in a class, the lowest is kept aside in this browser, still never deleted.`,
          ko: `한 직업의 은퇴한 영웅이 <b>${MAX_RETIRED}</b>명을 넘으면 가장 낮은 영웅은 이 브라우저에 따로 보관되며, 그래도 지워지지 않습니다.`,
        },
      ],
    },
    {
      id: 'saving-a-run',
      title: { en: 'Saving a run', ko: '판 저장' },
      rules: [
        {
          en: `A run is saved as each act after the first begins. The saved run is your hero as that act began.`,
          ko: `판은 첫 막 다음의 각 막이 시작될 때 저장됩니다. 저장된 진행은 그 막이 시작될 때의 영웅입니다.`,
        },
        {
          en: `What you gain in an act is at stake until it ends. SAVE AND EXIT or a closed tab cost that act’s gains, and nothing more.`,
          ko: `한 막에서 얻은 것은 그 막이 끝날 때까지 걸려 있습니다. 저장 후 나가기나 탭 닫기 모두 그 막에서 얻은 것만 잃습니다.`,
        },
        {
          en: `A new hero’s first run, at level 1, isn’t saved in Act I. Leave it and your next run starts anew. Your items and gold are kept. A run that takes your banked hero is saved at Act I’s start too.`,
          ko: `레벨 1에서 시작한 새 영웅의 첫 판은 1막에서 저장되지 않습니다. 1막에서 나가면 다음 판은 새로 시작합니다. 아이템과 골드는 남습니다. 보관된 영웅으로 시작한 판은 1막 시작에서도 저장됩니다.`,
        },
        {
          en: `Going on past Baal into the next difficulty saves at its Act I’s start. Taking the cow portal or the portal to Tristram saves the run as Act I began, so CONTINUE starts Act I over.`,
          ko: `바알을 처치하고 다음 난이도로 이어 가면 그 1막 시작에서 저장됩니다. 젖소 차원문이나 트리스트럼으로 가는 차원문을 타면 1막이 시작될 때로 저장되므로, 계속은 1막을 처음부터 시작합니다.`,
        },
        {
          en: `An act boss’s fall saves the run as the next act’s start, his chest with it. CONTINUE goes on from there and never brings him back. In The Siege the next act is that of his first red portal with neither the Secret Cow Level nor the treasure thief behind it.`,
          ko: `막 우두머리가 쓰러지면 그의 상자와 함께 다음 막 시작으로 판이 저장됩니다. 계속은 거기서 이어지며 그를 다시 불러오지 않습니다. 공성전에서 다음 막은 그의 붉은 차원문 가운데 비밀의 젖소방도 보물 도둑도 없는 첫 차원문의 막입니다.`,
        },
        {
          en: `Some things can’t be had twice, and the save keeps them as they are now: a chest you carried into the act and opened stays opened, its gift kept. A treasure thief you have met never comes back, and charges your gear has spent stay spent.`,
          ko: `두 번 얻을 수 없는 것은 지금 상태로 저장됩니다. 막에 가지고 들어와 연 상자는 연 상태로 남고 그 보상도 남습니다. 만난 보물 도둑은 다시 오지 않으며, 장비가 쓴 충전도 쓴 그대로 남습니다.`,
        },
        {
          en: `Stat points you carried into the act and place during it stay placed. Points the act gave you are at stake with it. A skill you rest stays rested.`,
          ko: `막에 가지고 들어와 그 막에서 올린 능력치 포인트는 올린 그대로 남습니다. 그 막에서 얻은 포인트는 막과 함께 걸려 있습니다. 휴식시킨 기술은 휴식 상태로 남습니다.`,
        },
        {
          en: `The game writes these down every <b>${CHECKPOINT_EVERY}</b> seconds of play, as the page is hidden or closed, and as the Esc menu opens.`,
          ko: `게임은 이것들을 플레이 <b>${CHECKPOINT_EVERY}</b>초마다, 페이지가 가려지거나 닫힐 때, Esc 메뉴가 열릴 때 기록합니다.`,
        },
        {
          en: `SAVE AND EXIT, in the Esc menu, always asks first. RETURN TO GAME is the default: Enter, Esc and the pad’s A and B take it.`,
          ko: `Esc 메뉴의 저장 후 나가기는 항상 먼저 묻습니다. 게임으로 돌아가기가 기본이며, Enter, Esc, 패드의 A와 B가 이를 누릅니다.`,
        },
        {
          en: `Under the Esc menu’s lines it says what CONTINUE will give, as “${example.en}”`,
          ko: `Esc 메뉴 아래에 계속이 무엇을 돌려주는지 나옵니다. 예: “${example.ko}”`,
        },
        {
          en: `If you stand above that level, it warns you first with the levels you would lose, and offers RETURN TO GAME or EXIT ANYWAY.`,
          ko: `지금 그 레벨보다 높으면 잃게 될 레벨을 먼저 경고하고, 게임으로 돌아가기와 그래도 나가기를 보여 줍니다.`,
        },
        {
          en: `If nothing is saved (a new hero’s first Act I), or the browser refused the save, it says so before you leave.`,
          ko: `저장된 것이 없거나(새 영웅의 첫 1막) 브라우저가 저장을 거부했으면, 나가기 전에 알려 줍니다.`,
        },
        {
          en: `A death, or the run’s last boss falling (Baal, or a Terror tier’s boss), ends the run and its saved run with it. The Siege has no last boss: its blue portal or the gate falling ends it.`,
          ko: `죽거나 판의 마지막 우두머리(바알, 또는 공포 영역 단계의 우두머리)가 쓰러지면 판과 저장된 진행이 함께 끝납니다. 공성전에는 마지막 우두머리가 없으며, 파란 차원문이나 성문 붕괴로 끝납니다.`,
        },
        {
          en: `A run of The Siege is saved as each of its acts begins, as any run, its clock, depth, run level and boons with it (<a href="@wiki/the-siege/">The Siege</a>).`,
          ko: `공성전 판도 다른 판처럼 막이 시작될 때마다 저장되며, 시계, 깊이, 런 레벨, 은총도 함께 저장됩니다(<a href="@wiki/the-siege/">공성전</a>).`,
        },
        {
          en: `Tools of the Trade’s run is never saved: SAVE AND EXIT or a closed tab ends it, and the item you were crafting is lost (<a href="@wiki/tools-of-the-trade/">Tools of the Trade</a>).`,
          ko: `장인의 도구 판은 저장되지 않습니다. 저장 후 나가기나 탭 닫기로 판이 끝나며, 만들던 아이템을 잃습니다(<a href="@wiki/tools-of-the-trade/">장인의 도구</a>).`,
        },
        {
          en: `A hero has one saved run. A new run with that hero replaces it.`,
          ko: `영웅마다 저장된 진행은 하나입니다. 그 영웅으로 새 판을 시작하면 저장된 진행이 바뀝니다.`,
        },
        {
          en: `If the game loses its display mid-run, the run holds and a notice waits for it. Back within a few seconds, the run goes on by itself. After that, a click or tap on the notice reloads the page straight back into the saved run. If it comes back later, the run waits under “The display is back” until you tap, click or press a key.`,
          ko: `판 도중 화면 표시가 끊기면 판이 멈추고 알림이 화면을 기다립니다. 몇 초 안에 돌아오면 판이 저절로 이어집니다. 그 뒤에는 알림을 클릭하거나 탭하면 페이지를 다시 불러와 바로 저장된 진행으로 돌아갑니다. 늦게 돌아오면 판은 “${both('The display is back').ko ?? 'The display is back'}” 아래에서 탭, 클릭, 키 입력을 기다린 뒤 이어집니다.`,
        },
      ],
    },
    {
      id: 'continue',
      title: { en: 'CONTINUE and NEW RUN', ko: '계속과 새 실행' },
      rules: [
        {
          en: `In the camp, the waypoint lists your saved run as Continue under the act it was saved at, with its difficulty, Terror tier or The Siege and level, and opens on that act.`,
          ko: `야영지의 웨이포인트는 저장된 진행을 저장된 막 아래에 계속으로 보여 주며, 난이도, 공포 영역 단계 또는 공성전과 레벨도 함께 나옵니다. 웨이포인트는 그 막에서 열립니다.`,
        },
        {
          en: `CONTINUE starts that act over with its monsters back. You have the level, experience, build, belt, kills, Resurrects, Rerolls, Skips and Banishes you had as it began, in the gear you own now, at full life.`,
          ko: `계속을 누르면 괴물이 다시 나오며 그 막을 처음부터 시작합니다. 막이 시작될 때의 레벨, 경험치, 빌드, 벨트, 처치 수, 부활, 리롤, 스킵, 제외를 가지고, 지금 가진 장비로, 생명력이 가득 찬 채로 시작합니다.`,
        },
        {
          en: `The run’s clock goes on from the act’s start. The Siege’s own clock doesn’t: the act comes again at the time and tier the game last wrote down, never the act’s start.`,
          ko: `판의 시계는 그 막이 시작된 시간부터 이어집니다. 공성전의 시계는 그렇지 않습니다. 그 막은 게임이 마지막으로 기록한 시간과 단계로 다시 나오며, 막이 시작된 때로 돌아가지 않습니다.`,
        },
        {
          en: `Any other waypoint row but the Training Ground ends the saved run, so it asks for a second click and says what that costs, in red. The Training Ground takes your hero as is and leaves the saved run as it was (<a href="@wiki/camp/#training">The camp</a>).`,
          ko: `훈련장을 뺀 웨이포인트의 다른 줄은 저장된 진행을 끝내므로, 한 번 더 클릭하라고 하며 무엇을 잃는지 빨간색으로 알려 줍니다. 훈련장은 영웅을 지금 모습 그대로 데려가며 저장된 진행은 그대로 둡니다(<a href="@wiki/camp/#training">야영지</a>).`,
        },
        {
          en: `“Your hero goes back to level 66. Click again”, for a Normal, Nightmare or Hell run that stands above your hero’s bank: its levels go, as a death’s there do, and the new run takes your hero from the bank. Before your first Baal it’s level 1. “This ends your saved run. Click again”, for one no higher, or a saved run of The Siege, which banks your hero as it stood first: it costs only the run’s place.`,
          ko: `“영웅이 레벨 66로 돌아갑니다. 한 번 더 클릭하세요”: 보관된 영웅보다 앞선 보통·악몽·지옥 진행입니다. 그 난이도에서 죽었을 때처럼 진행에서 얻은 레벨은 사라지고, 새 판은 보관된 영웅에서 시작합니다. 첫 바알 처치 전에는 레벨 1입니다. “저장된 진행이 끝납니다. 한 번 더 클릭하세요”: 더 앞서지 않은 진행, 또는 그 진행의 영웅을 먼저 보관하는 저장된 공성전 진행으로, 진행의 위치만 잃습니다.`,
        },
        {
          en: `“This counts as a death. Click again”, for a saved Terror tier run: your hero is banked as the run stood, the tier open drops back one, and you lose <b>${pct(TIER_DEATH_XP)}</b> of your level’s experience, never a level. A replayed tier’s run costs only the experience.`,
          ko: `“죽음으로 처리됩니다. 한 번 더 클릭하세요”(저장된 공포 영역 단계): 그 진행의 영웅이 보관되고, 열린 단계가 하나 내려가며, 현재 레벨 경험치의 <b>${pct(TIER_DEATH_XP)}</b>를 잃습니다. 레벨은 잃지 않습니다. 다시 하는 단계의 진행은 경험치만 잃습니다.`,
        },
        {
          en: `“This ends your Uber Tristram run: its organs are lost. Click again”, for a saved Uber Tristram run (and “...Pandemonium run: its keys are lost” for a Pandemonium level): the organs or keys spent on it go with the run. CONTINUE plays the fight again instead.`,
          ko: `“우버 트리스트럼 진행이 끝나고 장기를 잃습니다. 한 번 더 클릭하세요”(저장된 우버 트리스트럼 진행, 판데모니움 지역이면 “판데모니움 진행이 끝나고 열쇠를 잃습니다”): 그 진행에 쓴 장기나 열쇠도 함께 사라집니다. 대신 이어하기로 그 싸움을 다시 할 수 있습니다.`,
        },
        {
          en: `“Your hero goes back to level 1. Click again”, on the first climb, before your hero has killed Baal.`,
          ko: `“레벨 1로 돌아갑니다. 한 번 더 클릭하세요”: 아직 바알을 처치하지 않은 첫 등반일 때입니다.`,
        },
        {
          en: `Akara’s start over or swap ends a saved run the same way, and so does starting Tools of the Trade at Charsi, with no second click.`,
          ko: `아카라의 다시 시작이나 교체도 같은 방식으로 저장된 진행을 끝내며, 찰시에게서 장인의 도구를 시작해도 한 번 더 클릭하라는 확인 없이 그렇게 됩니다.`,
        },
        {
          en: `Where the campfire stands in for the camp, a hero with a saved run says where it stands (“Saved at the start of Act II, level 23”) and offers CONTINUE, or NEW RUN, which replaces it.`,
          ko: `야영지 대신 모닥불 화면이 나오면, 저장된 진행이 있는 영웅은 그 위치(“2막 시작에서 저장, 레벨 23”)를 보여 주고 계속 또는 새 실행을 제안합니다. 새 실행은 저장된 진행을 대신합니다.`,
        },
        {
          en: `A saved run that fails as it loads stays saved, and the main menu says so. Try CONTINUE again, and send a REPORT if it fails again.`,
          ko: `불러오다 실패한 저장된 진행은 그대로 저장되어 있으며, 메인 메뉴가 알려 줍니다. 계속을 다시 눌러 보고, 또 실패하면 제보를 보내 주세요.`,
        },
      ],
    },
    {
      id: 'one-tab',
      title: { en: 'One tab at a time', ko: '한 번에 탭 하나' },
      rules: [
        {
          en: `Only one tab of the game plays at a time. Another tab waits on a black screen, “D2 Survivors is open in another tab”, until the first is closed, then reads the save as that one left it.`,
          ko: `게임은 한 번에 탭 하나에서만 플레이됩니다. 다른 탭은 검은 화면에 “D2 Survivors가 다른 탭에서 열려 있습니다”를 띄우고 기다리다가, 첫 탭이 닫히면 그 탭이 남긴 저장 데이터를 읽습니다.`,
        },
        {
          en: `This keeps two tabs from writing over each other’s gold, gear and saved runs.`,
          ko: `두 탭이 서로의 골드, 장비, 저장된 진행을 덮어쓰지 않게 하기 위해서입니다.`,
        },
        {
          en: `A browser too old to have Web Locks lets every tab play, and the last tab to save wins. Hardcore doesn’t open there.`,
          ko: `Web Locks가 없는 오래된 브라우저에서는 모든 탭이 플레이되며, 마지막으로 저장한 탭의 내용이 남습니다. 그런 브라우저에서는 하드코어가 열리지 않습니다.`,
        },
        {
          en: `A game page you come back to with the browser’s Back reloads, as its save may be stale, and waits its turn.`,
          ko: `브라우저의 뒤로로 돌아온 게임 페이지는 저장 데이터가 오래되었을 수 있어 다시 불러오며, 자기 차례를 기다립니다.`,
        },
      ],
    },
    {
      id: 'softcore-and-hardcore',
      title: { en: 'Softcore and Hardcore', ko: '소프트코어와 하드코어' },
      rules: [
        {
          en: `Softcore and Hardcore are two separate saves. Nothing crosses between them: gold, gear, upgrades and heroes stay in their own save.`,
          ko: `소프트코어와 하드코어는 서로 다른 저장 데이터입니다. 골드, 장비, 업그레이드, 영웅은 서로 넘어가지 않습니다.`,
        },
        {
          en: `The Dark Wanderer by the camp’s bonfire switches between them: the game saves, reloads, and opens the other save’s camp. The first time you go to Hardcore, he warns you first.`,
          ko: `야영지 모닥불 곁의 어둠의 방랑자가 둘 사이를 바꿉니다. 게임이 저장하고 다시 불러와 다른 저장 데이터의 야영지를 엽니다. 처음 하드코어로 갈 때는 먼저 경고합니다.`,
        },
        {
          en: `START, on the screen after PLAY OFFLINE, opens the camp of the save you played last.`,
          ko: `오프라인 플레이 다음 화면의 시작은 마지막으로 플레이한 저장 데이터의 야영지를 엽니다.`,
        },
        {
          en: `A new Hardcore save starts like a new player’s: no gold, Charsi’s upgrades at 0, Deckard Cain still in Tristram. From Softcore’s save it takes its LOOT FILTER.`,
          ko: `새 하드코어 저장 데이터는 새 플레이어처럼 시작합니다. 골드가 없고, 찰시의 업그레이드는 0이며, 데커드 케인은 아직 트리스트럼에 있습니다. 소프트코어 저장 데이터에서는 아이템 필터를 가져옵니다.`,
        },
        {
          en: `A Hardcore death is for good. The hero dies with level, build and saved run, everything worn and carried, the Charms window, the gear of the mercenary fighting alongside, the run’s gold not yet banked, the difficulties past Normal and the Terror tiers, the craft in Tools of the Trade (an item waiting at Charsi’s too), and the class’s record in The Siege: The Infernal Siege shuts again and its best run is gone.`,
          ko: `하드코어의 죽음은 영원합니다. 영웅은 레벨, 빌드, 저장된 진행, 착용하고 지닌 모든 것, 부적 창, 함께 싸우던 용병의 장비, 아직 보관하지 않은 판의 골드, 보통 너머의 난이도와 공포 영역 단계, 장인의 도구의 제작(찰시에게서 기다리는 아이템 포함), 직업의 공성전 기록과 함께 사라집니다. 지옥의 공성전은 다시 닫히고 최고 기록도 없어집니다.`,
        },
        {
          en: `The save keeps the banked gold, Charsi’s upgrades and Imbues, every stash tab, the keys and organs, Cain’s freedom and quests, the skill modifiers and the hired mercenaries. The class’s next hero starts at level 1 on Normal. An item the hero held from the stash goes back to it.`,
          ko: `저장 데이터에는 보관한 골드, 찰시의 업그레이드와 마법 부여, 모든 보관함 탭, 열쇠와 장기, 케인의 구출과 퀘스트, 기술 변형, 고용한 용병이 남습니다. 그 직업의 다음 영웅은 보통 난이도에서 레벨 1로 시작합니다. 보관함에서 꺼내 손에 들고 있던 아이템은 보관함으로 돌아갑니다.`,
        },
        {
          en: `SAVE AND EXIT or a closed tab isn’t a death in Hardcore: the hero lives, and CONTINUE starts the act over. A Terror tier’s clock running out ends the run but doesn’t kill the hero: it costs the tier as a Softcore death there does. The Siege’s blue portal and its gate falling end its run alive.`,
          ko: `하드코어에서 저장 후 나가기나 탭 닫기는 죽음이 아닙니다. 영웅은 살아 있고, 계속을 누르면 그 막을 다시 시작합니다. 공포 영역 단계의 제한 시간이 끝나면 판은 끝나지만 영웅은 죽지 않습니다. 소프트코어에서 그곳에서 죽은 것처럼 단계를 잃습니다. 공성전의 파란 차원문과 성문 붕괴도 영웅이 산 채로 판을 끝냅니다.`,
        },
        {
          en: `Hardcore saves can’t be exported or imported. SAVES says only: “${noCodes.en}”`,
          ko: `하드코어 저장 데이터는 내보내거나 가져올 수 없습니다. 저장 데이터 메뉴에는 “${noCodes.ko}”만 나옵니다.`,
        },
        {
          en: `Hardcore needs a browser that keeps its save. In a private window, with the site’s data blocked, or in a browser too old for one tab at a time, the game opens Softcore instead and the main menu says “${hcClosed.en}”`,
          ko: `하드코어에는 저장 데이터를 보존하는 브라우저가 필요합니다. 비공개 창, 사이트 데이터 차단, 탭 하나 제한을 지원하지 않는 오래된 브라우저에서는 소프트코어가 대신 열리며, 메인 메뉴에 “${hcClosed.ko}”가 나옵니다.`,
        },
        {
          en: `On Safari outside a Home Screen app, going to Hardcore warns first that Safari deletes the site’s data after <b>${EXPORT_EVERY}</b> days without a visit, and the Hardcore heroes with it.`,
          ko: `홈 화면 앱이 아닌 Safari에서 하드코어로 가면, Safari가 <b>${EXPORT_EVERY}</b>일 동안 방문하지 않으면 사이트 데이터와 함께 하드코어 영웅도 지운다고 먼저 경고합니다.`,
        },
        {
          en: `A save copied back from before a death can’t raise the dead: the game keeps the graves apart from the save.`,
          ko: `죽기 전의 저장 데이터를 되돌려 놓아도 죽은 영웅은 살아나지 않습니다. 게임이 무덤을 저장 데이터와 따로 보관합니다.`,
        },
        {
          en: `A hero living in a Hardcore save that was copied back over a newer one, or changed outside the game, plays on but is never ranked again. A hero made afterwards starts clean.`,
          ko: `더 새로운 저장 데이터 위에 되돌려 놓았거나 게임 밖에서 바꾼 하드코어 저장 데이터에 살아 있던 영웅은 계속 플레이할 수 있지만 다시는 순위에 오르지 않습니다. 그 뒤에 만든 영웅은 깨끗하게 시작합니다.`,
        },
        {
          en: `START OVER (PLAY OFFLINE, SAVES) in Hardcore wipes only Hardcore’s save, and buries every living hero first. Softcore’s save stays as it is.`,
          ko: `하드코어에서 다시 시작(오프라인 플레이, 저장 데이터)은 하드코어 저장 데이터만 지우며, 살아 있는 영웅을 모두 먼저 묻습니다. 소프트코어 저장 데이터는 그대로입니다.`,
        },
        {
          en: `In Hardcore, Akara’s start over retires the hero for good: Hardcore has no swap.`,
          ko: `하드코어에서 아카라의 다시 시작은 영웅을 영원히 은퇴시킵니다. 하드코어에는 교체가 없습니다.`,
        },
      ],
    },
    {
      id: 'moving-a-save',
      title: { en: 'Moving a save: SAVES', ko: '저장 데이터 옮기기' },
      rules: [
        {
          en: `SAVES carries your Softcore progress to another browser, another device or the desktop app. It is on the screen after PLAY OFFLINE, beside START.`,
          ko: `저장 데이터는 소프트코어 진행 상황을 다른 브라우저, 다른 기기, 데스크톱 앱으로 옮깁니다. 오프라인 플레이 다음 화면의 시작 옆에 있습니다.`,
        },
        {
          en: `Export shows the save as a code. Copy code copies it. Save as a file saves it as a text file named for the day and the minute.`,
          ko: `내보내기는 저장 데이터를 코드로 보여 줍니다. 코드 복사로 복사하고, 파일로 저장으로 날짜와 시각이 이름인 텍스트 파일로 저장합니다.`,
        },
        {
          en: `Import takes a pasted code or a save file (Open a save file). Before anything changes it shows this browser’s save beside the code’s: gold, upgrades, items and best time. Replace swaps them. If the browser’s storage is full or turned off, SAVES says it couldn’t store the save: it plays only until the page is closed.`,
          ko: `가져오기는 붙여 넣은 코드나 저장 파일(저장 파일 열기)을 받습니다. 바꾸기 전에 이 브라우저의 저장 데이터와 코드의 저장 데이터를 골드, 업그레이드, 아이템, 최고 기록으로 나란히 보여 줍니다. 교체를 누르면 바뀝니다. 브라우저의 저장 공간이 가득 찼거나 꺼져 있으면, 저장 데이터 화면이 저장하지 못했다고 알려 줍니다. 그 저장 데이터는 페이지를 닫을 때까지만 유지됩니다.`,
        },
        {
          en: `The save Replace swaps out is kept aside in this browser, untouched. Only the last one replaced is kept.`,
          ko: `교체로 밀려난 저장 데이터는 이 브라우저에 손대지 않은 채 따로 보관됩니다. 마지막으로 교체된 것 하나만 보관됩니다.`,
        },
        {
          en: `Codes are read and checked in your browser, and never sent anywhere.`,
          ko: `코드는 브라우저 안에서 읽고 확인하며, 어디에도 보내지 않습니다.`,
        },
        {
          en: `Spaces and line breaks in a code are ignored, so a code a mail app wrapped still works.`,
          ko: `코드의 공백과 줄 바꿈은 무시되므로, 메일 앱이 줄을 나눈 코드도 작동합니다.`,
        },
        {
          en: `A code cut short or mistyped is refused as damaged: copy all of it again. A code longer than <b>${n(MAX_CODE_LENGTH)}</b> characters is refused.`,
          ko: `잘렸거나 잘못 입력한 코드는 손상된 코드로 거부됩니다. 전체를 다시 복사하세요. <b>${n(MAX_CODE_LENGTH)}</b>자보다 긴 코드는 거부됩니다.`,
        },
        {
          en: `A code from a newer version asks you to reload the page (in the desktop app, to update the app) and try again.`,
          ko: `새 버전의 코드는 페이지를 새로 고친 뒤(데스크톱 앱에서는 앱을 업데이트한 뒤) 다시 시도하라고 합니다.`,
        },
        {
          en: `A code from a newer build that this one reads whole comes in, and Replace says first that what this build doesn’t know is left out. One that would leave a hero or the hero’s saved run behind is refused, naming both builds.`,
          ko: `더 새로운 빌드의 코드라도 이 빌드가 모두 읽을 수 있으면 가져오며, 교체 전에 이 빌드가 모르는 부분은 빠진다고 알려 줍니다. 영웅이나 저장된 진행이 빠지게 되는 코드는 두 빌드를 밝히며 거부됩니다.`,
        },
        {
          en: `A code made while any hero has gear in the weapon set not in hand is refused by builds from before weapon swap as a newer version’s: update that game first.`,
          ko: `어느 영웅이든 손에 들지 않은 무기 세트에 장비를 둔 채 만든 코드는, 무기 교체 이전 빌드에서 새 버전의 코드로 거부됩니다. 그 게임을 먼저 업데이트하세요.`,
        },
        {
          en: `A save or code from before the Terror tiers were rebalanced starts each hero who cleared Terror <b>${n(TIER_BOXES.at(-1)!.from)}</b> or deeper again by the deepest tier cleared, once, with level, build and gear kept. The main menu says “${boxes.en}” (<a href="@wiki/terror/">Terror tiers</a>).`,
          ko: `공포 영역 단계가 재조정되기 전의 저장 데이터나 코드는, 공포 영역 <b>${n(TIER_BOXES.at(-1)!.from)}</b>단계 이상을 클리어한 영웅을 클리어한 가장 깊은 단계에 따라 한 번 다시 시작하게 하며, 레벨, 빌드, 장비는 그대로입니다. 메인 메뉴에 “${boxes.ko}”라는 알림이 나옵니다(<a href="@wiki/terror/">공포 영역 단계</a>).`,
        },
        {
          en: `A code carries your heroes with their saved runs. It leaves out Charsi’s and Akara’s wares for sale, Gheed’s gamble and the item Charsi offers to imbue: they are fresh after an import. It leaves out the build Akara keeps to restore too.`,
          ko: `코드에는 영웅과 저장된 진행이 들어 있습니다. 찰시와 아카라의 판매 물품, 기드의 도박 물품, 찰시가 마법 부여로 제안하는 아이템은 빠지며, 가져온 뒤에는 새로 나옵니다. 아카라가 되돌리려고 보관하는 빌드도 빠집니다.`,
        },
        {
          en: `A save or code changed outside the game still plays, marked edited, and an edited save carries no wings or glow to an online account. The mark goes once every hero’s build and everything the heroes and their mercenaries wear pass the game’s checks.`,
          ko: `게임 밖에서 바꾼 저장 데이터나 코드도 플레이는 되지만 수정된 것으로 표시되며, 수정된 저장 데이터의 날개와 황금빛은 온라인 계정으로 넘어가지 않습니다. 모든 영웅의 빌드와 영웅과 용병이 착용한 모든 것이 게임의 검사를 통과하면 표시가 사라집니다.`,
        },
        {
          en: `SAVES also opens from the plain class select and from the setup page, so it works without game files.`,
          ko: `저장 데이터는 간단한 직업 선택 화면과 설정 페이지에서도 열리므로, 게임 파일 없이도 작동합니다.`,
        },
        {
          en: `Once the site no longer serves its own files, a browser without yours gets a page saying the hosted version has ended. It offers your Softcore save to download as a file or copy as a code, the same code SAVES exports. Hardcore’s stays where it is.`,
          ko: `사이트가 자기 파일을 더 이상 제공하지 않게 되면, 내 파일이 없는 브라우저에는 사이트의 파일로 플레이하는 버전이 끝났다는 페이지가 나옵니다. 그 페이지에서 소프트코어 저장 데이터를 파일로 내려받거나 코드로 복사할 수 있으며, 저장 데이터 메뉴가 내보내는 것과 같은 코드입니다. 하드코어 저장 데이터는 그 자리에 남습니다.`,
        },
      ],
    },
    {
      id: 'copy-to-offline',
      title: { en: 'Copying online heroes to offline play', ko: '온라인 영웅을 오프라인으로 복사하기' },
      rules: [
        {
          en: `COPY TO OFFLINE, on PLAY ONLINE’s ACCOUNT screen, copies your online save into offline play on this device: your heroes, their gear, the stash, gold and Charsi’s upgrades. Online, nothing changes, and you can copy again later.`,
          ko: `온라인 플레이의 계정 화면에 있는 오프라인으로 복사는 온라인 저장 데이터를 이 기기의 오프라인 플레이로 복사합니다. 영웅과 장비, 보관함, 골드, 찰시의 업그레이드가 함께 옵니다. 온라인에서는 아무것도 바뀌지 않으며, 나중에 다시 복사할 수 있습니다.`,
        },
        {
          en: `Online play closes on December 31, 2026. From then until January 31, 2027, PLAY ONLINE opens on the copy, Softcore and Hardcore, signing you in first. After that the online saves are gone, and PLAY ONLINE stays only where this device kept a copy from your last online play. It copies that one, and shows its date.`,
          ko: `온라인 플레이는 2026년 12월 31일에 종료됩니다. 그때부터 2027년 1월 31일까지는 온라인 플레이를 누르면 소프트코어와 하드코어 복사 화면이 열리며, 먼저 로그인합니다. 그 뒤에는 온라인 저장 데이터가 사라지고, 마지막 온라인 플레이 때의 복사본이 이 기기에 남아 있을 때만 온라인 플레이가 메뉴에 남습니다. 그 복사본을 복사하며 날짜를 보여 줍니다.`,
        },
        {
          en: `Each mode goes to its own: online Softcore to offline Softcore, online Hardcore to offline Hardcore. A Hardcore hero who died online is dead offline too.`,
          ko: `각 모드는 같은 모드로 갑니다. 온라인 소프트코어는 오프라인 소프트코어로, 온라인 하드코어는 오프라인 하드코어로 갑니다. 온라인에서 죽은 하드코어 영웅은 오프라인에서도 죽은 상태입니다.`,
        },
        {
          en: `The copy replaces that mode’s whole offline save. If the offline save holds anything, the game asks first, showing its gold, upgrades and items beside the online save’s. The one replaced is kept aside on the device, untouched.`,
          ko: `복사는 그 모드의 오프라인 저장 데이터 전체를 바꿉니다. 오프라인 저장 데이터에 무엇이든 있으면, 게임이 먼저 묻고 그 골드, 업그레이드, 아이템을 온라인 저장 데이터와 나란히 보여 줍니다. 바뀐 저장 데이터는 기기에 손대지 않은 채 따로 보관됩니다.`,
        },
        {
          en: `Nothing goes the other way: offline heroes never move online. A copied save carries no wings or glow to another online account.`,
          ko: `반대 방향은 없습니다. 오프라인 영웅은 온라인으로 옮겨지지 않습니다. 복사한 저장 데이터의 날개와 황금빛은 다른 온라인 계정으로 넘어가지 않습니다.`,
        },
      ],
    },
    {
      id: 'desktop-app',
      title: { en: 'The desktop app’s save', ko: '데스크톱 앱의 저장 데이터' },
      rules: [
        {
          en: `The desktop app keeps its save on your disk, apart from every browser. Move it with SAVES. Save as a file asks where to put the file.`,
          ko: `데스크톱 앱은 저장 데이터를 어떤 브라우저와도 따로 디스크에 보관합니다. 저장 데이터 메뉴로 옮기세요. 파일로 저장은 파일을 둘 곳을 묻습니다.`,
        },
        {
          en: `It writes the save to disk within <b>${GAP_MS / 1000}</b> seconds of each change, and at once at an act’s start, SAVE AND EXIT, a run’s end, an import, START OVER and as the app quits.`,
          ko: `변경이 생기면 <b>${GAP_MS / 1000}</b>초 안에 디스크에 기록하며, 막 시작, 저장 후 나가기, 판 종료, 가져오기, 다시 시작, 앱 종료 때는 바로 기록합니다.`,
        },
        {
          en: `It also keeps a copy of the Softcore save outside its browser engine. If its storage ever comes up empty, or with an empty save you didn’t START OVER into, the copy is played back and the main menu says “Your save is back”.`,
          ko: `소프트코어 저장 데이터의 사본도 앱의 브라우저 엔진 밖에 보관합니다. 저장 공간이 비어 있거나, 다시 시작하지 않았는데 빈 저장 데이터만 있으면 사본을 되돌려 놓고 메인 메뉴에 “저장 데이터가 돌아왔습니다”가 나옵니다.`,
        },
        {
          en: `Closing the window never asks first: it saves the run as a closed tab does.`,
          ko: `창을 닫을 때는 묻지 않습니다. 탭을 닫을 때처럼 판을 저장합니다.`,
        },
        {
          en: `If the game’s page crashes, the app loads it again and the run comes back through CONTINUE.`,
          ko: `게임 페이지가 멈추면 앱이 다시 불러오며, 계속으로 판이 돌아옵니다.`,
        },
      ],
    },
    {
      id: 'trouble',
      title: { en: 'When a save can’t be written or read', ko: '저장하거나 읽을 수 없을 때' },
      rules: [
        {
          en: `If the browser refuses the save (its storage full, a private window, the site’s data blocked), the game plays on. SAVE AND EXIT says “Your game could not be saved”, and the HUD says so when an act’s start can’t be saved. CONTINUE still works until the page is closed.`,
          ko: `브라우저가 저장을 거부하면(저장 공간 부족, 비공개 창, 사이트 데이터 차단) 게임은 계속됩니다. 저장 후 나가기에 “게임을 저장하지 못했습니다”가 나오고, 막 시작을 저장하지 못하면 HUD에도 나옵니다. 페이지를 닫기 전까지는 계속을 쓸 수 있습니다.`,
        },
        {
          en: `To make room for the save, REPORT’s waiting screenshots go first, then its waiting reports.`,
          ko: `저장 공간을 만들기 위해 제보의 대기 중인 스크린샷이 먼저, 그다음 대기 중인 제보가 지워집니다.`,
        },
        {
          en: `A save the game can’t read is kept aside in this browser, untouched. The game’s backup copy comes back in its place if there is one, else a new save starts. The main menu says so: send a REPORT.`,
          ko: `읽을 수 없는 저장 데이터는 손대지 않은 채 이 브라우저에 따로 보관됩니다. 게임의 백업 사본이 있으면 그 자리에 돌아오고, 없으면 새 저장 데이터가 시작됩니다. 메인 메뉴가 알려 주니 제보를 보내 주세요.`,
        },
        {
          en: `A hero, a saved run or a retired hero this version can’t start is kept aside on its own, and the rest of the save plays. For now CONTINUE doesn’t offer the run, the hero starts at level 1, or Akara doesn’t list that hero.`,
          ko: `이 버전이 시작할 수 없는 영웅, 저장된 진행, 은퇴한 영웅은 그것만 따로 보관되고, 나머지 저장 데이터는 플레이됩니다. 그동안 계속에 그 진행이 나오지 않거나, 영웅이 레벨 1에서 시작하거나, 아카라 목록에 나오지 않습니다.`,
        },
        {
          en: `What was kept aside comes back once a version can read it, and the main menu says “Back in your save”.`,
          ko: `따로 보관된 것은 읽을 수 있는 버전이 나오면 돌아오며, 메인 메뉴에 “저장으로 돌아왔습니다”가 나옵니다.`,
        },
        {
          en: `A save written by a newer version (an old tab left open, an older desktop app) is kept aside whole before the older version plays it. The newer version brings back what the older one couldn’t keep.`,
          ko: `새 버전이 쓴 저장 데이터(열어 둔 예전 탭, 예전 데스크톱 앱)는 예전 버전이 플레이하기 전에 통째로 따로 보관됩니다. 새 버전은 예전 버전이 담지 못한 것을 되돌려 놓습니다.`,
        },
        {
          en: `START OVER (PLAY OFFLINE, SAVES) wipes the save after asking twice. The old save is kept aside in this browser, where there’s room for it.`,
          ko: `다시 시작(오프라인 플레이, 저장 데이터)은 두 번 물은 뒤 저장 데이터를 지웁니다. 이전 저장 데이터는 공간이 있으면 이 브라우저에 따로 보관됩니다.`,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'saves/',
  group: 'start',
  title: { en: 'Saves', ko: '저장 데이터' },
  sub: { en: 'What your save keeps, saving a run, CONTINUE, Hardcore’s save, and moving a save.', ko: '저장 데이터에 남는 것, 판 저장, 계속, 하드코어 저장 데이터, 저장 데이터 옮기기.' },
  description: 'How D2 Survivors saves: what lasts between runs, Save and Exit and CONTINUE, Softcore and Hardcore saves, save codes and the desktop app.',
  covers: [
    'src/game/gearRest.ts',
    'src/game/meta.ts',
    'src/game/runSave.ts',
    'src/game/resume.ts',
    'src/game/saveMode.ts',
    'src/game/modeSwitch.ts',
    'src/game/keepSave.ts',
    'src/game/oneTab.ts',
    'src/game/saveTransfer.ts',
    'src/game/online/copyOffline.ts',
    'src/game/online/keptCopy.ts',
    'src/game/saveTrouble.ts',
    'src/game/webCopy.ts',
    'src/game/weaponSwap.ts',
    'src/game/ownFiles/plain.ts',
    'src/game/ownFiles/endedSave.ts',
    'src/game/leaveGuard.ts',
    'src/game/hardcoreDeath.ts',
    'src/game/graves.ts',
    'src/game/waypointStarts.ts',
    'src/game/waypointPanel.ts',
    'src/game/terror.ts',
    'src/game/siege/siege.ts',
    'src/game/akaraMenu.ts',
    'src/game/darkWanderer.ts',
    'src/game/Game.ts',
    'src/game/display.ts',
    'src/game/frontend/optionRows.ts',
    'src/game/lang/index.ts',
    'src/game/audio.ts',
    'src/game/autoStats.ts',
    'src/game/gamepad.ts',
    'desktop/persist.ts',
    'desktop/saveCopy.ts',
    'desktop/pageGone.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
