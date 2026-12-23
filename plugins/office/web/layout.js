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
// One storey: neighbours share a wall, a corridor runs in front of every line of rooms, and the lift
// hall on the left joins the corridors.
const PARTITION = 0.6;
export const HALL = 5.6;
export const LIFTS = 5.4;
const TERRACE = 2.2;
const LANE = 1.7;

export const rowsFor = (seats) => Math.max(2, Math.ceil(seats / COLUMNS.length));
export const frontOf = (rows) => 6.05 + (rows - 2) * PITCH;

// The plan of the storey for rooms with the given desk rows. The first rooms take the front line
// (largest z). The kitchen is in the middle of the second line; gardens fill what is left at the back.
export function floorplan(rows, cols) {
  const cells = rows.map((r, room) => ({ kind: 'room', room, rows: r }));
  cells.splice(Math.min(rows.length, cols + (cols >> 1)), 0, { kind: 'kitchen', rows: 2 });
  while (cells.length % cols) cells.push({ kind: 'garden', rows: 2 });
  const pitch = 2 * HALF_WIDTH + PARTITION, width = cols * pitch - PARTITION;
  const x1 = -(width + LIFTS + TERRACE) / 2, x2 = -x1;
  const halls = [];
  let edge = 0;
  for (let i = 0; i < cells.length; i += cols) {
    const line = cells.slice(i, i + cols);
    const front = edge - HALL;
    const z = front - frontOf(Math.max(...line.map((c) => c.rows)));
    line.forEach((cell, j) => Object.assign(cell, { x: x1 + LIFTS + HALF_WIDTH + j * pitch, z, line: halls.length }));
    halls.push({ front, back: edge, lane: front + LANE });
    edge = z + BACK;
  }
  const middle = edge / 2;
  for (const cell of cells) cell.z -= middle;
  for (const hall of halls) for (const key of Object.keys(hall)) hall[key] -= middle;
  return { cells, halls, cols, x1, x2, z1: edge - middle, z2: -middle, liftX: x1 + LIFTS / 2,
    spots: cells.filter((c) => c.kind === 'room') };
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

// Where people come from and go to: the lift at the end of the corridor, seen from their own room.
export function lift(rows, x, z) {
  return { key: 'lift', x, z, face: Math.PI / 2, exit: [0, z], via: [0, frontOf(rows) - 2.31] };
}

// The way between two doors: along the corridor, and through the lift hall to another one.
export function corridor(plan, from, to, side = 0) {
  const a = plan.halls[from.line].lane + side, b = plan.halls[to.line].lane + side;
  const turn = from.line === to.line ? [] : [[plan.liftX + side, a], [plan.liftX + side, b]];
  return [[from.x, a], ...turn, [to.x, b]];
}

export function place(kind, n) {
  const spot = (x, z, face, lane = FIRST_AISLE) => ({ key: kind + n, x, z, face, via: [x, lane] });
  const row = (width) => (Math.floor(n / width) % 2) * 0.84;
  switch (kind) {
    case 'library': return spot(-6.44 + row(4), -4.96 + (n % 4) * 1.14, -Math.PI / 2);
    case 'servers': return spot(5.15 + (n % 3) * 1.05, -4.07 + row(3), Math.PI);
    case 'web': return spot(2.26 + 1.30 * (n % 2), -3.76 + row(2), Math.PI);
    case 'sofa': {
      // Two fit side by side in front of the back cushions. The next two stand at the espresso machine.
      const second = n % 2;
      if (n % 4 > 1) return { ...spot(6.05, second ? 1.25 : -0.15, Math.PI / 2), via: [5.8, -0.11] };
      const z = second ? 3.9 : 1.42;
      return { ...spot(-6.74, z, Math.PI / 2), sit: true, exit: [-5.83, z], via: [-5.83, -0.11] };
    }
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
