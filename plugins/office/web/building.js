// The storey around the rooms: slab, corridors, lift hall, kitchen, gardens and the couriers.
import * as T from './vendor/three.js';
import { Batch, disposeGroup, flare, panel, random } from './art.js';
import { corridor, frontOf, BACK, HALF_WIDTH } from './layout.js';
import { mug, plant } from './room.js';
import { city, halo, tiles, wordmark } from './textures.js';

const navy = 0x20243d, iron = 0x444563, steel = 0x8f9ac2, oak = 0xd48f62, brass = 0xe9a455;
const warm = 0xffcd83, ice = 0x82eaff, mint = 0x64ffcb, coral = 0xf0704a;
const side = Math.PI / 2;
const TOP = -0.03; // the floor of the corridors

// A piece of the city behind windows. `u` shifts the picture, so that neighbours differ.
function view(group, w, x, y, z, angle, u) {
  const mesh = panel(group, city('night'), w, 4.66, x, y, z, angle);
  const uv = mesh.geometry.attributes.uv, part = Math.min(1, w / 16.3), from = (u % 1) * (1 - part);
  for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * part);
}

function slab(group, f, plan) {
  const { x1, x2, z1, z2 } = plan;
  const w = x2 - x1, d = z2 - z1, z = (z1 + z2) / 2;
  f.soft(0x1b1f38, w - 0.3, 0.6, d - 0.3, 0, -1.25, z, 0.2);
  f.box(0x8f9dff, w + 0.1, 0.07, d + 0.1, 0, -0.68, z, 0, true);
  f.soft(0x343a5c, w + 0.2, 0.58, d + 0.2, 0, -0.63, z, 0.12);
  const geometry = new T.PlaneGeometry(w, d);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 4, uv.getY(i) * d / 4);
  const floor = new T.Mesh(geometry, new T.MeshStandardMaterial({ map: tiles(), roughness: 0.62 }));
  floor.rotation.x = -side;
  floor.position.set(0, TOP, z);
  floor.receiveShadow = true;
  group.add(floor);
  const under = panel(group, halo(), w + 16, d + 16, 0, -1.3, z, 0, true);
  under.rotation.x = -side;
  under.material.color.set(0x5563d8);
  under.material.opacity = 0.3;
  under.material.blending = T.AdditiveBlending;
}

// A runner with light lines leads along every corridor and through the lift hall.
function ways(group, f, plan) {
  const { x2, z1, z2, liftX, halls } = plan;
  const lamps = [];
  const pool = (x, z, r) => lamps.push(new T.PlaneGeometry(r, r).rotateX(-side).translate(x, -0.006, z));
  const from = plan.x1 + 0.6, to = x2 - 0.9;
  for (const { lane, front, back } of halls) {
    f.box(0x2c3566, to - from, 0.02, 2.3, (from + to) / 2, TOP - 0.006, lane);
    for (const s of [-1, 1]) f.box(0xffc98f, to - from, 0.02, 0.055, (from + to) / 2, TOP - 0.002, lane + s * 1.02, 0, true);
    for (let x = from + 3; x < to; x += 6.2) pool(x, (front + back) / 2, 7.5);
  }
  const first = halls.at(-1).lane, last = halls[0].lane;
  if (first !== last) f.box(0x2c3566, 2.3, 0.02, last - first - 2.3, liftX, TOP - 0.006, (first + last) / 2);
  for (let z = z1 + 3; z < z2; z += 6.5) pool(liftX, z, 6.5);
  const mesh = new T.Mesh(T.mergeGeometries(lamps), new T.MeshBasicMaterial({ map: flare, color: 0xffc58a,
    transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending }));
  group.add(mesh);
}

