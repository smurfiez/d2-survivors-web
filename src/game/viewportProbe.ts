// `?vp`, or three quick taps in the top-left corner (a home-screen app always opens its start page, without the query):
// prints what the browser reports about the screen, for layouts that only go wrong on a real phone (an iPhone's Safari
// toolbars, notch and home bar can't be emulated). Read the numbers off a screenshot. Only a finger's taps count: a mouse
// clicking there to walk up-left must not open it (HOR-1157). A tap on the box closes it.

export function installViewportProbe() {
  let shown = false;
  let taps: number[] = [];
  const show = () => {
    shown = true;
    showProbe(() => (shown = false));
  };
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'touch' || e.clientX > 60 || e.clientY > 60) return;
      const now = performance.now();
      taps = [...taps.filter((t) => now - t < 1000), now];
      if (taps.length >= 3 && !shown) {
        taps = [];
        show();
      }
    },
    true,
  );
  if (new URLSearchParams(location.search).has('vp')) show();
}

function showProbe(closed: () => void) {
  // Elements sized by each CSS unit and by the safe-area insets, measured rather than guessed.
  const probe = (css: string) => {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;left:0;top:0;width:1px;visibility:hidden;pointer-events:none;${css}`;
    document.body.appendChild(el);
    return el;
  };
  const units = { '100vh': probe('height:100vh'), '100svh': probe('height:100svh'), '100lvh': probe('height:100lvh'), '100dvh': probe('height:100dvh') };
  const insets = probe(
    'height:auto;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
  );
  const box = document.createElement('pre');
  box.style.cssText =
    'position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:99999;margin:0;padding:8px 10px;background:rgb(0 0 0 / 0.85);color:#7f7;font:12px/1.35 monospace;border:1px solid #7f7;white-space:pre;cursor:pointer';
  document.body.appendChild(box);
  // Where the window's bottom edge is: anything below this line on screen is outside what the page lays out.
  const edge = document.createElement('div');
  edge.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:2px;background:#f0f;z-index:99999;pointer-events:none';
  document.body.appendChild(edge);
  const update = () => {
    const vv = window.visualViewport;
    const canvas = document.querySelector('#stage canvas')?.getBoundingClientRect();
    const cs = getComputedStyle(insets);
    const lines = [
      `standalone ${matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || ('standalone' in navigator && (navigator as { standalone?: boolean }).standalone)}`,
      `screen ${screen.width}x${screen.height} dpr ${devicePixelRatio}`,
      `inner ${innerWidth}x${innerHeight}`,
      `client ${document.documentElement.clientWidth}x${document.documentElement.clientHeight}`,
      `visual ${vv ? `${Math.round(vv.width)}x${Math.round(vv.height)} top ${Math.round(vv.offsetTop)}` : '-'}`,
      ...Object.entries(units).map(([unit, el]) => `${unit} ${Math.round(el.getBoundingClientRect().height)}`),
      `safe t${cs.paddingTop} r${cs.paddingRight} b${cs.paddingBottom} l${cs.paddingLeft}`,
      `canvas ${canvas ? `${Math.round(canvas.width)}x${Math.round(canvas.height)} at ${Math.round(canvas.top)}` : '-'}`,
    ];
    box.textContent = lines.join('\n');
  };
  update();
  addEventListener('resize', update);
  window.visualViewport?.addEventListener('resize', update);
  const timer = setInterval(update, 1000);
  // The tap that closes it is the box's own: it doesn't reach the game underneath.
  box.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    clearInterval(timer);
    removeEventListener('resize', update);
    window.visualViewport?.removeEventListener('resize', update);
    [box, edge, insets, ...Object.values(units)].forEach((el) => el.remove());
    closed();
  });
}
