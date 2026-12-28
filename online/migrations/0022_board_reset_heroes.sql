-- A board reset undone (deploy/rollback-update.sh, the owner's 17 Nov: the rollback puts back what the update changed):
-- each Hardcore hero a reset moved, as she was before it, so its undo gives her deepest tier and latest clear back
-- (src/boardReset.ts undoReset). Safe under the Worker before it: it reads and writes no new table.
CREATE TABLE board_heroes_reset (
  account TEXT NOT NULL,
  mode TEXT NOT NULL,
  class TEXT NOT NULL,
  life INTEGER NOT NULL,
  deep INTEGER NOT NULL,
  run TEXT,
  reset_at INTEGER NOT NULL,
  PRIMARY KEY (account, mode, class, life, reset_at)
);
CREATE INDEX board_runs_reset_at ON board_runs_reset (reset_at);
