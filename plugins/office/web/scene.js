import * as T from './vendor/three.js';
import { Person } from './agent.js';
import { disposeGroup, flare, radial, random, texture } from './art.js';
import { createCamera } from './camera.js';
import { BACK, frontOf, HALF_WIDTH, Seats } from './layout.js';
import { buildRoom } from './room.js';
import { placeOf } from './state.js';

function dust(world) {
  const rand = random(789);
  const coords = [], rgb = [];
  for (let i = 0; i < 1450; i++) {
    const angle = rand() * 2 * Math.PI;
    const distance = i < 110 ? rand() * 8 : 10 + rand() * 34;
    coords.push(Math.sin(angle) * distance, i < 110 ? 0.25 + 4.7 * rand() : 12 * rand() - 9, Math.cos(angle) * distance);
    const color = new T.Color([0xffae6d, 0x7be6ff, 0x9caaff, 0xffe6bc][i % 4]);
    rgb.push(color.r, color.g, color.b);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  const points = new T.Points(geo, new T.PointsMaterial({ size: 0.165, vertexColors: true, map: flare,
    depthWrite: false, transparent: true, opacity: 0.91, blending: T.AdditiveBlending }));
  world.add(points);
  return points;
}

function lighting(world, renderer) {
  world.add(new T.HemisphereLight(0xfff0f9, 0x9993cf, 1.33));
  const rim = new T.DirectionalLight(0x9bbdff, 1.73);
  rim.position.set(1, 5, -6);
  const sun = new T.DirectionalLight(0xffdcc2, 1.58);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00029;
  sun.shadow.normalBias = 0.021;
  sun.shadow.radius = 3;
  world.add(sun, sun.target, rim);
  const lamps = [
    [0xff994a, 9, -5.68, 3.8, 0.22],
    [0xff9760, 8, -6.01, 4.21, -3.1],
    [0x4984ff, 14, 4.73, 3.78, -3.41],
    [0xf8a167, 10, 1, 4.25, 2.6],
  ].map(([color, power, x, y, z]) => {
    const light = new T.PointLight(color, power, 8);
    light.position.set(x, y, z);
    world.add(light);
    return light;
  });
  return (size, single) => {
    sun.position.set(size * 0.59, size * 1.38, size * 0.61);
    const d = size * 0.77;
    Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 0.5, far: size * 3 });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.enabled = single;
    for (const light of lamps) light.visible = single;
  };
}

