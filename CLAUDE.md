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

## Commandes

- Tests : `npm test` (ciblés d'abord : `node --test server/test/<fichier>.test.js`).
- Lint : `npm run lint`.

## Agent skills

### Issue tracker

Les tickets et spécifications vivent dans GitHub Issues (`JeremySynakowski/halo`, via `gh`). Voir `docs/agents/issue-tracker.md`.

### Domain docs

Un seul contexte : `GLOSSARY.md` et `docs/adr/` à la racine, créés au fil de l'eau. Voir `docs/agents/domain.md`.
