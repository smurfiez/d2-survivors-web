# Contributing

How to send a change. New here? [Start here](docs/start-here/README.md) gets the game running first.

## The rules that never bend

1. **Never commit a Blizzard file**: nothing from `public/d2/`, no MPQ, no art, sound, font or table of theirs, no screenshot of the game. `tests/noGameFiles.test.ts` catches most of it.
2. **Never commit a secret**: no key, token, password, server address or private path. They go in `.env.deploy` or on the server ([where each one goes](docs/setup/README.md)). `tests/noSecrets.test.ts` catches many. If one gets in, replace that key at once: deleting the line isn't enough, since git keeps it.
3. **Never commit a player's data**: no name, account, email, save or quoted report. Write "an honest player's run" and describe the cause.
4. **Never copy the original game's code.** Describe what Diablo II does, then write it fresh ([What D2 really does](docs/working.md#what-d2-really-does)).
5. **A person starts every release and every live change**, never a script or an AI agent by itself.

## Making a change

1. **Look for its history.** Search [the ticket index](docs/history/tickets.md), [the lessons](docs/history/lessons.md) and `git log`. Much has been tried already.
2. **Branch from `main`.** One change a branch.
3. **Ask "what does Diablo II do?"** before you design ([the project's rules](docs/working.md#the-game)).
4. **Write a test** that fails without your change.
5. **Update the docs in the same commit.** Each doc names the code it describes, and `npm run docs:affected` lists the ones your change touches ([how the docs stay alive](docs/README.md#how-the-docs-stay-alive)).
6. **Add a line for players** if they'd notice: `changes/GH-<number>.json`, named for your issue or pull request (`changes/GH-12.json`; make the folder if it isn't there), with its Korean and Chinese ([Changelog fragments](docs/release.md#changelog-fragments)).
7. **Run the checks:**

   ```bash
   npx tsc && npx tsc -p desktop && npx vitest run --maxWorkers 2
   ```

8. **Open a pull request.** Say what changed, why, and how you checked it. CI runs the same checks on a machine with no game files.

Changing the online server? Add `npx tsc -p online && npx tsc -p online/test`.

## What needs more care

| You touch | Also |
|---|---|
| Anything the simulation reads | The same inputs must still give the same game: `npm run balance:replay`, and [what it must not read](docs/reference/replay.md#the-same-at-every-tick) |
| Balance | `npm run balance:check`, and [how balance is judged](docs/working.md#class-balance) |
| The save | An old save must still load: [Saves](docs/reference/saves.md) |
| A database migration | It can't be undone on a live server. Try it on a copy first |
| Text a player reads | Every language, and [how we write](docs/writing.md) |

## The licence of what you send

Your change goes out under the project's own licence, the [D2 Survivors Community Licence 1.0](LICENSE.txt), so anyone may build on it and release it in their own version. Send only what you wrote or may share under it. For anything of someone else's, add its licence beside it and name it in [LEGAL.md](LEGAL.md).

## Using an AI assistant

Most of this code was written with one, and [AGENTS.md](AGENTS.md) holds the short rules it reads. You answer for what it writes: read the change, and run the checks yourself. Never give it a live server's keys.
