// The dev server for a replay in Chrome (HOR-8019, chrome/run.ts): the game's own config, play.ts's Node imports
// answered by the page's (chrome/boot.ts for the headless boot, chrome/node.ts for node:*), and /play/replay.html, the
// game's page with chrome/page.ts in main.ts's place (the game's DOM, the replay's script).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import game from '../../../vite.config.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

const replayPage = (): Plugin => ({
  name: 'd2s-replay-page',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/play/replay.html')) return next();
      const html = readFileSync(here('../../../play/index.html'), 'utf8').replace('src="/src/main.ts"', 'src="/tools/replay/chrome/page.ts"');
      res.setHeader('content-type', 'text/html');
      res.end(await server.transformIndexHtml(req.url, html));
    });
  },
});

export default mergeConfig(
  game,
  defineConfig({
    plugins: [replayPage()],
    resolve: {
      alias: [
        { find: /^\.\.\/harness\/headless\/boot\.ts$/, replacement: here('./boot.ts') },
        { find: /^node:(fs|child_process|url)$/, replacement: here('./node.ts') },
      ],
    },
    server: { fs: { strict: false } },
  }),
);
