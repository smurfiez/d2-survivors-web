# Taking D2 Survivors down

If Blizzard Entertainment, or another rights holder, asks for the game to come down, it comes down within the hour, in the order below (HOR-1315). The legal page promises that a request to hello@d2survivors.example is handled promptly. This is a plan for doing it fast and cleanly. It is not legal advice.

This is about the website, the downloads and the update feed on the VPS. The online server is a separate step ([below](#within-the-hour-in-order), step 4). For an end you planned yourself, use [Close online play](runbooks/shut-down.md).

<!-- covers:
  deploy/takedown.sh
  deploy/takedown/**
  deploy/release-remote.sh
-->

## Who does what

- **The operator decides,** and runs `deploy/takedown.sh` from their own terminal. It refuses to run without one, and asks for a typed confirmation.
- **A helper,** a person or an AI agent, can prepare the reply and the posts, check each step and write it down. They never take the site down or delete anything without the operator's word.

## Ready beforehand

Do these once, so the takedown itself is one command and a few clicks:

- **A dry run.** `deploy/takedown.sh --dry-run` prints every step with the server's real paths (placeholders where there's no `.env.deploy`). It connects to nothing and changes nothing. Run it again after any change to `deploy/`.
- **A Cloudflare token, optional.** With one, the script purges Cloudflare's cache itself; without one, it waits while you purge by hand. In Cloudflare's dashboard, go to My Profile, API Tokens, Create Token, Custom token. Give it one permission, Zone, Cache Purge, Purge, for the zone `d2survivors.example` only. Then add two lines to the git-ignored `.env.deploy`: `D2_CF_ZONE=<the zone ID from the zone's Overview page>` and `D2_CF_TOKEN=<the token>`. The script never prints them.
- **Replying as hello@d2survivors.example.** Cloudflare Email Routing only receives mail. To reply from that address, set up sending for it in the inbox it forwards to, which needs an SMTP service. Otherwise, reply from that inbox and say that you run d2survivors.example.

## Within the hour, in order

1. **Read the request and note it.** Note who sent it, when, and what it names: the site, the desktop app, the game files, the name or the domain. If it plainly comes from the rights holder or someone acting for it, act now. That includes a law firm, or Cloudflare, GitHub or the VPS host forwarding a notice. Every step below can be undone in minutes, but a delay can't. Don't argue or ask for proof first, and don't delete anything beyond what's listed here.
2. **The server: `deploy/takedown.sh`**, in the Terminal. It takes about two minutes, and you type `take down d2survivors.example` when it asks. It won't run beside a deploy on the same machine (`deploy/deploy.sh`'s lock): stop that one first. It:
   - uploads the one-page notice, `deploy/takedown/index.html`, in English and Korean, into `takedown/` beside the releases. The notice sits at every page's address: `/`, `/play/`, `/play/setup.html`, `/faq/`, `/privacy/`, `/legal/`, `/leaderboards/`, `/wiki/` and `/download/`; the wiki's other pages serve no file.
   - swaps the `dist` link to it in one rename (`deploy/release-remote.sh takedown`), so every page, `d2/`, `fonts-ko/` and `download/` stop at once. The installers and the desktop app's update feeds (`latest-mac.yml`, `latest.yml`, `latest-linux.yml`) answer 404, so no app is offered a build. An installed app shows nothing for a failed check.
   - removes the preview (`next/`), the old `candidate/` and `mirror/` folders and the plain website (`site/`, [deploy/site.md](../deploy/site.md)), which `deploy/site.sh` builds again.
   - stops and disables the website's run previews (`systemctl disable --now d2s-site-preview`, [deploy/site.md](../deploy/site.md#run-links)). `/run/<id>` isn't the site's folder: Caddy passes it to the service, so the swap alone leaves it answering. Disabled, a reboot doesn't start it again. On a server without the service, the step says so and goes on.
   - adds `takedown (was <build>)` to `deploys.log`. The releases stay on the server, unserved.
   - purges Cloudflare's cache (step 3).
   - checks what players get. `/`, `/play/`, `/faq/`, `/legal/`, `/wiki/` and `/download/` must show the notice. The feed, the installers, `/next/` and `d2/units.json` must serve no file. A miss is a warning, counted at the end.
   - lists the steps left by hand, below.

   From then on, `deploy/deploy.sh` and `deploy/deploy.sh --preview` refuse to run, and `deploy/rollback.sh` needs a build named. Nothing brings the site back by accident.
3. **Cloudflare's cache.** With the token in `.env.deploy`, the script purges everything. Without it, the script waits while you purge in the dashboard: dash.cloudflare.com, `d2survivors.example`, Caching, Configuration, Purge Everything. The edge kept `/d2/` and `/assets/` for a month. It never cached the pages or `download/`.
4. **The online server,** if you run one. The takedown doesn't touch it: it's on another box. Shut it with `npm run online:mod -- shut --env live --reason "takedown"`. The installed app then says that online play is closed. To end it for good, go on with [Close online play](runbooks/shut-down.md).
5. **Anything else you published** that shows Diablo II's art, such as a skill chart page ([release.md](release.md#the-skill-chart)). Delete it.
6. **Discord.**
   - Delete #changelog's webhook in Server Settings, Integrations, Webhooks, and the `D2_DISCORD_WEBHOOK` line in `.env.deploy`.
   - Unpin anything that shows Diablo II's art.
   - Post the notice in your announcements channel, in your own words (a suggestion is below).
7. **GitHub.** Make the repository private if it's public: `gh repo view your-org/d2-survivors --json visibility` shows it, and `gh repo edit your-org/d2-survivors --visibility private --accept-visibility-change-consequences` changes it. Forks stay public, so check for them.
8. **The reply** to the rights holder, from hello@d2survivors.example (the template is below). Say what came down and when, and that anything else they name will go too. Reply in the language they wrote in.
9. **Write it down:** the request, the time of each step and the reply.

## What stays, and why

- **Installed desktop apps** keep playing offline from their players' own files. Nothing reaches them but the update feed, and the feed is gone. Their REPORT still reaches the report service. To stop that too, run `ssh … systemctl disable --now d2s-report` ([deploy/report.md](../deploy/report.md)).
- **The releases** stay on the server, unserved, so the site can be restored. If the rights holder asks for the files to be deleted too, delete the extracted game files in each release: `ssh … 'rm -rf /home/deploy/d2survivors.example/releases/*/d2'`. You can also delete all of `/home/deploy/d2survivors.example`, but then a restore is a fresh deploy.
- **The domain and hello@d2survivors.example** stay, so the notice keeps answering. If the request names the domain or the project's name, that's the operator's decision, not part of the hour.
- **Players' saves** stay in their browsers and apps. The notice page has no script and never touches them.
- **The service worker** that some browsers keep (`/sw.js`) only serves a player's own imported files. Pages pass through it, so the notice shows.
- **Caddy's access logs** roll off after 30 days, as always.

## The reply

> Subject: Re: <their subject>
>
> Hello,
>
> Thank you for your message of <date>. D2 Survivors, an unofficial and free fan project, has been taken down as you asked. Since <time and time zone>, d2survivors.example shows only a notice that it is no longer available. Its pages, its downloads and the desktop app's updates are no longer served, and the site's cache at our CDN has been purged. <Anything else you removed.>
>
> D2 Survivors never sold anything and was never affiliated with Blizzard Entertainment. If you would like anything else removed or changed, please tell us and we will do it promptly.
>
> Kind regards,
> OPERATOR NAME
> D2 Survivors, hello@d2survivors.example

Change any sentence that isn't true for you, above all the one about never selling anything.

If the request threatens legal action or asks for money, send only this acknowledgment and get advice before saying more.

## The Discord notice

A suggestion, to post in your own words:

> D2 Survivors has been taken down and is no longer available. Thank you for playing.
>
> D2 Survivors 서비스가 중단되어 더 이상 제공되지 않습니다. 플레이해 주셔서 감사합니다.

## Putting it back, if that's ever allowed

Only when the operator decides, and on the terms agreed with the rights holder. Players already play from their own Diablo II files only (HOR-497).

1. `deploy/rollback.sh --list` shows the releases kept and the last lines of `deploys.log`, including `takedown (was <build>)`.
2. `deploy/rollback.sh <build>` puts that release back live in one rename, with its installers and update feed. `deploy/rollback.sh` with no build refuses while the notice is live. The hosted files stay off ([release.md](release.md#the-hosted-files-switch)).
3. Deploys and previews run as usual again. A deploy uploads no Diablo II files ([release.md](release.md#the-hosted-files-switch)).
4. Cloudflare needs nothing: its cache fills again.
5. The run previews: `ssh … systemctl enable --now d2s-site-preview` ([deploy/site.md](../deploy/site.md#run-links)).
6. Online play: `npm run online:mod -- open --env live --reason "..."`, if you shut it and the server still runs.
7. Discord: make a new #changelog webhook and put its URL in `D2_DISCORD_WEBHOOK` in `.env.deploy`.
8. GitHub: set the repo's visibility back to what it was.
9. Once a build is live, `ssh … rm -rf /home/deploy/d2survivors.example/takedown` removes the notice, or leave it: the next takedown uploads it again.
10. Tell the players.

## The pieces

- `deploy/takedown.sh`: the server's part, in one command: the notice, the swap, the run previews, the purge and the checks. `--dry-run` prints every step and touches nothing.
- `deploy/takedown/index.html`: the notice. It stands alone, with no script, no other file and no Blizzard name or art.
- `deploy/release-remote.sh takedown`: the swap on the server. The script's `stage`, `preview` and `rollback` refuse to undo a takedown on their own.
- `tests/takedown.test.ts` reads the script for its refusal and its steps, and plays it with `--dry-run` only. `tests/releaseLayout.test.ts` plays the server's side on a scratch folder.
