# Backlog

La liste de travail de `pavel-tools` (dépôt `rabotyaga`) : ma propre boîte à outils Claude Code,
inspirée d'ion-repo (antoine-tena, MIT) mais limitée à ce dont j'ai besoin. Ouverte le 2026-11-18.

Cap : **un plugin `dev` que j'installe une fois et qui protège et accélère chaque dépôt (A2P,
rbu, koa), plus mes agents réutilisables, sans payer plus de tokens qu'aujourd'hui.**

Ce que je ne reprends pas d'ion-repo, pour l'instant : la commande Python, la création de projets
(Copier), la note des dépôts, les plugins de personnalisation du chat (couleurs, noms).

**Prochain libre : rabotyaga#T-17.**

## Format d'une carte

    ### rabotyaga#T-NN · Titre court qui dit ce qu'on obtient
    - **Type** : bug | amélioration | idée | tâche
    - **Priorité** : 🔴 critique (maintenant) | 🟠 important | 🟡 normal | ⚪ fond
    - **Statut** : à faire | en cours — branche <nom>, depuis AAAA-MM-JJ | bloqué — attend <quoi> | à vérifier — <où>
    - **Effort** : XS (< 15 min) | S (~30 min) | M (~1 h) | L (2-3 h, à découper)
    - **Dépend de** : — ou rabotyaga#T-NN
    - **Origine** : d'où ça vient

Puis le pourquoi et les étapes en cases à cocher. Une carte fermée part dans `done.md`.

## Ordre de travail

| # | Carte | Priorité | Effort |
|---|---|---|---|
| 1 | rabotyaga#T-01 · Installer rtk | 🔴 | XS |
| 2 | rabotyaga#T-02 · Plusieurs plugins dans le catalogue | 🔴 | S |
| 3 | rabotyaga#T-03 · Hook : pas de commit sur main ni develop | 🔴 | S |
| 4 | rabotyaga#T-04 · Hook : lint du fichier modifié | 🔴 | S |
| 5 | rabotyaga#T-05 · Hook : fichiers protégés | 🟠 | XS |
| 6 | rabotyaga#T-06 · Modèle par agent (Opus, Sonnet, Haiku) | 🟠 | XS |
| 7 | rabotyaga#T-07 · Agents génériques sortis d'A2P | 🟠 | M |
| 8 | rabotyaga#T-08 · Skills worktree et merge | 🟠 | M |
| 9 | rabotyaga#T-09 · Reprise de session au démarrage | 🟠 | S |
| 10 | rabotyaga#T-10 · Mon style de fin de travail | 🟡 | S |
| 11 | rabotyaga#T-11 · Skill backlog | 🟡 | M |
| 12 | rabotyaga#T-12 · Skill conso par modèle | 🟡 | S |
| 13 | rabotyaga#T-13 · Versions et mise à jour du plugin | 🟡 | S |
| 14 | rabotyaga#T-14 · Skill clore générique | 🟡 | S |
| 15 | rabotyaga#T-15 · Charte NestJS, Prisma, React | ⚪ | L |
| 16 | rabotyaga#T-16 · Modèle de nouveau projet | ⚪ | L |

## 🔴 Critique

### rabotyaga#T-01 · Installer rtk pour compresser les sorties de commandes
- **Type** : tâche
- **Priorité** : 🔴 critique
- **Statut** : bloqué — attend `brew install rtk` lancé par moi (refusé au mode auto le 2026-11-18)
- **Effort** : XS
- **Dépend de** : —
- **Origine** : constat du 2026-11-17, le hook `rtk.py` d'ion-repo est inactif faute de `rtk`

rtk condense la sortie des tests, de git et des builds avant qu'elle entre dans le contexte. C'est
le gain de tokens le plus direct, et le hook est déjà là.
- [ ] Installer `rtk` (Homebrew ou binaire officiel) et vérifier `which rtk`.
- [ ] Lancer une suite de tests A2P et comparer la taille de la sortie avec et sans.
- [ ] Noter le gain mesuré ici.

### rabotyaga#T-02 · Ranger le dépôt pour accueillir plusieurs plugins
- **Type** : tâche
- **Priorité** : 🔴 critique
- **Statut** : à vérifier — après push, `/plugin marketplace update pavel-tools`
- **Effort** : S
- **Dépend de** : —
- **Origine** : `team` est aujourd'hui à la racine (`"source": "./"`), un second plugin n'a pas de place

- [x] Déplacer `team` dans `plugins/team/` (agents, skills, `.claude-plugin/plugin.json`).
- [x] Créer `plugins/dev/` vide avec son `plugin.json`.
- [x] Mettre à jour `.claude-plugin/marketplace.json` (deux entrées) et le README.
- [ ] Vérifier `/plugin marketplace update pavel-tools` puis que `team:worker` et `team:scout` répondent toujours.

