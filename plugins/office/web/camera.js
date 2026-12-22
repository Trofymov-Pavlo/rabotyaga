import * as T from './vendor/three.js';
import { BACK, floorplan, frontOf, HALF_WIDTH } from './layout.js';
import { WIDTH } from './screen.js';

function sight(x, y, z) {
  const direction = new T.Vector3(x, y, z).normalize();
  const right = new T.Vector3(direction.z, 0, -direction.x).normalize();
  return { direction, right, up: direction.clone().cross(right) };
}
const CLOSE = sight(0.61, 0.78, 1);
// The storey is seen from higher up (49 degrees), so that its front rooms do not hide the others.
const HIGH = sight(0.203, 0.755, 0.624);
// A portrait screen has no width to spare for a slanted grid.
const UPRIGHT = sight(0.08, 0.755, 0.651);
const tangent = Math.tan(T.MathUtils.degToRad(28 / 2));
export const screenNear = (distance) => Math.max(0.03, distance - 0.35);

// Fit the actual projected corners. The unobstructed area can be off-center when the roster or a
// mobile sheet is open.
function fit(points, { direction, right, up }, viewport) {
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

// One room with its two tall walls.
export function roomView({ x, z }, rows, viewport) {
  const points = [];
  for (const dx of [-HALF_WIDTH, HALF_WIDTH]) for (const dz of [BACK, frontOf(rows)]) {
    points.push(new T.Vector3(x + dx, -1, z + dz));
    if (dz === BACK || dx < 0) points.push(new T.Vector3(x + dx, 5.51, z + Math.min(5.3, dz)));
  }
  return fit(points, CLOSE, viewport);
}

// The whole storey.
export function storeyView({ x1, x2, z1, z2 }, viewport) {
  const points = [];
  for (const x of [x1, x2]) for (const z of [z1, z2]) {
    points.push(new T.Vector3(x, -1.2, z));
    if (z === z1 || x === x1) points.push(new T.Vector3(x, 5.5, z));
  }
  return fit(points, viewport.width < viewport.available ? UPRIGHT : HIGH, viewport);
}

// The column count that shows the storey largest in this viewport.
export function fitStorey(rows, viewport) {
  let best;
  for (let cols = 1; cols <= Math.min(12, rows.length + 1); cols++) {
    const plan = floorplan(rows, cols);
    const { distance } = storeyView(plan, viewport);
    if (!best || distance < best.distance) best = { plan, distance };
  }
  return best.plan;
}

// What one can click or be hidden behind: the floor with its furniture and the two tall walls.
export function roomBoxes({ x, z }, rows) {
  const box = (x1, x2, y, z1, z2) => new T.Box3(new T.Vector3(x + x1, -1, z + z1), new T.Vector3(x + x2, y, z + z2));
  return [
    box(-HALF_WIDTH, HALF_WIDTH, 0.6, BACK, frontOf(rows)),
    box(-HALF_WIDTH, HALF_WIDTH, 5.45, BACK - 0.3, BACK + 0.3),
    box(-HALF_WIDTH - 0.2, -HALF_WIDTH + 0.5, 5.45, BACK, 5.3),
  ];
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
  let viewport, baseline, subject, flight, mode = 'room', reference, tourTime = 0, closeUp = false, limit = 100;
  const offset = new T.Vector3(), focus = new T.Vector3();
  const distance = () => camera.position.distanceTo(controls.target);

  // `whole` is the view of the entire storey: it sets how far one may go.
  function overview(view, whole, frame) {
    viewport = frame;
    const { fullWidth: w, height: h, left, top, bottom } = frame;
    camera.setViewOffset(w, h, -left / 2, (bottom - top) / 2, w, h);
    baseline = view;
    limit = Math.max(100, whole.distance * 1.6);
    // A flight that starts farther than the new limit must not be cut short.
    controls.maxDistance = Math.max(limit, distance());
    camera.far = Math.max(700, whole.distance * 4);
    camera.updateProjectionMatrix();
  }

  // Carries the view along when the room in it moves to another place.
  function shift(delta) {
    flight = null;
    camera.position.add(delta);
    controls.target.add(delta);
    controls.maxDistance = Math.max(limit, distance());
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
    controls.maxDistance = Math.max(limit, Math.min(controls.maxDistance, distance()));
    controls.update();
    // In the close-up, cut away the chair and the agent between the lens and the LCD.
    closeUp = mode === 'screen' && (!flight || flight.keepClear || flight.t > 0.87);
    // At room scale a larger near distance keeps thin trim and displays from flickering.
    const near = closeUp ? screenNear(distance()) : T.MathUtils.clamp(distance() * 0.008, 0.05, 2);
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    onZoom(Math.round(100 * reference / distance()));
  }

  return { camera, overview, shift, show, zoom, interrupt, update,
    get mode() { return mode; },
    get moving() { return !!flight || mode === 'tour'; },
  };
}
