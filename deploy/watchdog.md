# The power-on watchdog (HOR-9386)

A small service that turns a dead server box back on. In December 2026 the original project's box, a Hetzner AX42, lost power at night and stayed off for almost six hours, until somebody pressed the button in Hetzner Robot. The watchdog runs on the VPS, which shares no power or hardware with the box, and presses that button by itself after a few minutes.

**It works only with a Hetzner dedicated server,** because it uses the Hetzner Robot webservice. It only matters while you run a public online server. **Uninstall it before you retire the box,** or it turns the box back on.

<!-- covers:
  server/ax42Watchdog.ts
  deploy/d2s-ax42-watchdog.service
  deploy/watchdog.sh
-->

## How it works

`server/ax42Watchdog.ts` runs on the VPS as `d2s-ax42-watchdog.service`:

- **Every 30 s it makes three checks from outside:** `https://api.d2survivors.example/health`, `https://replay.d2survivors.example/health`, and a connection to the box's ssh port (`WATCHDOG_TARGET_IP`). Each gives up after 10 s.
- **Up means any one answers. Down means all three fail for 5 minutes in a row.** The ssh port stays open through every update, so an update alone can't set it off.
- **It doesn't judge while the VPS itself is cut off.** It also connects to 1.1.1.1, 8.8.8.8 and 9.9.9.9. If none answers, the problem is on the VPS's side, and it waits.
- **When the box is down, it calls Robot** (`https://robot-ws.your-server.de`):
  1. `GET /server` finds the server by its address. It never guesses.
  2. `GET /reset/<n>` reads its `operating_status` and the kinds of reset it offers.
  3. `POST /reset/<n>` with `type=power` presses the power button. If Robot says the box is `running`, the button would shut it down, so it sends `type=hw`, a hardware reset. It also sends `hw` if there is no button.
  4. Still down 6 minutes later: `type=hw`. If the first call was already `hw` and Robot no longer says `running`, it presses the button instead.
  5. Still down 6 minutes after that: it stops and says so. Look in Robot yourself.
- **At most 2 calls in 2 hours.** The count is in `/var/lib/d2s-watchdog/state.json`, saved before each call, so a restart doesn't reset it. A failed call counts.
- **It never acts during a planned update.** While the box answers, it reads online's notice (`GET /v1/notice`). From 15 minutes before the update's time until 30 minutes past the time players were told online is back, it calls nothing (2 h 30 min past its start if no time was given).
- **The pause file** (`/var/lib/d2s-watchdog/pause`) stops the calls until the time written in it, or for 24 hours if it holds none. Checks and messages go on.
- **It tells a private Discord channel** (`D2_WATCHDOG_WEBHOOK`): down, each call and Robot's answer, giving up, and back up. Without that webhook it only logs. It never posts to the players' channel, and it hides addresses, credentials and the webhook in everything it writes.

The decision is one function with no network (`decide`), tested in `tests/ax42Watchdog.test.ts`.

## Setting it up

From your computer. The script reaches only the VPS (`D2_DEPLOY_HOST`).

1. **A Robot webservice user.** In Robot: Settings, Web service and app settings. Add it to `.env.deploy` in single quotes. A password with a single quote in it can't be used:
   ```
   HETZNER_ROBOT_USER='#ws+...'
   HETZNER_ROBOT_PASS='...'
   ```
   Three failed logins block the caller for 10 minutes.
2. **Optional: a private channel.** Make a webhook in it and add it as `D2_WATCHDOG_WEBHOOK='...'`.
3. **Check, with nothing started:** `deploy/watchdog.sh check`. It puts the code, the unit and the env file (`/etc/d2s-ax42-watchdog.env`, root, mode 600) on the VPS. Then it makes Robot's read-only calls and one round of real checks as a dry run.
4. **Optional:** `deploy/watchdog.sh simulate` walks through an outage and only logs what it would do. Ctrl-C ends it. `deploy/watchdog.sh test-alert` posts one test line.
5. **Install:** `deploy/watchdog.sh install` checks again, then starts the service.

The VPS needs Node 20 or later at `/usr/bin/node`. The script bundles the TypeScript into `/opt/d2s-watchdog/ax42Watchdog.mjs`.

## Running it

- `deploy/watchdog.sh status`: the service, the pause, its state and its last 20 lines.
- `deploy/watchdog.sh pause [hours]` (24 by default) and `resume`. Pause it before planned work that keeps the box away for more than 5 minutes outside an update: a reinstall, a rescue boot, a disk swap.
- After a change to the code, `deploy/watchdog.sh install` again. The state file stays.
- `deploy/watchdog.sh uninstall` stops the service and removes its unit and env file.

## What it can't do

- It sees the box only from the network. A box that answers on ssh and serves nothing counts as up. The server's own alerts cover that ([online.md](online.md#alerts)).
- If the VPS is down at the same time, nothing watches.
- After a boot the server is slow for a few minutes ([After a reboot](selfhost.md#after-a-reboot)).
