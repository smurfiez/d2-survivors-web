# Online play's screens: the design pass

2026-11-08, on `online/next` at `854c59e47`. HOR-7092. A design for the owner's approval, no change to the game's real
screens yet.

**Why.** The owner (8 Nov): "we will also need to do a good UI UX for all the new options and such." PLAY ONLINE's
screens and lines ([the online design](2026-11-06-online-heroes.md), [online.md](../reference/online.md#in-the-game))
were built to work: "hero locked", "run lost", "Forge soon", "can't reach the server", and many moments say nothing at
all (a reload mid-run, a Hardcore tail replayed, a run that stops ranking).

**How it was made.** A throwaway prototype draws each designed state with the game's own front end: D2's popup panel
(`betaNote.ts` `drawPanel`), its wide and medium stones, its fonts and the menu's town, the camp and a run under the HUD's
own banners, and the camp's book with made-up rows. One muted headless Chrome shot them at desktop size (1200×800), in English and, where the lines are longest, in Korean. The shots show D2's art, so they're
git-ignored, in `docs/design/online-screens-shots/` beside `index.html`, the contact sheet. Each moment below names
its shot (`<name>.png`, `<name>-ko.png`).

## The look and the voice

- **D2's own pieces only:** the popup panel drawn out to its words, its title in font30, its lines in font16, D2's wide
  stones in a column under it, and the medium stones D2's character select uses for DELETE CHARACTER. The one field a
  step asks for stays the page input on the panel's face that `onlineScreen.ts` already has. No new art, outline, ring,
  card or icon.
- **D2's text colours, for what they mean in D2:** white for what's said, gold for what's yours or what came (the
  address the code went to, Tyrael's Wings, your place in line, your name), grey for what's quiet or optional, red for
  what went wrong. No glow: gold light is the treasure thief's.
- **D2's Battle.net screens as the model for feel,** never its names ("realm", "ladder", "Battle.net" never appear):
  a title of two or three words in capitals, one or two short sentences, then the stones. D2's own patterns: a
  "Connecting..." panel with CANCEL, a "waiting in line" panel with the place, a popup with OK for news, two stones for
  a choice.
- **Three dots, never "…":** D2's bitmap fonts have no ellipsis, and today's "Reaching the server…" and "Please
  wait…" draw it as a single dot. D2's own loading screen writes "LOADING...".
- **Popups for what happened, banners for what's happening.** Something the player must take in before playing on (a
  run that ended, a hero waiting) is D2's popup with OK. Something that changes while they play (the connection lost,
  then back) is the HUD's banner, as offline notices are.
- **Every line in English and Korean.** Runs are 게임, the boards 순위표, being checked 확인 중, as `ko.json` has them.
  The Korean below is this pass's draft: the Korean session owns `ko.json` and checks it as the lines go in.

## Step 1: the inventory

53 moments a player meets online play, with what each shows today.

