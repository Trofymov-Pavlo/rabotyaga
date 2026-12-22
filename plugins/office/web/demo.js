// A made-up swarm, for `?demo`: the same events as the real log, so it uses the same code path.
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const MODELS = { 'team:worker': 'claude-sonnet-5-6', 'team:runner': 'claude-haiku-5-5', 'team:scout': 'claude-haiku-5-5' };
const TASKS = {
  'team:scout': ['Где читается конфиг', 'Кто вызывает API', 'Найти старые тесты', 'Схема базы'],
  'team:worker': ['Модуль оплаты', 'Тесты корзины', 'Экран профиля', 'Фикс авторизации', 'Экспорт в CSV'],
  'team:runner': ['Переименовать поля', 'Заголовки файлов', 'Прогнать линтер'],
};
const TOOLS = {
  'team:scout': [['Grep', 'useAuth'], ['Read', 'config.ts'], ['Glob', '**/*.test.ts'], ['Read', 'schema.prisma']],
  'team:worker': [['Read', 'cart.ts'], ['Edit', 'cart.ts'], ['Bash', 'Run the unit tests'], ['Write', 'cart.test.ts'], ['WebFetch', 'docs.example.com']],
  'team:runner': [['Edit', 'user.ts'], ['Edit', 'order.ts'], ['Bash', 'Run the linter']],
};

export function startDemo(emit) {
  let n = 0;
  const send = (project, sid, ev, more = {}) => emit([{ t: Date.now(), ev, sid, project, ...more }]);

  async function subagent(project, sid, type) {
    const id = `demo-${n++}`;
    const base = { agent: id, type, model: MODELS[type] };
    const label = pick(TASKS[type]);
    send(project, sid, 'PreToolUse', { tool: 'Agent', spawn: type, label, use: id, model: 'claude-opus-5-6' });
    send(project, sid, 'SubagentStart', { agent: id, type });
    await wait(5000 + Math.random() * 2500);
    for (let i = 0; i < 4 + Math.random() * 6; i++) {
      const [tool, what] = pick(TOOLS[type]);
      send(project, sid, 'PreToolUse', { ...base, tool, label: what });
      await wait(2500 + Math.random() * 4000);
      send(project, sid, 'PostToolUse', { ...base, tool });
      await wait(600);
    }
    send(project, sid, 'SubagentStop', base);
  }

  async function session(project, teams) {
    const sid = `demo-${project}`;
    const model = 'claude-opus-5-6';
    send(project, sid, 'SessionStart', { model });
    for (;;) {
      send(project, sid, 'UserPromptSubmit', { label: 'Swarm: сделай всё красиво' });
      await wait(2000);
      for (const team of teams) {
        const jobs = team.map(async (type, i) => {
          await wait(i * 700);
          await subagent(project, sid, type);
        });
        await wait(team.length * 700 + 500);
        send(project, sid, 'Stop', { model });
        await Promise.all(jobs);
        send(project, sid, 'PreToolUse', { model, tool: 'Bash', label: 'Проверка результата' });
        await wait(5000);
      }
      send(project, sid, 'Stop', { model, label: 'Готово' });
      await wait(9000);
    }
  }

  const s = 'team:scout', w = 'team:worker', r = 'team:runner';
  session('shop', [[s, s, s, s], [w, w, w, w, w, r, r, r]]);
  session('website', [[s, s], [w, w, r]]);
  session('mobile-app', [[w, w, w, s, r]]);
  send('old-project', 'demo-old', 'SessionStart', { model: 'claude-sonnet-5-6' });
}