### rabotyaga#T-03 · Hook : refuser un commit ou un push direct sur main et develop
- **Type** : idée
- **Priorité** : 🔴 critique
- **Statut** : à vérifier — dans une vraie session, plugin `dev` installé
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : `hooks/branch_guard.py` d'ion-repo

Un `PreToolUse` sur Bash qui bloque `git commit`, `git push` et `git merge` quand la branche
courante est `main` ou `develop`, avec un message qui dit de créer une branche.
- [x] Écrire `plugins/dev/hooks/branch_guard.py` et `hooks.json`.
- [x] Laisser passer la fusion faite par le skill merge (rabotyaga#T-08) : préfixe `DEV_MERGE=1`.
- [x] Tester : commit sur develop refusé, commit sur une branche accepté (`tests/test_dev_hooks.py`).
- [ ] Vérifier dans une vraie session, plugin installé.

### rabotyaga#T-04 · Hook : lint du fichier juste modifié
- **Type** : idée
- **Priorité** : 🔴 critique
- **Statut** : à vérifier — sur A2P, plugin `dev` installé
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : `hooks/check_file.py` d'ion-repo

Un `PostToolUse` sur Edit et Write : ESLint (avec cache) pour `.ts`, `.tsx`, `.js` ; ruff pour
`.py`, en prenant l'outil le plus proche dans `node_modules/.bin` ou `.venv/bin`. Silencieux si
tout va bien ou si l'outil manque ; code de sortie 2 pour renvoyer l'erreur à Claude.
- [x] Écrire le hook, délai max 60 s.
- [ ] Vérifier sur A2P (backend NestJS et frontend React) qu'une erreur volontaire remonte. Fait sur koa le 2026-11-20 : 4 erreurs ESLint remontées.
- [x] Vérifier qu'il ne ralentit pas : environ 1 s par Edit sur koa (cache ESLint).

## 🟠 Important

### rabotyaga#T-05 · Hook : fichiers protégés
- **Type** : idée
- **Priorité** : 🟠 important
- **Statut** : à vérifier — sur un `.env` d'A2P, plugin `dev` installé
- **Effort** : XS
- **Dépend de** : rabotyaga#T-02
- **Origine** : `hooks/protect_files.py` d'ion-repo

Refuser Edit et Write sur `.env*`, les fichiers de verrou (`package-lock.json`, `pnpm-lock.yaml`,
`uv.lock`), et les migrations Prisma déjà appliquées (`prisma/migrations/*/migration.sql`).
- [x] Liste par défaut dans le hook, surchargeable par `.claude/protected-files` du dépôt.
- [ ] Tester sur un `.env` d'A2P.

### rabotyaga#T-06 · Choisir le modèle de chaque agent pour baisser la conso
- **Type** : amélioration
- **Priorité** : 🟠 important
- **Statut** : à faire
- **Effort** : XS
- **Dépend de** : —
- **Origine** : mesure du 2026-11-17 : environ 95 % des messages sur Opus, les 7 agents A2P en `model: inherit`

- [ ] Sonnet pour qa, devops, relecteur-carte (travail suivi pas à pas).
- [ ] Opus gardé pour tech, relecteur-tech, secops, po.
- [ ] Remesurer après une semaine avec rabotyaga#T-12.

### rabotyaga#T-07 · Sortir d'A2P les agents réutilisables
- **Type** : amélioration
- **Priorité** : 🟠 important
- **Statut** : à faire
- **Effort** : M
- **Dépend de** : rabotyaga#T-02, rabotyaga#T-06
- **Origine** : `a2p/.claude/agents/` ; je veux les mêmes rôles dans rbu et koa

Candidats : `tech`, `relecteur-tech`, `secops`, `qa`. Restent dans A2P : `po`, `relecteur-carte`,
`devops` (trop liés aux cartes Jira et au cluster A2P).
- [ ] Séparer dans chaque agent la partie générique de la partie A2P (stack, chemins, patterns du socle).
- [ ] La partie générique va dans `plugins/dev/agents/` ; la partie A2P reste dans le `CLAUDE.md` d'A2P.
- [ ] Vérifier qu'une mission A2P (`/mission`) marche toujours avec les agents du plugin.

### rabotyaga#T-08 · Skills worktree et merge à moi
- **Type** : idée
- **Priorité** : 🟠 important
- **Statut** : à vérifier — premier `/dev:worktree` puis `/dev:merge` sur A2P
- **Effort** : M
- **Dépend de** : rabotyaga#T-03
- **Origine** : `/repo:worktree` et `/repo:merge` d'ion-repo, que j'utilise déjà sur A2P

- [x] `worktree` : crée la branche dans `.claude/worktrees/<nom>`, installe les dépendances.
- [x] `merge` : relecture des commits, lint des fichiers changés, fusion dans develop, push, suppression de la branche et du worktree.
- [x] Décider : ion-repo remplacé et supprimé le 2026-11-20.

### rabotyaga#T-09 · Reprise de session au démarrage
- **Type** : idée
- **Priorité** : 🟠 important
- **Statut** : à vérifier — dans une vraie session, plugin `dev` installé
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : le hook de démarrage d'A2P qui affiche `qg/REPRISE.md`

Un `SessionStart` générique : affiche le fichier de reprise du dépôt s'il existe (`REPRISE.md`,
`qg/REPRISE.md`), la branche, les fichiers non commités. Court, pour ne pas manger de tokens.
- [x] Écrire le hook, sortie limitée à 40 lignes (`plugins/dev/hooks/session_start.py`).
- [ ] Le retirer d'A2P une fois le plugin installé, pour éviter le doublon : garder dans `au-demarrage.sh` la ligne de présentation de l'espace A2P, enlever l'affichage de `qg/REPRISE.md`.

