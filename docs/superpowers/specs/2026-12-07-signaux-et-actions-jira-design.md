# Signaux faibles et actions de rétro ↔ Jira — conception courte

Deux évolutions décidées le 2026-12-07. Les choix marqués **[mon choix]** n'ont pas été explicitement validés ; le reste l'a été (questions posées à l'utilisateur : signaux retenus, seuils réglables par équipe, création de ticket avec clôture synchronisée).

## A. Signaux faibles dans « À faire »

### Intention
Les rappels automatiques de `web/bandeau.js` (`BD_RULES`) couvrent déjà : tickets qui n'avancent plus, epics en retard, alertes, impediments anciens, actions en retard, tour de table. On ajoute quatre signaux qui se lisent dans **l'historique des photos du jour**, et que personne ne repère à l'œil nu.

### Signaux
1. **Météo dégradée qui dure** : un sujet en cours en brouillard ou en orage à chacune de ses `N` dernières photos du jour (la saisie du jour compte comme dernier point s'il n'y a pas encore de photo aujourd'hui). Défaut N = 3.
2. **Membre en orage répété** : un membre actif en orage à chacune de ses `N` dernières météos personnelles (photos, plus la saisie du jour). Défaut N = 3. **Réservé au Scrum Master** : jamais dans la synthèse, les exports, la photo ni le mode Présentation.
3. **Objectif non atteint** : (a) l'**objectif du jour** d'un sujet en cours repris à l'identique dans ses `N` dernières photos ; (b) un **objectif** de l'équipe dont l'échéance est dépassée, ni atteint ni manqué **[mon choix]**. Défaut N = 3.
4. **Dérive du sprint** : le reste à faire (points) dépasse le reste idéal du jour de plus de `X` % du total des points, à partir du 3ᵉ jour ouvré du sprint **[mon choix]**. Défaut X = 25 %. S'appuie sur `L.burndown` ; aucun signal sans points estimés.

### Réglages
Seuils **par équipe** dans Paramètres, section « Signaux » : `meteoJours`, `membreJours`, `objectifJours` (0 = ne pas signaler) et `deriveSeuil` (0 = ne pas signaler). Stockés dans `t.seuils`, remplis par défaut à la lecture (aucune migration). Ils voyagent avec la synchronisation entre postes comme le reste de l'équipe.

### Conception
- Module pur `server/signaux.js` : `compute(t, today, seuils)` → `[{ kind, ids, text, sub, level }]`. Aucun accès disque, testable seul.
- `api.js` ajoute `signals` à la vue de l'équipe active ; `bandeau.js` y ajoute **une règle par type** (`BD_RULES`), avec les actions « C'est fait » / « Plus tard » existantes. L'identifiant d'occurrence contient un condensé de l'ensemble concerné : si de nouveaux sujets ou membres s'ajoutent, le rappel réapparaît.
- Les signaux sur des personnes s'affichent seulement dans « À faire » (Accueil), pas dans le Daily projeté.

## B. Actions de rétro ↔ tickets Jira

### Intention
Une action décidée en rétro peut devenir un ticket Jira ; quand le ticket est terminé dans Jira, l'action se ferme seule. Cela boucle le cycle rétro → sprint suivant sans ressaisie.

### Ce qui change pour Halo
Halo **écrit** dans Jira pour la première fois : le jeton de l'utilisateur doit avoir le droit « Créer des tickets » dans le projet visé. La création est toujours une **action explicite** (bouton), jamais automatique. En cas de refus, un message clair indique que le jeton n'a pas ce droit.

### Conception
- **Action** : nouveaux champs facultatifs `key`, `ticketSummary`, `ticketStatus`, `ticketDone`, `closedByJira`. Compatibles avec les données existantes.
- **Client Jira** : `post(path, body)`, `createIssue({ project, type, summary, description, dueDate, labels })` → clé, `issueState(key)` → `{ summary, type, status, done }`, `boardProject(boardId)`.
- **Projet et type** : le projet est celui du board de l'équipe (premier projet du board), modifiable ; le type par défaut est « Task » **[mon choix]**. Réglages d'équipe `t.actionProject`, `t.actionIssueType`.
- **Contenu du ticket** : résumé = libellé de l'action (255 caractères max) ; description : équipe, sprint de la rétro, responsable (texte libre, pas d'assignation Jira) et échéance ; étiquettes `halo`, `retro` ; date d'échéance reprise si elle existe.
- **Routes** : `POST /api/actions/{id}/ticket` (crée et rattache) ; `PUT /api/actions/{id}` accepte `key` pour rattacher un ticket existant (même contrôle de clé que les impediments).
- **Clôture synchronisée** : à chaque synchronisation Jira, les actions **ouvertes** qui ont un ticket en relisent le statut ; ticket terminé → action « Faite » (date du jour, note « Terminée dans Jira (KEY) »), `closedByJira = true`. Si l'utilisateur **rouvre** l'action à la main alors que le ticket est encore terminé, elle n'est pas refermée tant que le ticket n'a pas quitté l'état terminé **[mon choix]**. Un ticket injoignable ne bloque rien (erreur journalisée).
- **Interface** : dans la carte des actions de la Rétrospective, bouton « Créer le ticket Jira » (ou saisie d'une clé), pastille clé + statut ensuite ; la pastille apparaît aussi dans la carte « Actions en cours » du Daily.

## Tests (`node --test`)
Signaux : chaque règle, seuils à 0, sujet terminé exclu, membre absent exclu, jours sans photo. Jira : création (faux Jira local, `server/test/helpers/mock-jira.js` étendu), refus 403, rattachement d'une clé invalide, clôture synchronisée, réouverture manuelle respectée, ticket injoignable. Confidentialité : aucun signal nominatif dans les photos ni les exports.

## Version
Fonctions nouvelles compatibles avec les données existantes : **mineur**, 2.12.0 (`package.json` dans la même branche).