function lifts(group, f, plan) {
  const { x1, z1, z2, halls } = plan;
  const x = x1 + 0.2;
  f.box(navy, 0.4, 5.3, z2 - z1, x, 0, (z1 + z2) / 2);
  f.box(iron, 0.6, 0.16, z2 - z1 + 0.1, x, 5.3, (z1 + z2) / 2);
  f.box(warm, 0.05, 0.05, z2 - z1 - 0.2, x + 0.24, 5.2, (z1 + z2) / 2, 0, true);
  halls.forEach(({ lane }, i) => {
    f.box(iron, 0.2, 3.5, 3.1, x + 0.25, 0, lane);
    for (const s of [-1, 1]) {
      f.box(steel, 0.1, 3.05, 1.22, x + 0.34, 0.06, lane + s * 0.63);
      f.box(0x6c779f, 0.03, 2.7, 0.08, x + 0.4, 0.2, lane + s * 0.3);
      f.box(warm, 0.06, 3.2, 0.06, x + 0.36, 0.02, lane + s * 1.36, 0, true);
    }
    f.box(mint, 0.06, 0.16, 0.7, x + 0.38, 3.24, lane, 0, true);
    f.box(ice, 0.05, 0.22, 0.12, x + 0.38, 1.3, lane + 1.68, 0, true);
    // Between two lifts: windows, a bench and plants.
    const next = halls[i + 1]?.lane ?? z1 - 1.5;
    const a = next + 2.3, b = lane - 2.3, middle = (a + b) / 2, length = b - a;
    if (length < 3) return;
    view(group, length, x + 0.23, 2.87, middle, side, 0.17 + i * 0.31);
    for (let z = a; z <= b + 0.01; z += length / Math.max(1, Math.round(length / 3))) f.box(navy, 0.16, 5.2, 0.12, x + 0.26, 0, z);
    f.box(navy, 0.3, 0.5, length, x + 0.3, 0, middle);
    f.soft([0x3e8f86, 0x7b6ad6, 0xd9704c][i % 3], 0.95, 0.5, 3.1, x + 1.05, 0, middle, 0.14);
    for (const s of [-1, 1]) plant(f, x + 1, 0, middle + s * 2.4, 1.15);
  });
}

// The outer walls at the back, wherever no room brings its own.
function facade(group, f, plan) {
  const back = plan.halls.length - 1;
  const z = plan.z1;
  const part = (from, to, u) => {
    const w = to - from, x = (from + to) / 2;
    f.box(navy, w, 5.27, 0.25, x, 0, z - 0.135);
    f.box(iron, w, 0.16, 0.56, x, 5.27, z);
    if (w < 2) return;
    view(group, w - 0.1, x, 2.87, z + 0.045, 0, u);
    const n = Math.round(w / 2.6);
    for (let i = 0; i <= n; i++) f.box(navy, 0.1, 5.2, 0.18, from + 0.05 + i * (w - 0.1) / n, 0, z + 0.12);
    f.box(iron, w, 0.54, 0.42, x, 0, z + 0.12);
    f.box(0x8dbdff, w, 0.055, 0.06, x, 0.48, z + 0.34, 0, true);
  };
  let from = plan.x1;
  for (const cell of plan.cells) {
    if (cell.line !== back) continue;
    if (cell.kind === 'room') {
      part(from, cell.x - HALF_WIDTH - 0.12, 0.6);
      from = cell.x + HALF_WIDTH + 0.12;
    }
  }
  part(from, plan.x2, 0.35);
}

function railing(group, f, plan) {
  const { x1, x2, z1, z2 } = plan;
  const glass = [];
  const run = (x, z, length, along) => {
    const place = (g) => (along ? g : g.rotateY(side)).translate(x, 0, z);
    glass.push(place(new T.PlaneGeometry(length, 0.95).translate(0, 0.52, 0)));
    f.box(steel, along ? length : 0.09, 0.07, along ? 0.09 : length, x, 1.02, z);
    f.box(0xa9b6ff, along ? length : 0.05, 0.03, along ? 0.05 : length, x, TOP, z, 0, true);
    const n = Math.max(1, Math.round(length / 4));
    for (let i = 0; i <= n; i++) {
      const at = (i / n - 0.5) * length;
      f.box(iron, 0.09, 1.02, 0.09, x + (along ? at : 0), 0, z + (along ? 0 : at));
    }
  };
  run((x1 + x2) / 2 + 0.2, z2 - 0.2, x2 - x1 - 0.6, true);
  run(x2 - 0.2, (z1 + z2) / 2, z2 - z1 - 0.6, false);
  group.add(new T.Mesh(T.mergeGeometries(glass), new T.MeshBasicMaterial({ color: 0xa8c4ff, transparent: true,
    opacity: 0.13, side: T.DoubleSide, depthWrite: false })));
  for (let z = z1 + 4; z < z2 - 3; z += 9) plant(f, x2 - 1.05, 0, z, 1.25, 0xf2ad68);
}

