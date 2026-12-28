-- Tyrael's wings and the golden glow carried over from a device's offline saves (HOR-7088; the design, section 10):
-- once an account, and each save by one account only. Safe under the Worker before it: it reads neither.

-- When the account had its claim granted; null until then.
ALTER TABLE accounts ADD COLUMN claimed INTEGER;

-- Each offline save claimed: its identity's hash (claims.ts saveIdentity: its birth and its heroes' ids, never the
-- save), the account that claimed it, its mode and when.
CREATE TABLE claims (
  save TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  claimed INTEGER NOT NULL
);
CREATE INDEX claims_account ON claims (account);
