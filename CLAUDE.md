# Liseuse

Application de bureau Windows (Tauri 2) : lecteur Markdown, lecteur et éditeur PDF. Usage personnel, hors ligne.
Échanges avec moi en français, tutoiement, réponses concises.

@docs/SPEC.md
@docs/PROGRESS.md

Plan d'implémentation : `docs/PLAN.md`, rédigé par /demarrer. Tests manuels : `docs/TESTS.md`.

## Déroulé

- `/demarrer` : prérequis, vérification des bibliothèques, plan. Aucun code applicatif.
- `/phase [Pn]` : implémente une phase, puis me rend la main avec la checklist à dérouler.
- `/fin-phase [retours]` : corrections, revue par le sous-agent `relecteur`, commit final et tag `pN`.
- Ne commence jamais une phase sans `/phase` de ma part.

## Règles

- Vérifie chaque API dans la documentation officielle ou dans les types installés (node_modules, docs.rs) avant de l'utiliser : ta mémoire peut être périmée.
- Aucune dépendance hors de la section Stack de la SPEC sans mon accord.
- Ne modifie pas docs/SPEC.md. Un écart ou une décision technique va dans la section Décisions de docs/PROGRESS.md.
- Exigence irréaliste ou disproportionnée : dis-le et propose une alternative.
- Tu ne vois pas la fenêtre de l'appli : le visuel se vérifie par la checklist de docs/TESTS.md, que je déroule.
- Ce kit existait avant le scaffold Tauri. N'écrase jamais CLAUDE.md, docs/, .claude/, scripts/, tests/fixtures/, .gitattributes, .editorconfig ni .gitignore : fusionne.
- Commits petits, qui compilent et passent les tests, messages en anglais au format Conventional Commits. Jamais de push.

## Environnement

- Windows natif, pas de WSL. Ton shell peut être PowerShell ou Git Bash : utilise des commandes valables dans les deux (npm, npx, cargo, git) et des chemins avec `/`.
- Vérification des prérequis : `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-prereqs.ps1`.

## Conventions de code

- TypeScript strict ; pas de `any` sans commentaire qui le justifie. ESLint et Prettier.
- Rust : clippy sans avertissement (`-D warnings`), rustfmt, ni `unwrap()` ni `expect()` hors tests, erreurs typées (thiserror) remontées à l'interface avec un message clair.
- Identifiants et commentaires en anglais. Textes d'interface en français, centralisés dans un module de chaînes.
- Un commentaire explique le pourquoi, pas le quoi.
- Aucune erreur avalée : message à l'utilisateur et journalisation.
- Accès disque uniquement par les commandes Rust ; octets transférés en binaire (`tauri::ipc::Response`, corps brut), jamais en tableau JSON.
- Libération explicite : documents PDF.js (`destroy`), objets MuPDF, workers, écouteurs d'événements.

## Pièges connus

- PDF.js : worker, cMaps, polices standard et fichiers wasm servis localement, chemins configurés explicitement.
- Avant toute opération MuPDF, sérialiser l'état PDF.js (`saveDocument`), sinon les annotations en cours sont perdues.
- Caviardage : réécriture complète du fichier, jamais d'enregistrement incrémental (le contenu supprimé resterait dans les révisions précédentes).
- Dépôt en LF (`.gitattributes`) ; les fixtures de `tests/fixtures/` restent octet pour octet (UTF-16, CRLF).
- MuPDF.js est sous AGPL : usage personnel, aucune distribution.

## Commandes

- Dev : `npm run dev` (Vite + fenêtre Tauri).
- Build : `npm run build` (installateur NSIS dans `src-tauri/target/release/bundle/nsis`). Faire `cargo clean --manifest-path src-tauri/Cargo.toml` avant si le disque est juste.
- Lint : `npm run lint` (ESLint sans avertissement + tsc) ; Rust : `npm run lint:rust` (clippy -D warnings + rustfmt --check).
- Format : `npm run format` ; Rust : `cargo fmt --manifest-path src-tauri/Cargo.toml`.
- Tests front : `npm test` (Vitest).
- Tests Rust : `npm run test:rust`.
- Tout vérifier : `npm run check`.
- Cargo n'est pas toujours dans le PATH de Git Bash : préfixer par `export PATH="$HOME/.cargo/bin:$PATH"`.
