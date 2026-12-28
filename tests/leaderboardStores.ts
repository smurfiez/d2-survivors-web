// The store the old leaderboard service's handler runs on in the tests (HOR-4117): the index in memory
// (server/leaderboardStore.ts MemoryStore). Its database (SqlStore) went with the service, retired on 19 Dec 2026. A
// suite runs on each kind in STORES (`describe.each(STORES)`), its tests making their store with `fresh()`.
import { MemoryStore, type RunStore } from '../server/leaderboardStore.ts';

export const STORES: [string, () => RunStore][] = [['the index', () => new MemoryStore()]];

let make: () => RunStore = STORES[0][1];

/** A new store of the kind the suite runs on now. */
export const fresh = () => make();

/** The kind the suite runs on now (each describe.each's beforeEach). */
export function storeKind(kind: () => RunStore) {
  make = kind;
}
