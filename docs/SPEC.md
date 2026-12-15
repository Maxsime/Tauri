# Liseuse : spécification

Référence du projet. Toute modification passe par moi ; les écarts et les décisions se consignent dans docs/PROGRESS.md.

## 1. Objet

Application de bureau Windows, à onglets, destinée à devenir le programme par défaut pour les fichiers .md et .pdf. Elle remplace le Bloc-notes pour lire du Markdown (tableaux, maths et code y sont mal rendus) et permet d'annoter et de modifier des PDF. Usage strictement personnel, fonctionnement hors ligne.

Nom de travail : Liseuse. Identifiant d'application : `fr.liseuse.desktop`.

## 2. Stack

- Tauri 2 (Rust) ; React, TypeScript strict et Vite ; état global léger avec Zustand ; thèmes par variables CSS.
- Markdown : markdown-it et des plugins maintenus, KaTeX, Mermaid, Shiki (bundle limité aux langages de MD-05), DOMPurify ; édition avec CodeMirror 6.
- PDF : pdfjs-dist pour l'affichage et les éditeurs natifs, via les composants PDFViewer, EventBus, PDFLinkService et PDFFindController. Si l'intégration des éditeurs dans ces composants s'avère disproportionnée, proposer le viewer générique de PDF.js. MuPDF.js (paquet npm `mupdf`, WASM) pour tout ce que PDF.js ne sait pas écrire ; sa licence AGPL est acceptée tant que l'appli n'est pas distribuée.
- Plugins Tauri : single-instance, dialog, opener. Surveillance des fichiers avec le crate notify.
- Tests : Vitest côté interface, `cargo test` côté Rust.

## 3. Application (APP)

- APP-01 : un document par onglet ; Ctrl+Tab et Ctrl+Maj+Tab pour passer d'un onglet à l'autre, Ctrl+W pour fermer.
- APP-02 : ouverture par dialogue (Ctrl+O), par glisser-déposer et par argument de ligne de commande.
- APP-03 : instance unique ; un fichier ouvert depuis l'Explorateur pendant que l'appli tourne s'ouvre dans un nouvel onglet de la fenêtre existante.
- APP-04 : fichiers récents ; restauration de la session au lancement (onglets, page ou position de défilement, zoom).
- APP-05 : thème clair, sombre ou système ; barre d'état (format, page ou ligne, zoom, encodage).
- APP-06 : alerte avant la fermeture d'un onglet ou de l'appli si des modifications ne sont pas enregistrées.
- APP-07 : écriture atomique : fichier temporaire dans le même dossier, relecture de contrôle, puis remplacement. Jamais d'écrasement sans action explicite.
- APP-08 : accès disque uniquement par des commandes Rust dédiées, sans plugin fs exposé à l'interface ; octets transférés en binaire (`tauri::ipc::Response`, corps brut), jamais en tableau JSON.
- APP-09 : capabilities Tauri minimales, CSP stricte, aucune ressource chargée depuis un CDN, aucune télémétrie, aucune requête réseau en dehors de l'option de MD-07.
- APP-10 : raccourcis Ctrl+O, Ctrl+S, Ctrl+Maj+S, Ctrl+W, Ctrl+Tab, Ctrl+F, Ctrl+P, Ctrl+Z et Ctrl+Y, Ctrl+molette et Ctrl+0, Ctrl+E (édition Markdown), F11 (plein écran).

## 4. Module Markdown (MD)

Lecture, mode par défaut :

- MD-01 : CommonMark et GFM : tableaux, listes de tâches, barré, autoliens, notes de bas de page.
- MD-02 : tableaux larges avec défilement horizontal et en-tête collant ; tri par clic sur un en-tête, à l'affichage seulement ; copie d'un tableau en TSV (collage dans Excel) ou en Markdown.
- MD-03 : maths KaTeX, en ligne ($...$) et en bloc ($$...$$).
- MD-04 : diagrammes Mermaid, chargés à la demande, en securityLevel strict.
- MD-05 : coloration syntaxique avec bouton copier : C, C++, Python, Rust, TypeScript, JavaScript, VHDL, Verilog, SystemVerilog, LaTeX, Bash, PowerShell, JSON, YAML, TOML, Matlab, diff.
- MD-06 : alertes GitHub (NOTE, TIP, IMPORTANT, WARNING, CAUTION) ; front matter YAML affiché en tableau repliable.
- MD-07 : images et liens relatifs résolus depuis le dossier du fichier ; images locales servies par un protocole personnalisé limité aux formats d'image ; images distantes bloquées par défaut, avec une option pour les autoriser.
- MD-08 : lien vers un autre .md ouvert dans un nouvel onglet ; ancres internes ; liens web ouverts dans le navigateur par défaut.
- MD-09 : table des matières latérale, recherche (Ctrl+F), zoom, largeur de lecture réglable.
- MD-10 : rechargement automatique quand le fichier change sur le disque, position de défilement conservée.
- MD-11 : HTML brut assaini par DOMPurify (profils html, svg et mathMl) : aucun script exécuté, aucun gestionnaire d'événement ni lien `javascript:` conservé.
- MD-12 : encodage détecté (UTF-8 avec ou sans BOM, UTF-16 LE et BE) ; encodage et fins de ligne (CRLF ou LF) conservés à l'enregistrement.

