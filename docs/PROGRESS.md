# Suivi

## Phases

| Phase | Intitulé | État | Tag |
|---|---|---|---|
| P0 | Squelette, coquille, I/O Rust | à faire | |
| P1 | Lecture Markdown | à faire | |
| P2 | Édition et export Markdown | à faire | |
| P3 | Lecture PDF | à faire | |
| P4 | Éditeurs PDF.js, formulaires, enregistrement | à faire | |
| P5 | Intégration de MuPDF.js | à faire | |
| P6 | Gestion des pages | à faire | |
| P7 | Signature, caviardage, retouche | à faire | |
| P8 | Packaging et documentation | à faire | |

États possibles : à faire, en cours, à valider (en attente de mes tests), terminée.

## Décisions

Une ligne par décision : date, décision, raison. Toute adaptation de la SPEC passe ici.

- 2026-12-15 : TypeScript 6.0.3 et non 7.0 ; typescript-eslint 8.76 exige `typescript < 6.1`.
- 2026-12-15 : commentaires PDF (PDF-10) en notes `Text` MuPDF, signature (PDF-15) en image tracée ou importée posée comme `Stamp` par MuPDF ; les éditeurs COMMENT et SIGNATURE de PDF.js exigent des gestionnaires internes non exportés par `pdf_viewer.mjs`.
- 2026-12-15 : miniatures maison ; `PDFThumbnailViewer` n'est pas exporté par le composant.
- 2026-12-15 : gestion des pages (PDF-14) par MuPDF ; `extractPages` de PDF.js 6 ne couvre ni rotation ni page blanche. Réévaluation au début de P6.
- 2026-12-15 : dépendances hors Stack acceptées : `js-yaml` (via `@mdit/plugin-frontmatter`), `tempfile` (dev-dependency Rust).
- 2026-12-15 : profil Cargo `dev` avec `debug = 0`, faute d'espace disque (4,6 Go libres sur C:).

## Dette et problèmes connus

Une ligne par point : exigence concernée, description, gravité.

## Journal

Une ligne par session : date, phase, fait, reste. Garder les dix dernières lignes et résumer les plus anciennes en une seule.

- 2026-12-15, démarrage : prérequis vérifiés, bibliothèques vérifiées, PLAN.md rédigé et validé, dépôt initialisé. Reste : P0.
