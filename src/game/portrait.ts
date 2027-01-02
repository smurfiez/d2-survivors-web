// The portrait gate (HOR-83): a phone or tablet held upright. The front end (HOR-92) and the in-run HUD (HOR-91)
// switch their layouts on this one test; desktop windows and screens held sideways keep the desktop layout.
export const PORTRAIT_QUERY = '(orientation: portrait) and (pointer: coarse)';

// The sideways-phone gate (HOR-2269): a phone held sideways, a finger for a pointer and at most 500 CSS px from top to
// bottom. It keeps the desktop layout, D2's 800×600 frame, which its height shrinks to about 0.65×; the control panel
// stays compact at that scale with 44 px tap targets on its active buttons while its left side passes touches through
// to movement, and the side panels and menus scale up for finger-sized targets (style.css html.sideways-phone,
// d2hud.ts setSidewaysScale, the front end's reach in surface.ts). A tablet held sideways is taller and keeps desktop sizes.
export const SIDEWAYS_PHONE_QUERY = '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';

const query = matchMedia(PORTRAIT_QUERY);
const sideways = matchMedia(SIDEWAYS_PHONE_QUERY);

export function isPortrait(): boolean {
  return query.matches;
}

export function isSidewaysPhone(): boolean {
  return sideways.matches;
}

/** Keeps `html.portrait` and `html.sideways-phone` in step with the gates, for CSS; installed once from main.ts. */
export function installPortrait() {
  const sync = () => {
    document.documentElement.classList.toggle('portrait', query.matches);
    document.documentElement.classList.toggle('sideways-phone', sideways.matches);
  };
  sync();
  query.addEventListener('change', sync);
  sideways.addEventListener('change', sync);
}
