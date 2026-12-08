# Structure de l'interface web (`web/`)

Référence appelée depuis `CLAUDE.md`. L'interface est en JavaScript natif, sans bundler ni modules : `web/index.html` charge des scripts classiques dans un ordre explicite, et ils partagent leurs déclarations de premier niveau (`const`, `function`) dans la même portée globale.

## Ordre de chargement

1. `socle-base.js` : référentiel météo (`W`, `ORDER`, `GRAV`), préférences (`pref`, `savePref`), thème, icônes (`ico`), utilitaires de dates, de texte et de tickets (`$`, `$$`, `esc`, `fmtDate`, `keyBadge`…). Ne dépend ni de `S` ni de `api`, seulement du DOM.
2. `socle-ui.js` : `subtabsHTML`, `toast`, `run`, `modal`, `confirmBox`, `promptBox`. Dépend de `socle-base.js`.
3. Les écrans (`bandeau.js`, `suivi.js`, `retro*.js`, `support.js`, `tableau.js`, `objectifs.js`, `membres.js`, `synthese.js`, `historique.js`, `bilan.js`, `authentification.js`, `premier-lancement.js`, `parametres.js`…), puis `app.js` en dernier : il se limite à l’état `S`, `api`, au démarrage (`boot`, `load`) et à l’orchestration du rendu (`render`).

## Convention

- Une fonction ou une constante utilisée par plusieurs écrans va dans le socle ; ce qui est propre à un écran reste dans son fichier.
- Le socle ne lit jamais l'état de l'application (`S`) ni ne rend d'écran : un fichier qui a besoin de `S` ou de `api` n'est pas du socle.
- État partagé : l'objet `S` (dans `app.js`) pour l'état de l'application, `pref`/`savePref` pour ce qui est mémorisé dans le navigateur. Pas de nouvelle variable globale modifiable dans le socle.
- Un nouveau fichier se déclare dans `web/index.html` à la bonne place de l'ordre ci-dessus ; les appels entre fichiers se font au moment de l'exécution, pas au chargement (sauf pour le socle, chargé en premier).
