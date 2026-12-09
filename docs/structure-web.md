# Structure de l'interface web (`web/`)

Référence appelée depuis `CLAUDE.md`. L'interface est en JavaScript natif, sans bundler ni modules : `web/index.html` charge des scripts classiques dans un ordre explicite, et ils partagent leurs déclarations de premier niveau (`const`, `function`) dans la même portée globale.

## Ordre de chargement

0. `partage/texte.js` puis `partage/postit.js` : le socle commun à l’interface et à la page participant (voir « Socle partagé » plus bas). Chargés avant tout le reste ; ils ne dépendent de rien.
1. `socle-base.js` : référentiel météo (`W`, `ORDER`, `GRAV`), préférences (`pref`, `savePref`), thème, icônes (`ico`), utilitaires de dates, de texte et de tickets (`$`, `$$`, `fmtDate`, `keyBadge`…). Ne dépend ni de `S` ni de `api`, seulement du DOM.
2. `socle-ui.js` : `subtabsHTML`, `toast`, `run`, `modal`, `confirmBox`, `promptBox`. Dépend de `socle-base.js`.
3. `palette.js` : palette de commandes (Ctrl+K), aide des raccourcis (`?`) et raccourcis directs. Sans effet au chargement : l’écoute du clavier démarre avec `paletteInit()`, appelée par `app.js`. Chaque écran y déclare ses commandes avec `paletteRegister(() => [{ id, label, group, keywords?, keys?, run }])` : la source est relue à chaque ouverture, donc elle lit l’état courant (`active()`), et `run` s’exécute après la fermeture de la palette. Un raccourci direct s’écrit dans `keys` (`g d` : g puis d) et apparaît tout seul dans l’aide.
4. Les écrans (`bandeau.js`, `suivi.js`, `retro*.js` (dans l’ordre `retro-scenes.js`, `retro-decor.js`, `retro-catalogue.js`, `retro-diaporama.js`, `retro-etapes.js`, `retro-themes-vote.js`, `retro.js`, `retro-live.js` : `retro-decor.js` porte le décor, thèmes et image de fond, avec ses constantes `RS_THEMES`, `RS_SWATCH` ; `retro-catalogue.js` porte le catalogue des formats d’atelier, la nouvelle séance, le pool de questions, les thèmes courants, les modèles de déroulé et l’éditeur de déroulé `retroEditor`, appelés à l’exécution depuis `retro.js` ; `retro-diaporama.js` porte l’état d’animation `RS`, le plein écran `retroStage`, le minuteur, les sons, les confettis et les diapos de données `rsSlide` ; `retro-etapes.js` porte les étapes spécialisées : check-in, ROTI, actions précédentes, résumé de clôture, icebreaker et tirage au sort ; `retro-themes-vote.js` porte les étapes Regrouper par thèmes et Vote, les post-its qu’elles affichent (`rsNoteHTML`, `rsBindNotes`) et l’insertion de ces étapes après une collecte, `rsInsertStep`), `support.js`, `tableau-filtres.js` (fonctions pures du tableau : catégorie, rang, statuts, filtres, tri, imbrication des sous-tâches ; chargé avant les écrans : `isDone`, `isIgnored`, `closedInJira` servent aussi à d’autres écrans), `tableau-epics.js` (epics du tableau : météo, avancement, prévision de fin, retard et rythme, `epicOf`, lignes regroupées par epic `epicRowsHTML` ; chargé après `tableau-suggestions.js` et avant `tableau.js`), `tableau-suggestions.js` (tickets qui n'avancent plus et epics en retard « à évoquer au daily » : `stallReason`, `suggestions`, `lateEpics`, `suggestionsHTML` ; chargé avant `tableau.js`, il utilise `epicOf` et `delayText` de `tableau-epics.js` à l'exécution), `tableau.js`, `objectifs.js`, `membres.js`, `equipes.js` (vue d’ensemble des équipes, ouverte par le sélecteur d’équipe du bandeau, la palette ou `g e` ; porte aussi le sélecteur d’équipe du bandeau, `teamSwitchHTML`, et le changement d’équipe partagé `switchTeam`), `synthese.js`, `historique.js`, `bilan.js`, `authentification.js`, `premier-lancement.js`, `parametres.js`…), puis `app.js` en dernier : il se limite à l’état `S`, `api`, au démarrage (`boot`, `load`) et à l’orchestration du rendu (`render`).

