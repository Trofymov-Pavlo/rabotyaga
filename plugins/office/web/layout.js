// The same coordinates drive the furniture, monitor cameras and walking paths.
export const HALF_WIDTH = 8.2;
export const BACK = -6.4;
export const PITCH = 3.85;
export const DESK_TURN = -0.39;
export const SEAT_X = -0.46;
export const SEAT_Z = 1.02;
export const COLUMNS = [0, -3.85, 3.85];
const AISLES = [-5.8, -1.93, 1.93, 5.8];
const FIRST_AISLE = -3.96;
// Ground between two rooms of the overview. The one in depth keeps a back row clear of the walls in front of it.
const GAP_X = 3.2;
const GAP_Z = 6.5;

export const rowsFor = (seats) => Math.max(2, Math.ceil(seats / COLUMNS.length));
export const frontOf = (rows) => 6.05 + (rows - 2) * PITCH;
// Where the rooms of the overview stand, given their desk rows. The first rooms take the front row
// (largest z); a partial row goes to the back, centred. A single room stays at the origin.
export function grid(rows, cols) {
  const spots = [];
  let edge = 0;
  for (let i = 0; i < rows.length; i += cols) {
    const line = rows.slice(i, i + cols);
    const z = edge - frontOf(Math.max(...line));
    line.forEach((_, j) => spots.push({ x: (j - (line.length - 1) / 2) * (2 * HALF_WIDTH + GAP_X), z }));
    edge = z + BACK - GAP_Z;
  }
  const middle = (spots[0].z + spots.at(-1).z) / 2;
  for (const spot of spots) spot.z -= middle;
  return spots;
}

export const desk = (index) => ({
  x: COLUMNS[index % COLUMNS.length],
  z: -2.35 + Math.floor(index / COLUMNS.length) * PITCH,
});

export function home(index) {
  const { x, z } = desk(index);
  const px = x + SEAT_X * Math.cos(DESK_TURN) + SEAT_Z * Math.sin(DESK_TURN);
  const pz = z + SEAT_Z * Math.cos(DESK_TURN) - SEAT_X * Math.sin(DESK_TURN);
  return { key: 'desk' + index, x: px, z: pz, face: Math.PI - 0.43 + DESK_TURN,
    sit: true, exit: [x - 0.1, z + 1.53], via: [x - 0.1, z + 2.24] };
}

export function report(index, slot) {
  const { x, z } = desk(index);
  const px = x + (slot % 3 - 1) * 0.88;
  return { key: 'report' + index + '-' + slot, x: px, z: z - 1.13, face: 0, via: [px, z - 1.61] };
}

export function door(rows) {
  const z = frontOf(rows);
  return { key: 'door', x: 0, z: z + 0.55, face: Math.PI, via: [0, z - 2.31] };
}

export function place(kind, n) {
  const spot = (x, z, face, lane = FIRST_AISLE) => ({ key: kind + n, x, z, face, via: [x, lane] });
  const row = (width) => (Math.floor(n / width) % 2) * 0.84;
  switch (kind) {
    case 'library': return spot(-6.44 + row(4), -4.96 + (n % 4) * 1.14, -Math.PI / 2);
    case 'servers': return spot(5.15 + (n % 3) * 1.05, -4.07 + row(3), Math.PI);
    case 'web': return spot(2.26 + 1.30 * (n % 2), -3.76 + row(2), Math.PI);
    case 'sofa': return { ...spot(-7.12, 1.55 + (n % 3) * 1.16, Math.PI / 2), sit: true, exit: [-5.83, 1.55 + (n % 3) * 1.16], via: [-5.83, -0.11] };
  }
}

// Step around the back of the chair. Turn only at an aisle between two rows.
export function route(from, to) {
  const [ax, az] = from.via, [bx, bz] = to.via;
  const path = from.exit ? [from.exit, from.via] : [from.via];
  if (Math.abs(az - bz) > 0.01) {
    const cost = (x) => Math.abs(ax - x) + Math.abs(bx - x);
    const column = AISLES.reduce((best, x) => cost(x) < cost(best) ? x : best);
    path.push([column, az], [column, bz]);
  }
  path.push(to.via);
  if (to.exit) path.push(to.exit);
  path.push([to.x, to.z]);
  return path.filter(([x, z], i) => !i || x !== path[i - 1][0] || z !== path[i - 1][1]);
}

// A seat stays assigned during a walk. Vacancies are reused without moving anyone else's screen.
export class Seats {
  byId = new Map();

  update(agents) {
    const ids = new Set(agents.map((a) => a.id));
    for (const id of this.byId.keys()) if (!ids.has(id)) this.byId.delete(id);
    const used = new Set(this.byId.values());
    let next = 0;
    for (const id of ids) {
      if (this.byId.has(id)) continue;
      while (used.has(next)) next++;
      this.byId.set(id, next);
      used.add(next);
    }
    return rowsFor(Math.max(-1, ...used) + 1);
  }
}
