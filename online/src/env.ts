// The online server's bindings, variables and secrets (online/wrangler.toml, HOR-7087).

import type { AlertEnv } from './alerts.ts';
import type { S3Env } from './s3Bucket.ts';
import type { ShardEnv } from './shards.ts';

/**
 * Beside these, the alerts' (alerts.ts, HOR-7538): ALERT_TO, where they go ('log' unset), and ALERT_BLOCKED_TO, where
 * those that mean players are blocked go (ALERT_TO's unset; HOR-7874); the secrets ALERT_WEBHOOK and ALERT_EMAIL for
 * the others; and each dial's var (ALERT_ERROR_SHARE...), its default where unset.
 */
export interface Env extends Omit<AlertEnv, 'DB' | 'ENVIRONMENT' | 'EMAIL'>, S3Env, ShardEnv {
  /** The directory: accounts, identities, sessions, codes, sign-ins under way and the limits' counters (migrations/). */
  DB: D1Database;
  /** One object per account and mode (account.ts). */
  ACCOUNTS: DurableObjectNamespace;
  /** The cap on players online at once and its queue (gate.ts, HOR-7092): one object. Unset, no cap. */
  GATE?: DurableObjectNamespace;
  /** Cloudflare Email Service, sending from sign-in@d2survivors.example only. */
  EMAIL: SendEmail;
  /**
   * D2's item tables for the save actions (tables.ts): staging's private R2 bucket. Unset on live until the owner
   * decides whether D2's tables may live on our server (the design, decision 1).
   */
  TABLES?: R2Bucket;
  /**
   * Runs' input logs until they're proven, and each build's simulation for the replay service (replays.ts,
   * replayer.ts, HOR-7090): staging's private R2 bucket.
   */
  RUNS?: R2Bucket;
  /** The replays waiting (replays.ts queue, replayer.ts consume). */
  REPLAYS?: Queue<unknown>;
  /** The replay service on Cloudflare Containers (replayer.ts Replayer), where REPLAY_PLACE is 'containers'. */
  REPLAYER?: DurableObjectNamespace;
  /**
   * Where replays run (the design's decision 3): 'containers' (Cloudflare Containers), 'url' (the replay service at
   * REPLAY_URL, the VPS or any Docker host), 'off' (queued, none played: live until it's decided), or places in the
   * order they're tried: 'url,containers', the VPS first and Containers its overflow (HOR-7092, replayer.ts play);
   * 'url,pc,containers', the owner's PC between them while it's on (HOR-8299: 'pc', the service at REPLAY_URL_PC).
   */
  REPLAY_PLACE?: string;
  REPLAY_URL?: string;
  /** The owner's PC's replay service, through its Cloudflare Tunnel (HOR-8299, deploy/pc-replay/), where REPLAY_PLACE has 'pc'. */
  REPLAY_URL_PC?: string;
  /** The container objects Containers' jobs are spread over, at random (1 unset): at most its max_instances. */
  REPLAY_CONTAINERS?: string;
  /** For a test or the staging check: 'all' or 'none' runs in the random sample, or its rate; unset, by trust. */
  REPLAY_SAMPLE?: string;
  /**
   * The replays' dials (replayCost.ts DIALS), each the default where unset, and the owner's number by the admin call
   * (`replays`) winning over it, with no deploy: the random sample's share for a trusted account, a new one and a
   * flagged one; a new placing hero's sample of her other acts; and Cloudflare Containers' seconds a day, past which
   * jobs wait for the VPS (130,000, about $5 a day); a new placing hero's runs replayed before her first placing run
   * ranks (HOR-7467); and the silent Hardcore ends and the days flagged that hide an account for a moderator (HOR-7465,
   * HOR-7468).
   */
  REPLAY_SAMPLE_LEAST?: string;
  REPLAY_SAMPLE_NEW?: string;
  REPLAY_SAMPLE_FLAGGED?: string;
  REPLAY_HERO_ACTS?: string;
  REPLAY_CONTAINER_SECONDS_A_DAY?: string;
  REPLAY_BACKLOG_RUNS?: string;
  REPLAY_CHAIN_RUNS?: string;
  /** The headline targeting's dials (HOR-8399): replayCost.ts DIALS `headline`, `audit-share`. */
  REPLAY_HEADLINE?: string;
  REPLAY_HEADLINE_PLACES?: string;
  REPLAY_AUDIT_SHARE?: string;
  REPLAY_PLAYER_REPLAYS?: string;
  REPLAY_PLAYER_AUDIT?: string;
  REPLAY_PLAYER_POOL?: string;
  REPLAY_PLAYER_AUDIT_ASYNC?: string;
  REPLAY_PLAYER_CANARY_MADE?: string;
  REPLAY_PLAYER_REPUTATION?: string;
  REPLAY_PLAYER_TOP_APPS?: string;
  REPLAY_TOP_AUDIT?: string;
  REPLAY_REFUSED_ESCALATE?: string;
  REPLAY_PLAYER_REFUSE?: string;
  REPLAY_PLAYER_REFUSE_AUDIT?: string;
  REPLAY_PLAYER_RETRIES?: string;
  REPLAY_PLAYER_TOP_PLACES?: string;
  /** Minutes a top 10 place's job waits for players before the box (HOR-9102; replayCost.ts DIALS `player-top-wait`). */
  REPLAY_PLAYER_TOP_WAIT?: string;
  /** A refused account's new places after ordinary players' (HOR-8977): 1 or unset on, 0 off (replayCost.ts DIALS `refused-later`). */
  REPLAY_REFUSED_LATER?: string;
  /** Crafted items taken back after their run's refusal (HOR-9100): 1 on, 0 or unset paused (replayCost.ts DIALS `craft-takes`). */
  REPLAY_CRAFT_TAKES?: string;
  /** Records kept against bases (HOR-9281): 2 on, 1 a dry run, 0 or unset off (replayCost.ts DIALS `pack-stored`). */
  REPLAY_PACK_STORED?: string;
  /** A proven run's verdict detail pruned 30 days on (HOR-9281): 2 applied, 1 a dry run, 0 or unset off (replayCost.ts DIALS `prune-verdicts`). */
  REPLAY_PRUNE_VERDICTS?: string;
  /** A proven run's item claims kept as id, run and act alone, 30 days on (HOR-9281): 2 applied, 1 a dry run, 0 or unset off (replayCost.ts DIALS `prune-claims`). */
  REPLAY_PRUNE_CLAIMS?: string;
  /** A board run's verdict detail pruned 30 days on (HOR-9281): 2 applied, 1 a dry run, 0 or unset off (replayCost.ts DIALS `prune-boards`). */
  REPLAY_PRUNE_BOARDS?: string;
  /** The Siege's board (HOR-8821): 1 on, 0 or unset off (replayCost.ts DIALS `siege-board`). */
  REPLAY_SIEGE_BOARD?: string;
  REPLAY_BACKGROUND?: string;
  /**
   * '0' writes each run's batch to the old tables as it comes (HOR-8536), and has every object write its run_log back
   * into them (runs.ts unpackLog): the owner's switch back, before a rollback. Anything else, unset included, keeps a
   * run's batches in its open run_log row, one row written a batch (runs.ts `Held`, account.ts heldLog).
   */
  HOLD_BATCHES?: string;
  REPLAY_REFUSED_ITEMS?: string;
  REPLAY_SILENT_ENDS?: string;
  REPLAY_FLAG_DAYS?: string;
  REPLAY_LADDER_PLACES?: string;

