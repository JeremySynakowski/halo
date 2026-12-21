# Glossaire de Halo

Vocabulaire du domaine, en français : une entrée par terme, avec les synonymes à éviter. Les termes viennent de l'interface et de la documentation existantes (`README.md`, `docs/LISEZMOI.txt`). Si un terme manque, l'ajouter ici avant de l'utiliser dans une spec ou un ticket.

## Acteurs et organisation

- **Scrum Master** : l'utilisateur de Halo, qui pilote le daily et la rétrospective. Le Scrum Master pilote, les décisions restent à l'équipe. _À éviter : « admin », « animateur » (sauf pour l'animation d'une séance)._
- **Client** : l'organisation pour laquelle le Scrum Master travaille, avec sa connexion Jira. Créé dans un **profil client**. _À éviter : « compte »._
- **Profil client** : les réglages d'un client (adresse Jira, jeton d'API, tableau, équipes), créés au premier lancement ou dans Paramètres.
- **Équipe** : le groupe de personnes d'un sprint ; un client peut en avoir plusieurs (vue d’ensemble par le sélecteur d’équipe du bandeau).
- **Étiquette d'équipe** : l'étiquette Jira (_label_) qui rattache un ticket à une équipe Halo, quand plusieurs équipes partagent un même board ou un même sprint. Obligatoire à la création d'une équipe, sans espace, unique dans un client (casse ignorée) ; la clé du ticket (BT, DGEF…) n'est qu'un préfixe d'affichage. Une équipe sans étiquette (créée avant) suit tous les tickets de son board. Distincte du **nom d'affichage** de l'équipe, qui remplace le nom du board là où l'équipe est nommée. _À éviter : « tag », « projet » pour désigner l'équipe._
- **Membre** : une personne de l'équipe, avec son prénom, sa météo personnelle et ses absences.
- **Participant** : un membre qui rejoint une séance partagée depuis son propre appareil. _À éviter : « invité », « utilisateur »._

## Sprint et sujets

- **Sprint** : l'itération suivie dans Halo, lue depuis Jira (ou mode Kanban sans sprint).
- **Sujet** : un ticket suivi sur le tableau, venu de Jira ou ajouté à la main. _À éviter : « carte », « story » en général._
- **Épic** : regroupement de sujets, avec progression et prévision.
- **Tableau** : la liste des sujets du sprint, avec filtres et regroupement (écran Daily).
- **Impediment** : un obstacle signalé, suivi avec son âge jusqu'à sa résolution. _À éviter : « blocage »._
- **Objectif** : un but du sprint, dont la météo évolue d'un jour à l'autre ; atteint ou manqué.
- **Tour de table** : le passage de parole de chaque membre pendant le daily.
- **Photo du jour** : l'instantané enregistré du sprint (sujets, météo, objectifs, impediments). Base de l'Historique. _À éviter : « snapshot » dans l'interface._
- **Synthèse** : la page de restitution de la photo du jour, exportable en PDF ou PNG.

## Météo

- **Météo** : l'indicateur à quatre niveaux, du meilleur au pire : **soleil**, **nuage**, **brouillard**, **orage**. S'applique à un sujet, à un objectif ou à une personne.
- **Météo personnelle** : la météo qu'un membre donne de lui-même (« Tout va bien » à « Bloqué ou en surcharge »).
- **Météo du matin** : la saisie partagée de la météo personnelle, ouverte aux participants par un lien.
- **Météo équipe** : la synthèse des météos personnelles du jour (moyenne et répartition).

## Rétrospective

- **Rétrospective (rétro)** : la cérémonie de fin de sprint et l'onglet qui la prépare : Bilan, Atelier, Suivi.
- **Bilan du sprint** : les chiffres du sprint (story points, burndown, débit, vélocité).
- **Atelier** : le format d'animation choisi dans le catalogue (colonnes, durée) pour une séance.
- **Séance** : une rétrospective animée pas à pas (étapes, minuteur, post-its, votes). Peut être **partagée** avec les participants. _À éviter : « session », qui désigne la connexion au serveur._
- **Déroulé** : la suite d'étapes d'une séance ; le **fil conducteur** est celui ajouté autour de l'atelier.
- **Post-it** : une idée saisie pendant la collecte ; **anonyme** à l'affichage (l'auteur reste enregistré).
- **Thème** : un regroupement de post-its à l'étape Regrouper.
- **Vote** : l'attribution de voix aux post-its ou thèmes (3 voix par personne dans une séance partagée).
- **ROTI** : note de 1 à 5 donnée en fin de séance (« cette rétro valait-elle le temps passé ? »).
- **Action de rétro** : décision issue d'une séance, suivie d'un sprint à l'autre (onglet Suivi).
- **Icebreaker** : question de mise en route tirée du pool de l'équipe.
- **Support** : page de restitution composée par le Scrum Master, exportable en PDF ou PNG.

## Outil

- **Poste** : l'ordinateur sur lequel tourne Halo (ou l'appareil d'un participant). La **synchronisation entre postes** copie les données d'un poste à l'autre. _À éviter : « machine », « serveur » pour un poste._
- **Sauvegarde** : copie des données (`donnees.json`), manuelle ou automatique, restaurable depuis Paramètres.
- **Historique** : la comparaison des sprints à partir des photos du jour ; **Tendances** montre l'évolution sprint après sprint.
- **Daily** : l'onglet du tableau, des objectifs, des impediments et de la météo équipe, avec un **mode présentation**.