| # | Moment | Where | What it shows today |
|---|---|---|---|
| 1 | The main menu on an offline page | menu | PLAY OFFLINE, PLAY ONLINE, OPTIONS, SAVES, EXIT |
| 2 | The main menu on an online page | menu | The same, without SAVES; nothing says it's online, or as whom |
| 3 | An online page that couldn't open: no server, or signed out | menu, popup | One note for both: "Online play didn't open. The server couldn't be reached, or you're signed out..." |
| 4 | An online page that couldn't open: the server full | menu, popup | "The server is full. Too many players are online right now..." |
| 5 | Reaching the server | PLAY ONLINE | "Reaching the server...", BACK |
| 6 | Signing in | PLAY ONLINE | One sentence, the address field, SEND CODE, SIGN IN WITH GOOGLE, SIGN IN WITH DISCORD, BACK |
| 7 | Google or Discord on the website | the provider, then PLAY ONLINE | The page leaves and comes back; "Reaching the server..." again; a refusal as a red line |
| 8 | Google or Discord in the desktop app | PLAY ONLINE, the system browser | "Finish signing in in your browser, then come back to the game.", CANCEL; the browser's page says to go back |
| 9 | Turnstile | PLAY ONLINE | Unseen; when Cloudflare asks for a tick, its box at the page's foot; a failed check as a red line |
| 10 | Entering the code | ENTER THE CODE | The address in gold, the six digits, SIGN IN, NEW CODE, BACK |
| 11 | Asking for a new code | ENTER THE CODE | NEW CODE goes back to the address step to send again |
| 12 | A wrong or expired code | ENTER THE CODE | "Wrong code. 4 tries left." / "...that was its last try" / "That code ran out." / "The code is six digits." |
| 13 | Too many tries | PLAY ONLINE, ENTER THE CODE | "Too many wrong codes. Wait an hour..." / "Too many tries. Wait a while..." |
| 14 | The email didn't go | PLAY ONLINE | "That isn't an email address." / "The email couldn't be sent..." / "That address can't get email from us." |
| 15 | Choosing a name | CHOOSE A NAME | D2's name rule, OK, SIGN OUT; "That name can't be used." |
| 16 | Tyrael's wings and the golden glow carried over | the account | A sentence added to the account's line, once |
| 17 | The account | the account | Its name as the title, a line, SOFTCORE, HARDCORE, SIGN OUT, DELETE ACCOUNT, BACK in one column of five |
| 18 | The queue past 5,000 players | the account | "The server is full. Your place in line: 37...", BACK |
| 19 | Deleting the account | its own panel | "DELETE YOUR ACCOUNT?", what goes, DELETE, CANCEL (Enter takes DELETE) |
| 20 | The account deleted | PLAY ONLINE | "Your account was deleted." in gold over the sign-in panel |
| 21 | Signing out | PLAY ONLINE, or offline play | Back to signing in; an online page reloads offline |
| 22 | The server unreachable | PLAY ONLINE | "The server can't be reached. Check your connection and try again.", TRY AGAIN, BACK |
| 23 | Online play shut | PLAY ONLINE, the camp's banner | "Online play isn't open right now" (the camp); at PLAY ONLINE the unreachable panel |
| 24 | An old build | PLAY ONLINE, the camp's banner | "A newer build of the game is out. Reload to play online.", RELOAD, also in the desktop app |
| 25 | A banned account | PLAY ONLINE | "This account is closed." in red over the sign-in panel |
| 26 | Being online in the camp | the camp | Nothing says so |
| 27 | The Training Ground | the camp's waypoint | Banner: "The Training Ground isn't online yet" |
| 28 | Charsi's Forge | Charsi's window | "Charsi's Forge isn't online yet" as the try's answer |
| 29 | The Dark Wanderer | the camp | Banner: "Online, Softcore and Hardcore are picked under PLAY ONLINE" |
| 30 | SAVES | the main menu | Gone on an online page |
| 31 | The camp's changes not reaching the server | the camp's banner | "The server can't be reached. Your moves are kept and sent when it can be" |
| 32 | The server full on a camp action (a place that lapsed) | the camp's banner | "The server is full. Wait for a place under PLAY ONLINE" |
| 33 | Online play shut while in the camp | the camp's banner | "Online play isn't open right now" |
| 34 | An old build while in the camp | the camp's banner | "A newer build of the game is out. Reload to play online" |
| 35 | Signed out or banned while playing | reload | The page reloads offline; nothing says why |
| 36 | Starting a run: waiting for its ticket | the camp | Nothing: the waypoint stays up until the server answers |
| 37 | A run's start refused | the camp's banner | "The server couldn't start this run. Try again" |
| 38 | The hero's run still open on another device | the camp | Nothing; starting here ends that run |
| 39 | The connection lost mid-run | the run's banner | "The server can't be reached. Your moves are kept and sent when it can be" |
| 40 | A run ended by the connection's silence | banner, then the main menu | "The connection to the server was lost. The run is over; your hero keeps what the server had" |
| 41 | A run the server ended (speed, a refused batch) | banner, then the main menu | "The run is over. Your hero keeps what the server had" |
| 42 | A run that stops ranking (pauses past 10 minutes, slow motion) | nowhere | Nothing: it plays on unranked |
| 43 | A reload mid-run | the camp after | Nothing: the run ends as a reload, unranked |
| 44 | A Hardcore hero locked until the tail is replayed | the camp's banner, on a start | "This hero is locked until the server checks the end of the last run" |
| 45 | The tail kept on another device | the camp | The same banner; nothing says where the seconds are |
| 46 | The tail replayed: the hero lives, or died | the camp | Nothing: the hero unlocks, or is found buried |
| 47 | An old build while in a run (a release raises the minimum build) | the run | Every batch refused: the run is lost |
| 48 | An online Hardcore death | the death screen | D2's "You have died", as offline |
| 49 | The camp's book, You tab | the book | The account's name, and "Each tier cleared online goes to the boards", cut off at its column |
| 50 | Runs being checked | the book | A "Being checked" line over them, hover "Ranked once its replay agrees" |
| 51 | Your own rows | the book | Gold, as the old leaderboard's |
| 52 | A hidden run, as its player sees it | the book, the website | As a ranked run (shadow hiding) |
| 53 | Runs being checked on the website | the leaderboards page | "Being checked" with "These runs would place. Each is ranked once its replay agrees with how it was played." |

## Step 2: the design

Each moment: where it sits, what it says in English and Korean, and what the player can do next.

### The main menu (1-4)

**1. Offline page.** Kept as it is: PLAY OFFLINE first, as D2's SINGLE PLAYER comes before its online. `menu-offline`

**2. Online page.** The column as today, and one gold line over it, where the desktop app's "Build ... is ready" sits:

| English | Korean |
|---|---|
| Online: Dana, Softcore | 온라인: Dana, 소프트코어 |

`menu-online`

