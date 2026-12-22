import { RepeatWrapping } from './vendor/three.js';
import { radial, random, texture } from './art.js';
import { BACK, COLUMNS, desk, frontOf, HALF_WIDTH, PITCH } from './layout.js';

function gradient(c, top, bottom, ...stops) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  c.fillStyle = g;
}

// Theme-independent textures are painted once and shared by every room; disposeGroup() skips them.
const cache = new Map();
function shared(key, make) {
  if (!cache.has(key)) {
    const map = make();
    map.userData.shared = true;
    cache.set(key, map);
  }
  return cache.get(key);
}

const SKIES = {
  dusk: { air: ['#13225d', '#514fb0', '#df91c8', '#ffbc91'], stars: 500, starTint: '255,230,252',
    halo: ['#ffe2da88', '#ffe5ce99'], moon: [2087, 283, 78, '#fff6db'], clouds: ['#fdacbe22', '#695eb530'],
    towers: ['#6962a9', '#474389', '#242e6a', '#161e46'], windows: ['#50b8ff', '#ed7fa2', '#8e88ff', '#ffcc91'],
    haze: ['#2630a000', '#4463eb19', '#0d164392'] },
  night: { air: ['#060b22', '#122152', '#27477f', '#4c7f9e'], stars: 800, starTint: '220,240,255',
    halo: ['#bfe8ff55', '#d8f4ff77'], moon: [760, 205, 62, '#eef8ff'], clouds: ['#7fc4d81c', '#2c4a7c38'],
    towers: ['#365a8c', '#263f6e', '#172a50', '#0e1a36'], windows: ['#56d6ff', '#4fe3c1', '#8ea8ff', '#ffd59a'],
    haze: ['#10305000', '#2fb8c414', '#06102c92'] },
  dawn: { air: ['#27306c', '#7b67ac', '#ee9aa4', '#ffd79c'], stars: 160, starTint: '255,244,230',
    halo: ['#ffc48a99', '#ffdca8bb'], moon: [1010, 452, 108, '#fff0c4'], clouds: ['#ffd0a838', '#a76f9e30'],
    towers: ['#9a709f', '#6d4f83', '#46335f', '#2a2145'], windows: ['#ffd08a', '#ff9d94', '#b7a2ff', '#8fd8e8'],
    haze: ['#5a3a8000', '#ff9a7a18', '#1c123e8c'] },
};

// The skyline is a luminous mural behind the real window mullions. A seeded generator
// keeps the lights in the same buildings on resize and when switching projects.
export function city(sky = 'dusk') {
  return shared('city-' + sky, () => texture(2048, 640, (c) => {
    const look = SKIES[sky] ?? SKIES.dusk;
    const w = 3072, h = 960;
    const rand = random(413);
    c.scale(2 / 3, 2 / 3);
    gradient(c, 0, h, ...look.air);
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < look.stars; i++) {
      const x = rand() * w, y = rand() * 500;
      c.fillStyle = 'rgba(' + look.starTint + ',' + rand() + ')';
      c.fillRect(x, y, 3, 3);
    }
    const [mx, my, mr, moon] = look.moon;
    radial(c, mx, my, mr * 4.4, look.halo[0]);
    radial(c, mx, my, mr * 1.8, look.halo[1]);
    c.fillStyle = moon;
    c.beginPath();
    c.arc(mx, my, mr, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 64; i++) {
      const y = 172 + rand() * 416;
      c.fillStyle = look.clouds[rand() < 0.6 ? 0 : 1];
      c.beginPath();
      c.ellipse(rand() * w, y, rand() * 380, 2 + rand() * 13, -0.035, 0, Math.PI * 2);
      c.fill();
    }
    for (let layer = 0; layer < 4; layer++) {
      for (let x = -10; x < w;) {
        const bw = Math.floor(35 + rand() * 120 + 18 * layer);
        let y = Math.floor(426 + layer * 115 - rand() * 220 + 100 * Math.sin(x * 0.007 + layer));
        if (layer === 2 && (x < 400 || x > 2500 || Math.abs(x - 1360) < 80)) y -= 220;
        const tint = look.towers[layer];
        c.fillStyle = tint;
        c.fillRect(x, y, bw, h - y);
        c.fillRect(x + 10, y - 15, bw * 0.5, 16);
        c.fillStyle = '#100f3e45';
        c.fillRect(x + 0.74 * bw, y, bw * 0.26, h - y);
        if (rand() < 0.4) {
          const tip = y - 30 - rand() * 116;
          c.fillStyle = tint;
          c.fillRect(x + 18, tip, 4, y - tip);
          radial(c, x + 20, tip, 23, '#ff6b85');
          c.fillStyle = '#ff8995';
          c.fillRect(x + 17, tip - 2, 6, 6);
        }
        const accent = look.windows[Math.floor(rand() * 4)];
        if (layer > 0 && rand() < 0.6) {
          c.fillStyle = accent;
          c.fillRect(x + 2, y + 3, bw - 4, 4);
          if (rand() < 0.45) c.fillRect(x + 3, y + 3, 4, h - y);
        }
        const step = 9 + layer * 3;
        for (let j = y + 13; j < h; j += step * 1.3) {
          for (let i = x + 9; i < x + bw - step; i += step) {
            if (rand() > 0.49) continue;
            c.globalAlpha = (0.18 + rand() * 0.82) * (layer ? 1 : 0.45);
            c.fillStyle = rand() < 0.24 ? '#ffda9d' : accent;
            c.fillRect(i, j, step - 5, step * 0.55);
          }
        }
        c.globalAlpha = 1;
        x += bw + Math.floor(rand() * 17);
      }
    }
    gradient(c, 0, h, ...look.haze);
    c.fillRect(0, 0, w, h);
    c.transform(1, 0, -0.37, 1, 0, 0);
    for (const x of [515, 1630, 2660]) {
      c.fillStyle = '#edeeff0b';
      c.fillRect(x, 0, 128, h);
      c.fillRect(x + 150, 0, 35, h);
    }
  }));
}

