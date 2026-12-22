import * as T from './vendor/three.js';
import { Batch, flare, glow, panel, random, THEMES } from './art.js';
import { BACK, COLUMNS, desk, DESK_TURN, frontOf, HALF_WIDTH, SEAT_X, SEAT_Z } from './layout.js';
import { city, floorMap, halo, pane, print, wordmark } from './textures.js';
import { monitor, monitorFrame } from './screen.js';

const navy = 0x20243d, iron = 0x444563, brass = 0xe9a455, oak = 0xd48f62;
const warm = 0xffcd83, ice = 0x82eaff, mint = 0x64ffcb;
const side = Math.PI / 2;
const books = [0xe06c47, 0x55afaa, 0x697ab9, 0xf2bc64, 0xbe5d61, 0xf3d9b8, 0x335278];
const signGeometry = new T.PlaneGeometry(5.06, 1.265);

const mix = (a, b, k) => new T.Color(a).lerp(new T.Color(b), k);
// Theme 0 keeps the original trims; the others pull them towards their accent.
const trim = (theme, color) => theme === THEMES[0] ? color : mix(color, theme.accent, 0.6);

export function plant(f, x, y, z, s, pot = 0xffe6c6) {
  f.tube(pot, 0.32 * s, 0.235 * s, 0.49 * s, x, y, z);
  f.tube(pot, 0.345 * s, 0.345 * s, 0.09 * s, x, y + 0.42 * s, z);
  f.tube(0x43332a, 0.292 * s, 0.292 * s, 0.025 * s, x, y + 0.5 * s, z);
  const greens = [0x1d8271, 0x53bf76, 0x3da663, 0x9acf67, 0x218466];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4;
    const h = (0.53 + (i % 5) * 0.14) * s;
    const leaf = new T.SphereGeometry(1, 6, 4).scale(0.13 * s, h * 0.58, 0.048 * s);
    leaf.translate(0, h * 0.5, 0).rotateX(1.12 - (i % 5) * 0.23).rotateY(a);
    f.add(leaf, greens[(i * 3) % 5], x, y + 0.51 * s, z);
  }
}

export function mug(f, x, y, z, color) {
  f.tube(color, 0.093, 0.084, 0.19, x, y, z);
  f.tube(0x412936, 0.076, 0.076, 0.004, x, y + 0.19, z);
  f.add(new T.TorusGeometry(0.055, 0.015, 6, 12), color, x + 0.087, y + 0.103, z);
}

// A batch with only lit parts makes one mesh.
function named(batch, group, name) {
  batch.build(group);
  group.children.at(-1).name = name;
}

