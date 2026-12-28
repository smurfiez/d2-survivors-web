// The Warlock's written notes (HOR-4429): his class page's overview, for what his generated lines can't say: where he
// comes from (a game extracted from Diablo II: Resurrected that has him), what he brings with him and what online asks
// of an account that plays him. Every list is the game's own, imported.
import { D2R_UNIQUES, GRIMOIRE_UNIQUES, GRIMOIRES, WARLOCK_RUNEWORDS, WARLOCK_SET_ITEMS } from '../../../game/classes/warlockItems.ts';
import { both, type WikiData } from '../../data.ts';
import type { Line } from '../../text.ts';
import type { ClassNotes, Section } from '../types.ts';

const L = (en: string, ko: string): Line => ({ en, ko });
const ko = (en: string) => both(en).ko ?? en;
const names = (list: readonly { name: string }[]) => list.map((x) => x.name);
const sets = [...new Set(WARLOCK_SET_ITEMS.map((x) => x.set))];
// D2R's uniques that carry his skills (HOR-9458), for any class where he is.
const skillUniques = names(D2R_UNIQUES);

export const notes: ClassNotes = {
  covers: ['src/game/classes/warlockInstalled.ts', 'src/game/classes/warlockItems.ts', 'src/game/craft.ts', 'src/game/siege/boons.ts', 'online/src/account.ts', 'src/game/online/lines.ts'],
  checked: '54c8b5ee9',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'warlock');
    // A wiki built without him (D2S_WARLOCK unset): no page of his to write on.
    if (!c) return [];
    const trees = c.trees.map((t) => t.en).join(', ');
    const treesKo = c.trees.map((t) => t.ko ?? t.en).join(', ');
    return [
      {
        id: 'getting-the-warlock',
        title: L('Getting the Warlock', '악마술사 얻기'),
        rules: [
          L(
            `The Warlock is Diablo II: Resurrected’s class. The class is in your game when you extract your game files from a Diablo II: Resurrected install that has it. Files extracted from Diablo II 1.14 have the seven classes, as ever.`,
            `악마술사는 디아블로 II: 레저렉션의 직업입니다. 악마술사가 있는 디아블로 II: 레저렉션에서 게임 파일을 추출하면 게임에 들어옵니다. 디아블로 II 1.14에서 추출한 파일에는 예전처럼 일곱 직업이 있습니다.`,
          ),
          L(
            `The Warlock’s three trees are ${trees}. Its skills play as every class’s do: each casts itself on its own recharge.`,
            `세 기술 트리는 ${treesKo}입니다. 기술은 모든 직업처럼 각자의 재사용 대기 시간에 맞춰 저절로 시전됩니다.`,
          ),
        ],
      },
      {
        id: 'warlock-items',
        title: L('Warlock items', '악마술사의 아이템'),
        rules: [
          L(
            `With the Warlock come Diablo II: Resurrected’s items for the class: the grimoires, the Warlock’s off-hand (${names(GRIMOIRES).length} bases), the grimoire uniques ${names(GRIMOIRE_UNIQUES).join(', ')}, the set ${sets.join(', ')} and the runewords ${names(WARLOCK_RUNEWORDS).join(', ')}. They are in the game only where the Warlock is.`,
            `악마술사와 함께 디아블로 II: 레저렉션의 아이템이 들어옵니다. 보조 장비인 마도서(베이스 ${names(GRIMOIRES).length}종), 마도서 고유 아이템 ${names(GRIMOIRE_UNIQUES).map(ko).join(', ')}, 세트 ${sets.map(ko).join(', ')}, 룬어 ${names(WARLOCK_RUNEWORDS).map(ko).join(', ')}. 이 아이템은 악마술사가 있는 게임에만 있습니다.`,
          ),
          L(
            `Diablo II: Resurrected’s uniques that carry the Warlock’s skills come with him, for every class: ${skillUniques.join(', ')}. Another hero gets their chance to cast his skills, and their + to his skills read red. Its other new drops, the Sunder Charms among them, are in every game (<a href="@wiki/items/#uniques-and-sets">Items</a>).`,
            `악마술사의 기술이 붙은 디아블로 II: 레저렉션의 고유 아이템도 모든 직업에게 함께 들어옵니다. ${skillUniques.map(ko).join(', ')}. 다른 영웅도 그 기술의 시전 확률은 얻으며, 그 기술 +는 빨간색으로 표시됩니다. 파괴 부적을 비롯한 다른 새 아이템은 모든 게임에 있습니다(<a href="@wiki/items/#uniques-and-sets">아이템</a>).`,
          ),
          L(
            `At <a href="@wiki/tools-of-the-trade/">Charsi’s forge</a> the Warlock crafts on grimoires, with lines of its own: + to Warlock skills, + to each Warlock tree and to single Warlock skills. No other class is dealt them.`,
            `<a href="@wiki/tools-of-the-trade/">찰시의 대장간</a>에서 악마술사는 마도서로 제작하며, 악마술사 기술 +, 각 기술 트리 +, 개별 기술 + 같은 악마술사만의 옵션이 나옵니다. 다른 직업에게는 나오지 않습니다.`,
          ),
          L(
            `In <a href="@wiki/the-siege/">the Siege</a> another hero can take Abyss as a boon: Diablo II: Resurrected’s items give it as a skill. The Warlock’s other skills come on those items only as a chance to cast, which no boon is.`,
            `<a href="@wiki/the-siege/">공성전</a>에서 다른 영웅은 ${ko('Abyss')}를 은총으로 얻을 수 있습니다. 디아블로 II: 레저렉션의 아이템이 이 기술을 기술로 주기 때문입니다. 다른 기술은 아이템에 시전 확률로만 붙으며, 그런 은총은 없습니다.`,
          ),
        ],
      },
      {
        id: 'online',
        title: L('Online', '온라인'),
        rules: [
          L(
            `The Warlock plays online and has its own leaderboards. The first online run you start from files extracted from a Diablo II: Resurrected install that has the Warlock moves your account to them for good: its heroes and items are then Diablo II: Resurrected’s.`,
            `악마술사는 온라인으로 플레이할 수 있으며 리더보드도 따로 있습니다. 악마술사가 있는 디아블로 II: 레저렉션 파일로 처음 온라인 런을 시작하면 계정이 영구히 그 파일로 옮겨집니다. 이후 계정의 영웅과 아이템은 디아블로 II: 레저렉션 기준입니다.`,
          ),
          L(
            `From then on that account plays online only from such files. Started from Diablo II 1.14’s files, the run doesn’t start, and the game asks you to extract again. Offline play is open either way.`,
            `그 뒤로 그 계정은 그런 파일로만 온라인 플레이를 합니다. 디아블로 II 1.14 파일로는 런이 시작되지 않으며, 게임이 다시 추출하라고 안내합니다. 오프라인 플레이는 어느 쪽이든 가능합니다.`,
          ),
        ],
      },
    ];
  },

  notes(): Record<string, Line[]> {
    return {};
  },
};
