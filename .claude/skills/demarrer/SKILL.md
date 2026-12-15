---
name: demarrer
description: "Démarrage du projet Liseuse, à lancer une seule fois avant P0 : prérequis, vérification des bibliothèques, rédaction de docs/PLAN.md."
disable-model-invocation: true
---

Étape de démarrage. N'écris aucun code applicatif et n'installe rien.

1. Lance `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-prereqs.ps1`. S'il manque un prérequis, recopie-moi les commandes d'installation affichées et arrête-toi.
2. Pour chaque élément de la section Stack de docs/SPEC.md, vérifie dans la documentation officielle la version stable actuelle, l'état de maintenance et les API dont le projet aura besoin. À confirmer en priorité :
   - pdfjs-dist : composants du viewer, éditeurs d'annotations disponibles et leur activation, `saveDocument`, chargement local du worker, des cMaps, des polices standard et des fichiers wasm ;
   - MuPDF.js : création d'annotations par type, caviardage et options d'application, opérations sur les pages, enregistrement incrémental ou complet, aplatissement ;
   - Tauri 2 : single-instance, associations de fichiers avec NSIS, protocole personnalisé, `tauri::ipc::Response` et corps brut, capabilities ;
   - les plugins markdown-it retenus et leur maintenance.
   Signale tout écart avec la SPEC et propose une solution.
3. Rédige docs/PLAN.md : architecture (modules, flux entre interface et Rust, entre PDF.js et MuPDF.js), arborescence cible, dépendances avec leurs versions, stratégie de test, risques et parades, découpage de chaque phase en tâches ordonnées.
4. Termine par toutes tes questions, en une seule liste numérotée, puis attends ma validation.
5. Après validation : initialise le dépôt git s'il n'existe pas, intègre mes réponses au plan, puis fais un premier commit contenant le kit et le plan. P0 se lance ensuite avec `/phase P0`.
