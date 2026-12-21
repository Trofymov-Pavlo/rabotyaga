**[English](README.md)** | Русский

# team — плагин для Claude Code

Основная сессия на Opus планирует и проверяет. Объёмную работу делает сабагент на Sonnet, поиск — сабагент на Haiku. В плагине также есть правила написания кода и объяснения в стиле STE.

## Что внутри

| Компонент | Тип | Модель | Назначение |
|---|---|---|---|
| `team:worker` | сабагент | Sonnet | Объёмная и рутинная работа: файлы, правки по плану, тесты, разметка. Делает только порученное и возвращает итог: что сделано, что нет. |
| `team:scout` | сабагент | Haiku | Только чтение (Read, Grep, Glob). Ищет и возвращает короткую выжимку. |
| `/team:orchestrator` | скил | основная сессия | Правила оркестратора: планировать, делегировать, фильтровать данные кодом, проверять результат. |
| `/team:karpathy-guidelines` | скил | основная сессия | Четыре правила кода: подумать до кода, простота, точечные правки, работа от цели. |
| `/team:ste-explain` | скил | основная сессия | Объяснение в стиле ASD-STE100. Можно попросить «80% STE». |

## Структура

Каталог `pavel-tools` (`.claude-plugin/marketplace.json`) содержит несколько плагинов, каждый в своей папке:

| Плагин | Папка | Статус |
|---|---|---|
| `team` | `plugins/team/` | готов |
| `dev` | `plugins/dev/` | готов: хуки, worktree, merge, стиль `dev:fin`, context7 (план в `docs/backlog/backlog.md`) |

## Плагин dev

| Хук | Когда | Что делает |
|---|---|---|
| `branch_guard.py` | перед Bash | Запрещает `git commit`, `git merge`, `git push` на `main`, `master`, `develop`. Пропускает первый коммит репозитория, коммит, завершающий слияние, и команду с префиксом `DEV_MERGE=1`. Отключение для репозитория: `git config dev.branch-guard false`. |
| `no_claude_credit.py` | перед Bash | Запрещает `git commit` и `gh pr create\|edit`, если в сообщении есть `Co-Authored-By` с Claude или Anthropic или «Generated with Claude Code». Claude повторяет команду без этой строки. |
| `protect_files.py` | перед Edit, Write | Запрещает править `.env*` (кроме `.example`, `.sample`), lock-файлы и уже записанные миграции Prisma. Список меняется в `.claude/protected-files` репозитория: glob на строку, `!glob` разрешает. |
| `check_file.py` | после Edit, Write | ESLint с кешем для `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, ruff для `.py` — ближайший `node_modules/.bin` или `.venv/bin`. Молчит, если всё чисто или линтера нет. |
| `session_start.py` | при старте сессии | Показывает ветку, незакоммиченные файлы и файл возобновления (`REPRISE.md` или `qg/REPRISE.md`), не больше 40 строк. |

| Компонент | Назначение |
|---|---|
| `/dev:worktree <тип/имя>` | Ветка в `.claude/worktrees/<имя>` от ветки интеграции: копирует `.env*`, ставит зависимости. |
| `/dev:merge` | Проверка коммитов и диффа, lint изменённых файлов, слияние в ветку интеграции, push, удаление ветки и worktree. |
| стиль `dev:fin` | Короткий отчёт в конце работы: состояние git, сделано, критично, дальше, заблокировано. Включение: `"outputStyle": "dev:fin"` в `~/.claude/settings.json`. |
| MCP `context7` | Актуальная документация библиотек. |

Установка: `/plugin install dev@pavel-tools`. Тесты: `python3 -m unittest discover tests`.

Плагин `dev` заменяет `repo@ion-repo`: не держите оба включёнными.

## Установка

Один раз, в любой сессии Claude Code:

```
/plugin marketplace add Trofymov-Pavlo/rabotyaga
/plugin install team@pavel-tools
```

Плагин ставится в область `user` и работает во всех проектах. После установки выполните `/reload-plugins` или перезапустите Claude Code.

То же из терминала:

```bash
claude plugin marketplace add Trofymov-Pavlo/rabotyaga
claude plugin install team@pavel-tools
```

## Обновление

```
/plugin marketplace update pavel-tools
/plugin update team
/plugin update dev
```

Затем `/reload-plugins`. Чтобы обновление пришло, поднимите `version` в `plugins/<плагин>/.claude-plugin/plugin.json` перед пушем.

## Как пользоваться

- Начните большую задачу с `/team:orchestrator` или попросите: «работай как оркестратор».
- Можно вызвать агента напрямую: «попроси scout найти, где читается конфиг».
- `/team:ste-explain <тема>` — объяснение в стиле STE.

## Проверка: работают ли сабагенты на Sonnet и Haiku

1. Убедитесь, что основная сессия на Opus: `/model`.
2. `/agents` — в списке есть `team:worker` (sonnet) и `team:scout` (haiku).
3. Дайте задачу с поиском и правкой, например: «Используй scout, чтобы найти все TODO, и worker, чтобы собрать их в TODO.md».
4. Откройте `/usage`. В разбивке по моделям должен быть расход на Sonnet и Haiku, а не только на Opus.

Если расход идёт только на Opus, проверьте, нет ли переменной `CLAUDE_CODE_SUBAGENT_MODEL`: она переопределяет модель всех сабагентов.

## Лицензия

MIT, см. [LICENSE](LICENSE).
