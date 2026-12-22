# Liseuse

Lecteur et éditeur Markdown, lecteur, annotateur et éditeur PDF pour Windows et Linux, à onglets, hors ligne.

Licence : [AGPL-3.0-or-later](LICENSE), imposée par MuPDF.js. Toute version distribuée doit rester accompagnée de son code source.

## Installation

1. Construire l'installateur (voir plus bas) ou récupérer `Liseuse_<version>_x64-setup.exe` dans `src-tauri/target/release/bundle/nsis/`.
2. Lancer l'installateur : installation pour l'utilisateur courant, entrée « Liseuse » dans le menu Démarrer.
3. Clic droit sur un fichier `.md`, `.markdown` ou `.pdf`, « Ouvrir avec », « Choisir une autre application », Liseuse, « Toujours ». Windows réserve ce choix à l'utilisateur : l'installateur déclare les associations, il ne peut pas les imposer.

Désinstallation : Paramètres Windows, Applications, Liseuse, Désinstaller. Les préférences restent dans `%APPDATA%\fr.liseuse.desktop` ; supprimer ce dossier pour tout effacer.

## Construire

Prérequis : Node.js 22.12 ou plus, Rust stable, Visual Studio Build Tools 2022 (charge « Développement Desktop en C++ »), WebView2 (déjà présent sous Windows 11). `scripts/check-prereqs.ps1` vérifie le tout.

```powershell
npm install
npm run dev      # appli en développement, rechargement à chaud
npm run build    # installateur NSIS dans src-tauri/target/release/bundle/nsis
```

Le dossier `src-tauri/target` grossit vite (plusieurs Go). `cargo clean --manifest-path src-tauri/Cargo.toml` le vide ; à faire avant un `npm run build` si le disque est juste.

Vérifications :

```powershell
npm run check       # lint, formatage, tests front et Rust
npm run fixtures    # fichiers de test dans tests/fixtures/generated
```

`npm run vite:dev` puis `http://localhost:1420/dev.html?open=<chemin absolu>` ouvre l'interface dans un navigateur avec un backend simulé, pratique pour travailler sur l'interface sans la fenêtre native.

## Raccourcis

| Raccourci                        | Action                                 |
| -------------------------------- | -------------------------------------- |
| Ctrl+O                           | Ouvrir                                 |
| Ctrl+S                           | Enregistrer                            |
| Ctrl+Maj+S                       | Enregistrer sous                       |
| Ctrl+W                           | Fermer l'onglet                        |
| Ctrl+Tab, Ctrl+Maj+Tab           | Onglet suivant, précédent              |
| Ctrl+F                           | Rechercher                             |
| Ctrl+P                           | Imprimer                               |
| Ctrl+E                           | Markdown : basculer lecture et édition |
| Ctrl+Z, Ctrl+Y (ou Ctrl+Maj+Z)   | Annuler, rétablir                      |
| Ctrl+= ou Ctrl++, Ctrl+-, Ctrl+0 | Zoom avant, arrière, réinitialiser     |
| Ctrl+molette                     | Zoom                                   |
| F11                              | Plein écran                            |
| Échap                            | Quitter l'outil PDF en cours           |

## Fonctions

Markdown : GFM, maths KaTeX, diagrammes Mermaid, coloration Shiki, alertes, front matter, tables triables et copiables (TSV, Markdown), table des matières, recherche, rechargement automatique, édition CodeMirror avec aperçu synchronisé, export HTML autonome, impression. Images distantes bloquées par défaut (case dans la barre d'outils).

PDF : PDF.js pour l'affichage, la recherche, les miniatures, les signets, les formulaires et les éditeurs (texte libre, dessin, surlignage, image). MuPDF.js pour le soulignement, le barré, les formes, les notes, le panneau des annotations, la gestion des pages (rotation, suppression, déplacement, page blanche, fusion, extraction), la signature visuelle, le caviardage réel et la retouche de texte expérimentale. Enregistrer écrit une mise à jour incrémentale qui préserve les signatures numériques ; Enregistrer sous propose l'aplatissement et une réécriture complète.

Suivi du projet : `docs/PROGRESS.md` ; tests manuels : `docs/TESTS.md`.
