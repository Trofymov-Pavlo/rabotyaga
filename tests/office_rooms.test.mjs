// node --test tests/office_rooms.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { ago, arrange, catalog, inOrder, noteOf, plural, readSettings, visible, writeSettings } from '../plugins/office/web/rooms.js';
import { apply, createState } from '../plugins/office/web/state.js';

const DAY = 86_400_000;
const NOW = new Date(2026, 11, 22, 12).getTime();
const event = (project, ev = 'SessionStart', t = NOW, sid = project) => ({ t, ev, sid, project });
function stateOf(...events) {
  const state = createState();
  for (const e of events) apply(state, e);
  return state;
}
const names = (rooms) => rooms.map((r) => r.name);
const room = (name, days, active = false) => ({ name, active, agents: active ? 1 : 0, last: NOW - days * DAY });

test('the server list is merged with the live state', () => {
  const state = stateOf(event('new'), event('shop', 'SessionStart', NOW - 5));
  const rooms = catalog([{ name: 'shop', last: NOW - 100 }, { name: 'old', last: NOW - DAY }], state);
  assert.deepEqual(names(rooms), ['shop', 'old', 'new']);
  assert.deepEqual(rooms[0], { name: 'shop', agents: 1, active: true, last: NOW - 5 });
  assert.equal(rooms[1].active, false);
});

test('an unlisted project disappears when its agents leave; without a list it stays', () => {
  const state = stateOf(event('tmp'), event('tmp', 'SessionEnd'));
  assert.deepEqual(catalog([{ name: 'shop', last: 1 }], state).map((r) => r.name), ['shop']);
  assert.deepEqual(names(catalog(null, state)), ['tmp']);
  assert.equal(state.workers.get('tmp').boss, true); // still known: who worked there last
});

test('filters by age; a room with agents always passes', () => {
  const rooms = [room('busy', 40, true), room('today', 0.5), room('week', 3), room('old', 20)];
  const show = (filter, hidden = []) => names(visible(rooms, { filter, hidden }, NOW));
  assert.deepEqual(show('all'), ['busy', 'today', 'week', 'old']);
  assert.deepEqual(show('week'), ['busy', 'today', 'week']);
  assert.deepEqual(show('day'), ['busy', 'today']);
  assert.deepEqual(show('active'), ['busy']);
  assert.deepEqual(show('all', ['busy', 'old']), ['today', 'week']); // hidden even when active
});

test('active first, then the latest; the order stays and new rooms go last', () => {
  const rooms = [room('old', 9), room('fresh', 1), room('busy', 30, true)];
  const order = arrange(rooms);
  assert.deepEqual(order, ['busy', 'fresh', 'old']);
  const later = [room('old', 0, true), room('fresh', 1), room('busy', 30), room('new', 0, true)];
  assert.deepEqual(names(inOrder(later, arrange(later, order))), ['busy', 'fresh', 'old', 'new']);
  assert.deepEqual(arrange(later), ['new', 'old', 'fresh', 'busy']); // recomputed on load or settings change
});

test('Russian plurals and relative time', () => {
  const word = (n) => plural(n, 'агент', 'агента', 'агентов');
  assert.deepEqual([1, 2, 5, 11, 12, 21, 22, 111].map(word),
    ['агент', 'агента', 'агентов', 'агентов', 'агентов', 'агент', 'агента', 'агентов']);
  assert.deepEqual([0, 1, 3, 5, 7, 15, 30, 70, 400].map((d) => ago(NOW - d * DAY, NOW)), ['сегодня', 'вчера',
    '3 дня назад', '5 дней назад', 'неделю назад', '2 недели назад', 'месяц назад', '2 месяца назад', 'год назад']);
  assert.equal(ago(new Date(2026, 11, 21, 23).getTime(), new Date(2026, 11, 22, 1).getTime()), 'вчера');
  assert.equal(noteOf(room('a', 3, true), NOW), '1 агент');
  assert.equal(noteOf(room('a', 1), NOW), 'вчера');
});

test('broken or unavailable storage gives the default settings', () => {
  const standard = { filter: 'all', hidden: [] };
  const holding = (value) => ({ getItem: () => value });
  for (const value of [null, '', '{', '7', '"x"', '{"filter":"year","hidden":"a"}']) {
    assert.deepEqual(readSettings(holding(value)), standard);
  }
  assert.deepEqual(readSettings(undefined), standard);
  assert.deepEqual(readSettings({ getItem() { throw new Error('denied'); } }), standard);
  assert.deepEqual(readSettings(holding('{"filter":"day","hidden":["a",1]}')), { filter: 'day', hidden: ['a'] });
  assert.doesNotThrow(() => writeSettings(undefined, standard));
});
