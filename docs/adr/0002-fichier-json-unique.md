# 0002. Un fichier JSON unique pour les données

- Statut : acceptée
- Date : 2026-12-09

## Contexte

Halo est un outil local pour une seule personne, sur son poste, sans serveur de base de données à installer ni à administrer (voir ADR 0001). Les volumes sont petits (quelques clients, équipes, sprints, rétros). Les données doivent suivre le Scrum Master d'un poste à l'autre via un dossier que Windows synchronise (OneDrive), et pouvoir être sauvegardées, relues et réparées à la main.

## Décision

Toutes les données vivent dans un seul fichier, `donnees.json`, géré par `server/store.js` : lecture et validation au démarrage (`server/schema.js`), écriture atomique (fichier temporaire puis renommage). Il n'y a pas de base de données. Le format est versionné par `schemaVersion` et migré par étapes (`docs/format-donnees.md`).

## Conséquences

- Rien à installer, une sauvegarde est une copie de fichier (`server/sauvegarde.js`), et un fichier abîmé se diagnostique à la main (mode récupération).
- Tout le fichier est réécrit à chaque enregistrement : acceptable aux volumes visés, à rouvrir si un fichier dépasse plusieurs dizaines de Mo.
- Pas de requêtes ni de transactions : les règles d'intégrité sont dans `schema.js` et les modules de domaine, et il n'y a qu'un seul processus qui écrit.
- La synchronisation entre postes passe par un journal par poste, pas par le fichier lui-même (`server/synchro.js`).
- Changer de stockage obligerait à réécrire `store.js` et à fournir une migration vers le nouveau format.
