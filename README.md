# Halo

*L'outil compagnon du Scrum Master, de la même suite que Prism (l'outil compagnon du Product Owner).*

Outil du Scrum Master pour suivre la météo des sujets du sprint et celle de l'équipe, prendre une **photo du jour** à la fin du daily et diffuser une synthèse (PDF / PNG). Les sujets sont importés depuis le sprint Jira choisi (user stories et bugs par défaut).

L'outil tourne en local sur le poste du Scrum Master et s'affiche dans son navigateur. Il n'y a **rien à installer** et **aucune signature numérique** n'est nécessaire : l'application est du JavaScript exécuté par `node.exe`, le moteur Node.js officiel, signé par son éditeur (OpenJS Foundation) et donc accepté par Windows, y compris avec Smart App Control.

Spécifications : [docs/specs/meteo-equipe-ears.md](docs/specs/meteo-equipe-ears.md)

---

## Installation

Choisissez le cas qui correspond à ce que vous avez récupéré.

### Cas 1 — Vous avez reçu le fichier `Halo.zip` (recommandé)

Le zip contient tout, y compris `node.exe`. Il se télécharge sur la page **Releases** du dépôt GitHub (fichier `Halo.zip` de la dernière version).

1. **Débloquez le zip avant de l'extraire** (s'il vient d'un email, de Teams ou d'Internet) : clic droit sur `Halo.zip` → **Propriétés** → cochez **Débloquer** en bas de l'onglet Général → **OK**. Sans cela, Windows peut afficher une alerte à chaque lancement.
2. Clic droit sur le zip → **Extraire tout…** → choisissez un dossier à vous, par exemple `Documents\Halo`.
   > Ne lancez pas l'outil depuis l'aperçu du zip : il faut l'extraire.
3. Dans le dossier extrait, double-cliquez sur **`Lancer Halo.bat`**.

Si Windows affiche « Windows a protégé votre ordinateur », cliquez sur **Informations complémentaires** → **Exécuter quand même** (cela n'arrive plus si le zip a été débloqué à l'étape 1).

### Cas 2 — Vous récupérez le projet depuis GitHub

Le dépôt ne contient **pas** `node.exe` (il est dans le zip du cas 1) : il faut un Node.js installé sur le poste, version 22.15 ou plus récente.

1. Récupérez le projet (le dépôt est privé : il faut y avoir été invité par son propriétaire) :
   - **sans Git** : sur la page GitHub du projet, bouton vert **Code** → **Download ZIP**, puis débloquez et extrayez le zip comme au cas 1 (étapes 1 et 2) ;
   - **avec Git** : `git clone https://github.com/JeremySynakowski/halo.git`
2. Double-cliquez sur **`Lancer Halo.bat`**.

Le lanceur utilise `node\node.exe` s'il est présent (cas du zip) ; sinon le Node.js installé sur le poste, et affiche un message clair si aucun Node n'est trouvé.

### Cas 3 — Linux, macOS ou WSL

Avec Node.js 22.15+ installé, depuis le dossier du projet :

```bash
./lancer.sh
```

---

## Premier lancement

L'outil s'ouvre dans le navigateur par défaut, à l'adresse `http://127.0.0.1:8787/`.

1. **Créez un profil client** :
   - URL de l'instance Jira, par exemple `https://entreprise.atlassian.net` ;
   - adresse email de votre compte Atlassian ;
   - jeton d'API : à créer sur [id.atlassian.com](https://id.atlassian.com/manage-profile/security/api-tokens) → **Sécurité** → **Créer et gérer les jetons d'API**.
2. **Choisissez l'équipe** (board Scrum ou Kanban) à suivre, puis ajoutez les membres dans le **Tour de table**. Une équipe Kanban (ou un projet sans sprints, reconnu tout seul) est suivie par périodes de N semaines, réglables dans les Paramètres : tous les tickets non terminés du board et ceux terminés pendant la période. À la place du burndown et de la vélocité, Halo affiche le **débit** : tickets terminés par semaine sur les 8 dernières semaines, rythme habituel et projection à la fin de la période (tableau, photo du jour, rétrospective, supports).

## Au quotidien

- **Lancer** : double-clic sur `Lancer Halo.bat`. Une fenêtre « Halo » reste **réduite dans la barre des tâches** tant que l'outil tourne.
- **Arrêter** : bouton **⏻ Quitter** dans l'outil, ou fermer la fenêtre « Halo ».
- **Relancer alors qu'il tourne déjà** : un nouvel onglet s'ouvre simplement, sans deuxième instance.
- **Raccourci sur le Bureau** : clic droit sur le `.bat` → **Afficher d'autres options** → **Envoyer vers** → **Bureau (créer un raccourci)**.

