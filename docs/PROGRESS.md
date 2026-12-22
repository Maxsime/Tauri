# Suivi

## Phases

| Phase | Intitulé | État | Tag |
|---|---|---|---|
| P0 | Squelette, coquille, I/O Rust | à valider | |
| P1 | Lecture Markdown | à valider | |
| P2 | Édition et export Markdown | à valider | |
| P3 | Lecture PDF | à valider | |
| P4 | Éditeurs PDF.js, formulaires, enregistrement | à valider | |
| P5 | Intégration de MuPDF.js | à valider | |
| P6 | Gestion des pages | à valider | |
| P7 | Signature, caviardage, retouche | à valider | |
| P8 | Packaging et documentation | à valider | |

États possibles : à faire, en cours, à valider (en attente de mes tests), terminée.

## Décisions

Une ligne par décision : date, décision, raison. Toute adaptation de la SPEC passe ici.

- 2026-12-15 : TypeScript 6.0.3 et non 7.0 ; typescript-eslint 8.76 exige `typescript < 6.1`.
- 2026-12-15 : commentaires PDF (PDF-10) en notes `Text` MuPDF, signature (PDF-15) en image tracée ou importée posée comme `Stamp` par MuPDF ; les éditeurs COMMENT et SIGNATURE de PDF.js exigent des gestionnaires internes non exportés par `pdf_viewer.mjs`.
- 2026-12-15 : miniatures maison ; `PDFThumbnailViewer` n'est pas exporté par le composant.
- 2026-12-15 : gestion des pages (PDF-14) par MuPDF ; `extractPages` de PDF.js 6 ne couvre ni rotation ni page blanche. Réévaluation au début de P6.
- 2026-12-15 : dépendances hors Stack acceptées : `js-yaml` (via `@mdit/plugin-frontmatter`), `tempfile` (dev-dependency Rust).
- 2026-12-15 : profil Cargo `dev` avec `debug = 0`, faute d'espace disque (4,6 Go libres sur C:).
- 2026-12-15 : rendu Markdown progressif (parties de 40 000 caractères coupées aux titres de premier niveau) ; sur un fichier dense de 1 Mo, DOMPurify seul prend environ 0,5 s dans Chromium. Premier écran en 0,2 à 0,4 s, rendu complet en 1,5 à 2,5 s (`bench.html`, serveur Vite).
- 2026-12-15 : `dev.html` lance l'interface dans un navigateur avec un backend Tauri simulé (`@tauri-apps/api/mocks`), pour vérifier l'interface sans la coquille native. Non inclus dans le build.
- 2026-12-15 : pages réorganisées par MuPDF, confirmé à P6 : `extractPages` de PDF.js ne fait ni rotation ni page blanche.
- 2026-12-15 : MuPDF dans un worker sans état : chaque opération ouvre les octets, applique, enregistre (incrémental si possible) et libère tout. Annuler s'appuie sur une pile de 30 instantanés d'octets (PDF-25).
- 2026-12-15 : le worker MuPDF importe `mupdf` dynamiquement : avec un import statique, l'attente de premier niveau du module fait perdre les premiers messages.
- 2026-12-15 : enregistrement par défaut incrémental (`saveDocument` de PDF.js ou `saveToBuffer("incremental")` de MuPDF) ; réécriture complète `garbage=compact,compress` pour l'option d'Enregistrer sous, l'aplatissement, le caviardage et la retouche.
- 2026-12-15 : retouche de texte écrite avec l'une des 14 polices standard en WinAnsi ; les caractères hors WinAnsi deviennent « ? ».
- 2026-12-15 : impression PDF par rendu des pages en images à 150 ppp, valeurs de formulaires et annotations comprises.
- 2026-12-16 : surlignage, soulignement, barré et soulignement ondulé de texte faits par MuPDF avec une apparence dessinée par Liseuse : calés sur les glyphes, translucides (fusion Multiply), coins arrondis, espace entre les lignes, trait sous les jambages. Demande de Maxime : « il ne faut pas que cela soit collé au texte, ça fait bloc ». Le surlignage de texte de PDF.js n'est plus proposé ; le surligneur libre est le dessin PDF.js avec opacité.
- 2026-12-16 : refonte visuelle (icônes vectorielles maison sans dépendance, barres d'outils regroupées, barre d'annotation séparée avec palette, épaisseur et opacité) et fenêtre Préférences (accent, densité, police et interligne de lecture, pages PDF en thème sombre, auteur des annotations, opacité et forme du surlignage).
- 2026-12-16 : dépôt public demandé par Maxime. Licence AGPL-3.0-or-later (imposée par MuPDF.js), workflow GitHub Actions qui construit l'installateur Windows, le .deb et l'AppImage sur un tag `v*`, paquet AUR `liseuse-bin` dans packaging/aur. Auteur des commits passé à l'adresse GitHub masquée.
- 2026-12-16 : durcissement contre les fichiers piégés, demandé par Maxime. Les liens d'un document ne sortent que vers http, https ou mailto, après une confirmation qui montre le vrai domaine (réglage « Sécurité »), et les adresses avec identifiants (`https://a@b`) sont refusées. Un plugin Rust refuse toute navigation du webview hors de l'appli. read_file refuse au-delà de 512 Mo, read_text au-delà de 32 Mo. Déjà en place : DOMPurify, CSP sans script en ligne, XFA désactivé, pas de JavaScript PDF, Mermaid en mode strict, aucune commande shell. Non couvert : une faille dans PDF.js, MuPDF ou WebView2 eux-mêmes ; d'où l'intérêt de les tenir à jour.
- 2026-12-22 : après `saveDocument`, PDF.js se déclare « non modifié » même si les octets ne sont pas encore écrits. `PdfSession` garde donc ses modifications en attente jusqu'au rechargement du document. Sans cela, un enregistrement suivi d'une opération MuPDF effaçait les annotations PDF.js, et un échec d'écriture les perdait.
- 2026-12-22 : enregistrer, ou lancer une opération MuPDF, valide d'abord la zone de texte en cours de saisie, puis rétablit l'outil actif, même en cas d'échec.
- 2026-12-22 : après un enregistrement, le document n'est rechargé que s'il contient des dessins, textes ou images de PDF.js, car PDF.js ne signale pas l'annulation d'un dessin déjà enregistré. Des valeurs de formulaire seules restent dans PDF.js : recharger faisait perdre le focus au champ en cours de saisie. Ce qui est tapé pendant l'enregistrement laisse le document modifié.
- 2026-12-22 : chaque lot de modifications PDF.js intégré au document a son propre cran d'annulation (PDF-25). Les instantanés sont limités à 30 et à 512 Mo au total.
- 2026-12-22 : l'écriture atomique suit les liens symboliques et conserve les permissions du fichier (paquets Linux).
- 2026-12-22 : chemins POSIX gérés dans `io/paths.ts` et images locales servies par `liseuse-img://localhost` hors de Windows ; liens relatifs et images ne fonctionnaient pas sous Linux.
- 2026-12-22 : workflow `ci` (Windows et Ubuntu) sur chaque pull request, en plus du workflow de publication.
- 2026-12-22 : l'état « modifié » suit aussi l'historique d'annulation de PDF.js, seul à signaler un dessin en cours. Liseuse écoutait `annotationeditorstateschanged`, un événement que PDF.js 6 n'envoie plus (`editingstateschanged`) : Ctrl+Z n'annulait pas un dessin non enregistré, et la fermeture ne prévenait pas de sa perte. Un test compare maintenant les noms d'événements à la version installée.
- 2026-12-22 : au moment d'enregistrer, `PdfSession` demande à PDF.js s'il détient des changements (`annotationStorage.serializable`) au lieu de suivre ses signaux, parfois tardifs. Reprendre un outil sur un document déjà annoté ne le marque plus comme modifié.
- 2026-12-22 : une écriture de Liseuse est notée avant le remplacement du fichier, car la notification du système peut arriver avant la fin de l'écriture. Sinon le document passait pour modifié par un autre programme, et son rechargement effaçait l'historique d'annulation.

