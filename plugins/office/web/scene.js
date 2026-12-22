// The 3D office. One room per project; the state says where each agent wants to be, and the people
// walk there along the aisles. Coordinates inside a room: x to the right, z towards the door.
import * as THREE from './vendor/three.js';
import { caption, nameOf, placeOf, teamOf } from './state.js';

const { OrbitControls, RoundedBoxGeometry, mergeGeometries, CSS2DRenderer, CSS2DObject } = THREE;

const COLORS = { opus: 0xe8743f, sonnet: 0x4f93ee, haiku: 0x42bd85, fable: 0xa77bee, other: 0x98a1b3 };
const SIZES = { opus: 1.18, fable: 1.18, sonnet: 1, haiku: 0.82, other: 0.95 };
const SKIN = [0xf3cfae, 0xe0ac7e, 0xb87a4e, 0x7d4e30, 0xf7dcc4];
const HAIR = [0x2b211c, 0x5b3a22, 0xb5803d, 0x8c3b22, 0x3a3f4b];
const RUGS = [0x5b7f9a, 0x8a6f9c, 0x6a9180, 0xa27a5c, 0x7681ab, 0x97716f];

const ROOM = { w: 16, back: -7, front: 7.6 };
const PITCH = { x: 19, z: 18 };
const COLUMNS = [-6.2, -3, 0, 3, 6.2]; // aisles from the back to the door
const MAIN_AISLE = -2.6;
const DOOR_AISLE = 7;
const DESK_X = [-4.5, -1.5, 1.5, 4.5];
const DESK_Z = [0.6, 3.2, 5.8];
const BOSS_X = [0, -2.8, 2.8];
const SPEED = 3.4;

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---- Places -----------------------------------------------------------------------------------
// via: the points from the place to its aisle; the last one is on the aisle.

const deskSpot = (i) => {
  const n = DESK_X.length * DESK_Z.length;
  const x = DESK_X[i % DESK_X.length] + (i >= n ? 0.55 : 0); // more agents than desks: share one
  const z = DESK_Z[Math.floor((i % n) / DESK_X.length)];
  return { key: `desk${i}`, x, z: z - 0.95, face: 0, sit: true, via: [[x, z - 1.7]] };
};
const bossSpot = (i) => {
  const x = BOSS_X[i % BOSS_X.length];
  return { key: `boss${i}`, x, z: -5.1, face: 0, sit: true, via: [[x + 1.4, -5.1], [x + 1.4, MAIN_AISLE]] };
};
const besideBoss = (i, slot) => {
  const x = BOSS_X[i % BOSS_X.length] + ((slot % 3) - 1) * 0.7;
  return { key: `report${i}-${slot}`, x, z: -3.1, face: Math.PI, via: [[x, MAIN_AISLE]] };
};
const door = () => ({ key: 'door', x: 0, z: 8.6, face: 0, via: [[0, DOOR_AISLE]] });
const row = (n, size) => (Math.floor(n / size) % 3) * 0.7; // a full place gets a second row
const PLACES = {
  library: (n) => ({ x: -6.5 + row(n, 4), z: -5.8 + (n % 4) * 0.85, face: -Math.PI / 2 }),
  servers: (n) => ({ x: 6.1 - row(n, 3), z: -4.9 + (n % 3) * 0.85, face: Math.PI / 2 }),
  web: (n) => ({ x: 4.6 + (n % 2) * 0.9, z: -5.4 + row(n, 2), face: Math.PI }),
  sofa: (n) => ({ x: 7, z: 2.2 + (n % 4) * 0.95, face: -Math.PI / 2, sit: true }),
};
function place(kind, n) {
  const spot = PLACES[kind](n);
  const via = kind === 'sofa' ? [[6.2, spot.z], [6.2, 1.5]] : [[spot.x, MAIN_AISLE]];
  return { ...spot, key: `${kind}${n}`, via };
}

function route(from, to) {
  const out = from.via, back = to.via.slice().reverse();
  const [ax, az] = out[out.length - 1], [bx, bz] = back[0];
  const middle = [];
  if (az !== bz) {
    const cost = (c) => Math.abs(ax - c) + Math.abs(bx - c);
    const column = COLUMNS.reduce((best, c) => (cost(c) < cost(best) ? c : best));
    middle.push([column, az], [column, bz]);
  }
  return [...out, ...middle, ...back, [to.x, to.z]].map(([x, z]) => new THREE.Vector3(x, 0, z));
}

