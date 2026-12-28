// HOR-9069, with HOR-9148 and HOR-9037 (3-5 Dec): in a Siege, the Cairn Stones' portal to Tristram, Cain freed, and
// Tristram's end closes the Siege's act with its doors (Game.ts cainGone, actCleared, siegeActDone). A door to another
// act travelled as 'act', and only the way 'back' took Tristram's map down: its walls, its burning houses, its fires'
// light and Cain's gibbet stayed over the next act's ground (Act I's grass over Act II's Rocky Waste), its walls holding
// the hero in streets no longer drawn. Leaving Tristram any way but into it takes the map and its gibbet with it.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const game = readFileSync('src/game/Game.ts', 'utf8');

/** The body of Game's method `name`. */
function method(name: string, prefix = 'private ') {
  const start = game.indexOf(`\n  ${prefix}${name}(`);
  expect(start, name).toBeGreaterThan(0);
  return game.slice(start, game.indexOf('\n  }\n', start));
}

describe("out of Tristram through a Siege's door (HOR-9069)", () => {
  test("Tristram's end in a Siege closes its act with doors, and a door travels as 'act' from Tristram", () => {
    // Cain through his portal clears Tristram as an act ...
    expect(method('cainGone')).toContain("if (this.world.tristram && !this.clearing) this.world.events.push({ type: 'actCleared' });");
    // ... which in a Siege rolls its doors, and the row of portals opens there ...
    expect(method('actCleared')).toContain('else if (world.siege) this.siegeActDone();');
    expect(method('exitsHere')).toContain('!!world.siege');
    // ... and a door goes on to its act, out of the farm Tristram is.
    expect(method('siegeDoor')).toContain("void this.travel('act', door.act);");
    expect(method('travel', 'async ')).toContain("attempt('travel: out of the farm', () => this.director.farmToAct(world, into ?? 0));");
  });

  test('the map and its gibbet go whichever way she leaves Tristram, not only back to Act I', () => {
    const travel = method('travel', 'async ');
    // Read before the director moves the world on (farmToAct drops world.tristram).
    expect(travel).toContain("const leavingTristram = to === 'back' || (!!world.tristram && to !== 'tristram');");
    expect(travel.indexOf('const leavingTristram')).toBeLessThan(travel.indexOf('this.director.farmToAct'));
    expect(travel).toContain('if (leavingTristram) this.search?.leaveTristram();');
    expect(travel).toContain("if (leavingTristram) attempt('travel: out of tristram', () => this.leaveTristramMap());");
    // Never only on the way back, as it was.
    expect(travel).not.toContain("if (to === 'back') attempt('travel: back from the farm', () => this.leaveTristramMap());");
  });

  test("leaving the map gives back the act's ground, its light and its walls", () => {
    const leave = method('leaveTristramMap');
    expect(leave).toContain('view.remove();');
    expect(leave).toContain('if (this.world?.walls === view.walls) delete this.world.walls;');
    expect(leave).toContain('this.lighting.fixed = [];');
    expect(leave).toContain('this.ground.view.visible = true;');
  });
});
