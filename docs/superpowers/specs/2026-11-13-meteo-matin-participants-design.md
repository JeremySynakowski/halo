# Météo d'équipe du matin ouverte aux participants — conception courte

Prolonge `docs/superpowers/specs/2026-11-10-retro-multi-participants-design.md` (séance ouverte, tunnel gratuit, page participant) à la météo personnelle du daily. Les décisions marquées **[mon choix]** n'ont pas été explicitement validées ; le reste l'a été. Conception approuvée le 2026-11-13.

## Intention

Aujourd'hui l'équipe donne sa météo du matin soit au SM (clic sur le nom dans Daily → Météo équipe), soit via un classeur Excel externe importé ensuite. L'utilisateur veut **centraliser dans Halo** : chaque membre saisit sa météo depuis son poste avant le daily, via le même tunnel gratuit que la rétro, et supprime le besoin d'un fichier externe.

## Objectifs

- Un bouton **« Ouvrir aux participants »**, visible **uniquement** dans Daily → Météo équipe, qui ouvre un lien public (tunnel + code secret) pour la journée en cours.
- Le participant choisit son prénom puis saisit **sa météo uniquement** : météo, commentaire facultatif, « besoin d'aide » (orage seulement, comme `setPersonal`), ou « absent ».
- **Il ne voit jamais la météo des autres**, ni avant ni après : le serveur ne lui renvoie que sa propre réponse. L'équipe la découvre quand le SM présente le tour de table au daily.
- Le SM voit les réponses arriver dans le tour de table (relecture périodique, comme `rlPoll`), avec la mention « saisie participant ».

## Non-objectifs / anti-objectifs

- Pas de visibilité croisée entre participants, même en lecture seule ; pas de comptes ni de mots de passe.
- Ne pas exposer autre chose que la liste blanche de routes participant ; ne pas casser la rétro ouverte ni l'import Excel (qui reste comme solution de secours).
- Pas de rappel automatique aux absents de réponse, pas de notification.

## Approches

- **A (retenue)** : généraliser la séance ouverte pour qu'elle serve deux types, la rétro et la météo du jour. Un seul circuit de tunnel, de code et de liste blanche. Contrepartie : un peu de refactoring de code pensé « rétro ».
- **B (écartée)** : second mini-serveur dédié. Isolé, mais duplique tunnel, liste blanche, limite de débit et arrivée, soit deux surfaces exposées à Internet à sécuriser.

## Conception

- **État** : `t.daily.live` (même forme que `s.live` : `open`, `code`, `participants`). `t.daily` étant remis à zéro au premier accès d'une nouvelle journée (`logic.js` rollover), **l'ouverture expire d'elle-même le lendemain** ; ce comportement est voulu **[mon choix]**.
- **LiveControl** : la référence de séance devient « rétro {clientId, teamId, sessionId} » ou « daily {clientId, teamId} ». Toujours **une seule séance ouverte à la fois** (tunnel unique) : ouvrir la météo pendant qu'une rétro est ouverte, ou l'inverse, renvoie le message d'erreur 409 existant, reformulé pour les deux cas.
- **ParticipantServer** : même écouteur, même code. Selon le type de séance résolu, `meta` renvoie le titre (« Météo du matin ») et les membres actifs, et `state` renvoie la vue du type. Routes ajoutées à la liste blanche : `POST api/daily` (saisie de sa météo) ; réutilisation de `meta`, `join`, `state`. Les routes de rétro (`notes`, `vote`, `roti`, `checkin`) répondent 404 sur une séance daily, et inversement.
- **Vue participant daily** (`state`) : `{ me, mine: {weather, comment, needHelp, absent}|null, open }`. Aucune donnée d'un autre membre, ni `t.daily.personal` complet, ni `keyPoints`, ni liste d'objectifs.
- **Saisie** : écrit `t.daily.personal[memberId]` (même validation que `setPersonal` : météo connue, commentaire rogné, `needHelp` seulement si orage) avec `source: 'participant'` ; « absent » écrit `t.daily.absent`. Un participant peut modifier sa réponse tant que le lien est ouvert, y compris une saisie faite par le SM pour lui **[mon choix]**.
- **Arrivée** : identique à la rétro (choix du prénom dans l'équipe, ajout avec avertissement sur les noms proches, jeton par prénom, un prénom pris par un poste en ligne est refusé). Le prénom ajouté par un participant devient un membre de l'équipe, comme en rétro.
- **Page participant** : `web/participant/` gagne un écran « Ma météo du matin » (réutilise les pictogrammes météo de la page rétro). Écran de confirmation après saisie.
- **Côté SM** (`web/app.js`, `renderTeam`) : barre d'état « Ouvert aux participants » avec lien à copier (tunnel, adresse locale, erreur de tunnel), nombre de personnes ayant répondu sur le total, bouton Fermer. Relecture toutes les 2 s tant que le lien est ouvert et que la page Météo équipe est affichée ; arrêt en quittant la page, **sans fermer le lien** (la fermeture est explicite). Le tour de table s'affiche comme aujourd'hui, avec « saisie participant ».
- **Fermeture** : bouton Fermer, **prise de la photo du jour** (elle signe la fin du daily : le lien et le tunnel se ferment automatiquement, en cas d'oubli du SM — **validé**), changement de journée, ou redémarrage de Halo (`closeAllLive` étendu aux `t.daily.live`).
- **Sécurité** : mises à jour de la spec INS-06 (`docs/specs/meteo-equipe-ears.md`) pour citer ce second usage ; mêmes en-têtes, limites de débit et corps maximal que la rétro.

## Tests (`node --test`)

Confidentialité (aucune donnée d'un autre participant dans `state`) ; saisie valide et invalide (météo inconnue, `needHelp` hors orage) ; accès sans code ou après fermeture refusé ; routes de rétro refusées sur une séance daily et inversement ; conflit rétro/daily sur le tunnel unique ; expiration au changement de journée ; la rétro existante inchangée.

## Version

Fonction nouvelle compatible avec les données existantes : **mineur**, 2.7.0 (`package.json` dans la même branche).

## Laissé au builder

Découpage exact du refactoring de `LiveControl` / `ParticipantServer`, forme de l'objet `daily.live`, textes français des écrans.
