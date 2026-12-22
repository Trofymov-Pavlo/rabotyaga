import { apply, caption, clock, createState, duration, expire, modelName, nameOf } from './state.js';
import { createScene } from './scene.js';
import { startDemo } from './demo.js';
import { $, el, icon, label, mark, notice, redraw, setup, setupRecording } from './ui.js';
import { ago, arrange, catalog, defaults, inOrder, noteOf, readSettings, visible, writeSettings } from './rooms.js';

setup();
const demo = new URLSearchParams(location.search).has('demo');
const compact = matchMedia('(max-width: 800px)');
let state = createState();
let project = null, selected, list = [], names = [], titles = new Map(), expanded = false;
let scene, mode = 'room', dirty = false;
let storage;
try { storage = localStorage; } catch { /* blocked: settings live until reload */ }
let settings = readSettings(storage);
// The server list of projects, all rooms, those the settings let through, and their fixed order.
let server = null, rooms = [], shown = [], order = [], ready = false, opened = false;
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
  project = agent.project;
  selected = id;
  $('log').scrollTop = 0;
  $('content').scrollTop = 0;
  if (collapsed) setCollapsed(false);
  render();
  scene?.resize(false);
  scene?.show(target);
}

/** Leaves the selected agent and looks at the whole room. */
function deselect() {
  const wasSelected = selected;
  selected = null;
  if (wasSelected) render();
  if (compact.matches) setCollapsed(true);
  scene?.resize(false);
  scene?.show('room');
}

const hasOverview = () => project !== null && shown.some((r) => r.name !== project);

/** One step back: from an agent to its room, from a room to all projects. */
function back() {
  if (!selected && hasOverview()) changeProject(null);
  else deselect();
}

function changeProject(name) {
  project = name;
  selected = null;
  closePicker();
  if (compact.matches) setCollapsed(true);
  render();
  scene?.show('room');
}

function closePicker() {
  if ($('projects').contains(document.activeElement)) $('picker').focus({ preventScroll: true });
  $('projects').hidden = true;
  $('picker').setAttribute('aria-expanded', false);
}

function openSettings(open) {
  if (open) closePicker();
  else if ($('settings').contains(document.activeElement)) $('gear').focus({ preventScroll: true });
  $('settings').hidden = !open;
  $('gear').setAttribute('aria-expanded', open);
  if (!open) return;
  renderSettings();
  $('filters').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
}

function changeSettings(next) {
  // A new filter sorts the rooms again. The eye of one room must not move the rows under the pointer.
  if (next.filter !== settings.filter) order = [];
  settings = next;
  writeSettings(storage, settings);
  render();
  if (project !== null && !shown.some((r) => r.name === project)) changeProject(null);
}

function renderSettings() {
  for (const node of $('filters').children) node.setAttribute('aria-pressed', node.dataset.filter === settings.filter);
  const now = Date.now();
  const items = inOrder(rooms, order).map((r) => ({
    name: r.name, active: r.active, note: noteOf(r, now),
    on: !settings.hidden.includes(r.name), out: !shown.includes(r),
  }));
  redraw($('toggles'), items, () => items.map(({ name, active, note, on, out }) => {
    const eye = el('button', {
      className: 'eye',
      onclick: () => changeSettings({ ...settings,
        hidden: on ? [...settings.hidden, name] : settings.hidden.filter((n) => n !== name) }),
    }, icon(on ? 'eye' : 'eyeOff'));
    eye.dataset.key = name;
    eye.setAttribute('aria-pressed', on);
    label(eye, 'Показывать комнату ' + name);
    return el('li', { className: [out ? 'out' : '', active ? 'active' : ''].join(' ') },
      mark(name), el('span', { title: name }, name), el('small', {}, note), eye);
  }));
  $('showAll').disabled = settings.filter === 'all' && !settings.hidden.length;
}

