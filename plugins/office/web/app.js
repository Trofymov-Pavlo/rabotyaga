import { apply, caption, clock, createState, duration, expire, modelName, nameOf } from './state.js';
import { createScene } from './scene.js';
import { startDemo } from './demo.js';
import { $, el, icon, label, notice, setup, setupRecording } from './ui.js';

setup();
const demo = new URLSearchParams(location.search).has('demo');
const compact = matchMedia('(max-width: 800px)');
let state = createState();
let project, selected, list = [], names = [], titles = new Map(), expanded = false;
let scene, mode = 'room', dirty = false, autoProject = true;
let collapsed = compact.matches;

function insets() {
  const panel = $('panel').getBoundingClientRect();
  const overlay = compact.matches && (innerHeight > 530 || !selected || collapsed);
  const top = overlay ? Math.min(innerHeight * 0.38, panel.bottom + 5) : 73;
  const bottom = innerHeight - $('camera').getBoundingClientRect().top + 8;
  return { left: overlay || collapsed ? 0 : panel.right + 8, top, bottom };
}

function pressed(id, value) { $(id).setAttribute('aria-pressed', value); }
function setMode(next) {
  mode = next;
  for (const id of ['screen', 'agent', 'tour']) pressed(id, mode === id);
}

function setCollapsed(value) {
  collapsed = value;
  document.body.classList.toggle('collapsed', collapsed);
  $('content').hidden = collapsed;
  $('collapse').setAttribute('aria-expanded', !collapsed);
  label($('collapse'), collapsed ? 'Показать команду' : 'Свернуть панель');
  closePicker();
  scene?.resize();
}

function select(id, target = 'agent') {
  const agent = state.agents.get(id);
  if (!agent) return;
  if (project === null && selected == null) project = agent.project;
  selected = id;
  $('log').scrollTop = 0;
  $('content').scrollTop = 0;
  if (collapsed) setCollapsed(false);
  render();
  scene?.resize(false);
  scene?.show(target);
}

function reset() {
  const wasSelected = selected;
  selected = null;
  if (wasSelected) render();
  if (compact.matches) setCollapsed(true);
  scene?.resize(false);
  scene?.show('room');
}

function changeProject(name) {
  project = name;
  autoProject = false;
  selected = null;
  closePicker();
  if (compact.matches) setCollapsed(true);
  render();
  scene?.show('room');
}

function closePicker() {
  $('projects').hidden = true;
  $('picker').setAttribute('aria-expanded', false);
}

function renderProjects(agents) {
  $('project').textContent = project ?? (names.length ? 'Все проекты' : 'Проекты');
  $('picker').disabled = names.length < 2;
  $('picker').lastElementChild.hidden = names.length < 2;
  const choices = [null, ...names];
  const buttons = choices.map((name) => {
    const count = name == null ? agents.length : agents.filter((a) => a.project === name).length;
    const item = el('button', { className: 'item', onclick: () => changeProject(name) },
      icon(name == null ? 'layers' : 'folder'), el('span', {}, name ?? 'Все проекты'), el('small', {}, String(count)));
    item.setAttribute('aria-current', name === project);
    return item;
  });
  const focused = [...$('projects').children].indexOf(document.activeElement);
  $('projects').replaceChildren(...buttons);
  if (focused >= 0) buttons[focused]?.focus({ preventScroll: true });
}

function row(agent) {
  const title = titles.get(agent.id);
  const text = caption(state, agent);
  const avatar = el('span', { className: 'avatar' }, el('span', { className: 'bot' }, el('i')));
  const name = el('div', { className: 'line' }, el('b', {}, title), el('span', { className: 'model' }, modelName(agent)));
  const button = el('button', {
    className: ['agent', agent.model, agent.status, agent.boss ? 'boss' : ''].join(' '),
    title: agent.task || text, onclick: () => select(agent.id),
  }, avatar, el('div', { className: 'lines' }, name, el('span', { className: 'action' }, text)));
  button.dataset.key = agent.id;
  return button;
}