// Details finer than a texel shimmer in the overview, so the grain and the weave stay coarse.
export function floorMap(rows, theme) {
  const front = frontOf(rows);
  const scale = Math.min(80, 4096 / (front - BACK));
  const map = texture(2 * HALF_WIDTH * scale, (front - BACK) * scale, (c) => {
    const rand = random(702);
    c.scale(scale, scale);
    c.translate(HALF_WIDTH, -BACK);
    c.fillStyle = '#4d3441';
    c.fillRect(-9, BACK, 18, front - BACK);
    for (let z = BACK; z < front; z += 0.37) {
      for (let x = -8.2 - rand() * 2.8; x < 8.2; x += 2.88) {
        c.fillStyle = ['#bc8062', '#b57d64', '#b97858', '#c1866b', '#b9765b'][Math.floor(rand() * 5)];
        c.fillRect(x, z, 2.866, 0.356);
        c.fillStyle = '#6134322c';
        for (let i = 0; i < 8; i++) c.fillRect(x + rand() * 1.9, z + rand() * 0.34, rand() * 0.95, 0.018);
      }
    }
    // A woven carpet with a double border and contact shadows underneath the desks.
    const length = (rows - 1) * PITCH + 3.32;
    c.fillStyle = theme.rug;
    c.beginPath();
    c.roundRect(-5.43, -3.48, 10.86, length, 0.28);
    c.fill();
    c.fillStyle = '#869db70f';
    for (let z = -3.34; z < length - 3.64; z += 0.15) c.fillRect(-5.28, z, 10.56, 0.06);
    for (const pad of [0.09, 0.16]) {
      c.lineWidth = 0.028;
      c.strokeStyle = theme.line;
      c.beginPath();
      c.roundRect(-5.43 + pad, -3.48 + pad, 10.86 - pad * 2, length - pad * 2, 0.21);
      c.stroke();
    }
    // Rugs under the sofa and the coffee table, and a mat at the door.
    for (const [x, z, w, d, r] of [[-7.62, 0.42, 2.2, 4.5, 0.2], [2.25, front - 2.15, 2.9, 1.9, 0.95],
      [-1.02, front - 0.88, 2.04, 0.62, 0.12]]) {
      c.fillStyle = theme.rug;
      c.beginPath();
      c.roundRect(x, z, w, d, r);
      c.fill();
      c.lineWidth = 0.045;
      c.strokeStyle = theme.line;
      c.beginPath();
      c.roundRect(x + 0.1, z + 0.1, w - 0.2, d - 0.2, Math.max(0.05, r - 0.1));
      c.stroke();
    }
    for (const x of COLUMNS) for (let i = 0; i < rows; i++) {
      const z = desk(i * 3).z;
      radial(c, x, z, 2.35, '#020116d9');
      radial(c, x - 0.82, z + 0.78, 1.08, '#050517db');
      for (const s of [-1, 1]) radial(c, x + s * 1.13, z, 0.8, '#04051bd4');
    }
    for (let z = BACK; z < front; z += 1.1) radial(c, -7.9, z, 1.85, '#140b22cf');
    for (let x = -8; x < 9; x += 1.7) radial(c, x, BACK, 2.6, '#282655bb');
    for (const [x, z] of [[7.3, -5.55], [5.66, -5.55], [7.45, 0.6], [7.12, front - 0.98], [-6.93, front - 0.74],
      [2.95, BACK + 1.34], [-5.38, -5.31], [1.02, -5.45], [2.65, front - 1.2], [3.7, front - 1.2], [4.75, front - 1.2],
      [-4.35, front - 0.72], [-3.05, front - 0.72]]) {
      radial(c, x, z, 1.74, '#140d29ee');
    }
  });
  map.anisotropy = 8;
  return map;
}