## Convention

- Une fonction ou une constante utilisée par plusieurs écrans va dans le socle ; ce qui est propre à un écran reste dans son fichier.
- Le socle ne lit jamais l'état de l'application (`S`) ni ne rend d'écran : un fichier qui a besoin de `S` ou de `api` n'est pas du socle.
- État partagé : l'objet `S` (dans `app.js`) pour l'état de l'application, `pref`/`savePref` pour ce qui est mémorisé dans le navigateur. Pas de nouvelle variable globale modifiable dans le socle.
- Un nouveau fichier se déclare dans `web/index.html` à la bonne place de l'ordre ci-dessus ; les appels entre fichiers se font au moment de l'exécution, pas au chargement (sauf pour le socle, chargé en premier).

## Socle partagé (`web/partage/`)

La page participant est isolée de l’interface (CSP propre, `server/participants.js`) mais charge ce dossier : `texte.js` (`esc`, `br`), `postit.js` (`postitHTML`) et `postit.css`. Le serveur des participants ne sert que ces trois fichiers de `partage/` (liste blanche `SHARED_FILES`), sans le reste de `web/`. Un fichier ajouté ici doit rester léger, sans DOM ni état (`S`, `api`), et se déclarer dans `web/index.html`, dans `web/participant/index.html` et dans `SHARED_FILES`.

**Contrat du post-it** : un seul gabarit, `postitHTML({ id, text, color, hidden, hiddenText, flat, win, badge, meta, cls, attrs, style, lead, foot })`, utilisé par l’animation de rétro (`rsNoteHTML`, `retro-themes-vote.js`), la page participant (`notesHTML`) et le PDF des supports (`dkNotesHTML`, `support.js`). Aucune copie locale.

- Entrées : `id` fixe l’inclinaison (identique partout) ; `text`, `color`, `badge`, `meta`, `hiddenText` sont des données non fiables, échappées par le composant ; `cls`, `attrs`, `style`, `lead`, `foot` sont du HTML déjà construit par l’appelant (donc déjà passé par `esc()`) : classes propres à l’écran, attributs `data-…`, position, bandeau « Le plus voté », zone d’outils (réactions, votes, suppression).
- États : normal ; `hidden` (post-it d’un collègue non révélé : le texte réel n’entre jamais dans le HTML) ; `win` (le plus voté) ; `flat` (sans inclinaison, pour le PDF) ; voté (`badge`, « 3 ★ ») ; couleur par colonne (`color`, ou héritée du `pc-…` de la colonne parente).
- Sortie : `.postit` > `.postit-text` (+ `.postit-badge`, `.postit-meta`, états `.is-hidden`, `.is-win`, `.is-flat`). La forme, la palette `.pc-*` et ses jetons (`--on-note`, `--note-*`) sont dans `partage/postit.css`, chargé avant les feuilles d’écran ; une feuille d’écran n’ajoute que son comportement (survol, glisser, zone d’outils).
- Test : `server/test/front-postit.test.js`.

## Feuilles de style

`web/index.html` charge les feuilles dans cet ordre (la cascade en dépend ; `server/test/front-css.test.js` le vérifie) :

1. `suite-tokens.css` : jetons de la suite Prism / Halo (couleurs, ombres, typographie) plus les ajouts de Halo : espacements `--sp-px` à `--sp-9` et `--sp-indent` (1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36 et 38 px), tailles `--t-18`, `--t-28`, `--t-44`, rayons `--r-xs`, `--r-sm`, `--r-md`, `--r-lg`, `--r-xl`, `--r-2xl`, `--r-3xl`, `--r-pill`, et les teintes `--sheet-*` de la feuille de synthèse (toujours claire, non redéfinies en sombre). Les jetons de Prism ne changent pas : les ajouts sont dans un bloc séparé en fin de fichier.
2. `css/socle.css` : couleurs de la météo, réinitialisation, boutons, en-tête. Puis `partage/postit.css` (post-it partagé, voir plus haut), avant les feuilles d’écran.
3. Un fichier par écran ou par zone, dans l'ordre : `resume.css`, `retro-onglets.css`, `objectifs-tableau.css`, `formulaires-modales.css`, `tour-de-table.css`, `historique.css`, `presentation-toasts.css`, `synthese.css` (rendue en image : couleurs et mesures fixes, sans jetons), `harmonisation.css` (surcharge volontairement ce qui précède), `bandeau.css`, `accueil.css`, `suivi.css`, `retro-animation.css`, `tableau-complements.css`, `objectifs-impediments.css`, `synchronisation.css`, `equipes.css`, `palette.css` (palette de commandes et aide des raccourcis).
4. `theme-force.css` : thème sombre forcé, en dernier.

