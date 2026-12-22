// Exercise the real Three.js geometry, camera and hit testing without a display or a GPU.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../plugins/office/web/vendor/three.js';
import { BACK, door, frontOf, grid, HALF_WIDTH, home, place, report, route, Seats } from '../plugins/office/web/layout.js';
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

test('paths connect the entrance, desks, architect and shared stations in both directions', () => {
  const spots = [door(5), report(0, 1), home(0), home(14), ...['web', 'library', 'servers', 'sofa'].map((k) => place(k, 1))];
  for (const from of spots) for (const to of spots) {
    const path = route(from, to);
    assert.deepEqual(path.at(-1), [to.x, to.z]);
    assert.ok(path.flat().every(Number.isFinite));
    assert.deepEqual([[from.x, from.z], ...path], [[to.x, to.z], ...route(to, from)].reverse());
  }
});

test('the overview grid fills the front row first and centres the rest at the back', () => {
  assert.deepEqual(grid([2], 1), [{ x: 0, z: 0 }]);
  const [a, b, c, d, e] = grid([2, 4, 2, 2, 2], 3);
  assert.equal(a.z, c.z);
  assert.equal(d.z, e.z);
  assert.ok(a.z > d.z);
  assert.equal(b.x, 0);
  assert.equal(d.x, -e.x);
  // A row is as deep as its own deepest room, and ends before the back walls of the row in front.
  assert.ok(d.z + frontOf(2) < a.z + BACK);
  const [f, , , g] = grid([2, 2, 2, 4], 3);
  assert.ok(Math.abs(f.z - g.z - (a.z - d.z) - frontOf(4) + frontOf(2)) < 1e-9);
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
    aim(roomView([{ group: room.group, rows: 2 }], viewport));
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

test('every room of the overview is in frame and no wall hides the floor of another', async (t) => {
  globalThis.document = { createElement: fakeCanvas };
  t.after(() => { delete globalThis.document; });
  const { fitGrid, roomBoxes, roomView } = await import('../plugins/office/web/camera.js');
  for (const [w, h, left, top, bottom] of [[1440, 900, 320, 73, 110], [390, 844, 0, 313, 78]]) {
    const viewport = { width: w - left, height: h, available: h - top - bottom };
    for (const n of [1, 2, 5, 15, 30]) {
      const rows = Array.from({ length: n }, (_, i) => i % 4 === 1 ? 4 : 2);
      const { spots, cols, distance } = fitGrid(rows, viewport);
      const view = roomView(spots, viewport);
      assert.equal(view.distance, distance);
      const camera = new T.PerspectiveCamera(28, w / h, 0.05, 2000);
      camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
      camera.position.copy(view.position);
      camera.lookAt(view.target);
      camera.updateMatrixWorld();
      const rooms = spots.map(({ group }) => group.position);
      assert.ok(rooms.every((p) => p.z <= rooms[0].z), 'the first room is in the front row');
      const walls = rooms.flatMap((p, i) => roomBoxes(p, rows[i]).slice(1).map((box) => ({ box, room: i })));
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
        for (const x of [-7, 0, 7]) for (const z of [BACK + 1, 0, frontOf(rows[i])]) {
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
