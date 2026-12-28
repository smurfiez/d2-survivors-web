-- Hardcore's ladder lists every online Hardcore hero (HOR-7091, the owner, 8 Nov), as the old one does, not only those
-- who cleared a tier: a hero with no clear has no run to open, so `run` may be null. SQLite can't loosen a column's
-- NOT NULL, so the table is made again and its rows copied. Safe under the Worker before it: it writes `run` always.
CREATE TABLE board_heroes_new (
  account TEXT NOT NULL,
  player TEXT NOT NULL,
  mode TEXT NOT NULL,
  class TEXT NOT NULL,
  life INTEGER NOT NULL,
  level INTEGER NOT NULL,             -- her level and experience as the server's save holds them
  xp INTEGER NOT NULL,
  deep INTEGER NOT NULL,              -- her deepest tier cleared, 0 with none
  run TEXT,                           -- her latest clear shown on the boards, null with none
  dead TEXT,                          -- where she fell, as JSON (life.ts LifeDeath), null while she lives
  hidden INTEGER NOT NULL DEFAULT 0,  -- unused since: a hidden or banned account hides its heroes (boards.ts)
  updated INTEGER NOT NULL,
  PRIMARY KEY (account, mode, class, life)
);
INSERT INTO board_heroes_new SELECT account, player, mode, class, life, level, xp, deep, run, dead, hidden, updated FROM board_heroes;
DROP TABLE board_heroes;
ALTER TABLE board_heroes_new RENAME TO board_heroes;