### Navigation

Les onglets sont : **Accueil** (tableau de bord et « À faire »), **Équipes** (si le client a plusieurs équipes), **Daily**, **Rétrospective**, **Historique** et **Paramètres**.

- **Daily** regroupe ce qui sert pendant le daily, sous forme de sous-onglets : **Tableau**, **Objectifs**, **Impediments** (le registre des obstacles) et **Météo équipe** (le tour de table). L'outil se souvient du dernier sous-onglet ouvert. Les boutons **Présentation** et **Photo du jour** sont à droite de cette barre de sous-onglets. Le mode **Présentation** ne montre que le Daily.
- **Rétrospective** prépare la rétrospective d'un sprint (actions de rétrospective, indicateurs, parcours des sujets, impediments, PDF) ; **Historique** montre, par sprint, la vue d'ensemble, les synthèses et la comparaison de photos, et, dans l'onglet **Tendances**, l'évolution de l'équipe sur les derniers sprints. Chacun a son sélecteur de sprint.
  - Le **sélecteur de sprint** de la rétrospective liste les sprints de l'équipe dans Jira, y compris ceux **sans photo du jour**. Pour ces derniers, il n'y a pas de météo, mais la rétrospective affiche ce que Jira a permis d'enregistrer (tickets terminés ou non, points, vélocité, objectif du sprint) ainsi que les actions et impediments. Si les tickets d'un sprint n'ont jamais été chargés, choisissez ce sprint dans les Paramètres pour le synchroniser.

### Palette de commandes et raccourcis clavier

**Ctrl + K** (⌘ + K sur Mac) ouvre la palette de commandes (de même un clic sur la loupe du bandeau, à gauche du bouton de synchronisation Jira) : tapez quelques lettres, choisissez avec **↑ ↓**, validez avec **Entrée**, fermez avec **Échap**. Elle sert à :

- aller à un écran (Accueil, Daily et ses sous-onglets, Rétrospective, Historique, Paramètres) ;
- **changer d'équipe** (« Changer d'équipe : … ») ;
- **trouver un sujet** par sa clé Jira ou son titre : sa fiche s'ouvre sur le tableau ;
- lancer **Prendre la photo du jour** ou **Nouvelle séance de rétrospective**, synchroniser avec Jira, changer de thème.

| Raccourci | Effet |
|---|---|
| `Ctrl + K` | Ouvre (ou ferme) la palette de commandes |
| `?` | Affiche l'aide des raccourcis |
| `g` puis `a` | Accueil |
| `g` puis `d` | Daily |
| `g` puis `r` | Rétrospective |
| `g` puis `h` | Historique |
| `g` puis `p` | Paramètres |
| `g` puis `e` | Équipes (si le client a plusieurs équipes) |

Les raccourcis à une touche ne se déclenchent jamais pendant une saisie dans un champ, ni quand une fenêtre est ouverte ; `Ctrl + K` reste disponible, y compris dans un champ. Les commandes portent sur les données déjà synchronisées de l'équipe active, pas sur celles de Jira non importées.

### Vue d'ensemble des équipes

Quand le client affiché a **au moins deux équipes**, l'onglet **Équipes** montre une carte par équipe, celle affichée en premier :

- **Aujourd'hui** : photo du jour prise ou non, météo moyenne de l'équipe, sujets en orage et en brouillard ;
- **Sprint** : jours ouvrés restants, tickets terminés, points restants, dérive éventuelle ;
- **Suivi** : impediments ouverts (dont anciens), actions de rétro ouvertes (dont en retard), nombre de signaux faibles.

Les chiffres Jira d'une équipe datent de sa dernière synchronisation, indiquée en bas de sa carte. **Tout synchroniser** relit Jira pour chaque équipe, l'une après l'autre, sans changer l'équipe affichée. **Ouvrir** affiche l'équipe choisie. Les noms des personnes n'apparaissent pas dans cette vue : les signaux faibles se détaillent dans « À faire » de chaque équipe.

### Tendances sur plusieurs sprints

