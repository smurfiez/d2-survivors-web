# The old leaderboard service: retired

The first leaderboard was a small service on the VPS (HOR-2716). It was retired on 19 December 2026. There is nothing to install or run. The boards are now the online server's, under `https://api.d2survivors.example/v1/lb` ([The boards](../docs/reference/online.md#the-boards); hiding a run: [Moderation](online.md#moderation)).

**What stays in the repo:** the rules for a legitimate run (`src/leaderboard/`), which online play uses too, and the old service's handler, `server/leaderboard.ts`, with an in-memory store. No server runs it. The tests play the rules through it, and the smoke gate serves an empty one (`tools/smoke.ts`). The rules: [docs/reference/leaderboard.md](../docs/reference/leaderboard.md).

<!-- covers:
  server/leaderboard*.ts
-->
