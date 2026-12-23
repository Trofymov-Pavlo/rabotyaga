// Exercise the real Three.js geometry, camera and hit testing without a display or a GPU.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../plugins/office/web/vendor/three.js';
import { BACK, corridor, floorplan, frontOf, HALF_WIDTH, home, lift, place, report, route, Seats } from '../plugins/office/web/layout.js';
import { apply, createState } from '../plugins/office/web/state.js';

test('a growing team gets unique seats and reuses holes without reassigning monitors', () => {
  const seats = new Seats();
  const team = Array.from({ length: 19 }, (_, id) => ({ id }));
  assert.equal(seats.update(team), 7);
  assert.equal(new Set(seats.byId.values()).size, team.length);
  const old = seats.byId.get(8);
  team.splice(3, 1);
  seats.update([...team.reverse(), { id: 'new' }]);
  assert.equal(seats.byId.get('new'), 3);
  assert.equal(seats.byId.get(8), old);
  assert.equal(seats.update([]), 2);
});

test('paths connect the lift, desks, architect and shared stations in both directions', () => {
  const spots = [lift(5, -20, 14), report(0, 1), home(0), home(14), ...['web', 'library', 'servers', 'sofa'].map((k) => place(k, 1))];
  for (const from of spots) for (const to of spots) {
    const path = route(from, to);
    assert.deepEqual(path.at(-1), [to.x, to.z]);
    assert.ok(path.flat().every(Number.isFinite));
    assert.deepEqual([[from.x, from.z], ...path], [[to.x, to.z], ...route(to, from)].reverse());
  }
});

test('the storey gives every room its own cell on a corridor, around one kitchen', () => {
  for (const n of [1, 2, 5, 15, 30]) for (let cols = 1; cols <= Math.min(12, n + 1); cols++) {
    const rows = Array.from({ length: n }, (_, i) => i % 4 === 1 ? 4 : 2);
    const plan = floorplan(rows, cols);
    assert.deepEqual(plan.spots.map((c) => c.room), rows.map((_, i) => i));
    assert.equal(plan.cells.filter((c) => c.kind === 'kitchen').length, 1);
    assert.equal(plan.cells.length % cols, 0);
    assert.equal(plan.spots[0].line, 0, 'the first room is in the front line');
    for (const cell of plan.cells) {
      const hall = plan.halls[cell.line];
      assert.ok(cell.x - HALF_WIDTH > plan.liftX && cell.x + HALF_WIDTH < plan.x2);
      assert.ok(cell.z + BACK > plan.z1 - 1e-9 && cell.z + frontOf(cell.rows) <= hall.front + 1e-9);
      assert.ok(hall.lane > hall.front && hall.lane < hall.back && hall.back <= plan.z2 + 1e-9);
      for (const other of plan.cells) {
        if (other === cell) continue;
        const apart = Math.abs(cell.x - other.x) > 2 * HALF_WIDTH
          || cell.z + BACK > other.z + frontOf(other.rows) || other.z + BACK > cell.z + frontOf(cell.rows);
        assert.ok(apart, JSON.stringify({ n, cols, cell, other }));
      }
    }
  }
});

test('the way between two rooms stays in the corridors and the lift hall', () => {
  const plan = floorplan([2, 4, 2, 2, 2, 2, 2], 3);
  for (const from of plan.cells) for (const to of plan.cells) {
    const path = corridor(plan, from, to, 0.45);
    assert.equal(path[0][0], from.x);
    assert.equal(path.at(-1)[0], to.x);
    path.slice(1).forEach(([x, z], i) => {
      const [px, pz] = path[i];
      assert.ok(z === pz || (x === px && x < plan.cells[0].x - HALF_WIDTH), 'depth changes only in the lift hall');
    });
  }
});

// We only need a canvas as the source for CanvasTexture. No pixels are read by these tests.
function fakeCanvas() {
  const gradient = () => ({ addColorStop() {} });
  const ctx = new Proxy({
    createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: (s) => ({ width: s.length * 22 }),
  }, { get: (target, key) => target[key] ?? (() => {}) });
  return { getContext: () => ctx };
}

