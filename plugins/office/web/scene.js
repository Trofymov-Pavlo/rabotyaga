import * as T from './vendor/three.js';
import { Person } from './agent.js';
import { disposeGroup, flare, radial, random, texture, themeOf } from './art.js';
import { buildStorey, Courier } from './building.js';
import { createCamera, fitStorey, roomBoxes, roomView, storeyView } from './camera.js';
import { BACK, floorplan, HALF_WIDTH, lift, Seats } from './layout.js';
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
  const sky = new T.HemisphereLight(0xfff0f9, 0x9993cf);
  const rim = new T.DirectionalLight(0x9bbdff);
  rim.position.set(1, 5, -6);
  const sun = new T.DirectionalLight(0xffdcc2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00029;
  sun.shadow.normalBias = 0.021;
  sun.shadow.radius = 3;
  world.add(sky, sun, sun.target, rim);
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
  const powers = lamps.map((light) => light.intensity);
  let goal = 0, level = null;
  const spot = new T.Vector3();
  // Moves the lamps and the shadows to one room, or turns them off for the view of the storey.
  function focus(room) {
    goal = room ? 1 : 0;
    level ??= goal;
    renderer.shadowMap.enabled = !!room;
    if (!room) return;
    const size = 19, d = size * 0.77;
    const delta = room.clone().sub(spot);
    for (const light of lamps) light.position.add(delta);
    spot.copy(room);
    sun.target.position.copy(room);
    sun.position.set(size * 0.59, size * 1.38, size * 0.61).add(room);
    Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d, near: 0.5, far: size * 3 });
    sun.shadow.camera.updateProjectionMatrix();
  }
  function update(dt) {
    level += (goal - level) * Math.min(1, dt * 4);
    lamps.forEach((light, i) => { light.intensity = powers[i] * level; });
    // The storey has no lamps in the rooms: the light from above makes up for them.
    const boost = 1.5 - 0.5 * level;
    sky.intensity = 1.33 * boost;
    rim.intensity = 1.73 * boost;
    sun.intensity = 1.58 * boost;
  }
  return { focus, update };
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
  const places = new Map();
  let selected, current, previousLayout, latest, showNames = true, effects = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame, hover, hoverRoom, press, touched = -Infinity;
  // The rooms in view.projects order, and those of them that are still to be built.
  let plan = [], queue = [];
  // The storey they stand in: its plan, and what is built of it.
  let storey, building, buildingKey, busyKey;
  const couriers = [];
  const far = (p) => p.name !== current;

  function removePeople(test) {
    for (const [id, person] of people) {
      if (!test(person)) continue;
      person.dispose();
      people.delete(id);
    }
  }

  function dropRoom(room) {
    for (const screen of room.screens) {
      screen.mesh.removeFromParent();
      screen.dispose();
    }
    room.nameplate?.element.remove();
    room.dispose();
    room.group.removeFromParent();
  }

  function position(room, p) {
    room.group.position.copy(places.get(p.name));
    room.setOuter(p.outer);
    room.boxes = roomBoxes(room.group.position, room.rows);
  }

  function nameplate(room, p) {
    if (!far(p) || !p.name) {
      room.nameplate?.removeFromParent();
      room.nameplate = room.text = null;
      return;
    }
    if (!room.nameplate) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tag room-name';
      button.append(document.createElement('b'), document.createElement('small'));
      button.onclick = () => callbacks.project(p.name);
      button.onpointerenter = () => { hoverRoom = p.name; };
      button.onpointerleave = () => { hoverRoom = null; };
      room.nameplate = new T.CSS2DObject(button);
      // On its own back wall, so that it cannot be read as the sign of a neighbouring room.
      room.nameplate.position.set(0, 4.6, BACK);
      room.group.add(room.nameplate);
    }
    const button = room.nameplate.element;
    const text = p.name + '\n' + p.note;
    if (room.text !== text) {
      button.title = button.firstChild.textContent = p.name;
      button.lastChild.textContent = p.note;
      room.text = text;
      room.size = null;
    }
    button.classList.toggle('active', p.active);
  }

  // Creates the room if it is missing or outgrown, then brings it up to date.
  function populate(p) {
    const { state, titles, first, instant } = latest;
    let room = rooms.get(p.name);
    const old = room && room.key !== p.key ? room : null;
    const fresh = !room;
    if (fresh || old) {
      if (!templates.has(p.key)) templates.set(p.key, buildRoom(p.rows, p.theme));
      room = { ...templates.get(p.key).spawn(true, p.name), key: p.key, rows: p.rows, name: p.name };
      rooms.set(p.name, room);
      world.add(room.group);
      if (old) {
        // The team stays where it stands while its room grows or shrinks around it.
        for (const person of people.values()) if (person.root.parent === old.group) room.group.add(person.root);
        dropRoom(old);
      }
    }
    room.seats = p.seats;
    position(room, p);
    room.active = p.active;
    const highlight = `${p.active} ${current === null}`;
    if (room.highlight !== highlight) {
      room.highlight = highlight;
      room.setActive(p.active, current === null);
    }
    nameplate(room, p);
    const occupied = [];
    const slots = new Map();
    for (const agent of p.team) {
      const index = p.seats.byId.get(agent.id);
      occupied[index] = agent;
      let person = people.get(agent.id);
      if (person?.leaving) {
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
      person.update(state, agent, { title: titles.get(agent.id), selected: agent.id === selected, index, slot,
        bossIndex: p.seats.byId.get('main:' + agent.sid) ?? 0, rows: p.rows, gate: p.gate, instant: instant || (fresh && !first) });
    }
    room.screens.forEach((s, j) => s.update(state, occupied[j], titles.get(occupied[j]?.id), far(p)));
  }

  // Many rooms take a while to build: spread them over frames, at least one in each.
  function build(budget) {
    const start = performance.now();
    while (queue.length) {
      populate(queue.shift());
      if (performance.now() - start > budget) break;
    }
  }

  function show(mode = 'room', instant = false) {
    hover = null;
    if (!frame) return;
    const person = people.get(selected);
    if (!person || person.leaving) return rig.show(mode === 'tour' ? 'tour' : 'room', null, null, instant);
    const room = rooms.get(person.agent.project);
    rig.show(mode, person, room.screens[room.seats.byId.get(selected)], instant);
  }

  // Tells every room of the plan its place on the storey.
  function locate() {
    plan.forEach((p, i) => {
      const cell = storey.spots[i];
      places.set(p.name, new T.Vector3(cell.x, 0, cell.z));
      p.outer = cell.line === storey.halls.length - 1;
      p.gate = lift(p.rows, storey.liftX - cell.x, storey.halls[cell.line].lane - cell.z);
    });
  }

  // Lays the storey out for the shape of the unobstructed area.
  function arrange() {
    const rows = plan.map((p) => p.rows);
    // A visit to one room must not rebuild the storey around it.
    storey = current !== null && storey ? floorplan(rows, Math.min(storey.cols, rows.length + 1))
      : fitStorey(rows, frame ?? { width: 16, height: 9, available: 9 });
    locate();
    for (const p of plan) if (rooms.get(p.name)?.key === p.key) position(rooms.get(p.name), p);
    const key = JSON.stringify([storey.cols, rows]);
    if (key !== buildingKey) {
      buildingKey = key;
      busyKey = null;
      building?.dispose();
      building = buildStorey(storey);
      world.add(building.group);
    }
    light.focus(places.get(current) ?? null);
  }

  function dispatch() {
    const busy = plan.flatMap((p, i) => p.active ? [i] : []);
    const key = busy.join();
    if (key === busyKey) return;
    const moved = busyKey === null;
    busyKey = key;
    while (couriers.length < 3) couriers.push(new Courier(world, couriers.length));
    for (const courier of couriers) {
      if (moved) courier.start(storey, new Set(busy));
      else courier.busy = new Set(busy);
    }
  }

  function resize(reframe = true) {
    if (!plan.length) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (w && h) {
      const { left, top, bottom } = callbacks.insets();
      frame = { fullWidth: w, height: h, left, top, bottom, width: Math.max(1, w - left), available: Math.max(1, h - top - bottom) };
      if (canvas.style.width !== w + 'px' || canvas.style.height !== h + 'px') renderer.setSize(w, h);
      labels.setSize(w, h);
    }
    arrange();
    // A hidden host keeps the last framing until it has a size again.
    if (!w || !h) return;
    const whole = storeyView(storey, frame);
    const own = plan.find((p) => p.name === current);
    rig.overview(own ? roomView(places.get(own.name), own.rows, frame) : whole, whole, frame);
    if (reframe && rig.mode !== 'free') show(rig.mode, true);
  }

  function sync(state, view, instant = false) {
    const { agents, titles, projects, project, id } = view;
    const first = !latest;
    const previous = current;
    const switched = !first && previous !== project;
    const wasSelected = selected;
    const subject = people.get(selected);
    current = project;
    selected = id;
    latest = { state, titles, first, instant };
    plan = projects.map(({ name, active, note }) => {
      if (!assignments.has(name)) assignments.set(name, new Seats());
      const seats = assignments.get(name);
      const team = agents.filter((a) => a.project === name);
      const rows = seats.update(team), theme = themeOf(name);
      return { name, active, note, team, seats, rows, theme, key: rows + ':' + theme };
    });
    const names = new Set(plan.map((p) => p.name));
    for (const name of assignments.keys()) if (!names.has(name) && !state.projects.has(name)) assignments.delete(name);
    for (const [name, room] of rooms) {
      if (names.has(name)) continue;
      removePeople((person) => person.agent.project === name);
      dropRoom(room);
      rooms.delete(name);
    }
    // Drop whoever still exists but has no place in this view.
    const teams = new Map(plan.flatMap((p) => p.team.map((a) => [a.id, p.name])));
    removePeople((person) => state.agents.has(person.id) && teams.get(person.id) !== person.agent.project);

    const layout = JSON.stringify([project, plan.map((p) => [p.name, p.rows])]);
    const changed = layout !== previousLayout;
    previousLayout = layout;
    // When the storey changes, the room in view keeps its place on screen.
    const anchor = rooms.get(project ?? previous);
    const before = anchor?.group.position.clone();
    if (changed) resize(false);
    else locate();
    if (changed && anchor && project !== null) rig.shift(places.get(anchor.name).clone().sub(before));
    dispatch();
    if (switched) hover = hoverRoom = null;

    queue = plan.filter((p) => !rooms.has(p.name)).sort((a, b) => b.active - a.active);
    for (const p of plan) if (rooms.has(p.name)) populate(p);
    build(60);
    // Unused templates make the way back to the overview instant, so keep some.
    for (const [key, template] of templates) {
      if (templates.size <= 16) break;
      if (plan.some((p) => p.key === key)) continue;
      disposeGroup(template.group);
      templates.delete(key);
    }
    for (const person of people.values()) {
      if (state.agents.has(person.id) || person.leaving) continue;
      person.leave();
    }

    if (switched || first || (wasSelected && !id)) show('room', first);
    else if (rig.mode !== 'free' && (changed || (subject && subject !== people.get(id)))) show(rig.mode);
  }

  const ray = new T.Raycaster(), cursor = new T.Vector2(), point = new T.Vector3();
  function pick(e) {
    if (rig.mode === 'screen' || !frame) return null;
    const rect = canvas.getBoundingClientRect();
    cursor.set(2 * (e.clientX - rect.left) / rect.width - 1, 1 - 2 * (e.clientY - rect.top) / rect.height);
    ray.setFromCamera(cursor, camera);
    const objects = [];
    for (const person of people.values()) if (!person.leaving) objects.push(person.body);
    for (const room of rooms.values()) for (const s of room.screens) if (s.mesh.userData.agent) objects.push(s.mesh);
    const hit = ray.intersectObjects(objects)[0];
    if (hit) return { id: hit.object.userData.agent, mode: hit.object.material.map ? 'screen' : 'agent' };
    let found = null, nearest = Infinity;
    for (const room of rooms.values()) {
      if (!room.name || room.name === current) continue;
      for (const box of room.boxes) {
        if (!ray.ray.intersectBox(box, point)) continue;
        const distance = point.distanceToSquared(ray.ray.origin);
        if (distance < nearest) {
          nearest = distance;
          found = { room: room.name };
        }
      }
    }
    return found;
  }

  canvas.addEventListener('pointerdown', (e) => {
    touched = performance.now();
    press = e.isPrimary && e.button === 0 ? [e.clientX, e.clientY] : null;
    if (!press) rig.interrupt(true);
  });
  canvas.addEventListener('pointermove', (e) => {
    touched = performance.now();
    if (e.buttons) {
      if (press && Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) {
        rig.interrupt(true);
        press = null;
      }
      return;
    }
    const hit = pick(e);
    hover = hit?.id;
    hoverRoom = hit?.room;
    canvas.style.cursor = !hit ? 'grab' : hit.mode === 'screen' ? 'zoom-in' : 'pointer';
  });
  canvas.addEventListener('pointerleave', () => { hover = hoverRoom = null; });
  canvas.addEventListener('pointercancel', () => { press = null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) return;
    press = null;
    const hit = pick(e);
    if (hit?.room) callbacks.project(hit.room);
    else if (hit) callbacks.select(hit.id, hit.mode);
  });
  canvas.addEventListener('wheel', () => {
    touched = performance.now();
    rig.interrupt(false);
  }, { passive: true });

  const projected = new T.Vector3();
  function placeLabels() {
    const taken = [];
    // Reserves the screen area of a label, unless a more important one is already there.
    const claim = (object, width, height) => {
      object.getWorldPosition(projected).project(camera);
      const x = (1 + projected.x) * frame.fullWidth / 2, y = (1 - projected.y) * frame.height / 2;
      if (taken.some((o) => Math.abs(x - o.x) < (width + o.width) / 2 && Math.abs(y - o.y) < (height + o.height) / 2)) return false;
      taken.push({ x, y, width, height });
      return true;
    };
    const priority = (p) => Number(p.agent.status === 'permission') * 8 + Number(p.selected) * 4 + Number(p.id === hover) * 2;
    for (const p of [...people.values()].sort((a, b) => priority(b) - priority(a))) {
      const wanted = p.agent.status === 'permission' || (showNames && (priority(p) > 0 || (p.agent.project === current && rig.mode !== 'agent')));
      p.ring.visible = !p.leaving && (p.selected || p.id === hover);
      p.tag.visible = !p.leaving && rig.mode !== 'screen' && wanted && claim(p.tag, 103, 29);
    }
    const rank = (p) => Number(p.name === hoverRoom) * 2 + Number(p.active);
    for (const { name } of [...plan].sort((a, b) => rank(b) - rank(a))) {
      const room = rooms.get(name);
      if (!room?.nameplate) continue;
      const button = room.nameplate.element;
      button.classList.toggle('hover', name === hoverRoom);
      if (!room.size && button.offsetWidth) room.size = [button.offsetWidth + 4, button.offsetHeight + 2];
      const [width, height] = room.size ?? [150, 40];
      room.nameplate.visible = showNames && rig.mode !== 'screen' && rig.mode !== 'agent' && claim(room.nameplate, width, height);
    }
  }

  new ResizeObserver(() => resize()).observe(host);
  let prev = 0, clock = 0, blink = 0;
  const green = new T.Color(0x55ffb9), blue = new T.Color(0x5ed7ff), off = new T.Color(0x174763);
  renderer.setAnimationLoop((now) => {
    if (!frame || document.hidden) { prev = 0; return; }
    // A monitoring tab can stay open all day, including on 120 Hz displays. Half the rate while all is still.
    const moving = rig.moving || press || now - touched < 1500 || [...people.values()].some((p) => p.path.length);
    const interval = moving ? 1000 / 60 : 1000 / 30;
    if (prev && now - prev < interval - 0.6) return;
    const dt = prev ? Math.min((now - prev) / 1000, 0.1) : 1 / 60;
    prev = now;
    if (effects) clock += dt;
    if (queue.length) build(12);
    const particles = effects && rig.mode !== 'screen';
    for (const [id, person] of people) {
      if (!person.step(dt, particles)) {
        person.dispose();
        people.delete(id);
      }
    }
    for (const courier of couriers) {
      courier.group.visible = effects;
      if (effects) courier.step(dt);
    }
    light.update(dt);
    rig.update(dt);
    building?.update(camera);
    const own = rooms.get(current);
    motes.visible = particles;
    motes.rotation.y = clock * 0.014;
    motes.material.opacity = 0.84 + Math.sin(clock * 1.4) * 0.12;
    motes.position.y = Math.sin(clock * 0.51) * 0.39;
    blink += dt;
    for (const room of rooms.values()) {
      room.windows.visible = camera.position.z > room.group.position.z + BACK + 0.37;
      // The wall of the neighbour on the right would hide a part of the room in view.
      const beside = own && Math.abs(room.group.position.z - own.group.position.z) < 0.1
        && room.group.position.x > own.group.position.x && room.group.position.x < own.group.position.x + 2.2 * HALF_WIDTH;
      room.left.visible = !beside && camera.position.x > room.group.position.x - HALF_WIDTH + 0.31;
      room.globe.rotation.y = clock * 0.47;
      room.globe.position.y = 2.05 + Math.sin(clock * 1.9) * 0.082;
      if (!effects) continue;
      room.pulse(clock);
      // Server lamps blink where agents work, and in the room in view.
      if (blink <= 0.22 || (room !== own && !room.active)) continue;
      const busy = [...people.values()].some((p) => p.root.parent === room.group && placeOf(p.agent.tool) === 'servers');
      for (let i = 0; i < room.lamps.count; i++) {
        room.lamps.setColorAt(i, Math.random() < (busy ? 0.46 : 0.1) ? off : i % 3 ? green : blue);
      }
      room.lamps.instanceColor.needsUpdate = true;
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
