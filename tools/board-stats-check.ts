// The boards' running counts (migration 0049_board_stats.sql) held to a full recount, on a copy of D1: the daily
// backup, or a copy taken in a hold. Never on live's own file: the recount reads every row anyone sees.
//
//   node tools/board-stats-check.ts <a copy of D1's .sqlite>
//
// Prints each kept table and whether it equals its recount; exits 1 on any drift, with the first row that differs.
import { DatabaseSync } from 'node:sqlite';
import { BOARD_STATS_RECOUNT, boardStatsDrift } from '../online/src/boardStats.ts';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/board-stats-check.ts <a copy of D1 .sqlite>');
  process.exit(2);
}
const db = new DatabaseSync(file, { readOnly: true });
const started = performance.now();
const drift = boardStatsDrift((sql) => db.prepare(sql).all() as Record<string, unknown>[]);
for (const table of Object.keys(BOARD_STATS_RECOUNT)) {
  const d = drift.find((x) => x.table === table);
  console.log(d ? `DRIFT ${table}: ${d.kept} kept rows, ${d.recount} recounted; first apart: kept ${d.first.kept ?? '(none)'}, recount ${d.first.recount ?? '(none)'}` : `ok    ${table}`);
}
console.log(`${drift.length ? 'counts drifted' : 'every count matches a full recount'} (${((performance.now() - started) / 1000).toFixed(1)} s)`);
process.exit(drift.length ? 1 : 0);
