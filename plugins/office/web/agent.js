import * as T from './vendor/three.js';
import { Batch, disposeGroup, flare, hash, PALETTE, shadow } from './art.js';
import { frontOf, home, place, report, route } from './layout.js';
import { caption, placeOf, teamOf } from './state.js';

const dark = 0x18223b, white = 0xeeeef3, glass = 0x11192d;
const side = Math.PI / 2;

function part(parent, x, y, z, draw) {
  const group = new T.Group();
  const f = new Batch();
  draw(f);
  f.build(group);
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function robot(parent, agent) {
  const color = PALETTE[agent.model];
  const body = part(parent, 0, 0, 0, (f) => {
    f.soft(color, 0.674, 0.693, 0.534, 0, 0.503, 0, 0.19);
    f.tube(dark, 0.17, 0.18, 0.14, 0, 1.14, 0);
    f.soft(white, 0.576, 0.385, 0.114, 0, 0.75, 0.235, 0.053);
    f.soft(dark, 0.466, 0.411, 0.179, 0, 0.696, -0.263, 0.072);
    for (let i = 0; i < 3; i++) f.box(color, 0.229, 0.028, 0.026, 0, 0.809 + i * 0.084, -0.354, 0, true);
    for (let i = 0; i < 6; i++) f.box(color, 0.034, 0.228, 0.018, 0, 0.83, 0.296, [0, 0, i * Math.PI / 6], true);
  });
  const head = part(body, 0, 1.597, 0, (f) => {
    f.soft(white, 1.044, 0.803, 0.812, 0, -0.38, 0, 0.26);
    f.soft(dark, 0.974, 0.615, 0.261, 0, -0.301, 0.302, 0.129);
    f.soft(glass, 0.901, 0.519, 0.183, 0, -0.252, 0.373, 0.09);
    f.soft(color, 0.654, 0.217, 0.105, 0, -0.096, -0.372, 0.048);
    for (const dir of [-1, 1]) {
      f.tube(dark, 0.228, 0.228, 0.13, dir * 0.519, -0.07, 0, [0, 0, side]);
      f.tube(color, 0.183, 0.183, 0.10, dir * 0.595, -0.057, 0, [0, 0, side]);
      f.tube(white, 0.092, 0.092, 0.015, dir * 0.648, -0.013, 0, [0, 0, side], true);
    }
    if (agent.boss) {
      f.add(new T.SphereGeometry(0.55, 24, 10, 0, 2 * Math.PI, 0, side).scale(1, 0.75, 0.937), 0xffae28, 0, 0.272, 0);
      f.tube(0xffc549, 0.621, 0.616, 0.076, 0, 0.242, 0.051);
      f.soft(0xffc549, 0.148, 0.152, 0.581, 0, 0.565, 0, 0.068);
      f.soft(0xfffaeb, 0.213, 0.14, 0.062, 0, 0.365, 0.471, 0.031);
    } else {
      f.tube(dark, 0.024, 0.031, 0.205, 0.234, 0.402, 0);
      f.add(new T.SphereGeometry(0.083, 12, 8), color, 0.234, 0.641, 0, 0, true);
      f.soft(color, 0.72, 0.148, 0.649, 0, 0.302, -0.041, 0.071);
    }
  });
  const eyes = part(head, 0, 0.01, 0.462, (f) => {
    for (const dir of [-1, 1]) {
      f.add(new T.CapsuleGeometry(0.061, 0.104, 5, 10), agent.boss ? 0xffde8a : 0x91faff, dir * 0.203, 0, 0, 0, true);
    }
  });
  const arms = [], legs = [];
  for (const dir of [-1, 1]) {
    arms.push(part(body, dir * 0.405, 1.028, 0, (f) => {
      f.add(new T.CapsuleGeometry(0.109, 0.25, 4, 10), white, 0, -0.145, 0);
      f.tube(color, 0.114, 0.107, 0.108, 0, -0.298, 0);
      f.soft(dark, 0.198, 0.206, 0.221, 0, -0.494, 0, 0.079);
    }));
    legs.push(part(body, dir * 0.19, 0.592, 0, (f) => {
      f.add(new T.CapsuleGeometry(0.125, 0.266, 4, 10), dark, 0, -0.192, 0);
      f.soft(white, 0.29, 0.218, 0.392, 0, -0.575, 0.061, 0.089);
      f.soft(color, 0.298, 0.078, 0.397, 0, -0.585, 0.063, 0.036);
    }));
  }
  const task = part(body, 0, 0.92, 0.486, (f) => {
    f.soft(0xf5ebd6, 0.647, 0.395, 0.064, 0, -0.146, 0, 0.027);
    for (let i = 0; i < 3; i++) f.box(0x6683aa, 0.406 - i * 0.08, 0.029, 0.022, -0.018 - i * 0.04, 0.118 - i * 0.076, 0.034);
  });
  task.visible = false;
  return { body, head, eyes, arms, legs, task };
}

const next = new T.Vector3();
const ease = (obj, target, dt) => { obj.rotation.x += (target - obj.rotation.x) * Math.min(1, dt * 13); };

export class Person {
  constructor(agent, parent, select) {
    this.id = agent.id;
    this.seed = hash(agent.id);
    this.phase = this.seed % 127;
    this.root = new T.Group();
    parent.add(this.root);
    shadow(this.root, 0, 0.018, 0, 1.76, 1.34);
    const ring = new T.Mesh(new T.RingGeometry(0.753, 0.805, 48), new T.MeshBasicMaterial({ color: 0xffad7d }));
    ring.rotation.x = -side;
    ring.position.y = 0.035;
    this.ring = ring;
    this.root.add(ring);
    // A short, model-colored burst marks the start of a tool call.
    const sparks = new T.BufferGeometry();
    sparks.setAttribute('position', new T.BufferAttribute(new Float32Array(14 * 3), 3));
    this.sparks = new T.Points(sparks, new T.PointsMaterial({ size: 0.21, map: flare,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    this.sparks.visible = false;
    this.root.add(this.sparks);
    this.pulse = 0;
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.append(document.createElement('i'), document.createElement('b'));
    tag.onclick = () => select(this.id);
    this.tag = new T.CSS2DObject(tag);
    this.tag.position.set(0, 2.94, 0);
    this.root.add(this.tag);
    this.path = [];
    this.errands = [];
    this.rest = 0;
    this.pause = 0;
    this.raised = 0;
  }

  update(state, agent, { title, selected, index, slot, bossIndex, rows, gate, instant }) {
    if (agent.model !== this.model) {
      if (this.body) disposeGroup(this.body);
      Object.assign(this, robot(this.root, agent));
      this.model = agent.model;
      this.body.traverse((child) => { child.userData.agent = this.id; });
      this.root.scale.setScalar(agent.boss ? 1.045 : agent.model === 'haiku' ? 0.89 : 0.96);
    }
    const latest = agent.log.at(-1);
    if (this.agent && agent.status === 'tool' && latest !== this.lastEvent) this.pulse = 1;
    this.lastEvent = latest;
    this.agent = agent;
    this.hasTeam = agent.boss && teamOf(state, agent).length > 0;
    this.home = home(index);
    this.gate = gate;
    this.front = frontOf(rows);
    this.slot = slot;
    this.bossIndex = bossIndex;
    this.selected = selected;
    this.ring.visible = selected;
    this.ring.material.color.set(PALETTE[agent.model]);
    this.sparks.material.color.set(PALETTE[agent.model]);
    const tag = this.tag.element;
    tag.lastChild.textContent = title;
    tag.title = caption(state, agent);
    tag.className = ['tag', agent.model, agent.status, selected ? 'selected' : ''].join(' ');
    tag.setAttribute('aria-pressed', selected);
    if (!this.spot) {
      this.spot = instant ? this.wish() : gate;
      this.root.position.set(this.spot.x, 0, this.spot.z);
      this.root.rotation.y = this.spot.face;
      if (!instant && !agent.boss) this.errands.push(report(bossIndex, this.seed));
    }
  }

  leave() {
    this.leaving = true;
    this.agent = { ...this.agent, status: 'done' };
    this.tag.visible = this.ring.visible = false;
    this.pause = 0;
    this.errands = [this.gate];
    if (!this.agent.boss) this.errands.unshift(report(this.bossIndex, this.seed));
  }

  wish() {
    const { status, tool, boss } = this.agent;
    if (boss && status === 'idle' && !this.hasTeam) return place('sofa', this.slot);
    if (status === 'thinking' && this.spot && /^(library|servers|web)/.test(this.spot.key) && this.rest < 3) return this.spot;
    const kind = status === 'tool' ? placeOf(tool) : 'desk';
    return kind === 'desk' ? this.home : place(kind, this.slot);
  }

  step(dt, effects) {
    this.pulse = Math.max(0, this.pulse - dt * 0.86);
    this.sparks.visible = effects && this.pulse > 0;
    if (this.sparks.visible) {
      const t = 1 - this.pulse;
      const points = this.sparks.geometry.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const angle = i * 2.4 + t;
        const radius = 0.48 + 0.61 * t;
        points.setXYZ(i, radius * Math.cos(angle), 0.96 + t * (0.58 + i % 4 * 0.36), radius * Math.sin(angle));
      }
      points.needsUpdate = true;
      this.sparks.material.opacity = this.pulse;
    }
    this.phase += dt;
    const p = this.root.position;
    if (this.path.length) {
      // Nobody waits for a walk through the whole building: corridors are for running.
      const fast = p.z > this.front + 0.2;
      let left = (fast ? 10 : this.leaving ? 4.65 : 3.64) * dt;
      while (left > 0 && this.path.length) {
        const [x, z] = this.path[0];
        next.set(x, 0, z);
        const gap = p.distanceTo(next);
        if (gap > 0.01) this.turn(Math.atan2(x - p.x, z - p.z), dt * 14);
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
        this.pause = 0.73;
        this.rest = 0;
      }
    } else {
      this.rest += dt;
      this.pause -= dt;
      this.turn(this.spot.face, dt * 10);
      if (this.pause <= 0) {
        const target = this.errands.shift() ?? (this.leaving ? null : this.wish());
        if (!target) return false;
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
    const delta = T.MathUtils.euclideanModulo(angle - this.root.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
    this.root.rotation.y += delta * Math.min(1, amount);
  }

  pose(dt) {
    const walking = this.path.length > 0;
    const sitting = !walking && this.spot.sit;
    // The sofa is higher and deeper than an office chair: sit on top of it, with the legs straight.
    const sofa = this.spot.sit && this.spot.key.startsWith('sofa');
    const height = sofa && this.path.length < 2 ? 0.6 / this.root.scale.y - 0.503 : sitting ? 0.044 : 0;
    this.raised += (height - this.raised) * Math.min(1, dt * 9);
    const { status } = this.agent;
    const swing = walking ? Math.sin(this.phase * 10) * 0.71 : 0;
    const busy = !walking && (status === 'tool' || status === 'thinking');
    const tap = busy ? Math.sin(this.phase * 16) * 0.17 : 0;
    const lift = status === 'permission' && !walking;
    const carry = this.task.visible = walking && this.errands.length > 0;
    this.legs.forEach((leg, i) => ease(leg, sitting ? sofa ? -1.52 : -1.32 : i ? -swing : swing, dt));
    this.arms.forEach((arm, i) => {
      if (lift && i === 1) ease(arm, -2.91 + Math.sin(this.phase * 6) * 0.2, dt);
      else if (carry || busy) ease(arm, -1.28 + (i ? tap : -tap), dt);
      else ease(arm, i ? swing : -swing, dt);
    });
    this.body.position.y = this.raised + (walking ? Math.abs(swing) * 0.114 : Math.sin(this.phase * 2.3) * (sofa ? 0.006 : 0.016));
    this.head.rotation.x = busy ? 0.13 + tap * 0.23 : 0.02 + Math.sin(this.phase * 1.4) * 0.06;
    const desk = sitting && this.spot.key.startsWith('desk');
    const glance = desk ? status === 'idle' ? -1.49 : -0.48 * (1 + Math.cos(this.phase * 0.89)) ** 2 / 1.6 : 0;
    this.head.rotation.y += ((walking ? 0 : glance + Math.sin(this.phase * 0.77) * (busy ? 0.18 : 0.37)) - this.head.rotation.y) * Math.min(1, dt * 7);
    this.eyes.scale.y = this.phase % 4.7 < 0.14 ? 0.09 : 1;
  }

  dispose() {
    this.tag.element.remove();
    disposeGroup(this.root);
  }
}
