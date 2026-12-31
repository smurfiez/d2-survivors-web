# The report service: GitHub Issues from a Pages Function or the Node service (HOR-510)

The in-game REPORT form posts to `https://d2s.smurfiez.com/api/report`. On the live site Cloudflare Pages serves that path from a Pages Function (`functions/api/report.ts`), which files each report as a GitHub issue on `smurfiez/d2-survivors-web`. The Node service (`server/main.ts` on `127.0.0.1:8787` behind Caddy) does the same for a self-hosted site. How it works and how to test it: [docs/report.md](../docs/report.md).

<!-- covers:
  functions/api/report.ts
  server/main.ts
  server/report.ts
  deploy/d2s-report.service
-->

## The GitHub token

Both deployments need a GitHub fine-grained token with **Issues: read/write** and **Contents: read/write** on `smurfiez/d2-survivors-web` (Contents writes the screenshots to the `report-assets` branch). The code reads it from **`GITHUB_REPORT_TOKEN`** and nowhere else. It never goes in the repo, `.env.deploy` or a log. `GITHUB_REPORT_REPO` overrides the repository (default `smurfiez/d2-survivors-web`); `REPORT_GITHUB_API_URL` overrides GitHub's API only with a local `http://` URL for testing; `REPORT_ORIGINS` lists the browser origins allowed to post (default `https://d2s.smurfiez.com`).

## The live site: Cloudflare Pages

The operator or agent sets the Pages secret once, with Wrangler authenticated by the local OAuth login:

```bash
npx wrangler pages secret put GITHUB_REPORT_TOKEN --project-name d2s
```

Then deploy from the repository root with `tools/browser/deploy/pages/deploy.sh`; Wrangler uploads the `functions/` folder beside `work/build/web`, so `functions/api/report.ts` goes live with the site and no Caddy route is involved. A report from the preview at `/next/` lands in the same repository, its body saying it came from the beta.

The function keeps its rate limiter in memory per isolate: 5 reports an hour per address and 60 in all is best effort across Cloudflare's edge, not a global count. The client address comes from `CF-Connecting-IP`, or `unknown` without it. Logs go to the Pages project's Function logs and name only a stage or a status, never the token, the address or the text.

## The Node service (self-host, optional)

Without the Pages Function, REPORT in the game can't send. The commands below run on your computer unless they say otherwise, with `.env.deploy` loaded (`set -a; . ./.env.deploy; set +a`).

1. **Compile it.** On Node 20 the service runs as JavaScript compiled from `server/*.ts` (no dependencies):
   ```bash
   npx tsc --ignoreConfig --outDir server/dist --rootDir server --module nodenext --moduleResolution nodenext \
     --target es2022 --rewriteRelativeImportExtensions --skipLibCheck --types node server/main.ts server/report.ts
   ```
   It emits `server/dist/main.js` and `report.js` as ES modules (the repo's package.json says `"type": "module"`); copy those two in step 2. On Node 22.18 or later, `server/main.ts` runs as it is.
2. **The code:**
   ```bash
   ssh -i "$D2_DEPLOY_KEY" "$D2_DEPLOY_HOST" 'mkdir -p /home/deploy/d2s.smurfiez.com/report/server'
   scp -i "$D2_DEPLOY_KEY" server/dist/report.js server/dist/main.js "$D2_DEPLOY_HOST":/home/deploy/d2s.smurfiez.com/report/server/
   ```
3. **The token**, on the VPS as root:
   ```bash
   install -m 600 -o root -g root /dev/null /etc/d2s-report.env
   nano /etc/d2s-report.env        # one line: GITHUB_REPORT_TOKEN=github_pat_…
   ```
   This file can also hold `GITHUB_REPORT_REPO`, `REPORT_ORIGINS` and `REPORT_PORT`:

   | Variable | Default |
   | --- | --- |
   | `REPORT_PORT` | `8787` |
   | `REPORT_ORIGINS` | `https://d2s.smurfiez.com` (comma-separated: the browser origins allowed to post) |
   | `GITHUB_REPORT_REPO` | `smurfiez/d2-survivors-web` |
   | `REPORT_GITHUB_API_URL` | GitHub's API; only a local `http://` URL may replace it |

4. **The service:** copy `deploy/d2s-report.service` to `/etc/systemd/system/`, then:
   ```bash
   systemctl daemon-reload && systemctl enable --now d2s-report
   systemctl status d2s-report    # "report: listening on 127.0.0.1:8787"
   ```
   A missing token stops it at once with `report: GITHUB_REPORT_TOKEN is not set`.
5. **The Caddy route.** The `handle /api/report` block in `deploy/Caddyfile.d2survivors` goes live only through `update-site.sh`'s safe swap. Skip this if `deploy/enable-site.sh` put the block up with the route in it. `<rev>` is the commit whose block is live now.
   ```bash
   deploy/update-site.sh --dry-run <rev>
   deploy/update-site.sh <rev>
   ```
   The dry run shows the diff: only the handle block is added. It uses `log_skip`, which needs Caddy 2.8. On an older Caddy, validation fails and the script puts the backup back.
6. **Check it** from your machine. This sends no report, though it counts toward your address's 5 an hour:
   ```bash
   curl -s -X POST https://d2s.smurfiez.com/api/report -H 'Content-Type: application/json' -d '{}'
   ```
   It should answer `{"error":"version"}`.
   Then send one from the game's Esc menu → REPORT, and look for it on GitHub Issues with the `bug`, `balance` or `enhancement` label.

## Updating

For the Node service, compile and copy `server/dist/*.js` again (steps 1-2) and run `systemctl restart d2s-report`. For the live site, the Pages deploy uploads the Function with the site.

## Logs and limits

`journalctl -u d2s-report` has one line per report: its kind, platform and language, and a line for a failed upload or a refused issue that names the stage, never GitHub's message. It never logs the token, the address or the text. Each address may send 5 reports an hour, and everyone together 60. Both counts live in memory under a salted hash and are gone on restart. Caddy refuses bodies over 1.5 MB, and the service refuses them again.
