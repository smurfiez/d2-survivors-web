// The field's reach (HOR-3421): how far from the hero monsters come in, are left behind, back off out of sight and run
// to catch up, the same on every screen. These all went by the view's own size (Game.ts layout: D2's 600 units across
// its short side, more across its long one), so a 4:3 tablet's packs came in at 540 units and a 21:9 monitor's at 817,
// against a 16:9 screen's 652: a Terror tier, a race since its waves came by kills (terrorWaves.ts), went by the screen.
//
// The field is sized by a 16:9 view of D2's 600 units, as most monitors and the harness's 1280×720 show it, so they
// play as before. D2's own 800×600 would have been nearer still, inside a
// 16:9 screen's sides: its packs would have walked in at the left and right edges. A view wider than 16:9 (an
// ultrawide, a phone's 19.5:9) brings a monster in just past its own edge where that's farther, so none appears in
// sight; and nothing vanishes or sprints in view there, its radius being the larger. Pure, for the tests.
import { SimMath } from './simMath.ts';
import { VIEW_HEIGHT } from './config.ts';

export interface ViewHalf {
  halfW: number;
  halfH: number;
}

/** The view the field is sized by: D2's 600 units tall, at 16:9. */
export const FIELD_VIEW: ViewHalf = { halfW: (VIEW_HEIGHT * 16) / 9 / 2, halfH: VIEW_HEIGHT / 2 };

/** Its radius, the hero to a corner: 612 units. */
export const FIELD_RADIUS = SimMath.hypot(FIELD_VIEW.halfW, FIELD_VIEW.halfH);

/** How far from its centre a view reaches along `angle`: where a ray from the hero leaves it. */
export function viewEdge(view: ViewHalf, angle: number) {
  const cos = Math.abs(SimMath.cos(angle));
  const sin = Math.abs(SimMath.sin(angle));
  return Math.min(cos > 1e-9 ? view.halfW / cos : Infinity, sin > 1e-9 ? view.halfH / sin : Infinity);
}

/** How far from the hero a monster comes in along `angle` (before its margin): FIELD_RADIUS, or a wider view's edge. */
export function spawnReach(view: ViewHalf, angle: number) {
  return Math.max(FIELD_RADIUS, viewEdge(view, angle));
}

/** The field's radius on `view`: FIELD_RADIUS, or a view wider than the field's own corner. */
export function fieldRadius(view: ViewHalf) {
  return Math.max(FIELD_RADIUS, SimMath.hypot(view.halfW, view.halfH));
}

/** Whether a monster `dx`, `dy` from the hero stands in the field: FIELD_VIEW, held either way, or a larger view's own. */
export function inField(view: ViewHalf, dx: number, dy: number) {
  const long = Math.max(FIELD_VIEW.halfW, view.halfW, view.halfH);
  const short = Math.max(FIELD_VIEW.halfH, Math.min(view.halfW, view.halfH));
  const [halfW, halfH] = view.halfW >= view.halfH ? [long, short] : [short, long];
  return Math.abs(dx) < halfW && Math.abs(dy) < halfH;
}
