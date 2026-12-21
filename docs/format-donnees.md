# Format de `donnees.json`

Référence appelée depuis `CLAUDE.md`. Toutes les données de Halo vivent dans un fichier JSON unique (`server/store.js`), décrit par `server/schema.js`.

## Numéro de schéma et migrations

- Le champ `schemaVersion` porte la version du format. **Absent = 0** (installations d'avant le numéro).
- `MIGRATIONS` (`server/schema.js`) liste les migrations numérotées : la migration N fait passer de N-1 à N. Elles s'appliquent dans l'ordre, seulement celles qui manquent, et **chacune doit pouvoir être rejouée sans effet** (les données venues d'un autre poste ou d'une sauvegarde rejouent toutes les migrations).
- **Faire évoluer le format** : ajouter `{ version: N+1, up(d) { … } }` à la fin de `MIGRATIONS` ; `SCHEMA_VERSION` suit seul. Un format qui change = au minimum une version mineure (voir `docs/versionnage.md`). `schemaVersion` est propre à chaque poste (il ne se synchronise pas) : si la migration change la forme des données **partagées** entre postes, incrémenter aussi `FILE_VERSION` dans `server/synchro.js`, pour qu'un poste plus ancien refuse le dossier plus récent au lieu de le mélanger.
- **Version 2** (Halo 2.26) : l'équipe peut porter `label` (étiquette Jira, sans espace, unique dans le client, casse ignorée) et `name` (nom d'affichage ; absent = nom du board `boardName`). Rien n'est réécrit : sans `label`, l'équipe ne filtre pas les tickets. `FILE_VERSION` de la synchro entre postes passe à 2.
- Avant toute migration qui change la version, `main.js` prend une copie `donnees-…-avant-migration.json` ; le fichier n'est réécrit qu'une fois la migration réussie. Une migration qui échoue laisse le fichier d'origine intact.

## Validation au chargement

`validate(d)` vérifie la forme des collections principales (clients, équipes, membres, sujets, photos, rétros), sans bibliothèque (ADR 0001).

- **Erreur** (bloquante) : le serveur démarre en **mode récupération**.
- **Avertissement** (non bloquant, ex. client sans identifiant) : écrit dans le journal et dans `/api/status`.

## Modes de démarrage

| Situation | Comportement |
|---|---|
| Fichier valide | Démarrage normal. |
| Fichier illisible, de forme invalide, ou migration en échec | **Récupération** : `/api/status` renvoie `recovery`, l'interface affiche l'écran de restauration, aucune écriture, seules les routes `/api/sauvegardes*` répondent. Restaurer vérifie d'abord la sauvegarde (forme, migrations, format pas plus récent que Halo), puis renomme le fichier abîmé en `donnees.corrompu-….json` (jamais écrasé) et reprend le fonctionnement normal sans redémarrage. |
| `schemaVersion` supérieure à `SCHEMA_VERSION` | **Lecture seule** : `/api/status` renvoie `readOnly`, tout ce qui n'est pas une lecture est refusé (409) et `Store.save()` n'écrit rien. |

Tests : `server/test/donnees-schema.test.js` (chargement, migrations, récupération et lecture seule sur un vrai serveur).

**Limite connue** : en mode récupération le mot de passe n'est pas demandé (il vivait dans le fichier inutilisable). L'accès reste limité à l'adresse locale (127.0.0.1) et la restauration ne détruit jamais le fichier abîmé.