function shell(group, rows, front, theme) {
  const f = new Batch();
  const width = HALF_WIDTH * 2, length = front - BACK, mid = (BACK + front) / 2;
  // The room stands on the slab of the storey (building.js), whose floor is just below this one.
  f.box(0x343550, width + 0.2, 0.2, length + 0.2, 0, -0.21, mid);
  const floor = new T.Mesh(new T.PlaneGeometry(width, length),
    new T.MeshStandardMaterial({ map: floorMap(rows, theme), roughness: 0.81 }));
  floor.rotation.x = -side;
  floor.position.z = mid;
  floor.receiveShadow = true;
  group.add(floor);
  // Placeholders: spawn() gives every room its own materials for these three.
  const margin = 2.3;
  const under = panel(group, halo(), width + margin * 2, length + margin * 2, 0, -0.023, mid, 0, true);
  under.rotation.x = -side;
  under.name = 'halo';

  // The cutaway edges and the open door to the corridor.
  f.box(iron, 0.12, 0.12, length, HALF_WIDTH, -0.025, mid);
  const edge = new Batch(), beacon = new Batch();
  edge.box(0xffffff, 0.06, 0.022, length, HALF_WIDTH - 0.12, 0.012, mid, 0, true);
  // Shown only while the room is active: a ring around the floor, and lit wall caps (below),
  // which stay visible when the rooms in front hide the floor.
  for (const s of [-1, 1]) {
    beacon.box(0xffffff, 0.18, 0.08, length + 0.7, s * (HALF_WIDTH + 0.21), -0.02, mid, 0, true);
    if (s < 0) beacon.box(0xffffff, width + 0.6, 0.08, 0.18, 0, -0.02, mid - length / 2 - 0.36, 0, true);
    beacon.box(0xffffff, 7, 0.08, 0.18, s * 4.81, -0.02, mid + length / 2 + 0.26, 0, true);
  }
  for (const dir of [-1, 1]) {
    f.box(iron, 6.92, 0.12, 0.13, 4.77 * dir, -0.025, front);
    edge.box(0xffffff, 6.84, 0.022, 0.06, 4.77 * dir, 0.012, front - 0.12, 0, true);
    f.box(navy, 0.17, 0.46, 0.23, dir * 1.24, 0, front);
    f.box(ice, 0.18, 0.09, 0.24, dir * 1.24, 0.4, front, 0, true);
  }
  named(edge, group, 'edge');
  named(beacon, group, 'beacon');
  f.build(group);

  // Both exterior walls can be hidden independently when the camera orbits behind them.
  const windows = new T.Group();
  windows.name = 'windows';
  group.add(windows);
  // At the edge of the building the wall shows the city, elsewhere it is glass towards the next corridor.
  const outside = new T.Group();
  outside.name = 'outside';
  windows.add(outside);
  f.box(navy, width + 0.25, 5.27, 0.25, 0, 0, BACK - 0.135);
  f.build(outside);
  panel(outside, city(theme.sky), width - 0.13, 4.66, 0, 2.87, BACK + 0.045);
  panel(windows, pane(), width - 0.13, 4.66, 0, 2.87, BACK + 0.05, 0, true).name = 'inside';
  for (let i = 0; i <= 8; i++) {
    const x = (i / 4 - 1) * HALF_WIDTH;
    f.box(navy, i % 4 === 0 ? 0.21 : 0.096, 5.2, 0.18, x, 0, BACK + 0.12);
    f.box(iron, 0.025, 5, 0.03, x - 0.043, 0, BACK + 0.22);
  }
  for (const y of [0.51, 4.58, 5.18]) f.box(navy, width, 0.085, 0.16, 0, y, BACK + 0.14);
  f.box(iron, width + 0.36, 0.16, 0.56, 0, 5.27, BACK);
  f.box(trim(theme, 0x999eff), width, 0.041, 0.041, 0, 5.22, BACK + 0.24, 0, true);
  f.box(iron, width, 0.54, 0.42, 0, 0, BACK + 0.12);
  f.box(trim(theme, 0x8dbdff), width, 0.055, 0.06, 0, 0.48, BACK + 0.34, 0, true);
  f.build(windows);
  beacon.box(0xffffff, width + 0.36, 0.05, 0.3, 0, 5.43, BACK, 0, true);
  named(beacon, windows, 'beacon');
}

function wall(group, f, rows, front, theme) {
  f.box(navy, 0.38, 5.28, 11.52, -8.13, 0, -0.55);
  f.box(iron, 0.56, 0.16, 11.44, -8.11, 5.28, -0.4);
  f.box(warm, 0.055, 0.048, 11.32, -7.90, 5.18, -0.48, 0, true);
  f.box(iron, 0.45, 5.3, 0.22, -8.11, 0, 5.21);
  f.box(warm, 0.06, 4.88, 0.036, -8.07, 0.21, 5.325, 0, true);
  if (rows > 2) f.box(iron, 0.15, 0.18, front - 5.3, -8.1, 0, (5.3 + front) / 2);
  for (let i = 0; i < 22; i++) f.box(theme.wall, 0.11, 5.1, 0.166, -7.87, 0, 0.015 + i * 0.233);
  f.box(0x2a2634, 0.16, 2.74, 2.23, -7.74, 2.03, 2.52);
  f.box(0xffead1, 0.12, 2.57, 2.07, -7.69, 2.12, 2.52);
  panel(group, print(), 1.86, 2.35, -7.596, 3.405, 2.52, side);
  // A small shelf beside the print.
  f.box(oak, 0.34, 0.07, 0.95, -7.65, 2.55, 4.42);
  for (let k = 0; k < 4; k++) f.box(books[(k * 2) % books.length], 0.24, 0.34 + (k % 3) * 0.07, 0.11, -7.66, 2.62, 4.08 + k * 0.125);
  plant(f, -7.63, 2.62, 4.72, 0.34, theme.cushion);
}

