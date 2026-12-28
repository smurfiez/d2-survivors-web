-- Hardcore's ladder read by level and experience (HOR-7484, boards.ts ladder): with its primary key alone, every read
-- scanned and sorted every Hardcore hero. Safe under the Worker before it: an index changes no answer.
CREATE INDEX board_heroes_ladder ON board_heroes (mode, level DESC, xp DESC);