**3. An online page that couldn't open** splits in two, each saying what to do. Over the main menu, D2's popup with OK.

| | English | Korean |
|---|---|---|
| Title | ONLINE PLAY DIDN'T OPEN | 온라인 플레이를 열지 못했습니다 |
| Line | The server can't be reached, so the game opened offline. Your online heroes are safe on the server. PLAY ONLINE tries again. | 서버에 연결할 수 없어 오프라인으로 열었습니다. 온라인 영웅은 서버에 안전하게 있습니다. 온라인 플레이를 누르면 다시 시도합니다. |
| Title | SIGNED OUT | 로그아웃되었습니다 |
| Line | Your session ended, so the game opened offline. PLAY ONLINE to sign in again. | 세션이 끝나 오프라인으로 열었습니다. 다시 로그인하려면 온라인 플레이를 누르세요. |

`note-unreachable`, `note-signed-out`

**4. The server full**, the page's place lapsed. Same popup:

| | English | Korean |
|---|---|---|
| Title | THE SERVER IS FULL | 서버가 가득 찼습니다 |
| Line | You were away over 10 minutes, and the server filled meanwhile. Wait for a place under PLAY ONLINE. | 10분 넘게 자리를 비운 사이 서버가 가득 찼습니다. 온라인 플레이에서 자리를 기다리세요. |

`note-full`

### Signing in (5-14)

**5. Connecting.** D2's "Connecting..." panel, with CANCEL as D2 has it. Shown only once the call has taken 0.3 s, so a
fast answer never flashes it. On the website's return from Google or Discord it says "Signing in..." (로그인하는 중...).

| English | Korean |
|---|---|
| Connecting to the server... | 서버에 연결하는 중... |

`connecting`

**6. Signing in.** The panel says what online is for in one sentence, the field, and a grey line under it on what the
code is. Stones as today: SEND CODE first (Enter sends the field), then Google, Discord, BACK.

| | English | Korean |
|---|---|---|
| Title | PLAY ONLINE | 온라인 플레이 |
| Line | Online heroes are kept on the server, and only they rank on the boards. | 온라인 영웅은 서버에 보관되며, 온라인 영웅만 순위표에 오릅니다. |
| Grey | A code comes to this address. No password. | 이 주소로 코드를 보냅니다. 비밀번호는 없습니다. |
| Field | Email address | 이메일 주소 |
| Stones | SEND CODE, SIGN IN WITH GOOGLE, SIGN IN WITH DISCORD, BACK | 코드 보내기, Google로 로그인, 디스코드로 로그인, 뒤로 |

`sign-in`, `sign-in-ko`

**7. Google or Discord on the website.** The page goes to the provider and comes back to PLAY ONLINE, "Signing in...",
then the account (or the name, the first time). A refusal is the red line under the field, naming the provider:

| English | Korean |
|---|---|
| Sign-in with Google was cancelled. | Google 로그인이 취소되었습니다. |
| Sign-in with Discord didn't finish. Try again. | 디스코드 로그인을 마치지 못했습니다. 다시 시도하세요. |

`sign-in-cancelled`

**8. Google or Discord in the desktop app.** The panel says what happened and how it ends, and what CANCEL is for:

| | English | Korean |
|---|---|---|
| Line | Your browser opened to sign in with Google. Finish there, and the game goes on by itself. | Google 로그인을 위해 브라우저가 열렸습니다. 브라우저에서 마치면 게임이 저절로 이어집니다. |
| Grey | Closed it by mistake? CANCEL, then sign in again. | 브라우저를 닫았다면 취소를 누른 뒤 다시 로그인하세요. |

The browser's own page (`desktop/online.ts` `backPage`) keeps its words.
`browser-wait`

**9. Turnstile.** Unseen as today. When Cloudflare asks for a tick, its box (dark theme) stands under the panel, above
the stones, where the eye already is, instead of at the page's foot, and a gold line says so:

| English | Korean |
|---|---|
| One more step: tick Cloudflare's box below. | 한 단계 더: 아래 Cloudflare 상자에 체크하세요. |

The shot draws a stand-in for Cloudflare's box. `turnstile`

**10. Entering the code.** Where the code went, how long it lasts, and where to look:

| | English | Korean |
|---|---|---|
| Title | ENTER THE CODE | 코드 입력 |
| Line | A 6-digit code went to | 6자리 코드를 보냈습니다: |
| Gold | player@example.com | (the address) |
| Line | It works for 10 minutes. Not there? Look in spam, or send a new one. | 10분 동안 쓸 수 있습니다. 보이지 않으면 스팸함을 확인하거나 새 코드를 보내세요. |
| Field | Six digits | 숫자 여섯 자리 |
| Stones | SIGN IN, NEW CODE, BACK | 로그인, 새 코드, 뒤로 |

`code`

**11. NEW CODE** sends a new code to the same address at once (Turnstile and the limits as for the first), and stays
on this panel with a gold line. BACK is the way to a different address.

