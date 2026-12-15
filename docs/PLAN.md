# Liseuse : plan d'implémentation

Rédigé par /demarrer le 2026-12-15. Versions relevées le même jour sur npm et crates.io ; API vérifiées dans les types publiés (`pdfjs-dist` 6.5.438, `mupdf` 1.28.6) et dans les sources de `tauri` 2.13.1. Les écarts avec la SPEC sont regroupés en fin de document et seront reportés dans docs/PROGRESS.md après validation.

## 1. Architecture

### 1.1 Vue d'ensemble

```
┌──────────────────────────── WebView2 (React) ────────────────────────────┐
│ Shell : onglets, barre d'état, raccourcis, thème, session (Zustand)      │
│   ├─ MarkdownTab : pipeline markdown-it → DOMPurify → DOM ; CodeMirror   │
│   └─ PdfTab : PDFViewer + EventBus + PDFLinkService + PDFFindController  │
│                 │ saveDocument() ▲ rechargement                          │
│                 ▼                │                                       │
│              MuPDF Worker (mupdf.js + wasm, module worker)               │
│ io/ : seul point d'accès aux commandes Rust (invoke, octets bruts)       │
└──────────────┬─────────────────────────────────────────▲────────────────┘
               │ invoke (corps brut / ipc::Response)     │ événements
┌──────────────▼─────────────────────────────────────────┴────────────────┐
│ Rust : commandes fichier (lecture, écriture atomique), encodage,        │
│ surveillance (notify), protocole `liseuse-img`, single-instance,        │
│ arguments de ligne de commande, session et récents (dossier app data)   │
└──────────────────────────────────────────────────────────────────────────┘
```

### 1.2 Flux interface ↔ Rust

- **Lecture** : `read_file(path)` renvoie `tauri::ipc::Response::new(Vec<u8>)` (corps binaire, reçu en `ArrayBuffer`). Le décodage texte (BOM, UTF-16 LE/BE, CRLF) se fait côté Rust pour le Markdown (`read_text` renvoie texte + encodage + fin de ligne détectés) ; le PDF reste binaire.
- **Écriture** : `write_file` reçoit un corps brut (`InvokeBody::Raw`) ; le chemin et les options passent dans les en-têtes de la requête (`Request::headers()`), encodés en percent-encoding pour l'Unicode. Écriture atomique : fichier temporaire dans le même dossier, `sync_all`, relecture et comparaison, puis `std::fs::rename` (remplacement atomique sur NTFS via `MoveFileExW`). Échec = original intact, temporaire supprimé, erreur typée.
- **Surveillance** : un watcher `notify` par fichier ouvert, anti-rebond fait main (fenêtre de 200 ms) ; événement `file-changed` émis vers l'onglet. Les écritures de l'appli elle-même sont ignorées par empreinte (taille + date + hash court).
- **Images Markdown** : protocole asynchrone `liseuse-img` (`register_asynchronous_uri_scheme_protocol`), URL `http://liseuse-img.localhost/<chemin encodé>` sous Windows. Ne sert que png, jpg, jpeg, gif, webp, svg, bmp, avif, et seulement des fichiers dont le dossier est celui d'un document ouvert ou un sous-dossier (liste blanche tenue côté Rust).
- **Instance unique** : `tauri-plugin-single-instance` enregistré en premier ; son rappel reçoit `argv` et émet `open-files` vers la fenêtre, qui passe au premier plan.
- **Session et récents** : fichier JSON dans le dossier app data (`app.path().app_data_dir()`), écrit de façon atomique au même titre que les documents.
- **Erreurs** : `thiserror` côté Rust, sérialisées en `{ code, message }` ; côté interface, un seul gestionnaire affiche un message en français (module de chaînes) et journalise.

### 1.3 Flux PDF.js ↔ MuPDF.js

PDF.js est le moteur d'affichage et d'édition interactive ; MuPDF.js tourne dans un Web Worker dédié (module worker, car `mupdf.js` utilise un `await` de premier niveau) et ne fait que des transformations d'octets.

