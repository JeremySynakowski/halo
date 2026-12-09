# 0004. Anonymat d'affichage, pas cryptographique

- Statut : acceptée
- Date : 2026-12-09

## Contexte

Les participants déposent des post-its et votent. L'anonymat les aide à s'exprimer, mais Halo doit aussi tenir la limite de voix par personne, retirer un vote, et laisser le Scrum Master rattacher un prénom à un post-it qu'il choisit. Cela suppose de connaître l'auteur de chaque post-it et le votant de chaque voix.

## Décision

L'anonymat est **d'affichage** : l'interface ne montre jamais les auteurs des post-its ni qui a voté quoi, mais l'identité reste enregistrée dans `donnees.json` et ses sauvegardes (`owners`, `votes`, `authors` dans l'état de la séance, `author` sur le post-it). Les agrégats (histogrammes, totaux, ROTI) sont, eux, présentés sans identité.

## Conséquences

- Le Scrum Master ne doit pas présenter ce mode à l'équipe comme un anonymat cryptographique ; le README le dit.
- Toute nouvelle vue (export, PDF, API) doit respecter la règle : ne rien afficher qui désigne un auteur ou un votant.
- L'export complet d'une équipe ou d'un client (`server/echange.js`) est une copie de restauration : il conserve `owners`, `votes`, `authors` et `author`, comme `donnees.json`, et l'interface le dit. Seul le jeton Jira en est retiré.
- Un anonymat fort exigerait de ne plus stocker l'identité, donc de renoncer à la limite de voix par personne et au retrait d'un vote : décision à rouvrir en connaissance de cause.