function library(group, f, theme) {
  const rand = random(974);
  f.box(mix(theme.wall, 0x1d1830, 0.55), 0.14, 2.98, 5.54, -7.83, 0, -2.96);
  for (let i = 0; i < 5; i++) {
    const y = 0.13 + i * 0.7;
    f.box(oak, 0.66, 0.10, 5.6, -7.60, y, -2.96);
    f.box(warm, 0.045, 0.035, 5.49, -7.34, y - 0.034, -2.96, 0, true);
    if (i === 4) continue;
    for (let j = 0; j < 3; j++) {
      const z = -5.53 + 1.82 * j;
      if ((i + j * 2) % 5 === 0) {
        f.soft(0x9494b3, 0.45, 0.43, 0.71, -7.55, y + 0.1, z + 0.38);
        f.box(navy, 0.02, 0.077, 0.22, -7.31, y + 0.34, z + 0.38);
        plant(f, -7.55, y + 0.1, z + 1.16, 0.35);
      } else {
        for (let k = 0; k < 10; k++) {
          const h = 0.29 + rand() * 0.255;
          const c = books[Math.floor(rand() * books.length)];
          const pos = z + k * 0.146;
          f.box(c, 0.35, h, 0.134, -7.5, y + 0.1, pos);
          if (rand() > 0.43) f.box(0xffdaac, 0.013, 0.036, 0.126, -7.32, y + h, pos);
        }
      }
    }
  }
  for (let k = 0; k < 4; k++) f.box(oak, 0.69, 3.04, 0.102, -7.59, 0, -5.71 + k * 1.83);
  const sign = new T.Mesh(signGeometry, new T.MeshBasicMaterial());
  sign.position.set(-7.897, 4.2, -2.95);
  sign.rotation.y = side;
  sign.name = 'sign';
  group.add(sign);
  plant(f, -7.52, 3.03, -5.36, 0.485);
  plant(f, -7.53, 3.03, -0.54, 0.45, 0xe6744c);
}

function lounge(group, f, front, theme) {
  const darker = mix(theme.sofa, 0x000000, 0.25), lighter = mix(theme.sofa, theme.cushion, 0.35);
  f.soft(darker, 1.38, 0.43, 4.1, -7.02, 0.08, 2.66, 0.15);
  f.soft(theme.sofa, 0.4, 1.22, 4.12, -7.52, 0.15, 2.66, 0.18);
  for (let i = -1; i <= 1; i++) {
    f.soft(theme.cushion, 1.05, 0.23, 1.13, -6.86, 0.36, 2.66 + i * 1.16, 0.11);
    f.soft(theme.cushion, 0.35, 0.8, 1.13, -7.32, 0.55, 2.66 + i * 1.16, 0.14, [0, 0, 0.14]);
  }
  for (const s of [-1, 1]) {
    f.soft(lighter, 1.36, 0.76, 0.32, -7, 0.23, 2.66 + s * 1.9, 0.15);
    f.soft(s < 0 ? 0xf7cb7f : 0xffdbbd, 0.3, 0.62, 0.65, -6.97, 0.59, 2.66 + s * 1.41, 0.11, [s * 0.32, 0.16, 0.3]);
  }
  f.tube(brass, 0.3, 0.36, 0.08, -6.88, 0, 0.11);
  f.tube(brass, 0.038, 0.038, 2.4, -6.88, 0, 0.11);
  f.tube(warm, 0.36, 0.51, 0.62, -6.88, 2.01, 0.11, 0, true);
  glow(group, 0xff992f, -6.7, 2.26, 0.28, 2.1, 1.98, 0.19);
  plant(f, -6.93, 0, front - 0.74, 1.31);
  plant(f, 7.12, 0, front - 0.98, 1.64);
  plant(f, -5.38, 0, -5.31, 1.30, 0xf2ad68);
  plant(f, 1.02, 0, -5.45, 1.04);

  // The front of the room: a coffee table with two poufs, and a planter bench across the door.
  const z = front - 1.2;
  f.tube(navy, 0.3, 0.34, 0.05, 3.7, 0, z);
  f.tube(iron, 0.055, 0.055, 0.4, 3.7, 0.05, z);
  f.tube(oak, 0.57, 0.54, 0.07, 3.7, 0.45, z);
  f.soft(theme.sofa, 0.36, 0.05, 0.28, 3.52, 0.52, z + 0.08, 0.02, 0.4);
  mug(f, 3.93, 0.52, z - 0.1, 0xffeac1);
  for (const x of [2.65, 4.75]) f.soft(x < 3 ? theme.sofa : theme.cushion, 0.66, 0.4, 0.66, x, 0, z, 0.17);
  f.soft(navy, 2.15, 0.34, 0.52, -3.7, 0, front - 0.72, 0.07);
  f.box(oak, 2.23, 0.07, 0.6, -3.7, 0.34, front - 0.72);
  for (const [i, x] of [-4.35, -3.7, -3.05].entries()) plant(f, x, 0.41, front - 0.72, i === 1 ? 0.5 : 0.38, theme.cushion);

  // Espresso machine, cups and grinder.
  f.soft(0x364059, 1.11, 1.01, 2.58, 7.39, 0, 0.49);
  f.soft(oak, 1.24, 0.11, 2.71, 7.39, 1, 0.49);
  for (const z of [-0.31, 0.44, 1.19]) {
    f.box(iron, 0.08, 0.8, 0.72, 6.82, 0.1, z);
    f.box(brass, 0.047, 0.05, 0.31, 6.77, 0.74, z);
  }
  f.soft(navy, 0.55, 0.83, 0.95, 7.51, 1.11, 0.19);
  f.soft(0xc7c8d1, 0.75, 0.23, 0.99, 7.37, 1.65, 0.19);
  f.box(ice, 0.025, 0.08, 0.23, 6.984, 1.73, 0.34, 0, true);
  mug(f, 7.11, 1.11, 0.14, 0xffeac1);
  mug(f, 7.25, 1.11, 0.93, theme.cushion);
  plant(f, 7.5, 1.11, 1.44, 0.52);
}

