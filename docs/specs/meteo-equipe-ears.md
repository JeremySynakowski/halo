# Halo — Spécifications EARS

| | |
|---|---|
| **Version** | 0.29 (brouillon) |
| **Date** | 2026-10-16 |
| **Auteur** | Scrum Master |
| **Statut** | À valider |

## 1. Objectif

Fournir au Scrum Master un outil, **qu'il est le seul à administrer**, pour animer la visibilité de l'équipe sur les sujets du sprint et sur l'état de chacun. Pour chaque sujet, l'outil affiche son objectif, sa date cible, son objectif du jour et une **météo** (soleil, nuage, brouillard, orage). Il récupère automatiquement les sujets du **sprint Jira en cours**. Chaque membre de l'équipe renseigne lui-même sa **météo personnelle du jour** pendant le daily.

À la fin de chaque daily, le Scrum Master clique sur le bouton **« Photo du jour »** : l'outil fige l'état de tous les sujets et génère une **synthèse visuelle** (PDF et image PNG) de ce qui est sorti du daily, à diffuser à l'équipe. Les photos sont prises **manuellement, du lundi au vendredi**. Elles constituent un **historique par sprint** qui permet de suivre l'évolution de la météo jour après jour et de préparer la rétrospective.

L'outil est un **dossier portable** (un fichier .zip à décompresser) qui se lance d'un double-clic sur le poste du Scrum Master, sans installation ni signature numérique, et s'ouvre directement dans son **navigateur web**.

L'équipe ne se connecte pas à l'outil : elle le voit lorsque le Scrum Master le partage à l'écran pendant le daily, puis reçoit la synthèse. Pendant le **tour de table**, chaque membre choisit son nom sur le poste du Scrum Master et saisit sa météo personnelle. Les membres remontent leurs alertes et leurs demandes de révision de date au Scrum Master, qui les saisit.

## 2. Glossaire

| Terme | Définition |
|---|---|
| **Scrum Master** | Seule personne qui se connecte à l'outil : il ouvre la session, gère les sujets et configure tout. |
| **Équipe** | Personnes qui voient le tableau en partage d'écran et reçoivent la synthèse, sans se connecter. |
| **Membre** | Personne de l'équipe inscrite dans la liste du profil client ; elle n'a pas de compte et saisit sa météo personnelle via le tour de table. |
| **Météo personnelle** | Météo que chaque membre donne de sa propre journée (ressenti, charge, blocages), distincte de la météo des sujets. |
| **Météo moyenne de l'équipe** | Moyenne des météos personnelles saisies un jour donné, calculée selon le barème Soleil = 4, Nuage = 3, Brouillard = 2, Orage = 1. |
| **Tour de table** | Vue dans laquelle chaque membre choisit son nom et saisit sa météo personnelle sur le poste du Scrum Master. |
| **Sujet** | Élément de travail suivi sur le tableau (importé depuis Jira ou créé manuellement). |
| **Objectif** | (Retiré en version 0.22 : l'outil ne gère plus d'objectif général par sujet ; seul l'objectif du jour est suivi.) |
| **Objectif du jour** | Ce qui est attendu sur le sujet d'ici le prochain daily, annoncé pendant le daily. |
| **Date cible** | Date à laquelle l'objectif doit être atteint. |
| **Responsable** | Nom de la personne en charge du sujet (repris de l'assigné Jira ou saisi librement) ; ce n'est pas un compte utilisateur. |
| **Météo d'un sujet** | Indicateur visuel de confiance sur l'atteinte de l'objectif à la date cible. |
| **Points clés du daily** | Texte libre saisi par le Scrum Master : décisions, blocages, actions à mener. |
| **Photo du jour** | Copie figée, horodatée et non modifiable de l'état de tous les sujets, déclenchée par le Scrum Master à la fin du daily, du lundi au vendredi. |
| **Historique de sprint** | Ensemble des photos du jour, synthèses, alertes et révisions de date rattachées à un sprint Jira. |
| **Dossier de données** | Dossier unique sur le poste du Scrum Master contenant toutes les données de l'outil. |
| **Synthèse du jour** | Document (PDF et PNG) généré à partir de la photo du jour, destiné à être diffusé à l'équipe. |
| **Alerte** | Risque signalé par un membre de l'équipe sur un sujet, saisi par le Scrum Master avec le nom de la personne qui l'a remonté. |
| **Révision de date** | Modification de la date cible, accompagnée d'une justification. |
| **Profil client** | Paramètres de connexion à l'instance Jira d'un client (URL de l'instance, adresse email, jeton d'API) et équipes suivies chez ce client. |
| **Équipe** | Board Scrum Jira suivi dans un profil client ; chaque équipe a ses propres sujets, membres, photos et historique. |
| **Sprint affiché** | Sprint dont les sujets sont présentés pour l'équipe : le sprint actif du board (mode automatique) ou un sprint choisi par le Scrum Master. |
| **Profil actif** | Profil client affiché dans l'outil à un instant donné. |
| **Mode présentation** | Affichage destiné à être partagé à l'écran pendant le daily. |

### Échelle météo

| Météo | Icône | Pour un sujet | Pour une personne (météo personnelle) |
|---|---|---|---|
| Soleil | ☀️ | En bonne voie, aucun risque identifié. | Tout va bien, je suis serein. |
| Nuage | ☁️ | Vigilance : risque léger, l'objectif reste atteignable. | Quelques difficultés, mais je gère. |
| Brouillard | 🌫️ | Manque de visibilité : impossible d'évaluer l'avancement (dépendance, information manquante). | Je manque de visibilité sur ma journée ou mes priorités. |
| Orage | ⛈️ | Bloqué ou en danger : l'objectif ou la date cible ne sera pas tenu sans action. | Je suis bloqué ou en surcharge, j'ai peut-être besoin d'aide. |

## 3. Rappel de la syntaxe EARS

| Type | Gabarit |
|---|---|
| Permanente (Ubiquitous) | Le système doit `<réponse>`. |
| Événementielle (Event-driven) | **Quand** `<déclencheur>`, le système doit `<réponse>`. |
| D'état (State-driven) | **Tant que** `<état>`, le système doit `<réponse>`. |
| Comportement indésirable (Unwanted) | **Si** `<condition indésirable>`, **alors** le système doit `<réponse>`. |
| Optionnelle (Optional feature) | **Lorsque** `<fonctionnalité présente>`, le système doit `<réponse>`. |
| Complexe | Combinaison des mots-clés ci-dessus. |

## 4. Exigences fonctionnelles

### 4.1 Installation et exécution (INS)

| ID | Type | Exigence |
|---|---|---|
| INS-01 | Permanente | Le système doit être distribué sous la forme d'un dossier portable pour Windows 10 et 11 (archive .zip), contenant un lanceur « Lancer Halo.bat », l'application et le moteur d'exécution Node.js officiel, sans programme d'installation. |
| INS-02 | Permanente | Le système doit fonctionner sans aucun prérequis à installer, sans droits administrateur et sans signature numérique propre : seul le moteur Node.js officiel, signé par son éditeur, est exécuté, ce qui le rend compatible avec Smart App Control. |
| INS-03 | Événementielle | Quand le Scrum Master lance le lanceur par un double-clic, le système doit démarrer et ouvrir automatiquement l'interface dans un nouvel onglet du navigateur web par défaut, en moins de 10 secondes. |
| INS-04 | Permanente | Le système doit présenter toute son interface dans le navigateur web, sans fenêtre applicative propre ni fenêtre de console visible. |
| INS-05 | Tant que | Tant que l'outil est en cours d'exécution, le système doit continuer de fonctionner si l'onglet du navigateur est fermé, jusqu'à ce que le Scrum Master clique sur « Quitter ». |
| INS-06 | Permanente | Le système doit n'être accessible que depuis le poste du Scrum Master (écoute sur l'adresse locale 127.0.0.1 uniquement), et jamais depuis le réseau, sauf pour la séance de rétrospective ou la météo du matin ouvertes aux participants (INS-12). |
| INS-07 | Permanente | Le système doit stocker toutes ses données (profils client, sujets, photos, synthèses) dans un unique dossier de données sur le poste, sauvegardable et transférable par simple copie. |
| INS-08 | Si / alors | Si le port réseau local par défaut est déjà utilisé, alors le système doit choisir automatiquement un autre port libre. |
| INS-09 | Si / alors | Si le Scrum Master lance le lanceur alors que l'outil tourne déjà, alors le système doit ouvrir l'interface existante dans un nouvel onglet du navigateur au lieu de démarrer une seconde instance. |
| INS-10 | Événementielle | Quand le Scrum Master clique sur « Quitter », le système doit enregistrer les données et s'arrêter proprement. |
| INS-11 | Événementielle | Quand le Scrum Master remplace les fichiers de l'application par une nouvelle version, le système doit conserver le dossier de données et le mettre à jour automatiquement au premier lancement. |
| INS-12 | Si / alors | Si le Scrum Master ouvre une séance de rétrospective aux participants, alors le système doit démarrer, le temps de la séance, un écouteur distinct ne servant que la page et les routes des participants, protégé par un code aléatoire propre à la séance ; il ne doit exposer ni les autres routes de l'outil, ni les données des autres séances, et doit se couper à la fermeture de la séance ou au redémarrage de l'outil. |
| INS-13 | Si / alors | Si le Scrum Master ouvre la météo du matin aux participants (Daily → Météo équipe), alors le système doit démarrer, avec les mêmes protections qu'INS-12, un écouteur qui ne permet à chaque participant de lire et de saisir que sa propre météo (jamais celle des autres, ni les points clés ou les objectifs), et doit couper le lien à la fermeture explicite, à la prise de la photo du jour, au changement de journée ou au redémarrage de l'outil. Une seule séance (rétrospective ou météo du matin) peut être ouverte à la fois. |

### 4.2 Accès (ACC)

| ID | Type | Exigence |
|---|---|---|
| ACC-01 | Permanente | Le système doit comporter un seul compte utilisateur : celui du Scrum Master. |
| ACC-02 | Permanente | Le système doit permettre au Scrum Master d'activer, de changer ou de désactiver un mot de passe depuis les Paramètres ; le mot de passe est désactivé par défaut et, tant qu'il est désactivé, l'outil s'ouvre sans écran de connexion. |
| ACC-02b | Si / alors | Si le mot de passe est activé, alors le système doit exiger l'authentification pour tout accès, en consultation comme en modification, et exiger le mot de passe actuel pour le changer ou le désactiver. |
| ACC-03 | Permanente | Le système ne doit proposer ni création de compte, ni invitation, ni lien d'accès destiné à d'autres personnes ; les membres saisissent leur météo personnelle uniquement via le tour de table, sur la session ouverte par le Scrum Master. |
| ACC-04 | Événementielle | Quand le mot de passe est activé et que la session du Scrum Master reste inactive pendant la durée configurée (par défaut 8 heures), le système doit la fermer et redemander l'authentification. |
| ACC-05 | Si / alors | Si le mot de passe est activé et que 5 tentatives de connexion échouent consécutivement, alors le système doit bloquer les tentatives pendant 15 minutes. |

### 4.3 Gestion des sujets (SUJ)

| ID | Type | Exigence |
|---|---|---|
| SUJ-01 | Permanente | Le système doit permettre au Scrum Master de saisir, pour chaque sujet, un titre, une date cible, un responsable, une météo et un objectif du jour. |
| SUJ-02 | Événementielle | Quand le Scrum Master crée un sujet, le système doit exiger un titre et une date cible avant de l'enregistrer. |
| SUJ-03 | Événementielle | Quand le Scrum Master crée un sujet sans choisir de météo, le système doit lui attribuer la météo « Soleil » par défaut. |
| SUJ-04 | Événementielle | Quand le Scrum Master modifie la date cible, le responsable ou la météo d'un sujet, le système doit enregistrer l'horodatage, l'ancienne valeur et la nouvelle valeur. |
| SUJ-05 | Si / alors | Si le Scrum Master saisit une date cible antérieure à la date du jour lors de la création d'un sujet, alors le système doit refuser l'enregistrement et afficher un message explicatif. |
| SUJ-06 | Événementielle | Quand un sujet est terminé, soit marqué « Terminé » par le Scrum Master, soit dont le ticket est dans un statut de la catégorie « Terminé » dans Jira, le système doit le laisser à sa place dans le tableau, la synthèse et la vue d'ensemble de l'historique, avec son titre barré et la mention « ✓ Terminé », l'exclure du décompte des sujets par météo, ne plus le signaler en retard, et conserver son historique. |
| SUJ-06b | Événementielle | Quand le Scrum Master réactive un sujet qu'il avait marqué terminé, le système doit le réafficher comme sujet en cours. |
| SUJ-06c | Permanente | Le système ne doit pas afficher dans le tableau les tickets dont le statut Jira est « Terminé(e) » ou « Ignoré » (ou tout statut de la catégorie « Terminé ») ; il doit indiquer leur nombre et permettre de les réafficher temporairement. Ces tickets restent présents dans l'historique. |
| SUJ-06d | Permanente | Le système doit indiquer « ⊘ Ignoré » au lieu de « ✓ Terminé » pour un ticket clos au statut Jira « Ignoré », dans l'historique (vue d'ensemble et synthèses) comme dans le tableau ; un ticket au statut « Terminé(e) » reste indiqué « ✓ Terminé ». |
| SUJ-06e | Permanente | Le système doit, dans la synthèse du jour, ne plus afficher de météo pour un ticket terminé ou ignoré et afficher à la place de la date cible sa date de clôture (« Clôturé le … » ou « Ignoré le … ») : date de résolution Jira, à défaut date de passage au statut terminé, ou date à laquelle le Scrum Master l'a marqué terminé. Ses changements de météo et de date cible ne figurent plus dans « Ce qui a changé ». |
| SUJ-07 | Si / alors | Si le Scrum Master tente de supprimer un sujet qui figure dans au moins une photo du jour, alors le système doit refuser la suppression et proposer l'archivage à la place. |
| SUJ-08 | Permanente | Le système doit permettre de modifier la météo et l'objectif du jour de chaque sujet directement depuis la vue principale, sans ouvrir de fiche, afin que la mise à jour se fasse en direct pendant le daily. |
| SUJ-09 | Événementielle | Quand le Scrum Master ouvre l'outil pour la première fois un jour donné, le système doit vider l'objectif du jour de chaque sujet et afficher à côté l'objectif du jour de la photo précédente, pour rappel. |

