// Exercise the real Three.js geometry, camera and hit testing without a display or a GPU.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from '../plugins/office/web/vendor/three.js';
import { BACK, door, frontOf, HALF_WIDTH, home, place, report, route, Seats } from '../plugins/office/web/layout.js';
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
  const { roomView, screenView } = await import('../plugins/office/web/camera.js');
  const template = buildRoom(2);
  const room = template.spawn(false);
  const other = template.spawn(true);
  assert.equal(room.screens.length, 6);
  assert.notEqual(room.screens[0].mesh.material.map, other.screens[0].mesh.material.map);
  const state = createState();
  const send = (ev, t, extra) => apply(state, { ev, t, sid: 'a', project: 'shop', ...extra });
  send('SessionStart', 1234);
  const display = room.screens[0];
  const update = () => display.update(state, state.agents.get('main:a'), 'Архитектор');
  update();
  const version = display.mesh.material.map.version;
  update();
  assert.equal(display.mesh.material.map.version, version);
  send('PreToolUse', 1245, { tool: 'Read', label: 'app.js' });
  update();
  assert.ok(display.mesh.material.map.version > version);
  assert.equal(display.mesh.userData.agent, 'main:a');
  assert.equal(other.screens[0].mesh.userData.agent, undefined);
  send('SessionEnd', 1250);
  update();
  assert.equal(display.mesh.userData.agent, undefined);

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
      camera.near = view.distance - 0.2;
      camera.updateProjectionMatrix();
      for (const x of [-0.89, 0.89]) for (const y of [-0.5, 0.5]) {
        inFrame(screen.mesh.localToWorld(new T.Vector3(x, y, 0)));
      }
    }
  }
});
