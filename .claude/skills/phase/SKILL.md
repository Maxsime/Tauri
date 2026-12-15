---
name: phase
description: "Implémente une phase de Liseuse (P0 à P8) de bout en bout, puis rend la main avec la checklist de test manuel."
argument-hint: "[P0..P8]"
disable-model-invocation: true
---

Phase demandée : $ARGUMENTS
Sans précision, prends la première phase « à faire » de docs/PROGRESS.md.

1. Prépare. Relis dans docs/SPEC.md les exigences de la phase (tableau des phases), la partie correspondante de docs/PLAN.md et les décisions de docs/PROGRESS.md. Sauf pour P0, vérifie que la phase précédente porte son tag git ; sinon, arrête-toi et dis-le.
2. Annonce en quelques lignes les tâches dans l'ordre prévu. Si elles suivent PLAN.md, enchaîne sans attendre ; sinon, explique l'écart et attends mon accord.
3. Implémente tâche par tâche :
   - vérifie chaque API dans la documentation ou dans les types installés avant de l'utiliser ;
   - écris les tests avec le code ;
   - fais un commit par tâche, qui compile et passe les tests.
4. Avant de me rendre la main, lance lint, format, tests front, tests Rust et build : tout doit passer sans avertissement.
5. Complète la checklist de la phase dans docs/TESTS.md avec les cas propres à ton implémentation, et passe la phase à « à valider » dans docs/PROGRESS.md, décisions et dette à jour.
6. Rends-moi la main avec : ce qui est fait, la commande pour lancer l'appli, les points de la checklist à dérouler, les limites connues. Pas de tag à ce stade : `/fin-phase` le pose.
