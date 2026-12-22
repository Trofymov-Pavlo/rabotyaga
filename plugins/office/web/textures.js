import { radial, random, texture } from './art.js';
import { BACK, COLUMNS, desk, frontOf, HALF_WIDTH, PITCH } from './layout.js';

function gradient(c, top, bottom, ...stops) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  c.fillStyle = g;
}

// The skyline is a luminous mural behind the real window mullions. A seeded generator
// keeps the lights in the same buildings on resize and when switching projects.
export function city() {
  return texture(3072, 960, (c, w, h) => {
    const rand = random(413);
    gradient(c, 0, h, '#13225d', '#514fb0', '#df91c8', '#ffbc91');
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      const x = rand() * w, y = rand() * 500;
      c.fillStyle = 'rgba(255,230,252,' + rand() + ')';
      c.fillRect(x, y, 3, 3);
    }
    radial(c, 2087, 283, 345, '#ffe2da88');
    radial(c, 2087, 283, 140, '#ffe5ce99');
    c.fillStyle = '#fff6db';
    c.beginPath();
    c.arc(2087, 283, 78, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 64; i++) {
      const y = 172 + rand() * 416;
      c.fillStyle = rand() < 0.6 ? '#fdacbe22' : '#695eb530';
      c.beginPath();
      c.ellipse(rand() * w, y, rand() * 380, 2 + rand() * 13, -0.035, 0, Math.PI * 2);
      c.fill();
    }
    for (let layer = 0; layer < 4; layer++) {
      for (let x = -10; x < w;) {
        const bw = Math.floor(35 + rand() * 120 + 18 * layer);
        let y = Math.floor(426 + layer * 115 - rand() * 220 + 100 * Math.sin(x * 0.007 + layer));
        if (layer === 2 && (x < 400 || x > 2500 || Math.abs(x - 1360) < 80)) y -= 220;
        const tint = ['#6962a9', '#474389', '#242e6a', '#161e46'][layer];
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
        const accent = ['#50b8ff', '#ed7fa2', '#8e88ff', '#ffcc91'][Math.floor(rand() * 4)];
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
    gradient(c, 0, h, '#2630a000', '#4463eb19', '#0d164392');
    c.fillRect(0, 0, w, h);
    c.transform(1, 0, -0.37, 1, 0, 0);
    for (const x of [515, 1630, 2660]) {
      c.fillStyle = '#edeeff0b';
      c.fillRect(x, 0, 128, h);
      c.fillRect(x + 150, 0, 35, h);
    }
  });
}

export function floorMap(rows) {
  const front = frontOf(rows);
  const scale = Math.min(115, 4096 / (front - BACK));
  return texture(2 * HALF_WIDTH * scale, (front - BACK) * scale, (c) => {
    const rand = random(702);
    c.scale(scale, scale);
    c.translate(HALF_WIDTH, -BACK);
    c.fillStyle = '#4d3441';
    c.fillRect(-9, BACK, 18, front - BACK);
    for (let z = BACK; z < front; z += 0.37) {
      for (let x = -8.2 - rand() * 2.8; x < 8.2; x += 2.88) {
        c.fillStyle = ['#bc8062', '#b57d64', '#b97858', '#c1866b', '#b9765b'][Math.floor(rand() * 5)];
        c.fillRect(x, z, 2.868, 0.358);
        c.fillStyle = '#61343236';
        for (let i = 0; i < 14; i++) c.fillRect(x + rand() * 1.9, z + rand() * 0.35, rand() * 0.95, 0.008);
      }
    }
    // A woven carpet with a double border and contact shadows underneath the desks.
    const length = (rows - 1) * PITCH + 3.32;
    c.fillStyle = '#222843';
    c.beginPath();
    c.roundRect(-5.43, -3.48, 10.86, length, 0.28);
    c.fill();
    c.fillStyle = '#869db719';
    for (let z = -3.34; z < length - 3.64; z += 0.052) c.fillRect(-5.28, z, 10.56, 0.017);
    for (const pad of [0.09, 0.16]) {
      c.lineWidth = 0.023;
      c.strokeStyle = '#6184ab';
      c.beginPath();
      c.roundRect(-5.43 + pad, -3.48 + pad, 10.86 - pad * 2, length - pad * 2, 0.21);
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
      [2.95, BACK + 1.34], [-5.38, -5.31], [1.02, -5.45]]) {
      radial(c, x, z, 1.74, '#140d29ee');
    }
  });
}

export function wordmark() {
  return texture(1280, 320, (c) => {
    c.save();
    c.translate(168, 160);
    c.fillStyle = '#ff925e';
    c.shadowColor = '#ff612c';
    c.shadowBlur = 32;
    for (let i = 0; i < 12; i++) {
      c.rotate(Math.PI / 6);
      c.fillRect(-18, -134 + (i % 3) * 6, 36, 140);
    }
    c.restore();
    c.fillStyle = '#fff1d9';
    c.shadowColor = '#ffbd91';
    c.shadowBlur = 15;
    c.font = 'bold 270px Georgia, serif';
    c.fillText('Claude', 350, 248);
  });
}

export function print() {
  return texture(512, 650, (c, w, h) => {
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
  });
}