### 4.4 Météo des sujets (MET)

| ID | Type | Exigence |
|---|---|---|
| MET-01 | Permanente | Le système doit proposer exactement quatre valeurs de météo : Soleil, Nuage, Brouillard, Orage. |
| MET-02 | Permanente | Le système doit représenter chaque météo par une icône **et** un libellé texte, afin que l'information ne repose pas uniquement sur la couleur ou l'image. |
| MET-03 | Événementielle | Quand le Scrum Master passe la météo d'un sujet à « Brouillard » ou « Orage », le système doit exiger un commentaire expliquant le changement. |
| MET-04 | Tant que | Tant que la météo d'un sujet est moins bonne que dans la photo du jour précédente, le système doit mettre ce sujet en évidence sur le tableau. |
| MET-05 | Tant que | Tant que la date cible d'un sujet non terminé est dépassée, le système doit afficher un indicateur « Date dépassée » sur ce sujet, quelle que soit sa météo. |

### 4.5 Météo personnelle (MEP)

| ID | Type | Exigence |
|---|---|---|
| MEP-01 | Permanente | Le système doit permettre au Scrum Master de gérer, pour chaque profil client, la liste des membres de l'équipe (nom, statut actif ou inactif). |
| MEP-02 | Événementielle | Quand une synchronisation Jira trouve dans le sprint actif un assigné absent de la liste des membres, le système doit proposer au Scrum Master de l'ajouter. |
| MEP-03 | Permanente | Le système doit proposer une vue « Tour de table », accessible en un clic depuis la vue principale et le mode présentation, affichant tous les membres actifs avec leur météo personnelle du jour ou la mention « Non renseignée ». |
| MEP-04 | Événementielle | Quand un membre choisit son nom dans le tour de table, le système doit afficher un formulaire limité à sa météo personnelle : choix parmi les quatre météos et commentaire facultatif. |
| MEP-05 | Permanente | Le système doit permettre à un membre de saisir sa météo personnelle en un seul clic, le commentaire restant facultatif quelle que soit la météo choisie. |
| MEP-06 | Événementielle | Quand un membre choisit « Orage », le système doit lui proposer de cocher « J'ai besoin d'aide » ; s'il la coche, le système doit le signaler au Scrum Master par un indicateur dans le tour de table, sans l'ajouter aux points clés du daily ni à la synthèse. |
| MEP-07 | Tant que | Tant que le formulaire de saisie d'un membre est ouvert, le système doit masquer la configuration, les profils client, les sujets en édition et la météo personnelle détaillée des autres membres, et ne permettre que la saisie de sa propre météo. |
| MEP-08 | Événementielle | Quand un membre valide sa saisie, le système doit enregistrer sa météo personnelle avec l'horodatage et revenir au tour de table. |
| MEP-09 | Événementielle | Quand un membre ayant déjà saisi sa météo du jour choisit à nouveau son nom, le système doit afficher sa saisie et lui permettre de la modifier jusqu'à la photo du jour. |
| MEP-10 | Permanente | Le système doit permettre au Scrum Master de saisir ou corriger la météo personnelle d'un membre (par exemple d'un membre à distance qui la donne à l'oral), en l'indiquant comme « saisie par le Scrum Master ». |
| MEP-11 | Événementielle | Quand un membre (ou le Scrum Master pour lui) ouvre sa saisie de météo du jour, le système doit proposer, à côté des quatre météos, l'option « Absent(e) aujourd'hui » ; un membre absent n'est pas compté comme « Non renseigné », et choisir ensuite une météo le repasse présent. |
| MEP-12 | Événementielle | Quand le Scrum Master ouvre l'outil pour la première fois un jour donné, le système doit remettre à « Non renseignée » la météo personnelle de chaque membre et retirer le statut « Absent ». |
| MEP-13 | Permanente | Le système doit traiter la météo personnelle indépendamment de la météo des sujets : aucune des deux ne doit être calculée à partir de l'autre. |
| MEP-14 | Si / alors | Si des membres actifs et non absents n'ont pas renseigné leur météo au moment où le Scrum Master clique sur « Photo du jour », alors le système doit afficher leurs noms et lui laisser le choix de compléter ou de prendre la photo en l'état. |
| MEP-15 | Permanente | Le système ne doit faire figurer, dans la synthèse du jour comme dans tout export PDF ou PNG, aucun nom de membre ni commentaire associé à une météo personnelle : seules la répartition anonyme et la météo moyenne de l'équipe y apparaissent. |
| MEP-16 | Permanente | Le système doit calculer la météo moyenne de l'équipe à partir des seules météos personnelles saisies, en excluant les membres absents et les météos non renseignées, et l'arrondir à une décimale. |
| MEP-17 | Permanente | Le système doit représenter la météo moyenne de l'équipe par la valeur numérique (sur 4) **et** par l'icône de la météo correspondante : Soleil à partir de 3,5 ; Nuage de 2,5 à moins de 3,5 ; Brouillard de 1,5 à moins de 2,5 ; Orage en dessous de 1,5. |
| MEP-18 | Si / alors | Si aucune météo personnelle n'a été saisie au moment de la photo du jour, alors le système doit indiquer « Météo de l'équipe non disponible » à la place de la moyenne et de la répartition. |
| MEP-19 | Événementielle | Quand le Scrum Master ouvre la fiche d'un membre, le système doit afficher la frise de sa météo personnelle sur les jours du lundi au vendredi du sprint en cours. |
| MEP-20 | Permanente | Le système doit permettre au Scrum Master d'importer le classeur Excel « Tour de table » rempli par les membres (Excel en ligne, téléchargé au format .xlsx) depuis la vue Tour de table. |
| MEP-21 | Événementielle | Quand le Scrum Master choisit un classeur à importer, le système doit afficher un aperçu avant toute modification : météos reprises (nouvelles, identiques ou remplaçant une saisie existante), membres inconnus, valeurs non reconnues et lignes ignorées. |
| MEP-22 | Permanente | Le système ne doit reprendre que les lignes dont la date de saisie est la date du jour ; les autres sont ignorées et listées dans l'aperçu. |
| MEP-23 | Permanente | Le système doit rapprocher les noms du classeur de ceux des membres sans tenir compte des majuscules, des accents ni des espaces superflus, et proposer d'ajouter les membres inconnus. |
| MEP-24 | Événementielle | Quand le Scrum Master confirme l'import, le système doit enregistrer les météos, absences, demandes d'aide (en cas d'orage uniquement) et commentaires, et signaler sur chaque carte du tour de table les saisies provenant d'Excel. |

### 4.6 Objectifs de l'équipe (OBJ)

| ID | Type | Exigence |
|---|---|---|
| OBJ-01 | Permanente | Le système doit proposer un onglet « Objectifs », à côté de « Tour de table », dans lequel le Scrum Master gère les objectifs de l'équipe active. |
| OBJ-02 | Événementielle | Quand le Scrum Master crée un objectif, le système doit exiger un libellé et une date d'échéance, et lui associer une météo (Soleil par défaut). |
| OBJ-03 | Permanente | Le système doit permettre de modifier à tout moment le libellé, la météo (en un clic) et la date d'échéance d'un objectif, et de le supprimer après confirmation. |
| OBJ-04 | Événementielle | Quand la photo du jour est prise, le système doit faire figurer dans la synthèse un encart « Objectifs » listant chaque objectif avec sa météo, sa date d'échéance et, dans une colonne « Évolution » tout à droite, l'évolution de sa météo depuis la photo précédente : flèche verte vers le haut si elle s'améliore, flèche rouge vers le bas si elle se dégrade, signe « = » gris si elle est inchangée ou s'il n'y a pas de photo précédente. |
| OBJ-05 | Tant que | Tant que la date d'échéance d'un objectif est dépassée, le système doit l'indiquer dans l'onglet et dans la synthèse. |
| OBJ-06 | Permanente | Le système doit afficher dans l'onglet « Objectifs » l'évolution de chaque objectif par rapport à la dernière photo d'un jour précédent. |
| OBJ-07 | Permanente | Le système doit permettre de saisir, chaque jour, un commentaire sur un objectif (un commentaire par jour, modifiable dans la journée), d'afficher le commentaire précédent et l'historique daté des commentaires dans l'onglet, et de faire figurer le commentaire du jour sous le libellé de l'objectif dans la synthèse. |
| OBJ-08 | Permanente | Le système doit faire figurer les objectifs dans la vue d'ensemble de l'historique, dans un bloc « Objectifs » distinct des sujets : pour chaque objectif, son échéance et, jour par jour, sa météo à chaque photo avec une flèche d'évolution par rapport au jour précédent (▲ vert, ▼ rouge, = gris). |
| OBJ-09 | Événementielle | Quand le Scrum Master clique sur « ⬇ PDF des objectifs », disponible uniquement dans l'onglet « Objectifs », le système doit afficher un aperçu puis générer un PDF reprenant uniquement les objectifs : situation du jour (météo, échéance, commentaire du jour, évolution) et évolution jour après jour sur les dix dernières photos. |
| OBJ-10 | Événementielle | Quand le Scrum Master marque un objectif « Atteint », le système doit enregistrer la date, l'afficher comme atteint (pastille « 🏆 Atteint le … », 🏆 à la place de la flèche d'évolution, plus de signalement d'échéance dépassée) dans l'onglet Objectifs, la photo du jour, le PDF des objectifs et l'historique, et permettre de le rouvrir. |
| OBJ-11 | Permanente | Le système doit calculer l'évolution d'un objectif à partir de son point de départ, la dernière photo d'un jour précédent qui le contient, sinon sa création, avec la météo saisie à ce moment-là. Si sa météo a changé depuis ce point de départ, l'évolution doit refléter le sens du dernier changement : une amélioration donne ▲ vert même si elle suit une dégradation, par exemple Nuage → Orage puis Orage → Brouillard. Sans changement, l'évolution compare à la météo du point de départ. Cette règle s'applique dans l'onglet comme dans la photo du jour. |
| OBJ-12 | Événementielle | Quand le Scrum Master importe, depuis l'onglet « Objectifs », un « PDF des objectifs » généré sur un autre poste, le système doit lire les données des objectifs intégrées au PDF (libellé, météo, météo de création, échéance, statut atteint, commentaires), afficher un aperçu (nouveau, mise à jour avec le détail des changements, identique), puis, après confirmation, créer ou mettre à jour les objectifs de l'équipe active : rapprochement par identifiant puis par libellé, commentaires locaux d'un même jour conservés. Un PDF sans données importables doit être refusé avec un message explicite. |
| OBJ-13 | Événementielle | Quand une synchronisation porte sur le sprint actif, le système doit importer l'objectif de sprint saisi dans Jira dans les objectifs de l'équipe, chaque ligne devenant un objectif (puces et numéros retirés) avec la fin du sprint pour échéance et Soleil pour météo ; retirer les objectifs importés d'un sprint précédent ; supprimer l'objectif d'une ligne retirée dans Jira s'il n'a pas été modifié dans l'outil, sinon le conserver en le signalant « Retiré dans Jira » ; ne jamais modifier les objectifs créés à la main. |

### 4.7 Photo du jour et synthèse (PHO)

| ID | Type | Exigence |
|---|---|---|
| PHO-01 | Permanente | Le système doit afficher en permanence un bouton « Photo du jour », dans la vue principale comme en mode présentation. |
| PHO-02 | Tant que | Tant que le jour courant est un samedi ou un dimanche, le système doit désactiver le bouton « Photo du jour » et indiquer que les photos se prennent du lundi au vendredi. |
| PHO-03 | Permanente | Le système doit permettre au Scrum Master de saisir, avant la photo, les points clés du daily (décisions, blocages, actions) dans une zone de texte libre. |
| PHO-04 | Événementielle | Quand le Scrum Master clique sur « Photo du jour », le système doit lancer une synchronisation Jira, puis enregistrer une photo non modifiable de l'état de tous les sujets actifs et des points clés du daily. |
| PHO-05 | Événementielle | Quand la photo du jour est enregistrée, le système doit générer une synthèse du jour au format **PDF** (une page A4 paysage) et au format **PNG** (même contenu). |
| PHO-06 | Permanente | Le système doit faire figurer dans la synthèse du jour : le nom du client, le nom du sprint, la date, le nombre de jours restants dans le sprint, le nombre de sujets par météo et la météo moyenne de l'équipe. |
| PHO-07 | Permanente | Le système doit faire figurer dans la synthèse du jour, pour chaque sujet : le titre, la clé Jira, le responsable, la météo, l'objectif du jour, la date cible et les alertes ouvertes. |
| PHO-08 | Permanente | Le système doit faire figurer dans la synthèse du jour une rubrique « Météo de l'équipe » indiquant, sans aucun nom : la météo moyenne de l'équipe (MEP-17), le nombre de membres par météo personnelle, et le nombre de réponses sur le nombre de membres présents. |
| PHO-09 | Permanente | Le système doit faire figurer dans la synthèse du jour une rubrique « Ce qui a changé depuis la dernière photo » (celle du vendredi précédent pour la photo du lundi) listant les météos de sujets dégradées ou améliorées, les dates révisées, les alertes ouvertes et les alertes résolues, ainsi que l'évolution de la météo moyenne de l'équipe (par exemple « 3,2 → 2,6 »). |
| PHO-10 | Permanente | Le système doit faire figurer les points clés du daily dans la synthèse du jour. |
| PHO-11 | Permanente | Le système doit classer les sujets de la synthèse par gravité : Orage, Brouillard, Nuage, puis Soleil ; et, à météo égale, les sujets avec alerte en premier. |
| PHO-12 | Si / alors | Si les sujets ne tiennent pas sur une page, alors le système doit conserver l'en-tête, le résumé météo et les changements sur la première page, et poursuivre la liste des sujets sur les pages suivantes du PDF. |
| PHO-13 | Événementielle | Quand la synthèse est générée, le système doit l'afficher en aperçu et proposer de télécharger le PDF, de télécharger le PNG ou de copier le PNG dans le presse-papiers (pour le coller dans Teams, Slack ou un email). |
| PHO-14 | Si / alors | Si une photo du jour existe déjà pour la date du jour, alors le système doit demander au Scrum Master s'il souhaite la remplacer et, en cas de remplacement, conserver la trace de la photo remplacée. |
| PHO-15 | Si / alors | Si la synchronisation Jira échoue ou dure plus de 10 secondes au moment de la photo, alors le système doit prendre la photo avec les dernières données disponibles et indiquer sur la synthèse la date de dernière synchronisation réussie. |
| PHO-16 | Si / alors | Si aucune photo n'existe encore pour le profil client actif, alors le système doit générer la synthèse sans la rubrique « Ce qui a changé » et indiquer qu'il s'agit de la première photo. |
| PHO-17 | Permanente | Le système ne doit faire figurer dans la synthèse aucune information de connexion Jira (URL d'API, adresse email, jeton). |
| PHO-18 | Permanente | Le système doit générer la synthèse en moins de 10 secondes pour un sprint de 50 sujets. |

### 4.8 Historique par sprint (HIS)

| ID | Type | Exigence |
|---|---|---|
| HIS-01 | Permanente | Le système doit rattacher chaque photo du jour et ses synthèses (PDF et PNG) au sprint Jira actif au moment de la photo. |
| HIS-02 | Permanente | Le système doit conserver l'historique de chaque sprint (photos, synthèses, alertes, révisions de date) jusqu'à sa suppression explicite par le Scrum Master. |
| HIS-03 | Événementielle | Quand un nouveau sprint devient actif dans Jira, le système doit clore l'historique du sprint précédent, le rendre non modifiable et le laisser consultable dans la liste des sprints. |
| HIS-04 | Permanente | Le système doit conserver sur chaque sujet la date cible initiale et le nombre de révisions de date, y compris lorsque le sujet est reporté d'un sprint à l'autre. |
| HIS-05 | Événementielle | Quand le Scrum Master ouvre un sujet, le système doit afficher la frise de sa météo sur tous les jours du lundi au vendredi du sprint en cours, les jours à venir restant vides. |
| HIS-06 | Permanente | Le système doit faire apparaître dans la frise les jours du lundi au vendredi sans photo du jour, sans les combler par une valeur supposée, et ne jamais y faire figurer le samedi ni le dimanche. |
| HIS-07 | Événementielle | Quand le Scrum Master sélectionne un sprint, le système doit afficher la vue d'ensemble de ce sprint : la frise météo de chaque sujet jour par jour, les révisions de date, les alertes et la courbe de la météo moyenne de l'équipe jour par jour, afin de préparer la rétrospective. |
| HIS-08 | Événementielle | Quand le Scrum Master sélectionne une date d'un sprint, le système doit afficher le tableau tel qu'il était dans la photo du jour de cette date et permettre de retélécharger sa synthèse. |
| HIS-09 | Événementielle | Quand le Scrum Master compare deux dates, le système doit mettre en évidence les sujets dont la météo ou la date cible a changé entre ces deux photos. |
| HIS-10 | Événementielle | Quand le Scrum Master exporte la vue d'ensemble d'un sprint ou la frise d'un sujet, le système doit produire un PDF et une image (PNG), sans aucune météo personnelle nominative (MEP-15). |
| HIS-11 | Événementielle | Quand le Scrum Master supprime l'historique d'un sprint, le système doit demander une confirmation explicite et proposer son export (NFR-06) avant la suppression définitive. |
| HIS-12 | Si / alors | Si aucun sprint n'est actif dans Jira au moment de la photo, alors le système doit rattacher la photo à une période « Hors sprint » datée et l'indiquer sur la synthèse. |

### 4.9 Alertes et révision de date (ALR)

| ID | Type | Exigence |
|---|---|---|
| ALR-01 | Permanente | Le système doit permettre au Scrum Master d'enregistrer une alerte sur n'importe quel sujet. |
| ALR-02 | Événementielle | Quand le Scrum Master enregistre une alerte, le système doit exiger un motif et le nom de la personne qui l'a remontée, puis enregistrer l'horodatage. |
| ALR-03 | Tant que | Tant qu'une alerte est ouverte sur un sujet, le système doit afficher un indicateur d'alerte visible sur ce sujet dans la vue principale, en mode présentation et dans la synthèse du jour. |
| ALR-04 | Événementielle | Quand le Scrum Master révise une date cible, le système doit exiger une justification, permettre d'indiquer qui a demandé la révision, et conserver la date précédente dans l'historique du sujet. |
| ALR-05 | Permanente | Le système doit afficher, pour chaque sujet, le nombre de révisions de date et l'écart entre la date cible initiale et la date cible actuelle. |
| ALR-06 | Événementielle | Quand le Scrum Master résout une alerte, le système doit enregistrer la résolution et un commentaire, puis retirer l'indicateur d'alerte. |

### 4.10 Visibilité et affichage (VIS)

| ID | Type | Exigence |
|---|---|---|
| VIS-01 | Permanente | Le système doit afficher sur une seule vue tous les sujets du sprint en cours avec leur titre, objectif du jour, date cible, responsable, météo et alertes ouvertes. |
| VIS-02 | Permanente | Le système doit permettre de trier et filtrer les sujets par météo, responsable, date cible et présence d'alerte. |
| VIS-02b | Permanente | Le système doit permettre de filtrer le tableau par type de ticket (user stories ou bugs) et de le classer par type, user stories puis bugs ou bugs puis user stories, chaque groupe étant trié du ticket le plus récent au plus ancien ; ces choix sont mémorisés sur le poste. |
| VIS-02c | Permanente | Le système doit afficher l'identifiant de chaque ticket Jira sur une pastille colorée selon son type, dans le tableau, la fiche du sujet, la synthèse du jour et la vue d'ensemble : user story en vert, bug en rouge, enabler en orange, tâche en bleu, sous-tâche en blanc (bordée de gris). |
| VIS-02d | Permanente | Le système doit afficher par défaut les sujets du tableau et les lignes de la vue d'ensemble de l'historique dans l'ordre de priorité du board Jira (Rank), les sujets créés à la main venant ensuite ; les tris par météo et par type restent disponibles. |
| VIS-03 | Permanente | Le système doit afficher un résumé du sprint indiquant le nombre de sujets par météo. |
| VIS-03b | Permanente | Le système doit ouvrir sur un écran « Accueil », premier onglet, qui commence par un bandeau : salutation avec le nom du compte Jira du profil actif (« Bonsoir » à partir de 18 h), date du jour, numéro de semaine et, si le sprint affiché est en cours, « jour N sur M » en jours ouvrés. |
| VIS-03c | Permanente | Le système doit afficher dans ce bandeau une liste « À faire » réunissant des tâches saisies à la main (texte, échéance aujourd'hui / cette semaine / date / sans date, ticket Jira facultatif) et des rappels automatiques, recalculés à chaque affichage : photo du jour non prise, membres sans météo personnelle, tickets qui n'avancent plus, epics en retard prévisible, alertes ouvertes, fin du sprint (dernier jour ouvré et veille). |
| VIS-03d | Événementielle | Quand le Scrum Master clique sur « C'est fait » ou « Plus tard » sur un rappel, le système doit le marquer fait pour aujourd'hui, ou le masquer jusqu'au lendemain ; une tâche à échéance dépassée reste affichée « En retard », avec « Demain » et « Semaine prochaine », sans report ni effacement automatiques. |
| VIS-03e | Permanente | Le système doit conserver les tâches faites 7 jours dans « N tâches faites », les purger après 30 jours, et ne jamais envoyer la liste « À faire » à Jira ni à l'équipe. |
| VIS-03f | Permanente | Le système doit afficher sous le bandeau trois cartes de synthèse, chacune renvoyant vers l'onglet qui détaille : la tendance de la météo moyenne de l'équipe sur les 5 derniers jours (Historique) ; les prochaines échéances, en une seule liste (fin du sprint, objectifs non atteints, sujets dont la date cible précède la fin du sprint, expiration du jeton Jira), les échéances dépassées en tête ; ce qui a changé depuis la dernière photo ou, à défaut, la veille ouvrée : sujets en baisse et tickets ayant changé de statut (Tableau). |
| VIS-03g | Permanente | Le système ne doit pas répéter sur l'Accueil le contenu détaillé des autres onglets (liste des sujets, burndown, synthèse, objectifs, tour de table). |
| VIS-03h | Permanente | Le système doit masquer l'Accueil en mode présentation, qui s'ouvre sur le Tableau. |
| VIS-04 | Lorsque | Lorsque le mode présentation est activé, le système doit afficher le tableau en plein écran, lisible lors d'un partage d'écran, et masquer tous les éléments de configuration (profils client, identifiants, paramètres). |
| VIS-05 | Tant que | Tant que le mode présentation est activé, le système doit permettre au Scrum Master de modifier la météo, l'objectif du jour, les dates et les alertes, et de prendre la photo du jour, sans quitter ce mode. |

### 4.11 Profils client (CLI)

| ID | Type | Exigence |
|---|---|---|
| CLI-01 | Permanente | Le système doit permettre au Scrum Master de gérer plusieurs profils client, chacun contenant un nom de client, l'URL de l'instance Jira, l'adresse email du compte Atlassian, le jeton d'API Jira et une ou plusieurs équipes. |
| CLI-02 | Événementielle | Quand le Scrum Master crée un profil client, le système doit lui demander uniquement le nom du client, l'URL de l'instance, l'adresse email et le jeton d'API, tester la connexion, puis lui proposer de choisir l'équipe à suivre (EQS-01). |
| CLI-03 | Événementielle | Quand le Scrum Master sélectionne un autre profil client, le système doit basculer en une seule action sur les sujets, l'historique et la connexion Jira de ce client, sans ressaisie d'identifiants. |
| CLI-04 | Permanente | Le système doit isoler les données de chaque profil client : aucun sujet, membre, météo personnelle, photo, alerte ni identifiant d'un client ne doit apparaître dans la vue, le mode présentation ou les synthèses d'un autre client. |
| CLI-05 | Tant que | Tant qu'un profil client est actif, le système doit afficher en permanence le nom du client dans l'interface. |
| CLI-06 | Événementielle | Quand le Scrum Master modifie l'adresse email ou le jeton d'API d'un profil, le système doit tester la nouvelle connexion, remplacer les anciens identifiants uniquement en cas de succès, et conserver l'intégralité de l'historique du client. |
| CLI-07 | Permanente | Le système ne doit jamais réafficher un jeton d'API enregistré ; il doit l'afficher masqué, avec seulement ses 4 derniers caractères. |
| CLI-08 | Événementielle | Quand le Scrum Master archive un profil client (fin de mission), le système doit supprimer définitivement le jeton d'API, arrêter la synchronisation, et conserver l'historique de tous les sprints en lecture seule. |
| CLI-09 | Événementielle | Quand le Scrum Master supprime un profil client, le système doit demander une confirmation explicite, proposer l'export de l'historique (NFR-06), puis supprimer définitivement le jeton et toutes les données du client. |
| CLI-10 | Si / alors | Si l'échec de connexion Jira ne concerne qu'un profil client, alors le système doit continuer de fonctionner normalement pour les autres profils. |

### 4.12 Équipes et sprints (EQS)

| ID | Type | Exigence |
|---|---|---|
| EQS-01 | Événementielle | Quand la connexion au Jira d'un client est établie, le système doit proposer la liste des boards Scrum accessibles, filtrable par nom, afin que le Scrum Master choisisse l'équipe à suivre. |
| EQS-02 | Permanente | Le système doit permettre de suivre plusieurs équipes par profil client, chacune avec ses propres sujets, membres, météos personnelles, photos et historique. |
| EQS-03 | Permanente | Le système doit afficher en permanence dans l'en-tête un sélecteur d'équipe et un sélecteur de sprint, utilisables en un clic. |
| EQS-04 | Événementielle | Quand le Scrum Master ouvre le sélecteur de sprint, le système doit proposer l'option « Sprint actif (automatique) », puis les sprints en cours, les sprints à venir et les 10 derniers sprints terminés du board, avec leurs dates. |
| EQS-05 | Tant que | Tant que l'option « Sprint actif (automatique) » est choisie, le système doit afficher le sprint actif du board et basculer automatiquement sur le nouveau sprint actif lorsqu'il démarre dans Jira. |
| EQS-06 | Événementielle | Quand le Scrum Master choisit une autre équipe ou un autre sprint, le système doit synchroniser immédiatement les données Jira correspondantes et n'afficher que les sujets de ce sprint. |
| EQS-07 | Permanente | Le système doit mémoriser, pour chaque équipe, le sprint choisi, et le rétablir au lancement suivant. |
| EQS-08 | Tant que | Tant que l'outil est en cours d'exécution, le système doit synchroniser automatiquement l'équipe affichée à l'intervalle configuré par le Scrum Master (par défaut toutes les 15 minutes ; désactivable). |
| EQS-09 | Tant que | Tant que l'outil est ouvert dans le navigateur, le système doit rafraîchir l'affichage chaque minute, sauf pendant une saisie ou lorsqu'une fenêtre de dialogue est ouverte. |
| EQS-10 | Événementielle | Quand le Scrum Master retire une équipe, le système doit demander une confirmation explicite, puis supprimer définitivement ses sujets, membres et historique. |
| EQS-11 | Permanente | Le système doit n'afficher par défaut, sur le tableau et dans la photo du jour, que les tickets Jira de type user story (« Story », « Récit » ou équivalent) et bug (« Bug », « Bogue », « Anomalie » ou équivalent), les sujets créés manuellement restant toujours affichés. |
| EQS-12 | Événementielle | Quand le Scrum Master modifie les types de tickets affichés pour une équipe, le système doit lister les types présents dans le sprint avec leur nombre, appliquer immédiatement la sélection et la mémoriser pour cette équipe. |
| EQS-13 | Si / alors | Si aucun ticket du sprint n'est d'un type affiché, alors le système doit l'indiquer en listant les types présents et proposer de modifier la sélection. |

### 4.13 Intégration Jira (JIR)

| ID | Type | Exigence |
|---|---|---|
| JIR-01 | Permanente | Le système doit se connecter à l'API REST de l'instance Jira du profil client actif en authentification HTTP Basic sur HTTPS, avec l'adresse email et le jeton d'API Jira enregistrés dans ce profil. |
| JIR-02 | Événementielle | Quand une synchronisation est déclenchée, le système doit récupérer le sprint affiché de l'équipe active (nom, état, dates de début et de fin) ainsi que la liste de ses tickets (clé, résumé, type, statut, assigné, date d'échéance, lien). |
| JIR-03 | Événementielle | Quand un ticket du sprint actif n'est lié à aucun sujet, le système doit créer un sujet correspondant, pré-rempli avec le résumé, l'assigné (comme responsable) et la date d'échéance du ticket. |
| JIR-04 | Événementielle | Quand un ticket Jira déjà lié à un sujet est modifié dans Jira, le système doit mettre à jour les champs issus de Jira sans écraser l'objectif, l'objectif du jour, la météo, les alertes ni les commentaires saisis dans l'outil. |
| JIR-05 | Permanente | Le système doit afficher sur chaque sujet importé la clé du ticket Jira sous forme de lien vers le ticket. |
| JIR-06 | Événementielle | Quand un ticket est retiré du sprint actif dans Jira, le système doit marquer le sujet correspondant comme « Hors sprint » sans le supprimer, le masquer par défaut du tableau en indiquant leur nombre et permettre de les réafficher temporairement. |
| JIR-07 | Événementielle | Quand un nouveau sprint devient actif dans Jira, le système doit importer ses tickets et rattacher les sujets non terminés reportés depuis le sprint précédent en conservant leur historique. |
| JIR-08 | Événementielle | Quand le Scrum Master ouvre l'outil, change de profil client, d'équipe ou de sprint, ou prend la photo du jour, le système doit synchroniser les données Jira de l'équipe active. |
| JIR-09 | Événementielle | Quand le Scrum Master clique sur « Synchroniser maintenant », le système doit lancer immédiatement une synchronisation Jira. |
| JIR-10 | Si / alors | Si l'API Jira est injoignable ou renvoie une erreur, alors le système doit continuer d'afficher les dernières données synchronisées accompagnées de la date de dernière synchronisation réussie et d'un avertissement. |
| JIR-11 | Si / alors | Si les identifiants Jira sont invalides ou expirés, alors le système doit suspendre la synchronisation du profil concerné et afficher un avertissement au Scrum Master. |
| JIR-12 | Si / alors | Si l'API Jira renvoie une limitation de débit (HTTP 429), alors le système doit attendre le délai indiqué avant de réessayer. |
| JIR-13 | Lorsque | Lorsque l'écriture vers Jira est activée, le système doit publier la météo et les alertes d'un sujet en commentaire sur le ticket Jira lié. |
| JIR-14 | Si / alors | Si l'instance Jira refuse la connexion en raison d'une politique de l'organisation (adresse IP non autorisée, jeton d'API désactivé), alors le système doit afficher au Scrum Master la cause du refus et l'action à demander à l'administrateur Atlassian. |
| JIR-15 | Permanente | Le système doit n'accéder à Jira qu'en lecture seule tant que l'écriture vers Jira (JIR-13) n'est pas activée. |
| JIR-16 | Permanente | Le système doit indiquer au Scrum Master que les données visibles dans l'outil sont limitées aux tickets que son compte a le droit de voir dans Jira. |
| JIR-17 | Événementielle | Quand le Scrum Master enregistre un nouveau jeton d'API, le système doit tester la connexion au board configuré et afficher le résultat avant d'activer la synchronisation. |
| JIR-18 | Événementielle | Quand un jeton d'API Jira arrive à 14 jours de sa date d'expiration, le système doit prévenir le Scrum Master afin qu'il le renouvelle. |
| JIR-19 | Tant que | Tant qu'un ticket du sprint porte le drapeau « signalé » dans Jira, le système doit l'indiquer sur le sujet dans le tableau. |
| JIR-20 | Tant que | Tant qu'un ticket dans un statut de la catégorie « En cours » n'a pas changé de statut depuis un nombre de jours ouvrés réglable par le Scrum Master (3 par défaut), le système doit l'indiquer sur le sujet et proposer au Scrum Master de créer une alerte, sans modifier la météo du sujet. Les tickets signalés sans alerte ouverte sont proposés de la même façon ; une suggestion peut être ignorée pour la journée. |
| JIR-21 | Permanente | Le système doit indiquer sur chaque sujet du tableau son changement de statut Jira depuis la dernière photo d'un jour précédent (à défaut, depuis le début du jour ouvré précédent) sous la forme « statut quitté → statut actuel », et faire figurer dans la rubrique « Ce qui a changé » de la synthèse les tickets terminés, ceux qui ont changé de statut et ceux arrivés dans le sprint depuis la photo précédente. |
| JIR-22 | Si / alors | Si la fin estimée d'une epic du sprint dépasse sa date d'échéance Jira, ou si cette échéance est passée alors que l'epic n'est pas terminée, alors le système doit le signaler sur la ligne de l'epic au tableau, dans le bandeau « À évoquer au daily » (signalement qui peut être ignoré pour la journée), dans la synthèse du jour et dans la rétrospective. |
| JIR-23 | Permanente | Le système doit afficher l'évolution du périmètre de chaque epic (nombre d'US, bugs et enablers) depuis la première photo du sprint : au survol de sa barre d'avancement et dans la rétrospective. |

