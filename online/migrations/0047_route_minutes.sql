-- The API's calls by route class and outcome each minute (HOR-9409, costGuard.ts; opsCheck.ts countRoute and
-- flushAnswers): how many, the bytes of their answers where known, and how many of them knew it (`sized`: a JSON
-- answer often says no length, and an unknown size is never a zero). What a switch at `count` would have refused is
-- counted here too (`would-origin`, `would-foreign`), so the owner sees what refusing would save before anything is
-- refused. Nothing of who called: no account, address, User-Agent, build or token. Kept 30 days (the alert check's
-- prune). Safe under the Worker before it: it names no such table.
CREATE TABLE IF NOT EXISTS route_minutes (
  minute INTEGER NOT NULL,
  class TEXT NOT NULL,
  outcome TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  sized INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (minute, class, outcome)
);
