---
name: worktree
description: Crée une branche de travail dans un worktree git prêt à l'emploi (.env copiés, dépendances installées). La façon normale de commencer une branche, sans croiser une autre session dans l'arbre principal. Use when starting work on a new branch or when the user asks for a worktree.
argument-hint: "<type/nom-de-branche>"
---

Branche demandée : `$ARGUMENTS` (`feat/…`, `fix/…`, `chore/…`, comme l'historique du dépôt).
Sans argument, en proposer une d'après la tâche. Parler la langue de l'utilisateur.

1. **Racine et branche d'intégration.** Racine : `git rev-parse --show-toplevel` de l'arbre
   principal. Intégration : celle que nomme le `CLAUDE.md` du projet, sinon `develop` si elle existe
   sur `origin`, sinon la branche par défaut (`git symbolic-ref --short refs/remotes/origin/HEAD`).
2. **Créer le worktree**, depuis la racine, sans jamais changer la branche de l'arbre principal :
   `git fetch -q origin <intégration>`, puis
   `git worktree add --no-track .claude/worktrees/<nom> -b <branche> origin/<intégration>`
   (`<nom>` = la branche avec `/` remplacé par `-`). `--no-track` évite qu'un `git pull` tire la
   branche d'intégration. Branche déjà existante : l'attacher sans `-b`. Si `.claude/worktrees/`
   n'est pas ignoré par git, l'ajouter à `.git/info/exclude`.
3. **Préparer** : `bash "${CLAUDE_PLUGIN_ROOT}/scripts/prepare-worktree.sh" <chemin du worktree>`
   (copie les `.env*` ignorés de l'arbre principal, installe les dépendances de chaque
   `pnpm-lock.yaml` / `package-lock.json`). Si le dépôt fournit `.claude/worktree-setup.sh`, le
   lancer ensuite avec le même argument.
4. **Y entrer** avec l'outil `EnterWorktree` (`path` = le worktree) : la barre d'état, les hooks et
   les chemins relatifs décrivent alors la branche. Sans cet outil, travailler en chemins absolus
   dans le worktree. Donner son chemin en une ligne.

La fin du travail se fait avec `/dev:merge`.
