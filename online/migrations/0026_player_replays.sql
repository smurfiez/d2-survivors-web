-- Players' desktop apps replaying other players' runs (HOR-8447, src/playerReplays.ts), behind the `player-replays`
-- dial (0, off, by default). Safe under the Worker before it: it names the columns it writes and reads none of these.

-- The run's build, game data hash and ticks a job waiting replays (replays.ts send): an app is leased only jobs of its
-- own build and data. Null for a Hardcore tail, and for a job sent before this column till its object sends it again.
ALTER TABLE replay_waiting ADD COLUMN build TEXT;
ALTER TABLE replay_waiting ADD COLUMN data TEXT;
ALTER TABLE replay_waiting ADD COLUMN ticks INTEGER;
-- The run's kind ('terror', 'run', 'continue'...): players take Terror's first (the owner, 22 Nov: Terror matters more
-- than Normal-to-Hell leveling).
ALTER TABLE replay_waiting ADD COLUMN kind TEXT;
-- The lease reads the highest priority first, the oldest first among equals (HOR-8447's review: 4,801 rows a lease on
-- a 24,000-job queue without the order in the index, 20 with it).
CREATE INDEX replay_waiting_game ON replay_waiting (build, data, priority DESC, asked);
CREATE INDEX replay_waiting_kind ON replay_waiting (build, data, kind, priority DESC, asked);

-- Each job handed to players: two apps of two accounts replay it, and each reports the world's checksum at `hidden`, a
-- run's tick no batch sent a checksum for, and at each batch the job holds back (`blinds`, JSON [[tick, the checksum the
-- run sent], ...]: the same for both leases). `ready`: when it may be leased a second time (a random wait). `second_for`:
-- the account drawn at random for its second lease from the pool of apps asking lately (player_askers), and `second_by`
-- till when it's kept for it. `state`: 'open' (leased, waiting for its two verdicts), 'proven' (both agreed, the account object
-- took it), 'audit' (both agreed, left for the box to check them: `audit` dial), 'audited' (the box agreed), 'box'
-- (anything else: the job waits for the box as it did; `why` says what).
CREATE TABLE player_jobs (
  job TEXT PRIMARY KEY,                -- the account object's job id (replays.ts queue)
  account TEXT NOT NULL,               -- whose run: never sent to a player
  created INTEGER NOT NULL,
  mode TEXT NOT NULL,
  build TEXT NOT NULL,
  data TEXT NOT NULL,
  hidden INTEGER NOT NULL,
  blinds TEXT NOT NULL,
  ready INTEGER NOT NULL,
  second_for TEXT,
  second_by INTEGER,
  state TEXT NOT NULL,
  why TEXT,
  at INTEGER NOT NULL,
  settled INTEGER
);
CREATE INDEX player_jobs_open ON player_jobs (state, build, data);
CREATE INDEX player_jobs_at ON player_jobs (at);

-- Each lease: one app's replay of one job. `net`: a hash of the app's network (its address's /24, or /48), so a job's two
-- leases go to two networks. `canary`: a refused run of an account hidden or banned, its verdict set against nothing but
-- that. `state`: 'out', 'back' (its verdict in), 'lapsed' (past `due`), 'dropped' (the app gave it up).
CREATE TABLE player_leases (
  lease TEXT PRIMARY KEY,              -- the id the app names it by: random, nothing of the job's
  job TEXT NOT NULL,
  player TEXT NOT NULL,                -- the leasing account
  canary INTEGER NOT NULL DEFAULT 0,
  net TEXT NOT NULL,
  leased INTEGER NOT NULL,
  due INTEGER NOT NULL,
  state TEXT NOT NULL,
  verdict TEXT,
  back INTEGER
);
CREATE INDEX player_leases_job ON player_leases (job);
CREATE INDEX player_leases_player ON player_leases (player, state, leased);
CREATE INDEX player_leases_due ON player_leases (state, due);

-- Each account whose app replays: its leases, its verdicts that agreed with the other app's and proved a job, its proven
-- verdicts that missed a checksum the run sent (`apart`), its agreements the box's audit refused at a checksum
-- (`audit_apart`), and `stopped` once it called a canary proven, missed checksums APART_MOST times, or had
-- AUDIT_APART_MOST agreements refused (no more jobs; a moderator's row in `moderation` each time).
CREATE TABLE player_replayers (
  account TEXT PRIMARY KEY,
  leases INTEGER NOT NULL DEFAULT 0,
  agreed INTEGER NOT NULL DEFAULT 0,
  apart INTEGER NOT NULL DEFAULT 0,
  audit_apart INTEGER NOT NULL DEFAULT 0,
  stopped INTEGER,
  why TEXT
);

-- Refused runs' jobs (replays.ts followVerdict), refused at a checksum (a parting, never a claim no app can see): a
-- canary once its account is hidden or banned (the lease reads `accounts.state` as it picks one), on its build and data.
-- Each canary is handed out as a real job is: to two apps at most, the second after its wait and on another network, both
-- asked the same ticks (`hidden`, `blinds`, picked as it's first leased; `leases` so far, `ready` for the second).
CREATE TABLE replay_canaries (
  job TEXT PRIMARY KEY,
  account TEXT NOT NULL,
  created INTEGER NOT NULL,
  mode TEXT NOT NULL,
  build TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL,
  hidden INTEGER,
  blinds TEXT,
  leases INTEGER NOT NULL DEFAULT 0,
  ready INTEGER
);
CREATE INDEX replay_canaries_game ON replay_canaries (build, data);

-- The apps asking for leases lately, one row an account (HOR-8447's re-audit): a job's second lease goes to one drawn at
-- random from those on its build and data, on other networks than its first, and only where PLAYER_POOL or more are.
CREATE TABLE player_askers (
  account TEXT PRIMARY KEY,
  net TEXT NOT NULL,
  build TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX player_askers_game ON player_askers (build, data, at);
