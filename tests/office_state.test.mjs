// node --test tests/office_state.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, caption, createState, expire } from '../plugins/office/web/state.js';

const T = 1_800_000_000_000;
function play(...events) {
  const state = createState();
  events.forEach((e, i) => apply(state, { t: T + i, sid: 's', project: 'shop', ...e }));
  return state;
}
const start = { ev: 'SessionStart' };
const spawn = (label, use) => ({ ev: 'PreToolUse', tool: 'Agent', spawn: 'team:scout', label, use });
const born = (agent) => ({ ev: 'SubagentStart', agent, type: 'team:scout' });

test('a session is an architect; a prompt sets its task', () => {
  const boss = play(start, { ev: 'UserPromptSubmit', label: 'fix' }).agents.get('main:s');
  assert.equal(boss.boss, true);
  assert.equal(boss.task, 'fix');
  assert.equal(boss.status, 'thinking');
});

test('a subagent gets the label of its Agent call, corrected by the result', () => {
  const state = play(start, spawn('one', 'u1'), spawn('two', 'u2'), born('b'), born('a'));
  assert.equal(state.agents.get('b').task, 'one'); // guess: first come, first served
  apply(state, { t: T + 9, sid: 's', project: 'shop', ev: 'PostToolUse', tool: 'Agent', spawn: 'team:scout', label: 'two', use: 'u2', child: 'b' });
  assert.equal(state.agents.get('b').task, 'two');
});

test('the model of a tool call replaces the guess', () => {
  const state = play(start, born('a'));
  assert.equal(state.agents.get('a').model, 'haiku');
  apply(state, { t: T, sid: 's', project: 'shop', ev: 'PreToolUse', agent: 'a', tool: 'Read', label: 'x.ts', model: 'claude-sonnet-5-6' });
  assert.equal(state.agents.get('a').model, 'sonnet');
  assert.equal(state.agents.get('a').text, 'читает: x.ts');
});

test('a late event does not bring back an agent or a session that has left', () => {
  const late = { ev: 'PostToolUse', agent: 'a', type: 'team:scout', tool: 'Read' };
  const state = play(start, born('a'), { ev: 'SubagentStop', agent: 'a' }, late);
  assert.deepEqual([...state.agents.keys()], ['main:s']);
  apply(state, { t: T, sid: 's', project: 'shop', ev: 'SessionEnd' });
  apply(state, { t: T, sid: 's', project: 'shop', ...late });
  assert.equal(state.agents.size, 0);
  apply(state, { t: T, sid: 's', project: 'shop', ev: 'UserPromptSubmit' }); // resumed
  assert.equal(state.agents.size, 1);
});

test('an idle architect with a team waits for the team', () => {
  const state = play(start, born('a'), { ev: 'Stop' });
  assert.equal(caption(state, state.agents.get('main:s')), 'ждёт команду (1)');
});

test('silence for 30 minutes removes a session, but not while its agent works', () => {
  const state = play(start, born('a'));
  const later = T + 31 * 60_000;
  apply(state, { t: later, sid: 's', project: 'shop', ev: 'PreToolUse', agent: 'a', tool: 'Read' });
  expire(state, later);
  assert.equal(state.agents.size, 2);
  expire(state, later + 31 * 60_000);
  assert.equal(state.agents.size, 0);
});