export function createScene(host, callbacks) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '3D-офис. Выбери агента или его монитор.');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.shadowMap.type = T.PCFShadowMap;
  // Roll off bright highlights on lit surfaces, preserving unlit canvas colors.
  renderer.toneMapping = T.NeutralToneMapping;
  const labels = new T.CSS2DRenderer();
  labels.domElement.className = 'labels';
  host.append(canvas, labels.domElement);
  const world = new T.Scene();
  // Keep the backdrop in the WebGL canvas so recordings include the night sky.
  world.background = texture(1024, 1024, (c) => {
    c.fillStyle = '#080b14';
    c.fillRect(0, 0, 1024, 1024);
    radial(c, 612, 350, 688, '#282f56');
    radial(c, 647, 886, 546, '#24245764');
  });
  const rig = createCamera(canvas, callbacks.mode, callbacks.zoom);
  const { camera } = rig;
  const light = lighting(world, renderer);
  const motes = dust(world);
  const rooms = new Map(), templates = new Map(), people = new Map(), assignments = new Map();
  let selected, current, previousLayout, showNames = true, effects = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame, hover, press;
  const singleView = () => rooms.size === 1;

  function removeRoom(project) {
    const room = rooms.get(project);
    for (const [id, person] of people) {
      if (person.agent.project !== project) continue;
      person.dispose();
      people.delete(id);
    }
    for (const screen of room.screens) disposeGroup(screen.mesh);
    room.lamps.dispose();
    room.nameplate?.element.remove();
    room.group.removeFromParent();
    rooms.delete(project);
  }

  function show(mode = 'room', instant = false) {
    hover = null;
    const person = people.get(selected);
    if (!person || person.leaving) return rig.show(mode === 'tour' ? 'tour' : 'room', null, null, instant);
    const room = rooms.get(person.agent.project);
    rig.show(mode, person, room.screens[room.seats.byId.get(selected)], instant);
  }

  function resize(reframe = true) {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || !rooms.size) return;
    const { left, top, bottom } = callbacks.insets();
    frame = { fullWidth: w, height: h, left, top, bottom, width: Math.max(1, w - left), available: Math.max(1, h - top - bottom) };
    if (canvas.style.width !== w + 'px' || canvas.style.height !== h + 'px') renderer.setSize(w, h);
    labels.setSize(w, h);
    rig.overview(rooms.values(), frame);
    if (reframe && rig.mode !== 'free') show(rig.mode, true);
  }

  function sync(state, view, instant = false) {
    const { agents, titles, projects, project, id } = view;
    const first = !frame;
    const switched = current !== project;
    const wasSelected = selected;
    current = project;
    selected = id;
    const multiple = projects.length > 1;
    const plan = projects.map((name) => {
      if (!assignments.has(name)) assignments.set(name, new Seats());
      const seats = assignments.get(name);
      const team = agents.filter((a) => a.project === name);
      return { name, team, seats, rows: seats.update(team) };
    });
    const layout = JSON.stringify(plan.map((p) => [p.name, p.rows]));
    const changed = layout !== previousLayout;
    previousLayout = layout;
    for (const name of assignments.keys()) if (!state.projects.has(name)) assignments.delete(name);
    if (changed) {
      for (const [name, room] of rooms) {
        const planned = plan.find((p) => p.name === name);
        if (!planned || room.rows !== planned.rows || room.small !== multiple) removeRoom(name);
      }
      for (const [rows, template] of templates) {
        if (plan.some((p) => p.rows === rows)) continue;
        disposeGroup(template.group);
        templates.delete(rows);
      }
    }

    const cols = Math.ceil(Math.sqrt(plan.length)), depth = frontOf(Math.max(...plan.map((p) => p.rows))) - BACK + 3;
    const countZ = Math.ceil(plan.length / cols);
    plan.forEach(({ name, team, seats, rows }, i) => {
      const fresh = !rooms.has(name);
      if (fresh) {
        if (!templates.has(rows)) templates.set(rows, buildRoom(rows));
        const room = { ...templates.get(rows).spawn(multiple), seats, rows, small: multiple };
        if (multiple) {
          const button = document.createElement('button');
          button.className = 'tag room-name';
          button.textContent = name;
          button.onclick = () => callbacks.project(name);
          room.nameplate = new T.CSS2DObject(button);
          room.nameplate.position.set(0, 6.42, BACK);
          room.group.add(room.nameplate);
        }
        rooms.set(name, room);
        world.add(room.group);
      }
      const room = rooms.get(name);
      room.group.position.set((i % cols - (cols - 1) / 2) * 19, 0, (Math.floor(i / cols) - (countZ - 1) / 2) * depth);
      const occupied = [];
      const slots = new Map();
      for (const agent of team) {
        const index = seats.byId.get(agent.id);
        occupied[index] = agent;
        let person = people.get(agent.id);
        if (person?.leaving || (person && person.agent.project !== name)) {
          person.dispose();
          person = null;
        }
        if (!person) {
          person = new Person(agent, room.group, callbacks.select);
          people.set(agent.id, person);
        }
        const kind = agent.status === 'idle' ? 'sofa' : placeOf(agent.tool);
        const slot = slots.get(kind) || 0;
        slots.set(kind, slot + 1);
        person.update(state, agent, { title: titles.get(agent.id), selected: agent.id === id, index, slot,
          bossIndex: seats.byId.get('main:' + agent.sid) ?? 0, rows, instant: instant || (fresh && !first) });
      }
      room.screens.forEach((s, j) => s.update(state, occupied[j], titles.get(occupied[j]?.id)));
      room.working = slots.has('servers');
    });
    for (const person of people.values()) {
      if (state.agents.has(person.id) || person.leaving) continue;
      person.leave(rooms.get(person.agent.project).rows);
    }
    if (changed) {
      light(Math.max(cols * 19, countZ * depth), singleView());
      resize(false);
    }
    if (switched || first || (wasSelected && !id)) show('room', first || switched);
    else if (changed && rig.mode !== 'free') show(rig.mode);
  }

  const ray = new T.Raycaster(), cursor = new T.Vector2();
  function pick(e) {
    if (rig.mode === 'screen' || !frame) return null;
    const rect = canvas.getBoundingClientRect();
    cursor.set(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
    ray.setFromCamera(cursor, camera);
    const objects = [];
    for (const person of people.values()) if (!person.leaving) objects.push(person.body);
    for (const room of rooms.values()) for (const s of room.screens) if (s.mesh.userData.agent) objects.push(s.mesh);
    const hit = ray.intersectObjects(objects)[0];
    return hit && { id: hit.object.userData.agent, mode: hit.object.material.map ? 'screen' : 'agent' };
  }

  canvas.addEventListener('pointerdown', (e) => {
    press = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
    if (!press) rig.interrupt(true);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) {
      if (press && Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) {
        rig.interrupt(true);
        press = null;
      }
      return;
    }
    const hit = pick(e);
    hover = hit?.id;
    canvas.style.cursor = !hit ? 'grab' : hit.mode === 'screen' ? 'zoom-in' : 'pointer';
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('pointercancel', () => { press = null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) return;
    press = null;
    const hit = pick(e);
    if (hit) callbacks.select(hit.id, hit.mode);
  });
  canvas.addEventListener('wheel', () => rig.interrupt(false), { passive: true });

  const projected = new T.Vector3();
  function placeLabels() {
    const occupied = [];
    const sorted = [...people.values()];
    const priority = (p) => Number(p.selected) * 4 + Number(p.id === hover) * 2 + Number(p.agent.status === 'permission');
    sorted.sort((a, b) => priority(b) - priority(a));
    for (const p of sorted) {
      const active = p.agent.status === 'permission' || (showNames && priority(p) > 0);
      p.ring.visible = !p.leaving && (p.selected || p.id === hover);
      p.tag.visible = !p.leaving && rig.mode !== 'screen' && (active || (showNames && rig.mode !== 'agent' && (singleView() || p.agent.boss)));
      if (!p.tag.visible) continue;
      p.tag.getWorldPosition(projected).project(camera);
      const x = (1 + projected.x) * frame.fullWidth / 2, y = (1 - projected.y) * frame.height / 2;
      if (occupied.some((o) => Math.abs(x - o.x) < 103 && Math.abs(y - o.y) < 29)) p.tag.visible = false;
      else occupied.push({ x, y });
    }
  }

  new ResizeObserver(() => resize()).observe(host);
  let prev = 0, clock = 0, blink = 0;
  const green = new T.Color(0x55ffb9), blue = new T.Color(0x5ed7ff), off = new T.Color(0x174763);
  renderer.setAnimationLoop((now) => {
    if (!frame || document.hidden) { prev = 0; return; }
    // A monitoring tab can stay open all day, including on 120 Hz displays.
    const interval = effects || press ? 1000 / 60 : 1000 / 30;
    if (prev && now - prev < interval - 0.6) return;
    const dt = prev ? Math.min((now - prev) / 1000, 0.1) : 1 / 60;
    prev = now;
    if (effects) clock += dt;
    const particles = effects && rig.mode !== 'screen';
    for (const [id, person] of people) {
      if (!person.step(dt, particles)) {
        person.dispose();
        people.delete(id);
      }
    }
    rig.update(dt);
    motes.visible = particles;
    motes.rotation.y = clock * 0.014;
    motes.material.opacity = 0.84 + Math.sin(clock * 1.4) * 0.12;
    motes.position.y = Math.sin(clock * 0.51) * 0.39;
    blink += dt;
    for (const room of rooms.values()) {
      if (room.nameplate) room.nameplate.visible = showNames;
      room.windows.visible = camera.position.z > room.group.position.z + BACK + 0.37;
      room.left.visible = camera.position.x > room.group.position.x - HALF_WIDTH + 0.31;
      room.globe.rotation.y = clock * 0.47;
      room.globe.position.y = 2.05 + Math.sin(clock * 1.9) * 0.082;
      if (effects && blink > 0.22) {
        for (let i = 0; i < room.lamps.count; i++) {
          room.lamps.setColorAt(i, Math.random() < (room.working ? 0.46 : 0.1) ? off : i % 3 ? green : blue);
        }
        room.lamps.instanceColor.needsUpdate = true;
      }
    }
    if (blink > 0.22) blink = 0;
    placeLabels();
    renderer.render(world, camera);
    labels.render(world, camera);
  });

  return { sync, show, resize, zoom: rig.zoom,
    names(value) { showNames = value; },
    effects(value) { effects = value; },
  };
}