function network(group, f) {
  const lamps = new T.InstancedMesh(new T.BoxGeometry(0.125, 0.063, 0.045), new T.MeshBasicMaterial(), 81);
  const at = new T.Matrix4();
  for (let i = 0; i < 3; i++) {
    const x = 5.02 + i * 1.17;
    f.soft(navy, 1.12, 3.17, 0.94, x, 0, -5.55, 0.08);
    for (let j = 0; j < 9; j++) {
      const y = 0.24 + j * 0.305;
      f.box(0x0d1526, 0.94, 0.24, 0.095, x, y, -5.06);
      f.box(iron, 0.043, 0.21, 0.76, x + 0.563, y, -5.57);
      if (i === 2) f.box(j % 3 ? 0x70b5ff : mint, 0.04, 0.038, 0.43, x + 0.595, y + 0.11, -5.57, 0, true);
      for (let k = 0; k < 3; k++) {
        const index = i * 27 + j * 3 + k;
        lamps.setMatrixAt(index, at.makeTranslation(x - 0.27 + 0.245 * k, y + 0.114, -4.998));
        lamps.setColorAt(index, new T.Color(k === 0 ? ice : mint));
      }
    }
    f.box(ice, 0.96, 0.047, 0.06, x, 2.98, -5.064, 0, true);
  }
  group.add(lamps);
  glow(group, 0x337bff, 6.33, 1.48, -4.88, 3.6, 2.78, 0.15);

  // The outer satellite must clear the mullions even at the back of its orbit.
  const x = 2.95, z = BACK + 1.34;
  f.tube(navy, 0.68, 0.77, 0.81, x, 0, z);
  for (const y of [0.15, 0.77]) f.tube(ice, 0.76, 0.76, 0.047, x, y, z, 0, true);
  f.tube(navy, 0.696, 0.696, 0.052, x, 0.813, z);
  f.tube(0x489aff, 0.49, 0.49, 0.028, x, 0.865, z, 0, true);
  const globe = new T.Group();
  globe.position.set(x, 2.05, z);
  globe.rotation.z = 0.35;
  const wire = new T.LineSegments(new T.WireframeGeometry(new T.IcosahedronGeometry(0.78, 2)),
    new T.LineBasicMaterial({ color: ice, transparent: true, opacity: 0.43, depthWrite: false }));
  globe.add(wire);
  // Keep the sphere inside the chords of the wireframe, including their midpoints.
  const core = new Batch();
  core.add(new T.SphereGeometry(0.75, 24, 18), 0x16478e, 0, 0, 0, 0, true);
  core.add(new T.TorusGeometry(0.946, 0.015, 6, 48), mint, 0, 0, 0, [1.27, 0, 0], true);
  core.add(new T.SphereGeometry(0.065, 10, 6).translate(0.946, 0, 0), 0xffc674, 0, 0, 0, [1.27, 0, 0], true);
  core.build(globe);
  group.add(globe);
  glow(group, 0x29baff, x, 1.81, z + 0.3, 3.04, 3.04, 0.23);
  return { globe, lamps };
}