| English | Korean |
|---|---|
| A new code is on its way. | 새 코드를 보냈습니다. |

`code-new`

**12. A wrong or expired code:** the red line under the field, the field keeping what was typed.

| English | Korean |
|---|---|
| Wrong code. 4 tries left. | 코드가 틀렸습니다. 남은 시도: 4번. |
| Wrong code, and that was the last try. Send a new one. | 코드가 틀렸고, 마지막 시도였습니다. 새 코드를 보내세요. |
| That code ran out. Send a new one. | 코드가 만료되었습니다. 새 코드를 보내세요. |
| The code is six digits. | 코드는 숫자 여섯 자리입니다. |

`code-wrong`, `code-wrong-ko`

**13. Too many tries:**

| English | Korean |
|---|---|
| Too many wrong codes. Wait an hour, then send a new one. | 틀린 코드가 너무 많습니다. 1시간 뒤 새 코드를 보내세요. |
| Too many tries. Wait a while, then try again. | 시도가 너무 많습니다. 잠시 기다린 뒤 다시 시도하세요. |

`code-locked`

**14. The email didn't go** (red, on the sign-in panel):

| English | Korean |
|---|---|
| That isn't an email address. | 이메일 주소가 아닙니다. |
| The email couldn't be sent just now. Try again in a minute. | 지금은 이메일을 보낼 수 없습니다. 1분 뒤 다시 시도하세요. |
| Email can't be sent to that address. Try another. | 그 주소로는 이메일을 보낼 수 없습니다. 다른 주소를 쓰세요. |

### The account (15-25)

**15. Choosing a name.** Where the name shows, and the rule:

| | English | Korean |
|---|---|---|
| Title | CHOOSE A NAME | 이름 정하기 |
| Line | Other players see it on the boards. 2 to 15 letters, with one - or _ inside at most. | 다른 플레이어가 순위표에서 보는 이름입니다. 2~15글자이며, 안쪽에 - 또는 _를 하나까지 쓸 수 있습니다. |
| Red | That name can't be used. | 그 이름은 쓸 수 없습니다. |
| Stones | OK, SIGN OUT | 확인, 로그아웃 |

`name`, `name-bad`

**16. Tyrael's wings and the golden glow** get a popup of their own, once, the first time the account opens: what
online is, then what came over, each look in gold with its mode and classes, and what didn't, in grey, with why.

| | English | Korean |
|---|---|---|
| Title | ONLINE HEROES | 온라인 영웅 |
| Line | Online heroes start from nothing. Your offline heroes stay on this device, as they are. | 온라인 영웅은 처음부터 시작합니다. 오프라인 영웅은 이 기기에 그대로 남습니다. |
| Line | Carried over from this device: | 이 기기에서 가져온 것: |
| Gold | Tyrael's Wings, for Softcore | 티리엘의 날개 (소프트코어) |
| Gold | The golden glow, for the Softcore Sorceress and Paladin | 황금빛 (소프트코어 원소술사, 성기사) |
| Grey | Nothing from the Hardcore save: the game marks it edited. | 하드코어 저장 데이터에서는 가져온 것이 없습니다. 수정된 저장 데이터로 표시되어 있습니다. |
| Grey | Nothing from the Softcore save: another account claimed it. | 소프트코어 저장 데이터에서는 가져온 것이 없습니다. 다른 계정이 이미 가져갔습니다. |

With nothing to carry over, the popup has the first line alone. The glow's line names the classes, which the claim's
answer already has (`granted.glow`). `welcome`, `welcome-ko`

**17. The account.** The column keeps the two ways in and BACK; SIGN OUT and DELETE ACCOUNT move to D2's medium stones
in a row under it, as D2's character select puts DELETE CHARACTER apart from OK. Five wide stones were the menu's
longest column.