function renderTeam() {
  const focused = document.activeElement?.dataset.key;
  const rows = project != null ? list.map(row) : names.flatMap((name) => [
    el('button', { className: 'group', onclick: () => changeProject(name) }, icon('folder'), name),
    ...list.filter((a) => a.project === name).map(row),
  ]);
  $('people').replaceChildren(...rows);
  if (focused) rows.find((n) => n.dataset.key === focused)?.focus({ preventScroll: true });
  $('count').textContent = list.length;
  $('empty').hidden = list.length > 0;
  $('events').disabled = !list.length;
}

function renderCard(a) {
  $('identity').replaceChildren(el('strong', {}, titles.get(a.id)), el('small', {},
    (a.modelId || modelName(a)) + ' · ' + clock(a.since)));
  $('prev').hidden = $('next').hidden = list.length < 2;
  $('details').replaceChildren(
    ...(a.task ? [el('div', { className: 'heading' }, 'Задача'), el('p', {}, a.task)] : []),
    el('div', { className: 'heading' }, 'Сейчас'),
    el('p', { className: a.status === 'permission' ? 'permission' : 'current' }, caption(state, a)),
  );
}

function renderHistory(agent) {
  $('history').hidden = !agent && (!expanded || !list.length);
  $('events').setAttribute('aria-expanded', !$('history').hidden);
  $('events').hidden = !!agent;
  if ($('history').hidden) return;
  $('historyTitle').textContent = agent ? 'Журнал агента' : 'События команды';
  const entries = (agent ? [agent] : list).flatMap((a) => a.log.map((item) => ({ a, item })));
  const nodes = entries.reverse().sort((x, y) => y.item.t - x.item.t).slice(0, 40).map(({ a, item }) => {
    const stamp = el('div', { className: 'stamp ' + a.model }, el('time', {}, clock(item.t)),
      agent ? item.tool || '' : titles.get(a.id), el('small', {}, duration(item)));
    return el('li', { className: item.failed ? 'failed' : '' }, stamp, item.text);
  });
  $('log').replaceChildren(...(nodes.length ? nodes : [el('li', {}, 'Пока нет действий')]));
}

function render(instant = false) {
  const agents = [...state.agents.values()].sort((a, b) => b.boss - a.boss || a.since - b.since);
  names = [...state.projects.keys()];
  if (autoProject || (project !== null && !state.projects.has(project))) {
    if (!agents.some((a) => a.project === project)) project = agents[0]?.project ?? names[0];
  }
  list = project == null ? agents : agents.filter((a) => a.project === project);
  titles = new Map();
  const keyOf = (a) => JSON.stringify([a.project, nameOf(a)]);
  const totals = new Map(), seen = new Map();
  for (const a of list) totals.set(keyOf(a), (totals.get(keyOf(a)) ?? 0) + 1);
  for (const a of list) {
    const name = nameOf(a);
    const key = keyOf(a);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    const number = totals.get(key) > 1;
    titles.set(a.id, name.charAt(0).toUpperCase() + name.slice(1) + (number ? ' ' + n : ''));
  }
  const agent = list.find((a) => a.id === selected);
  if (!agent && selected) {
    selected = null;
    if (compact.matches) setCollapsed(true);
  }
  document.body.classList.toggle('inspecting', !!agent);
  $('card').hidden = !agent;
  $('team').hidden = !!agent;
  renderProjects(agents);
  if (agent) renderCard(agent);
  else renderTeam();
  renderHistory(agent);
  const projects = project === null && names.length ? names : [project ?? ''];
  scene?.sync(state, { agents: list, titles, projects, project, id: selected }, instant);
}

function move(step) {
  const pos = list.findIndex((a) => a.id === selected);
  if (pos >= 0) select(list[(pos + step + list.length) % list.length].id, mode === 'screen' ? 'screen' : 'agent');
}