test('desks in cloned rooms have independent live displays and selectable, readable bounds', async (t) => {
  globalThis.document = { createElement: fakeCanvas };
  t.after(() => { delete globalThis.document; });
  const { buildRoom } = await import('../plugins/office/web/room.js');
  const { roomView, screenNear, screenView } = await import('../plugins/office/web/camera.js');
  const template = buildRoom(2);
  const room = template.spawn(false);
  const other = template.spawn(true);
  assert.equal(room.screens.length, 6);
  const blank = room.screens[0].mesh.material.map;
  for (const screen of [...room.screens, ...other.screens]) assert.equal(screen.mesh.material.map, blank);
  const state = createState();
  const send = (ev, t, extra) => apply(state, { ev, t, sid: 'a', project: 'shop', ...extra });
  send('SessionStart', 1234);
  const display = room.screens[0];
  const update = () => display.update(state, state.agents.get('main:a'), 'Архитектор');
  update();
  assert.notEqual(display.mesh.material.map, blank);
  assert.equal(room.screens[1].mesh.material.map, blank);
  const version = display.mesh.material.map.version;
  update();
  assert.equal(display.mesh.material.map.version, version);
  send('PreToolUse', 1245, { tool: 'Read', label: 'app.js' });
  update();
  assert.ok(display.mesh.material.map.version > version);
  assert.equal(display.mesh.userData.agent, 'main:a');
  assert.equal(display.mesh.material.map.image.width, 1152);
  display.update(state, state.agents.get('main:a'), 'Архитектор', true);
  assert.equal(display.mesh.material.map.image.width, 288);
  assert.equal(other.screens[0].mesh.userData.agent, undefined);
  send('SessionEnd', 1250);
  update();
  assert.equal(display.mesh.userData.agent, undefined);
  assert.equal(display.mesh.material.map, blank);

  room.group.position.set(17, 0, -23);
  room.group.updateMatrixWorld(true);
  for (const [w, h, left, top, bottom] of [[1440, 900, 320, 73, 110], [390, 844, 0, 313, 78]]) {
    const viewport = { width: w - left, height: h, available: h - top - bottom };
    const camera = new T.PerspectiveCamera(28, w / h, 0.05, 700);
    camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
    const aim = ({ position, target }) => {
      camera.position.copy(position);
      camera.lookAt(target);
      camera.updateMatrixWorld();
    };
    const inFrame = (point) => {
      const v = point.project(camera);
      const x = (1 + v.x) * w / 2, y = (1 - v.y) * h / 2;
      assert.ok(x > left && x < w && y > top && y < h - bottom && Math.abs(v.z) < 1, JSON.stringify({ x, y, w, h }));
    };
    aim(roomView(room.group.position, 2, viewport));
    for (const x of [-HALF_WIDTH, HALF_WIDTH]) {
      inFrame(new T.Vector3(x, 5.51, BACK).add(room.group.position));
      inFrame(new T.Vector3(x, -1, frontOf(2)).add(room.group.position));
    }
    const ray = new T.Raycaster();
    for (const screen of room.screens) {
      const center = screen.mesh.getWorldPosition(new T.Vector3()).project(camera);
      ray.setFromCamera(center, camera);
      const [hit] = ray.intersectObjects(room.screens.map((s) => s.mesh));
      assert.equal(hit?.object, screen.mesh);
    }
    for (const screen of room.screens) {
      const view = screenView(screen, viewport);
      aim(view);
      camera.near = screenNear(view.distance);
      camera.updateProjectionMatrix();
      for (const x of [-0.89, 0.89]) for (const y of [-0.5, 0.5]) {
        inFrame(screen.mesh.localToWorld(new T.Vector3(x, y, 0)));
      }
    }
  }
});