function station(f, index, theme) {
  const { x, z } = desk(index);
  const start = [f.solid.length, f.lit.length];
  const turn = (point) => point.sub(origin).applyAxisAngle(vertical, DESK_TURN).add(origin);
  const origin = new T.Vector3(x, 0, z), vertical = new T.Vector3(0, 1, 0);
  for (const s of [-1, 1]) {
    f.box(navy, 0.12, 0.82, 0.99, x + s * 1.14, 0, z);
    f.box(iron, 0.23, 0.05, 1.07, x + s * 1.14, 0, z);
  }
  f.soft(oak, 2.76, 0.14, 1.27, x, 0.71, z, 0.052);
  f.box(0xffbb73, 2.31, 0.032, 0.026, x, 0.685, z + 0.58, 0, true);
  f.box(navy, 1.59, 0.013, 0.49, x, 0.851, z + 0.341);
  f.soft(0x141627, 0.91, 0.04, 0.284, x - 0.09, 0.87, z + 0.343, 0.019);
  for (let j = 0; j < 4; j++) for (let k = 0; k < 13; k++) {
    if (j === 3 && k > 3 && k < 9) continue;
    const space = j === 3 && k === 3;
    f.box(j === 3 ? 0x99a9c5 : 0xe9e0db, space ? 0.386 : 0.055, 0.016, 0.047,
      x - 0.483 + k * 0.065 + (space ? 0.16 : 0), 0.911, z + 0.25 + j * 0.061);
  }
  f.soft(0xdae4ed, 0.118, 0.062, 0.192, x + 0.569, 0.865, z + 0.33, 0.041);
  mug(f, x + 1.034, 0.851, z + 0.35, index % 2 ? 0xf6ede1 : theme.cushion);
  if (index % 2 !== 0) plant(f, x - 1.18, 0.851, z + 0.37, 0.41);
  else {
    for (let i = 0; i < 2; i++) f.box(books[(index + i) % books.length], 0.3, 0.061, 0.38, x - 1.05, 0.852 + i * 0.06, z + 0.36, 0.08 + i * 0.16);
  }
  // Brass articulated task light.
  const lx = x + 1.19;
  f.tube(brass, 0.146, 0.16, 0.054, lx, 0.85, z - 0.425);
  f.tube(brass, 0.028, 0.028, 0.87, lx, 0.88, z - 0.425);
  f.tube(brass, 0.026, 0.026, 0.255, lx, 1.714, z - 0.355, [0.58, 0, 0]);
  f.tube(index % 2 ? theme.sofa : 0x345768, 0.096, 0.206, 0.24, lx, 1.78, z - 0.285, [-0.39, 0, -0.16]);
  f.tube(warm, 0.175, 0.16, 0.078, lx - 0.02, 1.747, z - 0.235, [-0.39, 0, -0.16], true);
  // A camera-facing flare bleeds across the LCD. Keep the light on the wood.
  const spot = turn(new T.Vector3(x + 0.929, 0.858, z + 0.14));
  const pool = new T.PlaneGeometry(0.84, 0.84).rotateX(-side).translate(spot.x, spot.y, spot.z);
  // Swivel chair.
  const cx = x + SEAT_X, cz = z + SEAT_Z;
  f.tube(iron, 0.074, 0.116, 0.48, cx, 0, cz);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4;
    f.box(navy, 0.081, 0.08, 0.446, cx + Math.sin(a) * 0.175, 0.064, cz + Math.cos(a) * 0.175, a);
  }
  f.soft(iron, 0.89, 0.157, 0.809, cx, 0.442, cz, 0.078, -0.43);
  f.soft(navy, 0.858, 0.732, 0.149, cx - 0.171, 0.561, cz + 0.38, 0.073, -0.43);
  f.soft(iron, 0.57, 0.131, 0.07, cx - 0.21, 0.948, cz + 0.45, 0.032, -0.43);
  const center = monitorFrame(f, x, z);
  for (const [i, parts] of [f.solid, f.lit].entries()) {
    for (let j = start[i]; j < parts.length; j++) parts[j].translate(-x, 0, -z).rotateY(DESK_TURN).translate(x, 0, z);
  }
  return { center: turn(center), pool };
}

