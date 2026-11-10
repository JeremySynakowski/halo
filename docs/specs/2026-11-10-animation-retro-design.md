# Animation de la rétrospective : refonte « pro mais vivante »

Date : 2026-11-10. Périmètre : la séance d'animation plein écran (`web/retro.js`, `server/retro.js`, styles `.rs-*`) et le choix de l'atelier à la création d'une séance. Les écrans de l'onglet Rétrospective (Bilan / Atelier / Suivi) ne changent pas.

Maquettes validées avec l'utilisateur : `.superpowers/brainstorm/35519-1794303429/content/` (collecte-avant-apres.html, moments-fun.html, icebreaker-collecte-atelier.html).

## Intention

L'utilisateur est Scrum Master et anime des rétros en partageant son écran (Teams) pendant que l'équipe parle ; il saisit les post-its en direct. Il juge l'animation actuelle « simpliste, enfantine, pas assez pro », mais veut **garder du fun pour ne pas perdre les gens** : un savant dosage. Principe retenu : **un cadre sobre et professionnel, du fun concentré aux moments où il sert la facilitation** (geste demandé aux participants, révélation, remerciements), pas en décor permanent.

## Objectifs

1. Un rendu plus professionnel : cadre épuré, hiérarchie claire, minuteur discret.
2. Un contenu qui garde de l'énergie : couleur, petits moments de jeu, mais maîtrisés.
3. Un fil conducteur de facilitation standard autour de n'importe quel atelier.
4. **Pouvoir changer d'atelier très régulièrement** : un catalogue d'ateliers large, un choix simple, des suggestions, un suivi de ce qui a déjà été utilisé.
5. **Un ice-breaker avec un très large pool de questions**, pour ne pas se répéter.

## Non-objectifs

- Pas de refonte du modèle de données au point de casser les séances et déroulés enregistrés : tout ce qui existe doit continuer de se jouer.
- Pas de saisie par les participants depuis leurs propres postes **pour l'instant** (confirmé par l'utilisateur) : le Scrum Master saisit seul les post-its pendant le partage d'écran. Un chantier multi-postes (chaque participant intervient) est jugé intéressant et viendra plus tard, hors de ce plan.
  - **Levé** par `docs/superpowers/specs/2026-11-10-retro-multi-participants-design.md` : les participants peuvent désormais saisir depuis leur poste.
- Pas de nouvelle dépendance externe (l'application est en JavaScript sans bibliothèque ; garder ce choix).

## Anti-objectifs (échec même si « ça marche »)

- Un écran qui ressemble à un jeu pour enfants (confettis permanents, décors chargés, émojis comme icônes d'interface).
- Un écran froid et austère qui fait perdre l'attention de l'équipe.
- Perdre ou rendre illisibles les séances et déroulés déjà enregistrés.

## Contraintes

- Application locale Node.js (>= 22.15) sans dépendances ; interface web en JavaScript sans framework. Textes en français.
- Doit rester lisible en partage d'écran (grandes polices, contraste suffisant) et exportable (les résultats d'atelier apparaissent déjà dans le PDF de la rétro).
- Thème sombre et clair existants de Halo à respecter ; les nouveaux styles doivent suivre les variables CSS de l'application.
- Données existantes à connaître : types d'étapes `text`, `data`, `postits`, `actions`, `draw`, `board` ; 7 formats prédéfinis (Start/Stop/Continue, Mad/Sad/Glad, 4L, Voilier, La route du sprint, L'ascension, Météo) ; thèmes `sobre`, `ocean`, `espace`, `cinema`, `jungle` ; une étape `draw` stocke ses questions (plafond actuel de 40 questions par étape, `MAX_QUESTIONS` dans `server/retro.js`) ; maximum 30 étapes, 6 colonnes par étape.

## Décisions prises avec l'utilisateur