Exception : les palettes des décors illustrés de `retro-animation.css` (règles `.th-*` et `.pg-*` : thèmes d'animation, supports) gardent leurs couleurs propres, hors jetons. Tout le reste de cette feuille passe par des jetons : `--rs-*` (voiles, ombres et teintes fixes, définis en fin de `suite-tokens.css`) et ceux du post-it (`--on-note`, `--note-*`, `partage/postit.css`) ; `server/test/front-css.test.js` le vérifie.

Convention : une règle propre à un écran va dans la feuille de cet écran, une règle commune dans `socle.css` ; utiliser les jetons (`var(--sp-2)`, `var(--r-lg)`, `var(--accent)`…) plutôt que des valeurs en dur. Une nouvelle feuille se déclare dans `index.html` et ici, à sa place dans l'ordre : deux règles de même poids se départagent par l'ordre de chargement.

## Données non fiables et HTML dynamique

Titres et personnes venus de Jira, noms de clients, d'équipes et de membres, post-its et prénoms des participants, commentaires, libellés saisis : **toute donnée qui n'est pas une constante du code est non fiable**.

- Dans un gabarit (`innerHTML = \`…\``), chaque valeur dynamique passe par `esc()` (`socle-base.js`), dans le texte comme dans les attributs. Les rares morceaux de HTML déjà construits (`sub` des rappels de `bandeau.js`, `html` de `modal`) ne contiennent que des valeurs déjà passées par `esc()` à leur fabrication.
- `toast()` et `textContent` n'ont pas besoin d'`esc()` ; `confirmBox(titre, texte)` échappe le titre mais **pas** le texte (HTML) : y échapper chaque donnée.
- Pas de gestionnaire `onclick=…` ni de `<script>` en ligne : la politique de contenu (CSP, `server/api.js`, `script-src 'self'`) les bloque. Utiliser `addEventListener` ou un écouteur délégué (exemple : classe `sel-focus` dans `socle-ui.js`). La page participant a sa propre CSP (`server/participants.js`).
- Pas d'`insertAdjacentHTML`, de `document.write`, d'`eval` ni d'URL `javascript:` (vérifié par `server/test/web-securite.test.js`).
- Les URL de lien viennent du profil client, dont `https://` est exigé à la saisie.

**Test de non-régression** : `e2e/injection-html.js` (`cd e2e && npm run injection`, étape du job e2e de la CI) remplit Jira (faux), les membres, objectifs, impediments, actions, tâches, post-its, séances, supports et la page participant avec la charge de `server/test/helpers/donnees-piegees.js`, parcourt les écrans et échoue si un élément `<img data-piege>` apparaît dans le DOM, si un script s'exécute ou si une boîte de dialogue s'ouvre. Toute nouvelle saisie affichée quelque part doit être ajoutée à ce jeu de données.

## Tests unitaires du front

`server/test/front-*.test.js` (lancés par `npm test`, donc par la CI sur Node 22.15 et 24) chargent des fichiers de `web/` dans un contexte `vm` sans DOM (`server/test/helpers/front.js` : `chargerFront([...]).expose('nom', …)`) et testent les fonctions pures (météo, dates, tickets, bilan, tendances). `front-ordre.test.js` vérifie l'ordre de `index.html` (socle d'abord, `app.js` en dernier avec `boot()`). Une fonction pure à tester doit être déclarée au premier niveau d'un fichier sans toucher au DOM au chargement ; les tableaux venant du contexte se comparent via `plat()`.
