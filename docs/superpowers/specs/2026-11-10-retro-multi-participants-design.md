# Rétro : participation depuis les postes de l'équipe — conception

Lève le non-objectif « pas de saisie par les participants depuis leurs propres postes » de `docs/specs/2026-11-10-animation-retro-design.md` et la mention « saisie multi-postes » hors périmètre de `docs/superpowers/specs/2026-11-10-regroupement-themes-design.md`. Les décisions marquées **[hypothèse]** sont des choix de conception non confirmés par l'utilisateur ; tout le reste a été validé.

## Intention

Aujourd'hui le Scrum Master (SM) anime seul : il partage son écran et saisit tout à la place de l'équipe (météo, post-its, vote, ROTI). En rétro hybride ou en full distanciel, l'équipe doit pouvoir **agir elle-même** : chacun renseigne **sa météo personnelle**, dépose **ses post-its** pendant l'atelier, **vote**, et donne **son ROTI**, depuis son propre poste. Le SM reste le seul à piloter la séance.

## Périmètre

Dedans :
- un mode « séance ouverte aux participants », lancé par le SM, avec un lien d'accès partageable ;
- un accès depuis Internet via un tunnel gratuit, sans hébergement ;
- l'arrivée d'un participant (page de bienvenue, choix du prénom) ;
- l'affichage synchronisé de l'étape en cours sur les postes des participants ;
- les actions participant : météo (check-in), post-its, vote, ROTI ;
- la confidentialité des post-its (cachés, puis anonymes) et des votes ;
- la protection de l'accès.

Hors périmètre : comptes et mots de passe des participants ; participation hors séance ouverte ; modification du déroulé par un participant ; hébergement payant ; application mobile native (le navigateur suffit **[hypothèse]**) ; reprise des autres écrans de Halo (Jira, réglages, bilan, autres équipes) par les participants.

Anti-objectifs :
- exposer le reste de Halo (Jira, jeton, sauvegardes, autres équipes) à qui a le lien ;
- qu'un post-it caché soit lisible par un autre poste avant la révélation, même en inspectant le navigateur ;
- qu'un participant puisse deviner qui a posé un post-it ou qui a voté quoi ;
- imposer un coût d'hébergement ou un compte payant ;
- casser la rétro actuelle en mode SM seul, qui reste utilisable telle quelle.

## Comportement

### Lancer et fermer une séance ouverte

- Dans l'animation d'une séance, le SM déclenche « Ouvrir aux participants ». Halo démarre le tunnel, génère un **lien contenant un code aléatoire** propre à la séance, et l'affiche pour copie (à coller dans le chat Teams).
- Le serveur ne répond aux participants que sur ce code et uniquement pour la séance en cours. Tout le reste de Halo reste réservé au SM (`127.0.0.1`).
- « Fermer aux participants » (ou la clôture de la séance) coupe le tunnel et invalide le code. Le lien ne fonctionne plus.
- Le SM voit la liste des participants connectés **[hypothèse]**.

### Tunnel

- Choix validé : un tunnel gratuit, sans compte ni frais d'hébergement, qui expose le serveur local pendant la séance. Piste privilégiée : le « quick tunnel » de Cloudflare (adresse temporaire à chaque lancement, sans compte). **[Choix du builder, à vérifier]** : outil exact, gestion de son installation (binaire à embarquer comme `node/`, ou à installer) et message clair si le tunnel est indisponible. L'alternative Tailscale Funnel est possible.
- Contrainte à conserver : Halo local, sans dépendance npm. Le tunnel est un binaire externe, pas une librairie.
- Le tunnel est le seul composant réseau ouvert ; il ne vit que le temps de la séance ouverte.

### Arrivée d'un participant

1. Il ouvre le lien. Une **page de bienvenue** présente la séance et demande son prénom.
2. Il **choisit son nom dans la liste des membres de l'équipe**. S'il n'y figure pas, il peut **s'ajouter**.
3. **[hypothèse]** Pour éviter les doublons (« Jérémy » / « Jeremy »), l'ajout propose d'abord les noms proches. Le SM peut fusionner ou retirer un membre ajouté par erreur.
4. Il accède ensuite à l'écran de la séance, sur l'étape en cours.
5. **[hypothèse]** L'identité est mémorisée dans le navigateur (jeton léger) pour qu'un rechargement de page le reconnaisse sans nouvelle saisie. Ce n'est pas une authentification : le code du lien est la seule barrière.
6. **[hypothèse]** Si un prénom déjà pris par un participant connecté est choisi à nouveau (autre poste), le serveur le refuse ou demande confirmation, pour ne pas fusionner deux personnes.

