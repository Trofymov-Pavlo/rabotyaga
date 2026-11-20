---
name: merge
description: Termine un travail - relecture des commits, lint des fichiers changés, fusion dans la branche d'intégration, push, suppression de la branche et du worktree, mise à jour du plugin si le dépôt en publie un. Pas de CI. Use at the end of work or when the user asks to merge.
argument-hint: "[branche]"
---

Branche : `$ARGUMENTS`, sinon la branche courante. Intégration : celle que nomme le `CLAUDE.md` du
projet, sinon `develop` si elle existe sur `origin`, sinon la branche par défaut d'`origin`.
Fusion directe, sans PR. Parler la langue de l'utilisateur.

Le hook `branch_guard` du plugin refuse `git merge` et `git push` sur main, master et develop :
ces deux commandes, et seulement elles, se lancent avec le préfixe `DEV_MERGE=1`.

1. **Arbre propre.** `git status --porcelain` du worktree doit être vide, sinon s'arrêter et le dire.
2. **Relecture** (les commits poussés sont publics pour de bon) sur
   `git log --format='%h %an <%ae>%n%s%n%b' origin/<intégration>..<branche>` et
   `git diff origin/<intégration>...<branche>` :
   - messages : sujet court (moins de 72 caractères) qui dit ce qui change, dans la langue de
     l'historique ; pas de `wip`, `test`, `fix`, `.` ; pas de ligne `Claude-Session:` ;
   - auteur : l'identité habituelle de l'utilisateur dans ce dépôt ;
   - diff : pas de secret, `.env`, jeton ou donnée personnelle ; pas de `console.log` ou `print` de
     débogage, de marqueur de conflit, de `.DS_Store`, `*.orig` ; rien hors de la tâche.
   Corriger sur la branche seulement si elle n'est pas encore sur `origin`
   (`git ls-remote --heads origin <branche>` vide) : `git commit --fixup=<sha>` puis
   `GIT_EDITOR=true git rebase --autosquash origin/<intégration>`. Sinon, signaler sans réécrire.
   Un secret déjà poussé : s'arrêter, l'utilisateur le révoque d'abord.
3. **Lint rapide**, dans le worktree, sur les seuls fichiers changés
   (`git diff --name-only --diff-filter=d origin/<intégration>...<branche>`) : `eslint` (le
   `node_modules/.bin` le plus proche) pour JS/TS, `ruff check` pour Python. Pas de tests ni de
   vérification de types. Échec : corriger sur la branche, ne jamais fusionner en rouge.
4. **Sortir du worktree** si la session y est entrée : `ExitWorktree` (`action: "keep"`).
5. **Fusionner** depuis l'arbre principal s'il est sur l'intégration (sinon `git -C` sur un
   worktree qui l'est ; ne jamais changer la branche de l'arbre principal sous une autre session) :
   `git pull --ff-only origin <intégration>`, puis
   `DEV_MERGE=1 git merge --no-ff <branche> -m "Merge branch '<branche>' into <intégration>"`.
   Conflit : s'arrêter, montrer les fichiers, proposer une résolution.
6. **Pousser** : `DEV_MERGE=1 git push origin <intégration>`.
7. **Nettoyer**, seulement si `git fetch -q origin` puis
   `git merge-base --is-ancestor <branche> origin/<intégration>` réussit et que le worktree est
   propre : `git worktree remove .claude/worktrees/<nom>` (jamais `--force`),
   `git branch -d <branche>` (jamais `-D`), et `git push origin --delete <branche>` si elle existe
   sur `origin`. Sinon ne rien supprimer et dire pourquoi.
8. **Plugin du dépôt.** Si le dépôt a un `.claude-plugin/marketplace.json` : pour chaque plugin
   listé et installé (`claude plugin list --json`, entrées `<plugin>@<catalogue>`), lancer une fois
   `claude plugin marketplace update <catalogue>`, puis `claude plugin update <plugin>@<catalogue>`.
   Dire de relancer Claude Code : les plugins se chargent au démarrage.

Rapport au format du style `dev:fin`.