// Things along the glass walls of the corridors. The lane and the doors stay free.
function corridorProps(f, plan) {
  const rand = random(51);
  for (const cell of plan.cells) {
    const hall = plan.halls[cell.line + 1];
    if (!hall) continue;
    const z = hall.back - 0.85; // against the back wall of this cell
    const kind = Math.floor(rand() * 3);
    const x = cell.x - 4.6;
    f.soft([coral, 0x3e8f86, 0x7b6ad6][kind], 3.2, 0.5, 0.95, x, 0, z, 0.14);
    f.soft([0xf48352, 0x55b3a6, 0x9484ea][kind], 3.2, 0.62, 0.3, x, 0.38, z + 0.36, 0.12);
    plant(f, x - 2.3, 0, z, 1.2);
    if (kind === 0) {
      // Water cooler.
      f.soft(0xdfe6f5, 0.6, 1.15, 0.6, cell.x + 4.2, 0, z + 0.1, 0.08);
      f.tube(0x7cc4ff, 0.24, 0.24, 0.56, cell.x + 4.2, 1.15, z + 0.1);
      f.box(ice, 0.3, 0.07, 0.03, cell.x + 4.2, 0.92, z - 0.21, 0, true);
    } else if (kind === 1) {
      // Coffee bar.
      f.soft(navy, 2.3, 1, 0.75, cell.x + 4.6, 0, z + 0.1, 0.07);
      f.box(oak, 2.42, 0.09, 0.85, cell.x + 4.6, 1, z + 0.1);
      f.soft(0xc7c8d1, 0.8, 0.66, 0.5, cell.x + 4.2, 1.09, z + 0.16, 0.08);
      for (const dx of [0.75, 1.05]) mug(f, cell.x + 4.3 + dx, 1.09, z, dx > 1 ? coral : 0xffeac1);
    } else {
      // Printer.
      f.soft(0xd5dbea, 1.2, 1.05, 0.8, cell.x + 4.4, 0, z + 0.08, 0.09);
      f.box(0x2a3050, 1, 0.12, 0.5, cell.x + 4.4, 1.05, z + 0.08);
      f.box(mint, 0.22, 0.05, 0.03, cell.x + 4.7, 0.9, z - 0.33, 0, true);
    }
    plant(f, cell.x + 7, 0, z, 1.05, 0xf2ad68);
  }
}

function stools(f, x, z, colors) {
  f.tube(iron, 0.09, 0.42, 0.86, x, 0, z);
  f.tube(oak, 0.86, 0.82, 0.08, x, 0.86, z);
  colors.forEach((c, i) => {
    const a = i * 2 * Math.PI / colors.length + 0.5;
    f.tube(iron, 0.06, 0.2, 0.5, x + Math.cos(a) * 1.35, 0, z + Math.sin(a) * 1.35);
    f.tube(c, 0.34, 0.31, 0.14, x + Math.cos(a) * 1.35, 0.5, z + Math.sin(a) * 1.35);
  });
}

