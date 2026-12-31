# Mahjong solitaire

Mahjong solitaire en français, pensé pour une tablette et pour des joueurs âgés : grandes tuiles, gros boutons, consigne toujours affichée. Sans publicité, sans compte et sans connexion.

**Jouer : https://arnaud2302.github.io/mahjong/**

Pour l'installer sur une tablette Android : ouvrir l'adresse dans Chrome, puis menu ⋮ et « Ajouter à l'écran d'accueil » ou « Installer l'application ».

## Le jeu

- Deux plateaux (72 grandes tuiles, ou la « Tortue » classique de 144 tuiles) et trois niveaux chacun.
- Toutes les donnes ont une solution. Pour régler le niveau, le jeu joue chaque donne 40 fois au hasard et ne garde que celles qui se gagnent souvent (facile), une fois sur deux (moyen) ou rarement (difficile).
- Séries : retirer à la suite des paires de la même famille (bambous, cercles, vents…) multiplie les points. Record gardé pour chaque niveau.
- Rapidité : à la victoire, un bonus de 20 % des points au plus, qui baisse avec le temps. Les séries restent le principal moyen de marquer.
- Limite de 10 minutes, en option dans le menu.
- Sur téléphone (pensé pour l'iPhone 16e) : deux plateaux en hauteur, à jouer debout. Sur iPhone, ouvrir l'adresse dans Safari, toucher le bouton à gauche de l'adresse, puis Partager, « En voir plus » et « Sur l'écran d'accueil ».
- Tableau des cinq meilleurs scores de chaque plateau, avec le nom du joueur, gardé sur l'appareil.
- Aide et retour en arrière sans limite ; mélange proposé quand il ne reste plus de paire.
- Partie enregistrée dans le navigateur seulement. Rien n'est envoyé sur Internet.

## Les fichiers

`index.html` contient tout le jeu, sans dépendance. `manifest.webmanifest`, `sw.js` et les icônes servent à l'installation et au jeu sans connexion.

Tests (Node ; le second demande aussi Playwright et Chrome) :

    node --test tests/moteur.test.mjs
    node --test --test-force-exit tests/navigateur.test.mjs

Les tuiles ont été dessinées pour ce jeu. Seuls les caractères chinois viennent de la police [Noto Sans CJK](https://github.com/notofonts/noto-cjk) (licence SIL Open Font License 1.1).