export function buildRoom(rows, theme = 0) {
  const look = THEMES[theme] ?? THEMES[0];
  const group = new T.Group();
  const f = new Batch();
  const front = frontOf(rows);
  shell(group, rows, front, look);
  const left = new T.Group();
  left.name = 'left';
  group.add(left);
  const walls = new Batch();
  wall(left, walls, rows, front, look);
  library(left, walls, look);
  walls.build(left);
  walls.box(0xffffff, 0.3, 0.05, 11.44, -8.11, 5.44, -0.4, 0, true);
  named(walls, left, 'beacon');
  lounge(group, f, front, look);
  const { globe, lamps } = network(group, f);
  lamps.name = 'lights';
  globe.name = 'globe';
  const stations = Array.from({ length: rows * COLUMNS.length }, (_, i) => station(f, i, look));
  const pools = new T.Mesh(T.mergeGeometries(stations.map((s) => s.pool)), new T.MeshBasicMaterial({
    map: flare, color: 0xffc267, transparent: true, opacity: 0.34, toneMapped: false, depthWrite: false }));
  group.add(pools);
  f.build(group);

  const accent = new T.Color(look.accent), white = new T.Color(0xffffff);
  const idleEdge = mix(trim(look, 0xfaa363), 0x343550, 0.2);
  const idleGlow = mix(0x4857be, look.accent, look === THEMES[0] ? 0 : 0.55);

  // Rooms with the same footprint and theme share textures, geometry and materials.
  return {
    group,
    spawn(small, name = '') {
      const room = group.clone();
      const screens = stations.map(({ center }) => monitor(room, center, small));
      const sign = new T.MeshBasicMaterial({ map: wordmark(name, look.accent), transparent: true,
        toneMapped: false, depthWrite: false });
      const under = new T.MeshBasicMaterial({ map: halo(), transparent: true, toneMapped: false,
        depthWrite: false, blending: T.AdditiveBlending });
      const edge = new T.MeshBasicMaterial({ toneMapped: false });
      const glowPlane = room.getObjectByName('halo');
      const beacons = room.getObjectsByProperty('name', 'beacon');
      room.getObjectByName('sign').material = sign;
      glowPlane.material = under;
      for (const mesh of [room.getObjectByName('edge'), ...beacons]) mesh.material = edge;
      const lamps = room.getObjectByName('lights');
      const outside = room.getObjectByName('outside'), inside = room.getObjectByName('inside');
      inside.material.side = T.DoubleSide;
      let active = false, strength = 1;
      // Working rooms carry an accent halo and a lit platform band; the others only a soft underglow.
      // `loud` adds what must be seen from far away; up close it would be too much.
      const setActive = (value, loud = small) => {
        active = !!value;
        for (const mesh of beacons) mesh.visible = active && loud;
        glowPlane.scale.setScalar(active ? 1.07 : 1);
        // Additive and above 1: the halo of a working room saturates.
        under.color.copy(active ? accent : idleGlow).multiplyScalar(active && loud ? 1.5 : 1);
        strength = loud ? 1 : 0.6;
        under.opacity = active ? strength : 0.3;
        edge.color.copy(active ? accent : idleEdge);
      };
      setActive(false);
      return { group: room, screens, globe: room.getObjectByName('globe'), lamps,
        windows: room.getObjectByName('windows'), left: room.getObjectByName('left'),
        setActive,
        setOuter(value) {
          outside.visible = value;
          inside.visible = !value;
        },
        pulse(clock) {
          if (!active) return;
          const k = 0.5 + 0.5 * Math.sin(clock * 2);
          under.opacity = strength * (0.7 + 0.3 * k);
          edge.color.copy(accent).lerp(white, 0.3 * k);
        },
        dispose() {
          sign.map.dispose();
          for (const material of [sign, under, edge]) material.dispose();
          lamps.dispose();
        } };
    },
  };
}
