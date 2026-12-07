# Équipes Kanban (sans sprints) — conception courte

Décidé le 2026-12-07 (validé par l'utilisateur : tableau = tout le board, backlog compris ; découpage en périodes de N semaines). Les choix marqués **[mon choix]** n'ont pas été validés explicitement.

## Intention
Parmi les équipes suivies, certaines travaillent en Kanban : pas de sprint dans Jira. Halo doit quand même permettre leur daily (tableau, météo, photo du jour), leur suivi, leurs rétrospectives et leur historique.

## Conception
- **Réglage d'équipe** `t.kanban = { weeks, start }` (partagé entre postes). Présent = équipe suivie en Kanban. Durées possibles : 1, 2, 3, 4 ou 6 semaines ; 2 par défaut, à partir du lundi de la semaine d'ajout **[mon choix]**.
- **Période** (`server/kanban.js`) : tient lieu de sprint partout (`t.sprint`, `sprintIds`, photos, rétros, supports, tendances). Identifiant négatif `-AAAAMMJJ` du premier jour : jamais confondu avec un sprint Jira, identique d'un poste à l'autre. Fin = dernier jour ouvré. Nom « Période du 30 nov. au 11 déc. ».
- **Détection** : les boards Kanban sont désormais proposés à l'ajout d'une équipe (mention « · Kanban ») et passent en suivi Kanban dès l'ajout. Un board « simple » (projet géré par l'équipe) qui refuse les sprints passe en Kanban de lui-même à la première synchronisation **[mon choix]**. Case « Suivre cette équipe sans sprints » dans Paramètres, avec la durée et la date de début.
- **Tickets lus** : `/board/{id}/issue`, JQL `statusCategory != Done OR updated >= début`, ordre du board ; ne sont gardés que les tickets non terminés et ceux terminés pendant la période (date de clôture vérifiée côté Halo). Une sous-tâche suit son parent.
- **Ce qui ne s'applique pas** : objectif de sprint Jira, burndown, dérive du burndown, vélocité. Pas de date cible imposée aux tickets (seulement leur échéance Jira). Le rythme des epics s'appuie sur les 3 périodes précédentes.
- **Libellés** : « Tickets du board », « Sorti du board », « Période affichée / Période en cours (auto) », carte « Kanban » dans la vue Équipes.

## Débit (ajouté le 2026-12-07, à la demande de l'utilisateur : « débit de tickets plutôt que vélocité, à la place du burndown »)
- **Mesure** : tickets passés à « Terminé » par semaine (lundi → dimanche), sous-tâches et epics non comptées, story points ignorés **[mon choix]**.
- **Fenêtre** : les 8 semaines complètes qui précèdent la semaine en cours (ou la dernière semaine d'une période passée), plus cette semaine-là **[mon choix]**. Rythme habituel = moyenne, minimum et maximum de ces 8 semaines.
- **Projection** : période en cours seulement, tickets terminés + rythme habituel / 5 × jours ouvrés restants.
- **Lecture Jira** : `boardDone` (requête légère, sans changelog) à chaque synchronisation, gardé en `t.throughputDone` (donnée Jira propre au poste, comme la vélocité).
- **Affichage** : carte « Débit de l'équipe » à la place du burndown sur le tableau, la photo du jour, la rétro (période affichée), le widget « burndown » des supports, nouveau widget « débit » et page « Débit de l'équipe » dans le bilan pré-rempli ; mention dans la vue Équipes.

## Tests
`server/test/kanban.test.js` : calcul des périodes, calcul du débit, période par identifiant, réglages invalides, synchronisation sans objectif ni date cible ni burndown ; routes avec le faux Jira (board Kanban, board simple sans sprints reconnu, cadence modifiée, retour aux sprints).
