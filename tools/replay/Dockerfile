# The replay service's image (HOR-7090, tools/replay/service.ts): Node, the few packages the headless game loads
# (Vite to load a build's TypeScript, Pixi, the fonts its modules import by URL), and the service. Nothing of D2 and
# none of the game's code: each build's simulation and each sim pack come from the online server's private buckets as
# a job first needs them (online/src/replayer.ts). Runs on Cloudflare Containers (staging) or any Docker host (the VPS:
# deploy/d2s-replay.service):
#   docker build --platform linux/amd64 -t d2s-replay tools/replay
#   docker run -p 8080:8080 -e REPLAY_KEY=... -v d2s-replay:/data d2s-replay
# The packages' versions are package-lock.json's (tests/replayService.test.ts holds them together).
FROM node:24-bookworm-slim

WORKDIR /app
RUN npm install --no-save --no-audit --no-fund --omit=dev vite@8.4.6 pixi.js@8.22.0 galmuri@2.40.3 @fontsource/cinzel@5.3.0 \
  && npm cache clean --force
# The Dockerfile too: /health's `source` hashes all three (format.ts serviceSource, HOR-7845).
COPY Dockerfile service.ts format.ts /app/tools/replay/

ENV PORT=8080 REPLAY_DATA=/data
EXPOSE 8080
# The VPS's (HOR-7092, deploy/d2s-replay.service): `docker ps` says healthy while /health answers.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "/app/tools/replay/service.ts", "--node-modules", "/app/node_modules"]
