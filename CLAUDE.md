# Halo : consignes pour Claude

Outil local du Scrum Master : Node ≥ 22.15, zéro dépendance npm, serveur HTTP dans `server/`, interface en JavaScript natif dans `web/`.

## Index : quel document lire selon le travail

| Travail demandé | Document |
|---|---|
| Préparer une fusion dans `main`, choisir la version, poser l'étiquette | `docs/versionnage.md` |
| Découper ou ajouter un fichier de `web/` (ordre de chargement, où va quoi) | `docs/structure-web.md` |
| Ajouter ou déplacer une route de l'API (routeurs par domaine, noyau commun) | `docs/structure-api.md` |
| Format de `donnees.json` : numéro de schéma, ajouter une migration, mode récupération | `docs/format-donnees.md` |
| Vocabulaire du domaine, décisions d'architecture (ADR) | `GLOSSARY.md`, `docs/adr/` (modèle : `docs/adr/MODELE.md`) |
| Fonctionnement et usage de Halo | `README.md`, `docs/LISEZMOI.txt` |
| Spécifications et plans de fonctions | `docs/specs/`, `docs/superpowers/` |

## Règles impératives

- La version vit dans `package.json` (champ `version`). Toute série de changements qui touche le produit l'incrémente dans la même PR, après lecture de `docs/versionnage.md`.
- **Ne jamais incrémenter le majeur sans demander à l'utilisateur.**
- Après fusion, l'étiquette annotée `vX.Y.Z` est posée sur le commit fusionné de `main`.

## Règles de travail

### Chaîne de travail

- Fonctionnalité de plusieurs tickets : l'utilisateur lance `/to-spec`, `/to-tickets` puis `/implement`.
- Retouche courte (changement local, un seul ticket implicite) : fil direct, bref plan si la modification est importante, une seule PR, sans `/to-spec` ni `/to-tickets`.
- Un fil `/implement` traite au plus deux tickets compatibles (3 ou 4 seulement après validation de l'utilisateur), une PR distincte par ticket, dans l'ordre des dépendances.

### Qualité

- Chaque PR est liée à son ticket, avec la version incrémentée selon `docs/versionnage.md`, tests verts, lint propre et e2e (`npm run e2e`) quand l'interface est touchée.
- Un plan est présenté avant toute modification importante. Qualité, sécurité et fiabilité ne sont jamais sacrifiées pour économiser des jetons.

### Fusion

- **Aucune PR n'est fusionnée sans confirmation explicite de l'utilisateur, donnée avant chaque fusion.** Aucune règle ni autorisation antérieure ne vaut.
- Une fois confirmée : merge commit (pas de squash), CI verte requise. Si la plateforme demande une confirmation, une seule carte « Fusionner la PR N ».

### Messages

- Les fils ne postent que les blocages et les décisions qui ont besoin de l'utilisateur, sans message de progression.
- Un seul compte rendu consolidé par lot : tickets, PR, versions, tests, points d'attention.
- Tests, lint et CI : ne remonter que le résumé et les échecs (nom du test, message, `fichier:ligne`), jamais le journal complet.

### Opérations locales

- Après chaque lot, Claude fait le `git pull` de `main` et pose les étiquettes sur le poste de l'utilisateur, en vérifiant `package.json` et `docs/versionnage.md` avant de pousser une étiquette.

### Économie de consommation

- Lectures et tests ciblés.
- Mémoire du projet : la consulter avant de lire le dépôt, et y consigner en fin de lot, en peu de lignes, ce qui est durable (versions, décisions, pièges), sans recopier `CLAUDE.md` ni `docs/`.

## Commandes

- Tests : `npm test` (ciblés d'abord : `node --test server/test/<fichier>.test.js`).
- Lint : `npm run lint`.

## Agent skills

### Issue tracker

Les tickets et spécifications vivent dans GitHub Issues (`JeremySynakowski/halo`, via `gh`). Voir `docs/agents/issue-tracker.md`.

### Domain docs

Un seul contexte : `GLOSSARY.md` et `docs/adr/` à la racine, créés au fil de l'eau. Voir `docs/agents/domain.md`.
