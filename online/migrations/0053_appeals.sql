-- The players' appeals of their standing (HOR-9453, standing.ts): one a week an account, from a hidden or junk-loot
-- account alone. `text` is what the player wrote; `facts` the Markdown the server put together as it was sent (the
-- standing, the replays' tallies, the account's latest moderation lines), so an appeal reads whole later even where the
-- log has moved on. `issue` the Linear issue it was filed as (HOR-…), and `filed` when; NULL where the server had no
-- LINEAR_API_KEY or Linear failed (`online-mod appeals --unfiled` lists those). Safe under the Worker before it: nothing
-- reads or writes it but the new calls. Deleted with its account (accounts.ts deleteAccount).
CREATE TABLE appeals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account TEXT NOT NULL,
  at INTEGER NOT NULL,
  hidden INTEGER NOT NULL,
  junk INTEGER NOT NULL,
  text TEXT NOT NULL,
  facts TEXT NOT NULL,
  issue TEXT,
  filed INTEGER
);
CREATE INDEX appeals_account ON appeals (account, at);
CREATE INDEX appeals_unfiled ON appeals (id) WHERE issue IS NULL;