## 🟡 Normal

### rabotyaga#T-10 · Mon style de fin de travail
- **Type** : idée
- **Priorité** : 🟡 normal
- **Statut** : à vérifier — dans une vraie session
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : style « debrief » d'ion-repo (environ 1 200 tokens par session)

- [x] Écrire un style plus court, en français, avec mes rubriques (`plugins/dev/output-styles/fin.md`).
- [x] Le régler par défaut et désactiver celui d'ion-repo.

### rabotyaga#T-11 · Skill backlog
- **Type** : idée
- **Priorité** : 🟡 normal
- **Statut** : à faire
- **Effort** : M
- **Dépend de** : rabotyaga#T-02
- **Origine** : `/repo:backlog` d'ion-repo et ce fichier

- [ ] Lire ce fichier : la prochaine carte à prendre selon l'ordre et les dépendances.
- [ ] Ajouter une carte (ID suivant), passer une carte en cours, la fermer dans `done.md`.

### rabotyaga#T-12 · Skill de conso par modèle
- **Type** : idée
- **Priorité** : 🟡 normal
- **Statut** : à faire
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : script du 2026-11-17 qui lit `~/.claude/projects/**/*.jsonl`

- [ ] Script : messages et tokens par modèle, par jour et par projet, sur N jours.
- [ ] Skill `/dev:conso` qui le lance et donne un tableau.

### rabotyaga#T-13 · Versions et mise à jour du plugin
- **Type** : tâche
- **Priorité** : 🟡 normal
- **Statut** : à faire
- **Effort** : S
- **Dépend de** : rabotyaga#T-02
- **Origine** : le README dit de monter `version` à la main avant chaque push

- [ ] Un `CHANGELOG.md`.
- [ ] Un script qui monte la version des plugins changés.
- [ ] Une branche `develop` dans ce dépôt pour suivre le même flux qu'A2P.

### rabotyaga#T-14 · Skill clore générique
- **Type** : amélioration
- **Priorité** : 🟡 normal
- **Statut** : à faire
- **Effort** : S
- **Dépend de** : rabotyaga#T-09
- **Origine** : `/clore` d'A2P

- [ ] Version générique : leçons retenues, fichier de reprise mis à jour, worktrees nettoyés.

## ⚪ Fond

### rabotyaga#T-15 · Charte de règles pour NestJS, Prisma et React
- **Type** : idée
- **Priorité** : ⚪ fond
- **Statut** : à faire
- **Effort** : L
- **Dépend de** : rabotyaga#T-04
- **Origine** : la charte (`charter.toml`) d'ion-repo

Des interdits vérifiés à chaque modification (par exemple `console.log` en backend, `any`,
requête Prisma brute) et des compteurs qui ne peuvent que baisser.
- [ ] Lister les 10 règles qui comptent sur A2P avec l'agent relecteur-tech.
- [ ] Les brancher dans le hook de rabotyaga#T-04.

### rabotyaga#T-16 · Modèle de nouveau projet
- **Type** : idée
- **Priorité** : ⚪ fond
- **Statut** : à faire
- **Effort** : L
- **Dépend de** : rabotyaga#T-07, rabotyaga#T-15
- **Origine** : `ion repo new` (Copier)

À faire seulement si je démarre plusieurs projets par an : un modèle avec ma stack, la CI, le
`CLAUDE.md` et le plugin déjà branchés.
