#!/usr/bin/env bash
# Prépare un worktree neuf : copie les .env* ignorés de l'arbre principal, puis installe les
# dépendances JavaScript de chaque fichier de verrou. Usage : prepare-worktree.sh <worktree>
set -euo pipefail
worktree="$(cd "$1" && pwd)"
main_tree="$(dirname "$(git -C "$worktree" rev-parse --path-format=absolute --git-common-dir)")"

git -C "$main_tree" ls-files --others --ignored --exclude-standard -- '*.env' '*.env.*' '.env' '.env.*' \
  | { grep -vE '(^|/)node_modules/|\.(example|sample)$|^\.claude/worktrees/' || true; } \
  | while read -r f; do
      mkdir -p "$worktree/$(dirname "$f")"
      cp -p "$main_tree/$f" "$worktree/$f"
      echo "copié : $f"
    done

git -C "$worktree" ls-files -- '*pnpm-lock.yaml' '*package-lock.json' | while read -r lock; do
  dir="$worktree/$(dirname "$lock")"
  case "$lock" in
    *pnpm-lock.yaml) (cd "$dir" && pnpm install --frozen-lockfile --prefer-offline) ;;
    *package-lock.json) (cd "$dir" && npm ci --prefer-offline) ;;
  esac
done
echo "worktree prêt : $worktree"
