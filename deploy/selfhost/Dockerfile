# The online server's image for the box (HOR-8536, deploy/selfhost.md), built by deploy/selfhost/image.sh from a folder
# it stages: package.json (wrangler and Miniflare pinned to the repo's), online/dist/worker.js (node online/build.ts),
# online/selfhost.wrangler.toml, online/selfhost/serve.mjs with stalls.mjs and settle.mjs and online/migrations, and the reshard
# (tools/selfhost/reshard.ts with online/src/shards.ts). The state is the volume at /data.
FROM node:24-bookworm-slim
# workerd needs the system CA certificates for any outbound TLS (Turnstile, Resend, OAuth); the slim image has none.
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production WRANGLER_SEND_METRICS=false HOME=/tmp CI=1
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY online ./online
COPY tools ./tools
USER node
EXPOSE 8799
ENTRYPOINT ["node", "online/selfhost/serve.mjs", "--host", "127.0.0.1", "--port", "8799", "--state", "/data", "--env-file", "/run/d2s-online.env"]
