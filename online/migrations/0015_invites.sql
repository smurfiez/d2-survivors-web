-- Invite codes for online beta play (HOR-7814, the owner's decision of 12 Nov): with INVITES = "on" (staging's alone),
-- an account plays online once it's admitted, by a single-use code the owner made and gave it, or by being here before
-- the gate. Safe under the Worker before it: it reads accounts with SELECT * and never this column, and never this table.

-- When the account was admitted to online play (epoch ms), null while it waits for a code. Every account that exists now
-- is admitted, from its creation. A new account is admitted at once where the gate is off (live), so turning it on
-- later shuts out no one who already plays.
ALTER TABLE accounts ADD COLUMN admitted INTEGER;
UPDATE accounts SET admitted = created;

-- The codes (invites.ts): `n` their number, the one the moderation log names (never the code); `hash` the code's HMAC,
-- which a redeem looks up; `code` itself, for the owner's own list (tools/online-mod.ts invites) alone; who made it, why
-- and when; the account that used it and when; and when it was revoked, which takes that account's admission back.
CREATE TABLE invites (
  n INTEGER PRIMARY KEY AUTOINCREMENT,
  hash TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL,
  made INTEGER NOT NULL,
  made_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  used_by TEXT,
  used_at INTEGER,
  revoked INTEGER
);
CREATE INDEX invites_used_by ON invites (used_by);