// The wall sign: the coral Claude star beside the project name, shrunk (and wrapped) until it fits.
export function wordmark(name, accent) {
  return texture(1024, 256, (c) => {
    c.scale(0.8, 0.8);
    const room = 890;
    const font = (size) => 'bold ' + size + 'px Georgia, serif';
    c.font = font(270);
    const measure = (text) => c.measureText(text).width || 1;
    const fit = (lines, max) => Math.min(max, 270 * room / Math.max(...lines.map(measure)));
    let lines = [name || 'Claude'];
    let size = fit(lines, 270);
    if (size < 150) {
      for (const cut of lines[0].matchAll(/[-_ ]/g)) {
        const two = [name.slice(0, cut.index + 1).trim(), name.slice(cut.index + 1).trim()];
        if (two.every(Boolean) && fit(two, 140) > size) {
          lines = two;
          size = fit(two, 140);
        }
      }
    }
    c.font = font(270);
    const width = Math.min(room, Math.max(...lines.map(measure)) * size / 270);
    const start = Math.max(0, (1280 - 350 - width) / 2);
    c.save();
    c.translate(start + 168, 160);
    c.fillStyle = '#ff925e';
    c.shadowColor = '#ff612c';
    c.shadowBlur = 32;
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-18, -134 + (i % 3) * 6, 36, 140);
    }
    c.restore();
    c.fillStyle = '#fff1d9';
    c.shadowColor = accent;
    c.shadowBlur = 26;
    c.font = font(Math.floor(size));
    c.textBaseline = 'middle';
    lines.forEach((text, i) => c.fillText(text, start + 350, 166 + (i - (lines.length - 1) / 2) * size * 1.08, room));
  });
}

// A soft rounded glow around the platform, tinted by each room.
// Glass of the inner walls: a faint tint with slanted reflections.
export function pane() {
  return shared('pane', () => texture(1024, 256, (c, w, h) => {
    c.fillStyle = '#8fb4ff1c';
    c.fillRect(0, 0, w, h);
    c.transform(1, 0, -0.5, 1, 0, 0);
    c.fillStyle = '#dfeaff17';
    for (let x = 60; x < w + 200; x += 256) {
      c.fillRect(x, 0, 62, h);
      c.fillRect(x + 76, 0, 16, h);
    }
  }));
}

// Floor of the corridors, one repeat for 4 x 4 units.
export function tiles() {
  return shared('tiles', () => {
    const map = texture(512, 512, (c) => {
      const rand = random(88);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        c.fillStyle = ['#59618c', '#5d6592', '#555d86', '#616997'][Math.floor(rand() * 4)];
        c.fillRect(i * 128, j * 128, 128, 128);
        c.strokeStyle = '#434a70';
        c.lineWidth = 3;
        c.strokeRect(i * 128, j * 128, 128, 128);
      }
    });
    map.wrapS = map.wrapT = RepeatWrapping;
    map.anisotropy = 8;
    return map;
  });
}

export function halo() {
  return shared('halo', () => texture(256, 256, (c) => {
    c.fillStyle = 'rgba(255,255,255,0.038)';
    for (let i = 0; i < 44; i++) {
      c.beginPath();
      c.roundRect(i, i, 256 - i * 2, 256 - i * 2, 56 - i / 2);
      c.fill();
    }
  }));
}

export function print() {
  return shared('print', () => texture(256, 325, (c) => {
    const w = 512, h = 650;
    c.scale(0.5, 0.5);
    gradient(c, 0, h, '#433879', '#f9817a', '#ffdb91');
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffe0a2';
    c.beginPath();
    c.arc(260, 260, 125, 0, Math.PI * 2);
    c.fill();
    const rand = random(34);
    for (let l = 0; l < 4; l++) {
      c.fillStyle = ['#aa536f', '#773d64', '#462f62', '#1d2241'][l];
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x < w + 16; x += 12) {
        c.lineTo(x, 304 + l * 75 + Math.sin(x / 88 + l * 3) * 60 - rand() * 12);
      }
      c.lineTo(w, h);
      c.fill();
    }
  }));
}