// ---- Furniture --------------------------------------------------------------------------------
// Everything that does not move in a room is one mesh with vertex colors: cheap to draw.

class Furniture {
  parts = [];
  add(geometry, color, x, y, z, turn = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    if (turn) g.rotateY(turn);
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.parts.push(g);
  }
  box(color, w, h, d, x, y, z, turn = 0) {
    this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, turn);
  }
  soft(color, w, h, d, x, y, z) {
    this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3), color, x, y + h / 2, z);
  }
  tube(color, r1, r2, h, x, y, z) {
    this.add(new THREE.CylinderGeometry(r1, r2, h, 14), color, x, y + h / 2, z);
  }
  plant(x, z, size = 1) {
    this.tube(0xd8c9b2, 0.3 * size, 0.22 * size, 0.5 * size, x, 0, z);
    for (const [dx, dy, dz, r] of [[0, 1, 0, 0.42], [0.22, 0.78, 0.1, 0.3], [-0.2, 0.8, -0.12, 0.32]]) {
      this.add(new THREE.IcosahedronGeometry(r * size, 1), 0x4f8f5b, x + dx * size, dy * size, z + dz * size);
    }
  }
  mesh() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

function desk(f, x, z, { wide = 1.9, color = 0xc99a68 } = {}) {
  f.box(color, wide, 0.08, 0.9, x, 0.72, z);
  for (const side of [-1, 1]) f.box(0x59606e, 0.07, 0.72, 0.8, x + side * (wide / 2 - 0.1), 0, z);
  f.box(0x2b303b, 0.06, 0.22, 0.06, x, 0.8, z + 0.2);
  f.box(0x2b303b, 0.95, 0.5, 0.05, x, 0.94, z + 0.2);
  f.box(0xe9ebf0, 0.55, 0.03, 0.18, x, 0.8, z - 0.18);
  f.soft(0x3c4454, 0.62, 0.12, 0.6, x, 0.42, z - 0.95);
  f.soft(0x3c4454, 0.58, 0.62, 0.1, x, 0.56, z - 1.27);
  f.tube(0x59606e, 0.05, 0.22, 0.42, x, 0, z - 0.95);
}

function sign(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  let size = 92;
  do ctx.font = `700 ${size}px ui-rounded, system-ui, sans-serif`; while (ctx.measureText(text).width > 980 && (size -= 6) > 24);
  ctx.fillStyle = '#fff6e6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 512, 66);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 1), new THREE.MeshBasicMaterial({ map, transparent: true }));
  mesh.position.set(0, 2.55, ROOM.back + 0.13);
  return mesh;
}

