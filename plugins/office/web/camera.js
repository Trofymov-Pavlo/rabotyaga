import * as T from './vendor/three.js';
import { BACK, frontOf, HALF_WIDTH } from './layout.js';
import { WIDTH } from './screen.js';

const direction = new T.Vector3(0.61, 0.78, 1).normalize();
const right = new T.Vector3(direction.z, 0, -direction.x).normalize();
const up = direction.clone().cross(right);
const tangent = Math.tan(T.MathUtils.degToRad(28 / 2));
export const screenNear = (distance) => Math.max(0.03, distance - 0.35);

// Fit the actual projected corners of the open room, including the two tall walls.
// The unobstructed area can be off-center when the roster or a mobile sheet is open.
export function roomView(rooms, viewport) {
  const points = [];
  for (const { group, rows } of rooms) {
    for (const x of [-HALF_WIDTH, HALF_WIDTH]) {
      for (const z of [BACK, frontOf(rows)]) {
        points.push(new T.Vector3(x, -1, z).add(group.position));
        if (z === BACK || x < 0) points.push(new T.Vector3(x, 5.51, Math.min(5.3, z)).add(group.position));
      }
    }
  }
  const center = new T.Box3().setFromPoints(points).getCenter(new T.Vector3());
  const tx = tangent * viewport.width / viewport.height * 0.94;
  const ty = tangent * viewport.available / viewport.height * 0.94;
  const bounds = (axis, slope) => {
    const pos = points.map((p) => p.clone().sub(center));
    const max = Math.max(...pos.map((v) => v.dot(axis) + v.dot(direction) * slope));
    const min = Math.min(...pos.map((v) => v.dot(axis) - v.dot(direction) * slope));
    return { offset: (max + min) / 2, distance: (max - min) / (2 * slope) };
  };
  const x = bounds(right, tx), y = bounds(up, ty);
  const target = center.clone().addScaledVector(right, x.offset).addScaledVector(up, y.offset);
  const distance = Math.max(x.distance, y.distance);
  return { target, position: target.clone().addScaledVector(direction, distance), distance };
}

export function screenView(screen, viewport) {
  const target = screen.mesh.getWorldPosition(new T.Vector3());
  const distance = Math.max(WIDTH * viewport.height / viewport.width, WIDTH * 9 / 16 * viewport.height / viewport.available) / (2 * tangent * 0.84);
  return { target, position: target.clone().addScaledVector(screen.normal, distance), distance };
}

export function createCamera(canvas, onMode, onZoom) {
  const camera = new T.PerspectiveCamera(28, 1, 0.05, 700);
  camera.position.set(17, 26, 32);
  const controls = new T.OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.13;
  controls.maxPolarAngle = Math.PI * 0.496;
  controls.minPolarAngle = 0.015;
  controls.minDistance = 0.65;
  controls.zoomSpeed = 1.15;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let viewport, baseline, subject, flight, mode = 'room', reference, tourTime = 0, closeUp = false;
  const offset = new T.Vector3(), focus = new T.Vector3();
  const distance = () => camera.position.distanceTo(controls.target);

  function overview(rooms, frame) {
    viewport = frame;
    const { fullWidth: w, height: h, left, top, bottom } = frame;
    camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
    baseline = roomView(rooms, frame);
    controls.maxDistance = Math.max(100, baseline.distance * 2);
    camera.far = Math.max(700, baseline.distance * 4);
    camera.updateProjectionMatrix();
  }

  function go(view, instant = false) {
    flight = { ...view, keepClear: closeUp, from: camera.position.clone(), start: controls.target.clone(), t: 0 };
    if (instant || reduced.matches) {
      controls.target.copy(view.target);
      camera.position.copy(view.position);
      flight = null;
    }
  }

  function frameAgent() {
    const target = subject.root.getWorldPosition(new T.Vector3());
    target.y += 1.17;
    const d = Math.max(9.4, 6.8 * viewport.height / viewport.width, 6.5 * viewport.height / viewport.available);
    return { target, position: target.clone().addScaledVector(new T.Vector3(1.0, 0.59, 0.32).normalize(), d), distance: d };
  }

  function show(next, person, monitor, instant = false) {
    subject = person;
    if (next === 'tour' && mode !== next) tourTime = 0;
    mode = next;
    controls.enablePan = mode !== 'screen' && mode !== 'agent';
    controls.zoomToCursor = mode === 'room' || mode === 'free';
    const view = mode === 'screen' ? screenView(monitor, viewport) : mode === 'agent' ? frameAgent() : baseline;
    reference = view.distance;
    go(view, instant);
    onMode(mode);
  }

  function interrupt(rotate) {
    if (mode === 'screen' && !rotate) return;
    flight = null;
    if (mode === 'room' || mode === 'tour' || (rotate && mode === 'screen')) {
      mode = 'free';
      controls.enablePan = true;
      controls.zoomToCursor = true;
      reference = baseline.distance;
      onMode(mode);
    }
  }

  function zoom(factor) {
    const target = flight?.target ?? controls.target;
    const position = flight?.position ?? camera.position;
    offset.subVectors(position, target);
    const d = T.MathUtils.clamp(offset.length() / factor, controls.minDistance, controls.maxDistance);
    go({ target: target.clone(), position: target.clone().addScaledVector(offset.normalize(), d), distance: d });
  }

  function update(dt) {
    if (mode === 'agent') {
      subject.root.getWorldPosition(focus);
      focus.y += 1.17;
      offset.subVectors(focus, flight?.target ?? controls.target);
      if (flight) {
        flight.target.add(offset);
        flight.position.add(offset);
      } else {
        offset.multiplyScalar(1 - Math.exp(-dt * 9));
        camera.position.add(offset);
        controls.target.add(offset);
      }
    }
    if (flight) {
      flight.t = Math.min(1, flight.t + dt * (flight.position.distanceTo(flight.from) > 5 ? 1.28 : 3.2));
      const k = flight.t ** 2 * (3 - 2 * flight.t);
      controls.target.lerpVectors(flight.start, flight.target, k);
      camera.position.lerpVectors(flight.from, flight.position, k);
      if (flight.t === 1) flight = null;
    }
    if (!flight && mode === 'tour') {
      // Stay on the open side of the diorama throughout the sweep.
      const turn = 0.45 * (Math.sin(tourTime + dt * 0.25) - Math.sin(tourTime));
      tourTime += dt * 0.25;
      offset.subVectors(camera.position, controls.target).applyAxisAngle(camera.up, turn);
      camera.position.copy(controls.target).add(offset);
    }
    controls.update();
    // In the close-up, cut away the chair and the agent between the lens and the LCD.
    closeUp = mode === 'screen' && (!flight || flight.keepClear || flight.t > 0.87);
    // At room scale a larger near distance keeps thin trim and displays from flickering.
    const near = closeUp ? screenNear(distance()) : T.MathUtils.clamp(distance() * 0.008, 0.05, 0.65);
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    onZoom(Math.round(100 * reference / distance()));
  }

  return { camera, overview, show, zoom, interrupt, update, get mode() { return mode; } };
}
