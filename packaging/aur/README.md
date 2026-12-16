# Paquet AUR `liseuse-bin`

1. Pousser un tag `vX.Y.Z` sur GitHub : le workflow `release` crée une release brouillon avec le `.deb`. La publier.
2. Sur Arch, dans ce dossier : mettre `pkgver` à jour, puis `updpkgsums` et `makepkg --printsrcinfo > .SRCINFO`.
3. Tester : `makepkg -si`.
4. Pousser `PKGBUILD` et `.SRCINFO` vers `ssh://aur@aur.archlinux.org/liseuse-bin.git`.
