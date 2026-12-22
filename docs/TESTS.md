# Tests manuels

Checklists à dérouler dans l'appli à la fin de chaque phase. Claude complète chaque phase avec les cas propres à son implémentation ; je coche après vérification. Les identifiants renvoient à docs/SPEC.md.

Fichiers de test : `tests/fixtures/`. Le fichier `tests/fixtures/markdown/demo.md` couvre l'essentiel de P1. Les autres fichiers (UTF-16, CRLF, fichier piégé, 1 Mo, PDF de 12 et 300 pages, formulaire, PDF signé factice, PDF protégé, PDF à caviarder) sont produits par `npm run fixtures` dans `tests/fixtures/generated/` ; le mot de passe de `protege-mdp-liseuse.pdf` est `liseuse`.

## P0 : coquille

- [ ] Au lancement, la fenêtre suit le thème de Windows ; un changement de thème s'applique immédiatement (APP-05).
- [ ] Ctrl+O, puis glisser-déposer de deux fichiers : un onglet par fichier (APP-01, APP-02).
- [ ] Appli ouverte, lancer l'exécutable avec un chemin en argument : nouvel onglet dans la même fenêtre (APP-03).
- [ ] Fermer puis relancer : onglets restaurés, liste des récents à jour (APP-04).
- [ ] Tests Rust de l'écriture atomique au vert, interruption simulée comprise (APP-07).
- [ ] Fermer un onglet modifié (Ctrl+W) : demande de confirmation ; quitter avec plusieurs documents modifiés : une seule demande (APP-06).
- [ ] Thème forcé Clair puis Sombre dans la barre d'onglets, puis retour à Système (APP-05).
- [ ] F11 : plein écran ; Ctrl+Tab et Ctrl+Maj+Tab : onglet suivant et précédent (APP-10).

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
- [ ] `gros-1mo.md` : le début s'affiche en moins d'une seconde, la suite arrive en quelques secondes sans figer la fenêtre (Q-03).
- [ ] Case « Images distantes » cochée : l'image distante de `demo.md` s'affiche ; décochée : remplacée par un lien bloqué (MD-07).
- [ ] Survol d'un bloc de code : bouton Copier ; survol d'un tableau : Copier TSV et Copier Markdown (MD-02, MD-04).
- [ ] Thème changé avec un diagramme Mermaid affiché : le diagramme suit le thème (MD-06).

## P2 : édition et export Markdown

- [ ] Ctrl+E : éditeur et aperçu côte à côte, défilement synchronisé (MD-13).
- [ ] Modifier, Ctrl+S, rouvrir : contenu, encodage et fins de ligne conservés (MD-12, MD-13).
- [ ] Fermeture avec des modifications non enregistrées : alerte (APP-06).
- [ ] Export HTML ouvert hors ligne dans un navigateur : rendu identique, images et maths présentes (MD-14).
- [ ] Ctrl+P : seul le document s'imprime ; « Microsoft Print to PDF » donne un PDF propre (MD-14).
- [ ] `demo-utf16le.md` (UTF-16, CRLF) : barre d'état « UTF-16 LE · CRLF » ; après Ctrl+S, le fichier garde son encodage et ses fins de ligne (MD-12).
- [ ] Édition pendant qu'un autre éditeur modifie le fichier : alerte, modifications conservées (APP-07).
- [ ] Ctrl+F dans l'éditeur ouvre la recherche de CodeMirror ; dans l'aperçu, celle de Liseuse (MD-09, MD-13).
- [ ] Ctrl+Maj+S : enregistrer sous ; l'onglet prend le nouveau nom (MD-13).

## P3 : lecture PDF