## Dette et problèmes connus

Une ligne par point : exigence concernée, description, gravité.

- PDF-13 : le panneau Annotations lit le document enregistré en mémoire ; les annotations PDF.js en cours d'édition n'y apparaissent qu'après Enregistrer ou une opération MuPDF. Mineure.
- PDF-10 : le surlignage libre de PDF.js est écrit comme annotation Ink (comportement de PDF.js). Mineure.
- PDF-17 : retouche limitée aux polices standard et à l'encodage WinAnsi. Mineure, assumée par la SPEC (rendu approché).
- PDF-05 : impression en images, donc texte non vectoriel sur papier. Mineure.
- APP-03, APP-07, PKG-01 : comportements natifs (instance unique, surveillance, installateur) vérifiables seulement dans l'appli installée.

## Journal

Une ligne par session : date, phase, fait, reste. Garder les dix dernières lignes et résumer les plus anciennes en une seule.

- 2026-12-15, démarrage : prérequis vérifiés, bibliothèques vérifiées, PLAN.md rédigé et validé, dépôt initialisé. Reste : P0.
- 2026-12-15, P0 à P8 : toutes les phases implémentées sur demande (« fait toute les phases ») ; 29 tests Vitest et 13 tests Rust au vert, interface PDF vérifiée dans un navigateur avec backend simulé. Reste : checklists manuelles de TESTS.md dans l'appli installée.
- 2026-12-16, refonte : interface redessinée, préférences, annotations de texte plus légères ; 32 tests Vitest au vert, vérifié dans le navigateur en clair et en sombre. Reste : retours de Maxime dans l'appli installée.
- 2026-12-22, audit : perte d'annotations après enregistrement corrigée, compatibilité Linux, dépendances à jour (Mermaid 13), CI ajoutée ; 49 tests Vitest et 16 tests Rust au vert. Enregistrement, annulation, formulaire et Mermaid vérifiés dans Chrome avec `dev.html`. Reste : essai dans l'appli installée.
- 2026-12-22, essai du paquet Linux de la 0.1.2 dans la vraie application : dessin en cours non signalé, pastille restée après Ctrl+S, fausses alertes « modifié sur le disque » ; corrigés. 54 tests Vitest et 18 tests Rust au vert. Reste : essai de l'installateur sous Windows.
