# The report service on the VPS (HOR-510)

The in-game REPORT form posts to `https://d2survivors.example/api/report`. Caddy passes that one path to a small Node service on `127.0.0.1:8787` (`server/main.ts`), which files each report as a Linear issue. How it works and how to test it: [docs/report.md](../docs/report.md).

It's optional. Without it, REPORT in the game can't send. The commands below run on your computer unless they say otherwise, with `.env.deploy` loaded (`set -a; . ./.env.deploy; set +a`).

<!-- covers:
  server/main.ts
  server/report.ts
  deploy/d2s-report.service
-->

## The Linear key

The service needs a Linear API key that can create issues. It reads it from **`LINEAR_API_KEY`** and nowhere else. Create it in Linear (Settings → Security & access → Personal API keys) and put it only in the server's environment file. It never goes in the repo, `.env.deploy` or a log.

```bash
# On the VPS, as root:
install -m 600 -o root -g root /dev/null /etc/d2s-report.env
nano /etc/d2s-report.env        # one line: LINEAR_API_KEY=lin_api_…
```

Which team, project, state and labels it files under are your own Linear ids. Set them in `project.json` (`linearTeamId`, `linearProjectId`, `linearStateId`, `linearReportLabelId`, `linearBetaLabelId`: [Settings](../docs/setup/README.md#1-the-settings-projectjson)). The Beta label goes on a report from the preview at `/next/`. This file can override them:

| Variable | Default |
| --- | --- |
| `REPORT_PORT` | `8787` |
| `REPORT_ORIGINS` | `https://d2survivors.example` (comma-separated: the browser origins allowed to post) |
| `REPORT_LINEAR_TEAM`, `REPORT_LINEAR_PROJECT`, `REPORT_LINEAR_STATE`, `REPORT_LINEAR_LABEL`, `REPORT_LINEAR_BETA_LABEL` | `LINEAR_DEFAULTS` in `server/report.ts` |

## One-time setup

1. **Compile it.** On Node 20 the service runs as JavaScript compiled from `server/*.ts` (no dependencies):
   ```bash
   npx tsc --ignoreConfig --outDir server/dist --rootDir server --module nodenext --moduleResolution nodenext \
     --target es2022 --rewriteRelativeImportExtensions --skipLibCheck --types node server/main.ts server/report.ts
   ```
   It emits `server/dist/main.js` and `report.js` as ES modules (the repo's package.json says `"type": "module"`); copy those two in step 2. On Node 22.18 or later, `server/main.ts` runs as it is.
2. **The code:**
   ```bash
   ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" 'mkdir -p /home/deploy/d2survivors.example/report/server'
   scp -i "$D2_DEPLOY_KEY" server/dist/report.js server/dist/main.js "$D2_DEPLOY_HOST":/home/deploy/d2survivors.example/report/server/
   ```
3. **The key**, as above.
4. **The service:** copy `deploy/d2s-report.service` to `/etc/systemd/system/`, then:
   ```bash
   systemctl daemon-reload && systemctl enable --now d2s-report
   systemctl status d2s-report    # "report: listening on 127.0.0.1:8787"
   ```
   A missing key stops it at once with `report: LINEAR_API_KEY is not set`.
5. **The Caddy route.** The `handle /api/report` block in `deploy/Caddyfile.d2survivors` goes live only through `update-site.sh`'s safe swap. Skip this if `deploy/enable-site.sh` put the block up with the route in it. `<rev>` is the commit whose block is live now.
   ```bash
   deploy/update-site.sh --dry-run <rev>
   deploy/update-site.sh <rev>
   ```
   The dry run shows the diff: only the handle block is added. It uses `log_skip`, which needs Caddy 2.8. On an older Caddy, validation fails and the script puts the backup back.
6. **Check it** from your machine. This sends no report, though it counts toward your address's 5 an hour:
   ```bash
   curl -s -X POST https://d2survivors.example/api/report -H 'Content-Type: application/json' -d '{}'
   ```
   It should answer `{"error":"version"}`.
   Then send one from the game's Esc menu → REPORT, and look for it in Linear under the Player report label.

## Updating

Compile and copy `server/dist/*.js` again (steps 1-2) and run `systemctl restart d2s-report`.

## Logs and limits

`journalctl -u d2s-report` has one line per report: its kind, platform and language, and a line for a failed upload, attachment or issue that names the stage, never Linear's message. It never logs the key, the address or the text. Each address may send 5 reports an hour, and everyone together 60. Both counts live in memory under a salted hash and are gone on restart. Caddy refuses bodies over 1.5 MB, and the service refuses them again.
