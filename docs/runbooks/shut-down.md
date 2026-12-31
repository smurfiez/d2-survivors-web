# Close online play

How to end online play in an orderly way: tell the players, let them take their heroes with them, close, delete what you hold about them, and turn everything off.

This is for a planned end. If a rights holder asks for the project to come down, use [docs/takedown.md](../takedown.md), which takes an hour. For a short pause, use [Shutting online play](../../deploy/online.md#shutting-online-play).

The original project's online play closes on 31 December 2026, and its players can copy their saves until 31 January 2027 (HOR-9749). The tools below were built for that. Steps 6 to 8 hadn't been done by anyone when this page was written.

<!-- covers:
  src/game/online/closing.ts
  src/game/online/keptCopy.ts
  src/game/online/copyOffline.ts
  online/src/shut.ts
-->

## What players keep

- **Offline play is untouched.** The installed app needs no server for it.
- **COPY TO OFFLINE,** on the ACCOUNT screen, copies the online save of each mode into the offline save on that device. It's a copy: nothing changes online, and it can be done again. The first build that can do it on a closed server is 20261130.1.
- **A kept copy.** The app also keeps each mode's last online save on the device (`src/game/online/keptCopy.ts`), for the day the server is gone. It exists only on a device where the player has played online, so don't count on it alone.

## The timeline

| When | What |
|---|---|
| 1. A few weeks before | Pick the dates and release the app that knows them |
| 2. The same day | Announce it, and stop anything that takes money |
| 3. The last weeks | Fewer new players, reminders |
| 4. Closing day | Shut online play |
| 5. The next month | Players copy their saves |
| 6. The day the copies end | Last archive, server off |
| 7. The same week | Delete the personal data |
| 8. After that | Turn off the rest |

## 1. The dates, in a release

The app holds the dates itself, because a server that is gone can't tell it anything. They are in `src/game/online/closing.ts`:

| Name | Now set to | From then on |
|---|---|---|
| `CLOSING_DAY` | 30 Dec 2026, 10:00 UTC, when 31 December starts somewhere | A shut server is worded as closed for good, no longer "for a while" |
| `CLOSED_FROM` | 1 Jan 2027, 12:00 UTC, when 31 December is over everywhere | PLAY OFFLINE comes first on the main menu, and the app no longer checks other players' runs |
| `COPIES_OVER` | 1 Feb 2027, 12:00 UTC | The app asks the server nothing. PLAY ONLINE stays only on a device with a kept copy |

- **To use other days,** change these three, keeping their times of day. `tests/onlineClosing.test.ts` follows them. Then change every text that names the days:
  - `COPY_AGAIN` and `CLOSING` in `src/game/online/lines.ts`, and the same lines in `ko.json`, `zh.json` and `zh-TW.json` (`src/game/lang/`), whose keys are the English text.
  - The site's questions: `src/landing/faq.ts`, "What is online play?", in every language it has.
  - The wiki: `src/wiki/pages/saves.ts` and `src/wiki/pages/gettingStarted.ts`.
- **To find them all,** run `git grep -nE "December 31|January 31|12월 31일|1월 31일|1 月 31 日" -- src`. Leave line 2 of the three `src/game/lang/` files: it translates a changelog line that is already out.
- The account panel says the close only in the 30 days before it (`closingSoon`). `KOFI_ASK_ENDS` in `src/game/frontend/kofiAsk.ts` is the day the app stopped asking for tips.
- **A date can only move with a release.** A player who doesn't update keeps the old ones. So release this build early, while people still play.
- Release it as any other: [docs/release.md](../release.md).

## 2. Announce it

Say it everywhere you talk to players: the patch notes, Discord, the website. Give them:

- the day online play closes, and the last day to copy a save;
- how: PLAY ONLINE, ACCOUNT, COPY TO OFFLINE, then SOFTCORE or HARDCORE;
- that copying **replaces** the offline save of that mode. The app asks first, and keeps the old one aside;
- what will be deleted, and when;
- that offline play goes on.

Until the closing day, the ACCOUNT screen says the same.

**Stop asking for money the same day.** The app's own ask ended on 23 December 2026 (`KOFI_ASK_ENDS` in `src/game/frontend/kofiAsk.ts`). Take down the tip links on the website and in Discord, and cancel recurring support on the tips page itself.

## 3. New players in the last weeks

**There is no switch that stops new accounts and nothing else.** What exists:

- **Say it before they sign up:** in the announcement, on the website and by the download button. This is usually enough.
- **Lower the cap:** `npm run online:mod -- players-most <n> --reason "..." --env live` limits how many play at once. The others wait in a queue, old players included.
- **Invite codes** (`INVITES`) work on the beta server only.

Signing in makes the account if there is none. Sign-in also stays open after the close, because players need it to copy their save. So new, empty accounts can appear until the server is off. To refuse them you would have to change `accountForAddress` and `accountForIdentity` in `online/src/accounts.ts`.

## 4. Close

Do it by day, with nobody else working on the server.

1. **No update notice may be left.** With one, players read that online is coming back, and old apps can't copy their save.
   ```bash
   npm run online:mod -- update --env live
   ```
   If it shows one, clear it: `npm run online:mod -- update clear --reason "closing" --env live`.
2. **Set the line players read,** in both languages, 200 characters at most each:
   ```bash
   npm run online:mod -- shut-line --en "Thank you for playing. You can copy your heroes to offline play until January 31." --ko "<the same in Korean>" --env live
   ```
3. **Shut.** It asks you to type `live`:
   ```bash
   npm run online:mod -- shut --reason "online play closes" --env live
   ```
4. **Check it yourself** with the released app: PLAY ONLINE opens on ONLINE PLAY IS CLOSED and offers the copy. Copy one save of each mode.

Every player hears it within 30 seconds. **What stops:** entering online play, starting a run, changing the save, picking a name. **What goes on:** a run under way plays to its end and is kept, and sign-in, the account, the boards, deleting the account and copying the save all work.

**An app older than `MIN_BUILD` can still sign in and copy,** from build 20261130.1 on, as long as no update notice is set. Older ones are told to update, so keep the download and the update feed up.

The way back, at any time before step 6, is `npm run online:mod -- open --reason "..." --env live`.

## 5. While players copy their saves

- **Leave the server on, shut.** It still answers sign-ins and reads saves. Keep the nightly backup, the alerts and the watchdog.
- **The replays can finish.** Once no run waits (`npm run online:mod -- replays --env live`), stop `d2s-replay`. No new run can start.
- **Remind people** halfway, and again a few days before the end.
- **Don't deploy** unless copying is broken. If you must, `tools/selfhost/update-live.sh` finds online shut by you, warns nobody and leaves it shut. Check it after: `npm run online:mod -- shut-line --env live`.
- **Answer the people who can't sign in.** You can't look up an email address. You can only prove one: [Prove the account](back-up-and-restore.md#2-prove-the-account).

## 6. The last archive, and the server off

After the last day to copy is over in every time zone:

1. **Remove the watchdog first,** if you installed it: `deploy/watchdog.sh uninstall`. Otherwise it turns the box back on.
2. **Turn off the alerts' senders** outside the box, such as an uptime check.
3. **Stop everything, on the box:**
   ```bash
   systemctl disable --now d2s-online-backup.timer d2s-online d2s-replay
   systemctl disable --now d2s-online-beta d2s-replay-beta    # if you had a beta server
   ```
4. **Decide on a last archive.** It's a copy of every player's data. Keep one only if you said you would, for a purpose you named, and with a day for its deletion. If you keep it:
   ```bash
   systemctl start d2s-online-backup
   ```
   Copy it off the box, encrypt it, and test it ([Testing a restore](back-up-and-restore.md#testing-a-restore)). Without `ADDRESS_KEY` nobody can match it to an email address again, so keep that key apart from it, or destroy it.

## 7. Delete the personal data

What the server keeps is listed in [What it keeps](../reference/online.md#what-it-keeps). No email address is stored, but its HMAC, Google and Discord ids, names and saves are, and they're personal data. The privacy page (`privacy/index.html`) says what you promised, so follow it. This is a checklist, not legal advice.

| Where | What | How |
|---|---|---|
| The server box | `/var/lib/d2s-online`, the beta's `/var/lib/d2s-online-beta` | Delete the folders, then the box |
| The server box | `/var/backups/d2s-online` | The same |
| The server box | The replay service's volume `d2s-replay`, which holds waiting jobs | `docker volume rm d2s-replay` |
| The server box | The logs, which name accounts and runs | `journalctl --rotate && journalctl --vacuum-time=1s` |
| R2 | The runs bucket: run logs and the daily saves; the beta's too | Empty and delete the bucket |
| R2 | The backups bucket: seven nightly archives | The same |
| R2 | The tables bucket: no player data, but Diablo II's tables | The same |
| Your computers | Archives, exports, test copies, `.env.deploy` | Delete them |
| Resend | The log of sent emails, which has real addresses | In its dashboard |
| Google, Discord | The OAuth apps | Delete them in their consoles |
| Linear | Appeals | Delete or edit the issues |
| GitHub | Reports (issues, contact handles in them) and screenshots on the `report-assets` branch | Delete or edit the issues, and delete the `report-assets` branch |
| Discord | The private channels that got alerts or player cases | Delete them |

If the box is rented, wipe its disks before you give it back. If someone asks for their data to be deleted before that, they can do it in the game: ACCOUNT, DELETE ACCOUNT. It works while online is shut. Nightly archives keep a deleted account for up to seven more nights.

## 8. Turn off the rest

In this order, so nothing points at something that is gone:

1. **DNS:** remove `api`, `replay`, `api-staging` and any `replay-pc`. A record left behind can end up pointing at a stranger's server.
2. **Cloudflare:** the Turnstile widgets, the Origin CA certificates, the tunnel to a second replay computer, the R2 tokens and the API tokens.
3. **Cancel the server box,** and any snapshot, volume or address billed apart from it.
4. **The website.** The leaderboard page reads the live server, so take it down or replace it. The run links' service stops with `systemctl disable --now d2s-site-preview` on the VPS.
5. **The downloads and the update feed.** Keep them for as long as you offer the offline game. To take them down with the whole site, use [docs/takedown.md](../takedown.md). An app that finds no feed shows nothing and plays on.
6. **REPORT:** `systemctl disable --now d2s-report` on the VPS once nobody reads the reports, delete its `GITHUB_REPORT_TOKEN`, and delete the `d2s` Pages secret too. Delete or scrub the GitHub issues and the `report-assets` branch's screenshots as in the table above.
7. **The webhooks** in Discord, and `D2_DISCORD_WEBHOOK` and `D2_WATCHDOG_WEBHOOK` in `.env.deploy`.
8. **Payments:** close the tips page, or say on it that nothing runs on it any more.
9. **The secrets, last.** Revoke every key at its service, then delete `.env.deploy` and every env file. `ADDRESS_KEY` goes with the last copy of the data.

Then check from a clean computer: the API's address answers nothing, the app opens offline without an error, and the next month's bills are zero.
