import { PALETTE, THEMES, themeOf } from './art.js';

const shapes = {
  gear: 'M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M10.5 2h3l.5 2.6 1.8.8 2.2-1.5L20.1 6l-1.5 2.2.8 1.8 2.6.5v3l-2.6.5-.8 1.8 1.5 2.2-2.1 2.1-2.2-1.5-1.8.8-.5 2.6h-3l-.5-2.6-1.8-.8L6 20.1 3.9 18l1.5-2.2-.8-1.8-2.6-.5v-3l2.6-.5.8-1.8L3.9 6 6 3.9l2.2 1.5 1.8-.8z',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5',
  eyeOff: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM4 4l16 16',
  layers: 'M12 3 2 8l10 5 10-5z M2 12l10 5 10-5M2 16l10 5 10-5',
  folder: 'M2 7V5a1 1 0 0 1 1-1h6l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
  chevron: 'm6 9 6 6 6-6',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  arrow: 'M6 18 18 6M8 6h10v10',
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M9 4v16',
  tag: 'M3 4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM8 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2',
  sparkles: 'M10 4q.8 8 8 9-7.2 1-8 9-1-8-8-9 7-1 8-9M19 2v6m-3-3h6M19 17v4m-2-2h4',
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  shrink: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  monitor: 'M4 4h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M8 21h8m-4-3v3',
  focus: 'M12 2v4m0 12v4M2 12h4m12 0h4M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0m6 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  play: 'M6 4v16l14-8z',
  minus: 'M5 12h14',
  plus: 'M5 12h14m-7-7v14',
  box: 'M12 2 3 7v10l9 5 9-5V7z M12 22V12L3 7m9 5 9-5',
  orbit: 'M17 7C15 2 10 2 7 7s-1 14 5 14c4 0 6-4 6-7M6 9c-9 4-2 10 9 7s7-10-4-8M18 5l.2 4-4-1',
  mouse: 'M5 9a7 7 0 1 1 14 0v6a7 7 0 1 1-14 0zM5 10h14m-7-8v8',
  wheel: 'M5 9a7 7 0 1 1 14 0v6a7 7 0 1 1-14 0zM12 7v4',
  pointer: 'M4 3l6 18 3-8 8-3zM14 14l6 6',
};

export const $ = (id) => document.getElementById(id);
export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true', fill: 'none',
    stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
  path.setAttribute('d', shapes[name]);
  svg.append(path);
  return svg;
}

/** The colour of a project, as its room has it. */
export function mark(name) {
  const node = el('i', { className: 'mark' });
  node.style.background = THEMES[themeOf(name)].accent;
  return node;
}

const drawn = new WeakMap();
/**
 * Rebuilds a list only when `data` changed, so that a click is not lost under the pointer, and gives
 * the focus back to the item with the same data-key.
 */
export function redraw(node, data, build) {
  const next = JSON.stringify(data);
  if (drawn.get(node) === next) return;
  drawn.set(node, next);
  const key = node.contains(document.activeElement) ? document.activeElement.dataset.key : undefined;
  node.replaceChildren(...build());
  if (key !== undefined) [...node.querySelectorAll('[data-key]')].find((n) => n.dataset.key === key)?.focus({ preventScroll: true });
}

export function setup() {
  for (const [name, color] of Object.entries(PALETTE)) document.documentElement.style.setProperty('--' + name, color);
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon));
  for (const node of document.querySelectorAll('button[aria-label]')) node.title = node.getAttribute('aria-label');
}

export function label(node, title) {
  node.title = title;
  node.setAttribute('aria-label', title);
}

let timeout;
export function notice(message) {
  clearTimeout(timeout);
  $('notice').textContent = message;
  $('notice').hidden = false;
  timeout = setTimeout(() => { $('notice').hidden = true; }, 4600);
}

// Record only WebGL canvas frames. No desktop or audio capture and no uploads.
export function setupRecording(canvas) {
  const button = $('record');
  if (!canvas.captureStream || !window.MediaRecorder) return;
  const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/mp4'].find((s) => MediaRecorder.isTypeSupported(s));
  if (!type) return;
  button.hidden = false;
  let recorder, stream, timer;
  function reset() {
    clearInterval(timer);
    stream?.getTracks().forEach((track) => track.stop());
    recorder = null;
    button.classList.remove('active');
    button.lastElementChild.textContent = 'Запись';
    label(button, 'Записать видео');
  }
  button.onclick = () => {
    if (recorder) {
      if (recorder.state === 'recording') recorder.stop();
      return;
    }
    const chunks = [];
    try {
      stream = canvas.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7_000_000 });
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        reset();
        if (!chunks.length) return notice('Браузер не вернул кадры для записи.');
        const url = URL.createObjectURL(new Blob(chunks, { type }));
        el('a', { href: url, download: 'agent-office-' + Date.now() + (type === 'video/mp4' ? '.mp4' : '.webm') }).click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      };
      recorder.onerror = () => { reset(); notice('Браузер прервал запись.'); };
      recorder.start(1000);
      const start = Date.now();
      button.classList.add('active');
      label(button, 'Остановить и сохранить видео');
      const tick = () => { button.lastElementChild.textContent = new Date(Date.now() - start).toISOString().slice(14, 19); };
      tick();
      timer = setInterval(tick, 1000);
      notice('Идёт запись 3D-сцены. Нажми ещё раз, чтобы сохранить видео.');
    } catch {
      reset();
      notice('Браузер не смог начать запись видео.');
    }
  };
}
