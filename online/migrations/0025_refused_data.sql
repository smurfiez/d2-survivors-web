-- The game data hashes a run start was refused for (no_simulation), counted (21 Nov launch: players whose re-extraction
-- left half-old data were refused with no way to see which data they sent once `wrangler tail` timed out).
CREATE TABLE refused_data (
  data TEXT NOT NULL,
  build TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  first INTEGER NOT NULL,
  last INTEGER NOT NULL,
  PRIMARY KEY (data, build)
);