  /** 'dev' under wrangler dev, 'staging' (the beta's server) or 'live'. */
  ENVIRONMENT: string;
  /** The website origins allowed to call with the session cookie, comma-separated. */
  ALLOWED_ORIGINS: string;
  /**
   * HOR-9409's switches (costGuard.ts), each `off`, `count` (ORIGIN_EARLY unset) or `enforce` (FOREIGN_RUNS unset, HOR-9404): a call to /v1/ from a browser on
   * an origin not in ALLOWED_ORIGINS refused before any work (ORIGIN_EARLY); a new run from a client that says it's
   * another app's copy refused, and a copy's every play call (FOREIGN_RUNS, `copiesRefused`).
   */
  ORIGIN_EARLY?: string;
  FOREIGN_RUNS?: string;
  /** `off` serves a replay kit to any app that may replay, as before HOR-9409; unset or anything else, only to one with a lease of that build out (playerKits.ts kitAllowed). */
  REPLAY_KIT_LEASE?: string;
  /** The oldest game build served ('' for any); older ones are told to reload (426). */
  MIN_BUILD: string;
  /** '1' lets a build named "dev" call (wrangler dev and staging). */
  ALLOW_DEV_BUILD: string;
  /** Turnstile's site key, public: the website's widget asks /health for it. */
  TURNSTILE_SITE_KEY: string;
  /** The staging smoke's address, whose code is answered rather than sent, with the SMOKE_KEY only. */
  SMOKE_ADDRESS: string;

