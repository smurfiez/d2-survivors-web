// An account's public id on the online boards (HOR-7091): what a board row, a player's page and the find box show,
// never the account's own id (which signs nothing, but stays the server's). The game works out its own to find its
// rows (leaderboardScreen.ts), so it's here, beside the save's hash, with no Cloudflare type in it.
import { textHash } from './saveHash.ts';

/** The account's public id: 16 hex characters of a hash of its id. */
export async function playerOf(account: string): Promise<string> {
  return (await textHash(`d2s-online-player:${account}`)).slice(0, 16);
}
