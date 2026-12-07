# Vue multi-équipes et journal de la synchronisation entre postes — conception courte

Décidé le 2026-12-07 (validé par l'utilisateur : équipes du client actif, bouton « Tout synchroniser », contenu santé / sprint / suivi / signaux, journal partagé par événement). Les choix marqués **[mon choix]** n'ont pas été validés explicitement.

## A. Vue multi-équipes

### Intention
Un Scrum Master qui suit plusieurs équipes d'un même client doit aujourd'hui passer de l'une à l'autre pour savoir où agir. Une vue d'ensemble montre toutes les équipes du client actif côte à côte.

### Conception
- **Onglet « Équipes »** dans la barre principale, affiché seulement quand le client actif a **au moins deux équipes** **[mon choix]**. Une carte par équipe, l'équipe affichée en premier puis par nom.
- **Contenu d'une carte** :
  - *Santé du jour* : photo du jour prise ou non, météo moyenne de l'équipe (si des météos personnelles sont saisies aujourd'hui), nombre de sujets en brouillard et en orage ;
  - *Sprint* : nom, jours ouvrés restants, tickets terminés / total, points restants / total, dérive éventuelle ;
  - *Suivi* : impediments ouverts (dont anciens), actions de rétro ouvertes (dont en retard) ;
  - *Signaux faibles* : nombre de signaux actifs, sans nom de personne **[mon choix]** ;
  - date de la dernière synchronisation Jira et erreur éventuelle.
- **Ouvrir** une carte rend l'équipe active et mène à l'Accueil.
- **Tout synchroniser** relit Jira pour chaque équipe du client, l'une après l'autre (une seule série à la fois), sans changer l'équipe affichée. Les erreurs sont indiquées par équipe.
- **Calcul** : module pur `server/equipes.js` (`overview(t, now)`), sans modifier l'équipe (pas de passage au jour suivant forcé : une équipe dont le daily date d'un autre jour n'a simplement pas de météo du jour).
- `runSync(signal, teamId)` accepte une équipe autre que l'active ; `ctx(teamId)` de même.
- Les signaux faibles ignorent la saisie du jour d'une équipe dont le daily date d'un autre jour.

## B. Journal de la synchronisation entre postes

### Intention
Savoir ce qui s'est passé entre les postes : qui a envoyé quoi, quand, ce qui a été repris, fusionné ou mis en conflit.

### Conception
- **Un fichier par poste** dans le dossier synchronisé : `journal/<identifiant du poste>.json`. Chaque poste n'écrit que le sien : jamais de conflit OneDrive. Tous les postes lisent tous les fichiers.
- **Événement** : `{ at, kind, peer, detail }`, avec `kind` parmi `envoi`, `reprise`, `fusion`, `conflit`, `resolution`, `restauration` ; `peer` = l'autre poste concerné ; `detail` = résumé de ce qui a changé, au même format que la fenêtre de conflit (« 2 actions de rétrospective », « Saisies du jour différentes »). **Aucune donnée nominative** (pas de météo ni de nom) : seulement des nombres.
- **Regroupement des envois** : les envois successifs d'un même poste à moins de 15 minutes d'intervalle forment une seule ligne, dont le résumé est recalculé depuis le début de la série **[mon choix]**.
- **Conservation** : 30 jours, 500 événements par poste au plus.
- **Robustesse** : une erreur d'écriture du journal n'interrompt jamais la synchronisation (elle est seulement consignée dans `journal.log`).
- **Interface** : Paramètres → Synchronisation entre postes, section « Journal » : les 50 derniers événements de tous les postes (date, poste, type, résumé), avec « Afficher plus ».
- **Route** : `GET /api/postes/journal?limit=…`.

## Tests (`node --test`)
Vue : calculs de chaque bloc, équipe sans sprint, daily d'un autre jour, synchronisation de toutes les équipes avec le faux Jira (l'équipe affichée ne change pas). Journal : un fichier par poste, envoi / reprise / fusion / conflit / résolution consignés, regroupement des envois, purge à 30 jours, fichier illisible ignoré, aucune donnée nominative.

## Version
Fonctions nouvelles compatibles avec les données existantes : **mineur**, 2.13.0.
