---
name: fin-phase
description: "Clôture la phase en cours de Liseuse après mes tests manuels : corrections, revue indépendante, commit final et tag."
argument-hint: "[retours de test, ou OK]"
disable-model-invocation: true
---

Mes retours de test : $ARGUMENTS

1. Corrige chaque problème signalé, avec un test de non-régression quand c'est automatisable. Si une correction change un comportement visible, donne-moi les points de checklist à revérifier et attends mon OK.
2. Fais relire par le sous-agent `relecteur` le diff depuis le tag de la phase précédente (pour P0 : depuis le premier commit). Corrige les constats bloquants et importants ; reporte les mineurs dans la section Dette de docs/PROGRESS.md.
3. Relance lint, format, tests front, tests Rust et build : tout doit passer.
4. Mets à jour docs/PROGRESS.md (phase « terminée », tag, décisions, dette, ligne de journal) et coche docs/TESTS.md selon mes retours.
5. Fais le commit final, puis pose le tag git `pN` (N : numéro de la phase).
6. Résume en cinq lignes au plus et arrête-toi : la phase suivante attend mon `/phase`.
