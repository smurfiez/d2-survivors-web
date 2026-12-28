-- Unique names and the owner's notices (HOR-7092; the online screens' decisions 11 and 3, 8 Nov). Safe under the Worker
-- before it: it reads and writes neither table.

-- Each display name taken, by its key (the name in lowercase: "Dana" and "DANA" are one), and the account holding it:
-- one name an account. names.ts claims a key in one statement, so two players picking one name at once can't both have
-- it. The accounts named before this are read in as they were made, the first of a name keeping it; a later account
-- sharing it keeps its name too (staging's), and holds no key until it picks another.
CREATE TABLE names (
  key TEXT PRIMARY KEY,
  account TEXT NOT NULL UNIQUE REFERENCES accounts (id) ON DELETE CASCADE
);
INSERT OR IGNORE INTO names (key, account) SELECT lower(name), id FROM accounts WHERE name IS NOT NULL ORDER BY created;

-- The owner's switches and words for players, set by the admin call with no deploy (moderation.ts, shut.ts): online
-- play shut ('shut'), and the line a shut server says ('shut.line', { en, ko } as JSON). Logged in `moderation`.
CREATE TABLE notices (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  at INTEGER NOT NULL
);
