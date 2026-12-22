// Which rooms the office shows, in what order and with what note. No DOM: tested by
// tests/office_rooms.test.mjs.

const DAY = 86_400_000;
const KEY = 'office.rooms';
export const FILTERS = ['all', 'week', 'day', 'active'];
const SPAN = { all: Infinity, week: 7 * DAY, day: DAY, active: 0 };

/**
 * Merges the server list of projects with the live state. `server` is null when there is no list
 * (not received yet): then every project of the state gets a room. With a list, an unlisted project
 * gets a room only while it has agents, so temporary folders disappear.
 */
export function catalog(server, state) {
  const agents = new Map();
  for (const a of state.agents.values()) agents.set(a.project, (agents.get(a.project) ?? 0) + 1);
  const listed = new Map(server
    ? server.filter((p) => typeof p?.name === 'string' && p.name).map((p) => [p.name, Number(p.last) || 0])
    : state.projects);
  return [...new Set([...listed.keys(), ...agents.keys()])].map((name) => ({
    name,
    agents: agents.get(name) ?? 0,
    active: agents.has(name),
    last: Math.max(listed.get(name) ?? 0, state.projects.get(name) ?? 0),
  }));
}

const byRelevance = (a, b) => b.active - a.active || b.last - a.last || a.name.localeCompare(b.name);

/** Keeps the established order of names, so that rooms do not jump around; new ones go last. */
export function arrange(rooms, order = []) {
  const known = new Set(order);
  return [...order, ...rooms.filter((r) => !known.has(r.name)).sort(byRelevance).map((r) => r.name)];
}

export const inOrder = (rooms, order) => {
  const map = new Map(rooms.map((r) => [r.name, r]));
  return order.map((name) => map.get(name)).filter(Boolean);
};

/** A hidden room stays hidden; a room with agents passes every time filter. */
export const visible = (rooms, settings, now) => rooms.filter((r) =>
  !settings.hidden.includes(r.name) && (r.active || settings.filter === 'all' || now - r.last < SPAN[settings.filter]));

export const defaults = () => ({ filter: 'all', hidden: [] });

export function readSettings(storage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    return {
      filter: FILTERS.includes(saved?.filter) ? saved.filter : 'all',
      hidden: Array.isArray(saved?.hidden) ? saved.hidden.filter((n) => typeof n === 'string') : [],
    };
  } catch {
    return defaults();
  }
}

export function writeSettings(storage, settings) {
  try { storage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode or full: keep in memory */ }
}

export function plural(n, one, few, many) {
  const tens = n % 100, ones = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (ones === 1) return one;
  return ones >= 2 && ones <= 4 ? few : many;
}

const count = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

/** Time since `last` in calendar days of this computer. */
export function ago(last, now) {
  if (!last) return '';
  const midnight = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(now) - midnight(last)) / DAY);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 7) return `${count(days, 'день', 'дня', 'дней')} назад`;
  if (days < 30) return days < 14 ? 'неделю назад' : `${count(Math.floor(days / 7), 'неделю', 'недели', 'недель')} назад`;
  if (days < 365) return days < 60 ? 'месяц назад' : `${count(Math.floor(days / 30), 'месяц', 'месяца', 'месяцев')} назад`;
  return days < 730 ? 'год назад' : `${count(Math.floor(days / 365), 'год', 'года', 'лет')} назад`;
}

export const noteOf = (room, now) => (room.active ? count(room.agents, 'агент', 'агента', 'агентов') : ago(room.last, now));
