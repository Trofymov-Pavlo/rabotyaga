// Turns the event log into "who is in the office and what are they doing". No DOM, no 3D: tested by
// tests/office_state.test.mjs.

const MINUTE = 60_000;
const GONE_AFTER = 30 * MINUTE; // a closed terminal sends no SessionEnd
const LOG_SIZE = 40;

const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
// SubagentStart has no model; the first tool call corrects this guess.
const MODEL_OF_TYPE = { 'team:worker': 'sonnet', 'team:runner': 'haiku', 'team:scout': 'haiku' };

const PLACES = {
  Read: 'library', Grep: 'library', Glob: 'library', LSP: 'library',
  Bash: 'servers', PowerShell: 'servers',
  WebFetch: 'web', WebSearch: 'web',
};
const VERBS = {
  Read: 'читает', Grep: 'ищет', Glob: 'ищет файлы', Edit: 'правит', Write: 'пишет',
  NotebookEdit: 'правит', Bash: 'запускает', WebFetch: 'читает сайт', WebSearch: 'ищет в сети',
  Agent: 'поручает', Task: 'поручает', Skill: 'берёт скилл',
};

export const family = (model = '') => FAMILIES.find((f) => model.includes(f)) ?? 'other';
export const placeOf = (tool = '') => PLACES[tool] ?? (tool.startsWith('mcp__') ? 'web' : 'desk');

function phrase(tool, label) {
  const verb = VERBS[tool] ?? (tool.startsWith('mcp__') ? tool.split('__').pop() : tool);
  return label ? `${verb}: ${label}` : verb;
}

export function createState() {
  return { agents: new Map(), projects: new Map(), workers: new Map(), pending: new Map(), closed: new Map() };
}

const bossId = (sid) => `main:${sid}`;

function note(agent, t, text, fields = {}) {
  agent.log.push({ t, text, ...fields });
  if (agent.log.length > LOG_SIZE) agent.log.shift();
}

function add(state, e, id, boss) {
  const model = e.model ? family(e.model) : (MODEL_OF_TYPE[e.type] ?? 'other');
  const agent = {
    id, boss, sid: e.sid, project: e.project, type: boss ? '' : e.type || 'agent', model,
    modelId: e.model ?? '', task: '', status: 'thinking', tool: '', text: boss ? 'на месте' : 'получает задачу',
    since: e.t, last: e.t, log: [],
  };
  state.agents.set(id, agent);
  return agent;
}

function removeSession(state, sid) {
  for (const agent of state.agents.values()) if (agent.sid === sid) state.agents.delete(agent.id);
  state.pending.delete(sid);
}

