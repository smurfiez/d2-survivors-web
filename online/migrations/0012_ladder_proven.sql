-- Hardcore's ladder shows proven levels only (HOR-7484, the owner, 9 Nov): a hero's level and experience are her latest
-- proven run's, and `checking` is 1 while a newer run of hers stood elsewhere, shown "being checked" (boardRows.ts
-- publishHero). Safe under the Worker before it: a column with a default changes no answer it gives.
ALTER TABLE board_heroes ADD COLUMN checking INTEGER NOT NULL DEFAULT 0;