### Pilotage et synchronisation

- **Seul le SM** change d'étape et ouvre/ferme les phases (collecte, vote, révélation…). Aucun participant ne peut naviguer dans le déroulé.
- **[hypothèse]** Les écrans des participants **suivent automatiquement** l'étape en cours du SM, sans navigation libre. Si le SM passe au ROTI, tout le monde y est.
- Pour cela l'état de séance doit exister **côté serveur** (étape courante, phases ouvertes/fermées, révélation faite), alors qu'il ne vit aujourd'hui que dans le navigateur du SM (`RS` dans `web/retro.js`). Le mécanisme de diffusion (SSE, polling court…) est **laissé au builder**.
- Un participant ne peut agir que dans la phase ouverte (ex. pas de post-it hors collecte, pas de vote tant qu'il n'est pas ouvert) ; le serveur applique la règle, pas seulement l'interface.

### Météo (check-in) et ROTI

- Chaque participant renseigne **sa propre** valeur (une par personne, modifiable tant que l'étape est ouverte). Elles utilisent le stockage existant par membre (`checkins`, `roti`).
- **Validé : les réponses sont visibles au fur et à mesure**, avec le prénom, par le SM et par les autres participants. Pas de masquage ni de révélation sur ces deux étapes.
- Le SM peut toujours saisir ou corriger pour un membre absent ou sans accès.

### Post-its

- Chaque participant ajoute ses post-its depuis son poste pendant la collecte.
- **Validé : pendant la collecte, ils restent cachés.** Seul le SM les voit. Un participant ne voit que **ses propres** post-its ; **[hypothèse]** il peut les modifier ou les retirer tant que la collecte est ouverte. Le serveur n'envoie jamais les post-its des autres avant la révélation.
- **Révélation** par le SM, déclenchée à son rythme. **[hypothèse]** Une action unique « Révéler » par étape de collecte.
- **Validé : après révélation, les post-its sont affichés de façon anonyme.** Le serveur conserve toutefois l'auteur en interne.
- **Validé : le SM, et lui seul, peut ensuite rattacher un prénom** à un post-it, au cas par cas (l'auteur ne peut pas se dévoiler lui-même). L'affichage anonyme reste la valeur par défaut. Le champ `author` actuel (texte libre) est alimenté ainsi, il ne l'est plus à la saisie.
- Le SM peut continuer à saisir des post-its lui-même (cas d'un participant sans accès).

### Vote

- **Validé : 3 votes par personne** (valeur de `step.votes`, par défaut 3, configurable comme aujourd'hui), répartis par chaque participant depuis son poste, **anonymes**.
- Le serveur retient **qui a voté quoi** pour faire respecter la limite et permettre de retirer sa voix, mais ne l'expose jamais (ni au SM ni aux autres) ; seuls les **totaux** sont visibles.
- **[hypothèse]** Les totaux s'affichent à la clôture du vote, pas en direct, pour ne pas influencer ; à confirmer au moment du plan.
- **[hypothèse]** Le vote s'applique aux post-its (ou aux thèmes quand l'étape de regroupement existe), selon le comportement de la spec du regroupement. Les votes existants en compteur simple doivent être migrés sans perte.

### Regroupement par thèmes

- Reste **piloté par le SM** (écran « Regrouper » de la spec du regroupement, inchangé). Les participants voient le résultat mais ne rangent pas **[hypothèse]**.

### Après la séance

- La séance conserve ses données comme aujourd'hui (résumé, support de clôture, ROTI agrégé par sprint). **[hypothèse]** Rien d'autre n'est ajouté : les participants n'ont plus accès après fermeture.

## Contraintes

- Application locale Node ≥ 22.15, sans dépendance npm ; front en JavaScript vanilla ; textes en français ; styles via les variables CSS existantes ; écran participant lisible sur petit écran **[hypothèse]**.
- Aucun frais d'hébergement ; Halo continue de tourner sur le poste du SM.
- Le serveur reste sur `127.0.0.1` pour le SM ; l'accès des participants passe uniquement par le tunnel et le code de séance. Les routes participant sont une **liste blanche** distincte des routes SM (jamais `/api/state`, Jira, réglages, sauvegardes…).
- Stockage : un seul fichier JSON écrit en entier à chaque sauvegarde, sans verrou. Les écritures concurrentes de plusieurs participants doivent être sérialisées proprement (builder).
- Les séances et déroulés existants restent jouables en mode SM seul, sans modification.
- Tests avec `node --test`, dont : confidentialité (un participant ne reçoit jamais les post-its ou votes des autres avant l'étape prévue), limite de 3 votes, refus hors phase, accès sans code ou après fermeture refusé, compatibilité des données anciennes.
- Spec de sécurité existante INS-06 (écoute locale uniquement) à mettre à jour dans `docs/specs/meteo-equipe-ears.md` : l'exception est limitée au mode séance ouverte.

## Laissé au builder

- Choix précis et installation du tunnel ; format de l'adresse et du code.
- Mécanisme de diffusion temps réel et d'état de séance côté serveur.
- Modèle des participants (id, jeton, présence) et migration du compteur de votes.
- Découpage en lots livrables (par ex. tunnel + accès, puis synchro d'étape, puis météo/ROTI, puis post-its cachés, puis vote).

## Niveau d'anonymat (validé)

L'anonymat est **d'affichage** : ni le SM ni les participants ne voient les auteurs des post-its ni les votants dans Halo. L'identité reste toutefois stockée dans `donnees.json` et ses sauvegardes (auteur de chaque post-it, votant de chaque voix), ce qui permet de faire respecter la limite de 3 voix et de retirer une voix. Un accès direct au fichier peut donc les révéler ; ce n'est pas un anonymat cryptographique. À ne pas présenter comme tel à l'équipe.

## Choix ajoutés après relecture par un builder indépendant (mes choix, pas validés)

- **Topologie** : le tunnel pointe vers un **second écouteur sur un port distinct**, qui ne sert que la liste blanche des routes participant. Le serveur SM reste sur `127.0.0.1` et n'est jamais derrière le tunnel. Les deux partagent le même processus et le même stockage.
- **Cycle de vie** : le SM peut ouvrir la séance aux participants à tout moment, pas seulement au début. Un participant qui arrive en cours voit l'étape courante et ce qui est déjà révélé (météo, ROTI, post-its révélés, thèmes), jamais ce qui est encore caché. Fermer puis rouvrir génère un nouveau code et un nouveau lien. L'état de séance côté serveur (étape courante, phases ouvertes, révélation faite) est persisté, donc un redémarrage de Halo ou le rechargement du navigateur du SM le restaure.
- **Écrans participant** : une vue d'attente en lecture seule pour toute étape sans action participant (cadrage, chiffres du sprint, brise-glace, actions, résumé, clôture, étapes de texte ou de dessin). Après la révélation, le participant voit les post-its révélés (anonymes) et les thèmes en lecture seule.
- **Votes déjà enregistrés** : les anciens compteurs sans votant sont conservés comme total « historique » anonyme, affiché à côté des nouveaux votes, sans tenter d'inventer un propriétaire ; la limite de 3 voix ne s'applique qu'aux nouveaux votes.
- **Pas de tunnel disponible** : si le binaire est absent ou bloqué, message clair. En plus, le SM peut copier une adresse du réseau local pour les participants qui sont sur le même réseau ou en VPN. Hors tunnel, le même code de séance protège l'accès.
- **Volume** : on dimensionne pour une équipe d'une dizaine de personnes (jusqu'à 20). Limites existantes conservées (300 caractères par post-it, 500 post-its), plus une limite de débit simple par participant. Les écritures sont sérialisées dans une file.

## Choix de conception (hypothèses à relire)

Voir les points **[hypothèse]** ci-dessus : suivi automatique de l'étape, totaux de vote affichés à la clôture, modification de ses propres post-its pendant la collecte, doublons de prénoms, jeton de reconnexion, liste des connectés côté SM, regroupement réservé au SM.
