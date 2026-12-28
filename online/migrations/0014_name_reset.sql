-- A name a moderator reset, and the moderation log's two years (HOR-7092, the owner's privacy and legal answers of
-- 9 Nov). Safe under the Worker before it: it reads accounts by name and with SELECT *, and never this column.

-- When a moderator last reset the account's name to a generic one (moderation.ts resetName), null otherwise. The game
-- asks the player for a name while it's set, saying why; picking one (POST /v1/me/name) clears it.
ALTER TABLE accounts ADD COLUMN name_reset INTEGER;

-- The hourly cron deletes the log's lines older than two years (moderation.ts sweepModeration), by their time.
CREATE INDEX moderation_at ON moderation (at);
