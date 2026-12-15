# Tests manuels

Checklists à dérouler dans l'appli à la fin de chaque phase. Claude complète chaque phase avec les cas propres à son implémentation ; je coche après vérification. Les identifiants renvoient à docs/SPEC.md.

Fichiers de test : `tests/fixtures/`. Le fichier `tests/fixtures/markdown/demo.md` couvre l'essentiel de P1.

## P0 : coquille

- [ ] Au lancement, la fenêtre suit le thème de Windows ; un changement de thème s'applique immédiatement (APP-05).
- [ ] Ctrl+O, puis glisser-déposer de deux fichiers : un onglet par fichier (APP-01, APP-02).
- [ ] Appli ouverte, lancer l'exécutable avec un chemin en argument : nouvel onglet dans la même fenêtre (APP-03).
- [ ] Fermer puis relancer : onglets restaurés, liste des récents à jour (APP-04).
- [ ] Tests Rust de l'écriture atomique au vert, interruption simulée comprise (APP-07).

## P1 : lecture Markdown

- [ ] `demo.md` : toutes les sections s'affichent correctement (MD-01 à MD-06).
- [ ] Tableau large : défilement horizontal, en-tête collant ; tri par colonne, puis fichier rouvert intact (MD-02).
- [ ] Tableau copié en TSV et collé dans Excel : une valeur par cellule (MD-02).
- [ ] Image relative affichée ; image distante bloquée tant que l'option est désactivée (MD-07).
- [ ] Lien vers `annexe.md` : nouvel onglet ; ancre : défilement ; lien web : navigateur par défaut (MD-08).
- [ ] Table des matières cliquable, Ctrl+F, zoom et largeur de lecture réglable (MD-09).
- [ ] `demo.md` modifié dans un autre éditeur : rechargement sans perte de position (MD-10).
- [ ] Fichier piégé (`<script>`, `onerror`, lien `javascript:`) : rien ne s'exécute (MD-11).
- [ ] Fichiers UTF-16 et CRLF générés par les tests : rendu correct (MD-12).
- [ ] Réseau coupé : tout s'affiche, maths et diagrammes compris (APP-09).

## P2 : édition et export Markdown

- [ ] Ctrl+E : éditeur et aperçu côte à côte, défilement synchronisé (MD-13).
- [ ] Modifier, Ctrl+S, rouvrir : contenu, encodage et fins de ligne conservés (MD-12, MD-13).
- [ ] Fermeture avec des modifications non enregistrées : alerte (APP-06).
- [ ] Export HTML ouvert hors ligne dans un navigateur : rendu identique, images et maths présentes (MD-14).
- [ ] Ctrl+P : seul le document s'imprime ; « Microsoft Print to PDF » donne un PDF propre (MD-14).

## P3 : lecture PDF

- [ ] PDF de 500 pages : défilement fluide, mémoire stable après plusieurs allers-retours (PDF-01, Q-03).
- [ ] Sélection et copie de texte, liens internes, recherche, miniatures, signets (PDF-01, PDF-03).
- [ ] Zoom page entière, pleine largeur, Ctrl+molette, Ctrl+0 (PDF-02).
- [ ] PDF chiffré : demande du mot de passe, message clair si erroné (PDF-04).
- [ ] Impression (PDF-05).
- [ ] Réseau coupé : PDF à polices non embarquées et PDF contenant du texte asiatique correctement rendus (PDF-06).

## P4 : éditeurs PDF.js, formulaires, enregistrement

- [ ] Texte libre, dessin au stylet ou à la souris, surlignage, image, commentaire ; enregistrer ; rouvrir dans Edge ou Firefox : tout est présent et modifiable (PDF-10, PDF-20).
- [ ] Formulaire rempli, enregistré, rouvert ailleurs : valeurs présentes (PDF-11).
- [ ] PDF signé numériquement, si j'en ai un : après Enregistrer, signature toujours valide dans Acrobat Reader (PDF-21).
- [ ] Réécriture complète demandée sur ce même PDF signé : avertissement préalable (PDF-23).
- [ ] Enregistrement impossible (fichier en lecture seule) : message clair, original intact (APP-07).

## P5 : intégration de MuPDF.js

- [ ] Soulignement, barré, rectangle, ellipse, flèche, note : visibles et modifiables dans Acrobat Reader (PDF-12, PDF-20).
- [ ] Panneau des annotations : aller à, modifier, supprimer (PDF-13).
- [ ] Annotation PDF.js puis forme MuPDF : rien n'est perdu, la vue ne bouge pas (PDF-24).
- [ ] Annuler et rétablir sur une séquence qui mélange les deux moteurs (PDF-25).
- [ ] Enregistrer sous avec aplatissement : annotations visibles mais plus modifiables (PDF-18).

## P6 : gestion des pages

- [ ] Rotation, suppression, réorganisation, page blanche : résultat conforme après réouverture (PDF-14).
- [ ] Fusion de deux PDF et extraction de pages : nombre et ordre des pages corrects, fichiers lisibles dans Edge (PDF-14).

## P7 : signature, caviardage, retouche

- [ ] Signature tracée, enregistrée, puis réutilisée sur un autre document (PDF-15).
- [ ] Ligne caviardée, fichier enregistré puis rouvert dans Edge : le mot caviardé est introuvable par la recherche et impossible à copier (PDF-16, PDF-22).
- [ ] Retouche d'un mot : rendu proche de l'original, avertissement affiché (PDF-17).

## P8 : packaging

- [ ] Installation par l'installateur NSIS ; « Ouvrir avec » propose Liseuse pour .md, .markdown et .pdf (PKG-01).
- [ ] Liseuse définie par défaut pour .pdf ; double-clic sur un PDF, appli déjà ouverte : nouvel onglet (APP-03).
- [ ] Tous les raccourcis d'APP-10 fonctionnent dans la version installée (APP-10).
- [ ] README à jour : installation, build, raccourcis (Q-04).
- [ ] Désinstallation propre.
