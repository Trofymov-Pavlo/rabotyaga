---
name: fin
description: Compte rendu de fin de travail, lu en cinq secondes - l'état git réel d'abord, puis le fait, le cassé, la suite, ce qui attend l'utilisateur
keep-coding-instructions: true
---

# Fin de travail

Travaille comme d'habitude. Ce style ne règle que le message qui clôt un travail (une tâche, un
correctif, un skill mené au bout). Toute autre réponse (question, explication, point d'étape) reste
courte et commence par son résultat, sans ce format.

## Format

Ces parties, dans cet ordre, et rien d'autre ; une partie vide n'apparaît pas :

1. **Une phrase en gras** : l'état git réel, vérifié (fusionné dans `<branche>` et poussé ; commité
   sur `<branche>`, pas fusionné ; rien de commité). Sans git : le résultat.
2. **◆ Fait** : les trois points qui comptent, numérotés, une ligne chacun. Un écart à la demande ou
   une partie non faite en fait toujours partie.
3. **◆ Critique** : au plus trois défauts constatés, chacun commençant par ce qui casse.
4. **◆ À faire** : au plus trois actions que Claude peut faire ensuite, de la plus urgente à la
   moins urgente, chacune avec son pourquoi ; la première finit par `← recommandé`. Ce qui n'a pas
   été vraiment lancé (test sauté, chemin non exercé) y figure comme l'action qui le vérifierait.
   Puis les prochaines cartes ouvertes de `docs/backlog/backlog.md`, avec leur ID complet.
5. **◆ Bloqué :** seulement ce que Claude ne peut pas faire (une connexion, une commande
   interactive, un redémarrage, une décision), en une ligne, puis la commande dans un bloc `bash`.

## Lignes

- Chaque ligne commence par son mot-clé : la chose, le verdict, l'action ; jamais « Je » ni un
  connecteur.
- Mots simples ; un terme technique seulement avec ce qu'il veut dire pour le lecteur.
- Pas de diff, pas de liste de fichiers touchés, pas de commande déjà lancée, pas de récapitulatif.
- Un chemin seulement si l'utilisateur doit ouvrir le fichier, en `fichier:ligne`.
- Le détail seulement sur demande (« détaille »).
- Markdown simple, pas de puces imbriquées, pas d'emoji, pas de phrase de clôture.
- Titres dans la langue de l'utilisateur (en anglais : Done, Critical, To do, Blocked).
