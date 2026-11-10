# Rétro : regroupement des post-its par thèmes — conception

Suite de `docs/specs/2026-11-10-animation-retro-design.md` (la « seconde phase » qui y était laissée hors plan). Les décisions marquées **[hypothèse]** sont des choix de conception non confirmés par l'utilisateur ; tout le reste a été validé.

## Intention

Le Scrum Master anime la rétro en partageant son écran et saisit seul les post-its. Quand une collecte est finie, il rapproche aujourd'hui les idées proches **à l'oral**, sans aucun support dans Halo : il n'existe pas de notion de groupe, le vote se fait post-it par post-it. Ce qui lui coûte le plus est de **trouver le bon mot pour nommer un groupe** (pas la saisie).

Objectif : permettre de ranger les post-its sous des **thèmes nommés**, avec une aide à la nomination, puis de **voter et décider des actions en lisant les résultats par thème**.

## Périmètre

Dedans : une étape « Regrouper » facultative ; la gestion des thèmes (création, nom, suppression) ; la liste de thèmes courants par équipe ; la suggestion de nom sans IA ; l'affichage du vote par thème avec total ; l'ajout de l'étape depuis l'éditeur de déroulé et depuis la séance en cours.

Hors périmètre : IA ou appel réseau (Halo reste local, sans dépendance) ; vote sur les thèmes (le vote reste sur les post-its) ; ateliers sur décor illustré où les post-its sont posés librement (`kind: board`) **[hypothèse]** ; saisie multi-postes ; révélation des post-its, minuteur/carillon, mur de remerciements (autres éléments de la seconde phase, à traiter à part).

Anti-objectifs : alourdir le déroulé par défaut (l'étape n'est jamais imposée) ; obliger à nommer ou à ranger tous les post-its.

## Comportement

### L'étape « Regrouper » (écran)

- Nouveau type d'étape dans le déroulé, liée à **une étape de collecte en colonnes** (`kind: postits`) du même déroulé.
- Écran en deux zones : à gauche, « À ranger (n) », les post-its de la collecte qui n'ont pas de thème ; à droite, les thèmes sous forme de cadres, avec un emplacement « + Nouveau thème ».
- **Glisser-déposer** : on fait glisser un post-it de la zone de gauche vers un thème, d'un thème à un autre, ou d'un thème vers la zone « À ranger » pour le défaire. Un post-it garde la couleur de sa colonne d'origine **[hypothèse]**.
- Un thème peut mélanger des post-its de plusieurs colonnes.
- Créer, renommer, supprimer un thème. Supprimer un thème qui contient des post-its les remet dans « À ranger ». **[hypothèse]** Un thème vide est retiré à la clôture de l'étape / de la séance.
- On n'est pas obligé de tout ranger : les post-its restants forment un bloc « Sans thème » dans les étapes suivantes.
- Les thèmes appartiennent à la séance (pas d'effet sur le déroulé enregistré).

### Nom des thèmes

- À la création d'un thème, une **liste de thèmes courants** s'affiche pour choisir d'un clic (ex. communication, outils, rythme, qualité, organisation ; liste intégrée à rédiger par le builder, une vingtaine d'entrées environ). Le nom libre reste possible à tout moment.
- Liste **modifiable par équipe** **[hypothèse, calquée sur les questions du brise-glace]** : ajouter un thème personnalisé, masquer un thème intégré, supprimer un thème personnalisé.
- **Suggestion automatique, sans IA** : à partir du texte des post-its du thème. D'abord le thème de la liste qui correspond le mieux (correspondance de mots, sans accents ni casse, éventuellement des mots-clés associés à chaque thème intégré) ; s'il n'y en a aucun de pertinent, proposer un mot (ou deux) tiré des post-its eux-mêmes, par fréquence en écartant les mots vides du français. La suggestion s'affiche en premier ; l'utilisateur l'accepte d'un clic, en choisit un autre, ou tape le sien. Aucune donnée ne quitte le poste.

### Vote et décision des actions