**Historique → Tendances** montre l'équipe sprint après sprint (les 4, 6, 10 ou 20 derniers sprints qui ont des photos du jour) : météo moyenne, part de sujets terminés, vélocité, part de sujets en brouillard ou en orage, impediments en cours et ROTI des rétrospectives animées. Trois indicateurs de flux les complètent : le **cycle time médian** (du début du travail à la fin d'un ticket) et le **lead time médian** (de sa création à sa fin), en jours ouvrés d'après les dates Jira des tickets terminés du sprint, et la **part d'actions de rétro faites** (hors actions abandonnées), à lire à côté du ROTI pour voir si les actions menées à terme font monter la satisfaction. Ce sont des médianes d'équipe, jamais un classement ni une évaluation de personnes ; si les dates Jira manquent, une note l'indique au lieu d'un chiffre inventé. Chaque tuile donne la dernière valeur et son évolution depuis le sprint précédent ; la table en dessous donne les chiffres exacts. Un sprint pour lequel une mesure manque (pas de météo personnelle, pas de vélocité Jira, pas de ROTI) coupe la courbe au lieu d'être estimé. Un graphique qui a moins de 3 mesures (ou aucune paire de sprints consécutifs) est masqué : une note sous la table dit lesquels et pourquoi, et les chiffres restent dans les tuiles et la table. Le bouton **Tendances PDF** (ou PNG) exporte la page, par exemple pour un point avec le client.

### Suivi d'un sprint à l'autre : impediments et actions de rétro

