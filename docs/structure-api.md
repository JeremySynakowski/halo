# Structure de l'API serveur (`server/`)

Référence appelée depuis `CLAUDE.md`. `server/api.js` est le **noyau commun** de l'API ; les routes vivent dans des **routeurs par domaine** sous `server/routes/`.

## Le noyau (`server/api.js`)

Il garde ce qui ne dépend pas d'un domaine : la classe `App`, l'authentification (session, verrouillage après échecs, mot de passe), la lecture des corps JSON et binaires, la mise en forme des erreurs (`HttpError`, `InvalidInput`, `LiveError`… → code HTTP) et le service des fichiers statiques. Il n'y a **qu'un** endroit qui transforme une exception en réponse HTTP, et **qu'un** endroit qui vérifie la session : `App.handle`.

## Un routeur par domaine

Un routeur est un fichier `server/routes/<domaine>.js` qui exporte :

```js
module.exports = { routes: [
  ['GET', '/api/exemple/{id}', gestionnaire],          // [méthode, motif, gestionnaire, auth]
  ['POST', '/api/login', autre, false],               // auth = false : route publique (par défaut : session requise)
] };
```

- Le motif accepte `{param}` ; les valeurs arrivent dans `params`.
- Le gestionnaire est une `function` (pas une flèche) appelée avec `this` = l'`App` et un argument `{ req, res, params, body, query }`. Il renvoie l'objet JSON de la réponse, ou `undefined` s'il a déjà répondu (export, cookie), ou `{ raw: 'texte' }`.
- Un gestionnaire lève une erreur (`bad(...)`, `notFound(...)`, `InvalidInput`…) au lieu de fabriquer une réponse d'erreur : le noyau la met en forme.
- Il n'écrit jamais lui-même l'authentification : la route est protégée par défaut.

## Enregistrer un routeur

Ajouter `require('./routes/<domaine>')` à la liste `ROUTERS` en haut de `server/api.js`. L'ordre compte : **la première route qui correspond gagne**, donc un motif précis (`/api/teams/overview`) doit passer avant un motif à paramètre (`/api/teams/{id}`) s'ils peuvent se recouvrir. Les routes encore dans `setupRoutes` passent avant les routeurs.

## Convention

- Un domaine = un fichier ; les URL et les réponses ne changent pas en déplaçant une route.
- La logique métier reste dans les modules de domaine existants (`server/suivi.js`, `server/retro.js`…) ; le routeur ne fait que lire la requête, appeler et répondre.
- Un test existant ne se modifie pas pour accompagner un déplacement : s'il casse, c'est que le comportement a changé.

## Routeurs en place

- `configuration.js` : connexion et mot de passe, état, clients, paramètres, Jira, synchronisation, postes, export/import, arrêt.
- `suivi.js` : sujets, todo, impediments, objectifs, actions, membres, équipes, photos, signaux, sprints, météo du matin en direct.
- `retro.js` : toute la rétrospective (`/api/retro/…`) : séances, étapes, post-its, thèmes, vote, pilotage en direct, ateliers, questions, supports.
- `tendances.js`, `sauvegardes.js`.
- `echange.js` : export complet d'une équipe ou d'un client (`GET /api/export/complet`) et import en deux temps (`POST /api/import/complet`, aperçu puis `apply=1`) ; logique dans `server/echange.js`.

Les assistants propres à un domaine (par exemple `retroSession`, `objectivesView`) restent pour l'instant des méthodes de l'`App`, que les gestionnaires appellent par `this` ; les déplacer vers leur routeur est un prochain pas.
- Éléments communs au noyau et aux routeurs (erreurs HTTP, petits utilitaires) : `server/api-commun.js`.

## Accès Jira

Tout ce que le serveur sait de Jira passe par `server/jira/` (`require('./jira')`) :

- `transport.js` : appels HTTP, nouvelle tentative sur 429, délais, messages d'erreur (`JiraError`). Aucune règle métier.
- `transformation.js` : réponses REST → objets Halo (sprints, tickets, dates de début et de statut). Fonctions pures, testables sans réseau.
- `client.js` : `JiraClient`, l'interface étroite utilisée par les routeurs et la synchronisation (profil, boards, sprints, tickets, avancement des epics, création et rattachement d'un ticket).

Les routeurs n'instancient jamais `JiraClient` : ils obtiennent l'accès par `this.credentials(id)` ou `this.jiraFactory(url, email, jeton)`. Les tests passent un double en mémoire à l'`App` (`new App(…, { jira: double.factory })`, voir `server/test/helpers/double-jira.js` et `halo-memoire.js`) : aucun réseau.

## Règles métier

`server/logic.js` est une façade : les règles vivent par sujet dans `server/logic/` (`base` météo et identifiants, `temps` dates et jours ouvrés, `sprint` sprint affiché et import Jira, `epics`, `flux` vélocité et cycle time, `objectifs`, `photo`). Le reste du serveur continue d'écrire `require('./logic')`. Un nouveau calcul va dans le fichier de son sujet, et ne dépend que de fichiers placés avant lui dans cet ordre (pas de dépendance circulaire).