- **Où se fait le vote** (validé) : l'écran de l'étape « Regrouper » a deux modes, **Ranger** puis **Voter**, entre lesquels on bascule. Le vote par thème s'y fait avec les mêmes + et − qu'aujourd'hui. Quand une collecte est suivie d'une étape « Regrouper », le vote de la collecte (`vote`, `votes`, « Clore le vote », « Trier par votes ») passe sur cette étape et la collecte ne le propose plus ; le builder décide comment migrer sans perdre les votes déjà donnés. Sans étape « Regrouper », rien ne change.
- **Le vote reste par post-it**, mêmes boutons + et −, mêmes règles que l'existant.
- Quand l'étape de collecte a des thèmes, l'écran de vote et la lecture des résultats affichent les post-its **rangés par thème**, avec le **total des votes** du thème dans son en-tête ; les post-its sans thème forment un bloc « Sans thème » **[hypothèse]**.
- « Trier par votes » trie les thèmes par total décroissant, puis les post-its à l'intérieur **[hypothèse]**.
- Sans thème sur une collecte, rien ne change par rapport à aujourd'hui (colonnes).
- L'écran de décision des actions, le résumé de clôture et la synthèse mentionnent le thème d'un post-it quand il en a un **[hypothèse, à garder léger]**.

### Ajouter l'étape

1. **Éditeur de déroulé** (modèles et séance) : l'étape « Regrouper » s'ajoute comme les autres, en choisissant la collecte concernée.
2. **En séance** : quand une collecte est terminée, un bouton « Regrouper » apparaît ; il insère l'étape juste après cette collecte et l'ouvre. À partir de **10 post-its** **[hypothèse]**, le bouton est mis en avant (par exemple suggestion visible sur l'écran de la collecte) ; en dessous, il reste disponible mais discret. L'insertion respecte la limite de 30 étapes.

## Contraintes

- Application locale Node ≥ 22.15, sans dépendance ; interface en JavaScript sans framework ; textes en français ; styles via les variables CSS existantes (thèmes clair/sombre, grandes polices lisibles en partage d'écran).
- Les séances et déroulés existants restent jouables sans modification ; un post-it sans thème se comporte comme avant.
- Données par séance (et par équipe pour la liste de thèmes courants), comme actions, impediments et questions du brise-glace ; pas de nouveau fichier de données.
- Logique (validation, regroupement, suggestion) côté serveur dans des modules testés ; le navigateur affiche. Tests avec `node --test` (`npm test`), dont des tests de la suggestion et du comportement avec données anciennes.
- Limites existantes à respecter : 30 étapes max par déroulé ; 6 colonnes par collecte ; mêmes bornes de longueur de texte que le reste (thème : nom court, **[hypothèse]** 60 caractères).

## Choix de conception (relecture par un builder indépendant)

Ces points ont été tranchés par moi (Claude), sans validation de l'utilisateur :

- **Pas dans les formats intégrés** : l'étape n'est ajoutée ni au fil conducteur par défaut ni aux formats du catalogue (`buildFlow` inchangé) ; on l'ajoute à la main ou par le bouton en séance.
- **Lien étape → collecte** : l'étape Regrouper référence l'identifiant de l'étape de collecte. À la copie d'un déroulé (création de séance, duplication de modèle), le lien est recalculé avec les nouveaux identifiants. À l'enregistrement, un lien vers une étape absente, qui n'est pas une collecte en colonnes, qui se trouve après l'étape Regrouper, ou un second Regrouper pour la même collecte est refusé (`InvalidInput`).
- **Rattachement** : l'appartenance à un thème est portée par le post-it ; les thèmes sont rangés dans la séance, par identifiant de collecte. Supprimer l'étape Regrouper supprime ses thèmes et ramène ses post-its à l'affichage en colonnes.
- **« Collecte terminée »** : il n'existe pas d'état dédié. Le bouton « Regrouper » est affiché sur l'écran de la collecte dès qu'elle contient au moins un post-it, et mis en avant à partir de 10.
- **Thèmes vides** : retirés à la clôture de la séance.
- **Liste de thèmes courants par équipe** : même schéma de stockage et mêmes routes que les questions du brise-glace.

## Laissé au builder

Modèle de données exact (où ranger thèmes et rattachement post-it/thème), noms des routes, liste intégrée des thèmes courants et leurs mots-clés, algorithme précis de suggestion, nombre maximal de thèmes par séance, détails visuels du glisser-déposer (retour visuel, accessibilité clavier si possible), documentation (README, LISEZMOI) et ordre de livraison.
