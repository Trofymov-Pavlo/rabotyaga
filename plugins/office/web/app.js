import { apply, caption, createState, expire, nameOf } from './state.js';
import { createScene } from './scene.js';
import { startDemo } from './demo.js';

const $ = (id) => document.getElementById(id);
const MODELS = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable', other: 'другие' };

let state = createState();
let selected = null;
const scene = createScene($('scene'), (id) => select(id));

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const dot = (model) => el('span', { className: `dot ${model}` });
const clock = (t) => new Date(t).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function select(id) {
  selected = id === selected ? null : id;
  render();
}

function renderProjects(agents) {
  const nav = $('projects');
  const focused = document.activeElement?.dataset?.key;
  const names = [...state.projects.keys()].sort((a, b) => {
    const busy = (p) => agents.some((x) => x.project === p);
    return busy(b) - busy(a) || a.localeCompare(b);
  });
  nav.replaceChildren(...names.flatMap((project) => {
    const team = agents.filter((a) => a.project === project);
    const head = el('button', { className: `project ${team.length ? '' : 'quiet'}`, onclick: () => scene.flyTo(project) },
      project, el('span', {}, team.length ? String(team.length) : 'пусто'));
    head.dataset.key = `p:${project}`;
    return [head, ...team.map((agent) => {
      const text = caption(state, agent);
      const row = el('button', { className: `agent ${agent.status}`, title: agent.task || text, onclick: () => select(agent.id) },
        dot(agent.model), el('b', {}, nameOf(agent)), el('span', {}, text));
      row.setAttribute('aria-pressed', agent.id === selected);
      row.dataset.key = agent.id;
      return row;
    })];
  }));
  if (focused) [...nav.children].find((n) => n.dataset.key === focused)?.focus();
}

function renderCard() {
  const agent = state.agents.get(selected);
  $('card').hidden = !agent;
  if (!agent) {
    selected = null;
    return;
  }
  const close = el('button', { className: 'close', onclick: () => select(selected) }, '×');
  close.setAttribute('aria-label', 'Закрыть');
  $('card').replaceChildren(
    close,
    el('h2', {}, dot(agent.model), nameOf(agent)),
    el('p', { className: 'meta' }, `${agent.project} · ${agent.modelId || MODELS[agent.model]} · с ${clock(agent.since)}`),
    ...(agent.task ? [el('p', {}, agent.task)] : []),
    el('p', {}, el('b', {}, 'Сейчас: '), caption(state, agent)),
    el('ol', {}, ...agent.log.slice().reverse().map((entry) => el('li', {}, el('time', {}, clock(entry.t)), el('span', {}, entry.text)))),
  );
}

function render(instant = false) {
  const agents = [...state.agents.values()].sort((a, b) => b.boss - a.boss || a.since - b.since);
  renderProjects(agents);
  renderCard();
  $('legend').replaceChildren(...Object.entries(MODELS).flatMap(([key, name]) => {
    const count = agents.filter((a) => a.model === key).length;
    return count ? [el('li', {}, dot(key), `${name} `, el('b', {}, String(count)))] : [];
  }));
  $('empty').hidden = state.projects.size > 0;
  scene.sync(state, selected, instant);
}

let dirty = false;
function receive(events) {
  for (const event of events) apply(state, event);
  if (dirty) return;
  dirty = true;
  setTimeout(() => { dirty = false; render(); }, 100); // a swarm sends many events at once
}

setInterval(() => { expire(state, Date.now()); render(); }, 20_000);

if (new URLSearchParams(location.search).has('demo')) {
  $('status').textContent = 'Демо: придуманные агенты';
  startDemo(receive);
} else {
  const source = new EventSource('/events'); // reconnects by itself, then gets a new backlog
  source.addEventListener('backlog', (message) => {
    state = createState();
    for (const event of JSON.parse(message.data)) apply(state, event);
    expire(state, Date.now());
    $('status').textContent = 'В прямом эфире, все проекты';
    render(true);
  });
  source.addEventListener('message', (message) => receive(JSON.parse(message.data)));
  source.addEventListener('error', () => { $('status').textContent = 'Нет связи с сервером, пробую снова…'; });
}