Édition et export :

- MD-13 : mode édition (Ctrl+E) : CodeMirror 6, aperçu côte à côte, défilement synchronisé, enregistrement par Ctrl+S.
- MD-14 : export HTML autonome (styles, polices KaTeX et images intégrés) ; impression du seul rendu (CSS d'impression) et PDF via la boîte d'impression.

## 5. Module PDF (PDF)

Lecture :

- PDF-01 : rendu PDF.js avec calque texte (sélection, copie) et liens internes ; défilement continu ou double page ; rotation d'affichage.
- PDF-02 : zoom page entière, pleine largeur, Ctrl+molette, Ctrl+0.
- PDF-03 : recherche, miniatures, signets.
- PDF-04 : ouverture des PDF protégés par mot de passe.
- PDF-05 : impression.
- PDF-06 : worker, cMaps, polices standard et fichiers wasm de PDF.js embarqués localement.

Écriture :

- PDF-10 : éditeurs natifs PDF.js : texte libre, dessin à main levée (stylet compris), surlignage, image, commentaires.
- PDF-11 : remplissage des formulaires AcroForm.
- PDF-12 : via MuPDF.js : soulignement, barré, rectangle, ellipse, ligne, flèche, note autonome.
- PDF-13 : panneau listant toutes les annotations du document : aller à, modifier, supprimer.
- PDF-14 : pages : rotation, suppression, réorganisation par glisser-déposer des miniatures, insertion d'une page blanche, fusion avec un autre PDF, extraction de pages vers un nouveau fichier.
- PDF-15 : signature visuelle, sans certificat : éditeur de signature PDF.js s'il convient, sinon tracé ou image ; signatures réutilisables stockées localement.
- PDF-16 : caviardage réel : annotations Redact puis application, qui retire le contenu situé sous la zone (et non un rectangle noir posé par-dessus).
- PDF-17 : retouche de texte, expérimentale : sélection d'une zone, champ prérempli avec le texte extrait, caviardage de l'original, réécriture avec une police standard proche en taille et en couleur, avertissement sur le rendu approché.
- PDF-18 : aplatissement optionnel des annotations à l'enregistrement sous.

Enregistrement et cohérence :

- PDF-20 : annotations écrites au format standard, relisibles et modifiables dans Acrobat Reader, Edge et Firefox.
- PDF-21 : Enregistrer produit une mise à jour incrémentale, qui préserve le contenu d'origine et les signatures numériques existantes ; une réécriture complète optimisée est proposée en option.
- PDF-22 : après un caviardage, la réécriture complète est obligatoire : une mise à jour incrémentale laisserait le contenu supprimé récupérable dans les révisions précédentes du fichier.
- PDF-23 : toute réécriture complète d'un document signé numériquement est précédée d'un avertissement (signature invalidée).
- PDF-24 : avant chaque opération MuPDF, les modifications PDF.js en cours sont sérialisées (`saveDocument`) ; après, le document est rechargé dans PDF.js en conservant page, zoom et position.
- PDF-25 : annuler et rétablir cohérents entre les deux moteurs (pile d'instantanés de profondeur bornée pour les opérations MuPDF).

## 6. Qualité (Q)

- Q-01 : ESLint et Prettier, clippy et rustfmt, zéro avertissement.
- Q-02 : tests Vitest du pipeline Markdown (tableaux larges, maths, Mermaid, liens relatifs, HTML malveillant, UTF-16, CRLF) et des opérations PDF sur des fixtures générées par script (multipage, formulaire, signets, chiffré) ; tests Rust de l'I/O et de l'écriture atomique.
- Q-03 : démarrage en moins de 1,5 s ; PDF de 500 pages fluide grâce au rendu paresseux ; Markdown de 1 Mo affiché en moins d'une seconde.
- Q-04 : README : installation, build, raccourcis.

## 7. Packaging (PKG)

- PKG-01 : installateur NSIS déclarant les associations .md, .markdown et .pdf (le choix du programme par défaut se fait ensuite dans Windows), icône, entrée du menu Démarrer.

## 8. Hors périmètre

OCR, signature électronique à certificat, édition de .docx ou .epub, synchronisation cloud.

## 9. Phases

| Phase | Contenu | Exigences |
|---|---|---|
| P0 | Squelette Tauri, coquille, couche d'I/O Rust | APP-01 à APP-10 |
| P1 | Lecture Markdown | MD-01 à MD-12 |
| P2 | Édition et export Markdown | MD-13, MD-14 |
| P3 | Lecture PDF | PDF-01 à PDF-06 |
| P4 | Éditeurs natifs PDF.js, formulaires, enregistrement | PDF-10, PDF-11, PDF-20, PDF-21, PDF-23 |
| P5 | Intégration de MuPDF.js | PDF-12, PDF-13, PDF-18, PDF-24, PDF-25 |
| P6 | Gestion des pages | PDF-14 |
| P7 | Signature, caviardage, retouche de texte | PDF-15, PDF-16, PDF-17, PDF-22 |
| P8 | Packaging et documentation | PKG-01, Q-04 |

Q-01 à Q-03 s'appliquent à chaque phase. P0 pose les mécanismes de session (APP-04) et de raccourcis (APP-10) ; chaque module y branche ensuite son état et ses raccourcis.