export function apply(state, e) {
  if (!e.sid || !e.ev) return;
  if (e.ev === 'SessionEnd') {
    removeSession(state, e.sid);
    state.closed.set(e.sid, e.t);
    return;
  }
  // Tool hooks run in the background, so one can land just after the agent that sent it has left.
  if (e.ev === 'SessionStart' || e.ev === 'UserPromptSubmit') state.closed.delete(e.sid);
  if (state.closed.has(e.sid)) return;
  if (e.agent && e.ev !== 'SubagentStart' && !state.agents.has(e.agent)) {
    if (e.ev === 'SubagentStop' || state.closed.has(e.agent)) return;
  }

  state.projects.set(e.project, Math.max(e.t, state.projects.get(e.project) ?? 0));
  const boss = state.agents.get(bossId(e.sid)) ?? add(state, e.agent ? { ...e, model: '' } : e, bossId(e.sid), true);
  boss.last = e.t;
  let agent = boss;
  if (e.agent) {
    if (e.ev === 'SubagentStart') state.closed.delete(e.agent);
    agent = state.agents.get(e.agent) ?? add(state, e, e.agent, false);
    agent.last = e.t;
  }
  state.workers.set(e.project, agent); // stays after the agent leaves: "who worked here last"
  if (e.model) {
    agent.model = family(e.model);
    agent.modelId = e.model;
  }

  // Match concurrent tools by id. Do not copy arguments or tool output into the display.
  if (e.tool && (e.ev === 'PostToolUse' || e.ev === 'PostToolUseFailure')) {
    const call = agent.log.findLast((entry) => entry.tool === e.tool && entry.use === e.use && entry.finished == null);
    if (call) {
      call.finished = e.t;
      call.failed = e.ev === 'PostToolUseFailure';
    }
  }
  const set = (status, tool, text) => Object.assign(agent, { status, tool, text });
  switch (e.ev) {
    case 'SessionStart':
      set('idle', '', 'ждёт задачу');
      break;
    case 'UserPromptSubmit':
      set('thinking', '', 'думает');
      if (e.label) {
        agent.task = e.label;
        note(agent, e.t, `Задача: ${e.label}`);
      }
      break;
    case 'PreToolUse':
      set('tool', e.tool, phrase(e.tool, e.label));
      note(agent, e.t, agent.text, { tool: e.tool, use: e.use });
      if (e.spawn) {
        const queue = state.pending.get(e.sid) ?? [];
        queue.push({ use: e.use, type: e.spawn, label: e.label ?? '' });
        state.pending.set(e.sid, queue);
      }
      break;
    case 'PostToolUse': {
      if (e.spawn) {
        const child = state.agents.get(e.child);
        if (child && e.label) child.task = e.label; // exact match, replaces the guess
        dropPending(state, e.sid, (p) => p.use === e.use);
      }
      set('thinking', '', 'думает');
      break;
    }
    case 'PostToolUseFailure':
      if (e.spawn) dropPending(state, e.sid, (p) => p.use === e.use);
      set('thinking', '', 'разбирает ошибку');
      note(agent, e.t, `Ошибка: ${phrase(e.tool, e.label)}`);
      break;
    case 'PermissionRequest':
      set('permission', e.tool, `ждёт разрешения: ${e.label || e.tool}`);
      note(agent, e.t, agent.text);
      break;
    case 'SubagentStart': {
      const match = dropPending(state, e.sid, (p) => p.type === e.type);
      if (match) agent.task = match.label;
      set('thinking', '', 'получает задачу');
      note(agent, e.t, agent.task ? `Задача: ${agent.task}` : 'Пришёл');
      break;
    }
    case 'SubagentStop':
      note(boss, e.t, `Сдано: ${agent.task || agent.type}`);
      state.agents.delete(agent.id);
      state.closed.set(agent.id, e.t);
      break;
    case 'Stop':
      set('idle', '', 'ждёт тебя');
      if (e.label) note(agent, e.t, `Ответ: ${e.label}`);
      break;
  }
}

function dropPending(state, sid, test) {
  const queue = state.pending.get(sid) ?? [];
  const i = queue.findIndex(test);
  return i < 0 ? undefined : queue.splice(i, 1)[0];
}

/** Removes who has been silent for too long. A session stays while one of its agents works. */
export function expire(state, now) {
  for (const agent of state.agents.values()) {
    if (now - agent.last < GONE_AFTER) continue;
    if (agent.boss) removeSession(state, agent.sid);
    else state.agents.delete(agent.id);
  }
}

export const teamOf = (state, boss) => [...state.agents.values()].filter((a) => a.sid === boss.sid && !a.boss);

/** What the label of an agent shows; a boss who waits for its team says so. */
export function caption(state, agent) {
  if (agent.boss && agent.status === 'idle') {
    const team = teamOf(state, agent).length;
    if (team) return `ждёт команду (${team})`;
  }
  return agent.text;
}

export const nameOf = (agent) => (agent.boss ? 'Архитектор' : agent.type.split(':').pop());

export const modelName = (a) => ({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku', fable: 'Fable' }[a.model] ?? 'Claude');
const time = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const clock = (t) => time.format(t);
export const duration = (entry) => entry.finished == null ? '' : Math.max(0, (entry.finished - entry.t) / 1000).toFixed(1) + ' с';