### 4.14 Suivi entre les sprints : actions de rétrospective et impediments (SUI)

| ID | Type | Exigence |
|---|---|---|
| SUI-01 | Événementielle | Quand le Scrum Master ajoute une action dans la rétrospective d'un sprint, le système doit l'enregistrer avec son libellé (obligatoire), un responsable, une échéance facultative et le sprint d'origine. |
| SUI-02 | Tant que | Tant qu'une action n'est ni faite ni abandonnée, le système doit la conserver ouverte d'un sprint à l'autre et la signaler en retard une fois son échéance dépassée. |
| SUI-03 | Événementielle | Quand le Scrum Master ouvre la rétrospective d'un sprint, le système doit afficher en tête une carte unique « Actions de rétrospective » regroupant les actions en cours (décidées à la rétrospective de ce sprint ou aux précédentes, les plus urgentes d'abord ; jamais celles décidées aux rétrospectives suivantes), le formulaire d'ajout d'une action, puis les actions réalisées ou abandonnées, avec un bilan chiffré. |
| SUI-04 | Événementielle | Quand le Scrum Master marque une action comme faite ou abandonnée, le système doit enregistrer la date de clôture ; quand il la rouvre, le système doit effacer cette date. |
| SUI-05 | Permanente | Le système doit rappeler dans le bandeau « À faire » les actions de rétrospective ouvertes, afficher leur échéance parmi les prochaines échéances de l'Accueil, et indiquer, dans le rappel « Préparer la rétrospective », combien d'actions précédentes sont à relire. |
| SUI-06 | Événementielle | Quand le Scrum Master enregistre un impediment, le système doit exiger un libellé et enregistrer un responsable, un ticket Jira facultatif (de la forme PAY-12) et une date d'ouverture (aujourd'hui par défaut, jamais dans le futur). |
| SUI-07 | Tant que | Tant qu'un impediment n'est pas levé, le système doit afficher son âge en jours ouvrés et le signaler dès 3 jours ouvrés ; à sa levée, l'âge est figé et le Scrum Master peut noter comment il a été levé. |
| SUI-08 | Permanente | Le système doit présenter les impediments dans un sous-onglet « Impediments » du Daily (visible en mode présentation, avec le nombre d'impediments ouverts), dans une carte de l'Accueil, dans le bandeau « À faire » et dans la rétrospective du sprint. |
| SUI-09 | Permanente | Le système doit exclure du PDF de la rétrospective les formulaires et boutons de saisie des actions, et inclure les actions et impediments dans la sauvegarde JSON de l'équipe. |
| SUI-10 | Événementielle | Quand le Scrum Master ouvre l'onglet Rétrospective, le système doit lui permettre de choisir n'importe quel sprint de l'équipe (sprints avec photos et sprints Jira passés ou en cours), et, pour un sprint sans photo, afficher les tickets terminés et non terminés, les points, la vélocité, l'objectif du sprint, les actions et les impediments, en indiquant que la météo n'est pas disponible. Un ticket terminé après la date de fin du sprint est compté non terminé pour ce sprint. |
| SUI-11 | Tant que | Tant qu'au moins un impediment ou une action de rétrospective est ouvert, le système doit l'afficher dans une carte du tableau du Daily (impediments les plus anciens d'abord, actions par échéance), visible en mode présentation, et permettre de lever l'impediment ou de marquer l'action comme faite depuis cette carte ; sans élément ouvert, la carte n'est pas affichée. |

### 4.15 Synchronisation entre postes (SYN)

| ID | Type | Exigence |
|---|---|---|
| SYN-01 | Événementielle | Quand le Scrum Master active la synchronisation entre postes en indiquant un dossier (typiquement un dossier OneDrive), le système doit refuser un dossier relatif, situé dans le dossier de Halo ou de ses données, ou inexistant hors d'OneDrive, créer le dossier s'il est sous OneDrive, et proposer le dossier OneDrive détecté. |
| SYN-02 | Permanente | Le système doit recopier ses données dans un fichier unique du dossier choisi, quelques secondes après chaque enregistrement, par écriture atomique et conditionnelle (refusée si un autre poste a écrit entre-temps), et vérifier toutes les 30 secondes si un autre poste a écrit. |
| SYN-03 | Permanente | Le système doit garder propres à chaque poste, et ne jamais les écrire dans le dossier partagé ni les écraser lors d'une reprise : le jeton Jira, le mot de passe, le profil et l'équipe affichés, le sprint affiché et tout ce qui est lu dans Jira (statuts, points, vélocités, avancement des epics). |
| SYN-04 | Si / alors | Si un autre poste a écrit une version plus récente et que ce poste n'a rien modifié depuis la dernière synchronisation, alors le système doit reprendre cette version automatiquement. |
| SYN-05 | Si / alors | Si les deux postes ont modifié leurs données, alors le système doit fusionner automatiquement les modifications qui portent sur des éléments différents (élément par élément, historiques réunis) et envoyer le résultat. |
| SYN-06 | Si / alors | Si les deux postes ont modifié le même champ, ou si un élément supprimé sur l'un a été modifié sur l'autre, alors le système doit afficher les différences (par catégorie), signaler le conflit par une pastille dans l'en-tête et demander au Scrum Master de choisir la version à garder, sans rien écraser avant son choix. |
| SYN-07 | Événementielle | Quand le Scrum Master résout un conflit, le système doit copier la version écartée dans un dossier « conflits » du dossier synchronisé, et permettre de la reprendre ensuite depuis les Paramètres (la version courante étant d'abord sauvegardée). |
| SYN-08 | Permanente | Le système doit produire les mêmes identifiants pour un même ticket Jira ou un même objectif de sprint importés sur deux postes, et ignorer pour la comparaison les horodatages de création et d'historique que chaque poste produit en important la même chose de Jira, afin d'éviter doublons et faux conflits. |
| SYN-09 | Événementielle | Quand un poste vide démarre, le système doit proposer de reprendre les données du dossier synchronisé ; les profils repris n'ont pas de jeton sur ce poste, et le système doit l'indiquer et demander de le saisir. |
| SYN-10 | Événementielle | Quand des données sont reprises d'un autre poste, le système doit relire Jira sans attendre la prochaine échéance, et, avant chaque synchronisation Jira, reprendre d'abord ce qu'un autre poste a déjà enregistré. |
| SYN-11 | Si / alors | Si le dossier est introuvable (OneDrive non démarré) ou si le fichier est illisible, alors le système doit l'indiquer sans perdre de données ; un fichier illisible est mis de côté avant d'être remplacé. |

### 4.16 Animation de rétrospective (ANI)

| ID | Type | Exigence |
|---|---|---|
| ANI-01 | Permanente | Le système doit proposer, dans l'onglet Rétrospective, une carte « Animer la rétrospective » listant les séances préparées pour le sprint affiché (nom, déroulé d'origine, nombre d'étapes, durée prévue, nombre de post-its) et permettant d'en créer, d'en animer, d'en modifier le déroulé et d'en supprimer. |
| ANI-02 | Événementielle | Quand le Scrum Master crée une séance, le système doit lui faire choisir un déroulé parmi les formats prédéfinis (Start / Stop / Continue, Mad / Sad / Glad, 4L, Voilier, Météo) et ses propres déroulés, puis copier les étapes dans la séance : modifier la séance ne change pas le modèle, et inversement. |
| ANI-03 | Permanente | Le système doit représenter un déroulé comme une suite d'au plus 30 étapes minutées (0 à 180 minutes) de quatre types : texte (consigne, icebreaker), données du sprint (objectif, chiffres, courbe météo, sujets en brouillard ou orage, tickets non terminés, impediments, actions des rétros précédentes), collecte de post-its (1 à 6 colonnes, vote par points facultatif) et décision des actions. |
| ANI-04 | Événementielle | Quand le Scrum Master modifie un déroulé, le système doit lui permettre d'ajouter, de réordonner et de supprimer des étapes, de régler titre, durée, consigne, diapo ou colonnes, et d'enregistrer le résultat comme déroulé réutilisable de l'équipe. Le Scrum Master peut aussi personnaliser une copie d'un format prédéfini, modifier ou supprimer ses déroulés ; les séances déjà créées ne changent pas. |
| ANI-05 | Événementielle | Quand le Scrum Master anime une séance, le système doit l'afficher en plein écran, une étape par diapo, avec navigation aux flèches du clavier ou aux boutons, repères d'avancement et minuteur de l'étape (démarrer, pause, remise à zéro, plus une minute ; le dépassement est affiché en rouge). |
| ANI-06 | Événementielle | Quand le Scrum Master saisit un post-it dans une colonne, le système doit l'enregistrer immédiatement avec un auteur facultatif ; il doit permettre de le déplacer d'une colonne, de le supprimer, et, si le vote est activé, d'ajouter ou retirer des votes (jamais sous zéro) et de trier les post-its par votes. |
| ANI-07 | Événementielle | Quand le Scrum Master anime l'étape de décision, le système doit présenter les idées de l'atelier, les plus votées d'abord, et lui permettre d'en faire des actions de rétrospective (libellé, responsable, échéance) rattachées au sprint, en gardant le lien entre le post-it et l'action. |
| ANI-08 | Permanente | Le système doit inclure dans le PDF de la rétrospective les résultats des ateliers du sprint (post-its par colonne, les plus votés d'abord), sans les commandes d'animation, et enregistrer déroulés et séances par équipe, dans l'export JSON et la synchronisation entre postes. |
| ANI-09 | Permanente | Le système doit afficher les post-its sous forme de papillons colorés (une couleur par colonne, légèrement penchés), proposer cinq décors d'animation par séance (Sobre, Océan, Espace, Cinéma, Jungle ; chaque format prédéfini propose le sien), un pictogramme par étape et des transitions entre les étapes, désactivées quand l'utilisateur limite les animations. |
| ANI-10 | Événementielle | Quand le Scrum Master importe une image de fond pour un déroulé ou une séance, le système doit la réduire (1280 px au plus) et la recompresser avant de l'enregistrer, et refuser tout fichier qui n'est pas une image PNG, JPEG ou WebP ou qui reste trop lourd. |
| ANI-11 | Tant que | Tant que le minuteur d'une étape est affiché, le système doit représenter le temps restant par un anneau qui se vide (orange sous 25 %, rouge au dépassement) et, sauf si le Scrum Master l'a coupé, émettre un son discret à la fin du temps. |
| ANI-12 | Événementielle | Quand le Scrum Master clôt un vote, le système doit trier les post-its par votes, mettre en valeur le ou les plus votés d'un trophée, bloquer les votes et lancer des confettis ; il lance aussi des confettis à la création d'une action, à l'arrivée sur la dernière étape et à la demande. |
| ANI-13 | Événementielle | Quand le Scrum Master anime une étape de tirage au sort, le système doit tirer au hasard une question de icebreaker ou un membre actif de l'équipe, sans répétition tant que la liste n'est pas épuisée, avec une courte animation de tirage. |
| ANI-14 | Événementielle | Quand le Scrum Master ajoute une réaction (🔥 👏 😂 💡 ❤️) sur un post-it, le système doit l'enregistrer et en afficher le nombre ; cliquer sur une réaction existante en retire une. |
| ANI-15 | Événementielle | Quand le Scrum Master modifie les colonnes d'une étape de collecte, le système doit lui permettre de choisir pour chacune sa couleur (huit couleurs, ou automatique), son émoji et son titre, d'en ajouter (six au plus) et d'en supprimer, sans perdre les post-its des colonnes conservées. |
| ANI-16 | Permanente | Le système doit proposer un type d'étape « Tableau libre » : un décor illustré (La route du sprint, Voilier sur la mer, La montagne, ou une image personnelle) sur lequel le Scrum Master pose des post-its, choisit leur catégorie (la couleur) et les place librement en les glissant ; la position (en pourcentage du décor) est enregistrée au relâchement. Les votes, réactions et conversions en actions fonctionnent comme dans une collecte classique. Les formats « La route du sprint » et « L'ascension » l'utilisent. |
| ANI-17 | Permanente | Le système doit permettre de composer, pour un sprint, des supports de rétrospective de 1 à 30 pages 16/9 faites de blocs placés librement (au plus 40 par page) : texte, image, émoji, forme, widget de données du sprint (objectif, chiffres, météo, burndown, sujets en brouillard ou orage, tickets non terminés, impediments, actions précédentes ou décidées) et post-its d'un atelier. Chaque page a un décor (blanc ou l'un des quatre décors thématiques) ou une image de fond. |
| ANI-18 | Événementielle | Quand le Scrum Master sélectionne un bloc, le système doit lui permettre de le déplacer, de le redimensionner, de régler ses propriétés (texte, taille, couleurs, zoom d'un widget…), de le dupliquer, de le passer au premier plan ou à l'arrière-plan et de le supprimer ; les flèches déplacent le bloc d'un pixel (dix avec Maj). |
| ANI-19 | Événementielle | Quand le Scrum Master modifie une page, le système doit l'enregistrer seul peu après la dernière modification, et lui permettre d'ajouter, dupliquer, réordonner et supprimer des pages (la dernière page ne peut pas être supprimée). Un support peut être créé vide ou prérempli d'un bilan de sprint (couverture, chiffres, objectif, météo, sujets compliqués, impediments, actions, et une page par collecte du dernier atelier). |
| ANI-20 | Événementielle | Quand le Scrum Master exporte un support, le système doit produire un PDF de toutes les pages (format paysage 960 × 540) ou un PNG de la page affichée, avec une palette claire fixe, identique quel que soit le thème de l'outil. Les images importées sont réduites avant l'enregistrement (400 000 caractères au plus par image, 900 000 par page). |

### 4.17 Sauvegardes automatiques (SAU)

| ID | Type | Exigence |
|---|---|---|
| SAU-01 | Événementielle | Quand Halo démarre, le système doit copier le fichier de données dans le dossier `sauvegardes` du dossier de données, sauf s'il est identique à la dernière sauvegarde ou illisible. |
| SAU-02 | Événementielle | Quand les données sont enregistrées et que la dernière sauvegarde date de plus de 30 minutes, le système doit en créer une nouvelle. |
| SAU-03 | Permanente | Le système doit conserver les 10 sauvegardes les plus récentes ainsi que la plus récente de chacun des 14 derniers jours, et supprimer les autres. |
| SAU-04 | Événementielle | Quand le Scrum Master demande « Sauvegarder maintenant » (Paramètres → Sauvegardes), le système doit créer une sauvegarde immédiate, quelle que soit la date de la précédente. |
| SAU-05 | Événementielle | Quand le Scrum Master restaure une sauvegarde, le système doit d'abord copier les données actuelles sous la mention « avant restauration », puis les remplacer par la sauvegarde choisie en conservant le mot de passe actuel. |
| SAU-06 | Si / alors | Si le fichier de données est illisible au démarrage, alors le système doit le conserver sous le nom `donnees.corrompu-…json` et reprendre la dernière sauvegarde valide ; s'il n'en existe aucune, il doit s'arrêter avec un message qui l'explique, sans rien écraser. |
| SAU-07 | Permanente | Le système doit refuser de restaurer ou de lire une sauvegarde dont le nom ne correspond pas au format des sauvegardes ou dont le contenu est illisible. |

### 4.18 Tendances sur plusieurs sprints (TEN)

| ID | Type | Exigence |
|---|---|---|
| TEN-01 | Événementielle | Quand le Scrum Master ouvre Historique → Tendances, le système doit afficher, pour les 4, 6, 10 ou 20 derniers sprints ayant au moins une photo du jour (10 par défaut), une ligne par sprint du plus ancien au plus récent. |
| TEN-02 | Permanente | Le système doit présenter pour chaque sprint : la météo moyenne de l'équipe, la part de sujets terminés (sous-tâches exclues), la vélocité en story points, la part de sujets non terminés en brouillard ou en orage, les impediments en cours à la dernière photo et le ROTI moyen des rétrospectives animées du sprint. |
| TEN-03 | Si / alors | Si une mesure n'existe pas pour un sprint (aucune météo personnelle, vélocité inconnue, aucun vote ROTI), alors le système doit l'afficher comme absente et interrompre la courbe, sans l'estimer. |
| TEN-04 | Permanente | Le système doit indiquer, pour chaque mesure, l'évolution entre les deux derniers sprints où elle existe, par une flèche et un mot (« en progrès », « à surveiller », « stable »), jamais par la seule couleur. |
| TEN-05 | Permanente | Le système doit ignorer les photos remplacées et ne faire apparaître aucune météo personnelle nominative dans les tendances. |
| TEN-07 | Si / alors | Si un graphique a moins de 3 mesures, ou aucune paire de sprints consécutifs mesurés, alors le système doit le masquer, indiquer sous la table des valeurs quels graphiques sont masqués et combien de mesures ils ont, et garder les chiffres dans les tuiles et la table ; si aucun graphique n'est lisible, il doit l'expliquer en une phrase. |
| TEN-06 | Événementielle | Quand le Scrum Master demande l'export, le système doit produire la page des tendances (graphiques et table des valeurs) en PDF ou en PNG, sur fond clair quel que soit le thème. |

## 5. Exigences non fonctionnelles (NFR)

| ID | Type | Exigence |
|---|---|---|
| NFR-01 | Permanente | Le système doit stocker les jetons d'API Jira chiffrés avec une clé protégée par le compte Windows du Scrum Master, et ne jamais les afficher dans l'interface, le mode présentation, les synthèses ni les journaux. |
| NFR-02 | Permanente | Le système doit afficher la vue principale en moins de 2 secondes pour un sprint de 50 sujets. |
| NFR-03 | Permanente | Le système doit être utilisable sur ordinateur et rester lisible en partage d'écran. |
| NFR-04 | Permanente | Le système doit respecter le niveau AA des WCAG 2.2 (contrastes, navigation au clavier, textes alternatifs des icônes météo), y compris dans le PDF de synthèse. |
| NFR-05 | Permanente | Le système doit afficher l'interface et les synthèses en français. |
| NFR-06 | Permanente | Le système doit permettre l'export de l'historique d'un sprint (photos du jour, météos personnelles, alertes et révisions de date) aux formats CSV et JSON, à l'usage exclusif du Scrum Master (sauvegarde) ; cet export est le seul à contenir les météos personnelles nominatives. |
| NFR-07 | Permanente | Le système doit permettre de créer un nouveau profil client et de lancer sa première synchronisation en moins de 5 minutes. |
| NFR-08 | Permanente | Le système doit produire des synthèses lisibles en couleur comme en impression noir et blanc (icône et libellé de météo toujours présents). |

## 6. Hypothèses

1. **Un seul compte, saisie individuelle au daily** : le Scrum Master est la seule personne à se connecter et à administrer l'outil. Les membres n'ont pas de compte : pendant le daily, chacun choisit son nom dans le tour de table, sur le poste du Scrum Master, et saisit sa météo personnelle. Le choix du nom n'est pas protégé par un mot de passe : la saisie se fait sous les yeux du Scrum Master, et le formulaire ne donne accès qu'à sa propre météo (MEP-07). Les membres à distance donnent leur météo à l'oral et le Scrum Master la saisit pour eux (MEP-10).
2. **Photo manuelle, du lundi au vendredi** : il n'y a pas de photo automatique. La photo est prise uniquement quand le Scrum Master clique sur « Photo du jour », normalement à la fin du daily, et uniquement du lundi au vendredi. Un jour ouvré sans daily n'a pas de photo.
3. **Historique par sprint** : chaque photo est rattachée au sprint Jira actif. Les sprints terminés restent consultables (vue d'ensemble pour la rétrospective) jusqu'à ce que le Scrum Master les supprime. Le volume reste faible (une photo par jour ouvré), ce qui permet de tout conserver.
4. **Exécution locale, sans installation** : l'outil tourne sur le poste Windows du Scrum Master et s'affiche dans son navigateur. Un serveur local est indispensable : le navigateur seul ne peut pas appeler l'API Jira Cloud directement (blocage CORS), et le jeton d'API ne doit pas être exposé dans une page web. Ce serveur est écrit en JavaScript et exécuté par le `node.exe` officiel fourni dans le dossier : aucun programme non signé n'est lancé, ce qui évite le blocage par Smart App Control constaté avec un exécutable non signé.
5. **Formats de synthèse** : PDF pour l'archivage, l'impression et l'envoi par email ; PNG pour le coller directement dans une conversation Teams ou Slack. Le format Word (.doc / .docx) n'est pas retenu : son rendu varie selon le logiciel qui l'ouvre et il reste modifiable, alors que la synthèse doit être une photo figée.
6. Les clients utilisent **Jira en offre Enterprise, accessible par navigateur** (Atlassian Cloud Enterprise, URL de type `https://<entreprise>.atlassian.net`), avec un board Scrum. L'outil utilise l'API Agile `/rest/agile/1.0/board/{id}/sprint?state=active` et `/rest/agile/1.0/sprint/{id}/issue`, disponible à l'identique sur Jira Data Center si une instance s'avérait auto-hébergée.
7. L'authentification Jira se fait par **adresse email + jeton d'API Jira personnel** du Scrum Master (confirmé autorisé). Le Scrum Master intervient chez plusieurs clients successivement : chaque client a son propre couple email / jeton, stocké dans un profil client (CLI-01). Conséquences :
   - l'outil voit exactement ce que le Scrum Master voit dans Jira (JIR-16) ;
   - les jetons d'API Atlassian ont une **date d'expiration** (au plus un an) et doivent être renouvelés (JIR-18).
8. Un sujet correspond à un ticket Jira (story ou epic), mais des sujets peuvent aussi être créés manuellement sans ticket.
9. La météo et l'objectif du jour des sujets sont saisis par le Scrum Master à partir de ce que dit l'équipe pendant le daily ; la météo personnelle est saisie par chaque membre. Aucune n'est calculée à partir de Jira.

## 7. Questions ouvertes

1. **Granularité des sujets** : faut-il importer tous les tickets du sprint, ou seulement certains types (epics, stories) ou certains libellés ?
2. **Écriture vers Jira** (JIR-13) : souhaitée dès la première version ou plus tard ?
3. **Liste d'adresses IP autorisées** : l'organisation Atlassian d'un client limite-t-elle l'accès à certaines adresses IP ? L'outil se connectant depuis le poste du Scrum Master, il fonctionnera là où le navigateur du Scrum Master accède déjà à Jira (réseau ou VPN du client).
4. **Postes verrouillés** : les postes fournis par les clients autorisent-ils l'exécution de `node.exe` depuis un dossier utilisateur et celle des fichiers .bat ? Une stratégie AppLocker ou de contrôle d'application d'entreprise peut l'interdire ; dans ce cas, utiliser l'outil depuis un poste personnel du Scrum Master.
5. **Système d'exploitation** : Windows uniquement, ou faut-il aussi une version macOS ?