  /** Secret: signs session tokens. */
  SESSION_KEY: string;
  /** Secret: the HMAC key for email and network addresses, and for codes. Changing it orphans every email account. */
  ADDRESS_KEY: string;
  /** Secret: Turnstile's widget secret. */
  TURNSTILE_SECRET: string;
  /** Secret, staging only: the smoke script's key (smoke.ts). */
  SMOKE_KEY?: string;
  /** Secret: the replay service's key, where REPLAY_PLACE is 'url' (its calls carry it as a bearer token). */
  REPLAY_KEY?: string;
  /** Secret: the owner's PC's replay service's key, where REPLAY_PLACE has 'pc' (HOR-8299), its own, never the box's. */
  REPLAY_KEY_PC?: string;
  /** Secret: the moderator's key for /v1/admin/ (moderation.ts), which tools/online-mod.ts reads from .env.deploy. */
  ADMIN_KEY?: string;
  /**
   * Secrets: the owner's Google and Discord OAuth apps (HOR-7092, oauth.ts), the same on staging and live, from
   * .env.deploy by secrets.ts. Where a provider's pair is unset, its sign-in answers 404.
   */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  /**
   * Secret: the owner's Resend key, sending only (HOR-7610), from .env.deploy by secrets.ts. Where set, sign-in codes
   * go through Resend first (mail.ts), from RESEND_FROM, and Email Service (EMAIL) takes what Resend can't send; unset,
   * Email Service alone, as before. Its account's quota was 200 emails a day (10 Nov).
   */
  RESEND_API_KEY?: string;
  /** The address Resend sends from, on the domain verified there: sign-in@mail.d2survivors.example where unset. */
  RESEND_FROM?: string;
  /**
   * Secret: a Linear API key that can create issues (HOR-9453, standing.ts), the owner's, in live's env file. Where set,
   * a player's appeal is filed as a Linear issue as it's sent; unset, or where Linear fails, it waits in D1 for
   * `online-mod appeals --unfiled`.
   */
  LINEAR_API_KEY?: string;
  /**
   * The cap on players online at once (gate.ts): 5,000 where unset (the owner's decision 4). The owner's number by the
   * admin call (players-most) wins over it, at once and with no deploy.
   */
  PLAYERS_MOST?: string;
  /**
   * "on": online play wants a beta invite code of each new account (invites.ts, HOR-7814): read on staging alone, and
   * ignored where ENVIRONMENT is anything else (live, dev). Unset or anything else, every account plays.
   */
  INVITES?: string;
  /**
   * "on": sign-in hands out `s2` sessions, which the account's objects check with no D1 read per playing call (session.ts,
   * HOR-7592). Unset or anything else, `s1` sessions, read in D1 on every call, as before; an `s2` token from a time it
   * was on is read in D1 too. Off by default: the lead turns it on with a staging load test.
   */
  SESSIONS_IN_OBJECTS?: string;
  /**
   * "on": the stage's export call (accountExport.ts, HOR-7871) answers on live too. Unset or anything else, live refuses
   * it; staging and dev always answer (the testers' history, read-only, the admin key).
   */
  ACCOUNT_EXPORT?: string;
  /**
   * "on": the beta's COPY MY LIVE SAVE (HOR-8709, index.ts `/beta-copy`) takes a player's live save as their beta save.
   * Read where ENVIRONMENT is "staging" or "dev" alone (betaCopyEnv): live refuses the call whatever this says.
   */
  BETA_COPY?: string;
  /**
   * Live's server, which the beta's one sign-in (HOR-8709, liveSignIn.ts) asks whether it accepts a live session
   * (`GET /v1/me`): https://api.d2survivors.example where unset; a local stand-in under tools/replay/check.ts. Read only
   * where betaCopyEnv holds.
   */
  LIVE_API?: string;
  /** "off": the hourly cron skips sweepChecking (index.ts hourly; the box, HOR-8536). */
  SWEEP_CHECKING?: string;
  /** "on": the self-host move's dump and import (selfhostMove.ts, HOR-8536 spike). Unset everywhere but the move. */
  SELFHOST_MOVE?: string;
  /**
   * "1" on our box alone (online/selfhost.wrangler.toml): the admin put into its own bucket (moderation.ts selfhostPut),
   * and the replay queue's batch handled at once (replayer.ts consume: Miniflare delivers one batch at a time).
   */
  SELFHOST?: string;
  /** 'auto': the hourly cron applies the ban waves due (moderation.ts applyWaves); else only the owner's tool does. */
  BAN_WAVES?: string;
  /**
   * Cloudflare's rate limiter on the boards' reads (/v1/lb, boards.ts, HOR-7469), keyed by the caller's network
   * address's HMAC: its number is wrangler.toml's. Unset, no limit.
   */
  LB_LIMIT?: RateLimit;
  /**
   * Cloudflare's rate limiter on the door (/v1/place, index.ts, HOR-7484), keyed by the account: each call is the one
   * gate's, so a loop of them held up everyone's. Its number is wrangler.toml's. Unset, no limit.
   */
  PLACE_LIMIT?: RateLimit;
}

/**
 * Where the smoke key means anything: staging, the beta's server, where an update's own gates (the smoke, the honest
 * Terror clears, the modes gate) are played. Never live or dev. (The candidate, a private copy that had it too, was
 * retired on 19 Dec 2026, HOR-9552.)
 */
export const smokeEnv = (env: Pick<Env, 'ENVIRONMENT'>) => env.ENVIRONMENT === 'staging';

/** The two modes, each account's two objects. */
export const MODES = ['softcore', 'hardcore'] as const;
export type Mode = (typeof MODES)[number];

/**
 * Where the beta's COPY MY LIVE SAVE answers (HOR-8709): the beta server alone, staging (on Cloudflare or on the box, an
 * env file's ENVIRONMENT=staging) and a dev server, with BETA_COPY on. Never live: elsewhere the
 * call is answered as if there were no such call.
 */
export const betaCopyEnv = (env: Pick<Env, 'ENVIRONMENT' | 'BETA_COPY'>) => (env.ENVIRONMENT === 'staging' || env.ENVIRONMENT === 'dev') && env.BETA_COPY === 'on';