| | English | Korean |
|---|---|---|
| Title | (the account's name) | (이름) |
| Line | Pick a mode. Each has its own online heroes. | 모드를 고르세요. 모드마다 온라인 영웅이 따로 있습니다. |
| Stones | SOFTCORE, HARDCORE, BACK | 소프트코어, 하드코어, 뒤로 |
| Medium | SIGN OUT, DELETE ACCOUNT | 로그아웃, 계정 삭제 |

`account`, `account-ko`

**18. The queue.** D2's "waiting in line" panel: the place large, in gold, and what happens next. CANCEL leaves the
line (D2's word for leaving a wait).

| | English | Korean |
|---|---|---|
| Title | WAITING IN LINE | 대기 중 |
| Line | The server is full. | 서버가 가득 찼습니다. |
| Gold, font30 | Place in line: 37 | 대기 순서: 37 |
| Line | You go in on your own as soon as a place frees. Keep this screen open. | 자리가 나면 저절로 입장합니다. 이 화면을 열어 두세요. |
| Stone | CANCEL | 취소 |

`queue`, `queue-ko`

**19. Deleting the account** is D2's popup over the account, the runs on the boards named with what goes, the warning
in red. CANCEL comes first, and Enter and Esc both take CANCEL: today Enter takes DELETE.

| | English | Korean |
|---|---|---|
| Title | DELETE YOUR ACCOUNT? | 계정을 삭제하시겠습니까? |
| Line | Your online heroes, their gear, the stash and your runs on the boards, Softcore's and Hardcore's, are deleted for good. | 소프트코어와 하드코어의 온라인 영웅, 장비, 보관함과 순위표의 기록이 영구히 삭제됩니다. |
| Red | This can't be undone. | 되돌릴 수 없습니다. |
| Stones | CANCEL, DELETE | 취소, 삭제 |

`delete`, `delete-ko`

**20. The account deleted:** a popup with OK over the sign-in panel.

| | English | Korean |
|---|---|---|
| Title | ACCOUNT DELETED | 계정 삭제됨 |
| Line | Your account and its heroes are gone. Signing in again makes a new account. | 계정과 영웅이 삭제되었습니다. 다시 로그인하면 새 계정이 만들어집니다. |

`deleted`

**21. Signing out** asks nothing (nothing is lost) and goes back to signing in; an online page goes back to offline
play's main menu, as today.

**22. The server unreachable:** a title that says it, and that offline play is there meanwhile.

| | English | Korean |
|---|---|---|
| Title | CAN'T CONNECT | 연결할 수 없음 |
| Line | The server can't be reached. Check your connection, then try again. | 서버에 연결할 수 없습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요. |
| Grey | Offline play is open meanwhile. | 그동안 오프라인 플레이는 할 수 있습니다. |
| Stones | TRY AGAIN, BACK | 다시 시도, 뒤로 |

`unreachable`

**23. Online play shut** (the server's 503 `closed`) gets a panel of its own, not the unreachable one, with an
optional gold line the owner sets on the server in both languages (decision 3).

| | English | Korean |
|---|---|---|
| Title | ONLINE PLAY IS CLOSED | 온라인 플레이 닫힘 |
| Line | Online play is closed for a while. Your online heroes are safe on the server. | 온라인 플레이가 잠시 닫혀 있습니다. 온라인 영웅은 서버에 안전하게 있습니다. |
| Gold (the owner's) | Back by 18:00 UTC: a new build is going up. | UTC 18:00까지 돌아옵니다. 새 빌드를 올리는 중입니다. |
| Stones | TRY AGAIN, BACK | 다시 시도, 뒤로 |

`closed`

**24. An old build.** The website reloads; the desktop app can't update by reloading its page, so it says the app is
downloading and offers D2's RESTART TO UPDATE (lit) once `updates.ts` has the build.

| | English | Korean |
|---|---|---|
| Title | A NEW BUILD IS OUT | 새 빌드가 나왔습니다 |
| Website | Online play needs the newest build. Reload to update. Nothing is lost. | 온라인 플레이에는 최신 빌드가 필요합니다. 새로 고침해서 업데이트하세요. 잃는 것은 없습니다. |
| Desktop app | Online play needs the newest build. The app is downloading it: restart once it's ready. | 온라인 플레이에는 최신 빌드가 필요합니다. 앱이 내려받는 중이니, 준비되면 다시 시작하세요. |
| Stones | RELOAD (app: RESTART TO UPDATE), BACK | 새로 고침 (앱: 업데이트를 위해 재시작), 뒤로 |

`old-web`, `old-app`

**25. A banned account** gets its own panel, not a red line over signing in (decision 4 on the grey line):

| | English | Korean |
|---|---|---|
| Title | ACCOUNT CLOSED | 계정 정지 |
| Line | This account can no longer play online. Offline play is still yours. | 이 계정은 더 이상 온라인으로 플레이할 수 없습니다. 오프라인 플레이는 그대로 할 수 있습니다. |
| Grey | To ask why, write on the Discord. | 이유가 궁금하면 디스코드에 문의하세요. |
| Stones | SIGN OUT, BACK | 로그아웃, 뒤로 |

`banned`, `banned-ko`

### The online camp (26-38)

**26. Being online.** The camp itself stays D2's town, with nothing added. Where the player stops to look, it's said:
the main menu's gold line (2), and the Esc menu's grey line, under its rows (`run-pause` shows it):

| English | Korean |
|---|---|
| Online: Dana, Softcore | 온라인: Dana, 소프트코어 |

**27. The Training Ground** keeps nothing (no gold, item or experience leaves it), so it can play on an online page
with no ticket, as offline (decision 5). Then no line at all. `camp-training` shows the banner said once, the first
time it's played online:

| English | Korean |
|---|---|
| The Training Ground keeps nothing, so it plays online as offline | 훈련장은 아무것도 남기지 않으므로 오프라인처럼 온라인에서도 할 수 있습니다 |

**28. Charsi's Forge** is built online before opening day (decision 6), so it has no line. If it opens without it, the
Forge's tab keeps its anvil and says, in grey where a try's answer goes: "The Forge opens online soon. Your essences
are kept." (대장간은 곧 온라인에서 열립니다. 정수는 그대로 남아 있습니다.)

**29. The Dark Wanderer** online leads between online Softcore and online Hardcore, as he does offline (a reload into
the other mode's online camp, through the place check), so he needs no line. The fallback line: "Pick Softcore or
Hardcore under PLAY ONLINE" (온라인 플레이에서 소프트코어나 하드코어를 고르세요).

**30. SAVES** stays off an online page.

**31. The camp's changes not reaching the server:** the HUD's banner, in plain words:

| English | Korean |
|---|---|
| Can't reach the server. Your changes are kept and sent once it's back. | 서버에 연결할 수 없습니다. 바꾼 내용은 남아 있다가 연결되면 보내집니다. |

`camp-unreachable`

**32-34. The server full, shut or newer, while in the camp:** each a popup over the camp, since the camp can do
nothing until it's dealt with. OK goes to the main menu (full, shut); RELOAD reloads (newer, the app's RESTART TO
UPDATE as in 24).

| | English | Korean |
|---|---|---|
| Full | THE SERVER IS FULL / You were away over 10 minutes, and the server filled meanwhile. Wait for a place under PLAY ONLINE. | 서버가 가득 찼습니다 / 10분 넘게 자리를 비운 사이 서버가 가득 찼습니다. 온라인 플레이에서 자리를 기다리세요. |
| Shut | ONLINE PLAY IS CLOSED / Online play closed for a while. Your hero is safe on the server, as of your last change. (and the owner's gold line) | 온라인 플레이 닫힘 / 온라인 플레이가 잠시 닫혔습니다. 영웅은 마지막으로 바꾼 데까지 서버에 안전하게 있습니다. |
| Newer | A NEW BUILD IS OUT / Online play needs the newest build. Reload to update. Nothing is lost. | 새 빌드가 나왔습니다 / (as 24) |

`camp-full`, `camp-closed`, `camp-old`

**35. Signed out or banned while playing:** the page reloads offline and the main menu says why: 3's SIGNED OUT, or
25's ACCOUNT CLOSED as a popup.

**36. Starting a run.** The ticket is asked for under D2's loading screen (the door), its gold line saying what it waits
on; on a fast answer it's gone before it's read. D2's own "Creating game..." moment.

| English | Korean |
|---|---|
| Asking the server for the run... | 서버에 게임을 요청하는 중... |

`camp-starting`

**37. A start refused:** a popup over the camp.

| | English | Korean |
|---|---|---|
| Title | THE RUN DIDN'T START | 게임을 시작하지 못했습니다 |
| Line | The server couldn't start this run. Try again in a moment. | 서버가 이 게임을 시작하지 못했습니다. 잠시 뒤 다시 시도하세요. |

`camp-start-refused`

**38. The hero's run open on another device:** a choice before anything ends, CANCEL first.

| | English | Korean |
|---|---|---|
| Title | THIS HERO IS IN A RUN | 이 영웅은 게임 중입니다 |
| Line | A run is under way on another device. Starting here ends that run, and it won't rank. | 다른 기기에서 게임이 진행 중입니다. 여기서 시작하면 그 게임은 끝나고 순위에 오르지 않습니다. |
| Stones | CANCEL, START HERE | 취소, 여기서 시작 |

`camp-elsewhere`, `camp-elsewhere-ko`

### A run (39-48)

**39. The connection lost mid-run:** the banner counts down to the run's end, so the player knows what's at stake and
when (decision 7), and in Hardcore says the one thing that matters most. A second banner says it's back.

| | English | Korean |
|---|---|---|
| Lost | Connection lost. The run ends in 42 seconds unless it's back. | 연결이 끊겼습니다. 다시 연결되지 않으면 42초 뒤 게임이 끝납니다. |
| Hardcore | A lost connection never kills. | 연결이 끊겨도 영웅은 죽지 않습니다. |
| Back | Connection back. | 다시 연결되었습니다. |

The seconds count from the last batch the server confirmed, to its 60. `run-lost`, `run-lost-hc`, `run-lost-hc-ko`,
`run-back`

**40. A run ended by silence** goes back to the camp, not the main menu (the hero is still online), with a popup over
it. Hardcore adds a grey line: the hero waits for the tail.

| | English | Korean |
|---|---|---|
| Title | THE RUN IS OVER | 게임이 끝났습니다 |
| Line | The connection was lost for over a minute, so the run ended. It won't rank. | 1분 넘게 연결이 끊겨 게임이 끝났습니다. 순위에 오르지 않습니다. |
| Line | Your hero keeps what the server had before the connection dropped. | 영웅은 연결이 끊기기 전 서버에 남은 것을 그대로 가집니다. |
| Grey, Hardcore | The connection itself never kills. Your hero waits in the camp until the server has checked the run's last seconds. | 연결이 끊겨도 영웅은 죽지 않습니다. 서버가 게임의 마지막 몇 초를 확인할 때까지 영웅은 야영지에서 기다립니다. |

`camp-lost-ended`, `camp-lost-ended-hc`, `camp-lost-ended-hc-ko`

**41. A run the server ended** (speed, a refused batch) says no reason: every answer is the same whether a check
passed or failed (the online design, section 7).

| | English | Korean |
|---|---|---|
| Title | THE RUN IS OVER | 게임이 끝났습니다 |
| Line | The server ended this run. | 서버가 이 게임을 끝냈습니다. |
| Line | Your hero keeps what the server had before the run ended. | 영웅은 게임이 끝나기 전 서버에 남은 것을 그대로 가집니다. |

`camp-server-ended`

**42. A run that stops ranking.** Only the public rule is told: the 10 minutes of pause a ranked run may take (the
slow-motion check and an item outside its rolls stay unsaid, as section 7 asks). On the Esc menu of a run that could
rank (a Terror tier), a line under its rows; a banner at 2 minutes left (decision 8 on what counts):

| | English | Korean |
|---|---|---|
| Esc menu, gold | This run may pause 3 more minutes and still rank. | 이 게임은 3분 더 멈춰도 순위에 오를 수 있습니다. |
| Esc menu, red | Paused over 10 minutes, so this run no longer ranks. | 10분 넘게 멈춰서 이 게임은 순위에 오르지 않습니다. |
| Banner | Pause 2 more minutes and this run no longer ranks. | 2분 더 멈추면 이 게임은 순위에 오르지 않습니다. |

`run-pause`, `run-pause-ko`, `run-pause-over`, `run-pause-warn`

**43. A reload mid-run:** as the page opens again, a popup over the camp says what happened to the run.

| | English | Korean |
|---|---|---|
| Title | THE RUN ENDED | 게임이 끝났습니다 |
| Line | The page closed during the run, so the run ended. It won't rank. | 게임 도중 페이지가 닫혀 게임이 끝났습니다. 순위에 오르지 않습니다. |
| Line | Your hero keeps what the server had before the run ended. | 영웅은 게임이 끝나기 전 서버에 남은 것을 그대로 가집니다. |
| Grey, Hardcore | (40's Hardcore line) | |

`camp-reload-ended`

**44. A Hardcore hero locked:** a popup on a start, saying what the server is doing and how long it takes. The
campfire's and the waypoint's hero line says "Being checked" in grey meanwhile.

| | English | Korean |
|---|---|---|
| Title | YOUR HERO IS WAITING | 영웅이 기다리는 중 |
| Line | The server is checking the last seconds of this hero's last run. It usually takes under a minute. The camp is open meanwhile. | 서버가 이 영웅의 지난 게임 마지막 몇 초를 확인하고 있습니다. 보통 1분이 안 걸리며, 그동안 야영지는 이용할 수 있습니다. |

`camp-locked`, `camp-locked-ko`

**45. The tail kept on another device:** the same title, saying where the seconds are and how to send them (decision 9
on a device that never comes back).

| English | Korean |
|---|---|
| The last seconds of this hero's run are on the device that played it. Open the game online there, and it sends them. | 이 영웅의 게임 마지막 몇 초는 그 게임을 한 기기에 있습니다. 그 기기에서 온라인으로 게임을 열면 보내집니다. |

`camp-locked-elsewhere`, `camp-locked-elsewhere-ko`

**46. The tail replayed.** The hero lives: a banner. The hero died: D2's own Hardcore line, in a popup the next time the
camp opens.

| | English | Korean |
|---|---|---|
| Lives (banner) | The server checked the end of the last run. Your hero can play. | 서버가 지난 게임의 마지막을 확인했습니다. 영웅이 다시 플레이할 수 있습니다. |
| Died, title | YOUR HERO HAS DIED | 영웅이 사망했습니다 |
| Died, line | The last seconds of the run show your hero fell before the connection was lost. | 게임의 마지막 몇 초를 확인하니 연결이 끊기기 전에 영웅이 쓰러졌습니다. |
| Died, gold (D2's) | Your deeds of valor will be remembered | 당신의 위대한 용기는 길이 기억될 것입니다. (ko.json's) |

`camp-locked-cleared`, `camp-locked-died`

**47. An old build while in a run:** a run plays to its end on the build it started on (decision 10), so no line. The
camp then says 34.

**48. An online Hardcore death:** D2's death screen, as offline. Kept.

### The boards (49-53)

**49. The book's You tab:** the account's name (renamed there) is kept. Today's second row, "Each tier cleared online
goes to the boards", is cut off at its label's column (the shot shows it: the book draws today's lines). It becomes a
short label and its value:

| | English | Korean |
|---|---|---|
| Label | Your runs | 내 기록 |
| Value | On the boards once checked | 확인되면 순위표에 오릅니다 |

`book-you`

**50. Runs being checked:** kept in their own section under the ranked rows, as the book has it, with a hover in plain
words (decision 1 on how much to tell):

| | English | Korean |
|---|---|---|
| Line | Being checked | 확인 중 |
| Hover | Ranks once the server has replayed it | 서버가 다시 재생해 확인하면 순위에 오릅니다 |

`book-board`, `book-board-ko`

**51. Your own rows:** gold, as today. `book-board` (Dana)

**52. A hidden run, as its player sees it:** exactly as a ranked run. Nothing in any screen may differ: shadow hiding
works only while the player can't tell (the online design, section 7).

**53. The website's leaderboards page:** the same words as the book: "Being checked", and its note "These runs would
place. Each ranks once the server has replayed it." (순위에 오를 기록들입니다. 서버가 다시 재생해 확인하면 순위에
오릅니다.) Not shot: the page is HTML, and only its note's words change.

## Decisions for the owner

Each with a recommendation and the alternative.

1. **How much "being checked" tells.** Recommended: the mark and "Ranks once the server has replayed it", no time
   promised: replays wait on the Containers' daily ceiling, so an hour can be a day. Alternative: "usually within the
   hour", or the run's place in the replay queue (a new call).
2. **SIGN OUT and DELETE ACCOUNT on medium stones** under the column (D2's character select). Recommended. Alternative:
   the five wide stones of today.
3. **A line the owner sets for a shut server** (English and Korean, on the server, no release). Recommended: players
   wait better when told until when. Alternative: the fixed line alone.
4. **A banned account's way to ask why:** "To ask why, write on the Discord." Recommended: a replay that disagrees for
   a bug of ours would ban an honest player, and bans are reversible. Alternative: say nothing, so no one learns which
   bans are waves.
5. **The Training Ground online:** recommended, played with no ticket, since it keeps nothing. Alternative: a line that
   it's offline only.
6. **Charsi's Forge online before opening day.** Recommended: Terror's players live in the Forge, and "soon" on day one
   reads as unfinished. Alternative: open without it, with 28's line.
7. **The lost connection's countdown.** Recommended: the seconds left. Alternative: "Trying to reconnect..." with no
   number.
8. **What the 10-minute pause cap counts.** Today the server counts the level-up cards and the character screen with
   the Esc menu and a hidden page; a long run's picks alone can take minutes. Recommended: the level-up cards don't
   count (they're play, and offline stops the world for them too); the Esc menu shows what's left (42).
   Alternative: count everything, and show it.
9. **A Hardcore tail that never comes** (the device lost or wiped): the design keeps the hero locked for good, and with
   one hero a class a mode that locks the class. Recommended: after 24 hours locked, the camp offers LAY TO REST, which
   buries the hero as a death (no cheat gains from it). Alternative: locked for good, as decided on 6 Nov.
10. **A release mid-run.** Today raising the minimum build refuses every batch of a run under way, so the run is lost.
    Recommended: the server lets an open run's batches, tail and end through on its own build. Alternative: keep, and
    say "A new build is out: this run ends" in the run.
11. **Unique names.** Two accounts can take the same name today. Recommended: unique names, any case, from opening day,
    when it's cheap ("That name is taken." / "이미 쓰는 이름입니다."). Alternative: shared names, told apart by their
    public pages.

## Decided in this design (the owner may veto)

- Popups for what happened, banners for what's happening; titles of two or three words in capitals.
- "Connecting..." waits 0.3 s before it shows; the ticket's wait is under the loading screen.
- NEW CODE sends again to the same address; BACK changes the address.
- The account's first opening says what online is and what carried over, in a popup of its own, once.
- Delete asks with CANCEL first; Enter and Esc cancel.
- A run ended by silence goes back to the camp.
- Turnstile's box under the panel; its theme dark.
- The unreachable, shut, signed-out, banned and full cases each say their own thing, where today several share one line.
- The desktop app's old build offers RESTART TO UPDATE, since a reload can't update it.

## The shots

`docs/design/online-screens-shots/index.html` lists every shot under its moment's name. The prototype that drew them
(a module the dev page loads by its URL, and its headless driver) isn't committed: it's a throwaway of about 550 lines.
A copy is with the session notes for HOR-7092, to shoot the next round after the owner's review.

## The owner's answer (8 Nov)

**All 11 decisions as recommended** (the owner: "Yes, all 11"): "being checked" with no time promised; SIGN OUT and
DELETE ACCOUNT on medium stones; a shut-server line the owner sets; a banned player told to ask on the Discord; the
Training Ground online with no ticket; Charsi's Forge online before opening day; the lost connection's countdown; the
level-up cards not counted in the pause cap, the Esc menu showing what's left; LAY TO REST after 24 hours for a Hardcore
hero whose tail never comes; an open run finishing on its own build across a release; unique names from opening day.
The "decided in this design" list stands. Building starts on these.