function kitchen(f, { x, z }) {
  const front = frontOf(2), at = (dx, dz) => [x + dx, z + dz];
  f.box(0x6b4a3f, 2 * HALF_WIDTH, 0.03, front - BACK - 0.3, x, TOP, z + (front + BACK) / 2);
  f.box(0x7d5848, 2 * HALF_WIDTH - 0.5, 0.012, front - BACK - 0.8, x, 0, z + (front + BACK) / 2);
  // Counter with fridges, sink and coffee machines along the back.
  let [px, pz] = at(-1.6, BACK + 0.9);
  f.soft(0x2f3a63, 10.4, 1, 1.05, px, 0, pz, 0.06);
  f.box(0xf0e3d2, 10.6, 0.1, 1.15, px, 1, pz);
  f.box(warm, 10.2, 0.05, 0.04, px, 0.86, pz + 0.54, 0, true);
  for (let i = 0; i < 6; i++) f.box(brass, 0.6, 0.05, 0.05, px - 4.2 + i * 1.7, 0.7, pz + 0.55);
  for (const dx of [-3.8, -2.5]) {
    f.soft(0xc7c8d1, 0.95, 0.75, 0.7, px + dx, 1.1, pz, 0.08);
    f.box(ice, 0.3, 0.07, 0.03, px + dx, 1.62, pz + 0.36, 0, true);
  }
  for (let i = 0; i < 5; i++) mug(f, px - 1.4 + i * 0.34, 1.1, pz + 0.1, [0xffeac1, coral, 0x4fb3a6, 0x8f80e8, 0xffd27a][i]);
  f.box(0x9aa6c8, 1.1, 0.03, 0.62, px + 1.6, 1.1, pz);
  f.tube(steel, 0.04, 0.04, 0.5, px + 1.6, 1.1, pz - 0.35);
  f.soft(coral, 0.62, 0.34, 0.4, px + 3.2, 1.1, pz, 0.1);
  plant(f, px + 4.5, 1.1, pz, 0.6);
  [px, pz] = at(5.3, BACK + 0.95);
  for (const dx of [0, 1.35]) {
    f.soft(dx ? 0xdde3f0 : 0xe9774f, 1.25, 2.5, 1.1, px + dx, 0, pz, 0.12);
    f.box(iron, 0.06, 0.8, 0.07, px + dx + 0.42, 1.2, pz + 0.57);
  }
  // The island and the tables where everybody meets.
  const [ix, iz] = at(-1.6, -2.3);
  f.soft(0x39477a, 6.4, 1, 1.3, ix, 0, iz, 0.08);
  f.box(oak, 6.8, 0.12, 1.6, ix, 1, iz);
  for (const dx of [-2.2, 0, 2.2]) {
    f.tube(iron, 0.06, 0.24, 0.66, ix + dx, 0, iz + 1.35);
    f.tube(0xf2ad68, 0.34, 0.31, 0.13, ix + dx, 0.66, iz + 1.35);
  }
  f.tube(0xffeac1, 0.42, 0.26, 0.18, ix + 1.2, 1.12, iz);
  for (const [i, c] of [0xe8503a, 0xf2bc64, 0x79b84f].entries()) f.add(new T.SphereGeometry(0.15, 10, 8), c, ix + 1.06 + i * 0.15, 1.36, iz + (i % 2) * 0.12 - 0.05);
  stools(f, ...at(-5.2, 2), [coral, 0x55b3a6, 0xf2bc64, 0x9484ea]);
  stools(f, ...at(-0.6, 2.4), [0x55b3a6, 0x9484ea, coral, 0xf2bc64]);
  // Table tennis.
  const [tx, tz] = at(4.9, 1.6);
  f.box(0x1f7f78, 2.6, 0.1, 4.6, tx, 0.86, tz);
  f.box(0xf4f7ff, 0.06, 0.012, 4.6, tx, 0.96, tz);
  f.box(0xf4f7ff, 2.7, 0.26, 0.04, tx, 0.96, tz);
  for (const a of [-1, 1]) for (const b of [-1, 1]) f.box(iron, 0.12, 0.86, 0.12, tx + a * 1.1, 0, tz + b * 1.9);
  f.tube(0xe8503a, 0.17, 0.17, 0.03, tx + 0.6, 0.96, tz + 1.3);
  f.tube(0x2b62a3, 0.17, 0.17, 0.03, tx - 0.5, 0.96, tz - 1.4);
  plant(f, ...[at(-7.4, 5)[0], 0, at(0, 5)[1]], 1.6);
  plant(f, ...[at(7.4, 5)[0], 0, at(0, 5)[1]], 1.6);
  plant(f, ...[at(-7.5, -2.4)[0], 0, at(0, -2.4)[1]], 1.25, 0xf2ad68);
}

function garden(f, { x, z }) {
  const front = frontOf(2), mid = z + (front + BACK) / 2;
  f.soft(0x2c5a4b, 2 * HALF_WIDTH - 1.6, 0.12, front - BACK - 1.6, x, TOP, mid, 0.05);
  f.box(0x8a6a50, 1.7, 0.03, front - BACK - 1.4, x, 0.09, mid);
  for (const dx of [-5.6, -3, 3, 5.6]) for (const dz of [-4.2, 0.2, 4]) {
    plant(f, x + dx, 0.08, z + dz, 1.2 + ((dx * 3 + dz * 5) % 3 + 3) % 3 * 0.35, 0x4d5a80);
  }
  for (const s of [-1, 1]) f.soft(oak, 0.8, 0.45, 3, x + s * 1.55, 0.08, mid + 0.6, 0.1);
}