function toggle(id, setter) {
  const value = $(id).getAttribute('aria-pressed') !== 'true';
  setter(value);
  pressed(id, value);
}

function setupScene() {
  scene = createScene($('scene'), {
    insets, select, project: changeProject, mode: setMode,
    zoom(n) { if ($('zoom').textContent !== n + '%') $('zoom').textContent = n + '%'; },
  });
  setupRecording($('scene').querySelector('canvas'));
  pressed('effects', !matchMedia('(prefers-reduced-motion: reduce)').matches);
  $('names').onclick = () => toggle('names', scene.names);
  $('effects').onclick = () => toggle('effects', scene.effects);
  $('in').onclick = () => scene.zoom(1.26);
  $('out').onclick = () => scene.zoom(1 / 1.26);
  $('zoom').onclick = () => scene.show(mode === 'free' ? 'room' : mode);
  $('reset').onclick = reset;
  $('agent').onclick = () => scene.show('agent');
  $('screen').onclick = () => scene.show('screen');
  $('tour').onclick = () => {
    const active = mode === 'tour';
    reset();
    if (!active) scene.show('tour');
  };
}

setCollapsed(collapsed);
if (document.createElement('canvas').getContext('webgl2')) setupScene();
else {
  for (const selector of ['#camera', '.tools', '.switch']) document.querySelector(selector).hidden = true;
  $('noGL').hidden = false;
  setCollapsed(false);
}
$('picker').onclick = () => {
  $('projects').hidden = !$('projects').hidden;
  $('picker').setAttribute('aria-expanded', !$('projects').hidden);
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#projects, #picker')) closePicker();
});
$('collapse').onclick = () => setCollapsed(!collapsed);
$('back').onclick = reset;
$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('events').onclick = () => {
  expanded = !expanded;
  renderHistory();
  if (expanded) $('content').scrollTop = $('content').scrollHeight;
};
$('full').hidden = !document.fullscreenEnabled;
$('full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { notice('Браузер заблокировал полноэкранный режим.'); }
};
document.addEventListener('fullscreenchange', () => {
  const full = !!document.fullscreenElement;
  $('full').replaceChildren(icon(full ? 'shrink' : 'expand'));
  label($('full'), full ? 'Выйти из полноэкранного режима' : 'Во весь экран');
});
compact.addEventListener('change', () => setCollapsed(compact.matches && !selected));
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  switch (event.key) {
    case 'Escape':
      if (!$('projects').hidden) closePicker();
      else if (mode === 'screen') scene.show('agent');
      else reset();
      break;
    case 'ArrowLeft': move(-1); break;
    case 'ArrowRight': move(1); break;
    case '+': case '=': scene?.zoom(1.26); break;
    case '-': scene?.zoom(1 / 1.26); break;
    case '0': reset(); break;
  }
});

function receive(events) {
  for (const event of events) apply(state, event);
  if (dirty) return;
  dirty = true;
  setTimeout(() => { dirty = false; render(); }, 95);
}

function status(text, cls = '') {
  $('status').className = cls;
  $('status').lastElementChild.textContent = text;
}

setInterval(() => { expire(state, Date.now()); render(); }, 20_000);
if (demo) {
  status('Демо', 'demo');
  $('source').href = '?live';
  $('source').replaceChildren('В эфир', icon('arrow'));
  $('source').title = 'Показать реальные сессии Claude Code';
  startDemo(receive);
  render(true);
} else {
  const source = new EventSource('/events');
  source.addEventListener('backlog', (message) => {
    state = createState();
    for (const event of JSON.parse(message.data)) apply(state, event);
    expire(state, Date.now());
    if (!state.agents.size && compact.matches) setCollapsed(false);
    status('В эфире');
    render(true);
  });
  source.addEventListener('message', (message) => receive(JSON.parse(message.data)));
  source.addEventListener('error', () => {
    status('Переподключение…', 'offline');
    render();
  });
}
