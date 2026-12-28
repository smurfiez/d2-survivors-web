-- The online server's directory (HOR-7087): accounts, their sessions, the codes waiting by email, and the limits'
-- counters. No email or network address is stored: each is an HMAC under the ADDRESS_KEY secret.

-- An account: what the design keeps (docs/design/2026-11-06-online-heroes.md, section 2), nothing more.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,                -- 'a' and 22 random base64url characters
  address TEXT UNIQUE,                -- the email address's HMAC, for lookup; null for an account without one
  name TEXT,                          -- the display name the player picked (D2's name rule), null until then
  created INTEGER NOT NULL,           -- ms since the epoch
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'hidden', 'banned'))
);

-- A signed-in session: the SHA-256 of its token, never the token.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions (account);
CREATE INDEX sessions_expires ON sessions (expires);

-- The one code waiting for an address: its HMAC, when it stops working and the wrong tries on it.
CREATE TABLE codes (
  address TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0
);

-- Fixed-window counters for the limits: a key ('send:a:<hash>', 'send:n:<hash>', ...) and its window's start.
CREATE TABLE limits (
  key TEXT NOT NULL,
  window INTEGER NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (key, window)
);