export function buildStorey(plan) {
  const group = new T.Group(), left = new T.Group(), back = new T.Group();
  group.add(left, back);
  const f = new Batch();
  slab(group, f, plan);
  ways(group, f, plan);
  railing(group, f, plan);
  corridorProps(f, plan);
  for (const cell of plan.cells) {
    if (cell.kind === 'kitchen') kitchen(f, cell);
    if (cell.kind === 'garden') garden(f, cell);
  }
  f.build(group);
  // Hidden while the camera looks from behind them, like the walls of the rooms.
  lifts(left, f, plan);
  f.build(left);
  facade(back, f, plan);
  f.build(back);
  const logo = panel(group, wordmark('Agent Office', '#ff8d64'), 9.6, 2.4, 0, 0.004, plan.halls[0].back - 1.6, 0, true);
  logo.rotation.x = -side;
  return {
    group,
    update(camera) {
      left.visible = camera.position.x > plan.x1 + 0.6;
      back.visible = camera.position.z > plan.z1 + 0.4;
    },
    dispose() { disposeGroup(group); },
  };
}

// A small cart that carries parcels between the rooms. It stands for no agent.
export class Courier {
  constructor(parent, index) {
    this.group = new T.Group();
    this.side = index % 2 ? 0.45 : -0.45;
    const f = new Batch();
    f.soft(0xf1f3fb, 0.78, 0.34, 0.98, 0, 0.12, 0, 0.13);
    f.box(index % 2 ? mint : 0xffc98f, 0.8, 0.05, 1, 0, 0.24, 0, 0, true);
    f.soft(0x11192d, 0.5, 0.17, 0.06, 0, 0.24, 0.47, 0.03);
    for (const s of [-1, 1]) {
      f.box(ice, 0.08, 0.08, 0.02, s * 0.12, 0.29, 0.505, 0, true);
      for (const z of [-0.3, 0.3]) f.tube(0x171b2c, 0.14, 0.14, 0.1, s * 0.36, 0.08, z, [0, 0, side]);
    }
    f.tube(iron, 0.02, 0.02, 0.62, -0.3, 0.44, -0.4);
    f.add(new T.SphereGeometry(0.07, 10, 8), coral, -0.3, 1.08, -0.4, 0, true);
    f.build(this.group);
    this.parcel = new T.Group();
    f.soft(0xc98f5a, 0.52, 0.38, 0.52, 0, 0.47, 0.03, 0.03);
    f.box(0xf4d9ae, 0.54, 0.39, 0.09, 0, 0.466, 0.03);
    f.build(this.parcel);
    this.group.add(this.parcel);
    parent.add(this.group);
    this.path = [];
  }

  // Rooms where agents work get most of the visits.
  start(plan, busy) {
    this.plan = plan;
    this.busy = busy;
    this.at = this.pick();
    this.path = [];
    this.pause = Math.random() * 3;
    const hall = plan.halls[this.at.line];
    this.group.position.set(this.at.x, 0, hall.lane + this.side);
  }

  pick() {
    const rooms = this.plan.cells.filter((c) => c.kind !== 'garden' && c !== this.at);
    const busy = rooms.filter((c) => this.busy.has(c.room));
    const from = busy.length && Math.random() < 0.7 ? busy : rooms;
    return from[Math.floor(Math.random() * from.length)] ?? this.at;
  }

  step(dt) {
    const p = this.group.position;
    if (!this.path.length) {
      this.pause -= dt;
      if (this.pause > 0) return;
      const next = this.pick();
      const hall = this.plan.halls[next.line];
      this.path = [...corridor(this.plan, this.at, next, this.side), [next.x + 0.7, hall.front + 0.6]];
      this.at = next;
      return;
    }
    const [x, z] = this.path[0];
    const dx = x - p.x, dz = z - p.z, gap = Math.hypot(dx, dz);
    if (gap > 0.02) {
      const delta = T.MathUtils.euclideanModulo(Math.atan2(dx, dz) - this.group.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
      this.group.rotation.y += delta * Math.min(1, dt * 9);
    }
    const move = Math.min(gap, 4.2 * dt);
    if (gap > 0) {
      p.x += dx / gap * move;
      p.z += dz / gap * move;
    }
    if (gap - move < 0.01) {
      this.path.shift();
      if (!this.path.length) {
        this.pause = 1.6;
        this.parcel.visible = !this.parcel.visible;
      }
    }
  }
}