function buildRoom(project) {
  const f = new Furniture();
  const { w, back, front } = ROOM;
  const depth = front - back, middle = (front + back) / 2;
  f.box(0xd9c3a0, w, 0.3, depth, 0, -0.3, middle);
  f.box(RUGS[hash(project) % RUGS.length], 12.4, 0.02, 8.6, 0, 0, 2.7);
  f.box(0x4b5870, w, 3.2, 0.2, 0, 0, back);
  f.box(0x56657f, 0.2, 1.1, depth, -w / 2, 0, middle);

  for (const x of BOSS_X) desk(f, x, -4.1, { wide: 2.1, color: 0x8d5b3a });
  for (const z of DESK_Z) for (const x of DESK_X) desk(f, x, z);

  // library
  for (let z = -5.8; z <= -3; z += 1.45) {
    f.box(0x7a5134, 0.5, 2.3, 1.4, -7.55, 0, z);
    for (let shelf = 0; shelf < 4; shelf++) {
      for (let b = 0; b < 8; b++) {
        const h = 0.3 + ((b * 7 + shelf * 3) % 5) * 0.03;
        f.box([0xd96f52, 0xe5b454, 0x5e9ac4, 0x77a874, 0xe9e2d3][(b + shelf * 2) % 5], 0.12, h, 0.12, -7.27, 0.2 + shelf * 0.53, z - 0.55 + b * 0.155);
      }
    }
  }
  // servers
  for (let z = -5.2; z <= -2.9; z += 1.05) f.box(0x262c38, 0.8, 2.2, 0.95, 7.4, 0, z);
  // the web kiosk: a globe
  f.tube(0x59606e, 0.35, 0.5, 0.7, 5.05, 0, -6.3);
  // sofa and coffee
  f.soft(0xd98d5b, 0.95, 0.45, 4, 7.15, 0, 3.6);
  f.soft(0xc97b4b, 0.3, 1, 4, 7.7, 0, 3.6);
  f.plant(7.3, 6.7, 1.1);
  f.plant(-7.2, 6.8, 1.2);
  f.plant(-7.2, 0.6, 1);
  f.box(0xe9e2d3, 0.7, 0.95, 1.6, -7.4, 0, 3.4);
  f.box(0x30343d, 0.4, 0.5, 0.45, -7.4, 0.95, 3.1);
  f.tube(0xffffff, 0.08, 0.06, 0.15, -7.3, 0.95, 3.8);

  const group = new THREE.Group();
  const base = f.mesh();
  const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 2), new THREE.MeshStandardMaterial({ color: 0x4aa3d8, emissive: 0x1c5f8a, flatShading: true }));
  globe.position.set(5.05, 1.25, -6.3);
  const lights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.05, 0.12), new THREE.MeshBasicMaterial(), 36);
  const at = new THREE.Matrix4();
  for (let i = 0; i < 36; i++) {
    lights.setMatrixAt(i, at.makeTranslation(6.985, 0.35 + Math.floor((i % 12) / 2) * 0.32, -5.2 + Math.floor(i / 12) * 1.05 + (i % 2 ? 0.2 : -0.2)));
    lights.setColorAt(i, new THREE.Color(0x42bd85));
  }
  group.add(base, globe, lights, sign(project));
  return { group, base, globe, lights };
}

// ---- People -----------------------------------------------------------------------------------