test('the whole storey is in frame and no solid wall hides the floor of another', async (t) => {
  globalThis.document = { createElement: fakeCanvas };
  t.after(() => { delete globalThis.document; });
  const { fitStorey, roomBoxes, storeyView } = await import('../plugins/office/web/camera.js');
  for (const [w, h, left, top, bottom] of [[1440, 900, 320, 73, 110], [390, 844, 0, 313, 78]]) {
    const viewport = { width: w - left, height: h, available: h - top - bottom };
    for (const n of [1, 2, 5, 15, 30]) {
      const rows = Array.from({ length: n }, (_, i) => i % 4 === 1 ? 4 : 2);
      const plan = fitStorey(rows, viewport);
      const view = storeyView(plan, viewport);
      const { cols } = plan;
      const camera = new T.PerspectiveCamera(28, w / h, 0.05, 2000);
      camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
      const rooms = plan.spots.map(({ x, z }) => new T.Vector3(x, 0, z));
      for (const x of [plan.x1, plan.x2]) for (const z of [plan.z1, plan.z2]) {
        const v = new T.Vector3(x, -1, z).project(camera);
        const px = (1 + v.x) * w / 2, py = (1 - v.y) * h / 2;
        assert.ok(px > left && px < w && py > top && py < h - bottom, JSON.stringify({ n, cols, px, py, w }));
      }
      // Back walls inside the storey are glass: only the side walls hide something.
      const walls = rooms.flatMap((p, i) => roomBoxes(p, rows[i]).slice(2).map((box) => ({ box, room: i })));
      const ray = new T.Ray(), hit = new T.Vector3();
      for (const [i, place] of rooms.entries()) {
        const at = (x, y, z) => new T.Vector3(x, y, z).add(place);
        for (const x of [-HALF_WIDTH, HALF_WIDTH]) {
          for (const corner of [at(x, 5.4, BACK), at(x, -1, frontOf(rows[i]))]) {
            const v = corner.project(camera);
            const px = (1 + v.x) * w / 2, py = (1 - v.y) * h / 2;
            assert.ok(px > left && px < w && py > top && py < h - bottom, JSON.stringify({ n, cols, i, px, py, w }));
          }
        }
        // The shared wall of the right neighbour may cover a narrow strip.
        for (const x of [-7, 0, 5.4]) for (const z of [BACK + 1, 0, frontOf(rows[i])]) {
          const point = at(x, 0, z);
          const length = point.distanceTo(camera.position);
          ray.set(camera.position, point.clone().sub(camera.position).normalize());
          const hidden = walls.find((wall) => wall.room !== i && ray.intersectBox(wall.box, hit) && hit.distanceTo(camera.position) < length);
          assert.equal(hidden, undefined, JSON.stringify({ n, cols, room: i, by: hidden?.room, x, z, w }));
        }
      }
    }
  }
});

test('couriers drive from room to room without leaving the storey', async (t) => {
  globalThis.document = { createElement: fakeCanvas };
  t.after(() => { delete globalThis.document; });
  const { buildStorey, Courier } = await import('../plugins/office/web/building.js');
  const plan = floorplan([2, 2, 4, 2, 2, 2], 3);
  const storey = buildStorey(plan);
  assert.ok(new T.Box3().setFromObject(storey.group).containsPoint(new T.Vector3(0, 0, 0)));
  const world = new T.Scene(), courier = new Courier(world, 0), seen = new Set();
  courier.start(plan, new Set([2]));
  for (let i = 0; i < 20000; i++) {
    courier.step(0.05);
    seen.add(courier.at);
    const { x, z } = courier.group.position;
    assert.ok(x > plan.x1 && x < plan.x2 && z > plan.z1 && z < plan.z2);
    const inside = plan.cells.some((c) => Math.abs(x - c.x) < HALF_WIDTH && z > c.z + BACK && z < c.z + frontOf(c.rows));
    assert.ok(!inside, 'a courier stops at the door');
  }
  assert.ok(seen.size > 3);
  storey.dispose();
});

test('idle architects do not sink into the sofa or into each other', async (t) => {
  const element = () => ({ ...fakeCanvas(), style: {}, append() {}, setAttribute() {}, remove() {}, lastChild: {} });
  globalThis.document = { createElement: element };
  t.after(() => { delete globalThis.document; });
  const { Person } = await import('../plugins/office/web/agent.js');
  const state = createState(), group = new T.Group();
  const boxes = Array.from({ length: 4 }, (_, slot) => {
    apply(state, { ev: 'SessionStart', t: 1, sid: 's' + slot, project: 'shop' });
    const agent = { ...state.agents.get('main:s' + slot), status: 'idle' };
    const person = new Person(agent, group, () => {});
    person.update(state, agent, { title: '', selected: false, index: slot, slot, bossIndex: 0, rows: 2, gate: lift(2, -20, 7.8), instant: true });
    for (let i = 0; i < 120; i++) person.step(1 / 60, false);
    group.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(person.body, true);
    if (slot < 2) {
      assert.ok(person.spot.sit);
      // The cushions end at 1.35: the helmet may lean over them. In front of -6.33 the feet hang free.
      let back = 0, low = 9;
      person.body.traverse(({ geometry, matrixWorld }) => {
        const points = geometry?.attributes.position;
        for (let i = 0; i < (points?.count ?? 0); i++) {
          const v = new T.Vector3().fromBufferAttribute(points, i).applyMatrix4(matrixWorld);
          if (v.y < 1.35) back = Math.min(back, v.x);
          if (v.x < -6.33) low = Math.min(low, v.y);
        }
      });
      assert.ok(back > -7.2, 'the back rests on the cushions: ' + back);
      assert.ok(low > 0.48, 'the legs lie on the seat: ' + low);
    }
    return box;
  });
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(!a.intersectsBox(b))));
});