### 1. Direction visuelle (validée sur maquette)
- **Cadre sobre** : barre du haut avec étapes nommées et leur durée (progression en segments, étape active en dégradé bleu-violet), minuteur en anneau, navigation du bas avec le temps restant de la séance et le libellé de la suite. Un **objectif écrit** sous le titre de chaque étape (consigne pour l'animateur).
- **Collecte plus colorée et énergique** (validée) : en-têtes de colonnes en dégradé plein (vert, corail, bleu, etc. selon la couleur de colonne), post-its teintés par colonne avec une inclinaison d'au plus environ 1°, ombre douce, réactions limitées à un petit nombre (👍 🔥 👏 💡), animation brève quand une réaction arrive, compteur de post-its par colonne (le compteur « n sur N ont écrit » est abandonné : il suppose une saisie par participant), vote en pastilles et bandeau « le plus voté » à la place du trophée. Confettis seulement à des moments précis (voir plus bas), courts et désactivables.
- Les icônes d'interface passent en SVG de ligne ; les émojis restent libres dans les colonnes, les post-its et le contenu.
- Les thèmes à décor ludique (Océan, Espace, Cinéma, Jungle) ne sont plus le choix par défaut ; le rendu par défaut est le cadre sobre. Ils peuvent rester disponibles, retravaillés (dégradés soignés, sans émojis dans les titres) : choix de l'implémentation.

### 2. Check-in puis ice-breaker : deux étapes distinctes
- **Check-in** : « ta météo intérieure », chacun choisit sa météo avec les icônes de Halo (soleil, éclaircies, nuageux, orageux) ; l'animateur voit la tendance. 2 à 3 minutes.
- **Ice-breaker** (validé, étape à part juste après le check-in, **facultative** et retirable en un clic) : une carte-question, des catégories filtrables, la personne désignée et un temps de réponse (30 s par défaut), boutons « Question suivante » et « Personne suivante ». 3 à 5 minutes.

### 3. Pool de questions de l'ice-breaker (exigence explicite)
Un pool **« assez important »**, mêlant ces catégories : **culture générale, fun, humour, équipe, sprint** (et « léger / pour se connaître » si utile). Ordre de grandeur voulu : plusieurs dizaines de questions par catégorie (cible indicative : au moins 100 à 150 au total), pour qu'une équipe puisse faire des dizaines de rétros sans répétition.
- Le pool vit **côté application**, séparé des étapes (le plafond actuel de 40 questions par étape ne convient pas) ; l'étape du déroulé référence des **catégories** à piocher.
- Tirage **sans répétition** : une question déjà posée lors des dernières séances de l'équipe n'est pas retirée avant épuisement.
- L'animateur peut ajouter ses propres questions et en masquer.
- Les séances et déroulés existants qui contiennent déjà une liste de questions continuent de fonctionner.

### 4. Choix de l'atelier, suggestion et catalogue (exigence explicite)
- À la création d'une séance, l'utilisateur **choisit l'atelier** parmi un catalogue classé en onglets : **Classiques**, **Créatifs**, **Données du sprint**, **Mes ateliers** (ses modèles personnalisés).
- Chaque carte d'atelier montre : nom, aperçu coloré des colonnes, une phrase de description, durée, nombre de colonnes et, si l'équipe l'a déjà utilisé, **« utilisé au sprint N »**.
- **Suggestion automatique validée** : Halo propose un atelier selon la météo du sprint (par exemple jours d'orage ou impediments nombreux → format centré sur les ressentis comme Mad/Sad/Glad ; sprint serein → Start/Stop/Continue ; sprint avec objectif manqué → format orienté données), explique pourquoi, et signale les formats utilisés récemment pour inciter à varier. Les règles exactes sont à la main de l'implémentation, mais doivent être explicables en une phrase à l'écran.
- **Catalogue large** pour pouvoir changer très souvent. Cible indicative : au moins 20 à 25 formats. Candidats : Start/Stop/Continue, Mad/Sad/Glad, 4L, Voilier, La route du sprint, L'ascension, Météo (existants) ; **Starfish** (Keep / Less / More / Stop / Start), **Plus / Delta**, **Keep / Drop / Add / Improve**, **Rose / Bourgeon / Épine**, **Ce qui a marché / pas marché / à essayer**, **Lean Coffee**, **Ligne de temps du sprint**, **Montgolfière** (air chaud / lest), **Speedboat**, **Les trois petits cochons**, **Titre de journal** (le sprint en une Une), **Le film du sprint** (genre, casting, scène culte), **Cinq pourquoi** (analyse d'un problème), **Forces / Faiblesses / Opportunités / Menaces d'équipe**, **Les six chapeaux**, **Enquête appréciative**, **Gratitude**, **Health check de l'équipe**, **Rétro orientée données** (données du sprint d'abord). Cette liste est un point de départ : l'implémentation peut ajuster, tant que le catalogue reste riche et varié (sérieux, créatifs, centrés sur les données).
- Le **fil conducteur** (ouverture, ice-breaker, actions précédentes, données, [atelier], regroupement, vote, actions, clôture) est ajouté **autour** de l'atelier choisi : un format du catalogue décrit surtout sa collecte (colonnes, consigne, durée, scène éventuelle) et n'a pas à répéter l'ouverture et la clôture.
- On peut toujours **personnaliser** un atelier et enregistrer ses propres modèles, comme aujourd'hui.

## Mes choix (à relire, l'utilisateur ne les a pas tranchés explicitement)

- **Fil conducteur par défaut** : ouverture (cadrage, check-in, ice-breaker), revue des actions de la rétro précédente, données du sprint (facultatives), collecte, regroupement par thèmes, vote, décision des actions, clôture.
- **Collecte masquée puis révélation** (seconde phase, hors plan) : comme le Scrum Master saisit seul, ce sera une révélation « de lecture » à son rythme (post-its masqués puis dévoilés un par un), pas un flou par personne ; la version par participant dépend du chantier multi-postes.
- **Clôture** : ROTI (note de 1 à 5, histogramme en direct, moyenne), puis mur de remerciements ; confettis courts uniquement ici (manuels ou après un bon ROTI), désactivables.
- **Écran de synthèse** exportable (actions décidées, thèmes votés, ROTI).
- **Minuteur** : pulsation douce dans la dernière minute et carillon discret, désactivable ; +2 min ou passage à la suite.
- **Priorité de livraison proposée** : d'abord le cadre et la collecte (§1), le check-in et l'ice-breaker avec son pool (§2, §3), le choix/suggestion/catalogue d'ateliers (§4) ; ensuite regroupement par thèmes, révélation, ROTI, remerciements, synthèse.

## Précisions issues de la relecture (mes choix, sauf mention)

- **Livraison en trois étapes, chacune utilisable seule** : (1) cadre et collecte, check-in ; (2) ice-breaker et pool de questions ; (3) choix, suggestion et catalogue d'ateliers. Les éléments « seconde phase » (regroupement par thèmes, révélation, ROTI, remerciements, synthèse, carillon) sont **hors de ce plan** tant que l'utilisateur ne les a pas validés.
- **Historique** : aujourd'hui une séance enregistre `templateName`, `sprintId`, `sprintName`, `createdAt`, mais pas les questions posées. On ajoute à la séance la liste des questions posées (une question compte comme « posée » quand elle a été affichée à l'équipe). « Récent » = les 5 dernières séances de l'équipe. L'atelier « utilisé au sprint N » se déduit du nom du format et du sprint des séances existantes, donc fonctionne aussi pour les séances passées ; l'historique des questions ne commence qu'avec cette livraison.
- **Catalogue** : en première livraison, tout atelier se ramène aux types d'étapes existants (colonnes + consigne + durée ; scène pour les formats « décor »). Lean Coffee devient une collecte avec vote, la ligne de temps et les cinq pourquoi des collectes guidées par une consigne : ce sont des approximations assumées, sans nouveau type d'étape.
- **Séances et déroulés existants** : ils restent joués tels quels, sans le nouveau fil conducteur. Seules les nouvelles séances en profitent. Le lecteur d'animation gère donc les deux.
- **Portée des données** : pool de questions masquées/ajoutées et modèles d'ateliers sont **par équipe**, comme les actions, impediments et modèles actuels (stockés par équipe).
- **Suggestion d'atelier** : s'appuie sur des données déjà stockées : météo des sujets et de l'équipe dans les photos du sprint, impediments (rattachés à un sprint), objectifs du sprint. Sprint sans photo ou sans données : pas de suggestion, liste des formats dans l'ordre normal.
- **Contenu à écrire** (100 à 150 questions en français, 20+ formats avec descriptions et couleurs) : rédigé par l'implémentation.

## Reste à confirmer avec l'utilisateur

- Les écrans « révélation », « ROTI » et « remerciements » ont été montrés mais pas explicitement validés (seconde phase, hors de ce plan).
- Priorité donnée par l'utilisateur : **d'abord mettre en place la nouvelle forme des ateliers** (cadre, collecte, check-in, ice-breaker et pool, choix/suggestion/catalogue). Le multi-postes viendra ensuite.

## À la main de l'implémentation

- Structure du stockage du pool de questions et du catalogue (fichier de données intégré ou données de l'équipe).
- Règles exactes de suggestion, tant qu'elles sont explicables à l'écran.
- Choix des questions et formats précis du catalogue, tant que les volumes et la variété sont respectés.
- Détails d'animation et de typographie.
- Migration des anciens thèmes et des étapes existantes.
