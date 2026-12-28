// Whose Magic Find and class a drop rolls with (HOR-4503): the hero's kills hers, her mercenary's his and hers.
import { COW_TIER_MAGIC_FIND, COW_TIER_SOJ } from './config.ts';
import { cowTier } from './cowTier.ts';
import type { World } from './types.ts';

/**
 * The Magic Find and class a drop rolls with (`magicFind`, every roll's: a drop's, the Codex's, the essences'), and the
 * Magic Find its item rolls with (`itemFind`): whoever acts now (world.player), the hero or her mercenary as he kills
 * (merc.ts actAs, a missile of his). His kill's adds her Magic Find to his, as D2 1.14d adds a minion's owner's
 * (D2MOO Items.cpp, AIGENERAL_GetMinionOwner's STAT_ITEM_MAGICBONUS); hers is hers alone (HOR-2819). The class its bases
 * and uniques favour is always hers: his was his kind's, so a Rogue's kills leaned to the Amazon's (HOR-4503). A level 99
 * hero's Experience Shrine adds its Magic Find to every roll while it lasts (World.shrineMagicFind, HOR-7050). A Terror
 * Cow tier adds COW_TIER_MAGIC_FIND to its items' rolls alone, his kills' too (the owner, 8 Nov: "+% MF" on its drops),
 * never to the essences' or the Codex's chance; and its uniques are The Stone of Jordan COW_TIER_SOJ times as often
 * (`sojBoost`, items.ts DropOptions.sojBoost; HOR-8322, the owner, 19 Nov: "add also extra SOJ chance"). 1 elsewhere.
 */
export function dropFind(world: World) {
  const { player } = world;
  const hero = player.owner ?? player;
  const magicFind = player.magicFind + (player.owner ? hero.magicFind : 0) + (world.shrineMagicFind ?? 0);
  const cows = cowTier(world);
  return { magicFind, itemFind: magicFind + (cows ? COW_TIER_MAGIC_FIND : 0), sojBoost: cows ? COW_TIER_SOJ : 1, cls: hero.cls };
}