const shape = {
  body: new THREE.CapsuleGeometry(0.27, 0.36, 6, 14),
  head: new THREE.SphereGeometry(0.25, 20, 16),
  hair: new THREE.SphereGeometry(0.27, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
  eye: new THREE.SphereGeometry(0.032, 8, 8),
  arm: new THREE.CapsuleGeometry(0.075, 0.34, 4, 8).translate(0, -0.2, 0),
  leg: new THREE.CapsuleGeometry(0.095, 0.3, 4, 8).translate(0, -0.22, 0),
  helmet: new THREE.SphereGeometry(0.3, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  brim: new THREE.CylinderGeometry(0.37, 0.37, 0.035, 20),
  paper: new THREE.BoxGeometry(0.3, 0.02, 0.4),
};
const materials = new Map();
const paint = (color) => {
  if (!materials.has(color)) materials.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
  return materials.get(color);
};

class Person {
  constructor(agent, onSelect) {
    this.id = agent.id;
    this.boss = agent.boss;
    this.seed = hash(agent.id);
    this.root = new THREE.Group();
    const part = (geometry, color, x, y, z, parent = this.root) => {
      const mesh = new THREE.Mesh(geometry, paint(color));
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.userData.agent = agent.id;
      parent.add(mesh);
      return mesh;
    };
    const skin = SKIN[this.seed % SKIN.length];
    this.body = part(shape.body, COLORS.other, 0, 0.86, 0);
    this.head = part(shape.head, skin, 0, 1.52, 0);
    part(shape.eye, 0x20242c, -0.09, 0.03, 0.232, this.head);
    part(shape.eye, 0x20242c, 0.09, 0.03, 0.232, this.head);
    if (agent.boss) {
      part(shape.helmet, 0xffd257, 0, 0.05, 0, this.head);
      part(shape.brim, 0xffd257, 0, 0.06, 0.05, this.head);
    } else {
      part(shape.hair, HAIR[(this.seed >> 3) % HAIR.length], 0, 0.02, -0.03, this.head).rotation.x = -0.25;
    }
    this.arms = [-1, 1].map((side) => part(shape.arm, skin, side * 0.33, 1.12, 0));
    this.legs = [-1, 1].map((side) => part(shape.leg, 0x38415a, side * 0.13, 0.52, 0));
    this.paper = part(shape.paper, 0xffffff, 0, 1, 0.42);

    const tag = document.createElement('div');
    tag.append(document.createElement('b'), document.createElement('span'));
    tag.addEventListener('click', () => onSelect(this.id));
    this.tag = new CSS2DObject(tag);
    this.tag.position.y = 2.15;
    this.root.add(this.tag);

    this.path = [];
    this.errands = []; // places to visit before the normal life: the boss, the door
    this.pause = 0;
    this.phase = this.seed % 10;
    this.leaving = false;
  }

  look(state, agent, selected) {
    this.agent = agent;
    this.hasTeam = agent.boss && teamOf(state, agent).length > 0;
    this.body.material = paint(COLORS[agent.model]);
    this.root.scale.setScalar(SIZES[agent.model]);
    const [name, text] = this.tag.element.children;
    name.textContent = nameOf(agent);
    text.textContent = caption(state, agent);
    this.tag.element.className = `tag ${agent.model} ${agent.status} ${agent.boss ? 'boss' : ''} ${selected ? 'selected' : ''}`;
  }

  stand(spot) {
    this.spot = spot;
    this.path = [];
    this.root.position.set(spot.x, 0, spot.z);
    this.root.rotation.y = spot.face;
  }

  /** Where the agent's current work happens. */
  wish(home, number) {
    const { status, tool, boss } = this.agent;
    if (boss && status === 'idle') return this.hasTeam ? home : place('sofa', number);
    const kind = status === 'tool' ? placeOf(tool) : 'desk';
    if (kind !== 'desk') return place(kind, number);
    // Between two tools an agent thinks where it stands, or it would run to its desk every second.
    return status === 'thinking' && this.spot && /^(library|servers|web)/.test(this.spot.key) && this.rest < 4 ? this.spot : home;
  }

  step(dt, home, number) {
    this.phase += dt;
    const p = this.root.position;
    if (this.path.length) {
      let left = SPEED * (this.leaving ? 1.25 : 1) * dt;
      while (left > 0 && this.path.length) {
        const next = this.path[0], gap = p.distanceTo(next);
        if (gap > 0.01) this.turn(Math.atan2(next.x - p.x, next.z - p.z), dt * 12);
        if (gap <= left) {
          p.copy(next);
          this.path.shift();
          left -= gap;
        } else {
          p.lerp(next, left / gap);
          left = 0;
        }
      }
      if (!this.path.length) {
        this.pause = this.errands.length || this.leaving ? 0.9 : 1.4;
        this.rest = 0;
      }
    } else {
      this.rest = (this.rest ?? 0) + dt;
      this.pause -= dt;
      this.turn(this.spot.face, dt * 10);
      if (this.pause <= 0) {
        const target = this.errands.shift() ?? (this.leaving ? null : this.wish(home, number));
        if (!target) return false; // out of the door
        if (target.key !== this.spot.key) {
          this.path = route(this.spot, target);
          this.spot = target;
        }
      }
    }
    this.pose(dt);
    return true;
  }

  turn(angle, amount) {
    const delta = THREE.MathUtils.euclideanModulo(angle - this.root.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    this.root.rotation.y += delta * Math.min(1, amount);
  }

  pose(dt) {
    const walking = this.path.length > 0;
    const sitting = !walking && this.spot.sit;
    const { status } = this.agent;
    const swing = walking ? Math.sin(this.phase * 11) * 0.7 : 0;
    const busy = !walking && (status === 'tool' || (status === 'thinking' && this.spot.key.startsWith('desk')));
    const tap = busy ? Math.sin(this.phase * 16) * 0.12 : 0;
    const carry = this.paper.visible = walking && (this.leaving ? this.errands.length > 0 : this.fresh === true);
    if (!walking && !this.errands.length) this.fresh = false;

    const ease = (object, x) => { object.rotation.x += (x - object.rotation.x) * Math.min(1, dt * 14); };
    const lift = status === 'permission' && !walking;
    this.legs.forEach((leg, i) => ease(leg, sitting ? -1.5 : i ? -swing : swing));
    this.arms.forEach((arm, i) => {
      if (carry) ease(arm, -1.2);
      else if (lift && i === 1) ease(arm, -2.9 + Math.sin(this.phase * 6) * 0.2);
      else if (busy) ease(arm, -1.1 + (i ? tap : -tap));
      else ease(arm, i ? swing : -swing);
    });
    const height = sitting ? -0.02 : walking ? Math.abs(Math.sin(this.phase * 11)) * 0.06 : 0;
    this.root.position.y += (height - this.root.position.y) * Math.min(1, dt * 14);
    this.head.rotation.x = busy ? 0.18 : status === 'idle' ? 0.1 + Math.sin(this.phase * 1.4) * 0.06 : 0;
    this.head.rotation.y = status === 'thinking' && !walking ? Math.sin(this.phase * 0.9) * 0.35 : 0;
  }

  dispose() {
    this.tag.element.remove();
    this.root.removeFromParent();
  }
}

// ---- The office -------------------------------------------------------------------------------

export function createScene(host, onSelect) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const labels = new CSS2DRenderer();
  labels.domElement.style.pointerEvents = 'none';
  host.append(renderer.domElement, labels.domElement);

  const world = new THREE.Scene();
  world.background = new THREE.Color(0x161c2a);
  const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.35;
  controls.minDistance = 8;
  controls.maxDistance = 160;

  world.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a4054, 1.5));
  const sun = new THREE.DirectionalLight(0xffe2b8, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  world.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222b3e, roughness: 1 }));
  ground.position.y = -0.31;
  ground.receiveShadow = true;
  world.add(ground);

  const rooms = new Map(); // project -> { group, desks, bosses, ... }
  const people = new Map();
  let flight = null;

  const panelWidth = () => (host.clientWidth > 720 ? 280 : 0);
  const freeAspect = () => (host.clientWidth - panelWidth()) / host.clientHeight;
  const viewOf = (center, distance) => ({
    target: center.clone(),
    position: center.clone().add(new THREE.Vector3(0.42, 0.72, 0.9).normalize().multiplyScalar(distance)),
  });

  function layout(projects) {
    const columns = Math.ceil(Math.sqrt(projects.length));
    const rows = Math.ceil(projects.length / columns);
    projects.forEach((project, i) => {
      if (!rooms.has(project)) {
        const room = { ...buildRoom(project), seats: new Map(), bosses: new Map() };
        rooms.set(project, room);
        world.add(room.group);
      }
      const x = ((i % columns) - (columns - 1) / 2) * PITCH.x;
      const z = (Math.floor(i / columns) - (rows - 1) / 2) * PITCH.z;
      rooms.get(project).group.position.set(x, 0, z);
    });
    const size = Math.max(columns * PITCH.x, rows * PITCH.z);
    sun.position.set(-size * 0.45, size * 1.1 + 12, size * 0.55);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 1, far: size * 4 + 40 });
    sun.shadow.camera.updateProjectionMatrix();
    flight = viewOf(new THREE.Vector3(), Math.max(34, size * 1.75) * Math.max(1, 1.25 / freeAspect()));
  }

  /** The lowest free number, kept until the agent leaves. */
  function seat(map, id) {
    if (!map.has(id)) {
      const used = new Set(map.values());
      let n = 0;
      while (used.has(n)) n++;
      map.set(id, n);
    }
    return map.get(id);
  }

  const numberOf = (agent) => {
    const room = rooms.get(agent.project);
    return seat(agent.boss ? room.bosses : room.seats, agent.id);
  };
  const homeOf = (agent) => (agent.boss ? bossSpot : deskSpot)(numberOf(agent));
  const bossOf = (agent, person) => besideBoss(rooms.get(agent.project).bosses.get(`main:${agent.sid}`) ?? 0, person.seed % 3);

  let shown = '';
  function sync(state, selected, instant) {
    const projects = [...state.projects.keys()];
    if (projects.join('\n') !== shown) {
      shown = projects.join('\n');
      for (const [project, room] of rooms) {
        if (state.projects.has(project)) continue;
        for (const [id, person] of people) if (person.agent.project === project) { person.dispose(); people.delete(id); }
        room.group.removeFromParent();
        rooms.delete(project);
      }
      if (projects.length) layout(projects);
    }

    // Bosses first: a new agent walks to its boss.
    const agents = [...state.agents.values()].sort((a, b) => b.boss - a.boss);
    for (const agent of agents) {
      let person = people.get(agent.id);
      if (person && (person.leaving || person.agent.project !== agent.project)) {
        person.dispose(); // resumed while it was walking out, or its session changed folder
        people.delete(agent.id);
        person = null;
      }
      if (!person) {
        person = new Person(agent, onSelect);
        people.set(agent.id, person);
        rooms.get(agent.project).group.add(person.root);
        person.look(state, agent, false);
        if (instant) {
          person.stand(person.wish(homeOf(agent), numberOf(agent)));
        } else {
          person.stand(door());
          if (!agent.boss) {
            person.errands.push(bossOf(agent, person));
            person.fresh = true;
          }
        }
      }
      person.look(state, agent, agent.id === selected);
    }
    for (const person of people.values()) {
      if (state.agents.has(person.id) || person.leaving) continue;
      person.leaving = true;
      person.pause = 0;
      person.errands = person.boss ? [door()] : [bossOf(person.agent, person), door()];
      person.agent = { ...person.agent, status: 'done' };
      person.tag.element.lastChild.textContent = person.boss ? 'уходит' : 'сдаёт работу';
      const room = rooms.get(person.agent.project);
      room.seats.delete(person.id);
      room.bosses.delete(person.id);
    }
    for (const [project, room] of rooms) {
      room.busy = agents.some((a) => a.project === project);
      room.working = agents.some((a) => a.project === project && a.status === 'tool' && placeOf(a.tool) === 'servers');
    }
  }

  function flyTo(project) {
    const room = rooms.get(project);
    if (room) flight = viewOf(room.group.position, 34 * Math.max(1, 1.2 / freeAspect()));
  }

  // A click selects a person; the end of a drag does not.
  const ray = new THREE.Raycaster();
  let press = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { press = [e.clientX, e.clientY]; flight = null; });
  renderer.domElement.addEventListener('wheel', () => { flight = null; }, { passive: true });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) return;
    const box = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const hit = ray.intersectObjects([...people.values()].map((p) => p.root))[0];
    if (hit) onSelect(hit.object.userData.agent);
  });

  const fit = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    camera.aspect = w / h;
    // Center the picture in the free space to the right of the panel.
    camera.setViewOffset(w, h, -panelWidth() / 2, 0, w, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    labels.setSize(w, h);
  };
  new ResizeObserver(fit).observe(host);
  fit();
  camera.position.set(20, 40, 50);

  const timer = new THREE.Timer();
  const dark = new THREE.Color(0x59617a), lit = new THREE.Color(0xffffff);
  const green = new THREE.Color(0x42bd85), off = new THREE.Color(0x1d3a30);
  let blink = 0;
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.1);
    for (const [id, person] of people) {
      if (!person.step(dt, person.leaving ? null : homeOf(person.agent), person.leaving ? 0 : numberOf(person.agent))) {
        person.dispose();
        people.delete(id);
      }
    }
    blink += dt;
    const flash = blink > 0.18;
    if (flash) blink = 0;
    for (const room of rooms.values()) {
      room.base.material.color.lerp(room.busy ? lit : dark, dt * 3);
      room.globe.rotation.y += dt * 0.5;
      if (flash && (room.working || room.wasWorking)) {
        for (let i = 0; i < 36; i++) room.lights.setColorAt(i, room.working && Math.random() < 0.5 ? off : green);
        room.lights.instanceColor.needsUpdate = true;
        room.wasWorking = room.working;
      }
    }
    if (flight) {
      const k = 1 - Math.exp(-dt * 4);
      camera.position.lerp(flight.position, k);
      controls.target.lerp(flight.target, k);
      if (camera.position.distanceTo(flight.position) < 0.05) flight = null;
    }
    controls.update();
    labels.domElement.classList.toggle('far', camera.position.distanceTo(controls.target) > 48);
    renderer.render(world, camera);
    labels.render(world, camera);
  });

  return { sync, flyTo };
}