function renderProjects(agents) {
  $('project').textContent = project ?? (rooms.length ? 'Все проекты' : 'Проекты');
  $('picker').title = project ?? '';
  const choices = inOrder(rooms, order).filter((r) => r.name === project || shown.includes(r));
  const hidden = rooms.length - shown.length;
  const useless = !hidden && (!choices.length || (choices.length === 1 && choices[0].name === project));
  $('picker').disabled = useless;
  $('picker').lastElementChild.hidden = useless;
  if (useless) closePicker();
  const now = Date.now();
  const total = agents.filter((a) => shown.some((r) => r.name === a.project)).length;
  const items = [{ name: null, note: String(total) },
    ...choices.map((r) => ({ name: r.name, note: r.active ? String(r.agents) : ago(r.last, now), active: r.active }))];
  redraw($('projects'), [project, hidden, items], () => {
    const buttons = items.map(({ name, note, active }) => {
      const item = el('button', { className: active ? 'item active' : 'item', title: name ?? '', onclick: () => changeProject(name) },
        name == null ? icon('layers') : mark(name), el('span', {}, name ?? 'Все проекты'), el('small', {}, note));
      item.dataset.key = name ?? '';
      item.setAttribute('aria-current', name === project);
      return item;
    });
    if (!hidden) return buttons;
    const more = el('button', { className: 'item more', onclick: () => openSettings(true) }, `Скрыто комнат: ${hidden}`);
    more.dataset.key = '\n';
    return [...buttons, more];
  });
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

function vacantText() {
  const room = rooms.find((r) => r.name === project);
  if (!room) return rooms.length ? 'Сейчас никто не работает.' : '';
  const when = ago(room.last, Date.now());
  const who = state.workers.get(project);
  return 'Сейчас тут никого.' + (when ? ` Последняя работа: ${when}.` : '')
    + (who ? ` Последним тут был ${nameOf(who)} (${modelName(who)}).` : '');
}

function renderTeam() {
  const overview = project === null;
  const busy = overview ? shown.filter((r) => r.active) : [];
  const now = Date.now();
  const quiet = overview ? shown.filter((r) => !r.active).map((r) => ({ name: r.name, note: ago(r.last, now) })) : [];
  const data = [project, busy.map((r) => r.name),
    list.map((a) => [a.id, a.project, titles.get(a.id), a.model, a.status, caption(state, a), a.task])];
  redraw($('people'), data, () => (!overview ? list.map(row) : busy.flatMap(({ name }) => {
    const group = el('button', { className: 'group', title: name, onclick: () => changeProject(name) },
      mark(name), el('span', {}, name));
    group.dataset.key = 'room:' + name;
    return [group, ...list.filter((a) => a.project === name).map(row)];
  })));
  redraw($('quiet'), quiet, () => quiet.map(({ name, note }) => {
    const item = el('button', { className: 'item', title: name, onclick: () => changeProject(name) },
      mark(name), el('span', {}, name), el('small', {}, note));
    item.dataset.key = 'room:' + name;
    return item;
  }));
  $('agentsHeading').hidden = !list.length;
  $('count').textContent = list.length;
  $('quietHeading').hidden = !quiet.length;
  $('quietCount').textContent = quiet.length;
  const nothing = overview && rooms.length > 0 && !shown.length;
  const vacant = !ready || list.length ? '' : nothing ? 'По этим настройкам комнат нет.' : overview && !quiet.length ? '' : vacantText();
  $('vacant').textContent = vacant;
  $('vacant').hidden = !vacant;
  $('empty').hidden = !ready || rooms.length > 0;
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
  const now = Date.now();
  rooms = ready ? catalog(server, state) : [];
  order = arrange(rooms, order);
  shown = visible(inOrder(rooms, order), settings, now);
  if (ready && !opened) {
    opened = true;
    project = shown.length === 1 ? shown[0].name : null;
  }
  if (project !== null && !rooms.some((r) => r.name === project)) project = null;
  const names = new Set(shown.map((r) => r.name));
  list = agents.filter((a) => (project == null ? names.has(a.project) : a.project === project));
  titles = new Map();
  const inView = project === null || names.has(project) ? shown : inOrder(rooms, order).filter((r) => r.name === project || shown.includes(r));
  const present = agents.filter((a) => inView.some((r) => r.name === a.project));
  const keyOf = (a) => JSON.stringify([a.project, nameOf(a)]);
  const totals = new Map(), seen = new Map();
  for (const a of present) totals.set(keyOf(a), (totals.get(keyOf(a)) ?? 0) + 1);
  for (const a of present) {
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
  if (!$('settings').hidden) renderSettings();
  $('noRooms').hidden = !(project === null && rooms.length && !shown.length);
  label($('reset'), !selected && hasOverview() ? 'Все проекты' : project === null ? 'Весь офис' : 'Вся комната');
  if (!ready) return;
  const projects = inView.length
    ? inView.map((r) => ({ name: r.name, active: r.active, note: noteOf(r, now) }))
    : [{ name: '', active: false, note: '' }];
  scene?.sync(state, { agents: present, titles, projects, project, id: selected }, instant);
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
  $('reset').onclick = back;
  $('agent').onclick = () => scene.show('agent');
  $('screen').onclick = () => scene.show('screen');
  $('tour').onclick = () => {
    const active = mode === 'tour';
    deselect();
    if (!active) scene.show('tour');
  };
}

setCollapsed(collapsed);
if (document.createElement('canvas').getContext('webgl2')) setupScene();
else {
  for (const node of document.querySelectorAll('#camera, #names, #effects, .tools .divider, #card .switch')) node.hidden = true;
  $('noGL').hidden = false;
  setCollapsed(false);
}
$('gear').onclick = () => openSettings($('settings').hidden);
for (const node of $('filters').children) node.onclick = () => changeSettings({ ...settings, filter: node.dataset.filter });
$('showAll').onclick = $('restore').onclick = () => {
  changeSettings(defaults());
  // Both buttons stop being usable now: keep the keyboard somewhere sensible.
  if (!$('settings').hidden) $('filters').firstElementChild.focus({ preventScroll: true });
  else $('gear').focus({ preventScroll: true });
};
$('picker').onclick = () => {
  openSettings(false);
  $('projects').hidden = !$('projects').hidden;
  $('picker').setAttribute('aria-expanded', !$('projects').hidden);
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#projects, #picker')) closePicker();
  if (!e.target.closest('#settings, #gear')) openSettings(false);
});
$('collapse').onclick = () => setCollapsed(!collapsed);
$('back').onclick = deselect;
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
  if (!$('settings').hidden) {
    if (event.key === 'Escape') openSettings(false);
    return;
  }
  switch (event.key) {
    case 'Escape':
      if (!$('projects').hidden) closePicker();
      else if (mode === 'screen') scene.show('agent');
      else back();
      break;
    case 'ArrowLeft': move(-1); break;
    case 'ArrowRight': move(1); break;
    case '+': case '=': scene?.zoom(1.26); break;
    case '-': scene?.zoom(1 / 1.26); break;
    case '0': back(); break;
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
  startDemo(receive, (projects) => { server = projects; });
  ready = true;
  render(true);
} else {
  const source = new EventSource('/events');
  source.addEventListener('backlog', (message) => {
    state = createState();
    for (const event of JSON.parse(message.data)) apply(state, event);
    expire(state, Date.now());
    ready = true;
    status('В эфире');
    render(true);
    if (!rooms.length && compact.matches) setCollapsed(false);
  });
  source.addEventListener('projects', (message) => {
    server = JSON.parse(message.data);
    if (ready) receive([]);
  });
  source.addEventListener('message', (message) => receive(JSON.parse(message.data)));
  source.addEventListener('error', () => {
    status('Переподключение…', 'offline');
    render();
  });
}