- [ ] PDF de 500 pages : défilement fluide, mémoire stable après plusieurs allers-retours (PDF-01, Q-03).
- [ ] Sélection et copie de texte, liens internes, recherche, miniatures, signets (PDF-01, PDF-03).
- [ ] Zoom page entière, pleine largeur, Ctrl+molette, Ctrl+0 (PDF-02).
- [ ] PDF chiffré : demande du mot de passe, message clair si erroné (PDF-04).
- [ ] Impression (PDF-05).
- [ ] Réseau coupé : PDF à polices non embarquées et PDF contenant du texte asiatique correctement rendus (PDF-06).
- [ ] `gros-300p.pdf` : ouverture rapide, miniatures chargées au défilement (PDF-01, Q-03).
- [ ] Panneau latéral : miniatures, signets (`texte-12p.pdf` a cinq chapitres), clic sur la page 3 depuis le lien interne de la page 1 (PDF-01, PDF-03).
- [ ] Rotation d'affichage, défilement en mosaïque et page par page, double page : la position est conservée à la réouverture (PDF-01).
- [ ] Lien externe dans un PDF : ouverture dans le navigateur par défaut (PDF-01).

## P4 : éditeurs PDF.js, formulaires, enregistrement

- [ ] Texte libre, dessin au stylet ou à la souris, surlignage, image, commentaire ; enregistrer ; rouvrir dans Edge ou Firefox : tout est présent et modifiable (PDF-10, PDF-20).
- [ ] Formulaire rempli, enregistré, rouvert ailleurs : valeurs présentes (PDF-11).
- [ ] PDF signé numériquement, si j'en ai un : après Enregistrer, signature toujours valide dans Acrobat Reader (PDF-21).
- [ ] Réécriture complète demandée sur ce même PDF signé : avertissement préalable (PDF-23).
- [ ] Enregistrement impossible (fichier en lecture seule) : message clair, original intact (APP-07).
- [ ] `formulaire.pdf` : champ texte, case à cocher, boutons radio et liste ; Ctrl+S ; rouvrir : valeurs présentes (PDF-11).
- [ ] `signe.pdf` : un avertissement signale la signature numérique à l'ouverture (PDF-23).
- [ ] Image : le bouton Image ouvre le sélecteur de fichier, l'image se place au centre de la page (PDF-10).
- [ ] Remarque : le surlignage libre est enregistré comme dessin (Ink), comme le fait Firefox (PDF-10).

## P5 : intégration de MuPDF.js

- [ ] Soulignement, barré, rectangle, ellipse, flèche, note : visibles et modifiables dans Acrobat Reader (PDF-12, PDF-20).
- [ ] Panneau des annotations : aller à, modifier, supprimer (PDF-13).
- [ ] Annotation PDF.js puis forme MuPDF : rien n'est perdu, la vue ne bouge pas (PDF-24).
- [ ] Annuler et rétablir sur une séquence qui mélange les deux moteurs (PDF-25).
- [ ] Enregistrer sous avec aplatissement : annotations visibles mais plus modifiables (PDF-18).
- [ ] Souligner et Barrer agissent sur la sélection de texte en cours (PDF-12).
- [ ] Rectangle, ellipse, ligne, flèche : outil actif jusqu'à Échap ; couleur et épaisseur réglables (PDF-12).
- [ ] Panneau Annotations : changer la couleur avec la pastille, modifier le contenu d'une note (PDF-13).
- [ ] Enregistrer sous avec « Réécriture complète optimisée » : fichier valide, plus petit ou égal (PDF-21).

## P6 : gestion des pages

- [ ] Rotation, suppression, réorganisation, page blanche : résultat conforme après réouverture (PDF-14).
- [ ] Fusion de deux PDF et extraction de pages : nombre et ordre des pages corrects, fichiers lisibles dans Edge (PDF-14).
- [ ] Onglet Pages : Ctrl+clic pour sélectionner plusieurs miniatures ; glisser une miniature sur une autre pour la déplacer (PDF-14).
- [ ] Chaque opération sur les pages s'annule avec Ctrl+Z (PDF-25).

## P7 : signature, caviardage, retouche

- [ ] Signature tracée, enregistrée, puis réutilisée sur un autre document (PDF-15).
- [ ] Ligne caviardée, fichier enregistré puis rouvert dans Edge : le mot caviardé est introuvable par la recherche et impossible à copier (PDF-16, PDF-22).
- [ ] Retouche d'un mot : rendu proche de l'original, avertissement affiché (PDF-17).
- [ ] Signature : tracée au stylet (pression prise en compte) ou importée ; posée en faisant glisser un cadre (PDF-15).
- [ ] Caviardage : zones marquées en rouge, puis « Appliquer les caviardages » ; sur `caviardage.pdf`, le numéro de compte disparaît, le fond bleu reste (PDF-16).
- [ ] Retouche sur `caviardage.pdf` (texte en Times bleu) : police, taille et couleur proches ; un caviardage en attente ailleurs n'est pas appliqué (PDF-17).