Séquence d'une opération MuPDF (PDF-24) :
1. Mémoriser la vue (page, zoom, position de défilement).
2. `pdfDocument.saveDocument()` → octets contenant les annotations PDF.js en cours.
3. Empiler l'instantané précédent sur la pile d'annulation (PDF-25).
4. Envoyer les octets au worker (transfert d'`ArrayBuffer`, sans copie) ; le worker ouvre, applique, `saveToBuffer(...)`, détruit les objets et renvoie les octets.
5. `pdfDocument.destroy()`, chargement des nouveaux octets, restauration de la vue.

Annuler/rétablir (PDF-25) : les éditeurs PDF.js ont leur propre pile ; dès qu'une opération MuPDF intervient, la pile PDF.js est figée dans l'instantané. La pile unifiée contient des entrées « PDF.js » (déléguées à `AnnotationEditorUIManager` via la commande `undo`/`redo` de l'EventBus) et des entrées « instantané » (octets complets). Profondeur bornée : 20 entrées et 500 Mo cumulés, les plus anciennes sautent en premier.

Enregistrement :
- Enregistrer (PDF-21) : sans opération MuPDF, `saveDocument()` de PDF.js (mise à jour incrémentale ajoutée à la fin du fichier). Après une opération MuPDF, `saveToBuffer("incremental")` si `canBeSavedIncrementally()`, sinon réécriture complète avec avertissement.
- Réécriture complète optimisée : `saveToBuffer("garbage=compact,compress")` (options exactes à valider en P4 sur la doc des options d'écriture MuPDF).
- Caviardage (PDF-22) : le document est marqué « réécriture obligatoire » jusqu'au prochain enregistrement complet ; le bouton Enregistrer bascule sur la réécriture complète.
- Document signé (PDF-23) : détection par les widgets de type signature dotés d'une valeur `/V` ; toute réécriture complète passe par une confirmation.

## 2. Arborescence cible

```
liseuse/
├─ CLAUDE.md, docs/, scripts/, tests/fixtures/      (kit, jamais écrasé)
├─ package.json, vite.config.ts, tsconfig.json, eslint.config.js, .prettierrc
├─ index.html
├─ scripts/
│  ├─ check-prereqs.ps1                              (kit)
│  ├─ copy-pdfjs-assets.mjs                          (cmaps, standard_fonts, wasm, iccs → public/pdfjs)
│  └─ gen-fixtures.mjs                               (fixtures PDF et MD générées, via mupdf en Node)
├─ public/pdfjs/                                     (généré, ignoré par git)
├─ src/
│  ├─ main.tsx, App.tsx
│  ├─ strings/fr.ts                                  (tous les textes d'interface)
│  ├─ io/          (fs.ts, events.ts, errors.ts : seul code qui appelle invoke)
│  ├─ store/       (tabs.ts, session.ts, settings.ts)
│  ├─ shell/       (TabBar, StatusBar, shortcuts.ts, theme.ts, dialogs/)
│  ├─ markdown/
│  │  ├─ pipeline/ (createRenderer.ts, plugins/, sanitize.ts, links.ts, highlight.ts)
│  │  ├─ view/     (MarkdownView, Toc, TableTools, FrontMatter)
│  │  ├─ editor/   (CodeMirror, synchro de défilement)
│  │  └─ export/   (html autonome, CSS d'impression)
│  └─ pdf/
│     ├─ viewer/   (PdfView, setup PDF.js, thumbnails, outline, find)
│     ├─ editors/  (barre d'outils des éditeurs natifs)
│     ├─ mupdf/    (worker.ts, protocol.ts, ops/ : annots, pages, redact, retouche)
│     ├─ history.ts (pile d'annulation unifiée)
│     └─ save.ts
├─ src-tauri/
│  ├─ Cargo.toml, tauri.conf.json, capabilities/default.json, icons/
│  └─ src/ (main.rs, lib.rs, error.rs, commands/{file,session}.rs,
│           io/{atomic.rs, encoding.rs}, watcher.rs, protocol.rs, cli.rs)
└─ tests/
   ├─ fixtures/ (kit + générées dans tests/fixtures/generated/, ignoré par git)
   └─ unit/     (Vitest)
```

## 3. Dépendances

Versions stables au 2026-12-15, épinglées à la mineure (`~`) pour pdfjs-dist et mupdf, dont les API internes bougent.

### Interface (npm)

| Paquet | Version | Rôle | Remarque |
|---|---|---|---|
| @tauri-apps/api | 2.13.0 | invoke, événements | |
| @tauri-apps/plugin-dialog | 2.9.0 | Ctrl+O, Enregistrer sous, alertes | |
| @tauri-apps/plugin-opener | 2.7.3 | liens web dans le navigateur | |
| react / react-dom | 19.3.x | interface | |
| zustand | 5.1.0 | état global | |
| markdown-it | 15.1.0 | analyse Markdown | |
| @mdit/plugin-footnote | 1.3.0 | notes de bas de page | GFM |
| @mdit/plugin-tasklist | 1.3.1 | listes de tâches | GFM |
| @mdit/plugin-katex | 1.2.1 | `$…$`, `$$…$$` | dépend de katex 0.19 |
| @mdit/plugin-alert | 2.2.0 | alertes GitHub | |
| @mdit/plugin-frontmatter | 0.1.0 | front matter YAML | tire js-yaml (accepté le 2026-12-15) |
| markdown-it-anchor | 10.1.0 | ancres des titres, table des matières | |
| katex | 0.19.1 | maths | |
| mermaid | 12.4.1 | diagrammes, import dynamique | |
| shiki | 4.6.1 | coloration, `createHighlighterCore` + moteur JavaScript (pas d'oniguruma wasm) | les 17 langages de MD-05 existent dans @shikijs/langs |
| dompurify | 3.5.1 | assainissement | |
| codemirror 6.0.2, @codemirror/lang-markdown 6.5.3 | | éditeur | |
| pdfjs-dist | ~6.5.438 | affichage, éditeurs | |
| mupdf | ~1.28.6 | écriture PDF (AGPL) | wasm de 10 Mo |

Outils : typescript **6.0.3** (voir écart E1), vite 8.4, @vitejs/plugin-react 6.3, @tauri-apps/cli 2.13.1, vitest 5.1, eslint 10.17 + typescript-eslint 8.76, prettier 3.10, @types/react, @types/markdown-it.

### Rust (crates.io)

| Crate | Version | Rôle |
|---|---|---|
| tauri / tauri-build | 2.13.1 / 2.8.1 | |
| tauri-plugin-single-instance | 2.5.5 | APP-03 |
| tauri-plugin-dialog | 2.9.0 | |
| tauri-plugin-opener | 2.7.3 | |
| notify | 9.0.0 | MD-10 |
| thiserror | 2.0.21 | erreurs typées (imposé par CLAUDE.md) |
| serde, serde_json | 1.x | requis par Tauri |
| tempfile | 3.27 | dev-dependency des tests (accepté le 2026-12-15) |

Décodage UTF-16 par la bibliothèque standard (`char::decode_utf16`), sans `encoding_rs`. Anti-rebond fait main, sans `notify-debouncer-full`.

## 4. Stratégie de test

- **Rust** (`cargo test`) : écriture atomique (succès, fichier en lecture seule, dossier absent, interruption simulée par une erreur injectée entre écriture et renommage : original intact, aucun temporaire restant), détection d'encodage et de fins de ligne sur les fixtures du kit (octet pour octet), aller-retour lecture/écriture, filtrage du protocole d'images (extension, traversée `..`, dossier non autorisé), analyse des arguments de ligne de commande.
- **Vitest** (environnement jsdom pour le pipeline Markdown) : tableaux larges, maths, blocs Mermaid (balisage produit, rendu non testé), liens relatifs et ancres, HTML malveillant (`<script>`, `onerror`, `javascript:`, SVG piégé), UTF-16 et CRLF, front matter, alertes, langages Shiki.
- **Opérations PDF** (Vitest en environnement Node, mupdf chargé directement) : chaque opération du worker testée sur les fixtures générées (multipage, formulaire, signets, chiffré) ; vérifications par relecture MuPDF (nombre de pages, types d'annotations, texte absent après caviardage, présence d'une nouvelle révision après enregistrement incrémental).
- **Fixtures générées** : `scripts/gen-fixtures.mjs` crée avec mupdf en Node un PDF de 500 pages, un formulaire AcroForm, un PDF à signets, un PDF chiffré, ainsi que les variantes UTF-16 LE/BE et CRLF de `demo.md`. Sortie dans `tests/fixtures/generated/`, ignorée par git.
- **Manuel** : docs/TESTS.md, complété à chaque phase.
- **Lint** : `eslint --max-warnings 0`, `prettier --check`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`.

## 5. Risques et parades

| Risque | Parade |
|---|---|
| Espace disque : 4,6 Go libres sur C:, alors que `node_modules` (~700 Mo) et `target` Rust (3 à 6 Go en debug par défaut) dépassent | Profil `dev` allégé dans `src-tauri/Cargo.toml` : `debug = 0` pour l'application et les dépendances (les PDB MSVC font l'essentiel du volume) ; `cargo clean` avant chaque build release ; espace surveillé à chaque phase. Si ça ne suffit pas, `CARGO_TARGET_DIR` sur un autre disque |
| Éditeurs de commentaires et de signature de PDF.js liés à des gestionnaires (`commentManager`, `signatureManager`) qui ne sont pas exportés par `pdf_viewer.mjs` | Voir écart E2 |
| API PDF.js de bas niveau changeantes entre mineures | Version épinglée, code PDF.js isolé dans `src/pdf/viewer`, montée de version délibérée |
| CSP : PDF.js et MuPDF demandent `wasm-unsafe-eval` ; KaTeX et Mermaid injectent des styles en ligne | CSP : `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http://liseuse-img.localhost; worker-src 'self' blob:; connect-src ipc: http://ipc.localhost`. Images distantes ajoutées dynamiquement seulement si l'option MD-07 est activée (redémarrage de la fenêtre si la CSP ne peut pas être modifiée à chaud, à vérifier en P1) |
| Mémoire : pile d'instantanés sur gros PDF | Bornes en nombre et en octets, purge des plus anciens |
| `saveDocument` de PDF.js et enregistrement incrémental | Test automatique : le fichier enregistré commence par les octets exacts de l'original |
| Mermaid lourd au démarrage | Import dynamique au premier bloc rencontré (Q-03) |
| Shiki : taille du bundle | `createHighlighterCore` avec import explicite des 17 grammaires et d'un thème clair + sombre |
| Retouche de texte (PDF-17) : rendu approché | Fonctionnalité marquée expérimentale, police standard 14 la plus proche, avertissement systématique |
| AGPL de MuPDF.js | Usage personnel, aucun installateur partagé ; rappel dans le README |

## 6. Phases

Chaque tâche fait l'objet d'au moins un commit qui compile et passe les tests.

### P0 : squelette, coquille, I/O Rust (APP-01 à APP-10)

1. Scaffold Tauri 2 + React + TS + Vite fusionné dans le dépôt existant (création dans un dossier temporaire, copie sans écraser le kit).
2. Outillage : ESLint, Prettier, Vitest, clippy, rustfmt ; scripts npm ; section Commandes de CLAUDE.md.
3. Rust : `error.rs`, `read_file` / `read_text` (encodage, fins de ligne), `write_file` atomique ; tests.
4. Capabilities minimales, CSP, plugins dialog et opener ; module `src/io`.
5. Store des onglets, barre d'onglets, Ctrl+Tab / Ctrl+Maj+Tab / Ctrl+W, onglet générique « fichier non pris en charge ».
6. Ouverture : Ctrl+O, glisser-déposer (événement de dépôt de la webview), arguments de ligne de commande.
7. Instance unique et transfert des chemins vers la fenêtre existante.
8. Thème clair, sombre, système (variables CSS, `prefers-color-scheme`), barre d'état.
9. Session et fichiers récents (sauvegarde à la fermeture et périodique, restauration).
10. Alerte de modifications non enregistrées (onglet, fermeture de fenêtre via `onCloseRequested`).
11. Registre central des raccourcis (APP-10), F11, zoom générique.
12. Watcher `notify` et événement `file-changed` (utilisé à partir de P1).

### P1 : lecture Markdown (MD-01 à MD-12)

1. Pipeline markdown-it + plugins GFM ; tests.
2. DOMPurify (profils html, svg, mathMl), crochets pour retirer `javascript:` ; tests de HTML malveillant.
3. KaTeX (CSS et polices embarquées localement).
4. Shiki : highlighter restreint, bouton copier.
5. Mermaid à la demande, `securityLevel: 'strict'`, thème selon le thème de l'appli.
6. Alertes GitHub, front matter en tableau repliable.
7. Protocole `liseuse-img`, résolution des liens relatifs, blocage des images distantes et option.
8. Liens : `.md` → nouvel onglet, ancres, web → opener.
9. Tableaux : défilement, en-tête collant, tri à l'affichage, copie TSV / Markdown.
10. Table des matières, Ctrl+F (recherche dans le DOM rendu), zoom, largeur de lecture.
11. Rechargement automatique avec position conservée.
12. Fixtures UTF-16 / CRLF générées et tests d'encodage ; mesure Q-03 sur un fichier de 1 Mo.

### P2 : édition et export Markdown (MD-13, MD-14)

1. CodeMirror 6 en vue partagée (Ctrl+E), aperçu rafraîchi avec anti-rebond.
2. Défilement synchronisé (correspondance par numéros de ligne source, `data-line` ajouté par le renderer).
3. Enregistrement Ctrl+S / Ctrl+Maj+S avec encodage et fins de ligne d'origine ; état « modifié ».
4. Export HTML autonome (CSS intégré, polices KaTeX en data URI, images en data URI, SVG Mermaid figés).
5. CSS d'impression et Ctrl+P.

### P3 : lecture PDF (PDF-01 à PDF-06)

1. `copy-pdfjs-assets.mjs`, configuration `GlobalWorkerOptions.workerSrc`, `cMapUrl`, `standardFontDataUrl`, `wasmUrl`, `iccUrl` locaux.
2. PdfView : PDFViewer, EventBus, PDFLinkService, PDFFindController ; destruction propre.
3. Modes de défilement et double page (`ScrollMode`, `SpreadMode`), rotation d'affichage.
4. Zoom (page entière, pleine largeur, Ctrl+molette, Ctrl+0).
5. Recherche (Ctrl+F branché sur le find controller).
6. Miniatures maison (rendu paresseux sur canvas réduit, IntersectionObserver) et signets (`getOutline`).
7. Mot de passe (`onPassword`), message en cas d'erreur.
8. Impression (rendu des pages en images dans une iframe d'impression).
9. Session : page et zoom restaurés ; test de fluidité sur 500 pages.

### P4 : éditeurs PDF.js, formulaires, enregistrement (PDF-10, PDF-11, PDF-20, PDF-21, PDF-23)

1. Barre d'outils : texte libre, dessin, surlignage, image (`AnnotationEditorType`), réglages couleur et épaisseur (`AnnotationEditorParamsType`).
2. Commentaires selon la décision sur l'écart E2.
3. Formulaires AcroForm (`AnnotationMode.ENABLE_FORMS`, `annotationStorage`).
4. Enregistrer (incrémental via `saveDocument`), Enregistrer sous, état modifié.
5. Détection des signatures numériques et avertissement avant réécriture complète.
6. Tests : relecture par MuPDF des annotations écrites, préfixe d'octets identique à l'original.

### P5 : intégration de MuPDF.js (PDF-12, PDF-13, PDF-18, PDF-24, PDF-25)

1. Worker MuPDF (module worker, wasm servi localement) et protocole de messages typé ; libération (`destroy`) de chaque objet.
2. Séquence sérialisation → opération → rechargement avec conservation de la vue.
3. Outils : soulignement et barré (quadrilatères depuis la sélection du calque texte), rectangle, ellipse, ligne, flèche (`setLineEndingStyles`), note autonome (`Text`).
4. Panneau des annotations : liste, aller à, modifier (contenu, couleur), supprimer.
5. Pile d'annulation unifiée.
6. Enregistrer sous avec aplatissement (`bake()`).

### P6 : gestion des pages (PDF-14)

1. Rotation, suppression, page blanche (`setPageBox`/rotation, `deletePage`, `addPage` + `insertPage`).
2. Réorganisation par glisser-déposer des miniatures (`rearrangePages`).
3. Fusion avec un autre PDF (`graftPage`) et extraction vers un nouveau fichier.

### P7 : signature, caviardage, retouche (PDF-15, PDF-16, PDF-17, PDF-22)

1. Signature : pad de tracé (pointer events, stylet) ou image importée ; bibliothèque de signatures dans app data ; pose selon l'écart E2.
2. Caviardage : outil zone → annotations `Redact` → aperçu → `applyRedactions(true, REDACT_IMAGE_PIXELS, REDACT_LINE_ART_REMOVE_IF_COVERED, REDACT_TEXT_REMOVE)` ; réécriture complète forcée ; test de non-récupérabilité du texte.
3. Retouche de texte : extraction (`toStructuredText`), champ prérempli, caviardage de la zone, réécriture en police standard (taille et couleur estimées), avertissement.

### P8 : packaging et documentation (PKG-01, Q-04)

1. `bundle.fileAssociations` (md, markdown, pdf ; `description` affichée dans l'Explorateur), cible NSIS, icône, raccourci menu Démarrer.
2. README : installation, build, raccourcis, rappel AGPL.
3. Mesure finale Q-03 et passage de la checklist complète.

## 7. Écarts avec la SPEC et décisions (validés le 2026-12-15)

- **E1, TypeScript** : la dernière version est la 7.0 (compilateur natif), mais typescript-eslint 8.76 exige `typescript < 6.1`. Proposition : TypeScript 6.0.3, montée en 7 quand typescript-eslint la prendra en charge.
- **E2, éditeurs de commentaire et de signature de PDF.js** : `AnnotationEditorType.COMMENT` et `SIGNATURE` existent, mais `PDFViewer` ne les active que si on lui fournit un `commentManager` et un `signatureManager`, options absentes des types publiés et dont les implémentations vivent dans le viewer générique, non exporté. Les réimplémenter reviendrait à suivre une API interne. Proposition : commentaires (PDF-10) réalisés par des notes `Text` MuPDF avec popup, ce qui recoupe la note autonome de PDF-12 ; signature (PDF-15) tracée ou importée, convertie en PNG et posée comme annotation `Stamp` par MuPDF. Le viewer générique de PDF.js résoudrait ce point mais au prix d'une seconde interface à intégrer et à styler : je ne le recommande pas.
- **E3, miniatures** : `PDFThumbnailViewer` n'est pas exporté par le composant ; miniatures maison, nécessaires de toute façon pour le glisser-déposer de P6.
- **E4, PDF.js `extractPages`** : PDF.js 6 sait désormais fusionner, extraire et réordonner des pages en conservant les annotations. Mais son `PageInfo` ne couvre ni la rotation persistante ni la page blanche (seulement une page image), et le résultat est toujours une réécriture complète. MuPDF reste la voie de PDF-14 ; `extractPages` sera réévalué au début de P6 pour la réorganisation, la suppression et la fusion, où il évite un aller-retour `saveDocument` puis rechargement.
- **E5, dépendances hors Stack** : `tempfile` en dev-dependency Rust pour les tests ; front matter via `@mdit/plugin-frontmatter`, qui tire `js-yaml`. Acceptés.
