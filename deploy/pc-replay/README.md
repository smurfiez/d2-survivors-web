# Replays on a second computer (HOR-8299)

A spare Windows PC can play some of the online runs' replays, at no cost, whenever the server box is busy. It runs the box's own replay image (`tools/replay/Dockerfile`) under Docker Desktop, with a cap so the PC stays smooth. The online server reaches it through a Cloudflare Tunnel at `https://replay-pc.d2survivors.example`. No port opens on the PC or the router.

This is optional, and only useful while you run a public online server with more replays than its box can play.

The PC may be off, asleep or paused at any time. The server waits 3 s for it, then gives the job to the box. A job lost in the middle is played again elsewhere within about 10 minutes, and judged once. How the server picks a place: [deploy/online.md](../online.md#replays-on-the-owners-pc).

## The files

- `docker-compose.yml`: the service, built from this checkout, `restart: unless-stopped`, on `127.0.0.1:8793` alone.
- `.env.example`: its settings, copied to `.env` (git-ignored): the key, the slots, the CPUs and the memory.
- `cloudflared.example.yml`: the tunnel's settings, for a tunnel run from a config file.

## Setting it up

1. **Docker Desktop** for Windows (free for personal use), with the WSL 2 engine. In its Settings, General: **Start Docker Desktop when you sign in**. In Resources (or `%USERPROFILE%\.wslconfig`), leave Docker at least the memory `.env` gives the service plus 2 GB.
2. **A checkout of this repo** on the PC, on the commit the server runs.
3. **The key.** Make a random key for the PC alone. In `deploy\pc-replay`, copy `.env.example` to `.env` and put it after `REPLAY_KEY=`. The same key goes in the server's env file as `REPLAY_KEY_PC` (step 7). The numbers:

   | Setting | Default | Why |
   |---|---|---|
   | `REPLAY_CPUS` | 8 | half of a 16-thread PC |
   | `REPLAY_WORKERS` | 4 | replays at once |
   | `REPLAY_QUEUE` | 2 | jobs that wait for a slot; past them the server is told `full` and goes on |
   | `REPLAY_MEMORY` | 12g | 3 GB a slot (a replay's process holds 0.55-1.2 GB) |

   Raise them once the PC has run smooth for a few days.
4. **The tunnel** (`cloudflared`, free). The simplest is a tunnel the dashboard manages: Cloudflare dashboard, Zero Trust, Networks, Tunnels, **Create a tunnel**, Cloudflared, name it `d2s-replay-pc`. It shows a Windows install command with a token: install `cloudflared` as it says and run that command in an administrator PowerShell (it installs the Windows service, which starts with Windows). Then its **Public hostname**: subdomain `replay-pc`, domain `d2survivors.example`, service `HTTP`, URL `127.0.0.1:8793`. Cloudflare makes the DNS record itself. The token is a secret: never in the repo or a chat.

   Or a tunnel run from a file: `cloudflared tunnel login`, `cloudflared tunnel create d2s-replay-pc`, `cloudflared tunnel route dns d2s-replay-pc replay-pc.d2survivors.example`, then `cloudflared.example.yml` copied as `config.yml` into `C:\Windows\System32\config\systemprofile\.cloudflared\` with the tunnel's id and credentials file filled in (the credentials file copied there too), and `cloudflared service install`.
5. **Start it**, in `deploy\pc-replay`:
   ```powershell
   docker compose up -d --build
   ```
   The first build takes a few minutes. After that, Docker Desktop starts it with Windows.
6. **Check it** ([below](#checking-it)), and compare its verdicts with the box's ([The check before it counts](#the-check-before-it-counts)).
7. **Turn it on** in the server's env file on the box (`/etc/d2s-online.env`): `REPLAY_PLACE=url,pc`, `REPLAY_URL_PC=https://replay-pc.d2survivors.example` and `REPLAY_KEY_PC=<the key>`. Then `systemctl restart d2s-online`, or wait for the next update.

## Pausing it

- **To play a game or need the whole PC:** `docker compose stop` in `deploy\pc-replay` (or Stop in Docker Desktop's Containers list). The server sends everything to the box. `docker compose start` brings it back. It stays stopped across restarts until you start it.
- **Turning the PC off or letting it sleep** needs nothing first. A replay it was playing is played again on the box within about 10 minutes.
- **Off for good:** `docker compose down`, and the tunnel deleted in the dashboard (or `cloudflared service uninstall`). Take `pc` out of `REPLAY_PLACE` too.

## Checking it

```powershell
Invoke-RestMethod http://127.0.0.1:8793/health
Invoke-RestMethod https://replay-pc.d2survivors.example/health
```

Both answer `ok: True` with `workers`, `queue`, `running`, `waiting` and `asyncOverflow: True`. The second is the tunnel: an error there with the first fine means cloudflared isn't running (Services, `Cloudflared agent`). `docker compose logs --tail 50` shows the service's own lines, `docker stats d2s-replay-pc --no-stream` its CPU and memory.

## Updating it

When its `/health` says another `source` than the box's, the replay service changed: `git pull`, then `docker compose up -d --build`. A replay under way is cut and played again elsewhere. Until then the PC keeps playing on its old service; the builds and sim packs it plays come from the server with each job.

## The check before it counts

The PC must give every run the same verdict as the box, or it can't prove runs. Before `pc` goes in `REPLAY_PLACE`, play kept jobs on both and compare them. Keep both keys in the environment only:

```bash
set -a; . ./.env.deploy; set +a
read -rs REPLAY_KEY_B   # the PC's key
REPLAY_KEY_A="$ONLINE_LIVE_REPLAY_KEY" REPLAY_KEY_B="$REPLAY_KEY_B" \
  node tools/replay/compare.ts <folder of kept jobs> --a https://replay.d2survivors.example --b https://replay-pc.d2survivors.example --files <dir> --json compare.json
```

`tools/replay/compare.ts` hands each job to both by collect, under an id of its own, and sets the verdicts side by side without their timings: every act agreed or parted at the same tick, the same items, gold and experience. `--files` holds what a service that hasn't them yet is handed, named `<build>.sim.gz` and `<data hash>.pack.gz`: R2's objects, or `node tools/replay/bundle.ts build --out <dir>/<build>.sim.gz` from a checkout of the commit the jobs were played on and `bundle.ts pack --out <dir>/<data hash>.pack.gz` (a kept job's build is that commit's; played on another, both services say it unplayable alike, which proves nothing). It exits 1 unless every job played on both is the same (its last line `COMPARE {...}`). Run it while the box is quiet: it takes one of its slots. Then, with `pc` in `REPLAY_PLACE`, the server's log shows `"place":"pc"` on the jobs the PC played, each judged once.