## Refonte visuelle (2026-12-16)

- [ ] Barre d'annotation : Surligner, Souligner, Ondulé, Barrer restent actifs ; chaque sélection de texte est annotée au relâchement de la souris, Échap arrête.
- [ ] Surlignage sur plusieurs lignes : bandes translucides aux bords arrondis, séparées par un espace, texte lisible au travers.
- [ ] PDF annoté puis rouvert dans Edge ou Acrobat Reader : même aspect, annotations modifiables.
- [ ] Palette de couleurs, épaisseur et opacité : réglages retenus par outil pendant la session.
- [ ] Préférences (roue dentée) : accent, densité, police et interligne Markdown, pages PDF atténuées ou inversées en thème sombre, nom d'auteur ; réglages conservés après relance.
- [ ] Thème clair et sombre : barres, menus, panneaux et fenêtres lisibles.

## Sécurité (2026-12-16)

- [ ] Ouvrir tests/fixtures/markdown/piege.md : aucun script exécuté, pas d'iframe ni de formulaire, images distantes bloquées.
- [ ] Clic sur le lien « déguisé », le lien file:// ou ms-msdt : message « Lien bloqué », rien ne s'ouvre.
- [ ] Clic sur un lien web normal (Markdown ou PDF) : confirmation avec le domaine, puis ouverture dans le navigateur.
- [ ] Préférences > Sécurité : décocher la confirmation, les liens web s'ouvrent directement.

## Audit du 2026-12-22

- [ ] `formulaire.pdf` : taper dans un champ, Ctrl+S sans s'arrêter de taper : le champ garde le focus, rien n'est perdu (PDF-11).
- [ ] Dessiner, Ctrl+S, ajouter un rectangle, Ctrl+S, rouvrir : les deux sont présents (PDF-24).
- [ ] Même séquence, puis Ctrl+Z plusieurs fois : le rectangle disparaît, puis le dessin (PDF-25).
- [ ] Taper un texte libre puis Ctrl+S sans cliquer ailleurs : le texte est enregistré (PDF-10).
- [ ] Un seul trait de crayon : la pastille et le bouton Annuler s'activent aussitôt ; Ctrl+W demande confirmation (APP-06).
- [ ] Ctrl+Z enlève ce trait, et lui seul ; la pastille disparaît (PDF-25).
- [ ] Dessiner puis Ctrl+S, crayon toujours actif : la pastille disparaît et aucun message « modifié sur le disque » n'apparaît (PDF-21).
- [ ] Remplacer le PDF ouvert depuis un autre programme : un seul message, et le document se recharge.

## Retours du 2026-12-17

- [ ] Signature posée : cadre avec poignées ; la déplacer, l'agrandir par un coin (proportions gardées), Suppr l'efface, Ctrl+Z annule.
- [ ] Outil Sélection : un clic sur une signature, une image tamponnée, un rectangle ou une ellipse la sélectionne de la même façon.
- [ ] Pincement au pavé tactile et Ctrl+molette : zoom fluide, centré sur le curseur, en PDF comme en Markdown.
- [ ] Panneau latéral PDF : se replie en barre d'icônes, choix retenu au prochain PDF.
- [ ] Thème clair avec Windows en sombre : champ du numéro de page et autres champs clairs.

## P8 : packaging

- [ ] Installation par l'installateur NSIS ; « Ouvrir avec » propose Liseuse pour .md, .markdown et .pdf (PKG-01).
- [ ] Liseuse définie par défaut pour .pdf ; double-clic sur un PDF, appli déjà ouverte : nouvel onglet (APP-03).
- [ ] Tous les raccourcis d'APP-10 fonctionnent dans la version installée (APP-10).
- [ ] README à jour : installation, build, raccourcis (Q-04).
- [ ] Désinstallation propre.

- [ ] Installateur en français, installation pour l'utilisateur courant, entrée « Liseuse » dans le menu Démarrer (PKG-01).