// The camp's book on an online page (HOR-7091; the design, section 8): the online boards in place of the old
// leaderboard's, read through the page's own client (the website's cookie, the desktop app's main process), the
// account's public id for its gold rows, and the account's name for its You tab.
import type { OnlineBook } from '../leaderboardScreen.ts';
import { playerOf } from '../../../online/src/player.ts';
import type { OnlinePage } from './page.ts';

export function onlineBook(page: Pick<OnlinePage, 'account' | 'client'>): OnlineBook {
  return {
    async get<T>(path: string) {
      const answer = await page.client.boards(path);
      return answer.status === 200 ? (answer.body as T) : null;
    },
    me: () => playerOf(page.account.id),
    name: () => page.account.name,
    async rename(name: string) {
      const answer = await page.client.setName(name);
      if (answer.status === 200 && answer.body.account) page.account = answer.body.account;
    },
  };
}
