# Run a server

First on your own machine, in ten minutes and for nothing. Then for real.

<!-- covers:
  online/wrangler.toml
  online/tables.ts
  online/smoke.ts
  src/game/online/config.ts
-->

> **Online play's closing dates are in the code.** The first operator's server closed on 31 December 2026, and `src/game/online/closing.ts` says so: `CLOSING_DAY`, `CLOSED_FROM` and `COPIES_OVER`. From 1 January 2027 PLAY ONLINE drops to second place in the menu, and on 1 February 2027 it disappears, in your builds too. Move all three into the future before you try online play, and before you release: change only their years, 2026 to 2098 and 2027 to 2099. To play on your own machine, that's all. Before you release, change the texts too: those that name the days are [listed in the shut-down guide](../runbooks/shut-down.md#1-the-dates-in-a-release).

## On your machine

You need [the game running](run-the-game.md), with Diablo II extracted.

**1. Its keys.** Make `online/.dev.vars`, which git ignores. This writes three random keys and Cloudflare's public test secret for the bot check:

```bash
{ for k in SESSION_KEY ADDRESS_KEY ADMIN_KEY; do echo "$k=$(openssl rand -hex 32)"; done; echo "TURNSTILE_SECRET=1x0000000000000000000000000000000AA"; } > online/.dev.vars
```

**2. Its database and item tables:**

```bash
cd online && npx wrangler d1 migrations apply d2s-online-dev --local && node tables.ts dev
```

`tables.ts` reads `public/d2/`. For another folder, set `D2S_SERVER_D2`.

**3. Start it,** from `online/`:

```bash
npx wrangler dev --port 8787
```

`http://127.0.0.1:8787/health` should answer with `"ok":true` and `"environment":"dev"`.

**4. Point the game at it,** in another terminal at the top of the checkout:

```bash
VITE_ONLINE_API=http://127.0.0.1:8787 npm run dev
```

Open it at `http://localhost:5173`. The server refuses any other address, such as `127.0.0.1` or port 5174, unless you add it to `ALLOWED_ORIGINS` in `online/wrangler.toml`. Choose PLAY ONLINE and sign in with any email address. No email is sent: the code is printed in the server's terminal.

**5. Test it.** The smoke test plays every call a player's game makes. Start the server with its output in a file (`npx wrangler dev --port 8787 > /tmp/online.log 2>&1`), then:

```bash
node online/smoke.ts --base http://127.0.0.1:8787 --dev-log /tmp/online.log
```

On 28 December 2026 this passed 61 steps from this repository and failed two, Google and Discord sign-in, because no keys for them were set. So it ends with SMOKE FAILED until you add [their keys](../setup/README.md#4-the-online-servers-keys) to `online/.dev.vars`.

**What's missing here:** replays. A run is accepted and its loot kept, but nothing proves it, so no place ever counts. [The replay service](../reference/replay.md#the-replay-service) says how to run one beside it.

To start over, stop the server and delete `online/.wrangler/`.

## For other people

**When you open a server anyone can join,** [let framara know](../../AUTHOR.md). You don't need permission, and one for people you know needs no message.

Know what you're taking on:

- **Money.** A strong dedicated server, a small VPS, a domain. Email and storage were free at this project's size.
- **Work.** Every update shuts online play for some minutes, and every refused run needs a person to look at it ([Moderation](../runbooks/moderation.md)).
- **Law.** You hold people's data, so the privacy page has to be true for you. You're also the one a rights holder writes to.

Then, in order:

1. [Every value you have to supply](../setup/README.md), sections 1 to 5.
2. [The VPS](../../deploy/README.md): the website and the app's update feed.
3. [Set up a server](../runbooks/set-up-a-server.md): the online server and the replays, from an empty machine.
4. [Back up and restore](../runbooks/back-up-and-restore.md), and try a restore before you need one.
5. [Make a release](make-a-release.md) whose game asks your server.
6. [The runbooks](../runbooks/README.md), from then on.

**Accounts and saves from the first server don't come with this repository.** They're players' personal data. Everyone starts from nothing on yours.
