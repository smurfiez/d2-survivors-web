-- Google and Discord sign-in (HOR-7092, online/src/oauth.ts): each provider's user an account signs in with, the
-- sign-ins under way in a browser, and the one-time codes that hand a finished sign-in back to the game. Safe under
-- the Worker before it: only new tables.

-- A provider's user and the account it signs in to: the provider's own subject id, nothing else of it.
CREATE TABLE identities (
  provider TEXT NOT NULL CHECK (provider IN ('google', 'discord')),
  subject TEXT NOT NULL,              -- Google's `sub`, Discord's user id
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_account ON identities (account);

-- A sign-in started at /auth/<provider>/start, until its callback or its 10 minutes: the SHA-256 of its `state`, the
-- browser that started it (the SHA-256 of its cookie's value), its PKCE verifier and Google's nonce for the provider,
-- where the game waits for it, and the SHA-256 of the game's own verifier (the handoff below).
CREATE TABLE oauth_starts (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  browser TEXT NOT NULL,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  target TEXT NOT NULL,               -- 'web:<page URL>' or 'desktop:<port>'
  app TEXT NOT NULL,
  expires INTEGER NOT NULL
);

-- A finished sign-in waiting for the game to take it, for 2 minutes and once: the SHA-256 of its code, the account,
-- whether the sign-in made it, and the SHA-256 of the verifier the game must show.
CREATE TABLE oauth_handoffs (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  created INTEGER NOT NULL,
  app TEXT NOT NULL,
  expires INTEGER NOT NULL
);
