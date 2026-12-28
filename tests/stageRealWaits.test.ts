// The stage's pages wait on the server in real time (HOR-7871, tools/stage/realWaits.ts): while a call is in flight the
// page's virtual clock is paced to real time, and free again once none is, so the server, whose clock is the page's, never
// sees minutes a real page wouldn't (on the Linux runner an honest Terror clear was unranked as "behind real time" and a
// four-times clock never ended for speed).
import { EventEmitter } from 'node:events';
import { request, createServer } from 'node:http';
import { describe, expect, it } from 'vitest';
import { realWaits, requestUrl } from '../tools/stage/realWaits.ts';

/** A stand-in for node:http: each request an emitter the test closes or fails. */
function fakeHttp() {
  const made: EventEmitter[] = [];
  return { made, module: { request: () => (made.push(new EventEmitter()), made.at(-1)!) } };
}

describe("the stage's pages wait on the server in real time", () => {
  it('paces the clock as the first call goes, and frees it once the last is answered', () => {
    const paced: boolean[] = [];
    const http = fakeHttp();
    const waits = realWaits((on) => paced.push(on), [http.module as never]);
    const m = http.module as unknown as { request(): EventEmitter };
    m.request();
    m.request();
    expect(paced).toEqual([true]);
    expect(waits.inFlight).toBe(2);
    http.made[0].emit('close');
    // One closing twice (its error, then its close) counts once.
    http.made[0].emit('close');
    expect(paced).toEqual([true]);
    http.made[1].emit('error');
    http.made[1].emit('close');
    expect(paced).toEqual([true, false]);
    expect(waits.inFlight).toBe(0);
    m.request();
    http.made[2].emit('close');
    expect(paced).toEqual([true, false, true, false]);
  });

  it('leaves a play paced throughout alone, and puts the module back', () => {
    const paced: boolean[] = [];
    const http = fakeHttp();
    const original = http.module.request;
    const waits = realWaits((on) => paced.push(on), [http.module as never]);
    waits.setPaced(true);
    (http.module as unknown as { request(): EventEmitter }).request().emit('close');
    expect(paced).toEqual([]);
    waits.restore();
    expect(http.module.request).toBe(original);
  });

  it("counts only the calls `only` names (check.ts: its server's, never its relay's to the replay service)", () => {
    const paced: boolean[] = [];
    const made: EventEmitter[] = [];
    const module = { request: (..._a: unknown[]) => (made.push(new EventEmitter()), made.at(-1)!) };
    realWaits((on) => paced.push(on), [module as never], (url) => url.startsWith('http://127.0.0.1:4000'));
    module.request({ hostname: '127.0.0.1', port: 5000, path: '/replay' }).emit('close');
    expect(paced).toEqual([]);
    module.request(new URL('http://127.0.0.1:4000/v1/run/softcore/start')).emit('close');
    expect(paced).toEqual([true, false]);
    expect(requestUrl(['http://x/y'])).toBe('http://x/y');
    expect(requestUrl([{ hostname: 'h', port: 8, path: '/p' }])).toBe('http://h:8/p');
  });

  it("holds node:http's own request for the whole process, its named import too, till restored", async () => {
    const server = createServer((_q, res) => setTimeout(() => res.end('ok'), 30));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const port = (server.address() as { port: number }).port;
    const paced: boolean[] = [];
    const waits = realWaits((on) => paced.push(on));
    try {
      // Imported by name before the wrap, as tools/replay/net.ts imports it: synced to the wrapped one.
      const { request: named } = await import('node:http');
      await new Promise<void>((done) => named(`http://127.0.0.1:${port}/`, (res) => res.resume().on('end', done)).end());
      await new Promise((done) => setTimeout(done, 10));
      expect(paced).toEqual([true, false]);
    } finally {
      waits.restore();
      server.close();
    }
    expect((await import('node:http')).request).toBe(request);
  });
});
