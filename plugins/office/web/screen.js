import * as T from './vendor/three.js';
import { PALETTE, panel, texture } from './art.js';
import { DESK_TURN } from './layout.js';
import { caption, clock, duration, modelName } from './state.js';

const W = 1152, H = 648;
const YAW = 0.115, TILT = -0.12;
const angle = [TILT, YAW, 0, 'YXZ'];
export const WIDTH = 1.78;
const rotation = new T.Euler(TILT, YAW + DESK_TURN, 0, 'YXZ');
const normal = new T.Vector3(0, 0, 1).applyEuler(rotation);

function draw(c, data) {
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1d2943');
  bg.addColorStop(1, '#0a1326');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  function line(text, x, y, size, color, width = W - x - 40, mono = false) {
    c.fillStyle = color;
    c.font = '600 ' + size + 'px ' + (mono ? 'Menlo, Consolas, monospace' : 'system-ui, sans-serif');
    let str = text;
    if (c.measureText(str).width > width) {
      str = text.slice(0, Math.ceil(width / size * 4));
      while (str && c.measureText(str + '…').width > width) str = str.slice(0, -1);
      str += '…';
    }
    c.fillText(str, x, y);
  }
  if (!data) {
    c.save();
    c.translate(W / 2, H / 2);
    c.fillStyle = '#6378aa';
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-14, -107, 28, 110);
    }
    c.restore();
    return;
  }
  const { agent, title, action } = data;
  const accent = PALETTE[agent.model];
  c.fillStyle = '#344460';
  for (const y of [83, 295, 569]) c.fillRect(0, y, W, 2);
  for (const [i, color] of ['#ff836e', '#ffce6b', '#64e0af'].entries()) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(48 + 32 * i, 43, 10, 0, 2 * Math.PI);
    c.fill();
  }
  line(agent.project + '  /  ' + title, 156, 54, 32, '#f2f5ff', 768);
  line(modelName(agent), 953, 55, 33, accent);
  line(agent.task || 'Ожидание задачи', 38, 156, 41, '#f2f6ff');
  line('>', 38, 247, 48, accent);
  line(action, 95, 244, 39, agent.status === 'permission' ? '#ffd05d' : '#81f4d0', W - 146, true);
  agent.log.slice(-5).forEach((item, i) => {
    const y = 342 + i * 50;
    line(clock(item.t), 38, y, 29, '#9aafd2', 160, true);
    line(item.failed ? '×' : item.finished ? '✓' : '·', 218, y, 33, item.failed ? '#ff786f' : '#62ebbc');
    line(item.text, 264, y, 30, '#e0edff', 716, true);
    line(duration(item), 994, y, 26, '#9aafd2', 148, true);
  });
  line('Claude Code', 38, 622, 28, accent, 300, true);
  line(agent.tool || 'Сессия', 339, 622, 28, '#b8ccf8', 572, true);
  line(clock(agent.last), 955, 622, 28, '#c7d7f0', 180, true);
}

export function monitorFrame(batch, x, z) {
  const center = new T.Vector3(x - 0.062, 1.64, z - 0.23);
  batch.soft(0x171b2c, 0.6, 0.052, 0.34, x - 0.062, 0.851, z - 0.26, 0.02);
  batch.box(0x35384c, 0.13, 0.65, 0.13, x - 0.062, 0.88, z - 0.33);
  batch.soft(0x111221, 1.91, 1.14, 0.124, center.x, 1.07, center.z, 0.055, angle);
  return center;
}

const screenMap = (scale, data) => texture(W * scale, H * scale, (c) => {
  c.scale(scale, scale);
  draw(c, data);
});
// Every empty seat of every room shows the same picture.
let blank;

export function monitor(parent, center, small) {
  blank ??= screenMap(0.25, null);
  const mesh = panel(parent, blank, WIDTH, WIDTH * H / W, 0, 0, 0);
  mesh.rotation.copy(rotation);
  mesh.position.copy(center).addScaledVector(normal, 0.073);
  // Do not upload a fresh texture for every seat whenever one agent sends a hook.
  let previous = '', own;
  return {
    mesh, normal,
    update(state, agent, title, tiny = small) {
      const action = agent && caption(state, agent);
      const key = agent ? JSON.stringify([tiny, agent.id, agent.last, agent.task, agent.model, action, title, agent.log.slice(-5)]) : '';
      if (key === previous) return;
      previous = key;
      mesh.userData.agent = agent?.id;
      const scale = tiny ? 0.25 : 1;
      // A canvas lives only while someone sits here, at the resolution of the current view.
      if (own && (!agent || own.image.width !== W * scale)) {
        own.dispose();
        own = null;
      }
      if (agent) {
        const data = { agent, title, action };
        if (own) {
          draw(own.image.getContext('2d'), data);
          own.needsUpdate = true;
        } else own = screenMap(scale, data);
      }
      mesh.material.map = own ?? blank;
    },
    dispose() {
      own?.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
