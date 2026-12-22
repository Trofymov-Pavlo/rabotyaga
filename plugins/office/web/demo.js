// A simulated team using exactly the same event path as the local hook stream.
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const roles = { worker: 'claude-sonnet-5-6', scout: 'claude-haiku-5-5', runner: 'claude-haiku-5-5' };
const team = [
  ['worker', 'Собрать сцену офиса', [
    ['Edit', 'room.js'], ['Edit', 'camera.js'], ['Read', 'layout.js'], ['Write', 'room.js'], ['Bash', 'Проверка геометрии'],
  ]],
  ['runner', 'Проверить сборку', [
    ['Bash', 'Запуск тестов'], ['Write', 'report.json'], ['Edit', 'test_office.py'], ['Bash', 'Проверка стилей'],
  ]],
  ['worker', 'Добавить монитор агента', [
    ['Write', 'screen.js'], ['WebFetch', 'threejs.org'], ['Edit', 'screen.js'], ['Read', 'state.js'], ['Edit', 'app.js'],
  ]],
  ['scout', 'Найти обработчики событий', [
    ['Grep', 'PreToolUse'], ['Read', 'record.py'], ['WebSearch', 'Claude Code hooks'], ['Read', 'server.py'],
  ]],
  ['worker', 'Собрать панель команды', [
    ['Edit', 'style.css'], ['Write', 'ui.js'], ['Bash', 'Проверка интерфейса'], ['Edit', 'index.html'], ['Read', 'app.js'],
  ]],
];

// Made-up projects where nobody works now: name and hours since the last work.
const quiet = [
  ['landing', 2], ['mobile-app', 6], ['billing', 26], ['docs', 49], ['design-system', 75], ['analytics', 122],
  ['auth-service', 200], ['telegram-bot', 320], ['search-indexer-with-a-very-long-name', 400], ['infra', 650],
  ['old-blog', 1000], ['experiments', 2200],
];
const live = ['claude-team', 'web-client', 'api-service'];

/** `list` gets what the server sends as `event: projects`. */
export function startDemo(emit, list) {
  const now = Date.now();
  list([...live.map((name) => ({ name, last: now })),
    ...quiet.map(([name, hours]) => ({ name, last: now - hours * 3_600_000 }))]);
  let n = 0;
  async function session(project, jobs, cycle) {
    const sid = 'demo-' + project;
    const send = (ev, more, ago = 0) => emit([{ t: Date.now() - ago, ev, sid, project, ...more }]);
    send('SessionStart', { model: 'claude-opus-5-6' }, 49_000);
    send('UserPromptSubmit', { label: 'Подготовить обновление ' + project }, 48_000);

    async function job([role, description, tools], index) {
      const type = 'team:' + role;
      const agent = 'demo-' + n++;
      const base = { agent, type, model: roles[role] };
      const ago = cycle ? 0 : 38_000 - index * 1900;
      send('PreToolUse', { tool: 'Agent', spawn: type, label: description, use: agent }, ago);
      send('SubagentStart', { agent, type }, ago);
      if (!cycle) {
        const [tool, label] = tools.at(-1);
        send('PreToolUse', { ...base, tool, label, use: agent + '-init' }, ago - 2600);
        send('PostToolUse', { ...base, tool, label, use: agent + '-init' }, ago - 6500);
      }
      for (let i = 0; !cycle || i < 6; i++) {
        const [tool, label] = tools[i % tools.length];
        const event = { ...base, tool, label, use: agent + '-' + i };
        send('PreToolUse', event);
        if (role === 'runner' && i % 8 === 4) {
          send('PermissionRequest', event);
          await wait(4500);
        }
        const firstCheck = !cycle && i === 0 && role === 'runner';
        await wait(firstCheck ? 760 : 5300 + index * 530 + Math.random() * 3600);
        send('PostToolUse', event);
        await wait(1220);
      }
      send('SubagentStop', base);
      send('PostToolUse', { tool: 'Agent', spawn: type, label: description, use: agent, child: agent });
    }

    do {
      const work = jobs.map(job);
      send('Stop', {});
      if (!cycle) return;
      await Promise.all(work);
      send('Stop', { label: 'Проверки завершены' });
      await wait(9100);
    } while (cycle);
  }
  session('claude-team', team, false);
  session('web-client', team.slice(2), true);
  session('api-service', team.slice(0, 2), true);
}