- **Impediments** (Daily → Impediments) : notez chaque obstacle avec son responsable, un ticket Jira facultatif et sa date d'ouverture. Son âge s'affiche en jours ouvrés et passe en rouge dès 3 jours. Cliquez sur **Levé** quand il est résolu (vous pouvez noter comment), ou sur **Rouvrir** si le problème revient. Les impediments ouverts apparaissent sur l'Accueil et dans « À faire ».
- **Actions de rétro** (Rétrospective) : une seule carte en tête de la page regroupe tout. **En cours** : les actions décidées jusqu'au sprint affiché (responsable, échéance ; en consultant un ancien sprint, vous ne voyez pas les actions décidées après lui), qui restent ouvertes sprint après sprint jusqu'à ce que vous les marquiez **Faite** ou **Abandonner**. Dessous, le formulaire pour ajouter les actions décidées avec l'équipe, puis **Réalisées** : les actions terminées, figées (seul **Rouvrir** est possible). Les actions ouvertes figurent aussi dans « À faire » et, avec leur échéance, dans les prochaines échéances de l'Accueil.
- **Actions et tickets Jira** : sur une action en cours, **Ticket Jira** crée le ticket dans Jira (après confirmation), avec le libellé de l'action, son responsable et son échéance dans la description, et les étiquettes `halo` et `retro`. **Rattacher** relie plutôt un ticket existant par sa clé. La clé et le statut Jira s'affichent ensuite à côté de l'action. Quand le ticket est **terminé dans Jira**, l'action passe à **Faite** à la synchronisation suivante (« fermée par Jira »). Si vous la rouvrez à la main, Halo ne la referme pas tant que le ticket n'a pas été rouvert puis terminé de nouveau. Par défaut, le ticket est un « Task » du projet du board ; le projet et le type se règlent dans **Paramètres → Synchronisation Jira**. Votre compte Jira doit avoir le droit « Créer des tickets » dans ce projet : c'est la seule écriture de Halo dans Jira, et elle n'est jamais automatique.
- **Sur le tableau du Daily**, deux cartes rappellent ce qui est ouvert : **Impediments ouverts** (le plus ancien d'abord, âge en rouge dès 3 jours) et **Actions de rétrospective en cours**. On peut y cliquer sur **Levé** ou **Faite** sans quitter le tableau. Elles restent visibles en mode présentation (sans les boutons) et disparaissent quand il n'y a plus rien d'ouvert.
- Ces données sont enregistrées par équipe dans `meteo-equipe-donnees` et reprises dans l'export JSON de l'historique.

### Signaux faibles

En plus de ses rappels (photo du jour, tour de table, tickets qui n'avancent plus, impediments…), « À faire » signale ce que l'historique des photos du jour révèle :

- **Sujet en brouillard ou en orage** à chacun de ses derniers daily (3 jours de suite par défaut) ;
- **Membre en orage** à chacune de ses dernières météos personnelles (3 jours par défaut). Ce signal n'apparaît que dans « À faire » : jamais dans la photo du jour, la synthèse, les exports ni le mode Présentation ;
- **Objectif du jour** repris à l'identique plusieurs jours de suite, et **objectif de l'équipe échu** sans être atteint ni marqué manqué ;
- **Dérive du sprint** : le reste à faire dépasse la trajectoire idéale du burndown de plus de 25 % des points du sprint (à partir du 3ᵉ jour ouvré, si les tickets sont estimés).

Les seuils se règlent **par équipe** dans **Paramètres → Signaux faibles** (« Ne pas signaler » désactive un signal). « C'est fait » ou « Plus tard » masquent un signal ; il revient si d'autres sujets ou membres sont concernés.

### Animer la rétrospective

La carte **Animer la rétrospective** (onglet Rétrospective, sous-onglet Atelier) sert à conduire l'atelier avec l'équipe, y compris à distance : partagez votre écran Teams, l'équipe vous dicte ses post-its.

1. **Nouvelle séance** : choisissez un **atelier** dans le catalogue (27 formats en quatre onglets : Classiques, Créatifs, Données du sprint, Mes ateliers). Chaque carte montre l'aperçu des colonnes, la durée et, si votre équipe l'a déjà fait, **« utilisé au sprint N »** pour varier. Halo **suggère** un atelier d'après le sprint (jours de météo brumeuse ou orageuse, impediments ouverts, objectif manqué) et en explique la raison ; aucune suggestion pour un sprint sans photo. Le **fil conducteur** est ajouté autour de l'atelier : cadrage, check-in météo, icebreaker, actions de la dernière rétro, chiffres du sprint, collecte, décision des actions, ROTI, clôture avec résumé. Vos propres déroulés enregistrés sont joués tels quels.
2. **Modifier le déroulé** : ajoutez, réordonnez ou supprimez des étapes, réglez leur durée, leurs consignes et leurs colonnes. Types d'étapes : *texte*, *check-in météo*, *icebreaker*, *ROTI*, *tirage au sort* (question de votre liste ou membre), *données du sprint* (objectif, chiffres, météo, sujets en brouillard ou orage, tickets non terminés, impediments, actions précédentes), *collecte de post-its* (avec vote par points facultatif), *tableau libre* et *décision des actions*.
3. **Animer** : l'animation s'ouvre en plein écran. Si vous la quittez en cours de route, le bouton **Présenter** (en haut de la page Rétrospective, seul bouton d'animation de l'en-tête ; sans séance il mène à l'Atelier) la rouvre pour la séance la plus récente du sprint, à l'étape où vous l'aviez laissée (la reprise est mémorisée jusqu'à la fermeture de l'outil). Flèches ← → pour naviguer, Espace pour le minuteur, Échap pour terminer. La barre du haut montre les étapes nommées avec leur durée ; le bas, le temps restant de la séance. Saisissez les post-its par colonne (Entrée pour valider), déplacez-les (⇥), faites voter (+ / −, un vote = une pastille) et triez par votes. À l'étape de décision, **En faire une action** transforme une idée en action de rétro.
4. **Check-in et icebreaker** : au *check-in*, chacun donne sa météo du moment (soleil, nuage, brouillard, orage) : cliquez le membre, puis sa météo. À l'*icebreaker*, « Question suivante » tire une question du **pool de l'équipe** (135 questions : culture générale, fun, humour, équipe, sprint, pour se connaître), sans répéter celles des cinq dernières séances ; filtrez par catégorie, puis « Personne suivante » désigne qui répond (temps de réponse réglable). **Questions de l’icebreaker** (carte Animer) permet de masquer une question ou d'ajouter les vôtres.
5. **ROTI** : en fin de séance, chaque personne présente (celles du check-in, sinon l'équipe active) donne une note de 1 à 5 (« cette rétro valait-elle le temps passé ? ») : cliquez son nom, puis la note. Un seul vote par personne, donc jamais plus de votes que de présents ; la liste montre **qui a voté** (cliquez un nom pour retirer son vote) et **qui reste à voter**. L'histogramme et la moyenne sont anonymes.
6. **Résumé de clôture** : la dernière étape présente le résumé de la séance (post-its, votes, météo du jour, idées les plus votées, actions décidées, ROTI, questions de l’icebreaker) avec un bouton **Copier le résumé**, à coller dans un message ou un compte rendu.
7. **Regrouper par thèmes** (facultatif) : quand il y a beaucoup de post-its, cliquez **Regrouper** sur l'écran de la collecte (mis en avant dès 10 post-its) : une étape « Regrouper par thèmes » est insérée juste après. Vous pouvez aussi l'ajouter dans l'éditeur du déroulé, en choisissant la collecte concernée. En mode **Ranger**, les post-its à ranger sont à gauche ; **faites-les glisser** vers un thème (ou vers « Nouveau thème »), d'un thème à un autre, ou à gauche pour les défaire (un menu « Ranger dans… » remplace le glisser au clavier). Un thème peut mêler des post-its de plusieurs colonnes. Pour **nommer** un thème, choisissez dans la liste des **thèmes courants** (communication, outils, rythme, qualité…), ou prenez le **nom suggéré** d'après les mots des post-its (analyse locale, sans IA, rien n'est envoyé sur Internet), ou tapez le vôtre ; **Gérer les thèmes courants** permet de masquer un thème de la liste ou d'ajouter les vôtres. En mode **Voter**, les post-its sont rangés par thème avec le **total des votes** de chaque thème ; le vote reste par post-it (+ / −), et la collecte ne propose plus le vote : il se fait à cette étape. Les thèmes vides disparaissent à la clôture ; l'écran des actions et le résumé indiquent le thème des idées. Cela ne concerne pas les tableaux libres sur décor.
8. **Ambiance** : un cadre sobre, des post-its et des colonnes colorés. Chaque séance a un décor (15 au choix : Sobre par défaut ; Graphite, Papier clair, Plan technique, Zen ; Océan, Espace, Aurore boréale, Forêt, Montagnes, Dunes, Coucher de soleil, Ville de nuit, Volcan, Cinéma), avec un aperçu en couleur à côté de la liste et, si vous le souhaitez, une **image de fond** à vous. Le minuteur est un anneau qui se vide, avec un petit son en fin de temps (bouton cloche pour le couper). Les **confettis** ne partent plus tout seuls : bouton de fête en haut, ou à la clôture d'un vote.
9. Les post-its et votes apparaissent ensuite dans la rétrospective, sous la carte, et dans son PDF.

#### Ouvrir la rétro aux participants (chacun depuis son poste)

Pendant l'animation, le bouton **👥 Participants** ouvre la séance aux membres de l'équipe, en présentiel, en hybride ou à distance. Vous restez seul à piloter le déroulé.

1. **Ouvrir** : cliquez sur **Participants**, puis **Ouvrir aux participants**. Halo affiche un **lien** à copier dans Teams. Il contient un code aléatoire propre à la séance ; il se coupe quand vous fermez la séance (le bouton *Fermer aux participants*, ou la fin du déroulé). Rouvrir donne un nouveau lien.
2. **Arrivée** : le participant ouvre le lien, choisit son prénom dans la liste de l'équipe (ou s'ajoute s'il n'y figure pas : Halo propose d'abord les prénoms proches), et suit automatiquement l'étape que vous affichez.
3. **Ce que chacun fait** : sa **météo** et son **ROTI** (visibles en direct par tous), ses **post-its** (cachés aux autres jusqu'à ce que vous cliquiez **Révéler les post-its**, puis anonymes), et son **vote** (3 voix par personne, ouvert par vous avec *Ouvrir le vote aux participants*, totaux visibles à la clôture du vote). Les post-its des participants s'ajoutent à votre écran en direct. **👤 Prénom** sur un post-it révélé rattache un prénom (vous seul pouvez le faire).
4. **Tunnel gratuit** : pour joindre des participants hors de votre réseau, Halo lance le programme gratuit **cloudflared** (« quick tunnel » de Cloudflare : sans compte, sans frais, adresse temporaire à chaque ouverture). Il n'est pas fourni avec Halo : téléchargez-le sur le site de Cloudflare et placez `cloudflared.exe` (ou `cloudflared`) dans le dossier **`outils`** de Halo, ou installez-le pour qu'il soit dans le PATH. S'il est absent ou bloqué, un message l'indique et Halo affiche l'**adresse du réseau local** : elle suffit aux participants sur le même réseau ou en VPN.
5. **Sécurité et anonymat** : seul le port des participants est exposé (jamais le reste de Halo : Jira, réglages, autres équipes, sauvegardes), et seulement pendant que la séance est ouverte. L'anonymat est **d'affichage** : ni vous ni l'équipe ne voyez les auteurs des post-its ni qui a voté quoi, mais l'identité reste enregistrée dans `donnees.json` et ses sauvegardes (pour tenir la limite de 3 voix). Ne le présentez pas à l'équipe comme un anonymat cryptographique.

#### Couleur des colonnes et tableau libre

- Dans l'éditeur de déroulé, chaque colonne d'une collecte se règle sur sa propre ligne : **couleur**, émoji et titre, avec **Ajouter une colonne** (six au plus).
- Le type d'étape **Tableau libre** pose les post-its sur un **décor illustré** (La route du sprint, Voilier sur la mer, La montagne, ou une image à vous) : choisissez la catégorie (la couleur) dans la barre du haut, écrivez, puis **glissez** le post-it à sa place. Les formats « La route du sprint » et « L'ascension » l'utilisent.

#### Supports à composer soi-même

La carte **Supports** (sous les séances) sert à fabriquer ses propres pages de restitution, à exporter en **PDF** (toutes les pages) ou en **PNG** (la page affichée).

- **Nouveau support** : « Bilan de sprint pré-rempli » (couverture, chiffres, objectif, météo, sujets compliqués, impediments, actions, et une page par collecte du dernier atelier) ou page vide.
- Barre du haut : ajoutez un **titre**, un **texte**, une **image**, un **émoji**, une **forme**, un bloc de **données du sprint** (objectif, chiffres, météo, burndown, sujets en brouillard ou orage, tickets non terminés, impediments, actions) ou les **post-its d'un atelier**.
- Cliquez un bloc pour le sélectionner : glissez-le, tirez son coin pour le redimensionner, réglez ses propriétés à droite (texte, couleurs, zoom d'un widget, position précise), dupliquez-le ou passez-le au premier plan. Flèches : un pixel (Maj : dix) ; Suppr : supprimer.
- Colonne de gauche : les pages (ajouter, dupliquer, monter, descendre, supprimer). Chaque page a un décor (blanc, Océan, Espace, Cinéma, Jungle) ou une image de fond. L'enregistrement est automatique.
- Les pages gardent une palette claire fixe : le PDF est identique en mode clair ou sombre. Les images sont réduites à l'import ; comptez deux ou trois images par page au plus.

Déroulés et séances sont enregistrés par équipe (synchronisation entre postes et export JSON compris).

### Utilisation au daily

1. **Tableau** : mettez à jour la météo et l'objectif du jour de chaque sujet, notez les points clés du daily.
2. **Météo équipe** (tour de table) : chaque membre clique sur son nom et donne sa météo personnelle (ou se déclare absent). Pour gagner du temps, vous pouvez aussi **ouvrir la météo aux participants** avant le daily (voir ci-dessous). Si l'équipe remplit plutôt le classeur Excel en ligne, cliquez sur **📥 Importer le tour de table Excel**.
3. **📸 Photo du jour** : fige l'état et génère la synthèse (PDF, PNG ou image à coller dans Teams). La synthèse ne contient aucun nom associé à une météo personnelle : seulement la répartition et la moyenne de l'équipe.

### Météo du matin ouverte aux participants (sans fichier Excel)

Dans **Daily → Météo équipe**, le bouton **Ouvrir aux participants** (visible uniquement sur cette page) crée un lien temporaire, par le même tunnel gratuit que la rétro (voir « Ouvrir la rétro aux participants » pour installer `cloudflared`). Collez-le dans Teams :

- chaque membre ouvre le lien, choisit son prénom et donne **sa** météo, avec un commentaire facultatif, « besoin d'aide » en cas d'orage, ou « absent » ; il peut la modifier jusqu'au daily ;
- **personne ne voit la météo des autres** : elles apparaissent dans le tour de table, avec la mention « saisie participant », quand vous présentez le daily ;
- le bouton affiche en direct combien de personnes ont répondu ;
- le lien se ferme avec **Fermer aux participants**, **automatiquement à la prise de la photo du jour** (la fin du daily), au changement de journée ou au redémarrage de Halo ;
- un seul lien peut être ouvert à la fois : pendant une rétro ouverte aux participants, la météo du matin ne peut pas l'être (et inversement) ;
- **un prénom reste réservé au poste qui l'a pris** : un second poste qui choisit le même prénom est refusé. Si quelqu'un change d'appareil ou vide son navigateur, cliquez sur **Libérer** à côté de son prénom dans la fenêtre du lien (rouvrir le lien libère tous les prénoms) ;
- l'import du classeur Excel reste disponible.

### Tour de table dans Excel en ligne (pour les membres sans accès à l'outil)

1. Générez le classeur de l'équipe : `python3 scripts/tour_de_table_xlsx.py "Tour de table.xlsx" --donnees meteo-equipe-donnees/donnees.json`, puis faites-le réenregistrer par Excel : `powershell -ExecutionPolicy Bypass -File scripts\normaliser-excel.ps1 "Tour de table.xlsx"`.
2. Déposez-le sur OneDrive, SharePoint ou dans l'onglet « Fichiers » du canal Teams, et partagez-le en modification.
3. Chaque jour, les membres remplissent leur ligne : météo, besoin d'aide, commentaire et **date du jour**.
4. Avant la photo du jour : dans Excel en ligne, **Fichier → Créer une copie → Télécharger une copie**, puis dans l'outil, Tour de table → **📥 Importer le tour de table Excel**. Un aperçu indique ce qui sera mis à jour avant confirmation. Seules les saisies datées du jour sont reprises.

## Synchronisation entre postes (OneDrive)

Vous utilisez Halo sur plusieurs postes (bureau, portable) ? Halo peut recopier vos données dans un dossier **synchronisé par OneDrive** et reprendre, sur chaque poste, ce qui a été saisi sur un autre. Même principe que Prism.

1. **Sur le premier poste** : Paramètres → **Synchronisation entre postes**. Indiquez le dossier (Halo propose `OneDrive\Halo` s'il détecte OneDrive ; il est créé s'il n'existe pas), donnez un nom au poste, puis **Activer la synchronisation**.
2. **Sur un autre poste** (Halo vient d'y être installé, sans données) : sur l'écran de démarrage, cliquez sur **Reprendre mes données depuis le dossier synchronisé**, indiquez le même dossier (OneDrive doit avoir fini de le synchroniser). Vos clients, équipes, photos du jour, objectifs, actions, impediments et réglages sont repris. **Ressaisissez ensuite le jeton Jira** (Paramètres → Profils client → Modifier) : il reste propre à chaque poste.
3. Ensuite, tout est automatique : Halo écrit vos modifications dans le dossier quelques secondes après chaque saisie, et vérifie toutes les 30 secondes si un autre poste a écrit. Un bouton **Synchroniser maintenant** existe dans les Paramètres.

**Ce qui est partagé** : sujets (météo, objectifs du jour, alertes, dates), membres et tour de table, photos du jour, objectifs, actions de rétro, impediments, « À faire », réglages. **Ce qui reste propre à chaque poste** : le jeton Jira, le mot de passe, le client et l'équipe affichés, et tout ce qui est lu dans Jira (statuts, points, sprint affiché, vélocités), relu à chaque synchronisation Jira. Le dossier partagé contient des données nominatives (météos personnelles) : choisissez un dossier OneDrive qui n'est pas partagé avec d'autres personnes.

**Journal** : Paramètres → Synchronisation entre postes → **Journal** montre ce que chaque poste a envoyé, repris ou fusionné, ainsi que les conflits et leur résolution, sur les 30 derniers jours. Chaque poste écrit son propre fichier dans le sous-dossier `journal` du dossier synchronisé (jamais de conflit OneDrive entre postes). Le détail ne donne que des nombres (« 2 actions de rétrospective »), jamais les saisies elles-mêmes. Les envois rapprochés d'un même poste (moins de 15 minutes) forment une seule ligne.

**Deux postes modifient en même temps** :
- sur des éléments **différents** (un membre ajouté ici, une météo changée là), Halo **fusionne tout seul** ;
- sur le **même champ**, une fenêtre vous demande quelle version garder. L'autre est copiée dans le dossier `conflits` du dossier synchronisé : vous pouvez la reprendre depuis les Paramètres (« Versions écartées »). Tant que le conflit n'est pas résolu, une pastille **Conflit entre postes** reste dans l'en-tête.

À savoir :
- Le dossier choisi doit être **en dehors** du dossier de Halo : ne placez pas Halo lui-même (ni `meteo-equipe-donnees`) dans OneDrive.
- Le dossier synchronisé doit être le **même** sur chaque poste (chemin local différent, mais même dossier OneDrive).
- Préférez ne pas laisser Halo ouvert sur un poste inutilisé : il relit Jira et peut produire des modifications inutiles.
- Désactiver la synchronisation laisse les données sur le poste ; le fichier `halo-synchro.json` du dossier n'est pas supprimé.

## Données, sauvegarde et mise à jour

- Toutes les données sont dans le dossier **`meteo-equipe-donnees`**, créé à côté du lanceur au premier lancement.
- **Sauvegardes automatiques** : Halo copie `donnees.json` dans `meteo-equipe-donnees\sauvegardes` à chaque lancement, puis au plus toutes les 30 minutes après une modification. Il garde les 10 copies les plus récentes et la dernière de chacun des 14 derniers jours. **Paramètres → Sauvegardes** permet d'en créer une à la demande et de **restaurer** l'une d'elles (la version actuelle est d'abord copiée, et le mot de passe actuel est conservé). Si `donnees.json` devient inutilisable (illisible, tronqué, forme invalide), Halo démarre en **mode récupération** sans y toucher : un écran liste les copies datées avec leur validité, et celle que vous choisissez remplace le fichier, qui est gardé à côté sous le nom `donnees.corrompu-…json`. Une copie « avant une mise à jour du format » est prise avant toute conversion des données après une mise à jour de Halo. Si vos données viennent d'une version de Halo plus récente que celle installée, Halo passe en lecture seule avec un message explicite. Ces copies restent sur le poste : pour être protégé d'une panne du disque, copiez aussi le dossier `meteo-equipe-donnees` ailleurs de temps en temps. Il contient aussi la configuration de synchronisation propre au poste (`synchro.json`, `synchro-base.json`), à ne pas copier d'un poste à l'autre : utilisez plutôt la synchronisation entre postes ci-dessus.
- Le jeton Jira y est chiffré pour **votre compte Windows** : sur un autre poste ou un autre compte, il faudra le ressaisir (Paramètres → Profils client → Modifier).
- **Mettre à jour l'outil** : remplacez tous les fichiers par ceux de la nouvelle version **sauf le dossier `meteo-equipe-donnees`**. Les données sont reprises automatiquement.

## En cas de problème

| Symptôme | Que faire |
|---|---|
| La fenêtre s'ouvre puis affiche « Le lancement a échoué » | Consultez `meteo-equipe-donnees\journal.log`. Si Node.js est introuvable (cas 2), vérifiez la présence de `node\node.exe` ou l'installation de Node.js. |
| « Une stratégie de contrôle d'application a bloqué ce fichier » | Le poste interdit d'exécuter des programmes depuis un dossier personnel (stratégie d'entreprise). Demandez au service informatique d'autoriser `node.exe`, ou utilisez un autre poste. |
| Le navigateur ne s'ouvre pas | Ouvrez vous-même `http://127.0.0.1:8787/`. Si ce port était déjà pris, l'adresse exacte est indiquée dans la fenêtre « Halo » et dans `journal.log`. |
| « Identifiants Jira refusés » | Le jeton d'API est invalide ou expiré : créez-en un nouveau et saisissez-le dans Paramètres → Profils client → Modifier. |
| « Jira est injoignable » | Vérifiez l'URL Jira et votre accès réseau (VPN du client si nécessaire). |
| « Dossier de synchronisation introuvable » | OneDrive n'est pas démarré ou n'a pas encore créé le dossier sur ce poste. Démarrez OneDrive, attendez la fin de sa synchronisation, puis **Synchroniser maintenant** (Paramètres). |
| Pastille « Conflit entre postes » | Le même champ a été modifié sur deux postes : cliquez sur la pastille pour choisir la version à garder (l'autre est gardée dans `conflits`). |
| « Aucun jeton Jira enregistré sur ce poste » | Normal sur un poste qui vient de reprendre ses données : saisissez le jeton dans Paramètres → Profils client → Modifier. |
| Mot de passe oublié | Arrêtez l'outil, puis dans `meteo-equipe-donnees\donnees.json` videz les valeurs de `passwordHash` et `passwordSalt` (`""`). Au lancement suivant, l'outil s'ouvre sans mot de passe ; vous pourrez en réactiver un dans les Paramètres. Les profils client, le jeton et l'historique sont conservés. |

---

## Développement

Prérequis : Node.js 22.15+ (aucune dépendance npm).

À chaque PR, GitHub Actions lance `npm test` (Node 22.15 et 24) et `npm run lint` (`.github/workflows/ci.yml`).

- `npm start` : lance le serveur depuis les sources.
- `npm test` : tests unitaires des règles métier, plus un parcours complet sur un vrai serveur Halo et un faux Jira local (`server/test/parcours.test.js`).
- `npm run e2e` : même parcours dans un vrai navigateur (profil client, météo, photo du jour et exports PDF/PNG, tendances, sauvegardes). Installe Playwright dans `e2e/` (hors du paquet livré) et utilise Edge ou Chrome du poste ; sinon `HALO_E2E_BROWSER=chemin\vers\navigateur.exe`. `HALO_E2E_SHOW=1` affiche la fenêtre.
- `npm run lint` : analyse statique avec ESLint (erreurs probables seulement, pas le style). Installe ESLint dans `lint/` (hors du paquet livré).
- `npm run package` : construit `dist/Halo/` et **`dist/Halo.zip`**, le paquet à distribuer (télécharge `node.exe` officiel pour Windows, dans la version de `scripts/node-version.txt`, et vérifie son empreinte SHA-256 ; le paquet est publié automatiquement dans les Releases GitHub à chaque étiquette `vX.Y.Z` ; nécessite bash, curl et python3, par exemple sous WSL).

Variables utiles : `METEO_DATA_DIR` (dossier de données), `METEO_NO_BROWSER=1` (ne pas ouvrir le navigateur).

Structure : serveur Node.js sans dépendance (`server/` : `main.js`, `api.js`, `logic.js` (règles par sujet dans `logic/`), `jira/` (accès Jira), `store.js`, `secret.js`, `synchro.js`, `suivi.js`, `sauvegarde.js`, `tendances.js`) qui sert l'interface web (`web/`). Le serveur de l'interface n'écoute que sur 127.0.0.1 ; seule une séance ouverte aux participants démarre, le temps de la séance, un second écouteur limité à la page et aux routes des participants (`participants.js`).

---

Réalisé par Jérémy Synakowski sur une idée de Ludovic Piquet-Bacquet, octobre 2026.
