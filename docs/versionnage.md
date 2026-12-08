# Suivi de version de Halo

Référence détaillée, appelée depuis `CLAUDE.md`.

La version de Halo vit dans `package.json` (champ `version`) et s'affiche dans la fenêtre « À propos ». Point de départ : **2.1.0** (étiquette Git `v2.1.0`, 11/11/2026). Versionnage sémantique `MAJEUR.MINEUR.CORRECTIF` :

- **CORRECTIF** (2.1.0 → 2.1.1) : correction de bug, ajustement de texte ou de style, aucun comportement nouveau.
- **MINEUR** (2.1.0 → 2.2.0) : nouvelle fonction ou évolution visible, compatible avec les données existantes (nouvelle étape de rétro, nouveau widget, nouvelle page…).
- **MAJEUR** (2.1.0 → 3.0.0) : refonte profonde ou changement qui casse la compatibilité (format des données, façon de travailler). **Ne jamais incrémenter le majeur sans demander à l'utilisateur.**

Quand une série de changements est prête à être fusionnée dans `main` :

1. Choisir le niveau d'incrément d'après le plus important des changements de la série (un correctif + une fonction = mineur) et le dire à l'utilisateur dans le résumé.
2. Modifier `version` dans `package.json` dans la même branche / PR que les changements.
3. Après la fusion, poser l'étiquette annotée `vX.Y.Z` sur le commit fusionné de `main` et la pousser (`git tag -a vX.Y.Z -m "Version X.Y.Z"` puis `git push origin vX.Y.Z`).

Ne pas incrémenter pour un changement sans effet sur le produit (README, tests seuls, consignes).
